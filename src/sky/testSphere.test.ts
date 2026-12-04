import { describe, expect, it } from "vitest";
import { unitVector } from "./catalogue";
import { raDec, testColour } from "./testSphere";

describe("the test sphere", () => {
  it("reads back right ascension and declination", () => {
    const [ra, dec] = raDec(...unitVector(250, -35));
    expect(ra).toBeCloseTo(250, 6);
    expect(dec).toBeCloseTo(-35, 6);
  });

  it("is white at the north pole and on the equator, black at the south", () => {
    expect(testColour(...unitVector(10, 85))).toEqual([1, 1, 1]);
    expect(testColour(...unitVector(100, 0))).toEqual([1, 1, 1]);
    expect(testColour(...unitVector(10, -85))).toEqual([0, 0, 0]);
  });

  it("tells apart directions away from the grid", () => {
    const a = testColour(...unitVector(15, 15)), b = testColour(...unitVector(195, 15)), c = testColour(...unitVector(15, -15));
    const far = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    expect(far(a, b)).toBeGreaterThan(0.5);
    expect(far(a, c)).toBeGreaterThan(0.2);
  });
});
