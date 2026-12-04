import { Garment, Kind, Piece } from "../garment/garment";
import { transferShape } from "../garment/transfer";
import { SHEETS, alignTo, radial, sheetsOf } from "./projection";

/*
 * The conformal projection: the knitting laid onto the sphere keeping every
 * angle, so that a small shape - a constellation's corner, a star's spacing
 * from its neighbours - comes out the same shape on the jumper as in the
 * sky, only larger or smaller. What it cannot keep is size: a conformal map
 * of a long, narrow tube shrinks the sky along it exponentially. Laid on
 * with the rest, a sleeve held a sliver of sky, magnified. So each sleeve
 * is laid on a sphere of its own, and the yoke and body on another: a star
 * can be on the jumper three times, once on each.
 *
 * How, for each of the three:
 *
 * 1. The knitting is a mesh: each round's stitches joined to the stitches of
 *    the round before that they were worked into, in triangles. The ribs are
 *    left out, so the neck, the hem and the cuffs are openings; so are the
 *    armholes, where the sleeves are left out of the body's mesh and the
 *    body out of theirs. Each is closed with a cap, one point at its middle
 *    joined to every stitch round its edge, making a closed surface with no
 *    handles: one that can be laid onto a sphere.
 * 2. Laid onto the plane first, conformally, with one triangle sent out to
 *    infinity (on the chest, or halfway down the outside of the arm): the
 *    cotangent Laplacian solved against the derivative of a point there,
 *    after Angenent and Haker ("Conformal surface parameterization for
 *    texture mapping", 2000). The plane is then wrapped onto the sphere by
 *    inverse stereographic projection, which keeps angles too.
 * 3. A conformal map is only settled up to a Möbius transformation, which
 *    can slide any part of it over most of the sphere. The one chosen is the
 *    one that balances the knitting: equal areas of fabric weighed as equal
 *    masses on the sphere, their centre at the sphere's centre. A sleeve
 *    comes out as a Mercator chart does, wrapped round the arm: most of its
 *    sky in its middle, its two ends at the poles.
 * 4. Turned, as nearly as a rotation allows: the yoke and body onto where
 *    the radial projection looks, so the neck is up and the chest forward; a
 *    sleeve as if seen from inside the arm, each side of it looking out the
 *    way it faces, the shoulder's end up and the wrist's down.
 */

export interface ConformalOptions {
  positions?: Float32Array;
  onProgress?: (fraction: number) => void;
  /** How closely the plane's solve is made: the residual, as a share of where it started. */
  tolerance?: number;
  /**
   * The same jumper knitted at a coarse tension, to work the map out on and
   * carry back: it is smooth from stitch to stitch, so a quarter of the
   * stitches find it as well, in a fraction of the time.
   */
  coarse?: Garment;
}

export interface Mesh {
  /** Every vertex: the stitches, by id, then a cap's middle for each opening. */
  positions: Float64Array;
  vertices: number;
  triangles: Int32Array;
  /** How many caps were added, and the first cap's vertex. */
  caps: number;
}

/** The furthest along the round before that one stitch's triangles reach to the next stitch's. */
const FAN = 10;

/** The knitting as a closed mesh of triangles: see 1 above. Given `sheet`, only that surface, its openings capped too. */
export const meshOf = (g: Garment, positions: Float32Array = g.position, sheet?: number): Mesh => {
  const on = sheet === undefined ? undefined : sheetsOf(g);
  const fabric = (i: number) => i >= 0 && g.kind[i] !== Kind.Rib && (!on || on[i] === sheet);
  const tris: number[] = [];
  for (const round of g.rounds) {
    if (round.rib) continue;
    const n = round.length;
    for (let k = 0; k < n; k++) {
      const a = round.start + k, b = round.start + ((k + 1) % n);
      const c = g.below[a], d = g.below[b];
      if (!fabric(a) || !fabric(c) || !fabric(d) || g.round[c] !== g.round[d]) continue;
      const below = g.rounds[g.round[c]];
      const m = below.length;
      const ci = c - below.start, di = d - below.start;
      const forward = (di - ci + m) % m, backward = (ci - di + m) % m;
      const step = forward <= backward ? 1 : -1;
      const steps = Math.min(forward, backward);
      if (steps > FAN) continue;
      let j = ci;
      for (let s = 0; s < steps; s++) {
        const next = (j + step + m) % m;
        tris.push(a, below.start + j, below.start + next);
        j = next;
      }
      tris.push(a, d, b);
    }
  }

  // The edges only one triangle has are the openings' edges: walked round, each opening is capped.
  const key = (a: number, b: number) => (a < b ? a * 4294967296 + b : b * 4294967296 + a);
  const uses = new Map<number, number>();
  for (let t = 0; t < tris.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const k = key(tris[t + e], tris[t + ((e + 1) % 3)]);
      uses.set(k, (uses.get(k) ?? 0) + 1);
    }
  }
  const edgeOf = new Map<number, number[]>();
  uses.forEach((count, k) => {
    if (count !== 1) return;
    const a = Math.floor(k / 4294967296), b = k % 4294967296;
    (edgeOf.get(a) ?? edgeOf.set(a, []).get(a)!).push(b);
    (edgeOf.get(b) ?? edgeOf.set(b, []).get(b)!).push(a);
  });
  const loops: number[][] = [];
  const walked = new Set<number>();
  edgeOf.forEach((_, from) => {
    if (walked.has(from)) return;
    const loop = [from];
    walked.add(from);
    let prev = -1, at = from;
    for (;;) {
      const next = edgeOf.get(at)!.find((v) => v !== prev && (!walked.has(v) || (v === from && loop.length > 2)));
      if (next === undefined || next === from) break;
      loop.push(next);
      walked.add(next);
      prev = at;
      at = next;
    }
    if (loop.length > 2) loops.push(loop);
  });

  const vertices = g.count + loops.length;
  const out = new Float64Array(vertices * 3);
  for (let i = 0; i < g.count * 3; i++) out[i] = positions[i];
  loops.forEach((loop, h) => {
    const c = g.count + h;
    for (const v of loop) for (let x = 0; x < 3; x++) out[3 * c + x] += positions[3 * v + x] / loop.length;
    loop.forEach((v, k) => tris.push(c, v, loop[(k + 1) % loop.length]));
  });
  return { positions: out, vertices, triangles: Int32Array.from(tris), caps: loops.length };
};

/** The cotangent Laplacian, as a sparse symmetric matrix by rows, and each vertex's share of the area. */
const laplacian = (mesh: Mesh) => {
  const { positions: p, triangles: t, vertices: n } = mesh;
  const weights = new Map<number, number>();
  const diagonal = new Float64Array(n);
  const area = new Float64Array(n);
  const add = (a: number, b: number, w: number) => {
    const k = a < b ? a * 4294967296 + b : b * 4294967296 + a;
    weights.set(k, (weights.get(k) ?? 0) + w);
    diagonal[a] += w;
    diagonal[b] += w;
  };
  for (let f = 0; f < t.length; f += 3) {
    const v = [t[f], t[f + 1], t[f + 2]];
    const e = (a: number, b: number) => [p[3 * b] - p[3 * a], p[3 * b + 1] - p[3 * a + 1], p[3 * b + 2] - p[3 * a + 2]];
    const u = e(v[0], v[1]), w = e(v[0], v[2]);
    const cx = u[1] * w[2] - u[2] * w[1], cy = u[2] * w[0] - u[0] * w[2], cz = u[0] * w[1] - u[1] * w[0];
    const twice = Math.hypot(cx, cy, cz);
    if (twice < 1e-9) continue;
    for (const x of v) area[x] += twice / 6;
    for (let k = 0; k < 3; k++) {
      // The angle at v[k], opposite the edge between the other two.
      const o = v[k], a = v[(k + 1) % 3], b = v[(k + 2) % 3];
      const ea = e(o, a), eb = e(o, b);
      const cot = (ea[0] * eb[0] + ea[1] * eb[1] + ea[2] * eb[2]) / twice;
      add(a, b, cot / 2);
    }
  }
  // By rows, both halves.
  const count = new Int32Array(n + 1);
  weights.forEach((_, k) => { count[Math.floor(k / 4294967296) + 1]++; count[(k % 4294967296) + 1]++; });
  for (let i = 0; i < n; i++) count[i + 1] += count[i];
  const column = new Int32Array(count[n]);
  const value = new Float64Array(count[n]);
  const fill = count.slice(0, n);
  weights.forEach((w, k) => {
    const a = Math.floor(k / 4294967296), b = k % 4294967296;
    column[fill[a]] = b; value[fill[a]++] = -w;
    column[fill[b]] = a; value[fill[b]++] = -w;
  });
  return { start: count, column, value, diagonal, area };
};

type Sparse = ReturnType<typeof laplacian>;

const multiply = (L: Sparse, x: Float64Array, out: Float64Array) => {
  const { start, column, value, diagonal } = L;
  for (let i = 0; i < diagonal.length; i++) {
    let s = diagonal[i] * x[i];
    for (let k = start[i]; k < start[i + 1]; k++) s += value[k] * x[column[k]];
    out[i] = s;
  }
};

/** Conjugate gradients, with the diagonal for a preconditioner: L is only semi-definite, and b has no constant part, so it converges in the rest. */
const solve = (L: Sparse, b: Float64Array, tolerance: number, onStep?: (k: number) => void) => {
  const n = b.length;
  const x = new Float64Array(n), r = b.slice(), z = new Float64Array(n), q = new Float64Array(n);
  const inverse = L.diagonal.map((d) => (d > 1e-12 ? 1 / d : 0));
  for (let i = 0; i < n; i++) z[i] = r[i] * inverse[i];
  const p = z.slice();
  let rz = 0;
  for (let i = 0; i < n; i++) rz += r[i] * z[i];
  let norm0 = 0;
  for (let i = 0; i < n; i++) norm0 += r[i] * r[i];
  norm0 = Math.sqrt(norm0);
  let iterations = 0;
  for (; iterations < 40000; iterations++) {
    multiply(L, p, q);
    let pq = 0;
    for (let i = 0; i < n; i++) pq += p[i] * q[i];
    const alpha = rz / pq;
    let norm = 0;
    for (let i = 0; i < n; i++) {
      x[i] += alpha * p[i];
      r[i] -= alpha * q[i];
      norm += r[i] * r[i];
    }
    if (Math.sqrt(norm) < tolerance * norm0) break;
    for (let i = 0; i < n; i++) z[i] = r[i] * inverse[i];
    let rzNext = 0;
    for (let i = 0; i < n; i++) rzNext += r[i] * z[i];
    const beta = rzNext / rz;
    rz = rzNext;
    for (let i = 0; i < n; i++) p[i] = z[i] + beta * p[i];
    if (onStep && iterations % 50 === 0) onStep(iterations);
  }
  return { x, iterations };
};

/**
 * The hyperbolic translation of the ball that takes the point `a` inside it
 * to its centre, applied to a point on the sphere: it spreads the sphere out
 * from the direction of `a` and gathers it in towards the opposite one.
 */
const translate = (x: number[], a: number[]): number[] => {
  const aa = a[0] * a[0] + a[1] * a[1] + a[2] * a[2];
  const d = [x[0] - a[0], x[1] - a[1], x[2] - a[2]];
  const dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const out = [0, 1, 2].map((k) => ((1 - aa) * d[k] - dd * a[k]) / dd);
  const l = Math.hypot(out[0], out[1], out[2]) || 1;
  return out.map((v) => v / l);
};

export interface ConformalResult {
  directions: Float32Array;
  /** How many steps the plane's solve took. */
  iterations: number;
}

export const conformal = (g: Garment, options: ConformalOptions = {}): ConformalResult => {
  const positions = options.positions ?? g.position;
  if (options.coarse && options.coarse.count < g.count) {
    const coarse = options.coarse;
    const found = conformal(coarse, { ...options, coarse: undefined, positions: transferShape(coarse, g, positions) });
    const directions = transferShape(g, coarse, found.directions);
    for (let s = 0; s < g.count; s++) {
      if (g.kind[s] === Kind.Rib) { directions[3 * s] = directions[3 * s + 1] = directions[3 * s + 2] = 0; continue; }
      const l = Math.hypot(directions[3 * s], directions[3 * s + 1], directions[3 * s + 2]) || 1;
      for (let k = 0; k < 3; k++) directions[3 * s + k] /= l;
    }
    return { directions, iterations: found.iterations };
  }
  const sheet = sheetsOf(g);
  const directions = new Float32Array(g.count * 3);
  let iterations = 0;
  const toward = radial(g, positions);
  for (let k = 0; k < SHEETS; k++) {
    const progress = (f: number) => options.onProgress?.((k + f) / SHEETS);
    const stitches: number[] = [];
    for (let s = 0; s < g.count; s++) if (sheet[s] === k) stitches.push(s);
    // The point sent to infinity: the middle of the front, halfway down the body; on a sleeve, the top of the arm halfway down it.
    const piece = k === 0 ? Piece.Body : k === 1 ? Piece.SleeveRight : Piece.SleeveLeft;
    const rounds = g.rounds.filter((r) => r.piece === piece);
    const round = rounds[Math.floor(rounds.length / 2)];
    const found = sphere(g, positions, k, round.start + Math.floor(round.length / 2), options.tolerance ?? 1e-7, progress);
    iterations += found.iterations;
    // Turned: see 4 above.
    const targets = k === 0
      ? stitches.map((s) => [toward[3 * s], toward[3 * s + 1], toward[3 * s + 2]] as const)
      : aroundTheArm(g, positions, piece, stitches);
    alignTo(found.points, targets);
    stitches.forEach((s, j) => { for (let x = 0; x < 3; x++) directions[3 * s + x] = found.points[3 * j + x]; });
  }
  options.onProgress?.(1);
  return { directions, iterations };
};

/** One surface laid onto the sphere, balanced: see 2 and 3 above. Its stitches' points, in order. */
const sphere = (g: Garment, positions: Float32Array, sheet: number, middle: number, tolerance: number, onProgress: (f: number) => void) => {
  const mesh = meshOf(g, positions, sheet);
  const L = laplacian(mesh);
  onProgress(0.05);

  let face = -1;
  for (let f = 0; f < mesh.triangles.length && face < 0; f += 3) if (mesh.triangles[f] === middle) face = f;
  const [A, B, C] = [mesh.triangles[face], mesh.triangles[face + 1], mesh.triangles[face + 2]];
  const p = mesh.positions;
  const at = (v: number) => [p[3 * v], p[3 * v + 1], p[3 * v + 2]];
  const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // The triangle in its own plane: A at the origin, B along the first axis, C above it.
  const ab = sub(at(B), at(A)), ac = sub(at(C), at(A));
  const lab = Math.sqrt(dot(ab, ab));
  const cu = dot(ac, ab) / lab;
  const cv = Math.sqrt(Math.max(1e-12, dot(ac, ac) - cu * cu));
  const flat: Record<number, [number, number]> = { [A]: [0, 0], [B]: [lab, 0], [C]: [cu, cv] };
  // The gradient of each corner's hat function in the triangle: across the opposite side, one at the corner.
  const re = new Float64Array(mesh.vertices), im = new Float64Array(mesh.vertices);
  for (const [v, w1, w2] of [[A, B, C], [B, C, A], [C, A, B]]) {
    const e = [flat[w2][0] - flat[w1][0], flat[w2][1] - flat[w1][1]];
    const nrm = [-e[1], e[0]];
    const s = nrm[0] * (flat[v][0] - flat[w1][0]) + nrm[1] * (flat[v][1] - flat[w1][1]);
    // (d/du - i d/dv) of the hat function at the point.
    re[v] = nrm[0] / s;
    im[v] = -nrm[1] / s;
  }
  const u = solve(L, re, tolerance, () => onProgress(0.3));
  onProgress(0.5);
  const v = solve(L, im, tolerance, () => onProgress(0.8));
  onProgress(0.9);

  // Onto the sphere, the point at infinity at the north pole.
  const sheets = sheetsOf(g);
  const fabric: number[] = [];
  for (let s = 0; s < g.count; s++) if (sheets[s] === sheet) fabric.push(s);
  // Centred on the plane first, so the stereographic wrap is near balanced to begin with.
  let mu = 0, mv = 0, total = 0;
  for (const s of fabric) { mu += L.area[s] * u.x[s]; mv += L.area[s] * v.x[s]; total += L.area[s]; }
  mu /= total; mv /= total;
  let spread = 0;
  for (const s of fabric) spread += L.area[s] * ((u.x[s] - mu) ** 2 + (v.x[s] - mv) ** 2);
  const scale = 1 / Math.sqrt(spread / total || 1);
  let points = fabric.map((s) => {
    const x = (u.x[s] - mu) * scale, y = (v.x[s] - mv) * scale;
    const r2 = x * x + y * y;
    return [(2 * x) / (r2 + 1), (2 * y) / (r2 + 1), (r2 - 1) / (r2 + 1)];
  });

  // Balanced: see 3 above.
  for (let it = 0; it < 200; it++) {
    const c = [0, 0, 0];
    fabric.forEach((s, k) => { for (let x = 0; x < 3; x++) c[x] += (L.area[s] * points[k][x]) / total; });
    const off = Math.hypot(c[0], c[1], c[2]);
    if (off < 1e-6) break;
    // Not all the way at once: a centre near the sphere is a long way out, and the step there overshoots.
    const a = off > 0.5 ? c.map((x) => (x * 0.5) / off) : c;
    points = points.map((x) => translate(x, a));
  }
  const out = new Float64Array(fabric.length * 3);
  points.forEach((q, k) => { out[3 * k] = q[0]; out[3 * k + 1] = q[1]; out[3 * k + 2] = q[2]; });
  return { points: out, iterations: u.iterations + v.iterations };
};

/**
 * Where a sleeve's sky is turned to: as if seen from inside the arm. Round
 * the arm, each side looks out the way it faces, the top of the arm up and
 * its front forward; along it, the sky runs from the shoulder's pole to the
 * wrist's as a tube's conformal map runs, as a Mercator chart's latitude
 * does, half of it within a third of the sleeve's width either side of the
 * middle.
 */
const aroundTheArm = (g: Garment, positions: Float32Array, piece: number, stitches: number[]) => {
  const rounds = g.rounds.filter((r) => r.piece === piece);
  const first = g.rounds.indexOf(rounds[0]);
  const centres = rounds.map((r) => {
    const c = [0, 0, 0];
    for (let k = 0; k < r.length; k++) for (let x = 0; x < 3; x++) c[x] += positions[3 * (r.start + k) + x] / r.length;
    return c;
  });
  const girth = rounds.map((r) => {
    let l = 0;
    for (let k = 0; k < r.length; k++) {
      const a = r.start + k, b = r.start + ((k + 1) % r.length);
      l += Math.hypot(positions[3 * b] - positions[3 * a], positions[3 * b + 1] - positions[3 * a + 1], positions[3 * b + 2] - positions[3 * a + 2]);
    }
    return l;
  });
  // How far along the sleeve each round is, in its own girths: the length a conformal map measures.
  const along = [0];
  for (let r = 1; r < rounds.length; r++) {
    const step = Math.hypot(...[0, 1, 2].map((x) => centres[r][x] - centres[r - 1][x]));
    along.push(along[r - 1] + (2 * Math.PI * step) / ((girth[r] + girth[r - 1]) / 2));
  }
  const middle = along[along.length - 1] / 2;
  const axis = [0, 1, 2].map((x) => centres[centres.length - 1][x] - centres[0][x]);
  const la = Math.hypot(...axis) || 1;
  for (let x = 0; x < 3; x++) axis[x] /= la;
  return stitches.map((s) => {
    const r = g.round[s] - first;
    const out = [0, 1, 2].map((x) => positions[3 * s + x] - centres[r][x]);
    const o = out[0] * axis[0] + out[1] * axis[1] + out[2] * axis[2];
    for (let x = 0; x < 3; x++) out[x] -= o * axis[x];
    const lo = Math.hypot(...out) || 1;
    const sin = Math.tanh(along[r] - middle), cos = Math.sqrt(1 - sin * sin);
    return [0, 1, 2].map((x) => (cos * out[x]) / lo + sin * axis[x]) as unknown as readonly [number, number, number];
  });
};
