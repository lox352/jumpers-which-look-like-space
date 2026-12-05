import { describe, expect, it } from "vitest";
import { Piece, Stitch, constructions, knit } from "../garment/garment";
import { sizes } from "../garment/sizes";
import { Bead } from "../sky/chart";
import { stars } from "../sky/catalogue";
import { notesBefore, stepsFrom } from "./instructions";

describe.each(constructions)("a %s jumper's pattern", (construction) => {
  const g = knit(construction, sizes[2]);
  const { counts } = g;

  it("divides the yoke as a knitter does: each sleeve on hold, then its underarm cast on", () => {
    const firstCastOn = g.rounds.find((r) => r.piece === Piece.Body)!.start + counts.back / 2;
    expect(g.stitch[firstCastOn]).toBe(Stitch.CastOn);
    expect(notesBefore(g, firstCastOn)).toContain(`Slip the next ${counts.sleeveTop} stitches, the right sleeve's, onto waste yarn.`);
  });

  it("steps through every stitch of the jumper once, and a bead on its own", () => {
    const yarn = new Uint8Array(g.count);
    for (let s = 0; s < g.count; s++) yarn[s] = (s >> 4) & 1;
    const beadAt = new Map<number, Bead>();
    for (let s = 500; s < g.count; s += 997) beadAt.set(s, { stitch: s, star: stars[0], size: 0, tone: 1 });
    const steps = stepsFrom(g, yarn, beadAt, 0, g.count);
    expect(steps.reduce((n, step) => n + step.count, 0)).toBe(g.count);
    let at = 0;
    for (const step of steps) {
      expect(step.stitch).toBe(at);
      at += step.count;
      if (step.bead) expect(step.count).toBe(1);
      for (let k = 1; k < step.count; k++) {
        expect(beadAt.has(step.stitch + k)).toBe(false);
        expect(g.round[step.stitch + k]).toBe(g.round[step.stitch]);
      }
    }
  });
});
