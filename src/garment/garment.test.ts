import { describe, expect, it } from "vitest";
import { Kind, Piece, Stitch, constructions, knit } from "./garment";
import { Shaper, bodyFor } from "./shaper";
import { sizes } from "./sizes";

describe.each(constructions)("a %s yoke", (construction) => {
  it.each(sizes.map((size) => [size.id, size] as const))("knits size %s through, every count as it should be", (_, size) => {
    const g = knit(construction, size);
    const { counts } = g;
    const of = (piece: number) => g.rounds.filter((round) => round.piece === piece);
    expect(of(Piece.Neck).every((r) => r.length === counts.neck)).toBe(true);
    const yoke = of(Piece.Yoke);
    expect(yoke.at(-1)!.length).toBe(counts.yoke);
    // A yoke only grows, and each round's increases are exactly what it grew by.
    let last = counts.neck;
    for (const round of yoke) {
      let increases = 0;
      for (let i = 0; i < round.length; i++) if (g.kind[round.start + i] === Kind.Increase) increases++;
      expect(round.length - last).toBe(increases);
      last = round.length;
    }
    expect(of(Piece.Body).every((r) => r.length === counts.body)).toBe(true);
    expect(counts.body).toBe(2 * counts.back + 2 * counts.underarm);
    for (const [sleeve, cuff] of [[Piece.SleeveRight, Piece.CuffRight], [Piece.SleeveLeft, Piece.CuffLeft]]) {
      expect(of(sleeve)[0].length).toBe(counts.sleeve);
      expect(of(sleeve).at(-1)!.length).toBe(counts.wrist);
      expect(of(cuff).every((r) => r.length === counts.wrist)).toBe(true);
    }
    expect(g.count).toBe(g.rounds.reduce((n, r) => n + r.length, 0));
    expect(g.position.every(Number.isFinite)).toBe(true);
    expect(g.normal.every(Number.isFinite)).toBe(true);
  });

  it("knits both sleeves alike, mirrored across the body", () => {
    const g = knit(construction, sizes[2]);
    const right = g.rounds.filter((r) => r.piece === Piece.SleeveRight);
    const left = g.rounds.filter((r) => r.piece === Piece.SleeveLeft);
    expect(right.map((r) => r.length)).toEqual(left.map((r) => r.length));
    const x = (piece: number) => {
      let sum = 0, n = 0;
      for (let i = 0; i < g.count; i++) if (g.piece[i] === piece) { sum += g.position[3 * i]; n++; }
      return sum / n;
    };
    expect(x(Piece.SleeveRight)).toBeLessThan(-20);
    expect(x(Piece.SleeveLeft)).toBeCloseTo(-x(Piece.SleeveRight), 3);
  });

  it("gives every stitch a unit normal, and turns the body's out from its middle", () => {
    const g = knit(construction, sizes[2]);
    for (let i = 0; i < g.count; i++) {
      const [x, y, z] = [g.normal[3 * i], g.normal[3 * i + 1], g.normal[3 * i + 2]];
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 4);
      if (g.piece[i] === Piece.Body) expect(x * g.position[3 * i] + z * g.position[3 * i + 2]).toBeGreaterThan(0);
    }
  });
});

it("puts a raglan's increases beside its four lines, eight a round at most", () => {
  const g = knit("raglan", sizes[2]);
  for (const round of g.rounds.filter((r) => r.piece === Piece.Yoke)) {
    let n = 0;
    for (let i = 0; i < round.length; i++) if (g.kind[round.start + i] === Kind.Increase) n++;
    expect([0, 4, 8]).toContain(n);
  }
});

it.each(constructions)("works every stitch of a %s jumper into one a round above it, near it, but the cast-ons", (construction) => {
  const g = knit(construction, sizes[2]);
  let far = 0, none = 0;
  for (let i = 0; i < g.count; i++) {
    const j = g.below[i];
    if (j < 0) { none++; continue; }
    expect(g.round[j]).toBeLessThan(g.round[i]);
    const d = Math.hypot(g.position[3 * i] - g.position[3 * j], g.position[3 * i + 1] - g.position[3 * j + 1], g.position[3 * i + 2] - g.position[3 * j + 2]);
    if (d > 4 * g.rowCm) far++;
  }
  // The neck's cast-on and the two underarm cast-ons.
  expect(none).toBe(g.counts.neck + 2 * g.counts.underarm);
  expect(far / g.count).toBeLessThan(0.01);
});

it.each(constructions)("knits a %s jumper's every stitch into exactly the stitches it uses up", (construction) => {
  for (const size of sizes) {
    const g = knit(construction, size);
    const used = new Uint8Array(g.count);
    let wrong = 0;
    for (let s = 0; s < g.count; s++) {
      for (const j of [g.into[s], g.intoSecond[s]]) {
        if (j < 0) continue;
        if (g.round[j] !== g.round[s] - 1 && g.piece[s] !== Piece.SleeveRight && g.piece[s] !== Piece.SleeveLeft) wrong++;
        used[j]++;
      }
    }
    // Every stitch is worked into once, but the last round of the hem and the cuffs, which are bound off,
    // and the underarm's cast-on, which the body knits on from and the sleeve picks up out of.
    const ends = new Set(
      [Piece.Hem, Piece.CuffRight, Piece.CuffLeft].map((piece) => g.rounds.filter((r) => r.piece === piece).at(-1)!),
    );
    for (const round of g.rounds) {
      for (let i = 0; i < round.length; i++) if (used[round.start + i] !== (ends.has(round) ? 0 : g.stitch[round.start + i] === Stitch.CastOn ? 2 : 1)) wrong++;
    }
    expect(wrong).toBe(0);
    const codes = (code: number) => g.stitch.reduce((n, c) => n + (c === code ? 1 : 0), 0);
    expect(codes(Stitch.M1L) + codes(Stitch.M1R)).toBe(g.counts.yoke - g.counts.neck);
    expect(codes(Stitch.K2tog)).toBe(g.counts.sleeve - g.counts.wrist);
    expect(codes(Stitch.SSK)).toBe(g.counts.sleeve - g.counts.wrist);
    expect(codes(Stitch.CastOn)).toBe(2 * g.counts.underarm);
    expect(codes(Stitch.PickUp)).toBe(2 * g.counts.underarm);
  }
});

describe("a fitted yoke, shaped by the body", () => {
  it.each(sizes.map((size) => [size.id, size] as const))("increases the same either side, size %s", (_, size) => {
    const g = knit("fitted", size);
    for (const round of g.rounds.filter((r) => r.piece === Piece.Yoke)) {
      const n = round.length;
      for (let i = 0; i < n; i++) {
        const here = g.stitch[round.start + i], there = g.stitch[round.start + n - 1 - i];
        if (here === Stitch.M1L) expect(there).toBe(Stitch.M1R);
        else if (here === Stitch.M1R) expect(there).toBe(Stitch.M1L);
        else expect(there).toBe(here);
      }
    }
  });

  it("lies far more evenly on its body than a round yoke increased evenly", () => {
    const unevenness = (construction: "fitted" | "round") => {
      const g = knit(construction, sizes[2]);
      const shaper = new Shaper({ body: bodyFor(sizes[2].chestCm), neck: g.counts.neck, roundsPerCm: g.gauge.rows / 10 });
      let sum = 0, n = 0;
      for (const round of g.rounds.filter((r) => r.piece === Piece.Yoke)) {
        shaper.knit(Array.from({ length: round.length }, (_, i) => (g.kind[round.start + i] === Kind.Increase ? 1 : 0)));
        sum += shaper.unevenness();
        n++;
      }
      return sum / n;
    };
    expect(unevenness("fitted")).toBeLessThan(0.5 * unevenness("round"));
  });

  it("never increases in two rounds running", () => {
    const g = knit("fitted", sizes[2]);
    const yoke = g.rounds.filter((r) => r.piece === Piece.Yoke);
    yoke.forEach((round, r) => {
      if (r > 0 && round.length > yoke[r - 1].length) expect(yoke[r - 1].length).toBe(r > 1 ? yoke[r - 2].length : g.counts.neck);
    });
  });
});

describe("the markers", () => {
  it("keeps a raglan's lines two plain stitches wide, its marker between them, each over the line below", () => {
    const g = knit("raglan", sizes[2]);
    const raglans = g.markers.filter((m) => !m.atStart);
    expect(raglans).toHaveLength(4);
    for (const marker of raglans) {
      marker.on.forEach(({ before }, k) => {
        expect(g.stitch[before - 1]).toBe(Stitch.Knit);
        expect(g.stitch[before]).toBe(Stitch.Knit);
        if (k > 0) {
          const below = marker.on[k - 1].before;
          expect(g.into[before - 1]).toBe(below - 1);
          expect(g.into[before]).toBe(below);
        }
      });
    }
  });

  it.each(constructions)("marks the start of every round of a %s jumper, from the neck's join down the middle of the back", (construction) => {
    const g = knit(construction, sizes[2]);
    const start = g.markers.find((m) => m.name === "the start of the round")!;
    const pieces = [Piece.Neck, Piece.Yoke, Piece.Body, Piece.Hem] as number[];
    expect(start.on.map((at) => at.round)).toEqual(g.rounds.flatMap((r, k) => (pieces.includes(r.piece) ? [k] : [])));
    for (const { round, before } of start.on) {
      expect(before).toBe(g.rounds[round].start);
      expect(Math.abs(g.position[3 * before])).toBeLessThan(2);
      expect(g.position[3 * before + 2]).toBeLessThan(0);
    }
    expect(g.markers.filter((m) => !m.atStart)).toHaveLength(construction === "raglan" ? 4 : 0);
  });
});
