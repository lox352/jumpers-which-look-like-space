import { Garment } from "./garment";

/*
 * A shape settled on a body, carried over to the same jumper knitted at
 * another tension.
 *
 * Settling a jumper on a body is a long physics run, done once for each
 * yoke and size at the standard tension and shipped with the site. Another
 * tension makes the same jumper - the same measurements, the same pieces -
 * out of more or fewer, taller or shorter stitches, and it lies on the body
 * the same way. So each of its stitches takes its place from the settled
 * stitches at the same place: in the same piece, the same way down it (a
 * round part way between two settled rounds is put part way between them),
 * and the same way round (by the stitches' fractions round their rounds,
 * between the two settled stitches either side of it). Carried over to the
 * standard tension itself, every stitch lands on its own settled place.
 *
 * Done in the page, in a few milliseconds: nothing has to be settled anew.
 */

/** Each piece's rounds, in order. */
const roundsByPiece = (g: Garment) => {
  const out = new Map<number, number[]>();
  g.rounds.forEach((r, k) => {
    const list = out.get(r.piece);
    if (list) list.push(k);
    else out.set(r.piece, [k]);
  });
  return out;
};

/** Into `out`, the place at fraction t round a settled round, between the two stitches either side of it, round the join. */
const roundAt = (g: Garment, positions: Float32Array, round: number, t: number, out: Float32Array, o: number, weight: number) => {
  const { start, length } = g.rounds[round];
  const f = g.fraction;
  // The first stitch past t, by halving: fractions rise along a round.
  let lo = 0, hi = length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (f[start + mid] <= t) lo = mid + 1; else hi = mid;
  }
  const b = lo % length, a = (lo - 1 + length) % length;
  let fa = f[start + a], fb = f[start + b];
  let tt = t;
  if (lo === 0) fa -= 1;
  if (lo === length) { fb += 1; }
  if (fb - fa <= 0) { fa = fb - 1; }
  if (tt < fa) tt += 1;
  const w = fb > fa ? Math.min(1, Math.max(0, (tt - fa) / (fb - fa))) : 0;
  for (let k = 0; k < 3; k++) {
    out[o + k] += weight * ((1 - w) * positions[3 * (start + a) + k] + w * positions[3 * (start + b) + k]);
  }
};

export const transferShape = (target: Garment, reference: Garment, positions: Float32Array): Float32Array => {
  const out = new Float32Array(target.count * 3);
  const theirs = roundsByPiece(reference), ours = roundsByPiece(target);
  for (const [piece, rounds] of ours) {
    const settled = theirs.get(piece);
    if (!settled) {
      // No such piece settled: leave it where it was knitted.
      for (const k of rounds) {
        const { start, length } = target.rounds[k];
        out.set(target.position.subarray(3 * start, 3 * (start + length)), 3 * start);
      }
      continue;
    }
    const nt = rounds.length, nr = settled.length;
    rounds.forEach((k, j) => {
      const u = Math.min(nr - 1, Math.max(0, ((j + 0.5) / nt) * nr - 0.5));
      const r0 = Math.floor(u), r1 = Math.min(nr - 1, r0 + 1), w = u - r0;
      const { start, length } = target.rounds[k];
      for (let i = start; i < start + length; i++) {
        const t = target.fraction[i];
        roundAt(reference, positions, settled[r0], t, out, 3 * i, 1 - w);
        if (w > 0) roundAt(reference, positions, settled[r1], t, out, 3 * i, w);
      }
    });
  }
  return out;
};
