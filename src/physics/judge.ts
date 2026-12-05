import { Garment, Piece } from "../garment/garment";

/*
 * Judging a settle by numbers, so that a change to it can be scored rather
 * than eyeballed: the earth site's measures (its experiments/settle), made
 * for these jumpers. Lengths are in cm unless they say otherwise.
 *
 * - **Creases**, at the back: for each stitch with a stitch either side of
 *   it along its round, or above and below it in its column, how far it is
 *   from the middle of those two (the second difference, small on a smooth
 *   curve over the body, large at a fold), in mm, and the share that bend by
 *   more than 30 degrees there.
 * - **Rings**: how far round the neck, the hem and the cuffs hang, at their
 *   edge, the middle of their rib, and the round of plain knitting next to it.
 * - **Facing in**: stitches whose face, along the round and down the column,
 *   points into the jumper rather than out of it.
 * - **The neck**: its edge's length round, and its height at the front and the back.
 * - **The hem**: its height in four quarters, which shows a lean.
 * - **Gaps**: each stitch from the one it is worked into, in stitches (the
 *   larger of a stitch's width and a round's height): the 99th centile and
 *   the worst, a piece at a time. More than two or so is a slit.
 */

export const PIECE_KEYS = ["neck", "yoke", "body", "hem", "sleeve right", "cuff right", "sleeve left", "cuff left"];

const dist = (p: Float32Array, a: number, b: number) =>
  Math.hypot(p[3 * a] - p[3 * b], p[3 * a + 1] - p[3 * b + 1], p[3 * a + 2] - p[3 * b + 2]);

/** Each piece's rounds, in order. */
const roundsOf = (g: Garment, piece: number) => g.rounds.map((r, k) => ({ ...r, k })).filter((r) => r.piece === piece);

const roundLength = (g: Garment, p: Float32Array, k: number) => {
  const { start, length } = g.rounds[k];
  let l = 0;
  for (let i = 0; i < length; i++) l += dist(p, start + i, start + ((i + 1) % length));
  return l;
};

export interface Crease { rmsMm: number; bent: number }

/** How creased the back of the yoke and the body are, along their rounds and down their columns. */
export const creases = (g: Garment, p: Float32Array, span = 1) => {
  // The one stitch worked into each, if just one is: down a column, an increase's two are no column.
  const above = new Int32Array(g.count).fill(-1);
  const children = new Int32Array(g.count);
  for (let s = 0; s < g.count; s++) if (g.below[s] >= 0) { children[g.below[s]]++; above[g.below[s]] = s; }
  const out: Record<string, { along: Crease; down: Crease }> = {};
  for (const piece of [Piece.Yoke, Piece.Body]) {
    const sums = { along: [0, 0, 0], down: [0, 0, 0] };
    const add = (into: number[], i: number, a: number, c: number) => {
      let sq = 0, uv = 0, uu = 0, vv = 0;
      for (let q = 0; q < 3; q++) {
        const d = p[3 * i + q] - (p[3 * a + q] + p[3 * c + q]) / 2;
        const u = p[3 * i + q] - p[3 * a + q], v = p[3 * c + q] - p[3 * i + q];
        sq += d * d; uv += u * v; uu += u * u; vv += v * v;
      }
      into[0] += sq;
      into[1] += uv / (Math.sqrt(uu * vv) || 1) < Math.cos(Math.PI / 6) ? 1 : 0;
      into[2]++;
    };
    for (const r of roundsOf(g, piece)) {
      if (r.length < 2 * span + 1) continue;
      for (let k = 0; k < r.length; k++) {
        const i = r.start + k;
        // The back: behind the middle of the trunk.
        if (p[3 * i + 2] > -2 || (r.open && (k < span || k + span >= r.length))) continue;
        add(sums.along, i, r.start + ((k - span + r.length) % r.length), r.start + ((k + span) % r.length));
        let d = i, u = i;
        for (let q = 0; q < span; q++) {
          d = d >= 0 ? g.below[d] : -1;
          u = u >= 0 && children[u] === 1 ? above[u] : -1;
        }
        if (d >= 0 && u >= 0) add(sums.down, i, d, u);
      }
    }
    const of = ([sq, bent, n]: number[]): Crease => ({ rmsMm: Math.sqrt(sq / (n || 1)) * 10, bent: bent / (n || 1) });
    out[PIECE_KEYS[piece]] = { along: of(sums.along), down: of(sums.down) };
  }
  return out;
};

/** How far round each edge hangs: the edge, the middle of its rib, and the plain round beside the rib. */
export const rings = (g: Garment, p: Float32Array) => {
  const out: Record<string, { edge: number; midRib: number; beside: number }> = {};
  const edge = (rib: number, beside: number, top: boolean) => {
    const ribs = roundsOf(g, rib), next = roundsOf(g, beside);
    if (!ribs.length || !next.length) return;
    out[PIECE_KEYS[rib]] = {
      edge: roundLength(g, p, (top ? ribs[0] : ribs[ribs.length - 1]).k),
      midRib: roundLength(g, p, ribs[ribs.length >> 1].k),
      beside: roundLength(g, p, (top ? next[0] : next[next.length - 1]).k),
    };
  };
  edge(Piece.Neck, Piece.Yoke, true);
  edge(Piece.Hem, Piece.Body, false);
  edge(Piece.CuffRight, Piece.SleeveRight, false);
  edge(Piece.CuffLeft, Piece.SleeveLeft, false);
  return out;
};

/** Stitches whose face points into the jumper: out of every hundred, a piece at a time. */
export const facingIn = (g: Garment, p: Float32Array) => {
  const tally = PIECE_KEYS.map(() => [0, 0]);
  for (const r of g.rounds) {
    if (r.length < 3) continue;
    const c = [0, 0, 0];
    for (let i = r.start; i < r.start + r.length; i++) for (let q = 0; q < 3; q++) c[q] += p[3 * i + q] / r.length;
    for (let k = 0; k < r.length; k++) {
      const s = r.start + k, b = g.below[s];
      if (b < 0 || (r.open && (k === 0 || k === r.length - 1))) continue;
      const prev = r.start + ((k - 1 + r.length) % r.length), next = r.start + ((k + 1) % r.length);
      const a = [0, 1, 2].map((q) => p[3 * next + q] - p[3 * prev + q]);
      const u = [0, 1, 2].map((q) => p[3 * s + q] - p[3 * b + q]);
      const n = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]];
      const out = n[0] * (p[3 * s] - c[0]) + n[1] * (p[3 * s + 1] - c[1]) + n[2] * (p[3 * s + 2] - c[2]);
      tally[r.piece][0] += out < 0 ? 1 : 0;
      tally[r.piece][1]++;
    }
  }
  // Which way is out is the way most of a piece faces: the rest face in.
  return Object.fromEntries(tally.map(([inward, n], piece) => [PIECE_KEYS[piece], (100 * Math.min(inward, n - inward)) / (n || 1)]));
};

/** The neck's edge: its length round, and its height at the front and the back. */
export const neckRing = (g: Garment, p: Float32Array) => {
  const r = roundsOf(g, Piece.Neck)[0];
  let front = r.start, back = r.start;
  for (let i = r.start; i < r.start + r.length; i++) {
    if (p[3 * i + 2] > p[3 * front + 2]) front = i;
    if (p[3 * i + 2] < p[3 * back + 2]) back = i;
  }
  return { length: roundLength(g, p, r.k), front: p[3 * front + 1], back: p[3 * back + 1] };
};

/** The hem's lowest round, its height by quarter: front, the wearer's left, back, the wearer's right. */
export const hem = (g: Garment, p: Float32Array) => {
  const rs = roundsOf(g, Piece.Hem);
  const r = rs[rs.length - 1];
  const sums: Record<string, number[]> = { front: [0, 0], left: [0, 0], back: [0, 0], right: [0, 0] };
  for (let i = r.start; i < r.start + r.length; i++) {
    const a = (Math.atan2(p[3 * i], p[3 * i + 2]) * 180) / Math.PI;
    const key = Math.abs(a) < 45 ? "front" : Math.abs(a) > 135 ? "back" : a > 0 ? "left" : "right";
    sums[key][0] += p[3 * i + 1];
    sums[key][1]++;
  }
  return Object.fromEntries(Object.entries(sums).map(([key, [y, n]]) => [key, y / (n || 1)]));
};

/** Each stitch from the one it is worked into, in stitches: a piece's 99th centile and worst. */
export const gaps = (g: Garment, p: Float32Array) => {
  const unit = Math.max(g.stitchCm, g.rowCm);
  const byPiece = PIECE_KEYS.map(() => [] as number[]);
  for (let s = 0; s < g.count; s++) {
    for (const parent of [g.into[s], g.intoSecond[s]]) if (parent >= 0) byPiece[g.piece[s]].push(dist(p, s, parent) / unit);
  }
  return Object.fromEntries(byPiece.filter((d) => d.length).map((d) => {
    d.sort((a, b) => a - b);
    return [PIECE_KEYS[byPiece.indexOf(d)], { p99: d[Math.floor(0.99 * (d.length - 1))], worst: d[d.length - 1] }];
  }));
};

/** The worst gap anywhere, in stitches. */
export const worstGap = (g: Garment, p: Float32Array) =>
  Math.max(...Object.values(gaps(g, p)).map((v) => v.worst));
