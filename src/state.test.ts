import { describe, expect, it } from "vitest";
import { defaultDesign, designAt, fromAddress, toAddress } from "./state";
import { presets } from "./sky/rotation";

describe("a design in an address", () => {
  it("comes back as it went", () => {
    const design = { ...defaultDesign, construction: "raglan" as const, size: "126", direction: "up" as const, gauge: { stitches: 22, rows: 30 }, projection: "even" as const, underArms: "once" as const, sleeves: "seam" as const, rotation: presets[2].matrix,
      mirrored: false, magnitudeLimit: 3.2, milkyWay: "halftone" as const, outline: 4, night: "#102030", milky: "#abcdef", embroidery: true, thread: "#aabbcc", testSphere: true,
      source: { latitude: -33.87, longitude: 151.21, when: "2026-12-04T21:30", zone: "Australia/Sydney", bearing: 0, pose: "lying" as const, label: "Sydney, New South Wales" } };
    const back = fromAddress(toAddress(design));
    expect({ ...back, rotation: undefined }).toEqual({ ...design, rotation: undefined });
    back.rotation!.forEach((v, k) => expect(v).toBeCloseTo(design.rotation[k], 3));
  });

  it("knits from the top down unless it says otherwise", () => {
    expect(designAt("yoke=round&size=106").direction).toBe("down");
    expect(designAt("yoke=round&size=106&knit=up").direction).toBe("up");
  });

  it("starts a new design as a raglan from the bottom up, with Polaris at the neck and the constellations embroidered", () => {
    expect(toAddress(defaultDesign)).toBe(
      "yoke=raglan&size=96&neck=raised&knit=up&cast=conformal&sleeves=seam&sky=-0.9942%2C0.0000%2C0.1080%2C0.1080%2C0.0000%2C0.9942%2C0.0000%2C1.0000%2C-0.0000" +
        "&mag=5&mw=solid&edge=1&night=1c2140&milky=4b1f6e&lines=1&thread=c9d3ea",
    );
    const back = designAt(toAddress(defaultDesign));
    expect({ ...back, rotation: undefined }).toEqual({ ...defaultDesign, rotation: undefined });
  });

  it("means what it meant when it was written, whatever a new design starts from", () => {
    // The defaults' own address before they changed: it leaves out what it always has.
    const then = designAt(`yoke=round&size=106&neck=raised&cast=radial&sky=${encodeURIComponent(presets[0].matrix.map((v) => v.toFixed(4)).join(","))}&mag=4&mw=solid&edge=1&night=1c2140&milky=4b1f6e`);
    expect({ ...then, rotation: undefined }).toEqual({
      construction: "round", size: "106", backNeck: "raised", direction: "down", gauge: { stitches: 28, rows: 32 }, projection: "radial", underArms: "both", sleeves: "folded",
      rotation: undefined, mirrored: true, magnitudeLimit: 4, milkyWay: "solid", outline: 1, night: "#1c2140", milky: "#4b1f6e", embroidery: false, thread: "#c9d3ea", testSphere: false,
    });
    // And a design that leaves them as they were comes back so.
    const plain = { ...defaultDesign, direction: "down" as const, sleeves: "folded" as const, embroidery: false };
    expect(designAt(toAddress(plain))).toMatchObject({ direction: "down", sleeves: "folded", embroidery: false });
  });

  it("ignores what it does not know", () => {
    expect(fromAddress("yoke=saddle&size=99&mag=12&night=red&sky=1,2,3&gauge=30x20&place=95,0&when=2026-12-04T21:30&knit=sideways")).toEqual({});
  });
});
