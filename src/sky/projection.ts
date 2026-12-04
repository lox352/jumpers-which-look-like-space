import { Garment, Kind, Piece } from "../garment/garment";
import { DirectionIndex, indexDirections } from "./chart";

/*
 * Which way each stitch looks: a unit vector per stitch, in the jumper's own
 * frame, that the sky's rotation then turns onto the sky. Ribs look nowhere
 * (a zero vector): they are knitted plain.
 *
 * Both work from where the stitches lie: as the jumper hangs on a body, once
 * it has been settled on one, or as it is drawn.
 *
 * Two ways to decide it:
 *
 * - Radial: from the middle of the chest, as a hat's sky is cast from the
 *   middle of the head, so that the sky is where it would be if the wearer
 *   stood in the middle of it. Where the side of the body lies under a
 *   sleeve, both look the same way: both take the Milky Way's colour, but
 *   only the sleeve, which shows, takes the stars. A jumper is not round:
 *   the sleeves run out along two narrow directions, so their sky is
 *   stretched along them, and the two faces of an arm share it.
 *
 * - Even: the jumper blown up like a balloon until it fills the sphere, so
 *   that every patch of sky lands on one place on the jumper and equal areas
 *   of knitting hold equal areas of sky. Worked out by letting a coarse net
 *   of the knitting's stitches spread over the sphere - neighbours held
 *   together by springs, every point pushing every other away - and then
 *   carrying each stitch along with the points of the net nearest it.
 */

export type ProjectionKind = "radial" | "even";

export const radial = (garment: Garment, positions: Float32Array = garment.position): Float32Array => {
  const out = new Float32Array(garment.count * 3);
  const [cx, cy, cz] = garment.centre;
  for (let i = 0; i < garment.count; i++) {
    if (garment.kind[i] === Kind.Rib) continue;
    const x = positions[3 * i] - cx, y = positions[3 * i + 1] - cy, z = positions[3 * i + 2] - cz;
    const l = Math.hypot(x, y, z) || 1;
    out[3 * i] = x / l; out[3 * i + 1] = y / l; out[3 * i + 2] = z / l;
  }
  return out;
};

/** How far behind the outermost fabric looking the same way a stitch can lie and still show, in cm. */
const SHOWS_WITHIN_CM = 3;
const CELL_DEGREES = 1;

/**
 * Which stitches of the yoke and body show from outside, looking from the radial projection's centre: those
 * within a little of the furthest fabric in their direction. The side of the body under a sleeve lies well
 * behind it; fabric seen aslant from the centre, low on the body, spreads over a few centimetres within one
 * direction, and still shows. A sleeve always shows: its inner face lies behind its outer, but is seen as
 * much, from in front and behind.
 */
export const outermost = (garment: Garment, positions: Float32Array, directions: Float32Array): Uint8Array => {
  const lons = 360 / CELL_DEGREES, lats = 180 / CELL_DEGREES;
  const far = new Float32Array(lons * lats);
  const cellOf = new Int32Array(garment.count).fill(-1);
  const radius = new Float32Array(garment.count);
  const [cx, cy, cz] = garment.centre;
  for (let i = 0; i < garment.count; i++) {
    const x = directions[3 * i], y = directions[3 * i + 1], z = directions[3 * i + 2];
    if (x === 0 && y === 0 && z === 0) continue;
    const lat = Math.min(lats - 1, Math.floor(((Math.asin(Math.max(-1, Math.min(1, y))) * 180) / Math.PI + 90) / CELL_DEGREES));
    const lon = Math.min(lons - 1, Math.floor(((Math.atan2(x, z) * 180) / Math.PI + 180) / CELL_DEGREES));
    const cell = lat * lons + lon;
    cellOf[i] = cell;
    radius[i] = Math.hypot(positions[3 * i] - cx, positions[3 * i + 1] - cy, positions[3 * i + 2] - cz);
    if (radius[i] > far[cell]) far[cell] = radius[i];
  }
  const sleeve = (p: number) => p === Piece.SleeveLeft || p === Piece.SleeveRight || p === Piece.CuffLeft || p === Piece.CuffRight;
  return Uint8Array.from(cellOf, (cell, i) =>
    cell >= 0 && (sleeve(garment.piece[i]) || radius[i] >= far[cell] - SHOWS_WITHIN_CM) ? 1 : 0);
};

/** A projection ready to chart: every stitch's direction, filed, and the stitches stars may be put on, filed. */
export interface Projection {
  directions: Float32Array;
  index: DirectionIndex;
  beads: DirectionIndex;
  /** How many fabric stitches cannot take a star: under a sleeve that looks the same way. */
  covered: number;
}

export const prepare = (directions: Float32Array, shows?: Uint8Array): Projection => {
  // Every stitch's sky; only those that show for the stars.
  const index = indexDirections(directions);
  if (!shows) return { directions, index, beads: index, covered: 0 };
  const masked = Float32Array.from(directions, (v, k) => (shows[Math.floor(k / 3)] ? v : 0));
  let covered = 0;
  for (let i = 0; i < shows.length; i++) if (!shows[i] && (directions[3 * i] || directions[3 * i + 1] || directions[3 * i + 2])) covered++;
  return { directions, index, beads: indexDirections(masked), covered };
};

export interface EvenOptions {
  positions?: Float32Array;
  nodes?: number;
  iterations?: number;
  onProgress?: (fraction: number) => void;
}

export const even = (garment: Garment, options: EvenOptions = {}): Float32Array => {
  const want = options.nodes ?? 1100;
  const iterations = options.iterations ?? 360;
  const fabric: number[] = [];
  for (let i = 0; i < garment.count; i++) if (garment.kind[i] !== Kind.Rib) fabric.push(i);
  // The net: stitches taken at an even stride, which is even over the fabric's area since every stitch is the same size.
  const n = Math.min(want, fabric.length);
  const nodeStitch = Array.from({ length: n }, (_, k) => fabric[Math.floor(((k + 0.5) * fabric.length) / n)]);
  const positions = options.positions ?? garment.position;
  const P = (s: number, k: number) => positions[3 * s + k];
  const start = radial(garment, positions);

  // Each node held to its nearest neighbours in the knitting.
  const area = fabric.length * garment.stitchCm * garment.rowCm;
  const reach = 2.2 * Math.sqrt(area / n);
  const edges: [number, number][] = [];
  for (let a = 0; a < n; a++) {
    const near: [number, number][] = [];
    for (let b = 0; b < n; b++) {
      if (a === b) continue;
      const d = Math.hypot(P(nodeStitch[a], 0) - P(nodeStitch[b], 0), P(nodeStitch[a], 1) - P(nodeStitch[b], 1), P(nodeStitch[a], 2) - P(nodeStitch[b], 2));
      if (d < reach) near.push([d, b]);
    }
    near.sort((p, q) => p[0] - q[0]);
    for (const [, b] of near.slice(0, 6)) if (a < b) edges.push([a, b]);
  }

  const x = new Float64Array(n * 3);
  nodeStitch.forEach((s, k) => { x[3 * k] = start[3 * s]; x[3 * k + 1] = start[3 * s + 1]; x[3 * k + 2] = start[3 * s + 2]; });
  // A gentle spread to begin from, so no two nodes start on top of each other.
  for (let k = 0; k < n; k++) {
    const jitter = 1e-3 * Math.sin(k * 12.9898);
    x[3 * k] += jitter; x[3 * k + 1] -= jitter; normaliseAt(x, k);
  }

  // Fruchterman-Reingold on the sphere: spacing K is what n points evenly spread would have.
  const K = Math.sqrt((4 * Math.PI) / n);
  const force = new Float64Array(n * 3);
  for (let it = 0; it < iterations; it++) {
    force.fill(0);
    for (let a = 0; a < n; a++) {
      const ax = x[3 * a], ay = x[3 * a + 1], az = x[3 * a + 2];
      for (let b = a + 1; b < n; b++) {
        const dx = ax - x[3 * b], dy = ay - x[3 * b + 1], dz = az - x[3 * b + 2];
        const d2 = dx * dx + dy * dy + dz * dz + 1e-9;
        const f = (K * K) / d2; // K^2/d along the unit direction
        force[3 * a] += dx * f; force[3 * a + 1] += dy * f; force[3 * a + 2] += dz * f;
        force[3 * b] -= dx * f; force[3 * b + 1] -= dy * f; force[3 * b + 2] -= dz * f;
      }
    }
    for (const [a, b] of edges) {
      const dx = x[3 * b] - x[3 * a], dy = x[3 * b + 1] - x[3 * a + 1], dz = x[3 * b + 2] - x[3 * a + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9;
      const f = d / K; // d^2/K along the unit direction
      force[3 * a] += dx * f; force[3 * a + 1] += dy * f; force[3 * a + 2] += dz * f;
      force[3 * b] -= dx * f; force[3 * b + 1] -= dy * f; force[3 * b + 2] -= dz * f;
    }
    const temperature = 0.08 * K * (1 - it / iterations) + 0.004 * K;
    for (let k = 0; k < n; k++) {
      let fx = force[3 * k], fy = force[3 * k + 1], fz = force[3 * k + 2];
      // Only the part along the sphere moves a point.
      const radialPart = fx * x[3 * k] + fy * x[3 * k + 1] + fz * x[3 * k + 2];
      fx -= radialPart * x[3 * k]; fy -= radialPart * x[3 * k + 1]; fz -= radialPart * x[3 * k + 2];
      const f = Math.hypot(fx, fy, fz) || 1;
      const step = Math.min(f, temperature) / f;
      x[3 * k] += fx * step; x[3 * k + 1] += fy * step; x[3 * k + 2] += fz * step;
      normaliseAt(x, k);
    }
    if (options.onProgress && it % 20 === 0) options.onProgress(it / iterations);
  }

  // The spread has no reason to keep the jumper's frame: turn it back, as nearly as a rotation can, onto
  // where the radial projection looks, so that the neck is still up and the chest still forward.
  alignTo(x, nodeStitch.map((s) => [start[3 * s], start[3 * s + 1], start[3 * s + 2]] as const));

  // Every stitch follows the net: the three nodes nearest it in the knitting, weighted by nearness.
  const cell = reach;
  const key = (s: number) => `${Math.floor(P(s, 0) / cell)},${Math.floor(P(s, 1) / cell)},${Math.floor(P(s, 2) / cell)}`;
  const buckets = new Map<string, number[]>();
  nodeStitch.forEach((s, k) => {
    const id = key(s);
    if (!buckets.has(id)) buckets.set(id, []);
    buckets.get(id)!.push(k);
  });
  const out = new Float32Array(garment.count * 3);
  const best: [number, number][] = [];
  for (const s of fabric) {
    const [i, j, l] = [0, 1, 2].map((k) => Math.floor(P(s, k) / cell));
    best.length = 0;
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++)
        for (let dl = -1; dl <= 1; dl++) {
          for (const k of buckets.get(`${i + di},${j + dj},${l + dl}`) ?? []) {
            const t = nodeStitch[k];
            best.push([(P(s, 0) - P(t, 0)) ** 2 + (P(s, 1) - P(t, 1)) ** 2 + (P(s, 2) - P(t, 2)) ** 2, k]);
          }
        }
    best.sort((p, q) => p[0] - q[0]);
    let vx = 0, vy = 0, vz = 0;
    for (const [d2, k] of best.slice(0, 3)) {
      const w = 1 / (d2 + 0.05);
      vx += w * x[3 * k]; vy += w * x[3 * k + 1]; vz += w * x[3 * k + 2];
    }
    if (!best.length) { vx = start[3 * s]; vy = start[3 * s + 1]; vz = start[3 * s + 2]; }
    const len = Math.hypot(vx, vy, vz) || 1;
    out[3 * s] = vx / len; out[3 * s + 1] = vy / len; out[3 * s + 2] = vz / len;
  }
  options.onProgress?.(1);
  return out;
};

function normaliseAt(x: Float64Array, k: number) {
  const l = Math.hypot(x[3 * k], x[3 * k + 1], x[3 * k + 2]) || 1;
  x[3 * k] /= l; x[3 * k + 1] /= l; x[3 * k + 2] /= l;
}

type M3 = number[];
const det3 = (m: M3) =>
  m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
const inverseTranspose = (m: M3): M3 => {
  const d = det3(m);
  return [
    (m[4] * m[8] - m[5] * m[7]) / d, -(m[3] * m[8] - m[5] * m[6]) / d, (m[3] * m[7] - m[4] * m[6]) / d,
    -(m[1] * m[8] - m[2] * m[7]) / d, (m[0] * m[8] - m[2] * m[6]) / d, -(m[0] * m[7] - m[1] * m[6]) / d,
    (m[1] * m[5] - m[2] * m[4]) / d, -(m[0] * m[5] - m[2] * m[3]) / d, (m[0] * m[4] - m[1] * m[3]) / d,
  ];
};

/**
 * Turns the points so they lie as near their targets as a rotation allows: the rotation part of
 * sum(target x point), by Newton's iteration for the polar decomposition. A spread that came out
 * mirrored is mirrored back first, or every sky on it would read backwards.
 */
function alignTo(x: Float64Array, targets: (readonly [number, number, number])[]) {
  const n = targets.length;
  const covariance = (): M3 => {
    const h = new Array(9).fill(0);
    for (let k = 0; k < n; k++)
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) h[3 * i + j] += targets[k][i] * x[3 * k + j];
    return h;
  };
  let h = covariance();
  if (det3(h) < 0) {
    for (let k = 0; k < n; k++) x[3 * k] = -x[3 * k];
    h = covariance();
  }
  let r = h.map((v) => v / n);
  for (let it = 0; it < 30; it++) {
    const t = inverseTranspose(r);
    r = r.map((v, i) => (v + t[i]) / 2);
  }
  for (let k = 0; k < n; k++) {
    const p = [x[3 * k], x[3 * k + 1], x[3 * k + 2]];
    for (let i = 0; i < 3; i++) x[3 * k + i] = r[3 * i] * p[0] + r[3 * i + 1] * p[1] + r[3 * i + 2] * p[2];
  }
}
