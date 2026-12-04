import { unpackShape } from "./physics/settle";

/*
 * What the site fetches rather than works out: the shapes the jumpers take
 * on a body (see scripts/settle.ts) and the bodies themselves (see
 * scripts/mannequins.ts).
 */

const base = import.meta.env.BASE_URL;

export interface ShapeEntry {
  stitches: number;
  inside: number;
  /** Where the body's left wrist hangs, which the jumper was drawn to before it was settled. */
  wrist: [number, number];
}

let shapeIndex: Promise<Record<string, ShapeEntry>> | undefined;

export const loadShapeIndex = () =>
  (shapeIndex ??= fetch(`${base}shapes/index.json`)
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({})));

const cache = new Map<string, Promise<Float32Array | undefined>>();

/** A settled shape, if there is one for exactly this many stitches. */
export const loadShape = (key: string, stitches: number): Promise<Float32Array | undefined> => {
  const id = `${key}:${stitches}`;
  if (!cache.has(id)) {
    cache.set(
      id,
      fetch(`${base}shapes/${key}.bin`)
        .then((r) => (r.ok ? r.arrayBuffer() : undefined))
        .then((buffer) => {
          if (!buffer || buffer.byteLength !== stitches * 6) return undefined;
          return unpackShape(new Int16Array(buffer));
        })
        .catch(() => undefined),
    );
  }
  return cache.get(id)!;
};

export interface Mannequin {
  positions: Float32Array;
  triangles: Uint16Array;
}

const bodies = new Map<string, Promise<Mannequin | undefined>>();

export const loadMannequin = (size: string) => {
  if (!bodies.has(size)) {
    bodies.set(
      size,
      fetch(`${base}bodies/${size}.bin`)
        .then((r) => (r.ok ? r.arrayBuffer() : undefined))
        .then((buffer) => {
          if (!buffer) return undefined;
          const [nv, nt] = new Uint32Array(buffer, 0, 2);
          const positionBytes = Math.ceil((nv * 6) / 4) * 4;
          const packed = new Int16Array(buffer, 8, nv * 3);
          return {
            positions: Float32Array.from(packed, (v) => v / 10),
            triangles: new Uint16Array(buffer, 8 + positionBytes, nt * 3),
          };
        })
        .catch(() => undefined),
    );
  }
  return bodies.get(size)!;
};
