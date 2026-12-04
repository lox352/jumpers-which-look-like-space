import { Garment, Kind } from "../garment/garment";
import { Bead } from "../sky/chart";
import { Embroidery, Stretch } from "../sky/embroidery";
import { constellationIndexAt, constellationNames } from "../sky/constellation";
import { Matrix, apply, mirrorOf, multiply } from "../sky/rotation";
import { Star, unitVector } from "../sky/catalogue";

/*
 * A jumper's knitting, written down once it is started, so that nothing
 * the site later changes - how the sky is laid on, which stars it knows,
 * the shape a jumper takes on a body - can move a stitch of it.
 *
 * Written down: the yarn of every stitch, every bead and the star it is,
 * the constellations' lines for the embroidery (whether it is embroidered
 * or not, so that it can be decided later), and which constellation each
 * stitch looks out at, for a tapped stitch to say. Not written down: the
 * jumper's stitches themselves, which are made again from its yoke, size
 * and tension; a fingerprint of them is kept alongside, to know if they
 * ever came out differently (see projects.ts), and the site's tests keep
 * every jumper's fingerprint as it is.
 *
 * Written as a few kilobytes of bytes: runs of the same yarn, and of the
 * same constellation, each a count; then the text is base64, safe in an
 * address, for a jumper's link.
 */

export interface Frozen {
  yarn: Uint8Array;
  beads: Bead[];
  embroidery: Embroidery;
  /** Each stitch's constellation, as an index into names, or -1. */
  sky: Int16Array;
  names: string[];
}

const VERSION = 1;

/** Everything about the knitting the site works out from the sky, written down. */
export const freeze = (
  g: Garment,
  yarn: Uint8Array,
  beads: Bead[],
  embroidery: Embroidery,
  directions: Float32Array,
  rotation: Matrix,
  mirrored: boolean,
): Frozen => {
  const turn = multiply(rotation, mirrorOf(mirrored));
  const sky = new Int16Array(g.count).fill(-1);
  let hint = -1;
  for (let s = 0; s < g.count; s++) {
    const x = directions[3 * s], y = directions[3 * s + 1], z = directions[3 * s + 2];
    if (g.kind[s] === Kind.Rib || (!x && !y && !z)) continue;
    hint = sky[s] = constellationIndexAt(...apply(turn, [x, y, z]), hint);
  }
  return { yarn: yarn.slice(), beads, embroidery, sky, names: constellationNames };
};

class Writer {
  private bytes: number[] = [];
  uint(v: number) {
    v = Math.max(0, Math.round(v));
    while (v >= 0x80) {
      this.bytes.push((v & 0x7f) | 0x80);
      v = Math.floor(v / 128);
    }
    this.bytes.push(v);
  }
  int(v: number) {
    v = Math.round(v);
    this.uint(v < 0 ? -2 * v - 1 : 2 * v);
  }
  text(t: string) {
    const b = new TextEncoder().encode(t);
    this.uint(b.length);
    for (const x of b) this.bytes.push(x);
  }
  done() {
    return Uint8Array.from(this.bytes);
  }
}

class Reader {
  private at = 0;
  constructor(private bytes: Uint8Array) {}
  uint() {
    let v = 0, scale = 1;
    for (;;) {
      if (this.at >= this.bytes.length) throw new Error("The jumper's knitting ends too soon.");
      const b = this.bytes[this.at++];
      v += (b & 0x7f) * scale;
      if (b < 0x80) return v;
      scale *= 128;
    }
  }
  int() {
    const u = this.uint();
    return u % 2 ? -(u + 1) / 2 : u / 2;
  }
  text() {
    const n = this.uint();
    if (this.at + n > this.bytes.length) throw new Error("The jumper's knitting ends too soon.");
    const t = new TextDecoder().decode(this.bytes.subarray(this.at, this.at + n));
    this.at += n;
    return t;
  }
}

/** Runs of equal values, each value and how many. */
const runs = (values: ArrayLike<number>) => {
  const out: [number, number][] = [];
  for (let i = 0; i < values.length; i++) {
    const last = out[out.length - 1];
    if (last && last[0] === values[i]) last[1]++;
    else out.push([values[i], 1]);
  }
  return out;
};

export const toBase64 = (bytes: Uint8Array) => {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const fromBase64 = (text: string) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export const pack = (f: Frozen): string => {
  const w = new Writer();
  w.uint(VERSION);
  w.uint(f.yarn.length);
  // The yarn: runs, beginning with Night (which may be none).
  const yarnRuns = runs(f.yarn);
  if (yarnRuns[0]?.[0] === 1) yarnRuns.unshift([0, 0]);
  w.uint(yarnRuns.length);
  for (const [, n] of yarnRuns) w.uint(n);
  // The beads, and the stars they are.
  // By stitch, each from the last; its size and tone in a byte; its star's brightness, the star's place to a tenth of a degree.
  const beads = [...f.beads].sort((a, b) => a.stitch - b.stitch);
  w.uint(beads.length);
  let lastBead = 0;
  for (const b of beads) {
    w.uint(b.stitch - lastBead);
    lastBead = b.stitch;
    w.uint(b.size * 4 + b.tone);
    w.int(b.star.magnitude * 100);
    w.int(b.star.bv * 10);
    w.int(b.star.ra * 10);
    w.int(b.star.dec * 10);
  }
  // Which constellation each stitch looks at.
  w.uint(f.names.length);
  for (const n of f.names) w.text(n);
  const skyRuns = runs(f.sky);
  w.uint(skyRuns.length);
  for (const [v, n] of skyRuns) { w.uint(v + 1); w.uint(n); }
  // The embroidery.
  const e = f.embroidery;
  w.uint(e.lengthCm * 10);
  w.uint(e.figures);
  w.uint(e.stretches.length);
  for (const s of e.stretches) {
    w.uint(s.figure);
    w.uint((s.fromStar ? 1 : 0) | (s.toStar ? 2 : 0));
    w.uint(s.stitches.length);
    let last = 0;
    for (const st of s.stitches) { w.int(st - last); last = st; }
  }
  return toBase64(w.done());
};

const starAt = (ra: number, dec: number, magnitude: number, bv: number): Star => {
  const [x, y, z] = unitVector(ra, dec);
  return { ra, dec, magnitude, bv, x, y, z };
};

export const unpack = (text: string): Frozen => {
  const r = new Reader(fromBase64(text));
  const version = r.uint();
  if (version !== VERSION) throw new Error(`The jumper's knitting is written in a way this site does not know (${version}).`);
  const count = r.uint();
  const yarn = new Uint8Array(count);
  let at = 0;
  const yarnRuns = r.uint();
  for (let k = 0; k < yarnRuns; k++) {
    const n = r.uint();
    if (k % 2) yarn.fill(1, at, at + n);
    at += n;
  }
  if (at !== count) throw new Error("The jumper's yarn does not add up.");
  const beads: Bead[] = [];
  let stitch = 0;
  for (let k = r.uint(); k > 0; k--) {
    stitch += r.uint();
    const look = r.uint();
    const magnitude = r.int() / 100, bv = r.int() / 10, ra = r.int() / 10, dec = r.int() / 10;
    beads.push({ stitch, size: Math.floor(look / 4), tone: look % 4, star: starAt(ra, dec, magnitude, bv) });
  }
  const names: string[] = [];
  for (let k = r.uint(); k > 0; k--) names.push(r.text());
  const sky = new Int16Array(count);
  at = 0;
  for (let k = r.uint(); k > 0; k--) {
    const v = r.uint() - 1, n = r.uint();
    sky.fill(v, at, at + n);
    at += n;
  }
  const lengthCm = r.uint() / 10, figures = r.uint();
  const stretches: Stretch[] = [];
  for (let k = r.uint(); k > 0; k--) {
    const figure = r.uint(), ends = r.uint(), n = r.uint();
    const stitches: number[] = [];
    let last = 0;
    for (let j = 0; j < n; j++) stitches.push((last += r.int()));
    stretches.push({ figure, fromStar: !!(ends & 1), toStar: !!(ends & 2), stitches });
  }
  return { yarn, beads, embroidery: { stretches, lengthCm, figures }, sky, names };
};

