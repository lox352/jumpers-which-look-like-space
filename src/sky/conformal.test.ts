import { describe, expect, it } from "vitest";
import { Kind, Piece, knit } from "../garment/garment";
import { sizeById } from "../garment/sizes";
import { chartSky, nearestStitch } from "./chart";
import { conformal, fabricTriangles, fromTheKnitting } from "./conformal";
import { prepare, sheetsOf } from "./projection";
import { presets } from "./rotation";

/*
 * The conformal projection, on a jumper as it is drawn, worked out at a
 * coarse tension and carried back: angles kept, the whole sky on the yoke
 * and body, the sky beside it on each sleeve, and the sleeves meeting the
 * yoke they are knitted from.
 */
const garment = knit("round", sizeById("86"));
const coarse = knit("round", sizeById("86"), { stitches: 16, rows: 16 });

describe("the conformal projection", () => {
  it("meshes every stitch of the fabric, each edge between at most two triangles", () => {
    const t = fabricTriangles(coarse);
    const uses = new Map<string, number>();
    for (let f = 0; f < t.length; f += 3) {
      for (let e = 0; e < 3; e++) {
        const a = t[f + e], b = t[f + ((e + 1) % 3)];
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        uses.set(key, (uses.get(key) ?? 0) + 1);
      }
    }
    expect([...uses.values()].every((n) => n <= 2)).toBe(true);
    const used = new Set(t);
    for (let s = 0; s < coarse.count; s++) if (coarse.kind[s] !== Kind.Rib) expect(used.has(s)).toBe(true);
  });

  it("starts from the knitting: each round a line of latitude, the yoke's spaced evenly from the middle of the front", () => {
    const { lon, u } = fromTheKnitting(coarse, coarse.position);
    for (const r of coarse.rounds) {
      if (r.rib) continue;
      for (let k = 1; k < r.length; k++) expect(u[r.start + k]).toBe(u[r.start]);
      if (r.piece === Piece.Yoke) expect(Math.abs(lon[r.start + r.length / 2])).toBeLessThan((2 * Math.PI) / r.length);
    }
  });

  const { directions: d } = conformal(garment, { coarse });
  const sheets = sheetsOf(garment);
  const angle = (i: number, j: number) =>
    Math.acos(Math.min(1, d[3 * i] * d[3 * j] + d[3 * i + 1] * d[3 * j + 1] + d[3 * i + 2] * d[3 * j + 2]));

  it("keeps the knitting's angles: each stitch's cell square to the round, and as long as it is wide at the gauge", () => {
    const corners: number[] = [];
    const aspects: number[] = [];
    for (const round of garment.rounds) {
      if (round.rib) continue;
      for (let k = 0; k < round.length; k += 3) {
        const a = round.start + k, b = round.start + ((k + 1) % round.length), c = garment.below[a];
        if (c < 0 || garment.kind[c] === Kind.Rib || garment.kind[a] !== Kind.Knit || garment.kind[b] !== Kind.Knit) continue;
        const along = [0, 1, 2].map((x) => d[3 * b + x] - d[3 * a + x]);
        const up = [0, 1, 2].map((x) => d[3 * c + x] - d[3 * a + x]);
        const cos = (along[0] * up[0] + along[1] * up[1] + along[2] * up[2]) / (Math.hypot(...along) * Math.hypot(...up));
        corners.push((Math.acos(cos) * 180) / Math.PI);
        aspects.push((angle(a, b) / angle(a, c)) / (garment.stitchCm / garment.rowCm));
      }
    }
    const median = (xs: number[]) => xs.sort((x, y) => x - y)[Math.floor(xs.length / 2)];
    expect(Math.abs(median(corners) - 90)).toBeLessThan(5);
    expect(Math.abs(median(aspects) - 1)).toBeLessThan(0.1);
  });

  it("gives the yoke and body the whole sky, each sleeve the sky beside it, the neck up and the hem down", () => {
    // The sky each piece holds: each stitch's cell, along its round by up its wale, within its sheet.
    const held = new Map<number, number>();
    for (const round of garment.rounds) {
      if (round.rib) continue;
      for (let k = 0; k < round.length; k++) {
        const a = round.start + k, b = round.start + ((k + 1) % round.length), c = garment.below[a];
        if (c < 0 || garment.kind[c] === Kind.Rib || sheets[c] !== sheets[a]) continue;
        // Not across a sleeve's underarm, where its sky is cut.
        if (sheets[a] > 0 && k === round.length - 1) continue;
        held.set(round.piece, (held.get(round.piece) ?? 0) + angle(a, b) * angle(a, c));
      }
    }
    const share = (piece: number) => (held.get(piece) ?? 0) / (4 * Math.PI);
    expect(share(Piece.Body) + share(Piece.Yoke)).toBeGreaterThan(0.85);
    expect(share(Piece.Body) + share(Piece.Yoke)).toBeLessThan(1.15);
    for (const sleeve of [Piece.SleeveLeft, Piece.SleeveRight]) {
      expect(share(sleeve)).toBeGreaterThan(0.12);
      expect(share(sleeve)).toBeLessThan(0.35);
    }
    const mean = (r: { start: number; length: number }) => {
      const m = [0, 0, 0];
      for (let k = 0; k < r.length; k++) for (let x = 0; x < 3; x++) m[x] += d[3 * (r.start + k) + x] / r.length;
      return m;
    };
    const fabricRounds = (piece: number) => garment.rounds.filter((r) => r.piece === piece && !r.rib);
    expect(mean(fabricRounds(Piece.Yoke)[0])[1]).toBeGreaterThan(0.5);
    expect(mean(fabricRounds(Piece.Body).at(-1)!)[1]).toBeLessThan(-0.5);
    // A sleeve's sky is the sky beside the body's side under it: out to the wearer's right for the right sleeve.
    for (const [sleeve, side] of [[Piece.SleeveRight, -1], [Piece.SleeveLeft, 1]] as const) {
      const rounds = fabricRounds(sleeve);
      const middle = rounds[Math.floor(rounds.length / 2)];
      expect(mean(middle)[0] * side).toBeGreaterThan(0.5);
      expect(mean(rounds[0])[1]).toBeGreaterThan(mean(rounds.at(-1)!)[1] + 0.5);
    }
  });

  it("joins each sleeve to the yoke it is knitted from, nearly seamlessly", () => {
    for (const piece of [Piece.SleeveLeft, Piece.SleeveRight]) {
      const rounds = garment.rounds.filter((r) => r.piece === piece && !r.rib);
      // A round's height of sky near the top of the sleeve.
      const steps: number[] = [];
      for (const r of rounds.slice(1, 7)) for (let k = 0; k < r.length; k++) steps.push(angle(r.start + k, garment.below[r.start + k]));
      steps.sort((a, b) => a - b);
      const typical = steps[steps.length >> 1];
      const jumps: number[] = [];
      for (let k = 0; k < rounds[0].length; k++) {
        const a = rounds[0].start + k, c = garment.below[a];
        if (c >= 0 && garment.piece[c] === Piece.Yoke) jumps.push(angle(a, c) / typical);
      }
      jumps.sort((a, b) => a - b);
      expect(jumps.length).toBeGreaterThan(0);
      expect(jumps[jumps.length >> 1]).toBeLessThan(3);
    }
  });

  it("puts nearly all the sky on the yoke and body, a share of it on each sleeve, and bright stars on each", () => {
    const { beads } = prepare(d, { sheets });
    const found = beads.map((filed) => {
      let n = 0;
      const tries = 2000;
      for (let k = 0; k < tries; k++) {
        const y = 1 - (2 * (k + 0.5)) / tries, r = Math.sqrt(1 - y * y), t = k * Math.PI * (3 - Math.sqrt(5));
        if (nearestStitch(filed, r * Math.cos(t), y, r * Math.sin(t)) >= 0) n++;
      }
      return n / tries;
    });
    expect(found[0]).toBeGreaterThan(0.85);
    for (const f of found.slice(1)) {
      expect(f).toBeGreaterThan(0.12);
      expect(f).toBeLessThan(0.4);
    }
    const sky = chartSky(garment, d, beads, { rotation: presets[0].matrix, mirrored: true, magnitudeLimit: 2.5, milkyWay: "solid", outline: 1 });
    const on = [0, 0, 0];
    for (const b of sky.beads) on[sheets[b.stitch]]++;
    expect(on[1]).toBeGreaterThan(0);
    expect(on[2]).toBeGreaterThan(0);
    expect(on[0]).toBeGreaterThan(Math.max(on[1], on[2]));
  });

  it("leaves the stars under the arms to the sleeves, if asked", () => {
    const both = prepare(d, { sheets });
    const sleeve = prepare(d, { sheets, underArms: "sleeve" });
    expect(both.covered).toBe(0);
    // The side of the body under each arm, not the rest of it.
    expect(sleeve.covered / garment.count).toBeGreaterThan(0.03);
    expect(sleeve.covered / garment.count).toBeLessThan(0.3);
    const options = { rotation: presets[0].matrix, mirrored: true, magnitudeLimit: 4, milkyWay: "solid" as const, outline: 1 };
    const count = (beads: typeof both.beads) => {
      const on = [0, 0, 0];
      for (const b of chartSky(garment, d, beads, options).beads) on[sheets[b.stitch]]++;
      return on;
    };
    const [a, b] = [count(both.beads), count(sleeve.beads)];
    expect(b[1]).toBe(a[1]);
    expect(b[2]).toBe(a[2]);
    expect(b[0]).toBeLessThan(a[0] - 0.5 * Math.min(a[1], a[2]));
  });
});
