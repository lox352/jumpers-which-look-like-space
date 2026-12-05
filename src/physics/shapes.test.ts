import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { Construction, Kind, Piece, knit } from "../garment/garment";
import { sizeById } from "../garment/sizes";
import { transferShape } from "../garment/transfer";
import { outermost, radial } from "../sky/projection";
import { gaps } from "./judge";
import { unpackShape } from "./settle";

/*
 * The settled shapes are made offline (scripts/settle.ts) and only fit the
 * knitting they were made from: if the knitting changes, they must be made again.
 */
const indexPath = "public/shapes/index.json";
const index: Record<string, { stitches: number; inside: number; wrist: [number, number] }> = existsSync(indexPath)
  ? JSON.parse(readFileSync(indexPath, "utf8"))
  : {};
const load = (key: string) => {
  const raw = readFileSync(`public/shapes/${key}.bin`);
  return unpackShape(new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2));
};

describe("settled shapes", () => {
  it.each(Object.entries(index))("%s fits its knitting and stays outside the body", (key, entry) => {
    const [construction, size, level] = key.split("-");
    const g = knit(construction as Construction, sizeById(size), undefined, { wrist: entry.wrist, backNeck: level ? "level" : "raised" });
    expect(g.count).toBe(entry.stitches);
    expect(load(key).length).toBe(g.count * 3);
    expect(entry.inside).toBeLessThan(0.01);
  });

  it("hangs a jumper on its shoulders, neck centred, hem below the waist", () => {
    if (!index["round-106"]) return;
    const g = knit("round", sizeById("106"), undefined, { wrist: index["round-106"].wrist, backNeck: "raised" });
    const p = load("round-106");
    const mean = (piece: number, k: number) => {
      let s = 0, n = 0;
      for (let i = 0; i < g.count; i++) if (g.piece[i] === piece) { s += p[3 * i + k]; n++; }
      return s / n;
    };
    expect(Math.abs(mean(Piece.Neck, 0))).toBeLessThan(1);
    expect(mean(Piece.Neck, 1)).toBeGreaterThan(12);
    expect(mean(Piece.Hem, 1)).toBeLessThan(-30);
    // Stitches neither torn apart nor crushed: the median round is within a tenth of its height.
    const wales: number[] = [];
    for (let i = 0; i < g.count; i++) {
      const j = g.below[i];
      if (j >= 0) wales.push(Math.hypot(p[3 * i] - p[3 * j], p[3 * i + 1] - p[3 * j + 1], p[3 * i + 2] - p[3 * j + 2]) / g.rowCm);
    }
    wales.sort((a, b) => a - b);
    expect(wales[Math.floor(wales.length / 2)]).toBeGreaterThan(0.9);
    expect(wales[Math.floor(wales.length / 2)]).toBeLessThan(1.1);
  });

  it("leaves the stars to the sleeve where the side of the body lies under it", () => {
    if (!index["round-106"]) return;
    const g = knit("round", sizeById("106"), undefined, { wrist: index["round-106"].wrist, backNeck: "raised" });
    const p = load("round-106");
    const shows = outermost(g, p, radial(g, p));
    let sideHidden = 0, side = 0, frontHidden = 0, front = 0, sleeveHidden = 0;
    for (let i = 0; i < g.count; i++) {
      if (g.kind[i] === Kind.Rib) continue;
      const [x, y, z] = [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
      if (g.piece[i] === Piece.Body && y > -15 && Math.abs(x) > 14 && Math.abs(z) < 4) { side++; if (!shows[i]) sideHidden++; }
      if (g.piece[i] === Piece.Body && Math.abs(x) < 6 && z > 0) { front++; if (!shows[i]) frontHidden++; }
      if (g.piece[i] === Piece.SleeveLeft && !shows[i]) sleeveHidden++;
    }
    expect(sideHidden / side).toBeGreaterThan(0.5);
    expect(frontHidden / front).toBeLessThan(0.02);
    expect(sleeveHidden).toBe(0);
  });

  // The earth site's test: carried to a loose and a fine tension, no stitch comes away from the one it is worked into.
  for (const construction of ["round", "fitted", "raglan"] as Construction[]) {
    it(`keeps each stitch by the one it is worked into, at any tension (${construction})`, () => {
      const key = `${construction}-106`;
      if (!index[key]) return;
      const wrist = index[key].wrist;
      const g = knit(construction, sizeById("106"), undefined, { wrist, backNeck: "raised" });
      const p = load(key);
      for (const gauge of [undefined, { stitches: 16, rows: 18 }, { stitches: 36, rows: 44 }]) {
        const t = gauge ? knit(construction, sizeById("106"), gauge, { wrist, backNeck: "raised" }) : g;
        const worst = Object.entries(gaps(t, gauge ? transferShape(t, g, p) : p)).filter(([, v]) => v.worst > 2.5);
        expect(worst, `${gauge ? `${gauge.stitches}x${gauge.rows}` : "as settled"}`).toEqual([]);
      }
    }, 60_000);
  }
});
