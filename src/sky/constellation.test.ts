import { describe, expect, it } from "vitest";
import { unitVector } from "./catalogue";
import { constellationAt, constellationsAt } from "./constellation";

describe("finding the constellation", () => {
  it("knows some well-known places", () => {
    expect(constellationAt(...unitVector(88.79, 7.41))?.name).toBe("Orion"); // Betelgeuse
    expect(constellationAt(...unitVector(37.95, 89.26))?.name).toBe("Ursa Minor"); // Polaris
    expect(constellationAt(...unitVector(0, 90))?.name).toBe("Ursa Minor");
    expect(constellationAt(...unitVector(0, -90))?.name).toBe("Octans");
    expect(constellationAt(...unitVector(101.29, -16.72))?.name).toBe("Canis Major"); // Sirius
    expect(constellationAt(...unitVector(186.65, -63.1))?.name).toBe("Crux"); // Acrux
    expect(constellationAt(...unitVector(279.23, 38.78))?.name).toBe("Lyra"); // Vega
    expect(constellationAt(...unitVector(10.68, 41.27))?.name).toBe("Andromeda"); // M31
  });

  it("puts every direction in exactly one", () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const wrong: string[] = [];
    for (let k = 0; k < 4000; k++) {
      const z = 2 * random() - 1, a = 2 * Math.PI * random(), r = Math.sqrt(1 - z * z);
      const found = constellationsAt(r * Math.cos(a), r * Math.sin(a), z);
      if (found.length !== 1) wrong.push(`${((a * 180) / Math.PI).toFixed(1)},${((Math.asin(z) * 180) / Math.PI).toFixed(1)}: ${found.join(" ")}`);
    }
    expect(wrong).toEqual([]);
  });
});
