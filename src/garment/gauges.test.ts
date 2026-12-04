import { describe, expect, it } from "vitest";
import { constructions, knit } from "./garment";
import { GAUGE_LIMITS, gaugeAllowed, sizes } from "./sizes";

describe("knitting at any tension in range", () => {
  it("allows the standard tension, and none with fewer rounds than stitches", () => {
    expect(gaugeAllowed({ stitches: 28, rows: 32 })).toBe(true);
    expect(gaugeAllowed({ stitches: 28, rows: 27 })).toBe(false);
    expect(gaugeAllowed({ stitches: 15, rows: 30 })).toBe(false);
  });

  it("knits every yoke and size, every stitch worked into one before it", () => {
    const failures: string[] = [];
    for (let stitches = GAUGE_LIMITS.stitches[0]; stitches <= GAUGE_LIMITS.stitches[1]; stitches += 5) {
      // The squarest each allows, where the yoke's rounds are tightest, and others up from it.
      for (let rows = stitches; rows <= GAUGE_LIMITS.rows[1]; rows += 7) {
        if (!gaugeAllowed({ stitches, rows })) continue;
        for (const construction of constructions) {
          for (const size of [sizes[0], sizes[sizes.length - 1]]) {
            const where = `${construction} ${size.id} at ${stitches}x${rows}`;
            try {
              const g = knit(construction, size, { stitches, rows });
              for (let s = 0; s < g.count; s++) {
                if (g.into[s] >= s || g.intoSecond[s] >= s) { failures.push(`${where}: stitch ${s} worked into a later one`); break; }
              }
              if (g.counts.underarm % 2) failures.push(`${where}: odd underarm`);
            } catch (e) {
              failures.push(`${where}: ${(e as Error).message}`);
            }
          }
        }
      }
    }
    expect(failures).toEqual([]);
  }, 120_000);
});
