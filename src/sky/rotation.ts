import { unitVector } from "./catalogue";

/*
 * Which way the sky is turned inside the jumper.
 *
 * A rotation, as a 3x3 matrix in row-major order, taking a direction in the
 * jumper's frame (x the wearer's left, y up through the neck, z out of the
 * chest) to a direction on the sky (equatorial). Seen from outside, a sky
 * painted on the inside of a ball reads backwards, so by default the
 * jumper's frame is mirrored first, left for right: then Orion stands on the
 * jumper as he stands in the sky.
 */

export type Matrix = [number, number, number, number, number, number, number, number, number];
export type Vector = [number, number, number];

export const identity: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export const apply = (m: Matrix, [x, y, z]: Vector): Vector => [
  m[0] * x + m[1] * y + m[2] * z,
  m[3] * x + m[4] * y + m[5] * z,
  m[6] * x + m[7] * y + m[8] * z,
];

export const transpose = (m: Matrix): Matrix => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

export const multiply = (a: Matrix, b: Matrix): Matrix => {
  const r = new Array(9).fill(0) as Matrix;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++) r[3 * i + j] += a[3 * i + k] * b[3 * k + j];
  return r;
};

export const axisAngle = ([x, y, z]: Vector, angle: number): Matrix => {
  const l = Math.hypot(x, y, z) || 1;
  [x, y, z] = [x / l, y / l, z / l];
  const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return [
    t * x * x + c, t * x * y - s * z, t * x * z + s * y,
    t * x * y + s * z, t * y * y + c, t * y * z - s * x,
    t * x * z - s * y, t * y * z + s * x, t * z * z + c,
  ];
};

const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vector): Vector => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Keeps a matrix a rotation as drags pile up. */
export const orthonormalise = (m: Matrix): Matrix => {
  const y = unit([m[1], m[4], m[7]]);
  let z: Vector = [m[2], m[5], m[8]];
  z = unit([z[0] - dot(z, y) * y[0], z[1] - dot(z, y) * y[1], z[2] - dot(z, y) * y[2]]);
  const x = cross(y, z);
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
};

/**
 * The sky with one point at the neck and another, as near as it can be,
 * out of the middle of the chest.
 */
export const aim = (neck: Vector, chest: Vector): Matrix => {
  const y = unit(neck);
  const z = unit([chest[0] - dot(chest, y) * y[0], chest[1] - dot(chest, y) * y[1], chest[2] - dot(chest, y) * y[2]]);
  const x = cross(y, z);
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
};

/** The jumper's frame, mirrored or not, as it goes to the sky. */
export const mirrorOf = (mirrored: boolean): Matrix => (mirrored ? [-1, 0, 0, 0, 1, 0, 0, 0, 1] : identity);

/** Where the sky is at the neck and out of the chest, in RA hours and Dec degrees, and the turn about the neck. */
export const describe = (m: Matrix) => {
  const toSky = ([x, y, z]: Vector) => {
    const ra = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    return { raHours: ra / 15, decDegrees: (Math.asin(Math.max(-1, Math.min(1, z))) * 180) / Math.PI };
  };
  return { neck: toSky([m[1], m[4], m[7]]), chest: toSky([m[2], m[5], m[8]]) };
};

const galacticCentre = unitVector(266.405, -28.936);
const galacticNorth = unitVector(192.859, 27.128);

export interface Preset {
  id: string;
  name: string;
  note: string;
  matrix: Matrix;
}

export const presets: Preset[] = [
  {
    id: "galaxy-band",
    name: "The galaxy round the chest",
    note: "The Milky Way circles the yoke, its bright centre in Sagittarius on the front.",
    matrix: aim(galacticNorth, galacticCentre),
  },
  {
    id: "edge-on",
    name: "The galaxy over the shoulders",
    note: "The Milky Way runs down both arms and the sides; the galactic pole is on the chest.",
    matrix: aim(galacticCentre, galacticNorth),
  },
  {
    id: "polaris",
    name: "Polaris at the neck",
    note: "The northern sky as a star atlas draws it, with Orion on the chest.",
    matrix: aim(unitVector(0, 90), unitVector(83.8, -1.2)),
  },
  {
    id: "southern-cross",
    name: "The Southern Cross at the neck",
    note: "The southern pole of the sky at the neck, the Magellanic side on the chest.",
    matrix: aim(unitVector(0, -90), unitVector(187.5, -59.7)),
  },
  {
    id: "orion",
    name: "Orion on the heart",
    note: "Orion's belt on the chest, the winter Milky Way up the left shoulder.",
    matrix: aim(unitVector(83.8 + 90, 20), unitVector(83.8, -1.2)),
  },
];

export const presetById = (id: string) => presets.find((preset) => preset.id === id);

/** A matrix as a short string for an address, and back. */
export const encode = (m: Matrix) => m.map((v) => v.toFixed(4)).join(",");
export const decode = (text: string | null): Matrix | undefined => {
  if (!text) return undefined;
  const values = text.split(",").map(Number);
  if (values.length !== 9 || !values.every(Number.isFinite)) return undefined;
  return orthonormalise(values as Matrix);
};
