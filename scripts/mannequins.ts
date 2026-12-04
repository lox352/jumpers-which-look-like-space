/*
 * The bodies the jumpers were settled on, made small enough for the site to
 * show under them:
 *
 *   npx vite-node scripts/mannequins.ts
 *
 * Reads bodies/<size>.mesh.bin and .json (see scripts/bodies.py); writes
 * public/bodies/<size>.bin: the counts of vertices and triangles (uint32),
 * each vertex in whole millimetres (int16), padded to four bytes, then the
 * triangles (uint16).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { sizes } from "../src/garment/sizes";

mkdirSync("public/bodies", { recursive: true });
for (const size of sizes) {
  const meta = JSON.parse(readFileSync(`bodies/${size.id}.json`, "utf8"));
  const raw = readFileSync(`bodies/${size.id}.mesh.bin`);
  const nv = meta.vertices, nt = meta.triangles;
  const vertices = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + nv * 12));
  const triangles = new Uint32Array(raw.buffer.slice(raw.byteOffset + nv * 12, raw.byteOffset + nv * 12 + nt * 12));
  if (nv > 65535) throw new Error("too many vertices for uint16 triangles");
  const positionBytes = Math.ceil((nv * 6) / 4) * 4;
  const out = new ArrayBuffer(8 + positionBytes + nt * 6);
  new Uint32Array(out, 0, 2).set([nv, nt]);
  new Int16Array(out, 8, nv * 3).set(Array.from(vertices, (v) => Math.round(v * 10)));
  new Uint16Array(out, 8 + positionBytes, nt * 3).set(triangles);
  writeFileSync(`public/bodies/${size.id}.bin`, Buffer.from(out));
  console.log(size.id, nv, nt, (out.byteLength / 1024).toFixed(0) + "KB");
}
