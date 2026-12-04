import bounds from "../data/constellation-bounds.json";
import { raDec } from "./testSphere";

/*
 * Which constellation a direction in the sky is in, by the IAU's
 * boundaries (as d3-celestial has them): each a ring of right ascension
 * and declination, its edges run straight between them in those two.
 *
 * A meridian from the point north to the pole crosses the ring of the
 * constellation it is in an odd number of times, and every other ring an
 * even number - except the ring round the north pole itself, which the
 * meridian leaves without crossing back, so it is the other way about.
 */

interface Region {
  id: string;
  name: string;
  ra: Float32Array;
  dec: Float32Array;
  /** Whether it goes round the north pole. */
  north: boolean;
}

const wrap = (d: number) => ((d + 540) % 360) - 180;

const regions: Region[] = (bounds as [string, string, number[][]][]).map(([id, name, ring]) => {
  let turn = 0, decSum = 0;
  for (let k = 0; k < ring.length; k++) {
    turn += wrap(ring[(k + 1) % ring.length][0] - ring[k][0]);
    decSum += ring[k][1];
  }
  return {
    id,
    name,
    ra: Float32Array.from(ring, (p) => p[0]),
    dec: Float32Array.from(ring, (p) => p[1]),
    north: Math.abs(turn) > 180 && decSum > 0,
  };
});

const inside = (region: Region, ra: number, dec: number) => {
  const { ra: r, dec: d } = region;
  let crossings = 0;
  for (let k = 0, n = r.length; k < n; k++) {
    const j = (k + 1) % n;
    // The edge's ends, from the point's meridian, either side of it or not.
    const a = wrap(r[k] - ra), b = a + wrap(r[j] - r[k]);
    if ((a > 0) === (b > 0)) continue;
    const t = a / (a - b);
    if (d[k] + t * (d[j] - d[k]) > dec) crossings++;
  }
  return (crossings % 2 === 1) !== region.north;
};

/** The constellation, id and name, a direction in the sky (a unit vector) is in. */
export const constellationAt = (x: number, y: number, z: number): { id: string; name: string } | undefined => {
  const [ra, dec] = raDec(x, y, z);
  for (const region of regions) if (inside(region, ra, dec)) return { id: region.id, name: region.name };
  return undefined;
};

/** For tests: every constellation the direction is in, which should be one. */
export const constellationsAt = (x: number, y: number, z: number) => {
  const [ra, dec] = raDec(x, y, z);
  return regions.filter((r) => inside(r, ra, dec)).map((r) => r.id);
};

/** Every constellation's name, in a fixed order: what constellationIndexAt counts in. */
export const constellationNames = regions.map((r) => r.name);

/**
 * The constellation a direction is in, as an index into constellationNames,
 * or -1. Given the one the last direction was in, it looks there first: along
 * a round of stitches, the next is nearly always in the same one.
 */
export const constellationIndexAt = (x: number, y: number, z: number, hint = -1): number => {
  const [ra, dec] = raDec(x, y, z);
  if (hint >= 0 && inside(regions[hint], ra, dec)) return hint;
  for (let k = 0; k < regions.length; k++) if (k !== hint && inside(regions[k], ra, dec)) return k;
  return -1;
};
