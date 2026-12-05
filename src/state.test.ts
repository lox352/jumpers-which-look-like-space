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
    expect(toAddress(defaultDesign)).not.toContain("knit=");
    expect(designAt("yoke=round&size=106&knit=up").direction).toBe("up");
  });

  it("ignores what it does not know", () => {
    expect(fromAddress("yoke=saddle&size=99&mag=12&night=red&sky=1,2,3&gauge=30x20&place=95,0&when=2026-12-04T21:30&knit=sideways")).toEqual({});
  });
});
