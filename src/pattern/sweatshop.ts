import { Garment, Piece, Stitch as Code } from "../garment/garment";
import type { Stitch } from "../sweatshop/pattern/Stitch";
import { isFabric } from "../sweatshop/pattern/Stitch";
import { type KindId, otherSide } from "../sweatshop/pattern/kinds";
import type { SweaterStitches } from "../sweatshop/pattern/knitted";
import type { Held, RoundKind } from "../sweatshop/pattern/rounds";
import type { StitchKeyId, StitchNote } from "../sweatshop/pattern/design";
import { PIECE_NAMES, yarnFor } from "./instructions";

/*
 * A jumper as Sweat Shop reads a sweater: every stitch and every step in the
 * order they are worked, the rounds they fall in, and what is put on hold
 * (see src/sweatshop/pattern/knitted). Written as Sweat Shop's own engine
 * writes a top-down raglan or yoke, step for step:
 *
 * - the neck cast on, in a round of its own before its first round of rib,
 *   then joined in the round, and a marker placed for the
 *   start of the round, at the middle of the back;
 * - a change of needles from the rib's to the main ones, and back for the
 *   hem and each cuff;
 * - a raglan's four markers placed in the yoke's first round, and taken off
 *   in the dividing round as they are reached;
 * - in the dividing round, each sleeve's stitches put on hold, a step a
 *   stitch, and the underarm cast on in their place;
 * - each sleeve begun by taking its held stitches up again, picking up out
 *   of its underarm, and a marker placed for its own start of the round;
 * - the hem and each cuff bound off in rib.
 *
 * Its stitches are ours, in our order, with the steps and the bind-offs
 * between them; each of ours has the id `ids[s]`. Its progress is the id of
 * the last stitch or step done, stitch 0 being no stitch: so before the
 * first is 0, and the stitches of ours knitted are those at or before it.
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
  [Code.M1R]: "m1r",
  [Code.K2tog]: "k2tog",
  [Code.SSK]: "ssk",
  [Code.CastOn]: "castOn",
  [Code.PickUp]: "pickUp",
};

/** The yarn slots: Night, and the Milky Way. */
export const SLOTS = ["A", "B"];

/** What the pattern says of its stitches, for the knitting panel and the key: see Sweat Shop's design stitchNotes. */
export const STITCH_NOTES: Partial<Record<StitchKeyId, StitchNote>> = {
  castOn: {
    how: "Cast the neck on with the rib's needles, loosely enough that it goes over the head: a long-tail cast-on, or a cable cast-on if that is the one you know.",
  },
  castOnUnderarm: {
    how: "With the sleeve's stitches on hold, cast the underarm on with a backward-loop or cable cast-on, then knit on round the front or the back.",
  },
  m1: {
    abbreviation: "M1L",
    lean: "left",
    how: "Pick up the bar between the stitches from front to back with the left needle, and knit it through the back of the loop.",
  },
  m1r: {
    abbreviation: "M1R",
    lean: "right",
    how: "Pick up the bar between the stitches from back to front with the left needle, and knit it through the front of the loop.",
  },
  pickUp: {
    how: "Insert the needle under both legs of the next stitch cast on at the underarm, wrap the yarn and draw a loop through.",
  },
};

export const SWEATSHOP_PATTERN = { pieces: SWEATSHOP_PIECES, stitchNotes: STITCH_NOTES };

export interface Knitting {
  /** The sweater as Sweat Shop reads one, in Night: see inYarns for the jumper's own yarns. */
  built: SweaterStitches;
  /** Each of our stitches' id here. */
  ids: Int32Array;
  /** Our stitches in the order they are worked: see Garment.worked. */
  order: Int32Array;
  /** Our stitch for each id here, or -1 for a step or a bind-off. */
  ours: Int32Array;
  /** The last id: done once progress gets there. */
  last: number;
}

const millimetres = (needle: string) => parseFloat(needle);

/** What a rib is worked as, from its first stitches: "k1, p1". */
const ribWords = (g: Garment, start: number, length: number) => {
  const codes = Array.from({ length: Math.min(8, length) }, (_, k) => g.stitch[start + k]);
  let knits = 0;
  while (codes[knits] === Code.Knit) knits++;
  let purls = 0;
  while (codes[knits + purls] === Code.Purl) purls++;
  return knits > 0 && purls > 0 ? `k${knits}, p${purls}` : "rib";
};

/** A garment's knitting, worked out once: see knittingOf. */
const knittings = new WeakMap<Garment, Knitting>();
export const knittingFor = (g: Garment): Knitting => {
  let k = knittings.get(g);
  if (!k) knittings.set(g, (k = knittingOf(g)));
  return k;
};

export const knittingOf = (g: Garment): Knitting => {
  const { rib, main } = yarnFor(g.gauge);
  const ribMm = millimetres(rib), mainMm = millimetres(main);
  const stitches: Stitch[] = [{ id: 0, links: [], type: "castOn", slot: SLOTS[0], piece: "yoke", needles: ribMm }];
  const ids = new Int32Array(g.count);
  const rounds: number[][] = [];
  const labels: string[] = [];
  const roundPieces: string[] = [];
  const kinds: RoundKind[] = [];
  const needleChanges: number[] = [];
  const holds: Held[] = [];
  let needles = ribMm;
  /** The fabric stitch worked last in each piece: the yarn runs on from it. */
  const lastIn = new Map<string, number>();

  const add = (stitch: Omit<Stitch, "id">) => {
    const id = stitches.length;
    stitches.push({ ...stitch, id, needles: stitch.needles ?? needles });
    return id;
  };
  const step = (type: KindId, piece: string, more: Partial<Stitch> = {}) => add({ links: [], type, slot: SLOTS[0], piece, ...more });
  const fabric = (piece: string, type: KindId, into: number[], more: Partial<Stitch> = {}) => {
    const before = lastIn.get(piece);
    const id = add({ links: before === undefined ? into : [...into, before], type, slot: SLOTS[0], piece, ...more });
    lastIn.set(piece, id);
    return id;
  };

  // Where each held block goes, and the sleeve that takes it up: from the sleeves' first rounds, which knit into them.
  const sleeveOf = new Map<number, string>();
  for (const r of g.rounds) {
    if ((r.piece !== Piece.SleeveRight && r.piece !== Piece.SleeveLeft) || r.index !== 0) continue;
    for (let k = 0; k < r.length; k++) if (g.stitch[r.start + k] !== Code.PickUp) sleeveOf.set(g.into[r.start + k], pieceOf[r.piece]);
  }
  // The raglan markers: placed before a stitch of the yoke's first round, and taken off as the dividing round reaches the stitch they last stood before.
  const placeBefore = new Map<number, string[]>();
  const offAt = new Map<number, string[]>();
  for (const marker of g.markers) {
    if (marker.atStart) continue;
    const name = marker.name.replace(/ raglan$/, " raglan line");
    const first = marker.on[0].before, last = marker.on[marker.on.length - 1].before;
    placeBefore.set(first, [...(placeBefore.get(first) ?? []), name]);
    offAt.set(last, [...(offAt.get(last) ?? []), name]);
  }
  const heldBlocks = new Map<string, Held>();
  const resumeAt = new Map<string, number>();

  g.rounds.forEach((r, k) => {
    const piece = pieceOf[r.piece];
    const section = PIECE_NAMES[r.piece];
    const want = r.rib ? ribMm : mainMm;
    const sleeveTop = (r.piece === Piece.SleeveRight || r.piece === Piece.SleeveLeft) && r.index === 0;
    const sleeveSecond = (r.piece === Piece.SleeveRight || r.piece === Piece.SleeveLeft) && r.index === 1;

    // ---- between the rounds
    const castOn: number[] = [];
    if (k === 0) {
      // The neck's first round of rib is worked into a cast-on of its own, then joined in the round, as Sweat Shop casts on.
      for (let i = 0; i < r.length; i++) castOn.push(fabric(piece, "castOn", []));
      rounds.push(castOn);
      roundPieces.push(piece);
      kinds.push("round");
      labels.push(`${section} · cast on`);
      step("join", piece);
      step("marker", piece, { marker: "the start of the round" });
    }
    if (sleeveTop) {
      // A piece begun from held stitches: taken up onto the main needles, as Sweat Shop's resume does.
      const held = heldBlocks.get(piece)!;
      needles = want;
      const at = step("resume", piece, { holder: piece, count: held.stitches.length });
      held.resumedAt = at;
      resumeAt.set(piece, at);
      lastIn.delete(piece);
    } else if (want !== needles && k > 0) {
      needles = want;
      step("needles", piece, { needles: want });
      needleChanges.push(rounds.length);
    }
    if (sleeveSecond) step("marker", piece, { marker: `the start of the ${PIECE_NAMES[r.piece].toLowerCase()}'s rounds` });

    // ---- the round, or a short row: one worked from the wrong side goes back the other way, its knits purled
    const round: number[] = [];
    const dividing = r.piece === Piece.Body && r.index === 0;
    const wrong = r.side === "wrong";
    let lastFrom = -1;
    for (let w = 0; w < r.length; w++) {
      const i = wrong ? r.length - 1 - w : w;
      const s = r.start + i;
      const code = g.stitch[s];
      const from = g.into[s];
      if (dividing && code === Code.CastOn && lastFrom >= 0) {
        // Straight after the last stitch knitted from the yoke: the stitches it skips go on hold, then the underarm is cast on.
        let next = -1;
        for (let j = i; j < r.length; j++) if (g.stitch[r.start + j] !== Code.CastOn) { next = g.into[r.start + j]; break; }
        const skipped: number[] = [];
        for (let y = lastFrom + 1; y < next; y++) skipped.push(y);
        if (skipped.length > 0) {
          const holder = sleeveOf.get(skipped[0]) ?? "sleeve";
          for (const name of offAt.get(skipped[0]) ?? []) step("marker", piece, { marker: name, removed: true });
          const heldIds: number[] = [];
          let lastHold = 0;
          for (const y of skipped) {
            heldIds.push(ids[y]);
            lastHold = add({ links: [ids[y]], type: "hold", slot: stitches[ids[y]].slot, piece, holder });
          }
          const held: Held = { holder, stitches: heldIds, parts: [{ at: lastHold, stitches: heldIds }], heldAt: lastHold, edge: [] };
          heldBlocks.set(holder, held);
          holds.push(held);
          lastFrom = -1;
        }
      }
      if (dividing && code !== Code.CastOn) for (const name of offAt.get(from) ?? []) step("marker", piece, { marker: name, removed: true });
      for (const name of placeBefore.get(s) ?? []) step("marker", piece, { marker: name });
      const into = code === Code.CastOn || code === Code.PickUp || code === Code.M1L || code === Code.M1R
        ? []
        : from < 0
          ? [castOn[i]]
          : [ids[from], ...(g.intoSecond[s] >= 0 ? [ids[g.intoSecond[s]]] : [])];
      const id = wrong
        ? fabric(piece, otherSide(kindOf[code]), into, { wrongSide: true })
        : fabric(piece, kindOf[code], into, code === Code.PickUp && from >= 0 ? { from: ids[from] } : {});
      ids[s] = id;
      round.push(id);
      if (from >= 0 && code !== Code.PickUp) lastFrom = from;
    }
    rounds.push(round);
    roundPieces.push(piece);
    kinds.push(r.side ?? "round");
    const shaped = (() => { for (let i = 0; i < r.length; i++) { const c = g.stitch[r.start + i]; if (c === Code.M1L || c === Code.M1R || c === Code.K2tog || c === Code.SSK) return true; } return false; })();
    // German short rows: turned at each end but the last, which runs on to the start of the round.
    const shortRows = g.rounds.filter((x) => x.open);
    const nth = shortRows.indexOf(r);
    if (r.open && nth < shortRows.length - 1) step("turn", piece);
    labels.push(
      r.open ? (nth < shortRows.length - 1 ? `${section} · short row ${nth + 1}, ${r.side} side` : `${section} · short rows, to the start of the round`)
      : dividing ? `${section} · dividing round`
          : sleeveTop ? `${section} · pick-up round`
            : r.rib ? `${section} · ${ribWords(g, r.start, r.length)} round`
              : `${section} · ${shaped ? "shaping" : "plain"} round`,
    );

    // ---- the hem and the cuffs bound off in rib, after their last round
    const lastOfPiece = k + 1 === g.rounds.length || g.rounds[k + 1].piece !== r.piece;
    if (lastOfPiece && (r.piece === Piece.Hem || r.piece === Piece.CuffRight || r.piece === Piece.CuffLeft)) {
      const off: number[] = [];
      for (const below of round) {
        const purled = stitches[below].type === "p1";
        off.push(fabric(piece, purled ? "bindOffPurl" : "bindOff", [below]));
      }
      rounds.push(off);
      roundPieces.push(piece);
      kinds.push("round");
      labels.push(`${section} · bind off`);
    }
  });

  // Each sleeve's underarm: the cast-on stitches it picks up out of.
  for (const stitch of stitches) {
    if (stitch.type !== "pickUp" || stitch.from === undefined) continue;
    heldBlocks.get(stitch.piece)?.edge?.push(stitch.from);
  }
  for (const held of holds) held.edge = [...new Set(held.edge)].sort((a, b) => a - b);

  const ours = new Int32Array(stitches.length).fill(-1);
  ids.forEach((id, s) => { ours[id] = s; });
  const order = new Int32Array(g.count);
  g.worked.forEach((w, s) => { order[w] = s; });
  const roundHeight = (2 * g.gauge.stitches) / g.gauge.rows;
  const built: SweaterStitches = {
    stitches,
    rounds,
    roundLabels: labels,
    roundPieces,
    roundKinds: kinds,
    holds,
    needleChanges,
    checks: {},
    roundHeight,
    knitting: { fromSeam: true, stitches, rounds, roundKinds: kinds, roundPieces, roundHeight },
  };
  return { built, ids, order, ours, last: stitches.length - 1 };
};

/**
 * The floats a jumper lets run long, caught behind the work: where to twist
 * the yarn not in use round the working one. As Sweat Shop's engine marks
 * them (its compiler/engine/rules' floatCatches), every seven stitches.
 */
export const floatCatches = (stitches: Stitch[], rounds: number[][], longest = 7): number[] => {
  const out: number[] = [];
  rounds.forEach((round, index) => {
    const fabric = round.filter((id) => isFabric(stitches[id]));
    const slots = fabric.map((id) => stitches[id].slot);
    if (new Set(slots).size < 2) return;
    const n = slots.length;
    // From a change of yarn, so that no run is cut by where the round begins.
    const start = slots.findIndex((slot, k) => slot !== slots[(k + n - 1) % n]);
    for (let step = 0; step < n; ) {
      let length = 1;
      while (length < n && slots[(start + step + length) % n] === slots[(start + step) % n]) length++;
      if (length > longest) {
        const catches = Math.ceil(length / longest) - 1;
        for (let k = 1; k <= catches; k++) {
          const along = Math.min(length - 2, Math.max(1, Math.round((length * k) / (catches + 1)) - 1 + (index % 2)));
          out.push(fabric[(start + step + along) % n]);
        }
      }
      step += length;
    }
  });
  return out;
};

/**
 * The same stitches in these yarns: a new sky changes only the yarns and
 * where the floats are caught, never the knitting, its steps or its chart's
 * layout. A step, or a stitch bound off, is in the yarn of the stitch it works.
 */
export const inYarns = (k: Knitting, yarn: Uint8Array): Stitch[] => {
  const { built, ours } = k;
  const slotOf = (id: number): string => {
    const s = ours[id];
    if (s >= 0) return SLOTS[yarn[s]] ?? SLOTS[0];
    return SLOTS[0];
  };
  const stitches = built.stitches.map((stitch, id) => {
    if (id === 0) return stitch;
    const s = ours[id];
    if (s >= 0) return { ...stitch, slot: slotOf(id) };
    if (stitch.type === "hold" && stitch.links.length) return { ...stitch, slot: slotOf(stitch.links[0]) };
    return stitch;
  });
  for (const id of floatCatches(stitches, built.rounds)) stitches[id] = { ...stitches[id], catch: true };
  return stitches;
};

/** How many of our stitches are knitted once Sweat Shop's progress is `progress`: those at or before it. */
export const oursKnitted = (k: Knitting, progress: number): number => {
  let low = 0, high = k.ids.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (k.ids[k.order[middle]] <= progress) low = middle + 1;
    else high = middle;
  }
  return low;
};

/** Sweat Shop's progress once `knitted` of our stitches are: the last of them, and none of the steps after it. */
export const progressOf = (k: Knitting, knitted: number): number =>
  knitted <= 0 ? 0 : knitted >= k.ids.length ? k.last : k.ids[k.order[knitted - 1]];
