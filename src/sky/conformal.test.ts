import { describe, expect, it } from "vitest";
import { Kind, Piece, knit } from "../garment/garment";
import { sizeById } from "../garment/sizes";
import { nearestStitch } from "./chart";
import { conformal, meshOf } from "./conformal";
import { SHEETS, prepare, sheetsOf } from "./projection";
import { chartSky } from "./chart";
import { presets } from "./rotation";

/*
 * The conformal projection, on a jumper as it is drawn, worked out at a
 * coarse tension and carried back: closed meshes, angles kept, and the
 * whole sky on the yoke and body, and again on each sleeve.
 */
const garment = knit("round", sizeById("86"));
const coarse = knit("round", sizeById("86"), { stitches: 16, rows: 16 });

describe("the conformal projection", () => {
  it("meshes the yoke and body, and each sleeve, into a closed surface with no handles", () => {
    for (let sheet = 0; sheet < SHEETS; sheet++) {
      const mesh = meshOf(coarse, undefined, sheet);
      const uses = new Map<string, number>();
      const t = mesh.triangles;
      for (let f = 0; f < t.length; f += 3) {
        for (let e = 0; e < 3; e++) {
          const a = t[f + e], b = t[f + ((e + 1) % 3)];
          const key = a < b ? `${a},${b}` : `${b},${a}`;
          uses.set(key, (uses.get(key) ?? 0) + 1);
        }
      }
      // Every edge between two triangles, and V - E + F = 2: a sphere.
      expect([...uses.values()].every((n) => n === 2)).toBe(true);
      const used = new Set(t);
      expect(used.size - uses.size + t.length / 3).toBe(2);
      // The neck, the hem and two armholes; a sleeve's top and its cuff.
      expect(mesh.caps).toBe(sheet === 0 ? 4 : 2);
    }
    // All together, the gaps under the arms too.
    expect(meshOf(coarse).caps).toBe(8);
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

  it("gives each sleeve a sky of its own, the yoke and body another, and keeps the neck up", () => {
    // The sky each piece holds: each stitch's cell, along its round by up its wale, within its piece.
    const held = new Map<number, number>();
    for (const round of garment.rounds) {
      if (round.rib) continue;
      for (let k = 0; k < round.length; k++) {
        const a = round.start + k, b = round.start + ((k + 1) % round.length), c = garment.below[a];
        if (c < 0 || garment.kind[c] === Kind.Rib || sheets[c] !== sheets[a]) continue;
        held.set(round.piece, (held.get(round.piece) ?? 0) + angle(a, b) * angle(a, c));
      }
    }
    const share = (piece: number) => (held.get(piece) ?? 0) / (4 * Math.PI);
    for (const sleeve of [Piece.SleeveLeft, Piece.SleeveRight]) {
      expect(share(sleeve)).toBeGreaterThan(0.9);
      expect(share(sleeve)).toBeLessThan(1.15);
    }
    expect(share(Piece.Body) + share(Piece.Yoke)).toBeGreaterThan(0.9);
    const mean = (r: { start: number; length: number }, from = 0, to = r.length) => {
      const m = [0, 0, 0];
      for (let k = from; k < to; k++) for (let x = 0; x < 3; x++) m[x] += d[3 * (r.start + k) + x] / (to - from);
      return m;
    };
    expect(mean(garment.rounds.find((r) => r.piece === Piece.Yoke)!)[1]).toBeGreaterThan(0.5);
    // A sleeve's top looks up, its last round down, and the outside of its arm out to the side.
    for (const [sleeve, side] of [[Piece.SleeveRight, -1], [Piece.SleeveLeft, 1]] as const) {
      const rounds = garment.rounds.filter((r) => r.piece === sleeve);
      expect(mean(rounds[0])[1]).toBeGreaterThan(0.6);
      expect(mean(rounds.at(-1)!)[1]).toBeLessThan(-0.6);
      const middle = rounds[Math.floor(rounds.length / 2)];
      const outside = middle.start + Math.floor(middle.length / 2);
      expect(d[3 * outside] * side).toBeGreaterThan(0.5);
    }
  });

  it("puts nearly all the sky on each sheet, and a bright star on each", () => {
    const { beads } = prepare(d, undefined, sheets);
    for (const filed of beads) {
      let found = 0;
      const tries = 2000;
      for (let k = 0; k < tries; k++) {
        const y = 1 - (2 * (k + 0.5)) / tries, r = Math.sqrt(1 - y * y), t = k * Math.PI * (3 - Math.sqrt(5));
        if (nearestStitch(filed, r * Math.cos(t), y, r * Math.sin(t)) >= 0) found++;
      }
      expect(found / tries).toBeGreaterThan(0.85);
    }
    const sky = chartSky(garment, d, beads, { rotation: presets[0].matrix, mirrored: true, magnitudeLimit: 1.5, milkyWay: "solid", outline: 1 });
    const on = [0, 0, 0];
    for (const b of sky.beads) on[sheets[b.stitch]]++;
    // Not every star finds a stitch of its own on each, but most do.
    expect(Math.min(...on)).toBeGreaterThan(0.7 * Math.max(...on));
    expect(sky.beads.length).toBeGreaterThan(2 * Math.max(...on));
  });
});
