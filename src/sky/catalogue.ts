import starRows from "../data/stars.json";
import milkyWayLevels from "../data/milky-way.json";

/*
 * The sky, from d3-celestial's catalogue (BSD-3-Clause, Olaf Frohn): the
 * stars to magnitude 5.5 with their colour index, and the Milky Way as five
 * nested outlines of its brightness. Equatorial J2000, as unit vectors:
 * x towards RA 0h on the equator, y towards RA 6h, z the north celestial pole.
 */

export interface Star {
  ra: number;
  dec: number;
  magnitude: number;
  /** B-V colour index: below 0 blue-white, above 1.2 orange-red. */
  bv: number;
  x: number;
  y: number;
  z: number;
}

const toRadians = Math.PI / 180;

export const unitVector = (raDegrees: number, decDegrees: number): [number, number, number] => {
  const ra = raDegrees * toRadians, dec = decDegrees * toRadians;
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
};

/** Brightest first. */
export const stars: Star[] = (starRows as number[][]).map(([ra, dec, magnitude, bv]) => {
  const [x, y, z] = unitVector(ra, dec);
  return { ra, dec, magnitude, bv, x, y, z };
});

/*
 * The Milky Way drawn once into an equirectangular grid of its brightness,
 * 0 (none) to 5 (the core), so that asking a direction for it costs a
 * lookup. Each level is filled even-odd over all its rings, in longitude and
 * latitude as the outlines are drawn, which is how they were made to be read.
 */
export const RASTER_WIDTH = 1440;
export const RASTER_HEIGHT = 720;

const rasterise = (): Uint8Array => {
  const grid = new Uint8Array(RASTER_WIDTH * RASTER_HEIGHT);
  const levels = milkyWayLevels as number[][][][][];
  levels.forEach((polygons) => {
    const inside = new Uint8Array(RASTER_WIDTH * RASTER_HEIGHT);
    for (const rings of polygons) {
      const crossings: number[][] = Array.from({ length: RASTER_HEIGHT }, () => []);
      for (const ring of rings) {
        for (let i = 0; i < ring.length; i++) {
          const [x0, y0] = toPixel(ring[i]);
          const [x1, y1] = toPixel(ring[(i + 1) % ring.length]);
          if (y0 === y1) continue;
          const [lo, hi] = y0 < y1 ? [y0, y1] : [y1, y0];
          for (let row = Math.ceil(lo - 0.5); row < hi - 0.5; row++) {
            const y = row + 0.5;
            if (row < 0 || row >= RASTER_HEIGHT) continue;
            crossings[row].push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
          }
        }
      }
      crossings.forEach((xs, row) => {
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          for (let col = Math.max(0, Math.ceil(xs[k] - 0.5)); col < Math.min(RASTER_WIDTH, xs[k + 1] - 0.5); col++) {
            inside[row * RASTER_WIDTH + col] ^= 1;
          }
        }
      });
    }
    for (let i = 0; i < grid.length; i++) grid[i] += inside[i];
  });
  return grid;
};

const toPixel = ([lon, lat]: number[]): [number, number] => [
  ((lon + 180) / 360) * RASTER_WIDTH,
  ((90 - lat) / 180) * RASTER_HEIGHT,
];

let raster: Uint8Array | undefined;
export const milkyWayRaster = () => (raster ??= rasterise());

/** The Milky Way's brightness level, 0 to 5, in the direction of a unit vector. */
export const milkyWayAt = (grid: Uint8Array, x: number, y: number, z: number): number => {
  const lon = Math.atan2(y, x); // -pi..pi, as the outlines' longitudes run -180..180
  const lat = Math.asin(Math.max(-1, Math.min(1, z)));
  const col = Math.min(RASTER_WIDTH - 1, Math.floor(((lon / Math.PI + 1) / 2) * RASTER_WIDTH));
  const row = Math.min(RASTER_HEIGHT - 1, Math.floor((0.5 - lat / Math.PI) * RASTER_HEIGHT));
  return grid[row * RASTER_WIDTH + col];
};
