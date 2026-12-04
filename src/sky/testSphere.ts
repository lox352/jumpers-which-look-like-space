import { Garment, Kind } from "../garment/garment";
import { Matrix, mirrorOf, multiply } from "./rotation";

/*
 * A test sphere to put in the sky's place, for seeing how the sky is laid on
 * the jumper: every direction its own colour, so that any patch of knitting
 * says where in the sky it looks.
 *
 * In the sky's own frame, so that it turns as the sky does:
 * - hue follows right ascension, once round from red at 0h, through yellow
 *   at 4h, green at 8h, blue at 16h, and back;
 * - lightness follows declination, from black at the south pole to white
 *   at the north;
 * - a dark grid every 2h of right ascension and every 30° of declination;
 * - the equator and the 0h meridian in white, the 6h meridian dashed;
 * - each pole a cap 10° across: white in the north, black in the south.
 */

const DEG = Math.PI / 180;
/** Half the width of a grid line, in degrees of arc. */
const LINE = 1.1;

const hsl = (h: number, s: number, l: number): [number, number, number] => {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
};

/** Right ascension in degrees, 0 to 360, and declination in degrees, of a direction in the sky. */
export const raDec = (x: number, y: number, z: number): [number, number] => {
  const ra = Math.atan2(y, x) / DEG;
  return [(ra + 360) % 360, Math.asin(Math.max(-1, Math.min(1, z))) / DEG];
};

/** The test sphere's colour, red, green and blue from 0 to 1, in a direction in the sky. */
export const testColour = (x: number, y: number, z: number): [number, number, number] => {
  const [ra, dec] = raDec(x, y, z);
  if (dec > 80) return [1, 1, 1];
  if (dec < -80) return [0, 0, 0];
  // Distances to the grid, along the sky.
  const toParallel = Math.abs(dec - Math.round(dec / 30) * 30);
  const meridian = Math.round(ra / 30) * 30;
  const toMeridian = Math.abs(ra - meridian) * Math.cos(dec * DEG);
  const special = (toParallel < LINE && Math.round(dec / 30) === 0) || (toMeridian < LINE && meridian % 360 === 0);
  if (special) return [1, 1, 1];
  // The 6h meridian dashed white, every 6° of declination, so it can be told from the 0h.
  if (toMeridian < LINE && meridian === 90) return Math.floor((dec + 90) / 6) % 2 ? [1, 1, 1] : [0.08, 0.08, 0.1];
  if (toParallel < LINE * 0.8 || toMeridian < LINE * 0.8) return [0.08, 0.08, 0.1];
  return hsl(ra / 360, 0.85, 0.5 + (0.36 * dec) / 90);
};

/** Each stitch's colour on the test sphere, three to a stitch; the ribbing grey. */
export const testColours = (g: Garment, directions: Float32Array, rotation: Matrix, mirrored: boolean): Float32Array => {
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = multiply(rotation, mirrorOf(mirrored));
  const out = new Float32Array(3 * g.count);
  for (let i = 0; i < g.count; i++) {
    const x = directions[3 * i], y = directions[3 * i + 1], z = directions[3 * i + 2];
    const c: [number, number, number] =
      g.kind[i] === Kind.Rib || (x === 0 && y === 0 && z === 0)
        ? [0.55, 0.55, 0.55]
        : testColour(m0 * x + m1 * y + m2 * z, m3 * x + m4 * y + m5 * z, m6 * x + m7 * y + m8 * z);
    out.set(c, 3 * i);
  }
  return out;
};

const hex2 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0");
/** The same, as #rrggbb, one to a stitch. */
export const asHex = (colours: Float32Array): string[] =>
  Array.from({ length: colours.length / 3 }, (_, i) => `#${hex2(colours[3 * i])}${hex2(colours[3 * i + 1])}${hex2(colours[3 * i + 2])}`);
