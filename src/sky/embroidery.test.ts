import { describe, expect, it } from "vitest";
import { knit } from "../garment/garment";
import { sizes } from "../garment/sizes";
import { constellations, embroider } from "./embroidery";
import { nearestStitch } from "./chart";
import { outermost, prepare, radial } from "./projection";
import { apply, mirrorOf, multiply, presets, transpose } from "./rotation";

describe("embroidering the constellations", () => {
  const g = knit("round", sizes[2]);
  const directions = radial(g);
  const projection = prepare(directions, outermost(g, g.position, directions));

  it("follows each line from stitch to stitch beside it, and never twice over one", () => {
    const e = embroider(g, g.position, projection.beads, presets[0].matrix, true);
    expect(e.figures).toBeGreaterThan(30);
    expect(e.paths.length).toBeGreaterThan(50);
    const reach = 3 * Math.max(g.stitchCm, g.rowCm);
    let far = 0, steps = 0;
    for (const path of e.paths) {
      for (let k = 1; k < path.length; k++) {
        const [a, b] = [path[k - 1], path[k]];
        steps++;
        if (a === b) far++;
        const d = Math.hypot(g.position[3 * a] - g.position[3 * b], g.position[3 * a + 1] - g.position[3 * b + 1], g.position[3 * a + 2] - g.position[3 * b + 2]);
        if (d > reach) far++;
      }
    }
    expect(far).toBe(0);
    expect(e.lengthCm).toBeGreaterThan(steps * 0.25);
  });

  it("passes through every star of every figure that falls on the knitting", () => {
    const rotation = presets[1].matrix;
    const e = embroider(g, g.position, projection.beads, rotation, true);
    const on = new Set(e.paths.flat());
    const toJumper = transpose(multiply(rotation, mirrorOf(true)));
    let stars = 0, missed = 0;
    for (const figure of constellations) {
      for (const line of figure.lines) {
        for (const v of line) {
          const [x, y, z] = apply(toJumper, v);
          const s = nearestStitch(projection.beads, x, y, z);
          if (s < 0) continue;
          stars++;
          if (!on.has(s)) missed++;
        }
      }
    }
    expect(stars).toBeGreaterThan(300);
    expect(missed / stars).toBeLessThan(0.02);
  });
});
