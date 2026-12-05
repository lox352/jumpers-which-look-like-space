import { describe, expect, it } from "vitest";
import { knit } from "../garment/garment";
import { sizes } from "../garment/sizes";
import { milkyWayAt, milkyWayRaster, stars, unitVector } from "./catalogue";
import { chartSky, floats, indexDirections, nearestStitch } from "./chart";
import { radial } from "./projection";
import { aim, apply, identity, multiply, presets, transpose } from "./rotation";

const garment = knit("round", sizes[3]);
const directions = radial(garment);
const index = indexDirections(directions);

describe("the sky", () => {
  it("has the Milky Way where it is: bright in Sagittarius and Cygnus, absent at the galactic poles", () => {
    const grid = milkyWayRaster();
    const at = (ra: number, dec: number) => milkyWayAt(grid, ...unitVector(ra, dec));
    expect(at(266, -29)).toBeGreaterThanOrEqual(2);
    expect(at(305, 40)).toBeGreaterThanOrEqual(1);
    expect(at(192.9, 27.1)).toBe(0);
    expect(at(0.9, -27.1)).toBe(0);
  });

  it("knows Sirius as the brightest star", () => {
    expect(stars[0].magnitude).toBeLessThan(-1.4);
    expect(stars[0].ra).toBeCloseTo(101.29, 1);
  });

  it("turns each preset so its named point is at the neck", () => {
    for (const preset of presets) {
      const m = preset.matrix;
      multiply(m, transpose(m)).forEach((v, k) => expect(v).toBeCloseTo(identity[k], 6));
    }
    const polaris = presets.find((p) => p.id === "polaris")!.matrix;
    expect(apply(polaris, [0, 1, 0])[2]).toBeCloseTo(1, 6);
  });
});

describe("a star on a stitch", () => {
  it("finds the stitch that looks nearest a direction", () => {
    for (let i = 0; i < garment.count; i += 997) {
      const [x, y, z] = [directions[3 * i], directions[3 * i + 1], directions[3 * i + 2]];
      if (!x && !y && !z) continue;
      const s = nearestStitch(index, x, y, z);
      const d = directions[3 * s] * x + directions[3 * s + 1] * y + directions[3 * s + 2] * z;
      expect(d).toBeGreaterThan(0.99999);
    }
  });

  it("puts each bright star on at most one stitch, and no stitch under two", () => {
    const chart = chartSky(garment, directions, index, { rotation: presets[0].matrix, mirrored: true, magnitudeLimit: 4, milkyWay: "solid", outline: 1 });
    const bright = stars.filter((s) => s.magnitude < 4).length;
    expect(chart.beads.length + chart.lost + chart.hidden).toBe(bright);
    expect(new Set(chart.beads.map((b) => b.stitch)).size).toBe(chart.beads.length);
    expect(chart.beads.length).toBeGreaterThan(250);
  });

  it("follows the sky as it turns: the star at the neck moves with the rotation", () => {
    const vega = stars.find((s) => Math.abs(s.ra - 279.23) < 0.1 && s.magnitude < 0.1)!;
    const vegaAtNeck = aim([vega.x, vega.y, vega.z], unitVector(0, 0));
    const chart = chartSky(garment, directions, index, { rotation: vegaAtNeck, mirrored: true, magnitudeLimit: 1, milkyWay: "solid", outline: 1 });
    // Straight up from the chest is the neck opening: Vega is lost there, not placed on some other stitch.
    expect(chart.beads.find((b) => b.star === vega)).toBeUndefined();
    const vegaOnChest = aim(unitVector(0, 90), [vega.x, vega.y, vega.z]);
    const front = chartSky(garment, directions, index, { rotation: vegaOnChest, mirrored: true, magnitudeLimit: 1, milkyWay: "solid", outline: 1 });
    const bead = front.beads.find((b) => b.star === vega)!;
    // Vega is 38.8° north of the equator, so it sits straight up the front from the middle of the chest, that far up.
    const dec = (vega.dec * Math.PI) / 180;
    const facing = directions[3 * bead.stitch + 1] * Math.sin(dec) + directions[3 * bead.stitch + 2] * Math.cos(dec);
    expect(facing).toBeGreaterThan(Math.cos((3 * Math.PI) / 180));
  });
});

describe("floats", () => {
  it("counts the longest run of a round, round the join", () => {
    const g = knit("raglan", sizes[1]);
    const yarn = new Uint8Array(g.count);
    const body = g.rounds.find((r) => r.piece === 2)!;
    // Two stitches of Milky Way, three apart across the round's start: every other stitch is Night.
    yarn[body.start + 1] = 1;
    yarn[body.start + body.length - 2] = 1;
    const report = floats(g, yarn);
    expect(report.twoColourRounds).toBe(1);
    expect(report.longest).toBe(body.length - 4);
    expect(report.roundsOver).toBe(1);
  });
});
