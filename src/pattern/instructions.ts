import { Garment, Marker, Piece, Stitch, shortRowsFor } from "../garment/garment";
import { Gauge } from "../garment/sizes";
import { BEAD_SIZES, BEAD_TONES, Bead } from "../sky/chart";

/*
 * The pattern in words: what to do each round, and, stitch by stitch, what
 * to do next. The chart holds the colours; these hold the shaping, the
 * steps that are not stitches - joining, putting a sleeve on hold, picking
 * up - and where each bead goes.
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

export const STITCH_WORDS: Record<number, { short: string; long: string }> = {
  [Stitch.Knit]: { short: "k", long: "Knit" },
  [Stitch.Purl]: { short: "p", long: "Purl" },
  [Stitch.M1L]: { short: "M1L", long: "Make one, leaning left: lift the strand between the needles from the front, and knit it through the back" },
  [Stitch.M1R]: { short: "M1R", long: "Make one, leaning right: lift the strand between the needles from the back, and knit it through the front" },
  [Stitch.K2tog]: { short: "k2tog", long: "Knit two together" },
  [Stitch.SSK]: { short: "ssk", long: "Slip, slip, knit: slip two knitwise one at a time, and knit them together through the back" },
  [Stitch.CastOn]: { short: "cast on", long: "Cast on, with a backward loop or a cable cast-on" },
  [Stitch.PickUp]: { short: "pick up and knit", long: "Pick up and knit a stitch out of the underarm's cast-on edge" },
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

/** A run of one thing worked a number of times. */
interface Token { word: string; count: number }

const say = ({ word, count }: Token) => {
  if (word === "k" || word === "p") return `${word}${count}`;
  if (word === "cast on" || word === "pick up and knit") return `${word} ${count}`;
  if (word.startsWith("slip") || word === "pm" || word === "sm") return word;
  return count > 1 ? `${word} ${count} times` : word;
};

/**
 * Runs of the same stitch, and runs of the same few runs, said shortly:
 * "[k7, M1L] 6 times, k3". Longer than a line or two, a round is left to
 * the chart.
 */
const compress = (tokens: Token[]): string[] => {
  const same = (a: Token[], b: Token[]) => a.every((t, k) => t.word === b[k]?.word && t.count === b[k].count);
  const out: string[] = [];
  let k = 0;
  while (k < tokens.length) {
    let best = { unit: 1, times: 1 };
    for (let unit = 1; unit <= 4; unit++) {
      let times = 1;
      while (k + (times + 1) * unit <= tokens.length && same(tokens.slice(k, k + unit), tokens.slice(k + times * unit, k + (times + 1) * unit))) times++;
      if (times > 1 && unit * times > best.unit * best.times) best = { unit, times };
    }
    if (best.times > 1) {
      out.push(`[${tokens.slice(k, k + best.unit).map(say).join(", ")}] ${best.times} times`);
      k += best.unit * best.times;
    } else {
      out.push(say(tokens[k]));
      k++;
    }
  }
  return out;
};

const tokensOf = (g: Garment, round: number): Token[] => {
  const r = g.rounds[round];
  const held = heldBefore(g, round);
  const tokens: Token[] = [];
  for (let i = 0; i < r.length; i++) {
    const s = r.start + i;
    const h = held.get(s);
    // The round meets the right sleeve first.
    if (h) tokens.push({ word: `slip ${h} to waste yarn for the ${tokens.some((t) => t.word.startsWith("slip")) ? "left" : "right"} sleeve`, count: 1 });
    // A raglan's markers: placed in its first round, slipped after.
    const marker = markerBefore(g, s);
    if (marker) tokens.push({ word: marker.first ? "pm" : "sm", count: 1 });
    const word = STITCH_WORDS[g.stitch[s]].short;
    const last = tokens[tokens.length - 1];
    if (last && last.word === word) last.count++;
    else tokens.push({ word, count: 1 });
  }
  return tokens;
};

export interface RoundWords {
  /** Indices into garment.rounds, first and last, worked alike. */
  from: number;
  to: number;
  /** What to call it, where it is not a numbered round: a short row. */
  label?: string;
  text: string;
  /** Stitches on the needle after it. */
  stitches: number;
}

const isPlain = (g: Garment, round: number) => {
  const r = g.rounds[round];
  for (let i = 0; i < r.length; i++) if (g.stitch[r.start + i] !== Stitch.Knit) return false;
  return true;
};
const isRib = (g: Garment, round: number) => g.rounds[round].rib;

/** A piece's rounds in words, plain rounds and rib rounds gathered into runs. */
export const pieceWords = (g: Garment, piece: number): RoundWords[] => {
  const out: RoundWords[] = [];
  const indices = g.rounds.flatMap((r, k) => (r.piece === piece ? [k] : []));
  const shortRows = shortRowWords(g);
  for (const k of indices) {
    const r = g.rounds[k];
    const short = shortRows.get(k);
    if (short) {
      out.push({ from: k, to: k, ...short, stitches: g.counts.neck });
      continue;
    }
    const plain = isPlain(g, k), rib = isRib(g, k);
    const last = out[out.length - 1];
    if (last && (plain || rib) && g.rounds[last.to].length === r.length && ((plain && isPlain(g, last.to)) || (rib && isRib(g, last.to)))) {
      last.to = k;
      continue;
    }
    let text: string;
    if (plain) text = "Knit, in the colours of the chart";
    else if (rib) text = "[k1, p1] to the end";
    else {
      const tokens = tokensOf(g, k);
      const parts = compress(tokens);
      // A raglan's round is always spelled out, its markers and all: four lines, each with its increases.
      const marked = tokens.some((t) => t.word === "pm" || t.word === "sm");
      text = parts.length <= (marked ? 32 : 14) ? parts.join(", ") : summary(g, k);
    }
    out.push({ from: k, to: k, text, stitches: r.length });
  }
  return out;
};

/**
 * The back of the neck's German short rows, in words: each turn leaves a
 * double stitch (DS), worked as one stitch when a later row comes to it. In
 * Night alone.
 */
const shortRowWords = (g: Garment): Map<number, { label: string; text: string }> => {
  const out = new Map<number, { label: string; text: string }>();
  const rows = g.rounds.flatMap((r, k) => (r.open ? [k] : []));
  if (!rows.length) return out;
  const reaches = shortRowsFor(g.counts.neck);
  rows.forEach((k, n) => {
    const pair = Math.floor(n / 2), right = g.rounds[k].side === "right";
    if (n === rows.length - 1) {
      out.set(k, { label: "Then", text: "DS, knit to the marker. In the first round of the yoke, knit each of the two double stitches left as one stitch as you come to it" });
      return;
    }
    const label = `Short row ${n + 1} (${right ? "right" : "wrong"} side)`;
    const more = pair === 0 ? reaches[0] : reaches[pair] - reaches[pair - 1];
    const [work, sideName] = right ? ["knit", "k"] : ["purl", "p"];
    const text = n === 0
      ? `${sideName}${reaches[0]}, turn`
      : n === 1
        ? `DS, purl to the marker, slip it, p${reaches[0]}, turn`
        : `DS, ${work} to the marker, slip it, ${work} to the double stitch, ${work} it as one, ${sideName}${more}, turn`;
    out.set(k, { label, text });
  });
  return out;
};

/** A round too varied to spell out: what it does, and where to look. */
const summary = (g: Garment, round: number) => {
  const r = g.rounds[round];
  // The knits between one make-one and the next, round the round: the stretch at its end runs on into its start.
  const at: number[] = [];
  for (let i = 0; i < r.length; i++) {
    const code = g.stitch[r.start + i];
    if (code === Stitch.M1L || code === Stitch.M1R) at.push(i);
  }
  const made = at.length;
  const gaps = at.map((i, k) => (k + 1 < made ? at[k + 1] - i - 1 : r.length - i - 1 + at[0]));
  if (g.construction === "fitted") {
    return `Increase ${made} stitches where the body wants them, the same either side: M1L on the way round to the middle of the front, M1R on the way back, where the chart shows them`;
  }
  const least = Math.min(...gaps), most = Math.max(...gaps);
  const every = least === most ? `${least}` : `${least} or ${most}`;
  return `Increase ${made} stitches evenly: knit ${every}, M1L, and so on round, where the chart shows them`;
};

export const describeRounds = (g: Garment, words: RoundWords) => {
  if (words.label) return words.label;
  const a = roundNumber(g, words.from), b = roundNumber(g, words.to);
  return a === b ? `Round ${a}` : `Rounds ${a}–${b}`;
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
