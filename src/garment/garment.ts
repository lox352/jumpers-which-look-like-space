import { Shaper, bodyFor, girthAt } from "./shaper";
import { Gauge, Size, defaultGauge } from "./sizes";
import { Vec, add, cross, dot, lerp, normalise, scale, sub } from "./vector";

/*
 * A jumper knitted from the top down, stitch by stitch.
 *
 * Cast on at the neck, a rib, then the yoke grows to the underarms. There it
 * divides: the body is the front and back with stitches cast on under each
 * arm, and each sleeve is its held stitches with as many picked up from that
 * cast-on. The three yokes differ only in where the yoke's increases go:
 *
 * - round: a few increase rounds spread evenly all the way round;
 * - raglan: four lines of two stitches from the neck down, a marker between
 *   each line's two, and an increase either side of each line;
 * - fitted: a round yoke shaped by the body it is worn on: every other round
 *   grows as much as the body does round there, its increases where the body
 *   has the room for them and the same either side (see shaper.ts).
 *
 * Each stitch is also placed in space, worn: y up, the front facing +z, the
 * wearer's left at +x, the underarms at y = 0, and the arms held out and
 * down. That pose is what the sky is projected from. It is drawn, not
 * settled: a blocked jumper on a stand.
 *
 * Every round begins at the middle of the back and runs to the wearer's
 * right first, so the first sleeve the dividing round reaches is the right.
 *
 * The same jumper can be knitted the other way, from the hem and the cuffs
 * up: see bottomUp.
 */

export type Construction = "round" | "fitted" | "raglan";
export const constructions: Construction[] = ["round", "fitted", "raglan"];

export const Piece = {
  Neck: 0,
  Yoke: 1,
  Body: 2,
  Hem: 3,
  SleeveRight: 4,
  CuffRight: 5,
  SleeveLeft: 6,
  CuffLeft: 7,
} as const;
export type PieceId = (typeof Piece)[keyof typeof Piece];

export const Kind = {
  Knit: 0,
  Rib: 1,
  Increase: 2,
  Decrease: 3,
  CastOn: 4,
  PickUp: 5,
} as const;

/**
 * What a knitter does to make each stitch: the chart's symbols, and the
 * written pattern's words. A make-one is picked up from the strand between
 * two stitches and is worked into nothing; a decrease is worked into two.
 * As it looks from the right side: a short row worked back from the wrong
 * side purls what shows as knits (see Round.side).
 */
export const Stitch = {
  Knit: 0,
  Purl: 1,
  M1L: 2,
  M1R: 3,
  K2tog: 4,
  SSK: 5,
  CastOn: 6,
  PickUp: 7,
} as const;
export type StitchCode = (typeof Stitch)[keyof typeof Stitch];

export interface Round {
  piece: PieceId;
  /** Within its piece, in the order it is knitted: from the top, or knitted from the bottom up, from the bottom. */
  index: number;
  /** The first stitch's id. A round's stitches have consecutive ids. */
  start: number;
  length: number;
  rib: boolean;
  /**
   * A short row, worked flat across the back of the neck and turned: its
   * ends do not meet. Its stitches are kept, as every round's are, in order
   * round the jumper from the middle of the back, whichever way it is
   * worked; a short row across the middle of the back starts before it, at
   * fractions below 0.
   */
  open?: boolean;
  /** A short row's side: worked on the right side the way the rounds go, or on the wrong side back the other way. */
  side?: "right" | "wrong";
}

export interface Counts {
  neck: number;
  yoke: number;
  body: number;
  back: number;
  sleeveTop: number;
  underarm: number;
  sleeve: number;
  wrist: number;
}

/** Which way a jumper is knitted: from the neck down, or from the hem and the cuffs up. */
export type Direction = "down" | "up";
export const directions: Direction[] = ["down", "up"];

/**
 * A jumper knitted from the bottom up is the jumper knitted from the top
 * down, worked the other way: the same stitches in the same places and the
 * same colours, a few make-ones apart. Everything worked out from where the
 * stitches are - the shape it settles to, the sky over it - is worked out on
 * that one, which the rest of the site knows, and carried over stitch by
 * stitch. See bottomUp.
 */
export interface Twin {
  /** The jumper knitted from the top down. */
  garment: Garment;
  /** Each stitch's twin there: the stitch where it is. */
  of: Int32Array;
  /** And each of those stitches' here: -1 for a make-one of the yoke's first round, which knitted the other way is never made. */
  here: Int32Array;
  /** The stitches beside one of those: each stands half way over it, the round closing up over the gap. */
  over: Map<number, number>;
}

/** A stitch marker on the needles, from the round it is placed in to the one it comes off in. */
export interface Marker {
  /** What it marks: "the start of the round", "the right back raglan". */
  name: string;
  /** It marks the start of the round, so stands before each round's first stitch. */
  atStart: boolean;
  /** Each round it is on, in order: the round, as an index into rounds, and the stitch it stands just before. */
  on: { round: number; before: number }[];
}

export interface Garment {
  construction: Construction;
  size: Size;
  gauge: Gauge;
  count: number;
  rounds: Round[];
  counts: Counts;
  piece: Uint8Array;
  kind: Uint8Array;
  /** Each stitch's round, as an index into rounds. */
  round: Uint32Array;
  /**
   * Where each stitch is round its round, from 0 to 1, rising: from the
   * middle of the back on the body and yoke, from the middle of the
   * underarm on a sleeve. The same place on a jumper at another tension has
   * the same fraction.
   */
  fraction: Float32Array;
  /**
   * The stitch each was worked into, in the round before it: -1 for the
   * cast-on, and for the stitches cast on under the arms, which the sleeves'
   * picked-up stitches are then worked into.
   */
  below: Int32Array;
  /**
   * What each stitch was knitted into, exactly as the pattern is worked: -1
   * for a make-one and a cast-on stitch, and for a decrease the first of its
   * two, with the second in intoSecond. `below` is the same, but for a
   * make-one is the stitch its neighbour was knitted into, so that the
   * fabric has no holes for the physics and the drawing.
   */
  into: Int32Array;
  intoSecond: Int32Array;
  /** What each stitch is: see Stitch. */
  stitch: Uint8Array;
  /**
   * When each stitch is worked: its place in the order of work. The same as
   * its id but in a short row worked from the wrong side, whose stitches are
   * worked from the last round to the first.
   */
  worked: Uint32Array;
  /** How the back of the neck is raised: by short rows, or not at all (as every jumper was before they came). */
  backNeck: BackNeck;
  /** Which way it is knitted. */
  direction: Direction;
  /** Knitted from the bottom up, the same jumper knitted from the top down, stitch by stitch. */
  twin?: Twin;
  /** Where each stitch sits worn, in cm; three numbers a stitch. */
  position: Float32Array;
  /** Outward from the fabric. */
  normal: Float32Array;
  /** Along the round, the way it is knitted. */
  along: Float32Array;
  stitchCm: number;
  rowCm: number;
  /** The middle of the chest, where a radial projection looks out from. */
  centre: Vec;
  /**
   * The stitch markers: the start of the round on the neck, yoke and body,
   * from the join at the middle of the back, and on each sleeve from its
   * underarm; and a raglan's four, one in the middle of each line.
   */
  markers: Marker[];
}

const multiple = (stitches: number, of: number, least = of) =>
  Math.max(least, Math.round(stitches / of) * of);

/** The yoke's lower edge is split, from the start of the round, into these. */
type Segments = [backRight: number, sleeveRight: number, front: number, sleeveLeft: number, backLeft: number];

interface YokeRound {
  length: number;
  /** Where each stitch is round the yoke, 0 to 1 from the middle of the back. */
  t: number[];
  /** The stitches of the round that are make-ones, and which way each leans. */
  increases: Map<number, "L" | "R">;
  /** A raglan's: where each of its four lines' markers stands, before this stitch of the round. */
  lines?: number[];
}

const evenly = (count: number, among: number): number[] =>
  Array.from({ length: count }, (_, j) => Math.floor(((j + 0.5) * among) / count));

/** Rounds spread evenly through a span, as many as asked and no two the same. */
const spread = (count: number, rounds: number, from = 0): Set<number> => {
  if (count > rounds) throw new Error(`${count} shaping rounds do not fit in ${rounds}`);
  return new Set(evenly(count, rounds).map((r) => r + from));
};

const uniformRound = (length: number, increases: number): YokeRound => ({
  length,
  t: Array.from({ length }, (_, i) => (i + 0.5) / length),
  increases: new Map(evenly(increases, length).map((i) => [i, "L" as const])),
});

/** A yoke round in segments, each over its share of the lower edge. */
const segmentedRound = (segments: Segments, finalShares: number[], increases: Map<number, "L" | "R">): YokeRound => {
  const t: number[] = [];
  const lines: number[] = [];
  let start = 0;
  segments.forEach((count, k) => {
    if (k > 0) lines.push(t.length);
    for (let i = 0; i < count; i++) t.push(start + ((i + 0.5) / count) * finalShares[k]);
    start += finalShares[k];
  });
  return { length: t.length, t, increases, lines };
};

/**
 * The raglan's lines: from these segments to the final ones, the body's
 * increases spread over the rounds given, and the sleeves' too.
 */
const raglanRounds = (from: Segments, to: Segments, rounds: number, finalShares: number[]): YokeRound[] => {
  const bodyIncreases = (to[2] - from[2]) / 2;
  const sleeveIncreases = (to[1] - from[1]) / 2;
  if (!Number.isInteger(bodyIncreases) || !Number.isInteger(sleeveIncreases) || to[0] - from[0] !== bodyIncreases) {
    throw new Error("raglan segments do not grow by two a line");
  }
  const bodyRounds = spread(bodyIncreases, rounds);
  const sleeveRounds = spread(sleeveIncreases, rounds);
  const result: YokeRound[] = [];
  const now = [...from] as Segments;
  for (let r = 0; r < rounds; r++) {
    const body = bodyRounds.has(r);
    const sleeve = sleeveRounds.has(r);
    if (body) { now[0] += 1; now[2] += 2; now[4] += 1; }
    if (sleeve) { now[1] += 2; now[3] += 2; }
    const increases = new Map<number, "L" | "R">();
    let start = 0;
    now.forEach((count, k) => {
      const grew = (k === 1 || k === 3) ? sleeve : body;
      if (grew) {
        // Either side of each line of two, its stitches one each side of its marker, leaning away from it: a back half grows at its line, the rest at both ends.
        if (k !== 4) increases.set(start + count - 2, "R");
        if (k !== 0) increases.set(start + 1, "L");
      }
      start += count;
    });
    result.push(segmentedRound([...now] as Segments, finalShares, increases));
  }
  return result;
};

/**
 * A fitted yoke: a round yoke shaped by the body. Every other round, the last
 * one of them, grows by as much as the body grows round from the round
 * before, and puts its increases where the body has the room for them, the
 * same either side of the middle of the back and front (see shaper.ts).
 * Each stitch is drawn where the shaping leaves it round the neck at the
 * top, and evenly round the lower edge at the bottom.
 */
const fittedRounds = (neck: number, yoke: number, rounds: number, size: Size, gauge: Gauge): YokeRound[] => {
  const body = bodyFor(size.chestCm);
  const roundsPerCm = gauge.rows / 10;
  const shaper = new Shaper({ body, neck, roundsPerCm });
  const top = girthAt(body, 0), bottom = girthAt(body, rounds / roundsPerCm);
  const target = (r: number) => neck + ((yoke - neck) * (girthAt(body, (r + 1) / roundsPerCm) - top)) / (bottom - top);
  const result: YokeRound[] = [];
  let length = neck;
  for (let r = 0; r < rounds; r++) {
    let next = length;
    if (r === rounds - 1) next = yoke;
    else if ((rounds - 1 - r) % 2 === 0) next = Math.min(yoke, Math.max(length, 2 * Math.round(target(r) / 2)));
    const places = shaper.place(next);
    const made = new Uint8Array(next);
    for (const p of places) made[p] = 1;
    shaper.knit(made);
    const B = shaper.division();
    const f = (r + 1) / rounds;
    const t = Array.from({ length: next }, (_, i) => (1 - f) * ((B[i] + B[i + 1]) / 2) + f * ((i + 0.5) / next));
    // Mirrored: those on the way out from the back to the front lean left, those on the way back lean right.
    result.push({ length: next, t, increases: new Map(places.map((p) => [p, p < next / 2 ? "L" : "R"])) });
    length = next;
  }
  return result;
};

const yokeRounds = (construction: Construction, neck: number, final: Segments, rounds: number, size: Size, gauge: Gauge): YokeRound[] => {
  const yoke = final.reduce((a, b) => a + b, 0);
  const shares = final.map((count) => count / yoke);
  if (construction === "raglan") {
    const sleeve = multiple(neck * 0.06, 2);
    const front = (neck - 2 * sleeve) / 2;
    return raglanRounds([front / 2, sleeve, front, sleeve, front / 2], final, rounds, shares);
  }
  if (construction === "fitted") return fittedRounds(neck, yoke, rounds, size, gauge);
  // Round: increase rounds spread down the yoke, each growing the yoke by the same factor.
  const steps = 5;
  const at = [0.1, 0.28, 0.46, 0.64, 0.82].map((f) => Math.floor(f * rounds));
  const result: YokeRound[] = [];
  let length = neck;
  for (let r = 0; r < rounds; r++) {
    const step = at.indexOf(r);
    const next = step < 0 ? length : step === steps - 1 ? yoke : multiple(neck * (yoke / neck) ** ((step + 1) / steps), 4);
    result.push(uniformRound(next, next - length));
    length = next;
  }
  return result;
};

/** Raised by short rows across the back, after the neck's rib; or level, the yoke straight from the rib. */
export type BackNeck = "raised" | "level";

/**
 * The back of the neck's short rows, as the earth site and Sweat Shop work
 * them: German short rows, in pairs, each pair turning further out either
 * side of the middle of the back. Three pairs, the first turning a sixth of
 * the neck's stitches either side of the middle, each after it a twentieth
 * further.
 */
export const shortRowsFor = (neck: number) => {
  const first = Math.round(neck * 0.16), extend = Math.round(neck * 0.05), pairs = 3;
  return Array.from({ length: pairs }, (_, p) => first + p * extend);
};

/** A short row: which side it is worked from, and where its stitches are. */
export interface ShortRow {
  side: "right" | "wrong";
  /** Its stitches, as places round the neck from the start of the round (negative before it), in the order the round goes. */
  places: number[];
}

/**
 * The short rows, in the order each row is worked. A turn leaves a double
 * stitch, slipped on the row back and worked as one later: so a right-side
 * row stops a stitch short of where the wrong side's turned, and the wrong
 * side a stitch short of the right's. The last runs on from the last turn to
 * the start of the round. Places count the way the rounds go, whichever way
 * that is round the body: from the top down to the wearer's right, from the
 * bottom up to the left.
 */
export const shortRowPlaces = (neck: number): ShortRow[] => {
  const reaches = shortRowsFor(neck);
  const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, k) => from + k);
  const rows: ShortRow[] = [];
  reaches.forEach((reach, p) => {
    rows.push({ side: "right", places: span(p === 0 ? 0 : -reaches[p - 1] + 1, reach - 1) });
    rows.push({ side: "wrong", places: span(-reach, reach - 2) });
  });
  rows.push({ side: "right", places: span(-reaches[reaches.length - 1] + 1, -1) });
  return rows;
};

/** A place round the neck as the column of the neck it is in: places before the start of the round are at the end. */
const columnOf = (place: number, neck: number) => ((place % neck) + neck) % neck;

/** A marker for the start of the round: before each round's first stitch, and part way along a short row across the middle of the back. */
const startMarker = (rounds: Round[], fractions: ArrayLike<number>, name: string, pieces: PieceId[]): Marker => ({
  name,
  atStart: true,
  on: rounds.flatMap((round, k) => {
    if (!pieces.includes(round.piece)) return [];
    if (!round.open) return [{ round: k, before: round.start }];
    // A short row across the middle of the back passes it, before its first stitch past the middle.
    for (let i = 0; i < round.length; i++) if (fractions[round.start + i] >= 0) return [{ round: k, before: round.start + i }];
    return [];
  }),
});

export interface KnitOptions {
  /**
   * Where the left wrist hangs, [x, y] in cm (the right is its mirror): the
   * sleeves are aimed at it, so that a jumper drawn for a body lies along its
   * arms. Without it, the arms hang eighteen degrees out from the sides.
   */
  wrist?: [number, number];
  /** Level unless it says: a jumper started before short rows came keeps its level neck, stitch for stitch. */
  backNeck?: BackNeck;
  /** From the top down unless it says. */
  direction?: Direction;
}

export const knit = (construction: Construction, size: Size, gauge: Gauge = defaultGauge, options: KnitOptions = {}): Garment => {
  if (options.direction === "up") return bottomUp(knit(construction, size, gauge, { ...options, direction: "down" }));
  const across = (cm: number) => (cm * gauge.stitches) / 10;
  const down = (cm: number) => Math.max(1, Math.round((cm * gauge.rows) / 10));
  const stitchCm = 10 / gauge.stitches;
  const rowCm = 10 / gauge.rows;

  const body = multiple(across(size.chestCm), 4);
  const underarm = multiple(across(size.underarmCm), 2, 4);
  const sleeve = multiple(across(size.upperArmCm), 2);
  const wrist = multiple(across(size.wristCm), 2);
  const neck = multiple(across(size.neckCm), 4);
  const back = body / 2 - underarm;
  const sleeveTop = sleeve - underarm;
  const final: Segments = [back / 2, sleeveTop, back, sleeveTop, back / 2];
  const yokeCount = 2 * back + 2 * sleeveTop;
  const counts: Counts = { neck, yoke: yokeCount, body, back, sleeveTop, underarm, sleeve, wrist };

  const neckRounds = down(size.neckRibCm);
  const yokeDepth = down(size.yokeDepthCm - size.neckRibCm);
  const bodyRounds = down(size.bodyLengthCm - size.hemRibCm);
  const hemRounds = down(size.hemRibCm);
  const sleeveRounds = down(size.sleeveLengthCm - size.cuffRibCm);
  const cuffRounds = down(size.cuffRibCm);
  const yoke = yokeRounds(construction, neck, final, yokeDepth, size, gauge);
  if (yoke.at(-1)!.length !== yokeCount) throw new Error("the yoke does not reach its count");

  // ---- the pose
  const TAU = Math.PI * 2;
  const r0 = (size.chestCm / TAU);
  const ax = r0 * 1.08, az = r0 * 0.92; // an ellipse that keeps the chest's girth
  const bodyAt = (psi: number, y: number, k = 1): Vec => [-ax * k * Math.sin(psi), y, -az * k * Math.cos(psi)];
  const neckRadius = size.neckCm / TAU;
  const drop = 0.035 * size.chestCm;
  const neckFront = yokeDepth * rowCm * 0.92;
  const neckAt = (t: number, lift = 0, k = 1): Vec => [
    -neckRadius * k * Math.sin(TAU * t),
    neckFront + drop * (1 + Math.cos(TAU * t)) / 2 + lift,
    -neckRadius * k * Math.cos(TAU * t),
  ];
  /*
   * The arms hang at the sides, as a jumper is worn, a little way out from
   * the body. Each sleeve leaves an upright armhole level and bends down to
   * the arm, round a curve a little wider than the arm, then runs straight.
   */
  const armRadius = (size.upperArmCm / TAU);
  const bend = armRadius * 0.6;
  let armDown = (72 * Math.PI) / 180; // from level: eighteen degrees out from hanging straight down
  if (options.wrist) {
    const [wx, wy] = options.wrist;
    for (let k = 0; k < 20; k++) {
      const ex = ax + bend * Math.sin(armDown), ey = armRadius - bend * (1 - Math.cos(armDown));
      armDown = Math.atan2(ey - wy, wx - ex);
    }
  }
  const bendLength = bend * armDown;
  const arms = ([-1, 1] as const).map((side) => {
    const out: Vec = [side, 0, 0];
    const down0: Vec = [0, -1, 0];
    const second: Vec = [0, 0, side]; // the right arm's rounds go to the back first, the left's to the front
    const armpit: Vec = [side * ax, 0, 0];
    const origin = sub(armpit, scale(down0, armRadius));
    const angleAt = (s: number) => Math.min(Math.max(s, 0) / bend, armDown);
    const centreAt = (s: number): Vec => {
      const theta = angleAt(s);
      const arc = add(origin, add(scale(out, bend * Math.sin(theta)), scale(down0, bend * (1 - Math.cos(theta)))));
      if (s <= bendLength) return arc;
      const along = add(scale(out, Math.cos(armDown)), scale(down0, Math.sin(armDown)));
      return add(arc, scale(along, s - bendLength));
    };
    const ringAt = (chi: number, s: number, radius: number): Vec => {
      const theta = angleAt(s);
      const under = add(scale(out, -Math.sin(theta)), scale(down0, Math.cos(theta)));
      return add(centreAt(s), add(scale(under, radius * Math.cos(chi)), scale(second, radius * Math.sin(chi))));
    };
    return { ringAt, centreAt };
  });
  const [rightArm, leftArm] = arms;
  // Where the yoke's last round lies, as a function of how far round it a stitch is.
  const shares = final.map((count) => count / yokeCount);
  const starts = shares.map((_, k) => shares.slice(0, k).reduce((a, b) => a + b, 0));
  const ua = (underarm / 2 / body) * TAU; // half an underarm cast-on, as an angle round the body
  const chi0 = (Math.PI * underarm) / sleeve;
  const lowerEdge = (t: number): Vec => {
    let k = 0;
    while (k < 4 && starts[k + 1] <= t) k++;
    const u = Math.min(1, Math.max(0, (t - starts[k]) / shares[k]));
    const backHalf = (back / 2 / body) * TAU;
    switch (k) {
      case 0: return bodyAt(u * backHalf, 0);
      case 1: return rightArm.ringAt(chi0 + u * (TAU - 2 * chi0), 0, armRadius);
      case 2: return bodyAt(backHalf + 2 * ua + u * (back / body) * TAU, 0);
      case 3: return leftArm.ringAt(chi0 + u * (TAU - 2 * chi0), 0, armRadius);
      default: return bodyAt(TAU - backHalf + u * backHalf, 0);
    }
  };
  const bulge = 0.12 * neckRadius;
  const yokeAt = (t: number, f: number): Vec => {
    const p = lerp(neckAt(t), lowerEdge(t), f);
    const out = normalise([p[0], 0, p[2]]);
    return add(p, scale(out, bulge * Math.sin(Math.PI * f)));
  };

  // ---- the stitches
  const rounds: Round[] = [];
  const pieces: number[] = [], kinds: number[] = [], roundOf: number[] = [], fractions: number[] = [];
  const positions: number[] = [], normals: number[] = [], alongs: number[] = [];
  let id = 0;

  /** Places a stitch by its surface, and finds its frame by stepping along the round and down. */
  const place = (surface: (u: number, v: number) => Vec, u: number, v: number, du: number, dv: number, inside: Vec) => {
    const p = surface(u, v);
    const a = normalise(sub(surface(u + du * 0.5, v), surface(u - du * 0.5, v)));
    const d = sub(surface(u, v + dv * 0.5), surface(u, v - dv * 0.5));
    let n = normalise(cross(a, d));
    if (dot(n, sub(p, inside)) < 0) n = scale(n, -1);
    positions.push(...p); normals.push(...n); alongs.push(...a);
  };

  const addRound = (piece: PieceId, index: number, kindsOfRound: number[], rib: boolean, at: (i: number) => void, ts?: number[]) => {
    rounds.push({ piece, index, start: id, length: kindsOfRound.length, rib });
    kindsOfRound.forEach((kind, i) => {
      pieces.push(piece); kinds.push(kind); roundOf.push(rounds.length - 1);
      fractions.push(ts ? ts[i] : (i + 0.5) / kindsOfRound.length);
      at(i);
      id++;
    });
  };
  const fill = (n: number, kind: number) => new Array<number>(n).fill(kind);

  /*
   * Neck rib: a collar standing up from the yoke. Each of its stitches
   * stands where the yoke's first round works into it - a raglan's and a
   * fitted yoke's first round is not laid evenly round - so that the neck's
   * columns run on into the yoke's as they are knitted.
   */
  const neckTs = yoke[0].t.filter((_, i) => !yoke[0].increases.has(i));
  if (neckTs.length !== neck) throw new Error("the yoke's first round does not use up the neck");
  // The short rows, as places round the neck from the start of the round at the middle of the back: see shortRowPlaces.
  const shortRows = options.backNeck === "raised" ? shortRowPlaces(neck) : [];
  // How many rows each column of the neck has in the short rows: the back of the neck stands that much higher.
  const raised = new Array<number>(neck).fill(0);
  for (const row of shortRows) for (const place of row.places) raised[columnOf(place, neck)]++;
  for (let r = 0; r < neckRounds; r++) {
    const lift = (neckRounds - r - 0.5) * rowCm;
    addRound(Piece.Neck, r, fill(neck, Kind.Rib), true, (i) =>
      place((u, v) => neckAt(u, v, 0.96), neckTs[i], lift + raised[i] * rowCm, 1 / neck, -rowCm, [0, neckFront, 0]), neckTs);
  }
  // Short rows: each stitch over the last worked in its column, the first rows highest.
  const shortRowRounds: { round: Round; places: number[] }[] = [];
  const done = new Array<number>(neck).fill(0);
  shortRows.forEach((row, k) => {
    const ts = row.places.map((place) => neckTs[columnOf(place, neck)] - (place < 0 ? 1 : 0));
    addRound(Piece.Yoke, -shortRows.length + k, fill(row.places.length, Kind.Knit), false, (i) => {
      const c = columnOf(row.places[i], neck);
      place((u, v) => neckAt(u, v), ts[i], (raised[c] - done[c] - 0.5) * rowCm, 1 / neck, -rowCm, [0, neckFront, 0]);
      done[c]++;
    }, ts);
    const round = rounds[rounds.length - 1];
    round.open = true;
    round.side = row.side;
    shortRowRounds.push({ round, places: row.places });
  });
  // Yoke.
  const leansRight = new Set<number>();
  yoke.forEach((round, r) => {
    const f = (r + 0.5) / yokeDepth;
    round.increases.forEach((lean, i) => { if (lean === "R") leansRight.add(id + i); });
    addRound(Piece.Yoke, r, round.t.map((_, i) => (round.increases.has(i) ? Kind.Increase : Kind.Knit)), false, (i) =>
      place(yokeAt, round.t[i], f, 1 / round.length, 1 / yokeDepth, [0, yokeAt(round.t[i], f)[1], 0]), round.t);
  });
  // Body: the back's right half, an underarm cast on, the front, the other cast-on, the back's left half.
  const dividing = [
    ...fill(back / 2, Kind.Knit), ...fill(underarm, Kind.CastOn), ...fill(back, Kind.Knit),
    ...fill(underarm, Kind.CastOn), ...fill(back / 2, Kind.Knit),
  ];
  const bodySurface = (u: number, v: number) => bodyAt(u * TAU, v);
  for (let r = 0; r < bodyRounds; r++) {
    const y = -(r + 0.5) * rowCm;
    addRound(Piece.Body, r, r === 0 ? dividing : fill(body, Kind.Knit), false, (i) =>
      place(bodySurface, (i + 0.5) / body, y, 1 / body, -rowCm, [0, y, 0]));
  }
  for (let r = 0; r < hemRounds; r++) {
    const y = -(bodyRounds + r + 0.5) * rowCm;
    addRound(Piece.Hem, r, fill(body, Kind.Rib), true, (i) =>
      place((u, v) => bodyAt(u * TAU, v, 0.95), (i + 0.5) / body, y, 1 / body, -rowCm, [0, y, 0]));
  }
  // Sleeves: picked up under the arm, the held stitches, decreases in pairs at the underarm down to the wrist.
  const decreaseRounds = spread((sleeve - wrist) / 2, Math.floor(sleeveRounds * 0.8), Math.floor(sleeveRounds * 0.12));
  ([[Piece.SleeveRight, Piece.CuffRight, rightArm], [Piece.SleeveLeft, Piece.CuffLeft, leftArm]] as const).forEach(
    ([sleevePiece, cuffPiece, arm]) => {
      let count = sleeve;
      const radiusOf = (n: number) => (n * stitchCm) / TAU;
      for (let r = 0; r < sleeveRounds; r++) {
        const decreasing = decreaseRounds.has(r);
        if (decreasing) count -= 2;
        const kindsOfRound = r === 0
          ? [...fill(underarm / 2, Kind.PickUp), ...fill(sleeveTop, Kind.Knit), ...fill(underarm / 2, Kind.PickUp)]
          : fill(count, Kind.Knit);
        if (decreasing) { kindsOfRound[1] = Kind.Decrease; kindsOfRound[count - 2] = Kind.Decrease; }
        const distance = (r + 0.5) * rowCm;
        const radius = radiusOf(count);
        addRound(sleevePiece, r, kindsOfRound, false, (i) =>
          place((u, v) => arm.ringAt(u * TAU, v, radius), (i + 0.5) / count, distance, 1 / count, rowCm, arm.centreAt(distance)));
      }
      for (let r = 0; r < cuffRounds; r++) {
        const distance = (sleeveRounds + r + 0.5) * rowCm;
        const radius = radiusOf(wrist) * 0.95;
        addRound(cuffPiece, r, fill(wrist, Kind.Rib), true, (i) =>
          place((u, v) => arm.ringAt(u * TAU, v, radius), (i + 0.5) / wrist, distance, 1 / wrist, rowCm, arm.centreAt(distance)));
      }
    },
  );

  // ---- what each stitch was worked into
  const below = new Int32Array(id).fill(-1);
  const roundsOf = (piece: PieceId) => rounds.filter((round) => round.piece === piece);
  /** Each stitch of a round into the stitch of the round before nearest it round the piece. */
  const byFraction = (round: Round, before: Round) => {
    for (let i = 0; i < round.length; i++) {
      const t = fractions[round.start + i];
      let lo = 0, hi = before.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (fractions[before.start + mid] < t) lo = mid + 1; else hi = mid;
      }
      const j = lo > 0 && Math.abs(fractions[before.start + lo - 1] - t) < Math.abs(fractions[before.start + lo] - t) ? lo - 1 : lo;
      below[round.start + i] = before.start + j;
    }
  };
  const chain = (list: Round[], first?: Round) => list.forEach((round, r) => {
    const before = r === 0 ? first : list[r - 1];
    if (before) byFraction(round, before);
  });
  const neckList = roundsOf(Piece.Neck), yokeList = roundsOf(Piece.Yoke).filter((round) => !round.open), bodyList = roundsOf(Piece.Body);
  chain(neckList);
  chain(yokeList, neckList.at(-1));
  const lastYoke = yokeList.at(-1)!;
  const [b2, S, B, U] = [back / 2, sleeveTop, back, underarm];
  const first = bodyList[0];
  for (let i = 0; i < b2; i++) below[first.start + i] = lastYoke.start + i;
  for (let i = 0; i < B; i++) below[first.start + b2 + U + i] = lastYoke.start + b2 + S + i;
  for (let i = 0; i < b2; i++) below[first.start + b2 + 2 * U + B + i] = lastYoke.start + b2 + 2 * S + B + i;
  bodyList.slice(1).forEach((round, r) => byFraction(round, bodyList[r]));
  chain(roundsOf(Piece.Hem), bodyList.at(-1));
  ([[Piece.SleeveRight, Piece.CuffRight, first.start + b2, lastYoke.start + b2],
    [Piece.SleeveLeft, Piece.CuffLeft, first.start + b2 + U + B, lastYoke.start + b2 + S + B]] as const).forEach(
    ([sleevePiece, cuffPiece, castOn, held]) => {
      const list = roundsOf(sleevePiece);
      const top = list[0];
      // Picked up from the underarm cast-on, from its middle out each way; the held stitches as they were.
      for (let k = 0; k < U / 2; k++) {
        below[top.start + k] = castOn + U / 2 - 1 - k;
        below[top.start + U / 2 + S + k] = castOn + U - 1 - k;
      }
      for (let j = 0; j < S; j++) below[top.start + U / 2 + j] = held + j;
      list.slice(1).forEach((round, r) => byFraction(round, list[r]));
      chain(roundsOf(cuffPiece), list.at(-1));
    },
  );

  // ---- exactly what each was knitted into, and how
  const into = below.slice();
  const intoSecond = new Int32Array(id).fill(-1);
  /** Along the round, each stitch into the next of the stitches before it, in order: a make-one into none, a decrease into two. */
  const inOrder = (round: Round, before: Round | number[]) => {
    const at = (j: number) => (Array.isArray(before) ? before[j] : before.start + j);
    let j = 0;
    for (let i = 0; i < round.length; i++) {
      const s = round.start + i;
      if (kinds[s] === Kind.Increase) { into[s] = -1; continue; }
      into[s] = at(j++);
      if (kinds[s] === Kind.Decrease) intoSecond[s] = at(j++);
    }
    if (j !== (Array.isArray(before) ? before.length : before.length)) throw new Error("a round does not use up the round before it");
  };
  /*
   * And the stitch below each, for the physics and the drawing, by the same
   * lineage: the stitch it was knitted into, and for a make-one the stitch
   * its neighbour was. Taken by the nearest fraction round instead, a
   * raglan's yoke had stood up to ten stitches round from the stitches it
   * was knitted into, and a fitted yoke's three.
   */
  const lineage = (round: Round) => {
    for (let i = 0; i < round.length; i++) {
      const s = round.start + i;
      if (into[s] >= 0) { below[s] = into[s]; continue; }
      let k = i - 1;
      while (k >= 0 && into[round.start + k] < 0) k--;
      if (k < 0) { k = i + 1; while (k < round.length && into[round.start + k] < 0) k++; }
      if (k < round.length) below[s] = into[round.start + k];
    }
  };
  // The short rows each into the newest stitch in its column, and the yoke's first round into the top of every column.
  const tops = Array.from({ length: neck }, (_, c) => neckList.at(-1)!.start + c);
  for (const { round, places } of shortRowRounds) {
    places.forEach((place, i) => {
      const s = round.start + i, c = columnOf(place, neck);
      into[s] = below[s] = tops[c];
      tops[c] = s;
    });
  }
  yokeList.forEach((round, r) => { inOrder(round, r === 0 ? tops : yokeList[r - 1]); lineage(round); });
  for (const piece of [Piece.SleeveRight, Piece.SleeveLeft] as const) {
    const list = roundsOf(piece);
    list.slice(1).forEach((round, r) => { inOrder(round, list[r]); lineage(round); });
  }
  const worked = Uint32Array.from({ length: id }, (_, s) => s);
  for (const round of rounds) {
    if (round.side !== "wrong") continue;
    for (let i = 0; i < round.length; i++) worked[round.start + i] = round.start + round.length - 1 - i;
  }
  const stitch = new Uint8Array(id);
  for (let s = 0; s < id; s++) {
    const i = s - rounds[roundOf[s]].start;
    switch (kinds[s]) {
      case Kind.Rib: stitch[s] = i % 2 ? Stitch.Purl : Stitch.Knit; break;
      case Kind.Increase: stitch[s] = leansRight.has(s) ? Stitch.M1R : Stitch.M1L; break;
      case Kind.Decrease: stitch[s] = i === 1 ? Stitch.K2tog : Stitch.SSK; break;
      case Kind.CastOn: stitch[s] = Stitch.CastOn; break;
      case Kind.PickUp: stitch[s] = Stitch.PickUp; break;
      default: stitch[s] = Stitch.Knit;
    }
  }

  // ---- the markers
  const markers: Marker[] = [];
  const startOf = (name: string, ...pieces: PieceId[]) => markers.push(startMarker(rounds, fractions, name, pieces));
  startOf("the start of the round", Piece.Neck, Piece.Yoke, Piece.Body, Piece.Hem);
  startOf("the right sleeve's start of the round", Piece.SleeveRight, Piece.CuffRight);
  startOf("the left sleeve's start of the round", Piece.SleeveLeft, Piece.CuffLeft);
  if (yoke[0].lines) {
    const yokeAt = rounds.findIndex((round) => round.piece === Piece.Yoke && !round.open);
    ["the right back raglan", "the right front raglan", "the left front raglan", "the left back raglan"].forEach((name, k) => markers.push({
      name,
      atStart: false,
      on: yoke.map((round, r) => ({ round: yokeAt + r, before: rounds[yokeAt + r].start + round.lines![k] })),
    }));
  }

  return {
    construction,
    size,
    gauge,
    count: id,
    markers,
    below,
    into,
    intoSecond,
    stitch,
    worked,
    backNeck: options.backNeck ?? "level",
    direction: "down",
    rounds,
    counts,
    piece: Uint8Array.from(pieces),
    kind: Uint8Array.from(kinds),
    round: Uint32Array.from(roundOf),
    fraction: Float32Array.from(fractions),
    position: Float32Array.from(positions),
    normal: Float32Array.from(normals),
    along: Float32Array.from(alongs),
    stitchCm,
    rowCm,
    centre: [0, 0.25 * yokeDepth * rowCm, 0],
  };
};

export const isRib = (garment: Garment, stitch: number) => garment.kind[stitch] === Kind.Rib;

/**
 * Where a jumper knitted from the bottom up is, from where its twin from the
 * top down is: three numbers a stitch, each stitch at its twin's, and a
 * stitch beside a make-one never made half way over it.
 */
export const twinned = (twin: Twin, xyz: ArrayLike<number>): Float32Array => {
  const out = new Float32Array(twin.of.length * 3);
  twin.of.forEach((t, s) => {
    const o = twin.over.get(s);
    for (let x = 0; x < 3; x++) out[3 * s + x] = o === undefined ? xyz[3 * t + x] : (xyz[3 * t + x] + xyz[3 * o + x]) / 2;
  });
  return out;
};

/** Anything known of each stitch of the top-down twin, for each stitch of the bottom-up jumper; and of a top-down jumper, the same. */
export const ofTwins = <T extends { length: number; [index: number]: number }>(g: Garment, values: T, make: (length: number) => T): T => {
  if (!g.twin) return values;
  const out = make(g.count);
  g.twin.of.forEach((t, s) => { out[s] = values[t]; });
  return out;
};

/**
 * Knitted from the bottom up, where the underarms are grafted: each stitch
 * the body's last round leaves under an arm, in order round the body, with
 * the sleeve's it is grafted to - from the top down, a stitch cast on at the
 * underarm and the stitch the sleeve picks up out of it. None from the top
 * down, which knits on from the one into the other.
 */
const grafts = new WeakMap<Garment, [number, number][]>();
export const graftsOf = (g: Garment): [number, number][] => {
  if (!g.twin) return [];
  let pairs = grafts.get(g);
  if (!pairs) {
    const { garment: td, of, here } = g.twin;
    const pickedFrom = new Map<number, number>();
    for (let t = 0; t < td.count; t++) if (td.kind[t] === Kind.PickUp && td.into[t] >= 0) pickedFrom.set(td.into[t], t);
    pairs = [];
    for (let s = 0; s < g.count; s++) {
      const picked = pickedFrom.get(of[s]);
      if (picked !== undefined && here[picked] >= 0) pairs.push([s, here[picked]]);
    }
    grafts.set(g, pairs);
  }
  return pairs;
};

/**
 * The same jumper knitted the other way: from the hem and the cuffs up.
 *
 * Each sleeve is knitted first, from its cuff up to the underarm, and put on
 * hold; then the body, from its hem. The round that joins them is the yoke's
 * widest: it knits the back and the front of the body and the top of each
 * sleeve onto one needle, and leaves the underarms on hold, to be grafted
 * together at the end. The yoke decreases from there up to the neck, the back
 * of the neck is raised by short rows if it is, and the neck's rib is bound
 * off.
 *
 * Every stitch is a stitch of the jumper knitted from the top down, where it
 * is and in its colour: its twin. Each round is a round of that one, turned
 * round - knitted the other way up, a round runs the other way round the
 * body, from the middle of the back to the wearer's left first, and round a
 * sleeve from the middle of its underarm to the front of the right arm and
 * the back of the left - and each stitch is knitted into the stitch that was
 * knitted into it. So where the top down increases, the bottom up decreases,
 * and where that decreases this increases, leaning as they did:
 *
 * - a make-one is taken in by a decrease leaning the same way, worked into it
 *   and the stitch it leans to: an M1R by a k2tog, an M1L by an ssk. Each
 *   raglan line decreases "ssk, k1, slip the marker, k1, k2tog";
 * - of a decrease's two stitches, one is knitted into it and the other is
 *   made: a k2tog's first an M1R, an ssk's second an M1L. A sleeve increases
 *   "k1, M1L, knit to the last stitch, M1R, k1".
 *
 * But from the top down the yoke's first round increases straight out of the
 * neck, and from the bottom up there is no round between them to decrease
 * in. So those make-ones are never made, and the stitches knitted into them
 * from the top down are taken in as though they were make-ones: the yoke's
 * last round decreases straight to the neck's count, as a bottom-up
 * pattern's does, and closes up over the gaps they leave (see Twin.over).
 *
 * The short rows are turned round too, the other way across the back of the
 * neck: the first turning a sixth of the neck's stitches past the middle of
 * the back, and each after it further out, the shortest next to the yoke and
 * the longest to the neck, which raises the back of the neck just as much.
 * Each stitch of them is twinned with the one as far up its column from the
 * yoke.
 */
export const bottomUp = (td: Garment): Garment => {
  const { rounds } = td;
  const neck = td.counts.neck;
  const of = (piece: PieceId, open = false) => rounds.flatMap((r, k) => (r.piece === piece && !!r.open === open ? [k] : []));
  const yoke = of(Piece.Yoke);
  if (yoke.length < 2) throw new Error("a yoke of one round cannot be knitted from the bottom up");
  const first = rounds[yoke[0]];
  const dropped = new Set<number>();
  for (let i = 0; i < first.length; i++) if (td.kind[first.start + i] === Kind.Increase) dropped.add(first.start + i);

  // ---- the rounds, in the order they are knitted, each as the stitches from the top down it is
  interface Plan { piece: PieceId; index: number; rib: boolean; twins: number[]; fractions: number[]; side?: "right" | "wrong" }
  const plans: Plan[] = [];
  const upwards = (piece: PieceId, list: number[]) => [...list].reverse().forEach((k, index) => {
    const r = rounds[k];
    const twins: number[] = [];
    for (let i = r.length - 1; i >= 0; i--) if (!dropped.has(r.start + i)) twins.push(r.start + i);
    plans.push({ piece, index, rib: r.rib, twins, fractions: twins.map((t) => 1 - td.fraction[t]) });
  });
  for (const [sleeve, cuff] of [[Piece.SleeveRight, Piece.CuffRight], [Piece.SleeveLeft, Piece.CuffLeft]] as const) {
    upwards(cuff, of(cuff));
    upwards(sleeve, of(sleeve));
  }
  upwards(Piece.Hem, of(Piece.Hem));
  upwards(Piece.Body, of(Piece.Body));
  upwards(Piece.Yoke, yoke);
  const short = of(Piece.Yoke, true);
  if (short.length > 0) {
    const rows = shortRowPlaces(neck);
    if (rows.length !== short.length) throw new Error("the short rows are not the ones they were knitted as");
    // Each column's short-row stitches from the top down, in the order knitted: the first next to the neck.
    const columns: number[][] = Array.from({ length: neck }, () => []);
    short.forEach((k, n) => rows[n].places.forEach((place, i) => columns[columnOf(place, neck)].push(rounds[k].start + i)));
    const top = rounds[of(Piece.Neck).at(-1)!];
    const reached = new Array<number>(neck).fill(0);
    rows.forEach((row, n) => {
      // Its places count to the wearer's left: the top down's place -1 - place, in the same column of the neck.
      const cs = row.places.map((place) => columnOf(-1 - place, neck));
      const twins = cs.map((c) => columns[c][columns[c].length - 1 - reached[c]++]);
      const fractions = row.places.map((place, i) => (place >= 0 ? 1 : 0) - td.fraction[top.start + cs[i]]);
      plans.push({ piece: Piece.Yoke, index: yoke.length + n, rib: false, twins, fractions, side: row.side });
    });
    if (reached.some((n, c) => n !== columns[c].length)) throw new Error("the short rows do not raise the back of the neck as much");
  }
  upwards(Piece.Neck, of(Piece.Neck));

  const count = plans.reduce((n, plan) => n + plan.twins.length, 0);
  const twinOf = new Int32Array(count);
  const here = new Int32Array(td.count).fill(-1);
  const out: Round[] = [];
  const piece = new Uint8Array(count), kind = new Uint8Array(count), stitch = new Uint8Array(count);
  const roundOf = new Uint32Array(count), fraction = new Float32Array(count);
  let id = 0;
  plans.forEach((plan, k) => {
    out.push({ piece: plan.piece, index: plan.index, start: id, length: plan.twins.length, rib: plan.rib, ...(plan.side ? { open: true, side: plan.side } : {}) });
    plan.twins.forEach((t, i) => {
      twinOf[id] = t;
      here[t] = id;
      piece[id] = plan.piece;
      roundOf[id] = k;
      fraction[id] = plan.fractions[i];
      kind[id] = plan.rib ? Kind.Rib : Kind.Knit;
      stitch[id] = plan.rib && i % 2 ? Stitch.Purl : Stitch.Knit;
      id++;
    });
  });

  // ---- what each stitch is knitted into: the stitch knitted into it from the top down
  const into = new Int32Array(count).fill(-1);
  const intoSecond = new Int32Array(count).fill(-1);
  for (let c = 0; c < td.count; c++) {
    // A sleeve's picked-up stitches are drawn out of the underarm's edge, not knitted into it: from the bottom up the two are grafted.
    const child = here[c];
    if (child < 0 || td.kind[c] === Kind.PickUp || td.into[c] < 0) continue;
    const a = here[td.into[c]];
    if (td.intoSecond[c] < 0) {
      if (a >= 0) into[a] = child;
      continue;
    }
    // A decrease: the stitch it leans from is made, and the other knitted into it.
    const b = here[td.intoSecond[c]];
    const right = td.stitch[c] === Stitch.K2tog;
    const made = right ? a : b;
    into[right ? b : a] = child;
    stitch[made] = right ? Stitch.M1R : Stitch.M1L;
    kind[made] = Kind.Increase;
  }
  /*
   * What the top down makes out of nothing - its make-ones, and what it
   * knits into those of the yoke's first round - is taken in by a decrease
   * leaning the same way, with the stitch it leans to: from the bottom up,
   * the stitch above that one knits the two together. Where two lean to the
   * same stitch, as a raglan's do when it increases in both its first two
   * rounds, the decrease takes the two it made, and the stitch they leaned to
   * goes on to the next, which decreases too, the same way: "ssk, ssk, k1,
   * slip the marker, k1, k2tog, k2tog".
   */
  const madeThere = (t: number) => td.kind[t] === Kind.Increase || dropped.has(td.into[t]);
  const leansRight = (t: number) => (td.kind[t] === Kind.Increase ? td.stitch[t] : td.stitch[td.into[t]]) === Stitch.M1R;
  for (let k = 1; k < yoke.length; k++) {
    const above = out[plans.findIndex((plan) => plan.piece === Piece.Yoke && plan.index === k)];
    const below = out[plans.findIndex((plan) => plan.piece === Piece.Yoke && plan.index === k - 1)];
    // The stitch of the round above that takes each of the round below, by their places in their rounds.
    const owner = new Int32Array(below.length).fill(-1);
    const lean = new Int8Array(below.length);
    for (let j = 0; j < below.length; j++) {
      const t = twinOf[below.start + j];
      if (madeThere(t)) lean[j] = leansRight(t) ? 1 : -1;
      else owner[j] = here[td.into[t]] - above.start;
    }
    // Leaning right from the top down is leaning to the stitch before it there: the next here.
    for (let j = 0; j < below.length; j++) {
      if (!lean[j]) continue;
      let n = j;
      while (n >= 0 && n < below.length && lean[n]) n += lean[j];
      if (n < 0 || n >= below.length) throw new Error("a make-one with nothing beside it to decrease into");
      owner[j] = owner[n];
    }
    const taken = new Int32Array(above.length);
    for (const o of owner) taken[o]++;
    const way = new Int8Array(above.length);
    for (let j = 0; j < below.length; j++) if (lean[j]) way[owner[j]] = lean[j];
    for (let o = 0; o < above.length; o++) {
      for (let from = o; taken[from] > 2; ) {
        const to = from + way[from];
        if (to < 0 || to >= above.length) throw new Error("a decrease that runs off the end of the round");
        // The stitch at the end of its run nearest the next goes on to it.
        const j = way[from] > 0 ? owner.lastIndexOf(from) : owner.indexOf(from);
        owner[j] = to;
        taken[from]--;
        taken[to]++;
        way[to] ||= way[from];
        from = to;
      }
    }
    for (let o = 0; o < above.length; o++) {
      if (taken[o] < 2) continue;
      const s = above.start + o, first = owner.indexOf(o);
      into[s] = below.start + first;
      intoSecond[s] = below.start + first + 1;
      stitch[s] = way[o] > 0 ? Stitch.K2tog : Stitch.SSK;
      kind[s] = Kind.Decrease;
    }
  }
  // And what each stands over: what it is knitted into, and for a make-one what the stitch beside it is.
  const below = into.slice();
  for (const r of out) {
    for (let i = 0; i < r.length; i++) {
      const s = r.start + i;
      if (into[s] >= 0 || kind[s] !== Kind.Increase) continue;
      let k = i - 1;
      while (k >= 0 && into[r.start + k] < 0) k--;
      if (k < 0) { k = i + 1; while (k < r.length && into[r.start + k] < 0) k++; }
      if (k < r.length) below[s] = into[r.start + k];
    }
  }
  const worked = Uint32Array.from({ length: count }, (_, s) => s);
  for (const r of out) {
    if (r.side !== "wrong") continue;
    for (let i = 0; i < r.length; i++) worked[r.start + i] = r.start + r.length - 1 - i;
  }

  // ---- where each is: where its twin is, the yoke's last round closing up over the make-ones it leaves out
  const over = new Map<number, number>();
  for (let i = 0; i < first.length; i++) {
    const t = first.start + i;
    if (dropped.has(t)) continue;
    const before = first.start + ((i + first.length - 1) % first.length), after = first.start + ((i + 1) % first.length);
    if (dropped.has(before) !== dropped.has(after)) over.set(here[t], dropped.has(before) ? before : after);
  }
  const twin: Twin = { garment: td, of: twinOf, here, over };
  const normal = twinned(twin, td.normal);
  for (const s of over.keys()) {
    const l = Math.hypot(normal[3 * s], normal[3 * s + 1], normal[3 * s + 2]) || 1;
    for (let x = 0; x < 3; x++) normal[3 * s + x] /= l;
  }

  // ---- the markers: the start of each round, and a raglan's four lines, from the round that joins the sleeves to the last of the yoke
  const markers: Marker[] = [
    startMarker(out, fraction, "the start of the round", [Piece.Neck, Piece.Yoke, Piece.Body, Piece.Hem]),
    startMarker(out, fraction, "the right sleeve's start of the round", [Piece.SleeveRight, Piece.CuffRight]),
    startMarker(out, fraction, "the left sleeve's start of the round", [Piece.SleeveLeft, Piece.CuffLeft]),
  ];
  for (const marker of [...td.markers].reverse()) {
    if (marker.atStart) continue;
    // Between the line's two stitches: the other way round, before the first of them from the top down.
    const on = marker.on
      .map(({ before }) => here[before - 1])
      .filter((s) => s >= 0)
      .map((before) => ({ round: roundOf[before], before }))
      .sort((a, b) => a.round - b.round);
    markers.push({ name: marker.name, atStart: false, on });
  }

  return {
    construction: td.construction,
    size: td.size,
    gauge: td.gauge,
    count,
    markers,
    below,
    into,
    intoSecond,
    stitch,
    worked,
    backNeck: td.backNeck,
    direction: "up",
    twin,
    rounds: out,
    counts: td.counts,
    piece,
    kind,
    round: roundOf,
    fraction,
    position: twinned(twin, td.position),
    normal,
    along: twinned(twin, td.along).map((v) => -v),
    stitchCm: td.stitchCm,
    rowCm: td.rowCm,
    centre: td.centre,
  };
};
