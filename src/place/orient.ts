import { Matrix, Vector, aim } from "../sky/rotation";
import { DateTime, zenithFor } from "./celestial-coordinates";
import { GlobalCoordinates } from "./coordinates";

/*
 * The sky as it was over someone at a place and a moment, put on the
 * jumper the way round they were: standing, the sky overhead at the neck
 * and the horizon they faced out of the chest; or lying on their back, the
 * sky overhead on the chest and their head towards the horizon it pointed
 * at.
 *
 * What is overhead comes from the hat site's sums: its right ascension is
 * the local sidereal time and its declination the latitude. North on the
 * horizon is the way towards the pole of the sky, and east a quarter turn
 * round from it, towards where things rise.
 */

export type Pose = "standing" | "lying";

/** Compass points, as degrees from north through east. */
export const BEARINGS = [
  { name: "north", degrees: 0 },
  { name: "north-east", degrees: 45 },
  { name: "east", degrees: 90 },
  { name: "south-east", degrees: 135 },
  { name: "south", degrees: 180 },
  { name: "south-west", degrees: 225 },
  { name: "west", degrees: 270 },
  { name: "north-west", degrees: 315 },
] as const;

const DEG = Math.PI / 180;

/** Overhead, and the point on the horizon at a bearing, as directions in the sky, for a sidereal time in hours and a latitude in degrees. */
export const horizon = (siderealHours: number, latitude: number, bearing: number): { zenith: Vector; toward: Vector } => {
  const t = siderealHours * 15 * DEG, f = latitude * DEG, a = bearing * DEG;
  const zenith: Vector = [Math.cos(f) * Math.cos(t), Math.cos(f) * Math.sin(t), Math.sin(f)];
  const north: Vector = [-Math.sin(f) * Math.cos(t), -Math.sin(f) * Math.sin(t), Math.cos(f)];
  const east: Vector = [-Math.sin(t), Math.cos(t), 0];
  const toward: Vector = [0, 1, 2].map((k) => Math.cos(a) * north[k] + Math.sin(a) * east[k]) as Vector;
  return { zenith, toward };
};

/** The sky's turn for someone at a place and a moment in UT, facing (or, lying, with their head towards) a bearing. */
export const skyOver = (utc: Required<DateTime>, place: GlobalCoordinates, bearing: number, pose: Pose): Matrix => {
  const { ra } = zenithFor(utc, place);
  const { zenith, toward } = horizon(ra, place.latitude, bearing);
  return pose === "standing" ? aim(zenith, toward) : aim(toward, zenith);
};
