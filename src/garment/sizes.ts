/**
 * The sizes a jumper comes in, and the tension it is knitted at.
 *
 * Every measurement is a finished one, in centimetres, and every one of them
 * follows from the chest: a starting grade, close to the published body
 * standards for a jumper with a few centimetres of ease, to be measured
 * against real knitting before a pattern goes out.
 */

export interface Gauge {
  /** Stitches to 10cm. */
  stitches: number;
  /** Rounds to 10cm. */
  rows: number;
}

export interface Size {
  id: string;
  chestCm: number;
  neckCm: number;
  upperArmCm: number;
  wristCm: number;
  /** Neck to underarm, down the middle of the front, rib included. */
  yokeDepthCm: number;
  /** Underarm to hem, rib included. */
  bodyLengthCm: number;
  /** Underarm to cuff, rib included. */
  sleeveLengthCm: number;
  /** The stitches cast on under each arm when the yoke divides. */
  underarmCm: number;
  neckRibCm: number;
  hemRibCm: number;
  cuffRibCm: number;
}

/** Stranded jumper-weight wool on 3.25mm needles. */
export const defaultGauge: Gauge = { stitches: 28, rows: 32 };

/** The tensions a jumper can be knitted at here: from chunky to fine, stitches and rounds to 10cm. */
export const GAUGE_LIMITS = { stitches: [16, 36], rows: [16, 50] } as const;

/**
 * Whether a tension is one this jumper can be knitted at: in range, and with
 * at least as many rounds as stitches to 10cm, as knitted fabric has - a
 * yoke's increases need the rounds to fit in.
 */
export const gaugeAllowed = ({ stitches, rows }: Gauge) =>
  Number.isInteger(stitches) && Number.isInteger(rows) &&
  stitches >= GAUGE_LIMITS.stitches[0] && stitches <= GAUGE_LIMITS.stitches[1] &&
  rows >= GAUGE_LIMITS.rows[0] && rows <= GAUGE_LIMITS.rows[1] && rows >= stitches;

const one = (n: number) => Math.round(n * 10) / 10;

export const sizeFor = (chestCm: number): Size => ({
  id: String(chestCm),
  chestCm,
  neckCm: one(0.3 * chestCm + 16),
  upperArmCm: one(0.27 * chestCm + 6),
  wristCm: one(0.1 * chestCm + 11),
  yokeDepthCm: one(0.11 * chestCm + 11),
  bodyLengthCm: one(0.12 * chestCm + 27),
  sleeveLengthCm: one(0.08 * chestCm + 38),
  underarmCm: one(0.04 * chestCm + 1),
  neckRibCm: 2.5,
  hemRibCm: 5,
  cuffRibCm: 5,
});

export const sizes: Size[] = [76, 86, 96, 106, 116, 126, 136, 146].map(sizeFor);

export const sizeById = (id: string): Size =>
  sizes.find((size) => size.id === id) ?? sizes[3];
