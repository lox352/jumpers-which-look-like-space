import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Piece, knit } from "../garment/garment";
import { sizeById } from "../garment/sizes";
import { unpackShape } from "../physics/settle";
import { chartSky } from "./chart";
import { outermost, prepare, radial } from "./projection";
import { presets } from "./rotation";

/*
 * From the chest, on the jumper as it hangs: the side of the body under each
 * arm looks out the same way as the sleeve over it. By default both take its
 * stars; asked, only the sleeve does.
 */
const index = JSON.parse(readFileSync("public/shapes/index.json", "utf8"));
const g = knit("round", sizeById("106"), undefined, { wrist: index["round-106"].wrist });
const raw = readFileSync("public/shapes/round-106.bin");
const p = unpackShape(new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2));
const d = radial(g, p);
const shows = outermost(g, p, d);
const options = { rotation: presets[0].matrix, mirrored: true, magnitudeLimit: 4.5, milkyWay: "solid" as const, outline: 1 };

describe("stars under the arms, from the chest", () => {
  const both = prepare(d, { shows });
  const sleeve = prepare(d, { shows, underArms: "sleeve" });
  const skyBoth = chartSky(g, d, both.beads, options), skySleeve = chartSky(g, d, sleeve.beads, options);
  const hidden = (beads: { stitch: number }[]) => beads.filter((b) => !shows[b.stitch]).length;

  it("beads the body under the arms as well as the sleeves, by default", () => {
    expect(both.covered).toBe(0);
    expect(hidden(skyBoth.beads)).toBeGreaterThan(5);
    for (const b of skyBoth.beads) if (!shows[b.stitch]) expect(g.piece[b.stitch]).not.toBe(Piece.SleeveLeft);
  });

  it("leaves them to the sleeves, if asked, and beads everything else the same", () => {
    expect(sleeve.covered).toBeGreaterThan(0);
    expect(hidden(skySleeve.beads)).toBe(0);
    const outside = (beads: { stitch: number }[]) => new Set(beads.filter((b) => shows[b.stitch]).map((b) => b.stitch));
    expect(outside(skyBoth.beads)).toEqual(outside(skySleeve.beads));
  });
});
