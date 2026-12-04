import { Garment, Piece, Stitch } from "../garment/garment";

/*
 * The jumper laid out flat as a chart, every stitch over the stitches it was
 * worked into.
 *
 * This is Sweat Shop's chart layout (src/reading/layout.ts there), which is
 * the hat site's before it, brought over to this jumper's stitches. What it
 * gives a chart is that a column is a column of the knitting: two cells one
 * above the other are one stitch worked into the other, all the way up, so a
 * line of the sky can be followed up the chart as it runs up the fabric.
 *
 * A plain knit inherits its column exactly; a k2tog sits on the right of the
 * two it took together and an ssk on the left. Read the other way, a
 * make-one has nothing under it, so a column begins only where a stitch is
 * made out of nothing and ends only where a decrease takes it in. In a yoke
 * that is much of what lies below its widest round: the neck has a third of
 * the stitches the yoke divides with, so its rib spans the whole chart with a
 * gap wherever an increase is yet to come in.
 *
 * The chart reads as it is knitted: from the bottom up, and each row from
 * right to left, column 1 at the right-hand edge where the round begins, in
 * the middle of the back.
 */

export interface Cell {
  /** The row it is drawn in, 1-based, counting up from the cast-on. */
  row: number;
  /** Across the chart from the right-hand edge, 1-based. Fractional where a stitch stands over the half column between two. */
  column: number;
}

export interface ChartLayout {
  /** Each stitch's cell, by stitch id; a stitch not on this chart has row 0. */
  row: Uint16Array;
  column: Float32Array;
  rows: number;
  columns: number;
  /** The garment's rounds on this chart, by index into garment.rounds, with the row each is drawn in. */
  rounds: { round: number; row: number }[];
}

type Lean = "right" | "middle" | "left";

/**
 * A chart is a cylinder cut open, and a family may straddle the cut: anything
 * more than half a chart from the nearest of its columns has come round the
 * seam, and belongs just off the other end.
 */
const unwrapped = (columns: number[], width: number): number[] => {
  const near = Math.min(...columns);
  return columns.map((at) => (at - near > width / 2 ? at - width : at)).sort((a, b) => a - b);
};

/** The column of these a family lines up with, counted by stitch rather than by distance, so a decrease line runs straight. */
const pick = (columns: number[], width: number, lean: Lean): number => {
  if (columns.length === 1) return columns[0] < 1 ? columns[0] + width : columns[0];
  const sorted = unwrapped(columns, width);
  const half = Math.floor(sorted.length / 2);
  const at =
    lean === "right" ? sorted[0]
      : lean === "left" ? sorted[sorted.length - 1]
        : sorted.length % 2 === 1 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
  return at < 1 ? at + width : at;
};

const leanOf = (code: number): Lean => (code === Stitch.K2tog ? "right" : code === Stitch.SSK ? "left" : "middle");

/** A stitch, and the stitches of the round below it was worked into: none for a make-one, two for a decrease. */
const intoOf = (g: Garment, s: number): number[] =>
  g.into[s] < 0 ? [] : g.intoSecond[s] < 0 ? [g.into[s]] : [g.into[s], g.intoSecond[s]];

/**
 * Lays out the garment's rounds given, in the order given: one piece, or the
 * yoke with the body and sleeves above it (see layOutJumper).
 *
 * The widest round anchors the grid, at a column per stitch, and everything
 * else is propagated away from it both ways: down the yoke to the neck, and
 * up from it, a make-one let in to a column of its own.
 */
const layOutRounds = (g: Garment, roundIndices: number[], column: Float32Array): { columns: number; shift: (after: number) => void } => {
  const ids = (k: number) => {
    const r = g.rounds[roundIndices[k]];
    return Array.from({ length: r.length }, (_, i) => r.start + i);
  };
  let widestAt = 0;
  roundIndices.forEach((r, k) => { if (g.rounds[r].length > g.rounds[roundIndices[widestAt]].length) widestAt = k; });
  // A piece that only grows to its widest round is anchored there; one that comes in, as a sleeve does, from its first.
  const growing = roundIndices.every((r, k) => k === 0 || k > widestAt || g.rounds[r].length >= g.rounds[roundIndices[k - 1]].length);
  const anchor = growing ? widestAt : 0;
  const placed: number[] = [];
  ids(anchor).forEach((s, i) => { column[s] = i + 1; placed.push(s); });
  let width = ids(anchor).length;
  const shift = (after: number) => {
    for (const s of placed) if (column[s] > after) column[s] += 1;
    width++;
  };

  // Upwards: over what it was worked into; a make-one in a column of its own.
  for (let k = anchor + 1; k < roundIndices.length; k++) {
    const round = ids(k);
    for (const s of round) {
      const below = intoOf(g, s).map((b) => column[b]).filter((c) => c > 0);
      if (below.length) { column[s] = pick(below, width, leanOf(g.stitch[s])); placed.push(s); }
    }
    round.forEach((s, i) => {
      if (column[s] > 0) return;
      const before = round.slice(0, i).reverse().find((t) => column[t] > 0);
      const after = round.slice(i + 1).find((t) => column[t] > 0);
      let at: number;
      if (before !== undefined) { shift(column[before]); at = column[before] + 1; }
      else if (after !== undefined) { shift(column[after] - 1); at = column[after]; }
      else return;
      column[s] = at;
      placed.push(s);
    });
  }

  // And downwards: under whatever was worked into it, by the stitch's lean.
  for (let k = anchor - 1; k >= 0; k--) {
    for (const s of ids(k + 1)) {
      const below = intoOf(g, s);
      if (!below.length || !(column[s] > 0)) continue;
      // A decrease's two stand one each side of where it leans: a k2tog's right-hand one under it, an ssk's left.
      const lean = leanOf(g.stitch[s]);
      const anchorAt = lean === "right" ? 0 : lean === "left" ? below.length - 1 : (below.length - 1) / 2;
      below.forEach((b, i) => { column[b] = column[s] + (i - anchorAt); placed.push(b); });
    }
  }
  return { columns: width, shift };
};

const emptyLayout = (g: Garment) => ({ row: new Uint16Array(g.count), column: new Float32Array(g.count) });

/** One piece of the jumper on a chart of its own: the yoke from the neck, the body, or a sleeve. */
export const layOutPiece = (g: Garment, pieces: number[]): ChartLayout => {
  const { row, column } = emptyLayout(g);
  const roundIndices = g.rounds.flatMap((r, k) => (pieces.includes(r.piece) ? [k] : []));
  const { columns } = layOutRounds(g, roundIndices, column);
  const rounds = roundIndices.map((round, k) => ({ round, row: k + 1 }));
  for (const { round, row: at } of rounds) {
    const r = g.rounds[round];
    for (let i = 0; i < r.length; i++) row[r.start + i] = at;
  }
  return { row, column, rows: roundIndices.length, columns, rounds };
};

/**
 * The whole jumper as one chart: the yoke, and above it the body and both
 * sleeves side by side, each over the part of the yoke it was knitted out
 * of, so a column is a column of the knitting all the way from the neck to a
 * cuff.
 *
 * What none of the yoke's columns can carry is a stitch made out of nothing
 * after it: the stitches the body casts on at each underarm, and those each
 * sleeve picks up out of them. Those are let in to columns of their own,
 * beside the stitches they are worked next to, and like a make-one's those
 * columns are empty all the way down the yoke.
 *
 * Above the divide a row holds a round of each piece: the body's twentieth,
 * and each sleeve's twentieth beside it.
 */
export const layOutJumper = (g: Garment): ChartLayout => {
  const { row, column } = emptyLayout(g);
  const yokeRounds = g.rounds.flatMap((r, k) => (r.piece === Piece.Neck || r.piece === Piece.Yoke ? [k] : []));
  const yoke = layOutRounds(g, yokeRounds, column);
  const yokeRows = yokeRounds.length;
  const pieces = [
    [Piece.Body, Piece.Hem],
    [Piece.SleeveRight, Piece.CuffRight],
    [Piece.SleeveLeft, Piece.CuffLeft],
  ].map((ps) => g.rounds.flatMap((r, k) => ((ps as number[]).includes(r.piece) ? [k] : [])));

  // Where the stitches made out of nothing go: a run of them just before the next stitch of their round with a column, or after the last.
  const gaps = new Map<number, { after: number[][]; before: number[][] }>();
  const letIn = (gap: number, side: "after" | "before", ids: number[]) => {
    const at = gaps.get(gap) ?? { after: [], before: [] };
    at[side].push(ids);
    gaps.set(gap, at);
  };
  for (const indices of pieces) {
    const first = g.rounds[indices[0]];
    let waiting: number[] = [];
    let previous: number | undefined;
    for (let i = 0; i < first.length; i++) {
      const s = first.start + i;
      const parent = g.into[s];
      const over = parent >= 0 && column[parent] > 0 && g.piece[parent] === Piece.Yoke ? column[parent] : undefined;
      if (over === undefined) { waiting.push(s); continue; }
      if (waiting.length) letIn(Math.round(over) - 0.5, "before", waiting);
      waiting = [];
      previous = over;
    }
    if (waiting.length) letIn(Math.round(previous ?? yoke.columns) + 0.5, "after", waiting);
  }

  // The yoke's columns renumbered with the new ones among them.
  let columns = 0;
  const moved = new Float64Array(yoke.columns + 2);
  const madeAt = new Map<number, number>();
  const fill = (gap: number) => {
    const at = gaps.get(gap);
    if (!at) return;
    for (const ids of [...at.after, ...at.before]) for (const s of ids) madeAt.set(s, ++columns);
  };
  for (let c = 1; c <= yoke.columns; c++) {
    fill(c - 0.5);
    moved[c] = ++columns;
  }
  fill(yoke.columns + 0.5);
  const placed: number[] = [];
  for (const k of yokeRounds) {
    const r = g.rounds[k];
    for (let i = 0; i < r.length; i++) {
      const s = r.start + i;
      const whole = Math.min(Math.max(Math.floor(column[s]), 1), yoke.columns);
      column[s] = moved[whole] + (column[s] - Math.floor(column[s]));
      placed.push(s);
    }
  }
  const rounds = yokeRounds.map((round, k) => ({ round, row: k + 1 }));
  yokeRounds.forEach((k, at) => {
    const r = g.rounds[k];
    row.fill(at + 1, r.start, r.start + r.length);
  });
  let rows = yokeRows;

  for (const indices of pieces) {
    const first = g.rounds[indices[0]];
    for (let i = 0; i < first.length; i++) {
      const s = first.start + i;
      const parent = g.into[s];
      const over = parent >= 0 && g.piece[parent] === Piece.Yoke ? column[parent] : undefined;
      const at = over ?? madeAt.get(s);
      if (at !== undefined) { column[s] = at; placed.push(s); }
    }
    for (let k = 1; k < indices.length; k++) {
      const r = g.rounds[indices[k]];
      for (let i = 0; i < r.length; i++) {
        const s = r.start + i;
        const below = intoOf(g, s).map((b) => column[b]).filter((c) => c > 0);
        if (below.length) { column[s] = pick(below, columns, leanOf(g.stitch[s])); placed.push(s); }
      }
    }
    indices.forEach((k, at) => {
      const r = g.rounds[k];
      row.fill(yokeRows + 1 + at, r.start, r.start + r.length);
      rounds.push({ round: k, row: yokeRows + 1 + at });
      rows = Math.max(rows, yokeRows + 1 + at);
    });
  }
  rounds.sort((a, b) => a.round - b.round);
  return { row, column, rows, columns, rounds };
};

/** The charts a jumper is knitted from: the whole of it, and each piece on its own. */
export const CHART_VIEWS = [
  { id: "whole", name: "Whole jumper" },
  { id: "yoke", name: "Yoke" },
  { id: "body", name: "Body" },
  { id: "right", name: "Right sleeve" },
  { id: "left", name: "Left sleeve" },
] as const;
export type ChartViewId = (typeof CHART_VIEWS)[number]["id"];

export const layOutView = (g: Garment, view: ChartViewId): ChartLayout => {
  switch (view) {
    case "whole": return layOutJumper(g);
    case "yoke": return layOutPiece(g, [Piece.Neck, Piece.Yoke]);
    case "body": return layOutPiece(g, [Piece.Body, Piece.Hem]);
    case "right": return layOutPiece(g, [Piece.SleeveRight, Piece.CuffRight]);
    case "left": return layOutPiece(g, [Piece.SleeveLeft, Piece.CuffLeft]);
  }
};
