import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { knit } from "../garment/garment";
import { sizeById } from "../garment/sizes";
import { unpackShape } from "../physics/settle";
import { Bead, chartSky, nearestStitch } from "./chart";
import { conformal } from "./conformal";
import { even } from "./even";
import { fold } from "./fold";
import { embroider } from "./embroidery";
import { fromTheAxis, outermost, prepare, radial, sheetsOf } from "./projection";
import { apply, mirrorOf, multiply, presets, transpose } from "./rotation";

/*
 * On the jumper as it hangs, the side of the body under each arm looks out
 * at the same sky as the sleeve over it. By default a star there is beaded
 * on both; asked, each star is beaded once, on the place farthest out from
 * the jumper's upright axis.
 */
const index = JSON.parse(readFileSync("public/shapes/index.json", "utf8"));
const g = knit("round", sizeById("106"), undefined, { wrist: index["round-106"].wrist, backNeck: "raised" });
const raw = readFileSync("public/shapes/round-106.bin");
const p = unpackShape(new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2));
const axis = fromTheAxis(g, p);
const options = { rotation: presets[0].matrix, mirrored: true, magnitudeLimit: 4.5, milkyWay: "solid" as const, outline: 1 };
const toJumper = transpose(multiply(options.rotation, mirrorOf(options.mirrored)));

const coarse = knit("round", sizeById("106"), { stitches: 16, rows: 16 }, { wrist: index["round-106"].wrist, backNeck: "raised" });
const casts = {
  "from the chest": () => { const d = radial(g, p); return { d, shows: outermost(g, p, d) }; },
  conformally: () => ({ d: fold(g, conformal(g, { positions: p, coarse }).directions), sheets: sheetsOf(g) }),
  evenly: () => ({ d: fold(g, even(g, { positions: p, coarse })), sheets: sheetsOf(g) }),
};

describe.each(Object.entries(casts))("stars under the arms, %s", (_, cast) => {
  const { d, ...where } = cast();
  const both = prepare(d, where);
  const once = prepare(d, { ...where, once: axis });
  const skyBoth = chartSky(g, d, both.beads, options, both.once), skyOnce = chartSky(g, d, once.beads, options, once.once);
  const byStar = (beads: Bead[]) => {
    const m = new Map<unknown, number[]>();
    for (const b of beads) m.set(b.star, [...(m.get(b.star) ?? []), b.stitch]);
    return m;
  };

  it("beads a star in each place it falls, by default: some twice", () => {
    expect(both.once).toBeUndefined();
    expect([...byStar(skyBoth.beads).values()].filter((s) => s.length > 1).length).toBeGreaterThan(5);
  });

  it("asked, beads each star once, on the farthest out of its places, and loses none", () => {
    const one = byStar(skyOnce.beads), all = byStar(skyBoth.beads);
    for (const stitches of one.values()) expect(stitches.length).toBe(1);
    expect(skyOnce.lost).toBe(skyBoth.lost);
    for (const [star, stitches] of all) {
      if (stitches.length < 2 || !one.has(star)) continue;
      // Farthest out of every place it could go, as the stars' own nearest stitches on each surface say.
      const s = star as { x: number; y: number; z: number };
      const [x, y, z] = apply(toJumper, [s.x, s.y, s.z]);
      const places = both.beads.map((f) => nearestStitch(f, x, y, z)).filter((k) => k >= 0);
      expect(axis[one.get(star)![0]]).toBe(Math.max(...places.map((k) => axis[k])));
    }
  });

  it("embroiders each line once, where its stars are beaded", () => {
    const lines = (e: ReturnType<typeof embroider>) => e.stretches.reduce((n, st) => n + st.stitches.length, 0);
    const eBoth = embroider(g, p, both.beads, options.rotation, options.mirrored);
    const eOnce = embroider(g, p, once.beads, options.rotation, options.mirrored, once.once);
    expect(lines(eOnce)).toBeLessThan(lines(eBoth));
    const beaded = new Set(skyOnce.beads.map((b) => b.stitch));
    // A stretch that ends at a star ends on its bead, or right by it.
    const near = (s: number) => [...beaded].some((b) => Math.hypot(p[3 * b] - p[3 * s], p[3 * b + 1] - p[3 * s + 1], p[3 * b + 2] - p[3 * s + 2]) < 2);
    const ends = eOnce.stretches.filter((st) => st.toStar).slice(0, 60);
    expect(ends.filter((st) => near(st.stitches.at(-1)!)).length).toBeGreaterThan(0.8 * ends.length);
  });
});
