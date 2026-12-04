import { Garment, Kind, Piece } from "../garment/garment";

/*
 * Settling a jumper on a body.
 *
 * The drawn jumper is put over the body, worn, and let go. Each stitch is a
 * particle. Neighbours along a round, and each stitch and the one it was
 * worked into, are tied by ropes: they can come closer, as knitting bunches,
 * but not further apart than a stitch's width or a round's height. Ribs
 * pull in, a quarter narrower. Ties two stitches apart, along the round and
 * down it, resist folding a little either way. Gravity pulls down, and the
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

const tiesOf = (g: Garment): Ties => {
  const a: number[] = [], b: number[] = [], rest: number[] = [], low: number[] = [], stiffness: number[] = [];
  const tie = (i: number, j: number, length: number, shortest: number, k: number) => {
    a.push(i); b.push(j); rest.push(length); low.push(shortest); stiffness.push(k);
  };
  const width = (i: number) => g.stitchCm * (g.kind[i] === Kind.Rib ? 0.75 : 1);
  for (const round of g.rounds) {
    for (let k = 0; k < round.length; k++) {
      const i = round.start + k, j = round.start + ((k + 1) % round.length), l = round.start + ((k + 2) % round.length);
      tie(i, j, width(i), COURSE_BUNCH * width(i), 1);
      tie(i, l, 2 * width(i), 2 * width(i), 0.08);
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

export const settle = (g: Garment, body: Body, options: SettleOptions = {}): Float32Array => {
  const steps = options.steps ?? 2000;
  const iterations = options.iterations ?? 6;
  const n = g.count;
  const inflate = options.inflate ?? 3;
  const lift = options.lift ?? 3;
  const x = Float64Array.from(g.position, (v, k) => v + g.normal[k] * inflate + (k % 3 === 1 ? lift : 0));
  const previous = Float64Array.from(x);
  const ties = tiesOf(g);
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
