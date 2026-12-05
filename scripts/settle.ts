/*
 * Settles every jumper on its size's body and writes the shapes the site draws:
 *
 *   npx vite-node scripts/settle.ts [construction] [size]
 *
 * Reads bodies/ (see scripts/bodies.py); writes public/shapes/<construction>-<size>.bin,
 * a position a stitch in whole millimetres (int16, little-endian), and
 * public/shapes/index.json, which says how many stitches each shape is for, so
 * that a shape is never laid over knitting it was not settled from, and where
 * the body's wrist hangs, which the jumper was drawn to before it was settled.
 *
 * Each jumper is raised at the back of the neck by short rows; NECK=level
 * settles them level instead, as jumpers started before short rows came
 * are, to <construction>-<size>-level.bin.
 *
 * SHAPES=<folder> writes them there instead: a trial, to score beside the
 * shapes the site has with scripts/judge.ts.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { BackNeck, constructions, knit, Construction, Piece } from "../src/garment/garment";
import { sizes } from "../src/garment/sizes";
import { Body, packShape, settle, skin, THICKNESS_CM } from "../src/physics/settle";

const [onlyConstruction, onlySize] = process.argv.slice(2);
const out = process.env.SHAPES ?? "public/shapes";
const backNeck: BackNeck = process.env.NECK === "level" ? "level" : "raised";
mkdirSync(out, { recursive: true });
const indexPath = `${out}/index.json`;
type Entry = { stitches: number; inside: number; wrist: [number, number] };
// Read afresh before each write, so that several of these can run at once, a construction or a size each.
const record = (key: string, entry: Entry) => {
  const index: Record<string, Entry> = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, "utf8")) : {};
  index[key] = entry;
  const sorted = Object.fromEntries(Object.keys(index).sort().map((k) => [k, index[k]]));
  writeFileSync(indexPath, JSON.stringify(sorted, null, 1) + "\n");
};

const loadBody = (size: string): Body & { wrist: number[] } => {
  const meta = JSON.parse(readFileSync(`bodies/${size}.json`, "utf8"));
  const field = (name: string) => {
    const raw = readFileSync(`bodies/${size}.${name}.bin`);
    return new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  };
  return { origin: meta.grid.origin, step: meta.grid.step, shape: meta.grid.shape, sdf: field("sdf"), torso: field("torso"), wrist: meta.joints["wrist.L"] };
};

for (const construction of constructions) {
  if (onlyConstruction && construction !== onlyConstruction) continue;
  for (const size of sizes) {
    if (onlySize && size.id !== onlySize) continue;
    const body = loadBody(size.id);
    const wrist: [number, number] = [body.wrist[0], body.wrist[1]];
    const garment = knit(construction as Construction, size, undefined, { wrist, backNeck });
    const started = Date.now();
    const shape = settle(garment, body, { smooth: process.env.SMOOTH ? Number(process.env.SMOOTH) : undefined });
    // How much of it ended inside the skin: should be none.
    const normal = new Float64Array(3);
    let inside = 0;
    for (let i = 0; i < garment.count; i++) {
      const piece = garment.piece[i];
      const field = piece === Piece.Body || piece === Piece.Hem ? body.torso : body.sdf;
      if (skin(body, shape[3 * i], shape[3 * i + 1], shape[3 * i + 2], normal, field) < THICKNESS_CM * 0.5) inside++;
    }
    const key = `${construction}-${size.id}${backNeck === "level" ? "-level" : ""}`;
    writeFileSync(`${out}/${key}.bin`, Buffer.from(packShape(shape).buffer));
    const entry = { stitches: garment.count, inside: Number((inside / garment.count).toFixed(4)), wrist };
    record(key, entry);
    console.log(key, garment.count, "stitches", ((Date.now() - started) / 1000).toFixed(1) + "s", "inside", entry.inside);
  }
}

