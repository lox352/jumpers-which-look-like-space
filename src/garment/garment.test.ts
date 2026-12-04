import { describe, expect, it } from "vitest";
import { Kind, Piece, constructions, knit } from "./garment";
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
