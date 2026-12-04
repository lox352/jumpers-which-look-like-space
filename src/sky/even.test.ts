import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { Kind, knit } from "../garment/garment";
import { sizeById } from "../garment/sizes";
import { unpackShape } from "../physics/settle";
import { even } from "./projection";
import { indexDirections, nearestStitch } from "./chart";

/*
 * The even projection, on a jumper as it hangs on a body: smooth from stitch
 * to stitch, with no bands, and the whole sky somewhere on it but what falls
 * in its openings.
 */
const key = "round-86";
const index = existsSync("public/shapes/index.json") ? JSON.parse(readFileSync("public/shapes/index.json", "utf8")) : {};
const garment = knit("round", sizeById("86"), undefined, { wrist: index[key]?.wrist });
const positions = index[key]
  ? (() => { const raw = readFileSync(`public/shapes/${key}.bin`); return unpackShape(new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2)); })()
  : garment.position;
const directions = even(garment, { positions });
const angle = (i: number, j: number) =>
  (Math.acos(Math.min(1, directions[3 * i] * directions[3 * j] + directions[3 * i + 1] * directions[3 * j + 1] + directions[3 * i + 2] * directions[3 * j + 2])) * 180) / Math.PI;

describe("the even projection", () => {
  it("turns little from one stitch to the next, along a round and up a wale", () => {
    const steps: number[] = [];
    for (const round of garment.rounds) {
      if (round.rib) continue;
      for (let k = 0; k < round.length; k++) steps.push(angle(round.start + k, round.start + ((k + 1) % round.length)));
    }
    for (let i = 0; i < garment.count; i++) {
      const j = garment.below[i];
      if (j >= 0 && garment.kind[i] !== Kind.Rib && garment.kind[j] !== Kind.Rib) steps.push(angle(i, j));
    }
    steps.sort((a, b) => a - b);
    expect(steps[Math.floor(steps.length * 0.5)]).toBeLessThan(1.5);
    expect(steps[Math.floor(steps.length * 0.99)]).toBeLessThan(4);
  });

  it("puts nearly all the sky somewhere on the knitting", () => {
    const filed = indexDirections(directions);
    let found = 0;
    const tries = 2000;
    for (let k = 0; k < tries; k++) {
      // Evenly over the sphere, by the golden angle.
      const y = 1 - (2 * (k + 0.5)) / tries, r = Math.sqrt(1 - y * y), t = k * Math.PI * (3 - Math.sqrt(5));
      if (nearestStitch(filed, r * Math.cos(t), y, r * Math.sin(t)) >= 0) found++;
    }
    expect(found / tries).toBeGreaterThan(0.85);
  });
});
