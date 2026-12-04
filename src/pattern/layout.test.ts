import { describe, expect, it } from "vitest";
import { Stitch, constructions, knit } from "../garment/garment";
import { sizes } from "../garment/sizes";
import { CHART_VIEWS, layOutView } from "./layout";

describe.each(constructions)("a %s jumper's charts", (construction) => {
  const g = knit(construction, sizes[2]);

  it.each(CHART_VIEWS.map((v) => v.id))("put every stitch of the %s chart in a cell of its own", (view) => {
    const layout = layOutView(g, view);
    const seen = new Set<number>();
    let clashes = 0, off = 0, charted = 0;
    for (let s = 0; s < g.count; s++) {
      if (!layout.row[s]) continue;
      charted++;
      const c = layout.column[s];
      if (!(c >= 1 && c <= layout.columns) || c !== Math.round(c)) off++;
      const key = layout.row[s] * 100000 + c;
      if (seen.has(key)) clashes++;
      seen.add(key);
    }
    expect(off).toBe(0);
    expect(clashes).toBe(0);
    expect(charted).toBe(layout.rounds.reduce((n, { round }) => n + g.rounds[round].length, 0));
  });

  it("stands every stitch of the whole chart over the stitch it was knitted into, but where a decrease leans", () => {
    const layout = layOutView(g, "whole");
    let off = 0;
    for (let s = 0; s < g.count; s++) {
      const b = g.into[s];
      if (b < 0 || g.intoSecond[s] >= 0) continue;
      if (g.stitch[s] === Stitch.PickUp) continue; // out of the underarm, the other side of the body's edge
      if (layout.column[s] !== layout.column[b] || layout.row[s] !== layout.row[b] + 1) off++;
    }
    expect(off).toBe(0);
  });
});
