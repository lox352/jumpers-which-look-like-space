import { describe, expect, it } from "vitest";
import { defaultDesign, fromAddress, toAddress } from "./state";
import { presets } from "./sky/rotation";

describe("a design in an address", () => {
  it("comes back as it went", () => {
    const design = { ...defaultDesign, construction: "raglan" as const, size: "126", projection: "even" as const, rotation: presets[2].matrix,
      mirrored: false, magnitudeLimit: 3.2, milkyWay: "halftone" as const, outline: 4, night: "#102030", milky: "#abcdef", embroidery: true, thread: "#aabbcc" };
    const back = fromAddress(toAddress(design));
    expect({ ...back, rotation: undefined }).toEqual({ ...design, rotation: undefined });
    back.rotation!.forEach((v, k) => expect(v).toBeCloseTo(design.rotation[k], 3));
  });

  it("ignores what it does not know", () => {
    expect(fromAddress("yoke=saddle&size=99&mag=12&night=red&sky=1,2,3")).toEqual({});
  });
});
