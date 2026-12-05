import { Garment, Marker, Piece, Stitch } from "../garment/garment";
import { Gauge } from "../garment/sizes";
import { BEAD_SIZES, BEAD_TONES, Bead } from "../sky/chart";

/*
 * The knitting in words, stitch by stitch: what to do next. The chart holds
 * the colours; these hold the steps that are not stitches - joining,
 * putting a sleeve on hold, picking up - and where each bead goes.
 */

export const PIECE_NAMES: Record<number, string> = {
  [Piece.Neck]: "Neckband",
  [Piece.Yoke]: "Yoke",
  [Piece.Body]: "Body",
  [Piece.Hem]: "Hem",
  [Piece.SleeveRight]: "Right sleeve",
  [Piece.CuffRight]: "Right cuff",
  [Piece.SleeveLeft]: "Left sleeve",
  [Piece.CuffLeft]: "Left cuff",
};

/**
 * The wool and needles a tension wants, roughly, for stranded colourwork
 * (knitted a little firmer than plain), and how far a 25g ball of that wool
 * goes. A starting point: the swatch decides.
 */
export interface Yarn {
  weight: string;
  main: string;
  rib: string;
  metresPer25g: number;
}

const YARNS: (Yarn & { from: number })[] = [
  { from: 32, weight: "fine (3-ply)", main: "2.5mm", rib: "2.25mm", metresPer25g: 140 },
  { from: 28, weight: "jumper-weight (4-ply)", main: "3.25mm", rib: "2.75mm", metresPer25g: 105 },
  { from: 25, weight: "sport (5-ply)", main: "3.5mm", rib: "3mm", metresPer25g: 85 },
  { from: 22, weight: "double-knit (8-ply)", main: "4mm", rib: "3.25mm", metresPer25g: 60 },
  { from: 19, weight: "worsted (10-ply)", main: "4.5mm", rib: "3.75mm", metresPer25g: 50 },
  { from: 17, weight: "aran (12-ply)", main: "5mm", rib: "4mm", metresPer25g: 42 },
  { from: 0, weight: "chunky", main: "6mm", rib: "5mm", metresPer25g: 30 },
];

export const yarnFor = (gauge: Gauge): Yarn => YARNS.find((y) => gauge.stitches >= y.from)!;

/** Each round's number within its piece, from 1. */
export const roundNumber = (g: Garment, round: number) => g.rounds[round].index + 1;

/** The stitches of the yoke's last round that the body skips: the sleeves', put on hold. */
const heldBefore = (g: Garment, round: number): Map<number, number> => {
  const r = g.rounds[round];
  const held = new Map<number, number>();
  if (r.piece !== Piece.Body || r.index !== 0) return held;
  // Held as the round reaches them: straight after the last stitch knitted from the yoke, before the underarm is cast on.
  let last = -1, lastStitch = -1;
  for (let i = 0; i < r.length; i++) {
    const s = r.start + i;
    const from = g.into[s];
    if (from < 0) continue;
    if (last >= 0 && from !== last + 1) held.set(lastStitch + 1, from - last - 1);
    last = from;
    lastStitch = s;
  }
  return held;
};

/** The markers that are not the start of the round - a raglan's four - by the stitch each stands just before, round by round. */
const markersOf = new WeakMap<Garment, Map<number, { marker: Marker; first: boolean }>>();
export const markerBefore = (g: Garment, s: number): { marker: Marker; first: boolean } | undefined => {
  let at = markersOf.get(g);
  if (!at) {
    at = new Map();
    for (const marker of g.markers) {
      if (marker.atStart) continue;
      marker.on.forEach(({ before }, k) => at!.set(before, { marker, first: k === 0 }));
    }
    markersOf.set(g, at);
  }
  return at.get(s);
};

// ---- stitch by stitch

export interface Step {
  /** The first stitch of the step. */
  stitch: number;
  /** How many stitches it is. */
  count: number;
  /** The yarn: 0 Night, 1 Milky Way. */
  yarn: number;
  code: number;
  bead?: Bead;
  /** A run of [k1, p1] rib, beginning with this stitch's. */
  rib?: boolean;
}

/**
 * From a stitch, the run of stitches that can be worked without looking
 * up: the same stitch in the same yarn, to the end of the round at most,
 * and a beaded stitch always on its own.
 */
export const stepAt = (g: Garment, yarn: Uint8Array, beadAt: Map<number, Bead>, s: number): Step => {
  const r = g.rounds[g.round[s]];
  const end = r.start + r.length;
  const code = g.stitch[s];
  const bead = beadAt.get(s);
  let count = 1;
  // Rib is one colour and alternates: one step to the end of the round, or to the next bead.
  if (r.rib && !bead) {
    while (s + count < end && !beadAt.has(s + count)) count++;
    return { stitch: s, count, yarn: yarn[s], code, bead, rib: true };
  }
  const runs = code === Stitch.Knit || code === Stitch.Purl || code === Stitch.CastOn || code === Stitch.PickUp;
  if (!bead && runs) {
    const held = heldBefore(g, g.round[s]);
    while (
      s + count < end && g.stitch[s + count] === code && yarn[s + count] === yarn[s] && !beadAt.has(s + count) && !held.has(s + count) &&
      !markerBefore(g, s + count)
    ) count++;
  }
  return { stitch: s, count, yarn: yarn[s], code, bead };
};

/** The next few steps from a stitch, to show what is coming. */
export const stepsFrom = (g: Garment, yarn: Uint8Array, beadAt: Map<number, Bead>, s: number, how: number): Step[] => {
  const out: Step[] = [];
  while (out.length < how && s < g.count) {
    const step = stepAt(g, yarn, beadAt, s);
    out.push(step);
    s += step.count;
  }
  return out;
};

export const beadWords = (bead: Bead) =>
  `${BEAD_SIZES[bead.size].name}, ${BEAD_TONES[bead.tone].name.toLowerCase()}: magnitude ${bead.star.magnitude.toFixed(1)}`;

/**
 * What to do before a stitch that is not a stitch: casting on, joining,
 * changing needles, putting a sleeve on hold, taking it back up, binding off.
 */
export const notesBefore = (g: Garment, s: number): string[] => {
  const k = g.round[s];
  const r = g.rounds[k];
  const at = s - r.start;
  const notes: string[] = [];
  const { counts } = g;
  if (at === 0 && r.index === 0) {
    switch (r.piece) {
      case Piece.Neck:
        notes.push(`With ${yarnFor(g.gauge).rib} needles and Night, cast on ${counts.neck} stitches. Join in the round without twisting, and place a marker for the start of the round: the middle of the back.`);
        break;
      case Piece.Yoke:
        notes.push(`Change to ${yarnFor(g.gauge).main} needles. The colourwork begins: join the Milky Way yarn where the chart first asks for it.`);
        if (g.construction === "raglan") {
          notes.push("The four raglan lines are two stitches wide, with a marker between each line's two: place them in this round where the chart shows them. To increase beside a line, knit to one stitch before its marker, M1R, k1, slip the marker, k1, M1L: each line's two stitches stay plain, and its increases lean away from it.");
        }
        if (g.construction === "fitted") {
          notes.push("The yoke is shaped to the body: every other round increases as much as a body grows round there, and puts its new stitches where the body has the room, the same either side of the middle of the back and front. The chart shows where each one goes.");
        }
        break;
      case Piece.Body:
        notes.push(`The dividing round: the sleeves go on hold and the underarms are cast on, ${counts.underarm} stitches each.${g.construction === "raglan" ? " Take the raglan markers off as you come to them, and keep the start of the round's." : ""}`);
        break;
      case Piece.Hem:
      case Piece.CuffRight:
      case Piece.CuffLeft:
        notes.push(`Change to ${yarnFor(g.gauge).rib} needles and Night, and work [k1, p1] rib. Break the Milky Way yarn.`);
        break;
      case Piece.SleeveRight:
      case Piece.SleeveLeft: {
        const side = r.piece === Piece.SleeveRight ? "right" : "left";
        notes.push(`Put the ${counts.sleeveTop} held stitches of the ${side} sleeve back on ${yarnFor(g.gauge).main} needles. Begin at the middle of the ${side} underarm's cast-on: pick up and knit ${counts.underarm / 2} out of it towards the back, knit the held stitches, and pick up and knit ${counts.underarm / 2} out of it from the front back to the middle. Place a marker for the start of the round.`);
        break;
      }
    }
  }
  const marker = markerBefore(g, s);
  if (marker) notes.push(marker.first ? `Place a marker: ${marker.marker.name}'s, between the line's two stitches.` : `Slip the marker: ${marker.marker.name}'s.`);
  if (r.piece === Piece.Body && r.index === 0) {
    const held = heldBefore(g, k).get(s);
    if (held) notes.push(`Slip the next ${held} stitches, the ${at < r.length / 2 ? "right" : "left"} sleeve's, onto waste yarn.`);
  }
  return notes;
};

/** What to do after the last stitch of a piece. */
export const notesAfter = (g: Garment, s: number): string[] => {
  const k = g.round[s];
  const r = g.rounds[k];
  if (s !== r.start + r.length - 1) return [];
  const next = g.rounds[k + 1];
  if ((r.piece === Piece.Hem || r.piece === Piece.CuffRight || r.piece === Piece.CuffLeft) && (!next || next.piece !== r.piece)) {
    return ["Bind off loosely in rib."];
  }
  return [];
};
