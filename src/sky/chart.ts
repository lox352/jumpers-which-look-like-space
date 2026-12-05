import { Garment, Kind } from "../garment/garment";
import { Star, milkyWayAt, milkyWayRaster, stars } from "./catalogue";
import { Matrix, apply, mirrorOf, multiply, transpose } from "./rotation";

/*
 * The sky put on a jumper: which yarn each stitch is knitted in, and which
 * stitches carry a bead.
 *
 * Two yarns: Night (0) and Milky Way (1). Ribs are knitted in Night. A star
 * is not a yarn but a bead, placed on whichever stitch looks nearest to it,
 * so the stars never cost a colour and never make a float.
 */

export type MilkyWayStyle = "solid" | "halftone";

export interface SkyOptions {
  rotation: Matrix;
  mirrored: boolean;
  /** Stars brighter than this are beads. */
  magnitudeLimit: number;
  milkyWay: MilkyWayStyle;
  /** For a solid band: which of the five outlines is its edge, 1 the widest. */
  outline: number;
}

export const BEAD_SIZES = [
  { name: "4mm round", note: "brighter than magnitude 1.5", radiusCm: 0.2 },
  { name: "6/0 seed", note: "magnitude 1.5 to 3", radiusCm: 0.18 },
  { name: "8/0 seed", note: "magnitude 3 and fainter", radiusCm: 0.14 },
] as const;

export const BEAD_TONES = [
  { name: "Blue-white", colour: "#bcd4ff", note: "hot stars: Rigel, Spica, Vega" },
  { name: "White", colour: "#f6f6f1", note: "Sirius, Altair" },
  { name: "Pale gold", colour: "#ffe1a1", note: "Capella, Procyon" },
  { name: "Copper", colour: "#ff9a55", note: "cool giants: Betelgeuse, Antares, Aldebaran" },
] as const;

export const beadSize = (magnitude: number) => (magnitude < 1.5 ? 0 : magnitude < 3 ? 1 : 2);
export const beadTone = (bv: number) => (bv < 0 ? 0 : bv < 0.6 ? 1 : bv < 1.2 ? 2 : 3);

export interface Bead {
  stitch: number;
  star: Star;
  size: number;
  tone: number;
}

export interface SkyChart {
  yarn: Uint8Array;
  beads: Bead[];
  /** Stars bright enough to be beads that fall where no stitch looks: into the neck, the hem or a cuff. */
  lost: number;
  /** Stars that shared a stitch with a brighter one. */
  hidden: number;
}

/*
 * Every stitch's direction, filed by latitude band and longitude so that the
 * stitch nearest a star can be found by looking only round it.
 */
const BAND_DEGREES = 1.5;
const BANDS = Math.round(180 / BAND_DEGREES);

export interface DirectionIndex {
  directions: Float32Array;
  bandStart: Int32Array;
  bandCells: Int32Array;
  cellStart: Int32Array;
  ids: Int32Array;
}

const cellsInBand = (band: number) => {
  const lat = (90 - (band + 0.5) * BAND_DEGREES) * (Math.PI / 180);
  return Math.max(1, Math.floor((360 / BAND_DEGREES) * Math.cos(lat)));
};

const cellOf = (x: number, y: number, z: number): [number, number] => {
  const lat = Math.asin(Math.max(-1, Math.min(1, z)));
  const band = Math.min(BANDS - 1, Math.max(0, Math.floor((90 - (lat * 180) / Math.PI) / BAND_DEGREES)));
  const cells = cellsInBand(band);
  const lon = (Math.atan2(y, x) + Math.PI) / (2 * Math.PI);
  return [band, Math.min(cells - 1, Math.floor(lon * cells))];
};

/** Filed in the jumper's frame, with z up so the bands run round the neck. */
export const indexDirections = (directions: Float32Array): DirectionIndex => {
  const count = directions.length / 3;
  const bandStart = new Int32Array(BANDS + 1);
  const bandCells = new Int32Array(BANDS);
  for (let b = 0; b < BANDS; b++) { bandCells[b] = cellsInBand(b); bandStart[b + 1] = bandStart[b] + bandCells[b]; }
  const totalCells = bandStart[BANDS];
  const counts = new Int32Array(totalCells + 1);
  const cellOfStitch = new Int32Array(count).fill(-1);
  for (let i = 0; i < count; i++) {
    const x = directions[3 * i], y = directions[3 * i + 1], z = directions[3 * i + 2];
    if (x === 0 && y === 0 && z === 0) continue;
    const [band, cell] = cellOf(x, z, y);
    cellOfStitch[i] = bandStart[band] + cell;
    counts[cellOfStitch[i] + 1]++;
  }
  const cellStart = new Int32Array(totalCells + 1);
  for (let c = 0; c < totalCells; c++) cellStart[c + 1] = cellStart[c] + counts[c + 1];
  const fill = cellStart.slice();
  const ids = new Int32Array(cellStart[totalCells]);
  for (let i = 0; i < count; i++) if (cellOfStitch[i] >= 0) ids[fill[cellOfStitch[i]]++] = i;
  return { directions, bandStart, bandCells, cellStart, ids };
};

const MAX_SNAP = Math.cos((3 * Math.PI) / 180);

/** The stitch looking nearest a direction in the jumper's frame, or -1 if none is within 3°. */
export const nearestStitch = (index: DirectionIndex, x: number, y: number, z: number): number => {
  const [band] = cellOf(x, z, y);
  const reach = Math.ceil(3 / BAND_DEGREES);
  let best = -1, bestDot = MAX_SNAP;
  const lat = Math.asin(Math.max(-1, Math.min(1, y)));
  for (let b = Math.max(0, band - reach); b <= Math.min(BANDS - 1, band + reach); b++) {
    const cells = index.bandCells[b];
    const latEdge = Math.min(Math.abs(lat) + (4 * Math.PI) / 180, Math.PI / 2 - 1e-6);
    const spread = Math.min(cells, Math.ceil((3 / BAND_DEGREES / Math.cos(latEdge)) * (cells / (360 / BAND_DEGREES))) + 1);
    const lon = (Math.atan2(z, x) + Math.PI) / (2 * Math.PI);
    const centre = Math.floor(lon * cells);
    const span = spread * 2 + 1 >= cells ? cells : spread * 2 + 1;
    for (let k = 0; k < span; k++) {
      const c = span === cells ? k : (((centre - spread + k) % cells) + cells) % cells;
      const cell = index.bandStart[b] + c;
      for (let p = index.cellStart[cell]; p < index.cellStart[cell + 1]; p++) {
        const s = index.ids[p];
        const d = index.directions[3 * s] * x + index.directions[3 * s + 1] * y + index.directions[3 * s + 2] * z;
        if (d > bestDot) { bestDot = d; best = s; }
      }
    }
  }
  return best;
};

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
/** How much of each level is knitted in the Milky Way yarn, in halftone. */
export const HALFTONE = [0, 0.3, 0.46, 0.62, 0.78, 0.9];

const columns = new WeakMap<Garment, Uint32Array>();
/** Each stitch's place in its round. */
export const columnOf = (garment: Garment) => {
  let c = columns.get(garment);
  if (!c) {
    c = new Uint32Array(garment.count);
    for (const round of garment.rounds) for (let i = 0; i < round.length; i++) c[round.start + i] = i;
    columns.set(garment, c);
  }
  return c;
};

/**
 * The stitches a direction lands on: the nearest on each filing it falls on;
 * or, given each stitch's distance from the jumper's upright axis, only the
 * farthest out of those.
 */
export const landings = (filings: DirectionIndex[], x: number, y: number, z: number, once?: Float32Array): number[] => {
  const out: number[] = [];
  for (const filing of filings) {
    const s = nearestStitch(filing, x, y, z);
    if (s >= 0) out.push(s);
  }
  if (!once || out.length < 2) return out;
  let best = out[0];
  for (const s of out) if (once[s] > once[best]) best = s;
  return [best];
};

/**
 * `beads` files the stitches a star may be put on: all of them, or only those
 * that show; or one filing for each surface a star may go on, when it goes on
 * each, or, given `once`, on the farthest out of them: see landings.
 */
export const chartSky = (garment: Garment, directions: Float32Array, beads: DirectionIndex | DirectionIndex[], options: SkyOptions, once?: Float32Array): SkyChart => {
  const sheets = Array.isArray(beads) ? beads : [beads];
  const raster = milkyWayRaster();
  const toSky = multiply(options.rotation, mirrorOf(options.mirrored));
  const yarn = new Uint8Array(garment.count);
  const column = columnOf(garment);
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = toSky;
  // The back neck's short rows are knitted plain, in the night's yarn, and take no beads: worked back and forth, a wrong-side row would carry its floats and place its beads from behind.
  const shortRow = (i: number) => garment.rounds[garment.round[i]].open === true;
  for (let i = 0; i < garment.count; i++) {
    if (garment.kind[i] === Kind.Rib || shortRow(i)) continue;
    const x = directions[3 * i], y = directions[3 * i + 1], z = directions[3 * i + 2];
    const level = milkyWayAt(raster, m0 * x + m1 * y + m2 * z, m3 * x + m4 * y + m5 * z, m6 * x + m7 * y + m8 * z);
    if (options.milkyWay === "solid") yarn[i] = level >= options.outline ? 1 : 0;
    else yarn[i] = HALFTONE[level] > BAYER[(garment.round[i] % 4) * 4 + (column[i] % 4)] ? 1 : 0;
  }
  // Stars: each turned back into the jumper's frame and put on its nearest stitch, the brighter winning a shared one.
  const toJumper = transpose(toSky);
  const taken = new Map<number, Bead>();
  let lost = 0, hidden = 0;
  for (const star of stars) {
    if (star.magnitude >= options.magnitudeLimit) break;
    const [x, y, z] = apply(toJumper, [star.x, star.y, star.z]);
    const at = landings(sheets, x, y, z, once);
    if (!at.length) lost++;
    for (const stitch of at) {
      if (taken.has(stitch) || shortRow(stitch)) { hidden++; continue; }
      taken.set(stitch, { stitch, star, size: beadSize(star.magnitude), tone: beadTone(star.bv) });
    }
  }
  return { yarn, beads: [...taken.values()], lost, hidden };
};

export interface FloatReport {
  /** Rounds knitted in both yarns with a float longer than the limit. */
  roundsOver: number;
  longest: number;
  /** Times the carried yarn must be caught to keep every float within the limit. */
  catches: number;
  /** Rounds knitted in two yarns. */
  twoColourRounds: number;
  fabricRounds: number;
}

export const floats = (garment: Garment, yarn: Uint8Array, limit = 7): FloatReport => {
  let roundsOver = 0, longest = 0, catches = 0, twoColourRounds = 0, fabricRounds = 0;
  for (const round of garment.rounds) {
    if (round.rib) continue;
    fabricRounds++;
    const { start, length } = round;
    let ones = 0;
    for (let i = 0; i < length; i++) ones += yarn[start + i];
    if (ones === 0 || ones === length) continue;
    twoColourRounds++;
    let over = false;
    // A run of one yarn is a float of the other behind it. Start just after a change, so the round wraps cleanly.
    let first = 0;
    while (yarn[start + first] === yarn[start + ((first + length - 1) % length)]) first++;
    const close = (run: number) => {
      if (run > limit) { over = true; catches += Math.ceil(run / limit) - 1; }
      longest = Math.max(longest, run);
    };
    let run = 1;
    for (let k = 1; k < length; k++) {
      const i = (first + k) % length;
      const before = (first + k - 1) % length;
      if (yarn[start + i] === yarn[start + before]) run++;
      else { close(run); run = 1; }
    }
    close(run);
    if (over) roundsOver++;
  }
  return { roundsOver, longest, catches, twoColourRounds, fabricRounds };
};

/** Yarn to knit it, roughly: a stitch takes about three of its widths, and a float its own length. */
export const metres = (garment: Garment, yarn: Uint8Array) => {
  const perStitch = 3.2 * garment.stitchCm;
  const used = [0, 0];
  for (const round of garment.rounds) {
    let has1 = false, has0 = false;
    for (let i = 0; i < round.length; i++) {
      const y = yarn[round.start + i];
      used[y] += perStitch;
      if (y) has1 = true; else has0 = true;
    }
    if (has1 && has0) { used[0] += round.length * garment.stitchCm * 0.5; used[1] += round.length * garment.stitchCm * 0.5; }
  }
  return used.map((cm) => Math.round(cm / 100)) as [number, number];
};
