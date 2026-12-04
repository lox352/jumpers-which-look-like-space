import { describe, expect, it } from "vitest";
import { Stitch as Code, Piece, constructions, knit } from "../garment/garment";
import { sizes } from "../garment/sizes";
import { worksInto } from "../sweatshop/pattern/Stitch";
import { fromSweatShop, inYarns, knittingOf, toSweatShop } from "./sweatshop";

describe("the jumper as Sweat Shop's chart reads it", () => {
  for (const construction of constructions) {
    const g = knit(construction, sizes[1]);
    const k = knittingOf(g);

    it(`gives every stitch of a ${construction} yoke a cell, and stitch 0 none`, () => {
      expect(k.stitches.length).toBe(g.count + 1);
      expect(k.layout.cells.size).toBe(g.count);
      expect(k.layout.cells.has(0)).toBe(false);
      for (let s = 0; s < g.count; s += 97) expect(k.layout.cells.has(toSweatShop(s))).toBe(true);
    });

    it(`puts a plain stitch over the stitch it was knitted into (${construction})`, () => {
      let checked = 0;
      for (let s = 0; s < g.count; s += 13) {
        if (g.stitch[s] !== Code.Knit || g.into[s] < 0) continue;
        const stitch = k.stitches[toSweatShop(s)];
        expect(worksInto(stitch)).toEqual([toSweatShop(g.into[s])]);
        const here = k.layout.cells.get(toSweatShop(s))!;
        const below = k.layout.cells.get(toSweatShop(g.into[s]))!;
        expect(here.row).toBe(below.row + 1);
        checked++;
      }
      expect(checked).toBeGreaterThan(100);
    });

    it(`names every round, in the order it is knitted (${construction})`, () => {
      expect(k.rounds.length).toBe(g.rounds.length);
      expect(k.names.length).toBe(g.rounds.length);
      expect(k.rounds.flat()).toEqual(Array.from({ length: g.count }, (_, s) => toSweatShop(s)));
    });
  }

  it("draws a raglan's markers up the yoke's chart, and the start of the round up each piece's", () => {
    const g = knit("raglan", sizes[1]);
    const { markers, layout } = knittingOf(g);
    const yokeRows = new Set(g.rounds.flatMap((r) => (r.piece === Piece.Yoke ? [layout.cells.get(toSweatShop(r.start))!.row] : [])));
    const raglans = markers.filter((m) => !m.atStart);
    expect(raglans).toHaveLength(4);
    for (const line of raglans) {
      expect(line.route.length).toBe(yokeRows.size);
      expect(line.route.every((row) => yokeRows.has(row.row))).toBe(true);
    }
    // Neck and yoke, body and hem, and each sleeve with its cuff.
    expect(markers.filter((m) => m.atStart)).toHaveLength(4);
    for (const line of markers.filter((m) => m.atStart)) expect(new Set(line.route.map((row) => row.after)).size).toBe(1);
  });

  it("changes only the yarns for a new sky", () => {
    const g = knit("round", sizes[0]);
    const k = knittingOf(g);
    const yarn = new Uint8Array(g.count).map((_, s) => s % 3 === 0 ? 1 : 0);
    const dyed = inYarns(k.stitches, yarn);
    expect(dyed[toSweatShop(3)].slot).toBe("B");
    expect(dyed[toSweatShop(4)].slot).toBe("A");
    expect(dyed[toSweatShop(4)].links).toBe(k.stitches[toSweatShop(4)].links);
    expect(fromSweatShop(toSweatShop(41))).toBe(41);
  });
});
