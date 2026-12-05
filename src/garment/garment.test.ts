import { describe, expect, it } from "vitest";
import { Kind, Piece, Stitch, constructions, knit, shortRowPlaces, twinned, type Garment } from "./garment";
import { Shaper, bodyFor } from "./shaper";
import { defaultGauge, sizeById, sizes } from "./sizes";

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
    const g = knit(construction, sizes[3]);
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
    const g = knit(construction, sizes[3]);
    for (let i = 0; i < g.count; i++) {
      const [x, y, z] = [g.normal[3 * i], g.normal[3 * i + 1], g.normal[3 * i + 2]];
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 4);
      if (g.piece[i] === Piece.Body) expect(x * g.position[3 * i] + z * g.position[3 * i + 2]).toBeGreaterThan(0);
    }
  });
});

it("puts a raglan's increases beside its four lines, eight a round at most", () => {
  const g = knit("raglan", sizes[3]);
  for (const round of g.rounds.filter((r) => r.piece === Piece.Yoke)) {
    let n = 0;
    for (let i = 0; i < round.length; i++) if (g.kind[round.start + i] === Kind.Increase) n++;
    expect([0, 4, 8]).toContain(n);
  }
});

it.each(constructions)("works every stitch of a %s jumper into one a round above it, near it, but the cast-ons", (construction) => {
  const g = knit(construction, sizes[3]);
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
  // Worked out afresh at every tension: the body's room is measured in cm, the rounds and stitches counted at the tension.
  const gauges = [{ stitches: 28, rows: 32 }, { stitches: 16, rows: 16 }, { stitches: 20, rows: 28 }, { stitches: 36, rows: 36 }, { stitches: 36, rows: 48 }];
  const cases = sizes.flatMap((size) => gauges.map((gauge) => [size.id, `${gauge.stitches}x${gauge.rows}`, size, gauge] as const));

  it.each(cases)("increases the same either side, size %s at %s", (_, __, size, gauge) => {
    const g = knit("fitted", size, gauge);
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

  it.each(gauges.map((gauge) => [`${gauge.stitches}x${gauge.rows}`, gauge] as const))(
    "lies far more evenly on its body than a round yoke increased evenly, at %s", (_, gauge) => {
      const unevenness = (construction: "fitted" | "round") => {
        const g = knit(construction, sizes[3], gauge);
        const shaper = new Shaper({ body: bodyFor(sizes[3].chestCm), neck: g.counts.neck, roundsPerCm: g.gauge.rows / 10 });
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

  it.each(gauges.map((gauge) => [`${gauge.stitches}x${gauge.rows}`, gauge] as const))("never increases in two rounds running, at %s", (_, gauge) => {
    const g = knit("fitted", sizes[3], gauge);
    const yoke = g.rounds.filter((r) => r.piece === Piece.Yoke);
    yoke.forEach((round, r) => {
      if (r > 0 && round.length > yoke[r - 1].length) expect(yoke[r - 1].length).toBe(r > 1 ? yoke[r - 2].length : g.counts.neck);
    });
  });

  it("puts the increases where the body grows, whatever the tension: as far down the yoke in cm", () => {
    // The share of a yoke's increases made by each depth, at two tensions, within a round or two of each other.
    const made = (gauge: { stitches: number; rows: number }) => {
      const g = knit("fitted", sizes[3], gauge);
      const yoke = g.rounds.filter((r) => r.piece === Piece.Yoke);
      const total = yoke.at(-1)!.length - g.counts.neck;
      return (cm: number) => (yoke[Math.min(yoke.length - 1, Math.round((cm * gauge.rows) / 10) - 1)].length - g.counts.neck) / total;
    };
    const fine = made({ stitches: 36, rows: 40 }), coarse = made({ stitches: 18, rows: 22 });
    for (const cm of [3, 6, 10, 14, 18]) expect(Math.abs(fine(cm) - coarse(cm))).toBeLessThan(0.08);
  });
});

describe("the markers", () => {
  it("keeps a raglan's lines two plain stitches wide, its marker between them, each over the line below", () => {
    const g = knit("raglan", sizes[3]);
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
    const g = knit(construction, sizes[3]);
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

describe("the back of the neck raised by short rows", () => {
  for (const construction of constructions) {
    it(`stands higher at the back by its short rows, each column worked one into the next (${construction})`, () => {
      const level = knit(construction, sizes[3]);
      const g = knit(construction, sizes[3], undefined, { backNeck: "raised" });
      const rows = g.rounds.filter((r) => r.open);
      expect(rows.map((r) => r.side)).toEqual(["right", "wrong", "right", "wrong", "right", "wrong", "right"]);
      expect(g.count - level.count).toBe(rows.reduce((a, r) => a + r.length, 0));
      // Up each column from the yoke's first round to the neck: the middle of the back crosses every short row, the front none.
      const first = g.rounds.find((r) => r.piece === Piece.Yoke && !r.open)!;
      const height = (s: number) => {
        let n = 0;
        for (let q = g.into[s]; q >= 0 && g.piece[q] === Piece.Yoke; q = g.into[q]) n++;
        return n;
      };
      const columns = Array.from({ length: first.length }, (_, i) => first.start + i).filter((s) => g.into[s] >= 0);
      const heights = columns.map(height);
      expect(Math.max(...heights)).toBe(6);
      expect(heights[Math.floor(heights.length / 2)]).toBe(0);
      // Every stitch is worked once, in an order that is a permutation of the stitches.
      const seen = new Uint8Array(g.count);
      g.worked.forEach((w) => seen[w]++);
      expect(seen.every((v) => v === 1)).toBe(true);
      // Ends apart: a short row's last stitch is no neighbour of its first.
      expect(rows.every((r) => g.fraction[r.start] < g.fraction[r.start + r.length - 1])).toBe(true);
    });
  }
});

describe("a jumper knitted from the bottom up", () => {
  const up = (construction: (typeof constructions)[number], backNeck: "level" | "raised" = "raised", size = sizes[3], gauge = defaultGauge) =>
    knit(construction, size, gauge, { backNeck, direction: "up" });
  const roundsOf = (g: Garment, piece: number, open = false) => g.rounds.filter((r) => r.piece === piece && !!r.open === open);
  /** A round in words, as a knitter reads it: "k1, M1L, k38, M1R, k1". */
  const words = (g: Garment, round: { start: number; length: number; rib: boolean }) => {
    const names = ["k", "p", "M1L", "M1R", "k2tog", "ssk"];
    const out: string[] = [];
    let run = 0;
    for (let i = 0; i < round.length; i++) {
      const code = g.stitch[round.start + i];
      if (code === Stitch.Knit && !round.rib) { run++; continue; }
      if (run) out.push(`k${run}`);
      run = 0;
      out.push(names[code]);
    }
    if (run) out.push(`k${run}`);
    return out.join(", ");
  };

  describe.each(constructions)("with a %s yoke", (construction) => {
    it.each(["level", "raised"] as const)("is its twin from the top down turned round, stitch for stitch (%s at the back of the neck)", (backNeck) => {
      const g = up(construction, backNeck);
      const td = g.twin!.garment;
      expect(g.direction).toBe("up");
      expect(td.direction).toBe("down");
      expect(td.backNeck).toBe(backNeck);
      // Every stitch has a twin of its own, and only the make-ones of the top down's first round of the yoke have none.
      const firstYoke = roundsOf(td, Piece.Yoke)[0];
      let made = 0;
      for (let i = 0; i < firstYoke.length; i++) if (td.kind[firstYoke.start + i] === Kind.Increase) made++;
      expect(g.count).toBe(td.count - made);
      g.twin!.of.forEach((t, s) => expect(g.twin!.here[t]).toBe(s));
      expect(new Set(g.twin!.of).size).toBe(g.count);
      // Knitted from the cuffs, the hem, then the yoke up to the neck.
      const order = g.rounds.map((r) => r.piece).filter((piece, k, all) => k === 0 || piece !== all[k - 1]);
      expect(order).toEqual([Piece.CuffRight, Piece.SleeveRight, Piece.CuffLeft, Piece.SleeveLeft, Piece.Hem, Piece.Body, Piece.Yoke, Piece.Neck]);
      // Every stitch is where its twin is, in the round its twin is in, turned round: but the yoke's last round, which closes up.
      const position = twinned(g.twin!, td.position);
      expect(Array.from(g.position)).toEqual(Array.from(position));
      for (const r of g.rounds) {
        if (r.open) continue;
        const twins = Array.from({ length: r.length }, (_, i) => g.twin!.of[r.start + i]);
        const there = td.rounds[td.round[twins[0]]];
        expect(twins.every((t) => td.round[t] === td.round[twins[0]])).toBe(true);
        const kept = Array.from({ length: there.length }, (_, i) => there.start + there.length - 1 - i).filter((t) => g.twin!.here[t] >= 0);
        expect(twins).toEqual(kept);
        expect(r.rib).toBe(there.rib);
      }
      expect(roundsOf(g, Piece.Yoke).at(-1)!.length).toBe(g.counts.neck);
      expect(roundsOf(g, Piece.Yoke)[0].length).toBe(g.counts.yoke);
    });

    it("knits every stitch into the round before it, each once, and leaves only the neck to bind off and the underarms to graft", () => {
      const g = up(construction);
      const used = new Uint8Array(g.count);
      for (let s = 0; s < g.count; s++) {
        for (const j of [g.into[s], g.intoSecond[s]]) {
          if (j < 0) continue;
          used[j]++;
          expect(g.round[j]).toBeLessThan(g.round[s]);
        }
        if (g.stitch[s] === Stitch.K2tog || g.stitch[s] === Stitch.SSK) {
          expect(g.intoSecond[s]).toBe(g.into[s] + 1);
          expect(g.piece[s]).toBe(Piece.Yoke);
        } else expect(g.intoSecond[s]).toBe(-1);
        if (g.stitch[s] === Stitch.M1L || g.stitch[s] === Stitch.M1R) {
          expect(g.into[s]).toBe(-1);
          expect([Piece.SleeveRight, Piece.SleeveLeft]).toContain(g.piece[s]);
        }
      }
      expect(Math.max(...used)).toBe(1);
      const unused = new Map<string, number>();
      for (let s = 0; s < g.count; s++) {
        if (used[s]) continue;
        const r = g.rounds[g.round[s]];
        const key = `${r.piece}:${r.index}`;
        unused.set(key, (unused.get(key) ?? 0) + 1);
      }
      const last = (piece: number) => `${piece}:${roundsOf(g, piece).at(-1)!.index}`;
      expect(Object.fromEntries(unused)).toEqual({
        [last(Piece.Neck)]: g.counts.neck,
        [last(Piece.Body)]: 2 * g.counts.underarm,
        [last(Piece.SleeveRight)]: g.counts.underarm,
        [last(Piece.SleeveLeft)]: g.counts.underarm,
      });
      // Each round is knitted into the one before, in order; the round joining the sleeves to the body into the tops of all three.
      const chain = [[Piece.CuffRight, Piece.SleeveRight], [Piece.CuffLeft, Piece.SleeveLeft], [Piece.Hem, Piece.Body], [Piece.Yoke, Piece.Neck]];
      for (const pieces of chain) {
        const list = g.rounds.filter((r) => (pieces as number[]).includes(r.piece));
        list.forEach((r, k) => {
          const parents = Array.from({ length: r.length }, (_, i) => [g.into[r.start + i], g.intoSecond[r.start + i]]).flat().filter((j) => j >= 0);
          if (k === 0) {
            if (r.piece !== Piece.Yoke) expect(parents).toEqual([]);
            return;
          }
          // Across the short rows, each stitch is knitted into the last of its column, whichever row that was in.
          if (r.open || list[k - 1].open) return;
          expect(parents).toEqual([...parents].sort((a, b) => a - b));
          expect(parents.every((j) => g.round[j] === g.rounds.indexOf(list[k - 1]))).toBe(true);
          expect(parents).toHaveLength(list[k - 1].length);
        });
      }
      const joining = roundsOf(g, Piece.Yoke)[0];
      const from = new Set(Array.from({ length: joining.length }, (_, i) => g.piece[g.into[joining.start + i]]));
      expect([...from].sort()).toEqual([Piece.Body, Piece.SleeveRight, Piece.SleeveLeft].sort());
    });

    it("runs its rounds the other way round, from the middle of the back to the wearer's left", () => {
      const g = up(construction);
      for (const piece of [Piece.Body, Piece.Yoke]) {
        const r = roundsOf(g, piece)[0];
        // Past the start of the round at the middle of the back, the first stitches are on the wearer's left, at +x.
        expect(g.position[3 * (r.start + 3)]).toBeGreaterThan(0);
        expect(g.position[3 * (r.start + r.length - 4)]).toBeLessThan(0);
      }
      const start = g.markers.find((m) => m.name === "the start of the round")!;
      for (const { before } of start.on) {
        expect(Math.abs(g.position[3 * before])).toBeLessThan(2);
        expect(g.position[3 * before + 2]).toBeLessThan(0);
      }
    });
  });

  it("increases each sleeve as a pattern does: k1, M1L, knit to the last stitch, M1R, k1", () => {
    const g = up("round");
    for (const piece of [Piece.SleeveRight, Piece.SleeveLeft]) {
      const shaped = roundsOf(g, piece).filter((r) => words(g, r).includes("M1"));
      expect(shaped).toHaveLength((g.counts.sleeve - g.counts.wrist) / 2);
      for (const r of shaped) expect(words(g, r)).toBe(`k1, M1L, k${r.length - 4}, M1R, k1`);
    }
  });

  it("decreases a raglan's lines leaning in to them, ssk, k1, slip the marker, k1, k2tog", () => {
    const g = up("raglan");
    const lines = g.markers.filter((m) => !m.atStart);
    expect(lines.map((m) => m.name)).toEqual(["the left back raglan", "the left front raglan", "the right front raglan", "the right back raglan"]);
    const yoke = roundsOf(g, Piece.Yoke);
    for (const marker of lines) {
      expect(marker.on.map((at) => at.round)).toEqual(yoke.map((r) => g.rounds.indexOf(r)));
      for (const { before } of marker.on) {
        // The line's two stitches plain, a decrease leaning in either side of them where the round decreases.
        expect(g.stitch[before - 1]).toBe(Stitch.Knit);
        expect(g.stitch[before]).toBe(Stitch.Knit);
        for (const s of [before - 2, before + 1]) expect([Stitch.Knit, before - 2 === s ? Stitch.SSK : Stitch.K2tog]).toContain(g.stitch[s]);
      }
    }
    expect(words(g, yoke[1])).toMatch(/^k\d+, ssk, k2, k2tog, k\d+, ssk, k2, k2tog, k\d+, ssk, k2, k2tog, k\d+, ssk, k2, k2tog, k\d+$/);
  });

  it("decreases a steep raglan twice beside its lines at the neck, as the top down increased in both its first rounds", () => {
    const g = up("raglan", "raised", sizeById("136"), { stitches: 16, rows: 16 });
    const last = roundsOf(g, Piece.Yoke).at(-1)!;
    expect(words(g, last)).toContain("ssk, ssk, k2");
    expect(words(g, last)).toContain("k2, k2tog, k2tog");
    expect(last.length).toBe(g.counts.neck);
  });

  it.each(constructions)("raises the back of the neck just as much, the short rows turning further out each time (%s)", (construction) => {
    const g = up(construction);
    const rows = roundsOf(g, Piece.Yoke, true);
    const places = shortRowPlaces(g.counts.neck);
    expect(rows.map((r) => r.length)).toEqual(places.map((row) => row.places.length));
    expect(rows.map((r) => r.side)).toEqual(places.map((row) => row.side));
    // Up each column from the yoke's last round to the neck's first: as many rows as the top down's.
    const neck = roundsOf(g, Piece.Neck)[0];
    const td = g.twin!.garment;
    const tdFirst = roundsOf(td, Piece.Yoke)[0];
    const height = (garment: Garment, s: number, piece: number) => {
      let n = 0;
      for (let q = garment.into[s]; q >= 0 && garment.piece[q] === piece && garment.rounds[garment.round[q]].open; q = garment.into[q]) n++;
      return n;
    };
    const here = Array.from({ length: neck.length }, (_, i) => height(g, neck.start + i, Piece.Yoke)).sort((a, b) => a - b);
    const there = Array.from({ length: tdFirst.length }, (_, i) => tdFirst.start + i)
      .filter((s) => td.into[s] >= 0)
      .map((s) => height(td, s, Piece.Yoke))
      .sort((a, b) => a - b);
    expect(here).toEqual(there);
    // Turned the other way round the neck: the first short row runs from the middle of the back to the wearer's left.
    expect(g.position[3 * (rows[0].start + 2)]).toBeGreaterThan(0);
    // Each short-row stitch where its twin is: the stitches of one column stack up it, from the yoke.
    const seen = new Uint8Array(g.count);
    g.worked.forEach((w) => seen[w]++);
    expect(seen.every((v) => v === 1)).toBe(true);
  });
});
