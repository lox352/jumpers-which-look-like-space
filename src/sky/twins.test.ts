import { describe, expect, it } from "vitest";
import { Kind, knit } from "../garment/garment";
import { sizes } from "../garment/sizes";
import { chartSky } from "./chart";
import { embroider } from "./embroidery";
import { outermost, prepare, radial } from "./projection";
import { presets } from "./rotation";
import { carryEmbroidery, carrySky, carryThrees, hereOf, twinOf } from "./twins";

/*
 * The sky laid on a jumper from the top down, carried over to the same
 * jumper knitted from the bottom up: the same colours on the same stitches.
 */

describe("the sky, carried over to a jumper knitted from the bottom up", () => {
  for (const construction of ["round", "raglan"] as const) {
    const up = knit(construction, sizes[2], undefined, { direction: "up" });
    const down = up.twin!.garment;
    const directions = radial(down, down.position);
    const projection = prepare(directions, { shows: outermost(down, down.position, directions) });
    const options = { rotation: presets[0].matrix, mirrored: true, magnitudeLimit: 4.5, milkyWay: "halftone" as const, outline: 1 };
    const sky = chartSky(down, projection.directions, projection.beads, options);
    const carried = carrySky(up, sky);

    it(`knits each stitch in its twin's yarn (${construction})`, () => {
      expect(carried.yarn).toHaveLength(up.count);
      let wrong = 0;
      for (let s = 0; s < up.count; s++) if (carried.yarn[s] !== sky.yarn[up.twin!.of[s]]) wrong++;
      expect(wrong).toBe(0);
      // Its ribs in the night's yarn, as from the top down.
      for (let s = 0; s < up.count; s += 7) if (up.kind[s] === Kind.Rib) expect(carried.yarn[s]).toBe(0);
    });

    it(`puts each bead on its twin's stitch, or beside a stitch never made (${construction})`, () => {
      const here = hereOf(up.twin!);
      expect(carried.beads.length + carried.hidden - sky.hidden).toBe(sky.beads.length);
      expect(new Set(carried.beads.map((b) => b.stitch)).size).toBe(carried.beads.length);
      // A star may be beaded in more than one place: each of its beads here is one of its beads there.
      const places = new Set(sky.beads.map((b) => `${b.star.ra},${b.star.dec}@${here[b.stitch]}`));
      expect(carried.beads.every((b) => places.has(`${b.star.ra},${b.star.dec}@${b.stitch}`))).toBe(true);
      // All but the few moved off a make-one never made are on their own twin's stitch.
      const there = new Set(sky.beads.map((b) => `${b.star.ra},${b.star.dec}@${b.stitch}`));
      const onTwin = carried.beads.filter((b) => there.has(`${b.star.ra},${b.star.dec}@${twinOf(up, b.stitch)}`));
      expect(onTwin.length).toBeGreaterThan(carried.beads.length - 10);
      expect(carried.beads.length).toBeGreaterThan(100);
    });

    it(`carries the embroidery's lines over the same stitches (${construction})`, () => {
      const lines = embroider(down, down.position, projection.beads, options.rotation, options.mirrored);
      const over = carryEmbroidery(up, lines);
      expect(over.stretches.length).toBeGreaterThan(0);
      expect(over.stretches.length).toBeLessThanOrEqual(lines.stretches.length);
      for (const stretch of over.stretches) {
        expect(stretch.stitches.length).toBeGreaterThan(1);
        expect(stretch.stitches.every((s, k) => s >= 0 && s < up.count && s !== stretch.stitches[k - 1])).toBe(true);
      }
    });

    it(`gives each stitch its twin's direction (${construction})`, () => {
      const there = carryThrees(up, projection.directions);
      expect(there).toHaveLength(3 * up.count);
      const s = up.rounds[Math.floor(up.rounds.length / 2)].start;
      const t = up.twin!.of[s];
      expect([there[3 * s], there[3 * s + 1], there[3 * s + 2]]).toEqual([0, 1, 2].map((x) => projection.directions[3 * t + x]));
    });
  }

  it("leaves a jumper from the top down as it is", () => {
    const g = knit("fitted", sizes[1]);
    const directions = radial(g, g.position);
    const sky = chartSky(g, directions, prepare(directions).beads, { rotation: presets[0].matrix, mirrored: true, magnitudeLimit: 4, milkyWay: "solid", outline: 1 });
    expect(carrySky(g, sky)).toBe(sky);
    expect(carryThrees(g, directions)).toBe(directions);
    expect(twinOf(g, 12)).toBe(12);
  });
});
