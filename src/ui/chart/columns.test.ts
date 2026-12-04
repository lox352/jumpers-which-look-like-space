import { describe, expect, it } from "vitest";
import { Piece, knit } from "../../garment/garment";
import { sizes } from "../../garment/sizes";
import { layOutView } from "../../pattern/layout";
import { ColumnWindow } from "./columns";
import { rowsOf } from "./paint";

describe("the chart closing up", () => {
  for (const construction of ["round", "raglan"] as const) {
    const g = knit(construction, sizes[2]);
    const joined = (a: number, b: number) =>
      g.round[a] === g.round[b] && (Math.abs(a - b) === 1 || Math.abs(a - b) === g.rounds[g.round[a]].length - 1);

    it(`brings the neck's stitches side by side (${construction})`, () => {
      const layout = layOutView(g, "yoke");
      const rows = rowsOf(g, layout);
      const w = new ColumnWindow(rows, layout.column, layout.columns, joined);
      const neckRows = g.rounds.filter((r) => r.piece === Piece.Neck).length;
      expect(w.moveTo(1, neckRows)).toBe(true);
      expect(w.map.showing).toBe(g.counts.neck);
      // Every stitch still has a place of its own, in order along the row.
      for (let r = 1; r <= neckRows; r++) {
        const at = Array.from(rows[r], (s) => w.map.leftOf[Math.round(layout.column[s])]);
        expect(new Set(at).size).toBe(at.length);
      }
      // All of it in view: every column.
      w.moveTo(1, layout.rows);
      expect(w.map.showing).toBe(layout.columns);
    });

    it(`keeps the body's columns between the cuffs (${construction})`, () => {
      const layout = layOutView(g, "whole");
      const rows = rowsOf(g, layout);
      const w = new ColumnWindow(rows, layout.column, layout.columns, joined);
      const cuff = Array.from({ length: g.count }, (_, s) => s).find((s) => g.piece[s] === Piece.CuffRight)!;
      const r = layout.row[cuff];
      w.moveTo(r, r);
      // The cuffs' stitches close up; the paper between them stays.
      const sleeve = Array.from(rows[r]).filter((s) => g.piece[s] === Piece.CuffRight).map((s) => Math.round(layout.column[s]));
      const span = Math.max(...sleeve) - Math.min(...sleeve) + 1;
      expect(span).toBeGreaterThan(sleeve.length);
      const shown = w.map.leftOf[Math.min(...sleeve)] - w.map.leftOf[Math.max(...sleeve)] + 1;
      expect(shown).toBe(sleeve.length);
      expect(w.map.showing).toBeGreaterThan(layout.columns / 3);
    });
  }
});
