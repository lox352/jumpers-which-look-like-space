import figures from "../data/constellations.json";
import { Garment } from "../garment/garment";
import { unitVector } from "./catalogue";
import { DirectionIndex, landings, nearestStitch } from "./chart";
import { Matrix, apply, mirrorOf, multiply, transpose } from "./rotation";

/*
 * The constellations' stick figures, embroidered over the knitting once it
 * is done: a straight line of chain stitch from each star to the next.
 *
 * Each line of a figure is followed along its great circle, a fraction of a
 * stitch at a time, and every step put on the stitch that looks nearest it,
 * as the stars are. That says where the line lies on the knitting, and
 * where it leaves it: into the neck, past a hem or a cuff, or round under an
 * arm, where the next stitch is not the stitch beside this one. There the
 * thread is fastened off, and starts again where the line comes back. What
 * is embroidered is straight: from a star, or where the line comes onto the
 * knitting, to the next star, or where it leaves.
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

/** One straight stretch of a figure's line over the knitting. */
export interface Stretch {
  /** Which constellation, by index into constellations. */
  figure: number;
  /**
   * The stitches the line passes over, from one end to the other. Only the
   * ends are embroidered to: the rest say where the straight line lies, on a
   * jumper that is not flat.
   */
  stitches: number[];
  /** Whether each end is a star of the figure, rather than where the line leaves the knitting. */
  fromStar: boolean;
  toStar: boolean;
}

export interface Embroidery {
  stretches: Stretch[];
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
  index: DirectionIndex | DirectionIndex[],
  rotation: Matrix,
  mirrored: boolean,
  once?: Float32Array,
): Embroidery => {
  // On each surface the sky is laid on, its own figures; or, with `once`, each step of a line only on the
  // farthest out of its places, as the stars are: see chartSky.
  const sheets = Array.isArray(index) ? index : [index];
  const pickers: ((x: number, y: number, z: number) => number)[] = once
    ? [(x, y, z) => landings(sheets, x, y, z, once)[0] ?? -1]
    : sheets.map((sheet) => (x, y, z) => nearestStitch(sheet, x, y, z));
  const toJumper = transpose(multiply(rotation, mirrorOf(mirrored)));
  const reach = 3 * Math.max(g.stitchCm, g.rowCm);
  const apart = (a: number, b: number) =>
    Math.hypot(positions[3 * a] - positions[3 * b], positions[3 * a + 1] - positions[3 * b + 1], positions[3 * a + 2] - positions[3 * b + 2]);
  const stretches: Stretch[] = [];
  const shown = new Set<number>();
  for (const pick of pickers) constellations.forEach((figure, f) => {
    for (const line of figure.lines) {
      for (let k = 0; k + 1 < line.length; k++) {
        const a = apply(toJumper, line[k]), b = apply(toJumper, line[k + 1]);
        const angle = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
        const steps = Math.max(1, Math.ceil(angle / STEP));
        const sin = Math.sin(angle) || 1;
        let path: number[] = [];
        let fromStar = true;
        const close = (toStar: boolean) => {
          if (path.length > 1) { stretches.push({ figure: f, stitches: path, fromStar, toStar }); shown.add(f); }
          path = [];
          fromStar = false;
        };
        for (let t = 0; t <= steps; t++) {
          const u = t / steps;
          // Along the great circle.
          const wa = angle ? Math.sin((1 - u) * angle) / sin : 1 - u, wb = angle ? Math.sin(u * angle) / sin : u;
          const s = pick(wa * a[0] + wb * b[0], wa * a[1] + wb * b[1], wa * a[2] + wb * b[2]);
          if (s < 0) { close(false); continue; }
          const last = path[path.length - 1];
          if (s === last) continue;
          // Back to where it just was: a tie between two stitches, not a step back.
          if (path.length > 1 && path[path.length - 2] === s) continue;
          if (last !== undefined && apart(last, s) > reach) close(false);
          path.push(s);
        }
        close(true);
      }
    }
  });
  let lengthCm = 0;
  for (const { stitches } of stretches) {
    const line = straighten(stitches, positions);
    for (let k = 3; k < line.length; k += 3) lengthCm += Math.hypot(line[k] - line[k - 3], line[k + 1] - line[k - 2], line[k + 2] - line[k - 1]);
  }
  return { stretches, lengthCm, figures: shown.size };
};

/**
 * A stretch as the straight line it is embroidered as, lying on the knitting:
 * the stitches' middles, averaged along the stretch so the steps from one
 * stitch to the next smooth out, its two ends where they are. Given the
 * fabric's outward directions, each point is then put back on the fabric,
 * `lift` out from it, so the line follows the jumper's curve rather than
 * cutting through it.
 */
export const straighten = (stitches: number[], positions: Float32Array, out?: Float32Array, lift = 0): Float32Array => {
  const n = stitches.length;
  const line = new Float32Array(n * 3);
  const half = Math.min(8, Math.floor((n - 1) / 2));
  for (let k = 0; k < n; k++) {
    // A window that shrinks towards the ends, so the ends stay put.
    const w = Math.min(half, k, n - 1 - k);
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let j = k - w; j <= k + w; j++) sum += positions[3 * stitches[j] + c];
      line[3 * k + c] = sum / (2 * w + 1);
    }
    if (out) {
      const s = stitches[k];
      const [nx, ny, nz] = [out[3 * s], out[3 * s + 1], out[3 * s + 2]];
      const height = (line[3 * k] - positions[3 * s]) * nx + (line[3 * k + 1] - positions[3 * s + 1]) * ny + (line[3 * k + 2] - positions[3 * s + 2]) * nz;
      line[3 * k] += (lift - height) * nx;
      line[3 * k + 1] += (lift - height) * ny;
      line[3 * k + 2] += (lift - height) * nz;
    }
  }
  return line;
};

/** Thread to embroider it in chain stitch: about four times the length of the lines, and a little to fasten each stretch. */
export const threadMetres = (e: Embroidery) => Math.ceil((e.lengthCm * 4 + e.stretches.length * 15) / 100);
