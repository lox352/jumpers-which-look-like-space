import { Garment, Kind, Piece } from "../garment/garment";

/*
 * Settling a jumper on a body.
 *
 * The drawn jumper is put over the body, worn, and let go. Each stitch is a
 * particle. Neighbours along a round, and each stitch and the one it was
 * worked into, are tied by ropes: they can come closer, as knitting bunches,
 * but not further apart than a stitch's width or a round's height. Ribs
 * pull in, a quarter narrower. Each round is bent back a little towards its
 * curve as knitted, so that it bunches rather than pleats (see bendsOf), and
 * ties two rounds apart down a column resist folding a little either way.
 * Gravity pulls down, and the
 * body's skin pushes every stitch out to half the fabric's thickness from
 * it, with a little friction there, so that the yoke rests on the shoulders
 * and the sleeves on the arms.
 *
 * It starts blown out from its drawn shape, clear of the skin: its own
 * ropes shrink it onto the body, while its hem and cuffs are tugged down as
 * a jumper is when it is pulled on. Then they are let go and it hangs.
 *
 * Knitting bunches, but only so far: pushed shorter than seven tenths of a
 * stitch along a round, or most of a round's height down a wale, it pushes
 * back, or a jumper would concertina up the body as it was pulled on.
 *
 * Position-based dynamics, stepped the same way every time: the same jumper
 * on the same body settles the same.
 */

export interface Body {
  /** The grid's first corner, in cm, in the jumper's frame. */
  origin: [number, number, number];
  step: number;
  shape: [number, number, number];
  /** Signed distance to the skin in mm, x fastest; inside is negative. */
  sdf: Int16Array;
  /** The same to the torso's skin alone, which the jumper's body and hem rest on, if it differs. */
  torso?: Int16Array;
}

export interface SettleOptions {
  steps?: number;
  /** How far the jumper starts out from where it is drawn, along each stitch's normal, in cm. */
  inflate?: number;
  /** And how far above it, in cm: a jumper is pulled on from above. */
  lift?: number;
  iterations?: number;
  /**
   * How far each round is bent back towards its curve as knitted, a step,
   * over 1, 2 and 4 stitches either side (see bendsOf). 0: not at all, and
   * ties two stitches apart along a round stand in for it, as they did.
   */
  smooth?: number;
  onProgress?: (fraction: number) => void;
}

export const THICKNESS_CM = 0.35;
/** How far knitting bunches along a round, and down a wale, before it pushes back. */
const COURSE_BUNCH = 0.7;
const WALE_BUNCH = 0.85;
/** The most the skin pushes a stitch out in a round of relaxing, at 240 steps a second and six rounds a step. */
const MAX_PUSH_CM = 0.4;
/** How long the settle lasts, in the jumper's own time. */
const SECONDS = 2.1;

/** The skin's distance at a point, in cm, and which way is out. */
export const skin = (body: Body, x: number, y: number, z: number, out: Float64Array, field: Int16Array = body.sdf): number => {
  const [nx, ny, nz] = body.shape;
  const gx = (x - body.origin[0]) / body.step, gy = (y - body.origin[1]) / body.step, gz = (z - body.origin[2]) / body.step;
  if (gx < 0 || gy < 0 || gz < 0 || gx >= nx - 1 || gy >= ny - 1 || gz >= nz - 1) return 1e9;
  const ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz);
  const fx = gx - ix, fy = gy - iy, fz = gz - iz;
  const at = (i: number, j: number, k: number) => field[i + nx * (j + ny * k)] / 10;
  const c000 = at(ix, iy, iz), c100 = at(ix + 1, iy, iz), c010 = at(ix, iy + 1, iz), c110 = at(ix + 1, iy + 1, iz);
  const c001 = at(ix, iy, iz + 1), c101 = at(ix + 1, iy, iz + 1), c011 = at(ix, iy + 1, iz + 1), c111 = at(ix + 1, iy + 1, iz + 1);
  const x00 = c000 + (c100 - c000) * fx, x10 = c010 + (c110 - c010) * fx, x01 = c001 + (c101 - c001) * fx, x11 = c011 + (c111 - c011) * fx;
  const y0 = x00 + (x10 - x00) * fy, y1 = x01 + (x11 - x01) * fy;
  const d = y0 + (y1 - y0) * fz;
  // The gradient of the trilinear field, which points out of the skin.
  const dx = ((c100 - c000) * (1 - fy) + (c110 - c010) * fy) * (1 - fz) + ((c101 - c001) * (1 - fy) + (c111 - c011) * fy) * fz;
  const dy = (x10 - x00) * (1 - fz) + (x11 - x01) * fz;
  const dz = y1 - y0;
  const l = Math.hypot(dx, dy, dz) || 1;
  out[0] = dx / l; out[1] = dy / l; out[2] = dz / l;
  return d;
};

interface Ties {
  a: Int32Array;
  b: Int32Array;
  rest: Float32Array;
  /** How short it can be pushed before it pushes back: a rope is slack between this and its rest. */
  low: Float32Array;
  stiffness: Float32Array;
}

const tiesOf = (g: Garment, bending: boolean): Ties => {
  const a: number[] = [], b: number[] = [], rest: number[] = [], low: number[] = [], stiffness: number[] = [];
  const tie = (i: number, j: number, length: number, shortest: number, k: number) => {
    a.push(i); b.push(j); rest.push(length); low.push(shortest); stiffness.push(k);
  };
  const width = (i: number) => g.stitchCm * (g.kind[i] === Kind.Rib ? 0.75 : 1);
  for (const round of g.rounds) {
    for (let k = 0; k < round.length; k++) {
      // A short row's ends do not meet.
      const i = round.start + k, j = round.start + ((k + 1) % round.length), l = round.start + ((k + 2) % round.length);
      if (!round.open || k + 1 < round.length) tie(i, j, width(i), COURSE_BUNCH * width(i), 1);
      if (!bending && (!round.open || k + 2 < round.length)) tie(i, l, 2 * width(i), 2 * width(i), 0.08);
    }
  }
  for (let i = 0; i < g.count; i++) {
    const j = g.below[i];
    if (j < 0) continue;
    tie(i, j, g.rowCm, WALE_BUNCH * g.rowCm, 1);
    const l = g.below[j];
    if (l >= 0) tie(i, l, 2 * g.rowCm, 2 * g.rowCm, 0.08);
  }
  return {
    a: Int32Array.from(a), b: Int32Array.from(b), rest: Float32Array.from(rest),
    low: Float32Array.from(low), stiffness: Float32Array.from(stiffness),
  };
};

/**
 * Knitting is springy: it curves round a body, but does not fold. The earth
 * site's way: each round is bent a little back towards its curve as
 * knitted, all at once, so nothing is handed on round it - a stitch moved
 * towards where it lay between the stitches 1, 2 and 4 either side of it,
 * square to the round towards its middle, and they the other way, as much
 * as it moves. That unbends a round hardly changing its length, so it takes
 * up its slack by its stitches bunching, as knitting does, not by pleating.
 * Ties two stitches apart along a round, which this settle had before,
 * resist a round shortening as much as folding: they left pleats down the
 * back, wherever a round had more room than the body. Bent instead, the
 * backs' fine creases (scripts/judge.ts, four stitches either side) went
 * from 3 or 4mm to under 1, and the stitches bent by more than 30 degrees
 * from one in seven to one in thirty or fewer.
 */
const bendsOf = (g: Garment) => {
  const a: number[] = [], b: number[] = [], c: number[] = [], rest: number[] = [], round: number[] = [];
  const p = g.position;
  g.rounds.forEach(({ start, length, open }, r) => {
    for (const span of SPANS) {
      if (length < 2 * span + 3) continue;
      for (let k = 0; k < length; k++) {
        if (open && (k < span || k + span >= length)) continue;
        const i = start + k, before = start + ((k - span + length) % length), after = start + ((k + span) % length);
        let sq = 0;
        for (let d = 0; d < 3; d++) sq += (p[3 * before + d] - 2 * p[3 * i + d] + p[3 * after + d]) ** 2;
        a.push(before); b.push(i); c.push(after); round.push(r);
        // A rib's round, drawn in, curves as much less as it is shorter.
        rest.push(Math.sqrt(sq) * (g.kind[i] === Kind.Rib ? 0.75 : 1));
      }
    }
  });
  return { a: Int32Array.from(a), b: Int32Array.from(b), c: Int32Array.from(c), rest: Float64Array.from(rest), round: Int32Array.from(round) };
};
const SPANS = [1, 2, 4];

export const settle = (g: Garment, body: Body, options: SettleOptions = {}): Float32Array => {
  const steps = options.steps ?? 2000;
  const iterations = options.iterations ?? 6;
  const n = g.count;
  const inflate = options.inflate ?? 3;
  const lift = options.lift ?? 3;
  const x = Float64Array.from(g.position, (v, k) => v + g.normal[k] * inflate + (k % 3 === 1 ? lift : 0));
  const previous = Float64Array.from(x);
  const smooth = options.smooth ?? 0.3;
  const ties = tiesOf(g, smooth > 0);
  const bends = smooth > 0 ? bendsOf(g) : undefined;
  const shift = new Float64Array(3 * n);
  const centres = new Float64Array(3 * g.rounds.length);
  const bend = () => {
    if (!bends) return;
    shift.fill(0);
    centres.fill(0);
    g.rounds.forEach(({ start, length }, r) => {
      for (let i = start; i < start + length; i++) for (let d = 0; d < 3; d++) centres[3 * r + d] += x[3 * i + d] / length;
    });
    const { a, b, c, rest, round } = bends;
    for (let t = 0; t < a.length; t++) {
      const i = 3 * a[t], j = 3 * b[t], q = 3 * c[t], o = 3 * round[t];
      // Towards the middle of its round, square to the round there: where the round as knitted curves.
      const tx = x[q] - x[i], ty = x[q + 1] - x[i + 1], tz = x[q + 2] - x[i + 2];
      let ix = centres[o] - x[j], iy = centres[o + 1] - x[j + 1], iz = centres[o + 2] - x[j + 2];
      const along = (ix * tx + iy * ty + iz * tz) / (tx * tx + ty * ty + tz * tz || 1);
      ix -= along * tx; iy -= along * ty; iz -= along * tz;
      const l = Math.sqrt(ix * ix + iy * iy + iz * iz) || 1;
      const w = rest[t] / l;
      const cx = (x[i] - 2 * x[j] + x[q] - w * ix) / 6, cy = (x[i + 1] - 2 * x[j + 1] + x[q + 1] - w * iy) / 6, cz = (x[i + 2] - 2 * x[j + 2] + x[q + 2] - w * iz) / 6;
      shift[i] -= cx; shift[i + 1] -= cy; shift[i + 2] -= cz;
      shift[j] += 2 * cx; shift[j + 1] += 2 * cy; shift[j + 2] += 2 * cz;
      shift[q] -= cx; shift[q + 1] -= cy; shift[q + 2] -= cz;
    }
    const pull = smooth / SPANS.length;
    for (let k = 0; k < 3 * n; k++) x[k] += pull * shift[k];
  };
  // Many short steps, few rounds of relaxing in each: knitting hardly stretches under its own weight, and
  // a long chain of ropes (a hundred and more rounds, neck to hem) only stays so stiff in short steps.
  const dt = SECONDS / steps;
  const fullGravity = -981 * dt * dt;
  const damping = Math.pow(0.985, 240 * dt);
  const friction = 1 - Math.pow(1 - 0.3, 240 * dt);
  // Pulled on: the hem and cuffs tugged down, as hands smooth a jumper on, for the first part of the settle.
  const tugged = Uint8Array.from(g.piece, (p) => (p === Piece.Hem || p === Piece.CuffLeft || p === Piece.CuffRight ? 1 : 0));
  const normal = new Float64Array(3);
  const m = ties.a.length;
  const maxPush = MAX_PUSH_CM * 240 * dt * 6 / iterations;

  const fieldOf = Array.from(g.piece, (piece) =>
    (piece === Piece.Body || piece === Piece.Hem) && body.torso ? body.torso : body.sdf);
  const collide = (i: number, settledFrom: Float64Array | null) => {
    const d = skin(body, x[3 * i], x[3 * i + 1], x[3 * i + 2], normal, fieldOf[i]);
    if (d >= THICKNESS_CM) return;
    // Deep in, a stitch is eased out over a few steps rather than flung: deep in, the way out is less sure.
    const push = Math.min(THICKNESS_CM - d, maxPush);
    x[3 * i] += normal[0] * push; x[3 * i + 1] += normal[1] * push; x[3 * i + 2] += normal[2] * push;
    if (settledFrom) {
      // Friction: lose some of the movement along the skin this step.
      const mx = x[3 * i] - settledFrom[3 * i], my = x[3 * i + 1] - settledFrom[3 * i + 1], mz = x[3 * i + 2] - settledFrom[3 * i + 2];
      const into = mx * normal[0] + my * normal[1] + mz * normal[2];
      const tx = mx - into * normal[0], ty = my - into * normal[1], tz = mz - into * normal[2];
      x[3 * i] -= tx * friction; x[3 * i + 1] -= ty * friction; x[3 * i + 2] -= tz * friction;
    }
  };

  for (let step = 0; step < steps; step++) {
    const tug = step < 0.4 * steps ? 3 * fullGravity : 0;
    for (let i = 0; i < n; i++) {
      const vx = (x[3 * i] - previous[3 * i]) * damping;
      const vy = (x[3 * i + 1] - previous[3 * i + 1]) * damping + fullGravity + (tugged[i] ? tug : 0);
      const vz = (x[3 * i + 2] - previous[3 * i + 2]) * damping;
      previous[3 * i] = x[3 * i]; previous[3 * i + 1] = x[3 * i + 1]; previous[3 * i + 2] = x[3 * i + 2];
      x[3 * i] += vx; x[3 * i + 1] += vy; x[3 * i + 2] += vz;
    }
    bend();
    for (let it = 0; it < iterations; it++) {
      // Forwards, then backwards: a round runs from the back round the right to the front and the left, so
      // relaxing it only one way would pull the jumper to one side.
      for (let q = 0; q < m; q++) {
        const c = (step + it) % 2 ? m - 1 - q : q;
        const i = ties.a[c], j = ties.b[c];
        const dx = x[3 * j] - x[3 * i], dy = x[3 * j + 1] - x[3 * i + 1], dz = x[3 * j + 2] - x[3 * i + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 1e-9) continue;
        const over = d > ties.rest[c] ? d - ties.rest[c] : d < ties.low[c] ? d - ties.low[c] : 0;
        if (over === 0) continue;
        const k = (0.5 * ties.stiffness[c] * over) / d;
        x[3 * i] += dx * k; x[3 * i + 1] += dy * k; x[3 * i + 2] += dz * k;
        x[3 * j] -= dx * k; x[3 * j + 1] -= dy * k; x[3 * j + 2] -= dz * k;
      }
      for (let i = 0; i < n; i++) collide(i, it === iterations - 1 ? previous : null);
    }
    if (options.onProgress && step % 25 === 0) options.onProgress(step / steps);
  }
  return Float32Array.from(x);
};

/** A settled shape as stored: a position a stitch in whole millimetres. */
export const packShape = (positions: Float32Array): Int16Array =>
  Int16Array.from(positions, (v) => Math.max(-32768, Math.min(32767, Math.round(v * 10))));

export const unpackShape = (packed: Int16Array): Float32Array => Float32Array.from(packed, (v) => v / 10);
