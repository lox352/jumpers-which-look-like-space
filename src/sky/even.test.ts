import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { Kind, Piece, knit } from "../garment/garment";
import { sizeById } from "../garment/sizes";
import { unpackShape } from "../physics/settle";
import { even } from "./even";
import { fold } from "./fold";
import { prepare, sheetsOf } from "./projection";
import { nearestStitch } from "./chart";

/*
 * The even projection, on a jumper as it hangs on a body, worked out at a
 * coarse tension and carried back: smooth from stitch to stitch, each
 * stitch holding nearly the same sky, shapes nearly kept, the whole sky on
 * the yoke and body and the sky beside it on each sleeve.
 */
const key = "round-86";
const index = existsSync("public/shapes/index.json") ? JSON.parse(readFileSync("public/shapes/index.json", "utf8")) : {};
const wrist = index[key]?.wrist;
const garment = knit("round", sizeById("86"), undefined, { wrist, backNeck: "raised" });
const positions = index[key]
  ? (() => { const raw = readFileSync(`public/shapes/${key}.bin`); return unpackShape(new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2)); })()
  : garment.position;
const coarse = knit("round", sizeById("86"), { stitches: 16, rows: 16 }, { wrist, backNeck: "raised" });
const directions = fold(garment, even(garment, { positions, coarse }));
const sheets = sheetsOf(garment);
const angle = (i: number, j: number) =>
  Math.acos(Math.min(1, directions[3 * i] * directions[3 * j] + directions[3 * i + 1] * directions[3 * j + 1] + directions[3 * i + 2] * directions[3 * j + 2]));
const quantile = (xs: number[], f: number) => [...xs].sort((a, b) => a - b)[Math.floor(f * (xs.length - 1))];

// Each knitted stitch's patch of sky: along its round by up its wale.
const cells: { piece: number; area: number; aspect: number }[] = [];
for (const round of garment.rounds) {
  if (round.rib) continue;
  for (let k = 0; k + 1 < round.length; k++) {
    const a = round.start + k, b = a + 1, c = garment.below[a];
    if (c < 0 || garment.kind[c] === Kind.Rib || garment.kind[a] !== Kind.Knit || sheets[c] !== sheets[a] || sheets[b] !== sheets[a]) continue;
    const across = angle(a, b), along = angle(a, c);
    cells.push({ piece: round.piece, area: across * along, aspect: across / garment.stitchCm / (along / garment.rowCm) });
  }
}

describe("the even projection", () => {
  it("turns little from one stitch to the next, along a round and up a wale", () => {
    const steps: number[] = [];
    for (const round of garment.rounds) {
      if (round.rib) continue;
      for (let k = 0; k < round.length; k++) steps.push((angle(round.start + k, round.start + ((k + 1) % round.length)) * 180) / Math.PI);
    }
    for (let i = 0; i < garment.count; i++) {
      const j = garment.below[i];
      if (j >= 0 && garment.kind[i] !== Kind.Rib && garment.kind[j] !== Kind.Rib && sheets[i] === sheets[j]) steps.push((angle(i, j) * 180) / Math.PI);
    }
    expect(quantile(steps, 0.5)).toBeLessThan(1.5);
    expect(quantile(steps, 0.99)).toBeLessThan(4);
  });

  it("gives each stitch nearly the same sky, the sleeves' as the body's", () => {
    const body = cells.filter((c) => c.piece === Piece.Body || c.piece === Piece.Yoke).map((c) => c.area);
    const middle = quantile(body, 0.5);
    const all = cells.map((c) => c.area / middle);
    expect(quantile(all, 0.1)).toBeGreaterThan(0.68);
    expect(quantile(all, 0.9)).toBeLessThan(1.35);
    const sleeves = cells.filter((c) => c.piece === Piece.SleeveLeft || c.piece === Piece.SleeveRight).map((c) => c.area / middle);
    expect(Math.abs(quantile(sleeves, 0.5) - 1)).toBeLessThan(0.15);
  });

  it("nearly keeps each stitch's shape", () => {
    const stretch = cells.map((c) => Math.exp(Math.abs(Math.log(c.aspect))));
    expect(quantile(stretch, 0.5)).toBeLessThan(1.45);
    expect(quantile(stretch, 0.9)).toBeLessThan(1.8);
  });

  it("puts nearly all the sky on the yoke and body, and the sky beside each sleeve on it", () => {
    const { beads } = prepare(directions, { sheets });
    const tries = 2000;
    let found = 0;
    for (let k = 0; k < tries; k++) {
      const y = 1 - (2 * (k + 0.5)) / tries, r = Math.sqrt(1 - y * y), t = k * Math.PI * (3 - Math.sqrt(5));
      if (nearestStitch(beads[0], r * Math.cos(t), y, r * Math.sin(t)) >= 0) found++;
    }
    expect(found / tries).toBeGreaterThan(0.85);
    // Out to the wearer's right for the right sleeve, halfway down it.
    for (const [piece, side] of [[Piece.SleeveRight, -1], [Piece.SleeveLeft, 1]] as const) {
      const rounds = garment.rounds.filter((r) => r.piece === piece && !r.rib);
      const middle = rounds[Math.floor(rounds.length / 2)];
      let x = 0;
      for (let k = 0; k < middle.length; k++) x += directions[3 * (middle.start + k)] / middle.length;
      expect(x * side).toBeGreaterThan(0.5);
    }
  });
});
