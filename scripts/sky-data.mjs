// Writes the sky the site draws from, out of d3-celestial's catalogue
// (BSD-3-Clause, Olaf Frohn), as copied into hats-whichlooklike-space:
//   node scripts/sky-data.mjs <path to its src/assets>
// src/data/stars.json: [ra°, dec°, magnitude, B-V], to magnitude 5.5, brightest first.
// src/data/milky-way.json: the five nested Milky Way outlines, as rings of [ra°, dec°].
// src/data/constellations.json: each constellation's stick figure, [id, lines of [ra°, dec°]].
// src/data/constellation-bounds.json: each constellation's IAU boundary and name, [id, name, ring of [ra°, dec°]],
//   from d3-celestial's constellations.bounds.json and constellations.json, if a second folder holding them is given:
//   node scripts/sky-data.mjs <assets> <folder with constellations.bounds.json and constellations.json>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const from = process.argv[2];
if (!from) throw new Error("Give the folder holding stars.6.json and mw_simplified.json");
const round = (x, places) => Number(x.toFixed(places));

const stars = JSON.parse(readFileSync(join(from, "stars.6.json"), "utf8"))
  .features.filter((f) => f.properties.mag <= 5.5)
  .map((f) => [
    round(((f.geometry.coordinates[0] % 360) + 360) % 360, 4),
    round(f.geometry.coordinates[1], 4),
    round(f.properties.mag, 2),
    round(Number(f.properties.bv || 0.6), 2),
  ])
  .sort((a, b) => a[2] - b[2]);
writeFileSync("src/data/stars.json", JSON.stringify(stars));

const levels = JSON.parse(readFileSync(join(from, "mw_simplified.json"), "utf8"))
  .features.sort((a, b) => a.properties.id.localeCompare(b.properties.id))
  .map((f) => {
    const polygons = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    return polygons.map((rings) => rings.map((ring) => ring.map(([lon, lat]) => [round(lon, 2), round(lat, 2)])));
  });
writeFileSync("src/data/milky-way.json", JSON.stringify(levels));
const figures = JSON.parse(readFileSync(join(from, "constellations.lines.json"), "utf8"))
  .features.map((f) => [
    f.id,
    f.geometry.coordinates.map((line) => line.map(([ra, dec]) => [round(((ra % 360) + 360) % 360, 3), round(dec, 3)])),
  ]);
writeFileSync("src/data/constellations.json", JSON.stringify(figures));
const more = process.argv[3];
if (more) {
  const names = new Map(JSON.parse(readFileSync(join(more, "constellations.json"), "utf8")).features.map((f) => [f.id, f.properties.name]));
  const bounds = JSON.parse(readFileSync(join(more, "constellations.bounds.json"), "utf8")).features.map((f) => [
    f.id,
    f.id === "Ser" ? "Serpens" : names.get(f.id) ?? f.id,
    f.geometry.coordinates[0].map(([ra, dec]) => [round(((ra % 360) + 360) % 360, 3), round(dec, 3)]),
  ]);
  writeFileSync("src/data/constellation-bounds.json", JSON.stringify(bounds));
  console.log(`${bounds.length} constellation boundaries`);
}
console.log(`${stars.length} stars, ${levels.length} Milky Way levels, ${figures.length} constellations`);
