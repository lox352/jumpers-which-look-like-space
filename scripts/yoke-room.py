"""
The room each part of the way round a fitted yoke has on the body it is worn
on, at each depth below the yoke's first round: what src/garment/shaper.ts
places a fitted yoke's increases by. Worked out once, from the bodies the
jumpers are settled on (see scripts/bodies.py), and kept:

    python3 scripts/yoke-room.py

writes src/data/yoke-room.json. It is Sweat Shop's way of measuring a body
for a shaped yoke (its scripts/bodies: anny_body.py, lines.mjs, tables.mjs),
made for these bodies, one a size, and these yokes:

- **The body, filled in** as a ball of 5cm rolled all over it would leave it:
  knitting lies straight across a body's small hollows - between neck and
  shoulder, between arm and chest - and follows it where they are wide. Above
  the neck's narrowest, below the jaw, the head is left off, and the neck runs
  straight up.
- **Its surface** round an upright axis through the middle of the neck's
  ring, level by level: r(angle, y), from the middle of the back round by the
  wearer's right.
- **The neck's ring** is as long as the yoke's first round, where the
  surface meets a plane tilted down to the front: tilted so that a column of
  knitting down the middle of the back comes to the level the one down the
  middle of the front does at the underarms in the same number of rows, as
  the yoke has no short rows.
- **The lines down from it** that the yoke's columns follow: straight down,
  as seen from above, from where each starts round the ring; a round lies
  where every column has come the same distance down. 144 of them.
- **The room** is the width between neighbouring lines, in 48 sectors of the
  round at every half centimetre of depth, evened over two sectors either
  side, and the same either side: from the middle of the back (0) to the
  middle of the front (24). Each depth after the first is kept as what it is
  more than the depth above, in hundredths of a centimetre.
"""

import json
import math
import pathlib

import numpy as np
from scipy import ndimage
from scipy.spatial import ConvexHull

ROOT = pathlib.Path(__file__).resolve().parent.parent
SIZES = [76, 86, 96, 106, 116, 126, 136, 146]
FILL = 5.0  # cm: the ball the body is filled in with
VOX = 0.4  # cm: the grid the filling is done on
PAD = 8.0  # cm of empty space round the body's grid, for the ball to roll in
A = 360  # angles round the axis
STEP = 0.1  # cm between levels of the surface
LINES = 144
SECTORS, GROUP, EVEN = 48, 3, 2
DEPTH_STEP, DEEP = 0.5, 34.0


def sizes_table():
    """The yoke's first round and its depth, for each size: as src/garment/sizes.ts has them."""
    out = {}
    for chest in SIZES:
        neck_cm = 0.3 * chest + 16
        yoke_cm = 0.11 * chest + 11 - 2.5
        out[chest] = (neck_cm, yoke_cm)
    return out


def filled_body(size):
    meta = json.loads((ROOT / f"bodies/{size}.json").read_text())
    g = meta["grid"]
    o, st = np.array(g["origin"]), g["step"]
    nx, ny, nz = g["shape"]
    # index x + nx * (y + ny * z), in millimetres: as [y, z, x] in cm.
    sdf = np.fromfile(ROOT / f"bodies/{size}.sdf.bin", "<i2").reshape(nz, ny, nx).transpose(1, 0, 2) / 10.0
    lo = o - PAD
    hi = o + st * (np.array([nx, ny, nz]) - 1) + PAD
    xs = np.arange(lo[0], hi[0] + 1e-6, VOX)
    ys = np.arange(lo[1], hi[1] + 1e-6, VOX)
    zs = np.arange(lo[2], hi[2] + 1e-6, VOX)
    Y, Z, X = np.meshgrid((ys - o[1]) / st, (zs - o[2]) / st, (xs - o[0]) / st, indexing="ij")
    field = ndimage.map_coordinates(sdf, [Y, Z, X], order=1, mode="constant", cval=100.0)
    solid = field < 0
    # The head left off: from the neck's narrowest, below the jaw, the neck as it is there, straight up. The jaw
    # begins where the front of the neck comes sharply forward.
    neck_y = meta["joints"]["neck01"][1]

    def level(y):
        m = solid[int(round((y - lo[1]) / VOX))] & (np.abs(xs)[None, :] < 9)
        zi, xi = np.nonzero(m)
        front = zs[zi[np.abs(xs[xi]) < 1.5]].max()
        return m, ConvexHull(np.stack([xs[xi], zs[zi]], 1)).area, front

    levels = [(y, *level(y)) for y in np.arange(neck_y, neck_y + 8, VOX)]
    jaw = next((k for k in range(1, len(levels)) if levels[k][3] - levels[0][3] > 4), len(levels))
    y_cut, neck, girth, _ = min(levels[:jaw], key=lambda l: l[2])
    cut = int(round((y_cut - lo[1]) / VOX))
    solid[cut:] = neck[None]
    zi, xi = np.nonzero(neck)
    axis = (float(xs[xi].mean()), float((zs[zi].min() + zs[zi].max()) / 2))
    grown = solid | (ndimage.distance_transform_edt(~solid, sampling=VOX) <= FILL)
    filled = solid | (ndimage.distance_transform_edt(grown, sampling=VOX) > FILL)
    print(f"{size}: filled {100 * (filled.sum() / solid.sum() - 1):.1f}% more than the body")
    phi = ndimage.gaussian_filter(
        ndimage.distance_transform_edt(filled, sampling=VOX) - ndimage.distance_transform_edt(~filled, sampling=VOX), 0.7
    )
    return phi, (xs[0], ys[0], zs[0]), axis, y_cut, girth


def surface(phi, lo, axis, top, rows):
    """The outermost surface round an upright axis, level by level: r[row, angle], the row's level top - row * STEP."""
    x0, y0, z0 = lo
    ang = 2 * np.pi * np.arange(A) / A
    dx, dz = -np.sin(ang), -np.cos(ang)
    ts = np.arange(45.0, 0.0, -0.2)
    r = np.zeros((rows, A))
    for j in range(rows):
        y = top - j * STEP
        cx = (axis[0] + dx[:, None] * ts[None, :] - x0) / VOX
        cz = (axis[1] + dz[:, None] * ts[None, :] - z0) / VOX
        cy = np.full_like(cx, (y - y0) / VOX)
        f = ndimage.map_coordinates(phi, [cy, cz, cx], order=1, mode="nearest")
        inside = f > 0
        first = inside.argmax(axis=1)
        k = np.clip(first, 1, len(ts) - 1)
        fa, fb = f[np.arange(A), k - 1], f[np.arange(A), k]
        with np.errstate(divide="ignore", invalid="ignore"):
            t = np.where(fb != fa, fa / (fa - fb), 0.0)
        r[j] = np.where(inside.any(axis=1), ts[k - 1] + (ts[k] - ts[k - 1]) * np.clip(t, 0, 1), 0.0)
    return r


class Surface:
    def __init__(self, r, top, axis):
        self.r, self.top, self.axis = r, top, axis
        self.rows = r.shape[0]
        ang = 2 * np.pi * np.arange(A) / A
        self.dx, self.dz = -np.sin(ang), -np.cos(ang)
        # Every point, [row, angle, xyz], relative to the axis.
        self.p = np.stack(
            [self.dx[None, :] * r, np.broadcast_to((top - STEP * np.arange(self.rows))[:, None], r.shape), self.dz[None, :] * r],
            axis=-1,
        )

    def ring(self, length, slope):
        """Where the surface meets the plane y = yc - slope z, at the height that makes it `length` round: its row in each column, fractional."""

        def rows_at(yc):
            d = self.p[:, :, 1] - (yc - slope * self.p[:, :, 2])  # positive above the plane
            below = d <= 0
            below[0] = False
            j = np.where(below.any(axis=0), below.argmax(axis=0), self.rows - 1)
            j = np.maximum(j, 1)
            f0, f1 = d[j - 1, np.arange(A)], d[j, np.arange(A)]
            return j - 1 + np.clip(f0 / np.where(f0 != f1, f0 - f1, 1), 0, 1)

        def length_of(js):
            pts = self.point(np.arange(A), js)
            return np.linalg.norm(pts - np.roll(pts, -1, axis=0), axis=1).sum()

        lo, hi = self.top - 30, self.top - 1
        for _ in range(40):
            m = (lo + hi) / 2
            if length_of(rows_at(m)) > length:
                lo = m
            else:
                hi = m
        js = rows_at((lo + hi) / 2)
        return js, self.point(np.arange(A), js)

    def point(self, i, jf):
        j = np.floor(jf).astype(int)
        t = (jf - j)[..., None]
        j1 = np.minimum(j + 1, self.rows - 1)
        return self.p[j, i] * (1 - t) + self.p[j1, i] * t

    def column(self, i, jf):
        """A column of the surface down from row jf: its points, and the distance down it to each."""
        j0 = int(math.floor(jf))
        pts = np.concatenate([self.point(np.array([i]), np.array([jf])), self.p[j0 + 1 :, i]])
        return pts, np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])


def level_at(pts, run, distance):
    """How high a column is once it has come `distance` down."""
    return float(np.interp(distance, run, pts[:, 1]))


def run_to(pts, run, y):
    """How far down a column it is to the level y."""
    k = np.nonzero(pts[:, 1] <= y)[0]
    if len(k) == 0:
        return float(run[-1])
    k = max(int(k[0]), 1)
    a, b = pts[k - 1, 1], pts[k, 1]
    return float(run[k - 1] + (run[k] - run[k - 1]) * ((a - y) / (a - b if a != b else 1)))


def lines_of(S, length, deep):
    """The ring tilted so the back comes to the underarms in the front's depth, and the room between the lines down from it."""

    def want(slope):
        js, _ = S.ring(length, slope)
        front, front_run = S.column(A // 2, js[A // 2])
        y = level_at(front, front_run, deep)
        back, back_run = S.column(0, js[0])
        return run_to(back, back_run, y) - deep

    lo, hi = -0.3, 0.9
    for _ in range(24):
        m = (lo + hi) / 2
        if want(m) < 0:
            lo = m
        else:
            hi = m
    slope = (lo + hi) / 2
    js, ring = S.ring(length, slope)
    cum = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(ring, -1, axis=0) - ring, axis=1))])
    depths = np.arange(0, DEEP + 1e-9, DEPTH_STEP)
    lines = np.zeros((LINES, len(depths), 3))
    for k in range(LINES):
        target = (k + 0.5) / LINES * cum[A]
        ia = int(np.searchsorted(cum, target, side="right") - 1)
        ia = min(ia, A - 1)
        t = (target - cum[ia]) / (cum[ia + 1] - cum[ia])
        ib = (ia + 1) % A
        jf = js[ia] + (js[ib] - js[ia]) * t
        # Down the upright plane between two columns: each row's point between them.
        j0 = int(math.floor(jf))
        rows = np.arange(j0 + 1, S.rows)
        start = S.point(np.array([ia]), np.array([jf])) * (1 - t) + S.point(np.array([ib]), np.array([jf])) * t
        pts = np.concatenate([start, S.p[rows, ia] * (1 - t) + S.p[rows, ib] * t])
        run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        for c in range(3):
            lines[k, :, c] = np.interp(depths, run, pts[:, c])
    room = np.linalg.norm(np.roll(lines, -1, axis=0) - lines, axis=2).T  # [depth, gap]: gap k between line k and k + 1
    fall = ring[0, 1] - ring[A // 2, 1]
    middle = (ring[0, 2] + ring[A // 2, 2]) / 2
    return room, slope, fall, middle, cum[A]


def table(room):
    cell = lambda row, k: row[k % LINES]
    raw = np.array([[cell(row, s * GROUP - 2) + cell(row, s * GROUP - 1) + cell(row, s * GROUP) for s in range(SECTORS)] for row in room])
    w = np.array([EVEN + 1 - abs(k) for k in range(-EVEN, EVEN + 1)], dtype=float)
    even = np.zeros_like(raw)
    for i, k in enumerate(range(-EVEN, EVEN + 1)):
        even += w[i] * np.roll(raw, -k, axis=1)
    even /= w.sum()
    half = np.array([[(row[t] + row[(SECTORS - t) % SECTORS]) / 2 for t in range(SECTORS // 2 + 1)] for row in even])
    whole = np.round(half * 100).astype(int)
    return [whole[0].tolist()] + [(whole[k] - whole[k - 1]).tolist() for k in range(1, len(whole))]


def main():
    out = {"sectors": SECTORS, "stepCm": DEPTH_STEP, "sizes": {}}
    for size, (neck_cm, yoke_cm) in sizes_table().items():
        phi, lo, axis, neck_y, neck_girth = filled_body(size)
        top = neck_y + 2.0
        # A neckband narrower than the neck it goes round is stretched over it: its ring lies just below the narrowest.
        neck_cm = max(neck_cm, 1.03 * neck_girth)
        rows = int(round(60 / STEP)) + 1
        # Twice: the second time with the axis through the middle of the ring the first found.
        for _ in range(2):
            S = Surface(surface(phi, lo, axis, top, rows), top, axis)
            room, slope, fall, middle, length = lines_of(S, neck_cm, yoke_cm)
            axis = (axis[0], axis[1] + middle)
        print(
            f"{size}: ring {length:.1f}cm, falls {fall:.1f}cm back to front (slope {slope:.2f});"
            f" round the yoke {room[0].sum():.0f}cm at the top, {room[int(yoke_cm / DEPTH_STEP)].sum():.0f}cm at its depth"
        )
        rows_t = table(room)
        out["sizes"][str(size)] = {"room": rows_t}
        at10 = np.cumsum(np.array(rows_t), axis=0)[20]
        print("   at 10cm, back to front:", " ".join(str(v) for v in at10))
    path = ROOT / "src/data/yoke-room.json"
    path.write_text(json.dumps(out, separators=(",", ":")))
    print(path, path.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
