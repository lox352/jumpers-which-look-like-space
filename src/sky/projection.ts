import { Garment, Kind, Piece } from "../garment/garment";
import { DirectionIndex, indexDirections, nearestStitch } from "./chart";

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
 *   of stitches, evenly spaced over the knitting and tied to their
 *   neighbours in it, spread over the sphere - ties pulling like springs,
 *   every point pushing every other away - and then carrying each stitch
 *   smoothly along with the points of the net round it.
 */

/** And a third, the conformal one: see conformal.ts. */
export type ProjectionKind = "radial" | "even" | "conformal";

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

/**
 * The surfaces a projection may lay a whole sky on, each a sphere's worth:
 * the yoke and body together, and each sleeve by itself. The conformal
 * projection lays each its own sky, so a star can be on the jumper more than once; the others
 * lay one sky over the whole jumper. By stitch, which one it is on, or -1
 * for a rib.
 */
export const SHEETS = 3;
export const sheetsOf = (g: Garment): Int8Array => Int8Array.from(g.piece, (p, s) =>
  g.kind[s] === Kind.Rib ? -1 : p === Piece.SleeveRight ? 1 : p === Piece.SleeveLeft ? 2 : 0);

/**
 * Where the side of the body under each arm looks out at the same sky as the
 * sleeve over it: whether both take its stars, or only the sleeve does.
 */
export type UnderArms = "both" | "sleeve";

/** A projection ready to chart: every stitch's direction, filed, and the stitches stars may be put on, filed. */
export interface Projection {
  directions: Float32Array;
  index: DirectionIndex;
  /** Filed by sky: one for the whole jumper, or one for each surface a star may go on. A star goes on each it falls on. */
  beads: DirectionIndex[];
  /** How many fabric stitches give their stars to the sleeve over them: see UnderArms. */
  covered: number;
}

export interface PrepareOptions {
  /** From the radial projection: which stitches show from outside (see outermost). The rest lie under a sleeve. */
  shows?: Uint8Array;
  /** Which sheet each stitch is on, where the sky is laid on each whole (see sheetsOf). */
  sheets?: Int8Array;
  /** Default both. */
  underArms?: UnderArms;
}

export const prepare = (directions: Float32Array, options: PrepareOptions = {}): Projection => {
  const { shows, sheets, underArms = "both" } = options;
  // Every stitch's sky; for the stars, the stitches that may take one, on each surface.
  const index = indexDirections(directions);
  const only = (keep: (stitch: number) => boolean) =>
    indexDirections(Float32Array.from(directions, (v, k) => (keep(Math.floor(k / 3)) ? v : 0)));
  const looks = (i: number) => directions[3 * i] !== 0 || directions[3 * i + 1] !== 0 || directions[3 * i + 2] !== 0;
  if (sheets) {
    const beads = Array.from({ length: SHEETS }, (_, sheet) => only((i) => sheets[i] === sheet));
    if (underArms === "both") return { directions, index, beads, covered: 0 };
    // The body's stitches that look where a sleeve's do leave their stars to the sleeve.
    const under = new Uint8Array(sheets.length);
    let covered = 0;
    for (let i = 0; i < sheets.length; i++) {
      if (sheets[i] !== 0 || !looks(i)) continue;
      const [x, y, z] = [directions[3 * i], directions[3 * i + 1], directions[3 * i + 2]];
      if (beads.slice(1).some((sleeve) => nearestStitch(sleeve, x, y, z) >= 0)) { under[i] = 1; covered++; }
    }
    beads[0] = only((i) => sheets[i] === 0 && !under[i]);
    return { directions, index, beads, covered };
  }
  if (!shows) return { directions, index, beads: [index], covered: 0 };
  let under = 0;
  for (let i = 0; i < shows.length; i++) if (!shows[i] && looks(i)) under++;
  const outside = only((i) => shows[i] === 1);
  if (underArms === "sleeve") return { directions, index, beads: [outside], covered: under };
  // Both: the fabric under the sleeves filed apart, so a star the sleeve takes goes on the body under it as well.
  return { directions, index, beads: under ? [outside, only((i) => !shows[i])] : [outside], covered: 0 };
};

export interface EvenOptions {
  positions?: Float32Array;
  nodes?: number;
  iterations?: number;
  onProgress?: (fraction: number) => void;
}

/** Every fabric stitch's neighbours in the knitting - either side along its round, above and below - and how far. */
const fabricGraph = (g: Garment) => {
  const fabric = (i: number) => g.kind[i] !== Kind.Rib;
  const lists: number[][] = Array.from({ length: g.count }, () => []);
  const link = (a: number, b: number) => {
    if (a === b || !fabric(a) || !fabric(b)) return;
    lists[a].push(b);
    lists[b].push(a);
  };
  for (const round of g.rounds) {
    if (round.length < 2) continue;
    for (let k = 0; k < round.length; k++) link(round.start + k, round.start + ((k + 1) % round.length));
  }
  for (let i = 0; i < g.count; i++) if (g.below[i] >= 0) link(i, g.below[i]);
  const start = new Int32Array(g.count + 1);
  for (let i = 0; i < g.count; i++) start[i + 1] = start[i] + lists[i].length;
  const next = new Int32Array(start[g.count]);
  const length = new Float32Array(start[g.count]);
  for (let i = 0; i < g.count; i++) {
    lists[i].forEach((j, k) => {
      next[start[i] + k] = j;
      // Along a round, a stitch's width; up a wale, a round's height.
      length[start[i] + k] = g.round[i] === g.round[j] ? g.stitchCm : g.rowCm;
    });
  }
  return { start, next, length };
};

/** A binary heap of (distance, stitch), nearest first. */
class Queue {
  private d: number[] = [];
  private s: number[] = [];
  get size() { return this.d.length; }
  push(distance: number, stitch: number) {
    const { d, s } = this;
    let k = d.length;
    d.push(distance); s.push(stitch);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (d[p] <= d[k]) break;
      [d[p], d[k]] = [d[k], d[p]]; [s[p], s[k]] = [s[k], s[p]];
      k = p;
    }
  }
  pop(): [number, number] {
    const { d, s } = this;
    const top: [number, number] = [d[0], s[0]];
    const ld = d.pop()!, ls = s.pop()!;
    if (d.length) {
      d[0] = ld; s[0] = ls;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < d.length && d[l] < d[m]) m = l;
        if (r < d.length && d[r] < d[m]) m = r;
        if (m === k) break;
        [d[m], d[k]] = [d[k], d[m]]; [s[m], s[k]] = [s[k], s[m]];
        k = m;
      }
    }
    return top;
  }
}

export const even = (garment: Garment, options: EvenOptions = {}): Float32Array => {
  const want = options.nodes ?? 1100;
  const iterations = options.iterations ?? 360;
  const positions = options.positions ?? garment.position;
  const start = radial(garment, positions);
  const graph = fabricGraph(garment);
  const isFabric = (i: number) => garment.kind[i] !== Kind.Rib;

  // The net: stitches on an even, staggered grid over the knitting itself - so many rounds apart, and so many
  // stitches apart along a round, as make the same distance in the fabric each way.
  let fabricCount = 0;
  for (let i = 0; i < garment.count; i++) if (isFabric(i)) fabricCount++;
  const spacing = Math.sqrt((fabricCount * garment.stitchCm * garment.rowCm) / want);
  const everyRounds = Math.max(1, Math.round(spacing / garment.rowCm));
  const everyStitches = Math.max(1, Math.round(spacing / garment.stitchCm));
  const nodeStitch: number[] = [];
  let row = 0;
  garment.rounds.forEach((round, r) => {
    if (round.rib || r % everyRounds !== 0) return;
    const offset = row++ % 2 ? Math.floor(everyStitches / 2) : 0;
    for (let k = offset; k < round.length; k += everyStitches) nodeStitch.push(round.start + k);
  });
  const n = nodeStitch.length;

  // Each stitch belongs to the node nearest it through the knitting; nodes whose stitches meet are tied.
  const owner = new Int32Array(garment.count).fill(-1);
  const reached = new Float64Array(garment.count).fill(Infinity);
  const queue = new Queue();
  nodeStitch.forEach((s, k) => { owner[s] = k; reached[s] = 0; queue.push(0, s); });
  while (queue.size) {
    const [d, s] = queue.pop();
    if (d > reached[s]) continue;
    for (let e = graph.start[s]; e < graph.start[s + 1]; e++) {
      const t = graph.next[e], dt = d + graph.length[e];
      if (dt < reached[t]) { reached[t] = dt; owner[t] = owner[s]; queue.push(dt, t); }
    }
  }
  const tied = new Set<number>();
  for (let s = 0; s < garment.count; s++) {
    if (owner[s] < 0) continue;
    for (let e = graph.start[s]; e < graph.start[s + 1]; e++) {
      const a = owner[s], b = owner[graph.next[e]];
      if (b >= 0 && a !== b) tied.add(a < b ? a * n + b : b * n + a);
    }
  }
  const edges: (readonly [number, number])[] = [...tied].map((key) => [Math.floor(key / n), key % n] as const);

  // The knitting is open at the neck, the hem and the cuffs. Left open, the nodes round each opening, pulled
  // from one side only, would stretch it over a great part of the sky, and the rounds near it round wide bands
  // of it. Each opening is closed by one more node, tied to every node round its edge: the edge draws in to as
  // many nodes' spacing as it has nodes, and the sky inside it, which falls in the opening, is about as much as
  // the opening's own area would hold.
  const openings = new Map<number, Set<number>>();
  for (let s = 0; s < garment.count; s++) {
    if (owner[s] < 0) continue;
    const ribs: number[] = [];
    const b = garment.below[s];
    if (b >= 0 && !isFabric(b)) ribs.push(b);
    ribs.forEach((r) => {
      if (!openings.has(garment.piece[r])) openings.set(garment.piece[r], new Set());
      openings.get(garment.piece[r])!.add(owner[s]);
    });
  }
  for (let i = 0; i < garment.count; i++) {
    const b = garment.below[i];
    if (b >= 0 && !isFabric(i) && isFabric(b) && owner[b] >= 0) {
      if (!openings.has(garment.piece[i])) openings.set(garment.piece[i], new Set());
      openings.get(garment.piece[i])!.add(owner[b]);
    }
  }
  const N = n + openings.size;
  const x = new Float64Array(N * 3);
  nodeStitch.forEach((s, k) => { x[3 * k] = start[3 * s]; x[3 * k + 1] = start[3 * s + 1]; x[3 * k + 2] = start[3 * s + 2]; });
  [...openings.values()].forEach((edge, h) => {
    const c = n + h;
    for (const k of edge) {
      edges.push([k, c]);
      x[3 * c] += x[3 * k]; x[3 * c + 1] += x[3 * k + 1]; x[3 * c + 2] += x[3 * k + 2];
    }
    normaliseAt(x, c);
  });
  // A gentle spread to begin from, so no two nodes start on top of each other.
  for (let k = 0; k < N; k++) {
    const jitter = 1e-3 * Math.sin(k * 12.9898);
    x[3 * k] += jitter; x[3 * k + 1] -= jitter; normaliseAt(x, k);
  }

  // Fruchterman-Reingold on the sphere: spacing K is what N points evenly spread would have.
  const K = Math.sqrt((4 * Math.PI) / N);
  const force = new Float64Array(N * 3);
  for (let it = 0; it < iterations; it++) {
    force.fill(0);
    for (let a = 0; a < N; a++) {
      const ax = x[3 * a], ay = x[3 * a + 1], az = x[3 * a + 2];
      for (let b = a + 1; b < N; b++) {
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
    for (let k = 0; k < N; k++) {
      let fx = force[3 * k], fy = force[3 * k + 1], fz = force[3 * k + 2];
      // Only the part along the sphere moves a point.
      const radialPart = fx * x[3 * k] + fy * x[3 * k + 1] + fz * x[3 * k + 2];
      fx -= radialPart * x[3 * k]; fy -= radialPart * x[3 * k + 1]; fz -= radialPart * x[3 * k + 2];
      const f = Math.hypot(fx, fy, fz) || 1;
      const step = Math.min(f, temperature) / f;
      x[3 * k] += fx * step; x[3 * k + 1] += fy * step; x[3 * k + 2] += fz * step;
      normaliseAt(x, k);
    }
    if (options.onProgress && it % 20 === 0) options.onProgress((0.9 * it) / iterations);
  }

  // The spread has no reason to keep the jumper's frame: turn it back, as nearly as a rotation can, onto
  // where the radial projection looks, so that the neck is still up and the chest still forward.
  alignTo(x, nodeStitch.map((s) => [start[3 * s], start[3 * s + 1], start[3 * s + 2]] as const));

  // Every stitch follows the net smoothly: each node reaches out through the knitting to twice the net's
  // spacing, its pull fading to nothing there, and a stitch looks the way of the nodes that reach it, weighted.
  const reach = 2 * spacing;
  const sum = new Float64Array(garment.count * 3);
  const weight = new Float64Array(garment.count);
  const seen = new Float64Array(garment.count).fill(Infinity);
  const touched: number[] = [];
  for (let k = 0; k < n; k++) {
    const s0 = nodeStitch[k];
    seen[s0] = 0;
    touched.push(s0);
    queue.push(0, s0);
    while (queue.size) {
      const [d, s] = queue.pop();
      if (d > seen[s]) continue;
      const u = d / reach, w = (1 - u * u) ** 2;
      sum[3 * s] += w * x[3 * k]; sum[3 * s + 1] += w * x[3 * k + 1]; sum[3 * s + 2] += w * x[3 * k + 2];
      weight[s] += w;
      for (let e = graph.start[s]; e < graph.start[s + 1]; e++) {
        const t = graph.next[e], dt = d + graph.length[e];
        if (dt < reach && dt < seen[t]) {
          if (seen[t] === Infinity) touched.push(t);
          seen[t] = dt;
          queue.push(dt, t);
        }
      }
    }
    for (const s of touched) seen[s] = Infinity;
    touched.length = 0;
  }

  const out = new Float32Array(garment.count * 3);
  for (let s = 0; s < garment.count; s++) {
    if (!isFabric(s)) continue;
    let vx = sum[3 * s], vy = sum[3 * s + 1], vz = sum[3 * s + 2];
    if (!weight[s]) {
      // Nothing near enough through the knitting (a scrap cut off by ribbing): the node it belongs to, or the radial way.
      const k = owner[s];
      if (k >= 0) { vx = x[3 * k]; vy = x[3 * k + 1]; vz = x[3 * k + 2]; } else { vx = start[3 * s]; vy = start[3 * s + 1]; vz = start[3 * s + 2]; }
    }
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
export function alignTo(x: Float64Array, targets: (readonly [number, number, number])[]) {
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
