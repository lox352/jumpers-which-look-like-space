import { describe, expect, it } from "vitest";
import { apply } from "../sky/rotation";
import { raDec } from "../sky/testSphere";
import { zenithFor } from "./celestial-coordinates";
import { skyOver } from "./orient";

const moment = { year: 2026, month: 12, day: 4, hour: 22, minute: 0 };
const london = { latitude: 51.5, longitude: -0.13 };

describe("the sky over a place", () => {
  it("puts what is overhead at the neck, standing", () => {
    const m = skyOver(moment, london, 180, "standing");
    const [ra, dec] = raDec(...apply(m, [0, 1, 0]));
    expect(dec).toBeCloseTo(51.5, 6);
    expect(ra / 15).toBeCloseTo(zenithFor(moment, london).ra, 6);
  });

  it("faces the chest south, low over the horizon by the pole's height", () => {
    const m = skyOver(moment, london, 180, "standing");
    const [ra, dec] = raDec(...apply(m, [0, 0, 1]));
    expect(dec).toBeCloseTo(-(90 - 51.5), 6);
    expect(ra / 15).toBeCloseTo(zenithFor(moment, london).ra, 6);
    // Facing north, the chest looks just under the pole.
    const n = raDec(...apply(skyOver(moment, london, 0, "standing"), [0, 0, 1]));
    expect(n[1]).toBeCloseTo(90 - 51.5, 6);
  });

  it("faces east towards the rising sky: six hours on", () => {
    const m = skyOver(moment, { latitude: 0, longitude: 0 }, 90, "standing");
    const [ra, dec] = raDec(...apply(m, [0, 0, 1]));
    expect(dec).toBeCloseTo(0, 6);
    const lst = zenithFor(moment, { latitude: 0, longitude: 0 }).ra;
    expect((((ra / 15 - lst) % 24) + 24) % 24).toBeCloseTo(6, 6);
  });

  it("puts what is overhead on the chest, lying down", () => {
    const m = skyOver(moment, london, 0, "lying");
    expect(raDec(...apply(m, [0, 0, 1]))[1]).toBeCloseTo(51.5, 6);
    expect(raDec(...apply(m, [0, 1, 0]))[1]).toBeCloseTo(90 - 51.5, 6);
  });

  it("is a rotation", () => {
    const m = skyOver(moment, { latitude: -33.9, longitude: 151.2 }, 135, "standing");
    const det = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
    expect(det).toBeCloseTo(1, 9);
  });
});
