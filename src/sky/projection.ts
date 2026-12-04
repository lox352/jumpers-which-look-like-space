import { Garment, Kind, Piece } from "../garment/garment";
import { DirectionIndex, indexDirections } from "./chart";
import { foldStrips } from "./fold";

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
 * - Even: equal areas of knitting hold equal areas of sky, as nearly as
 *   they can while each patch keeps its shape: see even.ts.
 */

/** And a third, the conformal one: see conformal.ts. The even and conformal ones cut each sleeve's sky down the underarm, or fold it there: see fold.ts. */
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
 * the yoke and body together, and each sleeve by itself. The even and
 * conformal projections lay each its own sky, so a star can be on the
 * jumper more than once; the radial one lays one sky over the whole jumper.
 * A sleeve's sky may be folded under the arm (see fold.ts), and then the
 * folded strip is a surface of its own, so a star there is beaded on it as
 * well as on the rest of the sleeve. By stitch, which one it is on: 0 for
 * the yoke and body, 1 and 2 for the wearer's right and left sleeves, 3 and
 * 4 for their folded strips, or -1 for a rib.
 */
export const SHEETS = 5;
export const sheetsOf = (g: Garment, folded = true): Int8Array => {
  const sheets = Int8Array.from(g.piece, (p, s) =>
    g.kind[s] === Kind.Rib ? -1 : p === Piece.SleeveRight ? 1 : p === Piece.SleeveLeft ? 2 : 0);
  if (folded) foldStrips(g).forEach((strips, sleeve) => {
    for (const { start, length, half } of strips) {
      for (let k = 0; k < half; k++) sheets[start + k] = sheets[start + length - 1 - k] = 3 + sleeve;
    }
  });
  return sheets;
};

/**
 * Where a star could be beaded in more than one place - on a sleeve and on
 * the side of the body under it, which look out at the same sky - whether it
 * is beaded on each, or only once, on the place farthest out from the
 * jumper's upright axis.
 */
export type UnderArms = "both" | "once";

/** Each stitch's distance from the jumper's upright axis, through its centre. */
export const fromTheAxis = (g: Garment, positions: Float32Array): Float32Array =>
  Float32Array.from({ length: g.count }, (_, i) => Math.hypot(positions[3 * i] - g.centre[0], positions[3 * i + 2] - g.centre[2]));

/** A projection ready to chart: every stitch's direction, filed, and the stitches stars may be put on, filed. */
export interface Projection {
  directions: Float32Array;
  index: DirectionIndex;
  /** Filed by sky: one for the whole jumper, or one for each surface a star may go on. A star goes on each it falls on, */
  beads: DirectionIndex[];
  /** or, given each stitch's distance from the upright axis (see fromTheAxis), only on the farthest out of them. */
  once?: Float32Array;
}

export interface PrepareOptions {
  /** From the radial projection: which stitches show from outside (see outermost). The rest lie under a sleeve. */
  shows?: Uint8Array;
  /** Which sheet each stitch is on, where the sky is laid on each whole (see sheetsOf). */
  sheets?: Int8Array;
  /** Each stitch's distance from the upright axis, if each star is to be beaded only once: see Projection. */
  once?: Float32Array;
}

export const prepare = (directions: Float32Array, options: PrepareOptions = {}): Projection => {
  const { shows, sheets, once } = options;
  // Every stitch's sky; for the stars, the stitches that may take one, on each surface.
  const index = indexDirections(directions);
  const only = (keep: (stitch: number) => boolean) =>
    indexDirections(Float32Array.from(directions, (v, k) => (keep(Math.floor(k / 3)) ? v : 0)));
  if (sheets) return { directions, index, beads: Array.from({ length: SHEETS }, (_, sheet) => only((i) => sheets[i] === sheet)), once };
  if (!shows) return { directions, index, beads: [index] };
  // From the chest: the fabric under the sleeves filed apart from what shows, so a star the sleeve takes can go on the body under it too.
  let under = false;
  for (let i = 0; i < shows.length && !under; i++) under = !shows[i] && (directions[3 * i] !== 0 || directions[3 * i + 1] !== 0 || directions[3 * i + 2] !== 0);
  const outside = only((i) => shows[i] === 1);
  return { directions, index, beads: under ? [outside, only((i) => !shows[i])] : [outside], once };
};
