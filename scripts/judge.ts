/*
 * Scores settled jumpers (see src/physics/judge.ts), to compare one settle
 * with another rather than by eye:
 *
 *   [NECK=level] npx vite-node scripts/judge.ts [construction] [size] [folder ...]
 *
 * Reads <folder>/<construction>-<size>.bin (raised at the back of the neck;
 * -level.bin with NECK=level) for each folder given, by default
 * public/shapes; a trial settle written elsewhere (SHAPES=... on
 * scripts/settle.ts) is scored beside it. Gaps are also scored with the
 * shape carried over to a loose and a fine tension, as the page does.
 */
import { existsSync, readFileSync } from "node:fs";
import { Construction, constructions, knit } from "../src/garment/garment";
import { sizeById, sizes } from "../src/garment/sizes";
import { transferShape } from "../src/garment/transfer";
import { creases, facingIn, gaps, hem, neckRing, rings } from "../src/physics/judge";
import { unpackShape } from "../src/physics/settle";

const [onlyConstruction, onlySize, ...given] = process.argv.slice(2).map((a) => (a === "-" ? "" : a));
const folders = given.length ? given : ["public/shapes"];
const index = JSON.parse(readFileSync("public/shapes/index.json", "utf8"));
const f = (v: number, digits = 1) => v.toFixed(digits);
const table = (o: Record<string, unknown>) =>
  Object.entries(o).map(([k, v]) => `${k} ${typeof v === "number" ? f(v) : Object.entries(v as Record<string, number>).map(([a, b]) => `${a} ${f(b, 2)}`).join(" ")}`).join(" | ");

for (const construction of constructions) {
  if (onlyConstruction && construction !== onlyConstruction) continue;
  for (const size of sizes) {
    if (onlySize && size.id !== onlySize) continue;
    const backNeck = process.env.NECK === "level" ? "level" : "raised";
    const name = `${construction}-${size.id}${backNeck === "level" ? "-level" : ""}`;
    const entry = index[name];
    const g = knit(construction as Construction, sizeById(size.id), undefined, { wrist: entry?.wrist, backNeck });
    for (const folder of folders) {
      const path = `${folder}/${name}.bin`;
      if (!existsSync(path)) continue;
      const raw = readFileSync(path);
      const p = unpackShape(new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)));
      if (p.length !== 3 * g.count) { console.log(path, "is for other knitting"); continue; }
      const c = creases(g, p), c4 = creases(g, p, 4);
      console.log(`\n${name} from ${folder}`);
      console.log("  creases  ", Object.entries(c).map(([k, v]) =>
        `${k} along ${f(v.along.rmsMm, 2)}mm ${f(100 * v.along.bent)}% bent, down ${f(v.down.rmsMm, 2)}mm ${f(100 * v.down.bent)}%; over 4 along ${f(c4[k].along.rmsMm, 2)}mm down ${f(c4[k].down.rmsMm, 2)}mm`).join("; "));
      console.log("  rings    ", table(rings(g, p)));
      const n = neckRing(g, p);
      console.log("  neck      edge", f(n.length), "round, front at", f(n.front), "back at", f(n.back));
      console.log("  hem      ", table(hem(g, p)));
      console.log("  facing in", table(facingIn(g, p)), "(%)");
      console.log("  gaps      28x32:", table(gaps(g, p)));
      for (const gauge of [{ stitches: 16, rows: 18 }, { stitches: 36, rows: 44 }]) {
        const t = knit(construction as Construction, sizeById(size.id), gauge, { wrist: entry?.wrist, backNeck });
        console.log(`            ${gauge.stitches}x${gauge.rows}:`, table(gaps(t, transferShape(t, g, p))));
      }
    }
  }
}
