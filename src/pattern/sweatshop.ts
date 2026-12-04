import { Garment, Piece, Stitch as Code } from "../garment/garment";
import type { Stitch } from "../sweatshop/pattern/Stitch";
import type { KindId } from "../sweatshop/pattern/kinds";
import type { RoundKind } from "../sweatshop/pattern/rounds";
import { type ChartLayout, layOutSweater } from "../sweatshop/reading/layout";
import { type MarkerLine, type MarkerRow, startLine } from "../sweatshop/reading/view";
import { PIECE_NAMES, roundNumber } from "./instructions";

/*
 * A jumper as Sweat Shop's chart reads a sweater: every stitch in the order
 * it is worked, each with what it was worked into, its kind and its yarn.
 *
 * Sweat Shop counts from a stitch 0 that is no stitch, so that its progress -
 * the id of the last stitch worked - is 0 before the first. Ours start at 0,
 * so each of ours is one on there: and the number of stitches knitted, the
 * stitch to knit next here, is Sweat Shop's progress as it is.
 *
 * Its pieces are the yoke, the body and the sleeves, the neckband part of
 * the yoke's chart and the hem and cuffs part of their pieces'.
 */

export const SWEATSHOP_PIECES = [
  { id: "yoke", label: "Yoke" },
  { id: "body", label: "Body" },
  { id: "sleeve-right", label: "Right sleeve" },
  { id: "sleeve-left", label: "Left sleeve" },
];

const pieceOf: Record<number, string> = {
  [Piece.Neck]: "yoke",
  [Piece.Yoke]: "yoke",
  [Piece.Body]: "body",
  [Piece.Hem]: "body",
  [Piece.SleeveRight]: "sleeve-right",
  [Piece.CuffRight]: "sleeve-right",
  [Piece.SleeveLeft]: "sleeve-left",
  [Piece.CuffLeft]: "sleeve-left",
};

const kindOf: Record<number, KindId> = {
  [Code.Knit]: "k1",
  [Code.Purl]: "p1",
  [Code.M1L]: "m1",
  [Code.M1R]: "m1",
  [Code.K2tog]: "k2tog",
  [Code.SSK]: "ssk",
  [Code.CastOn]: "castOn",
  [Code.PickUp]: "pickUp",
};

/** The yarn slots: Night, and the Milky Way. */
export const SLOTS = ["A", "B"];

export interface Knitting {
  stitches: Stitch[];
  /** Each round's stitches, Sweat Shop's ids. */
  rounds: number[][];
  kinds: RoundKind[];
  roundPieces: string[];
  /** What each round is called: "Yoke, round 12". */
  names: string[];
  /** What else to say of a round: "rib". */
  labels: string[];
  layout: ChartLayout;
  /** The stitch markers, each a line up its piece's chart. */
  markers: MarkerLine[];
}

/** Sweat Shop's id for one of our stitches, and back. */
export const toSweatShop = (s: number) => s + 1;
export const fromSweatShop = (id: number) => id - 1;

/** The same stitches in these yarns: a new sky changes only the yarns, not the knitting or its layout. */
export const inYarns = (stitches: Stitch[], yarn: Uint8Array): Stitch[] =>
  stitches.map((stitch, id) => (id === 0 ? stitch : { ...stitch, slot: SLOTS[yarn[id - 1]] ?? SLOTS[0] }));

export const knittingOf = (g: Garment, yarn: Uint8Array = new Uint8Array(g.count)): Knitting => {
  const stitches: Stitch[] = new Array(g.count + 1);
  stitches[0] = { id: 0, links: [], type: "castOn", slot: SLOTS[0], piece: "yoke" };
  for (let s = 0; s < g.count; s++) {
    const id = toSweatShop(s);
    const code = g.stitch[s];
    const piece = pieceOf[g.piece[s]];
    const links: number[] = [];
    if (code !== Code.CastOn && code !== Code.PickUp && code !== Code.M1L && code !== Code.M1R) {
      links.push(toSweatShop(g.into[s]));
      if (g.intoSecond[s] >= 0) links.push(toSweatShop(g.intoSecond[s]));
    }
    // The yarn runs on from the stitch before, but where a piece is begun with new yarn: the neck, and each sleeve.
    if (s > 0 && pieceOf[g.piece[s - 1]] === piece) links.push(id - 1);
    const stitch: Stitch = { id, links, type: kindOf[code], slot: SLOTS[yarn[s]] ?? SLOTS[0], piece };
    if (code === Code.PickUp && g.into[s] >= 0) stitch.from = toSweatShop(g.into[s]);
    stitches[id] = stitch;
  }
  const rounds = g.rounds.map((r) => Array.from({ length: r.length }, (_, k) => toSweatShop(r.start + k)));
  const kinds: RoundKind[] = g.rounds.map(() => "round");
  const roundPieces = g.rounds.map((r) => pieceOf[r.piece]);
  const names = g.rounds.map((r, k) => `${PIECE_NAMES[r.piece]}, round ${roundNumber(g, k)}`);
  const labels = g.rounds.map((r) => (r.rib ? "rib" : ""));
  // layOutSweater reads the rounds it is given and keeps them: a copy each, so ours stay as they are.
  const layout = layOutSweater(stitches, rounds.map((r) => r.slice()), kinds, roundPieces);
  return { stitches, rounds, kinds, roundPieces, names, labels, layout, markers: markerLines(g, layout) };
};

/**
 * The garment's markers as lines up the chart, one a piece's chart: a raglan
 * line's marker between the line's two stitches, to the left of the column of
 * the one before it, reached once that one is worked; a start of the round at
 * the chart's edge, beside each round's first stitch, passed as the round
 * before ends. A start of the round that runs on from the yoke's chart to the
 * body's is two lines, one up each.
 */
const markerLines = (g: Garment, layout: ChartLayout): MarkerLine[] => {
  const lines: MarkerLine[] = [];
  for (const marker of g.markers) {
    // Split where the marker goes on from one chart to another.
    const runs: (typeof marker.on)[] = [];
    marker.on.forEach((at, k) => {
      if (k === 0 || pieceOf[g.rounds[at.round].piece] !== pieceOf[g.rounds[marker.on[k - 1].round].piece]) runs.push([]);
      runs[runs.length - 1].push(at);
    });
    for (const run of runs) {
      const route: MarkerRow[] = [];
      for (const { round, before } of run) {
        const start = toSweatShop(g.rounds[round].start);
        const cell = layout.cells.get(toSweatShop(marker.atStart ? before : before - 1));
        if (!cell) continue;
        const column = Math.round(cell.column);
        const row: MarkerRow = marker.atStart
          ? { row: cell.row, after: column, passed: start - 1, start, beside: column }
          : { row: cell.row, after: column, passed: toSweatShop(before - 1), start };
        if (route.length && route[route.length - 1].row === row.row) route[route.length - 1] = row;
        else route.push(row);
      }
      if (route.length === 0) continue;
      const last = run[run.length - 1];
      const end = g.rounds[last.round];
      // A start of the round still on the needles at the end of a piece's chart: behind you once the round after it is begun.
      if (marker.atStart) route[route.length - 1].upTo = toSweatShop(end.start + end.length - 1);
      const lined = marker.atStart ? startLine(route) : route;
      lines.push({
        marker: marker.name,
        after: lined[0].after,
        from: lined[0].row,
        to: lined[lined.length - 1].row,
        placed: lined[0].passed,
        route: lined,
        ...(marker.atStart ? { atStart: true } : {}),
      });
    }
  }
  return lines;
};
