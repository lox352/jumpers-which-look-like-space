import figures from "../data/constellations.json";
import { Garment } from "../garment/garment";
import { unitVector } from "./catalogue";
import { DirectionIndex, nearestStitch } from "./chart";
import { Matrix, apply, mirrorOf, multiply, transpose } from "./rotation";

/*
 * The constellations' stick figures, embroidered over the knitting once it
 * is done: a line of chain stitch from star to star, through the stitches
 * that show the sky along the way.
 *
 * Each line of a figure is followed along its great circle, a fraction of a
 * stitch at a time, and every step put on the stitch that looks nearest it,
 * as the stars are. Where the sky leaves the knitting - into the neck, past
 * a hem or a cuff, or round under an arm, where the next stitch is not the
 * stitch beside this one - the thread is fastened off, and starts again
 * where the line comes back.
 */

export interface Constellation {
  id: string;
  /** Each line of its figure, as unit vectors in the sky. */
  lines: [number, number, number][][];
}

export const constellations: Constellation[] = (figures as [string, number[][][]][]).map(([id, lines]) => ({
  id,
  lines: lines.map((line) => line.map(([ra, dec]) => unitVector(ra, dec))),
}));

export interface Embroidery {
  /** Runs of stitches the thread passes over, in order, each worked in one length of thread. */
  paths: number[][];
  /** The length of the lines on the knitting, in cm. */
  lengthCm: number;
  /** The constellations with any of their figure on the jumper. */
  figures: number;
}

/** About a sixth of a stitch, at the stitches' size on the sky. */
const STEP = (0.15 * Math.PI) / 180;

export const embroider = (
  g: Garment,
  positions: Float32Array,
  index: DirectionIndex,
  rotation: Matrix,
  mirrored: boolean,
): Embroidery => {
  const toJumper = transpose(multiply(rotation, mirrorOf(mirrored)));
  const reach = 3 * Math.max(g.stitchCm, g.rowCm);
  const apart = (a: number, b: number) =>
    Math.hypot(positions[3 * a] - positions[3 * b], positions[3 * a + 1] - positions[3 * b + 1], positions[3 * a + 2] - positions[3 * b + 2]);
  const paths: number[][] = [];
  let shown = 0;
  for (const figure of constellations) {
    const before = paths.length;
    for (const line of figure.lines) {
      let path: number[] = [];
      const close = () => {
        if (path.length > 1) paths.push(path);
        path = [];
      };
      for (let k = 0; k + 1 < line.length; k++) {
        const a = apply(toJumper, line[k]), b = apply(toJumper, line[k + 1]);
        const angle = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
        const steps = Math.max(1, Math.ceil(angle / STEP));
        const sin = Math.sin(angle) || 1;
        for (let t = k === 0 ? 0 : 1; t <= steps; t++) {
          const f = t / steps;
          // Along the great circle.
          const wa = angle ? Math.sin((1 - f) * angle) / sin : 1 - f, wb = angle ? Math.sin(f * angle) / sin : f;
          const s = nearestStitch(index, wa * a[0] + wb * b[0], wa * a[1] + wb * b[1], wa * a[2] + wb * b[2]);
          if (s < 0) { close(); continue; }
          const last = path[path.length - 1];
          if (s === last) continue;
          // Back to where it just was: a tie between two stitches, not a step back.
          if (path.length > 1 && path[path.length - 2] === s) continue;
          if (last !== undefined && apart(last, s) > reach) close();
          path.push(s);
        }
      }
      close();
    }
    if (paths.length > before) shown++;
  }
  let lengthCm = 0;
  for (const path of paths) for (let k = 1; k < path.length; k++) lengthCm += apart(path[k - 1], path[k]);
  return { paths, lengthCm, figures: shown };
};

/** Thread to embroider it in chain stitch: about four times the length of the lines, and a little to fasten each run. */
export const threadMetres = (e: Embroidery) => Math.ceil((e.lengthCm * 4 + e.paths.length * 20) / 100);
