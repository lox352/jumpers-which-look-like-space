import { describe, expect, it } from "vitest";
import { Piece, Stitch, constructions, knit } from "../garment/garment";
import { sizes } from "../garment/sizes";
import { Bead } from "../sky/chart";
import { stars } from "../sky/catalogue";
import { describeRounds, notesBefore, pieceWords, stepsFrom } from "./instructions";

/** The stitches a round in words leaves on the needle. */
const stitchesIn = (text: string): number => {
  const parts: string[] = [];
  let depth = 0, from = 0;
  for (let k = 0; k <= text.length; k++) {
    if (text[k] === "[") depth++;
    if (text[k] === "]") depth--;
    if (k === text.length || (depth === 0 && text.startsWith(", ", k))) {
      parts.push(text.slice(from, k));
      from = k + 2;
    }
  }
  return parts.reduce((n, part) => {
    const group = part.match(/^\[(.*)\] (\d+) times$/);
    if (group) return n + stitchesIn(group[1]) * Number(group[2]);
    const times = part.match(/^(M1L|M1R|k2tog|ssk) (\d+) times$/);
    if (times) return n + Number(times[2]);
    if (/^(M1L|M1R|k2tog|ssk)$/.test(part)) return n + 1;
    if (part.startsWith("slip") || part === "pm" || part === "sm") return n;
    const run = part.match(/^(?:k|p|cast on |pick up and knit )(\d+)$/);
    if (!run) throw new Error(`cannot read "${part}"`);
    return n + Number(run[1]);
  }, 0);
};

describe.each(constructions)("a %s jumper's pattern", (construction) => {
  const g = knit(construction, sizes[2]);
  const { counts } = g;

  it("divides the yoke as a knitter does: each sleeve on hold, then its underarm cast on", () => {
    const [divide] = pieceWords(g, Piece.Body);
    expect(describeRounds(g, divide)).toBe("Round 1");
    expect(divide.text).toBe(
      `k${counts.back / 2}, slip ${counts.sleeveTop} to waste yarn for the right sleeve, cast on ${counts.underarm}, ` +
      `k${counts.back}, slip ${counts.sleeveTop} to waste yarn for the left sleeve, cast on ${counts.underarm}, k${counts.back / 2}`,
    );
    const firstCastOn = g.rounds.find((r) => r.piece === Piece.Body)!.start + counts.back / 2;
    expect(g.stitch[firstCastOn]).toBe(Stitch.CastOn);
    expect(notesBefore(g, firstCastOn)).toContain(`Slip the next ${counts.sleeveTop} stitches, the right sleeve's, onto waste yarn.`);
  });

  it("says every round's count, and every shaping round's stitches add up to it", () => {
    for (const piece of Object.values(Piece)) {
      for (const words of pieceWords(g, piece)) {
        expect(words.stitches).toBe(g.rounds[words.to].length);
        if (/^Knit|^\[k1, p1\] to|^Increase/.test(words.text)) continue;
        const sum = stitchesIn(words.text);
        expect(sum).toBe(words.stitches);
      }
    }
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
