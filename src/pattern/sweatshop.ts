import { Garment, Piece, Stitch as Code, graftsOf } from "../garment/garment";
import type { Stitch } from "../sweatshop/pattern/Stitch";
import { isFabric } from "../sweatshop/pattern/Stitch";
import { type KindId, otherSide } from "../sweatshop/pattern/kinds";
import type { SweaterStitches } from "../sweatshop/pattern/knitted";
import type { Held, RoundKind } from "../sweatshop/pattern/rounds";
import type { StitchKeyId, StitchNote } from "../sweatshop/pattern/design";
import { countedAt } from "../sweatshop/reading/counted";
import { type RoundIndex, roundNames } from "../sweatshop/reading/progress";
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

/**
 * From the bottom up, the pieces in the order they are knitted - each sleeve
 * from its cuff, the body from its hem, and the yoke they are joined into -
 * the holders the underarms wait on to be grafted, by name, and each
 * underarm as it is grafted, by the holder of its sleeve's side: the chart's
 * view of it (see reading/views' changesUp).
 */
export const UP_PIECES = [
  { id: "sleeve-right", label: "Right sleeve" },
  { id: "sleeve-left", label: "Left sleeve" },
  { id: "body", label: "Body" },
  { id: "yoke", label: "Yoke" },
  { id: "sleeve-right-underarm", label: "Right sleeve's underarm" },
  { id: "sleeve-left-underarm", label: "Left sleeve's underarm" },
  { id: "body-right-underarm", label: "Body's right underarm" },
  { id: "body-left-underarm", label: "Body's left underarm" },
  { id: "graft-sleeve-right-underarm", label: "Right underarm" },
  { id: "graft-sleeve-left-underarm", label: "Left underarm" },
];

/** And what it says of its stitches: the cuffs and the hem cast on, the neck bound off. */
export const UP_NOTES: Partial<Record<StitchKeyId, StitchNote>> = {
  castOn: {
    how: "Cast each cuff on, and the hem, with the rib's needles: a long-tail cast-on, firm and stretchy, or a cable cast-on if that is the one you know.",
    steps: [
      "Measure the tail: wrap the yarn ten times round the needle, and allow that much for every ten stitches to cast on, and 20cm more to weave in.",
      "Make a slip knot there and put it on the needle. It is the first stitch.",
      "Hold the needle in your right hand, the tail over your left thumb and the yarn from the ball over your left forefinger, both ends held in your palm.",
      "Take the needle up through the loop round your thumb, over and round the strand on your forefinger, and back down through the thumb loop.",
      "Let the thumb loop go and spread thumb and finger to snug the new stitch up on the needle - snug, not tight. Repeat until all are on.",
    ],
  },
  m1: STITCH_NOTES.m1,
  m1r: STITCH_NOTES.m1r,
  bindOff: {
    how: "Knit the stitch, then lift the stitch before it over it and off the needle. The neck is bound off in rib, loosely, to go over a head: hold a needle a size or two larger in your right hand, or work Jeny's surprisingly stretchy bind-off if you know it.",
  },
};

/**
 * A step in the pattern's own words, where the knitting panel's would not
 * fit it: the heading, how to do it, and what the button says once it is
 * done. See KnittingPanel's StepWords.
 */
export interface Said {
  heading: string;
  how: string;
  done?: string;
}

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
  /** Its pieces, and the holders it names: see SWEATSHOP_PIECES and UP_PIECES. */
  pieces: { id: string; label: string }[];
  /** What it says of its stitches: see STITCH_NOTES and UP_NOTES. */
  notes: Partial<Record<StitchKeyId, StitchNote>>;
  /** The two together, as Sweat Shop's design gives them: what reading the knitting's rounds takes. */
  pattern: { pieces: Knitting["pieces"]; stitchNotes: Knitting["notes"] };
  /** Its steps in its own words, by the first step of each run of them: see Said. From the top down there are none - the panel's own fit. */
  said: Map<number, Said>;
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

export const knittingOf = (g: Garment): Knitting => (g.direction === "up" ? knittingUp(g) : knittingDown(g));

/** Our stitches by id, our working order, and the Knitting made of them. */
const finished = (
  g: Garment,
  ids: Int32Array,
  built: SweaterStitches,
  pieces: Knitting["pieces"],
  notes: Knitting["notes"],
  said = new Map<number, Said>(),
): Knitting => {
  const ours = new Int32Array(built.stitches.length).fill(-1);
  ids.forEach((id, s) => { ours[id] = s; });
  const order = new Int32Array(g.count);
  g.worked.forEach((w, s) => { order[w] = s; });
  return { built, ids, order, ours, last: built.stitches.length - 1, pieces, notes, pattern: { pieces, stitchNotes: notes }, said };
};

const knittingDown = (g: Garment): Knitting => {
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
  return finished(g, ids, built, SWEATSHOP_PIECES, STITCH_NOTES);
};

/**
 * A jumper knitted from the bottom up, as Sweat Shop would write it: the
 * same stitches turned the other way up (see garment's bottomUp), with the
 * steps a bottom-up yoke takes, which are its own.
 *
 * - Each sleeve, then the body, cast on with the rib's needles in a round of
 *   its own, joined in the round, and a marker placed for its start of the
 *   round: a sleeve's at the middle of its underarm, the body's at the middle
 *   of the back.
 * - The needles changed from the rib's to the main ones after each cuff and
 *   the hem, and back for the neckband.
 * - At the top of each sleeve, its stitches put on hold, a step a stitch:
 *   those at its underarm on one holder - either side of where its rounds
 *   begin, so in two parts - and the rest, its top, on another.
 * - The joining round knitted on from the body: across the back to the
 *   underarm, the body's underarm put on hold, the sleeve's top taken up
 *   again and knitted across, and so round the front and the other sleeve.
 *   A raglan's four markers are placed in it, and taken off in the yoke's
 *   last round as they are reached.
 * - The yoke decreased to the neck, the back raised with short rows where it
 *   is, and the neckband bound off in rib.
 * - Last, each underarm grafted, the sleeve's held stitches to the body's, a
 *   step a pair, as the stitches the top down cast on at the underarm and
 *   picked up out of it were each other's.
 */
const knittingUp = (g: Garment): Knitting => {
  if (!g.twin) throw new Error("a jumper from the bottom up is the one from the top down turned over");
  const { rib, main } = yarnFor(g.gauge);
  const ribMm = millimetres(rib), mainMm = millimetres(main);
  const stitches: Stitch[] = [{ id: 0, links: [], type: "castOn", slot: SLOTS[0], piece: pieceOf[g.rounds[0].piece], needles: ribMm }];
  const ids = new Int32Array(g.count);
  const rounds: number[][] = [];
  const labels: string[] = [];
  const roundPieces: string[] = [];
  const kinds: RoundKind[] = [];
  const needleChanges: number[] = [];
  const holds: Held[] = [];
  let needles = ribMm;
  const lastIn = new Map<string, number>();
  // The steps in our own words, by the first of each run: the panel's are for a sweater knitted from the top.
  const said = new Map<number, Said>();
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
  const pushRound = (round: number[], piece: string, kind: RoundKind, label: string) => {
    rounds.push(round);
    roundPieces.push(piece);
    kinds.push(kind);
    labels.push(label);
  };
  /** Our stitches put on hold, a step each, under a holder; the last step. */
  const hold = (ours: number[], piece: string, holder: string) => {
    let at = 0;
    for (const s of ours) at = add({ links: [ids[s]], type: "hold", slot: SLOTS[0], piece, holder });
    return at;
  };

  // Which of our stitches a round above knits into: the rest of a piece's last round is its underarm.
  const knitInto = new Uint8Array(g.count);
  for (let s = 0; s < g.count; s++) {
    if (g.into[s] >= 0) knitInto[g.into[s]] = 1;
    if (g.intoSecond[s] >= 0) knitInto[g.intoSecond[s]] = 1;
  }
  // The raglan markers: placed in the joining round, and taken off as the yoke's last round reaches them.
  const placeBefore = new Map<number, string[]>();
  const offBefore = new Map<number, string[]>();
  for (const marker of g.markers) {
    if (marker.atStart) continue;
    const name = marker.name.replace(/ raglan$/, " raglan line");
    const first = marker.on[0].before, last = marker.on[marker.on.length - 1].before;
    placeBefore.set(first, [...(placeBefore.get(first) ?? []), name]);
    offBefore.set(last, [...(offBefore.get(last) ?? []), name]);
  }
  const starts: Record<string, string> = {
    "sleeve-right": "the start of the right sleeve's rounds",
    "sleeve-left": "the start of the left sleeve's rounds",
    body: "the start of the round",
  };
  const sideOf = (piece: string) => (piece === "sleeve-left" ? "left" : "right");
  const heldTops = new Map<string, Held>();
  const underarms = new Map<string, Held>();
  // Each underarm's held stitches, as ours: what the grafts pair up.
  const underarmOurs = new Map<string, number[]>();
  // Our stitch for each id made so far.
  const ours: number[] = [];
  const shortRows = g.rounds.filter((x) => x.open);
  const lastYoke = g.rounds.reduce((last, r, k) => (r.piece === Piece.Yoke && !r.open ? k : last), -1);

  g.rounds.forEach((r, k) => {
    const piece = pieceOf[r.piece];
    const section = PIECE_NAMES[r.piece];
    const want = r.rib ? ribMm : mainMm;
    const begun = k === 0 || pieceOf[g.rounds[k - 1].piece] !== piece;
    const joining = r.piece === Piece.Yoke && r.index === 0;

    // ---- between the rounds
    let castOn: number[] = [];
    if (begun && !joining) {
      // A piece begun with a cast-on of its own, with the needles its first round is knitted on, then joined in the round.
      needles = want;
      castOn = Array.from({ length: r.length }, () => fabric(piece, "castOn", []));
      pushRound(castOn, piece, "round", `${section} · cast on`);
      step("join", piece);
      step("marker", piece, { marker: starts[piece] });
    } else if (want !== needles) {
      needles = want;
      step("needles", piece, { needles: want });
      needleChanges.push(rounds.length);
    }
    // The yarn runs on from the body into the yoke: the joining round is knitted on from the body's last.
    if (joining) lastIn.set(piece, lastIn.get("body")!);

    // ---- the round, or a short row: one worked from the wrong side goes back the other way, its knits purled
    const round: number[] = [];
    const wrong = r.side === "wrong";
    // In the joining round, the body's last round, and the next of its stitches to knit into.
    const body = joining ? g.rounds.filter((x) => x.piece === Piece.Body).pop() : undefined;
    let nextBody = 0;
    for (let w = 0; w < r.length; w++) {
      const i = wrong ? r.length - 1 - w : w;
      const s = r.start + i;
      const code = g.stitch[s];
      const from = g.into[s];
      if (body && from >= 0 && g.piece[from] !== Piece.Body && (w === 0 || g.piece[g.into[s - 1]] !== g.piece[from])) {
        // Come to a sleeve: the body's underarm, the stitches up to the next it knits into, put on hold, and the sleeve's top taken up.
        const sleeve = pieceOf[g.piece[from]];
        let resume = body.length;
        for (let j = i + 1; j < r.length; j++) {
          const above = g.into[r.start + j];
          if (above >= 0 && g.piece[above] === Piece.Body) { resume = above - body.start; break; }
        }
        const underarm = Array.from({ length: resume - nextBody }, (_, n) => body.start + nextBody + n);
        nextBody = resume;
        const side = sideOf(sleeve);
        const sleeveName = side === "left" ? "left sleeve" : "right sleeve";
        if (underarm.length > 0) {
          const holder = `body-${side}-underarm`;
          said.set(stitches.length, {
            heading: `Put ${underarm.length} stitches on hold for the ${side} underarm`,
            how: `Slip the next ${underarm.length} onto a length of waste yarn: the body's ${side} underarm. They wait there, under the ${sleeveName}, to be grafted to its own underarm once the yoke is done, and leave the chart till then, with the columns under them.`,
            done: "Held: carry on",
          });
          const at = hold(underarm, piece, holder);
          const held: Held = { holder, stitches: underarm.map((u) => ids[u]), parts: [{ at, stitches: underarm.map((u) => ids[u]) }], heldAt: at };
          holds.push(held);
          underarms.set(holder, held);
          underarmOurs.set(holder, underarm);
        }
        const top = heldTops.get(sleeve)!;
        said.set(stitches.length, {
          heading: `Join the ${sleeveName}`,
          how: `Put the ${top.stitches.length} stitches held for the ${sleeveName} onto the left-hand needle, the sleeve's right side out and its held underarm facing the body's, and knit on across them, pulling the yarn snug across the gap. They are part of the yoke's round from now on, and the sleeve comes onto the chart under them.`,
          done: "Joined: carry on",
        });
        top.resumedAt = step("resume", piece, { holder: sleeve, count: top.stitches.length, needles });
      }
      if (body && from >= 0 && g.piece[from] === Piece.Body) {
        if (from - body.start !== nextBody) throw new Error("the joining round knits into the body out of order");
        nextBody++;
      }
      for (const name of offBefore.get(s) ?? []) if (k === lastYoke) step("marker", piece, { marker: name, removed: true });
      for (const name of placeBefore.get(s) ?? []) step("marker", piece, { marker: name });
      const made = code === Code.M1L || code === Code.M1R;
      const into = made ? [] : from < 0 ? [castOn[i]] : [ids[from], ...(g.intoSecond[s] >= 0 ? [ids[g.intoSecond[s]]] : [])];
      const id = wrong ? fabric(piece, otherSide(kindOf[code]), into, { wrongSide: true }) : fabric(piece, kindOf[code], into);
      ids[s] = id;
      ours[id] = s;
      round.push(id);
    }
    const shaped = (() => { for (let i = 0; i < r.length; i++) { const c = g.stitch[r.start + i]; if (c === Code.M1L || c === Code.M1R || c === Code.K2tog || c === Code.SSK) return true; } return false; })();
    const nth = shortRows.indexOf(r);
    pushRound(
      round,
      piece,
      r.side ?? "round",
      r.open ? (nth < shortRows.length - 1 ? `${section} · short row ${nth + 1}, ${r.side} side` : `${section} · short rows, to the start of the round`)
        : joining ? `${section} · joining round`
          : r.rib ? `${section} · ${ribWords(g, r.start, r.length)} round`
            : `${section} · ${shaped ? "shaping" : "plain"} round`,
    );
    // German short rows: turned at each end but the last, which runs on to the start of the round.
    if (r.open && nth < shortRows.length - 1) step("turn", piece);

    // ---- the top of each sleeve put on hold, round from where its rounds begin: its underarm either side, and its top between
    const lastOfPiece = k + 1 === g.rounds.length || pieceOf[g.rounds[k + 1].piece] !== piece;
    if (lastOfPiece && (r.piece === Piece.SleeveRight || r.piece === Piece.SleeveLeft)) {
      const underarm = `${piece}-underarm`;
      const parts: { at: number; stitches: number[] }[] = [];
      const top: number[] = [];
      let topAt = 0;
      const side = sideOf(piece);
      const sleeveName = `${side} sleeve`;
      // The runs round the needle from the start of the round, under the arm or not, and the words for each.
      const runs: { from: number; to: number; under: boolean }[] = [];
      for (let i = 0; i < r.length; ) {
        const under = !knitInto[r.start + i];
        let j = i;
        while (j < r.length && !knitInto[r.start + j] === under) j++;
        runs.push({ from: i, to: j, under });
        i = j;
      }
      const wide = runs.reduce((n, run) => n + (run.under ? run.to - run.from : 0), 0);
      let heldUnder = 0;
      runs.forEach((run, n) => {
        const count = run.to - run.from;
        const last = n === runs.length - 1;
        const tail = last ? " Then break the yarn, leaving a tail to weave in." : "";
        if (!run.under) {
          said.set(stitches.length, {
            heading: `Put ${count} stitches on hold for the ${sleeveName}`,
            how: `Slip the next ${count} onto a spare needle or another length of waste yarn: the top of the ${sleeveName}, which the yoke knits on from once the sleeves are joined to the body. They leave the chart till then, and so does the yoke to be knitted from them: the ${sleeveName}'s own view shows them waiting, each under a bracket, and the yoke over them crosshatched.${tail}`,
            done: "Held: carry on",
          });
        } else if (heldUnder === 0) {
          said.set(stitches.length, {
            heading: `Put ${count} stitches on hold for the ${side} underarm`,
            how:
              `The ${sleeveName} is knitted. Its ${wide} underarm stitches are not knitted on: they wait on waste yarn, to be grafted to the body's once the yoke is done. ` +
              (n === 0 ? "Take off the marker at the start of the round and slip the first " : "Slip the next ") +
              `${count} onto a length of waste yarn` +
              (count < wide ? `; the other ${wide - count} join them.` : ".") +
              tail,
            done: "Held: carry on",
          });
        } else {
          said.set(stitches.length, {
            heading: `Put ${count} more stitches on hold for the ${side} underarm`,
            how: `Slip ${last ? "the last" : "the next"} ${count} onto the waste yarn with the first ${heldUnder}, so that the underarm's ${wide} stitches are together, ready to graft.${tail}`,
            done: "Held: carry on",
          });
        }
        if (run.under) heldUnder += count;
        const runOf = Array.from({ length: count }, (_, k) => r.start + run.from + k);
        const at = hold(runOf, piece, run.under ? underarm : piece);
        if (run.under) parts.push({ at, stitches: runOf.map((u) => ids[u]) });
        else {
          top.push(...runOf);
          topAt = at;
        }
      });
      if (parts.length === 0 || top.length === 0) throw new Error("a sleeve with no underarm, or nothing for the yoke to knit into");
      const topHeld: Held = { holder: piece, stitches: top.map((u) => ids[u]), parts: [{ at: topAt, stitches: top.map((u) => ids[u]) }], heldAt: topAt };
      // The underarm round the needle: its last part, at the end of the round, then its first.
      const underHeld: Held = { holder: underarm, stitches: [...parts].reverse().flatMap((part) => part.stitches), parts, heldAt: parts[0].at };
      holds.push(underHeld, topHeld);
      heldTops.set(piece, topHeld);
      underarms.set(underarm, underHeld);
      underarmOurs.set(underarm, [...parts].reverse().flatMap((part) => part.stitches.map((id) => ours[id])));
    }

    // ---- the neckband bound off in rib, after its last round
    if (k + 1 === g.rounds.length) {
      const off = round.map((below) => fabric(piece, stitches[below].type === "p1" ? "bindOffPurl" : "bindOff", [below]));
      pushRound(off, piece, "round", `${section} · bind off`);
    }
  });

  /*
   * Each underarm grafted: the body's held stitches to the sleeve's, a pair
   * at a time along it. Each pair is a stitch the top down cast on at the
   * underarm and the one the sleeve picked up out of it.
   */
  const graftTo = new Map(graftsOf(g));
  for (const side of ["left", "right"]) {
    const sleeve = `sleeve-${side}`;
    const bodyHeld = underarms.get(`body-${side}-underarm`);
    const sleeveHeld = underarms.get(`${sleeve}-underarm`);
    if (!bodyHeld || !sleeveHeld) continue;
    const holder = sleeveHeld.holder;
    const pairs = (underarmOurs.get(bodyHeld.holder) ?? []).map((s) => {
      const other = graftTo.get(s);
      if (other === undefined) throw new Error("an underarm stitch with nothing to graft it to");
      return [ids[s], ids[other]];
    });
    const sleeveOurs = new Set((underarmOurs.get(holder) ?? []).map((s) => ids[s]));
    if (pairs.length !== sleeveOurs.size || pairs.some(([, other]) => !sleeveOurs.has(other))) {
      throw new Error("an underarm's two sides do not graft stitch for stitch");
    }
    const sleeveName = `${side} sleeve`;
    said.set(stitches.length, {
      heading: `Graft the ${side} underarm`,
      how:
        `Put the body's ${pairs.length} stitches held at the ${side} underarm on one needle, and the ${sleeveName}'s ${pairs.length} on another. ` +
        "Hold the two side by side, wrong sides together, and with a tapestry needle and a length of yarn four times as long as the underarm is wide, graft them in Kitchener stitch from one corner to the other: " +
        "to begin, through the first on the front needle purlwise and the first on the back knitwise, leaving both on; " +
        "then for each pair, on the front knitwise and off, the next purlwise and leave it; on the back purlwise and off, the next knitwise and leave it. " +
        "Close any gap at the corners as you weave the ends in.",
      done: "Grafted: carry on",
    });
    let first: number | undefined;
    for (const links of pairs) {
      const at = add({ links, type: "graft", slot: SLOTS[0], piece: sleeve, holder });
      first ??= at;
    }
    bodyHeld.resumedAt = first;
    sleeveHeld.resumedAt = first;
  }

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
    bottomUp: true,
  };
  return finished(g, ids, built, UP_PIECES, UP_NOTES, said);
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
    if ((stitch.type === "hold" || stitch.type === "graft") && stitch.links.length) return { ...stitch, slot: slotOf(stitch.links[0]) };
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

/**
 * Where one of our stitches is, as the chart and the knitting panel say it:
 * "Yoke, round 143, stitch 12". The round is named as Sweat Shop names it,
 * counted in the piece it is knitted in from that piece's cast-on - from the
 * top down, the neck's, which the body and sleeves count on from; from the
 * bottom up, each sleeve's and the body's own, which the yoke counts on from -
 * and the stitch is its place along that round.
 */
const named = new WeakMap<RoundIndex, string[]>();
const placeOf = (g: Garment, s: number) => {
  const k = knittingFor(g);
  const { view, index } = countedAt(k.pattern as never, k.built, 0);
  const cell = view.layout.cells.get(k.ids[s]);
  if (!cell) return undefined;
  let names = named.get(index);
  if (!names) named.set(index, (names = roundNames(index)));
  return { round: names[cell.round - 1] ?? `Round ${cell.round}`, stitch: cell.index };
};
export const stitchWhere = (g: Garment, s: number): string | undefined => {
  const place = placeOf(g, s);
  return place && `${place.round}, stitch ${place.stitch}`;
};
/** The round a stitch is in, as the chart names it: "Yoke, round 143". See stitchWhere. */
export const roundWhere = (g: Garment, s: number): string | undefined => placeOf(g, s)?.round;
