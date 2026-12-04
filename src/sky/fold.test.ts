import { describe, expect, it } from "vitest";
import { Kind, Piece, knit } from "../garment/garment";
import { sizeById } from "../garment/sizes";
import { conformal } from "./conformal";
import { fold, foldStrips } from "./fold";
import { sheetsOf } from "./projection";

/*
 * Each sleeve's sky folded under the arm: seamless round the sleeve, the
 * strip either side of the underarm showing the rest of the sleeve's sky
 * back again, and the sleeve still meeting the yoke as it did.
 */
const garment = knit("round", sizeById("86"));
const coarse = knit("round", sizeById("86"), { stitches: 16, rows: 16 });
const cut = conformal(garment, { coarse }).directions;
const folded = fold(garment, cut.slice());
const angle = (d: Float32Array, i: number, j: number) =>
  Math.acos(Math.min(1, d[3 * i] * d[3 * j] + d[3 * i + 1] * d[3 * j + 1] + d[3 * i + 2] * d[3 * j + 2]));
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const strips = foldStrips(garment);

describe("the sleeves' sky, folded under the arm", () => {
  it("has no seam: across the underarm the sky steps as it does between any two stitches", () => {
    for (const sleeve of strips) {
      const across: number[] = [], seam: number[] = [], wide: number[] = [], cutSeam: number[] = [];
      for (const { start, length, half } of sleeve) {
        for (let k = 0; k + 1 < length; k++) across.push(angle(folded, start + k, start + k + 1));
        seam.push(angle(folded, start + length - 1, start));
        // Where the fold has widened to half the round, the strip is not squeezed at all.
        if (half === Math.floor(length / 4)) wide.push(angle(folded, start + length - 1, start));
        cutSeam.push(angle(cut, start + length - 1, start));
      }
      const step = median(across);
      expect(median(seam) / step).toBeLessThan(2);
      expect(Math.max(...wide) / step).toBeLessThan(3);
      // Cut, it was a long way across.
      expect(median(cutSeam) / step).toBeGreaterThan(10);
    }
  });

  it("folds half of each round once it has widened, the sky in the strip from the rest of the round", () => {
    for (const sleeve of strips) {
      for (const { start, length, half } of sleeve.slice(-20)) {
        expect(half).toBe(Math.floor(length / 4));
        for (let k = 0; k < length; k++) {
          const inStrip = k < half || k >= length - half;
          if (!inStrip) {
            // The rest as it was.
            for (let x = 0; x < 3; x++) expect(folded[3 * (start + k) + x]).toBe(cut[3 * (start + k) + x]);
            continue;
          }
          // Within a stitch's sky of some stitch kept.
          let nearest = Infinity;
          for (let j = half; j < length - half; j++) nearest = Math.min(nearest, angle(folded, start + k, start + j));
          expect(nearest).toBeLessThan(angle(cut, start + half, start + half + 1) * 1.5);
        }
      }
    }
  });

  it("starts as wide as the stitches picked up under the arm, so the sleeve meets the yoke as before", () => {
    for (const [sleeve, piece] of [[strips[0], Piece.SleeveRight], [strips[1], Piece.SleeveLeft]] as const) {
      const top = sleeve[0];
      const top0 = garment.rounds.find((r) => r.piece === piece)!;
      expect(top.start).toBe(top0.start);
      for (let k = 0; k < top.length; k++) {
        const s = top.start + k;
        const inStrip = k < top.half || k >= top.length - top.half;
        expect(inStrip).toBe(garment.kind[s] === Kind.PickUp);
      }
      // Widening round by round.
      for (let j = 1; j < sleeve.length; j++) expect(sleeve[j].half).toBeGreaterThanOrEqual(Math.min(sleeve[j - 1].half, Math.floor(sleeve[j].length / 4)));
    }
  });

  it("or, with the seam kept, files each sleeve whole, and leaves its sky as it was cut", () => {
    const sheets = sheetsOf(garment, false);
    strips.forEach((sleeve, i) => {
      for (const { start, length } of sleeve) for (let k = 0; k < length; k++) expect(sheets[start + k]).toBe(1 + i);
    });
    expect(Array.from(sheets).some((s) => s >= 3)).toBe(false);
  });

  it("files each folded strip as a surface of its own", () => {
    const sheets = sheetsOf(garment);
    strips.forEach((sleeve, i) => {
      for (const { start, length, half } of sleeve) {
        expect(sheets[start]).toBe(3 + i);
        expect(sheets[start + length - 1]).toBe(3 + i);
        expect(sheets[start + half]).toBe(1 + i);
      }
    });
  });
});
