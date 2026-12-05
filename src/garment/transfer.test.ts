import { describe, expect, it } from "vitest";
import { constructions, knit } from "./garment";
import { defaultGauge, sizes } from "./sizes";
import { transferShape } from "./transfer";

const gap = (p: Float32Array, a: number, b: number) =>
  Math.hypot(p[3 * a] - p[3 * b], p[3 * a + 1] - p[3 * b + 1], p[3 * a + 2] - p[3 * b + 2]);

describe("carrying a settled shape to another tension", () => {
  for (const construction of constructions) {
    const reference = knit(construction, sizes[3]);
    // Stand-in for a settled shape: the knitted one, nudged, so that nothing lines up by luck.
    const settled = reference.position.map((v, k) => v + 0.3 * Math.sin(k * 0.7));

    it(`leaves every stitch where it was at the same tension (${construction})`, () => {
      const same = knit(construction, sizes[3], defaultGauge);
      const moved = transferShape(same, reference, settled);
      let worst = 0;
      for (let k = 0; k < moved.length; k++) worst = Math.max(worst, Math.abs(moved[k] - settled[k]));
      expect(worst).toBeLessThan(1e-4);
    });

    for (const gauge of [{ stitches: 20, rows: 26 }, { stitches: 34, rows: 40 }]) {
      it(`spaces the stitches at ${gauge.stitches} by ${gauge.rows} as that tension does (${construction})`, () => {
        const target = knit(construction, sizes[3], gauge);
        const moved = transferShape(target, reference, reference.position);
        // Along the rounds of the body, the stitches are a stitch's width apart, give or take.
        let sum = 0, n = 0;
        for (const r of target.rounds) {
          if (r.piece !== 2) continue;
          for (let i = 0; i + 1 < r.length; i++) { sum += gap(moved, r.start + i, r.start + i + 1); n++; }
        }
        const mean = sum / n;
        expect(mean).toBeGreaterThan(0.85 * target.stitchCm);
        expect(mean).toBeLessThan(1.2 * target.stitchCm);
        expect(moved.every(Number.isFinite)).toBe(true);
      });
    }
  }
});
