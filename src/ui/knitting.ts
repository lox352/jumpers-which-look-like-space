import * as THREE from "three";
import { Garment, Kind, Stitch, graftsOf } from "../garment/garment";
import { BEAD_SIZES, BEAD_TONES, Bead } from "../sky/chart";
import { Stretch, straighten } from "../sky/embroidery";

/*
 * The jumper drawn as knitting: every knit stitch a little V of two legs,
 * every purl a bump across, in its yarn, over a backing of the same colour a
 * shade darker that fills the gaps between them; and the beads, sewn on over
 * the stitches they belong to. Each stitch is drawn along its round and up
 * its wale as they lie, square or not: where wales lean - down a raglan
 * line, round the shoulders - the stitches lean with them, as knitting does.
 * A make-one and a decrease lean the way the pattern works them.
 */

/**
 * Each stitch's own frame, where it lies: along its round, up its wale, and
 * out of the fabric. Up follows the wale, from the stitch below to the one
 * above, in the fabric's plane but not squared to the round, unless it runs
 * nearly along it.
 */
export const frames = (g: Garment, positions: Float32Array) => {
  const along = new Float32Array(g.count * 3);
  const up = new Float32Array(g.count * 3);
  const out = new Float32Array(g.count * 3);
  const above = new Int32Array(g.count).fill(-1);
  for (let i = 0; i < g.count; i++) if (g.below[i] >= 0) above[g.below[i]] = i;
  const P = positions;
  let agree = 0;
  const raw = new Float32Array(g.count * 3);
  for (const round of g.rounds) {
    for (let k = 0; k < round.length; k++) {
      const i = round.start + k;
      let next = round.start + ((k + 1) % round.length), prev = round.start + ((k + round.length - 1) % round.length);
      // A short row's ends do not meet: at either end, along it from the stitch itself.
      if (round.open && k === round.length - 1) next = i;
      if (round.open && k === 0) prev = i;
      let ax = P[3 * next] - P[3 * prev], ay = P[3 * next + 1] - P[3 * prev + 1], az = P[3 * next + 2] - P[3 * prev + 2];
      let l = Math.hypot(ax, ay, az) || 1;
      ax /= l; ay /= l; az /= l;
      const lo = g.below[i] >= 0 ? g.below[i] : i, hi = above[i] >= 0 ? above[i] : i;
      let ux = P[3 * hi] - P[3 * lo], uy = P[3 * hi + 1] - P[3 * lo + 1], uz = P[3 * hi + 2] - P[3 * lo + 2];
      l = Math.hypot(ux, uy, uz);
      if (l < 1e-6) { ux = 0; uy = 1; uz = 0; l = 1; }
      ux /= l; uy /= l; uz /= l;
      // The fabric's normal, from the round and the wale; up kept in the fabric's plane.
      let nx = ay * uz - az * uy, ny = az * ux - ax * uz, nz = ax * uy - ay * ux;
      l = Math.hypot(nx, ny, nz);
      const d = ux * ax + uy * ay + uz * az;
      if (l < 1e-6 || Math.abs(d) > MOST_LEAN) {
        // Near along the round, or no wale: square to the round after all.
        ux -= d * ax; uy -= d * ay; uz -= d * az;
        l = Math.hypot(ux, uy, uz);
        if (l < 1e-6) { ux = 0; uy = 1; uz = 0; l = 1; }
        ux /= l; uy /= l; uz /= l;
        nx = ay * uz - az * uy; ny = az * ux - ax * uz; nz = ax * uy - ay * ux;
        l = Math.hypot(nx, ny, nz) || 1;
      }
      nx /= l; ny /= l; nz /= l;
      along.set([ax, ay, az], 3 * i);
      up.set([ux, uy, uz], 3 * i);
      raw.set([nx, ny, nz], 3 * i);
      agree += nx * g.normal[3 * i] + ny * g.normal[3 * i + 1] + nz * g.normal[3 * i + 2] > 0 ? 1 : -1;
    }
  }
  // Which way round the rounds run decides which side the cross product comes out of: one way for the whole jumper.
  const sign = agree >= 0 ? 1 : -1;
  for (let k = 0; k < raw.length; k++) out[k] = raw[k] * sign;
  if (sign < 0) for (let k = 0; k < along.length; k++) along[k] = -along[k];
  return { along, up, out, above };
};

export type Frames = ReturnType<typeof frames>;

/** The furthest a wale may lean towards its round before it is squared up: the cosine of 30 degrees from it. */
const MOST_LEAN = Math.cos(Math.PI / 6);

/** How far a stitch's top shifts along the round, for each unit up: a make-one and a decrease lean, as worked. */
const LEAN: Partial<Record<number, number>> = { [Stitch.M1L]: -0.3, [Stitch.M1R]: 0.3, [Stitch.K2tog]: 0.35, [Stitch.SSK]: -0.35 };

/** One stitch's V: two legs, each a little cushion leaning out from the middle, meeting at the foot. */
const stitchGeometry = (width: number, height: number) => {
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  const segments = 10;
  for (const side of [-1, 1]) {
    const lean = -side * 0.42;
    const cx = side * width * 0.24, cy = height * 0.12;
    const a = height * 0.78, b = width * 0.29, rise = Math.min(width, height) * 0.22;
    const centre = positions.length / 3;
    positions.push(cx, cy, rise);
    normals.push(0, 0, 1);
    for (let s = 0; s < segments; s++) {
      const t = (s / segments) * Math.PI * 2;
      const ex = Math.cos(t) * b, ey = Math.sin(t) * a;
      const x = cx + ex * Math.cos(lean) - ey * Math.sin(lean);
      const y = cy + ex * Math.sin(lean) + ey * Math.cos(lean);
      positions.push(x, y, 0);
      const nx = Math.cos(t) * Math.cos(lean) - Math.sin(t) * Math.sin(lean) * (b / a);
      const ny = Math.cos(t) * Math.sin(lean) + Math.sin(t) * Math.cos(lean) * (b / a);
      const l = Math.hypot(nx, ny, 0.9);
      normals.push(nx / l, ny / l, 0.9 / l);
      index.push(centre, centre + 1 + s, centre + 1 + ((s + 1) % segments));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(index);
  return geometry;
};

/** A purl: a bump of yarn lying across the stitch, a little back from the knit stitches beside it. */
const purlGeometry = (width: number, height: number) => {
  const geometry = new THREE.SphereGeometry(1, 12, 8);
  geometry.scale(width * 0.5, height * 0.3, Math.min(width, height) * 0.22);
  geometry.translate(0, height * 0.05, -Math.min(width, height) * 0.08);
  return geometry;
};

export interface Knitting {
  group: THREE.Group;
  /** Recolours every stitch: yarn 0 or 1 for each, or, given them, a colour of its own each, three to a stitch. */
  colour: (yarn: Uint8Array, night: string, milky: string, colours?: Float32Array) => void;
  beads: (beads: Bead[]) => void;
  /** The constellations in chain stitch over the knitting. */
  embroidery: (stretches: Stretch[], thread: string) => void;
  /** The stitch a ray from the camera meets first, or -1. */
  pick: (ray: THREE.Raycaster) => number;
  /** Rings a stitch, or none for -1. */
  mark: (s: number) => void;
  dispose: () => void;
}

export const buildKnitting = (g: Garment, positions: Float32Array, f: Frames): Knitting => {
  const group = new THREE.Group();
  const n = g.count;

  // The backing: a quad from each stitch to the next along its round, down to the stitches they were worked into.
  const quads: number[] = [];
  for (const round of g.rounds) {
    for (let k = 0; k < round.length; k++) {
      const i = round.start + k, j = round.start + ((k + 1) % round.length);
      if (round.open && k === round.length - 1) continue;
      const bi = g.below[i], bj = g.below[j];
      if (bi < 0 || bj < 0) continue;
      const span = Math.hypot(positions[3 * bi] - positions[3 * bj], positions[3 * bi + 1] - positions[3 * bj + 1], positions[3 * bi + 2] - positions[3 * bj + 2]);
      if (span > 4 * g.stitchCm) continue;
      quads.push(i, j, bj, bi);
      // Over a decrease the quad's foot skips the stitch it takes in: the sliver between them filled, a quad of three corners.
      for (let m = bi + 1; m < bj && bj - bi <= 3 && g.round[bj] === g.round[bi]; m++) quads.push(bi, m, m + 1, m + 1);
    }
  }
  // Knitted from the bottom up, nothing is knitted across an underarm: it is grafted, and the backing runs across the graft.
  const pairs = graftsOf(g);
  for (let k = 0; k + 1 < pairs.length; k++) {
    const [b, s] = pairs[k], [nb, ns] = pairs[k + 1];
    if (nb === b + 1 && g.round[nb] === g.round[b]) quads.push(b, nb, ns, s);
  }
  const backPositions = new Float32Array(quads.length * 3 * 1.5);
  const backColours = new Float32Array(quads.length * 3 * 1.5);
  const backOwner = new Int32Array(quads.length * 1.5);
  const inset = 0.12;
  let v = 0;
  for (let q = 0; q < quads.length; q += 4) {
    const [a, b, c, d] = [quads[q], quads[q + 1], quads[q + 2], quads[q + 3]];
    for (const s of [a, b, c, a, c, d]) {
      backPositions[3 * v] = positions[3 * s] - f.out[3 * s] * inset;
      backPositions[3 * v + 1] = positions[3 * s + 1] - f.out[3 * s + 1] * inset;
      backPositions[3 * v + 2] = positions[3 * s + 2] - f.out[3 * s + 2] * inset;
      backOwner[v] = a;
      v++;
    }
  }
  const back = new THREE.BufferGeometry();
  back.setAttribute("position", new THREE.BufferAttribute(backPositions, 3));
  back.setAttribute("color", new THREE.BufferAttribute(backColours, 3));
  back.computeVertexNormals();
  const backMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  const backMesh = new THREE.Mesh(back, backMaterial);
  group.add(backMesh);

  // The stitches: the knit ones as Vs, the purls as bumps. Each mesh's instances, by stitch.
  const vGeometry = stitchGeometry(g.stitchCm, g.rowCm);
  const pGeometry = purlGeometry(g.stitchCm, g.rowCm);
  const vMaterial = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  const purl = (i: number) => g.stitch[i] === Stitch.Purl;
  const instances = [[], []] as number[][];
  for (let i = 0; i < n; i++) instances[purl(i) ? 1 : 0].push(i);
  const meshes = [vGeometry, pGeometry].map((geometry, k) => {
    const mesh = new THREE.InstancedMesh(geometry, vMaterial, Math.max(1, instances[k].length));
    mesh.count = instances[k].length;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, instances[k].length) * 3), 3);
    group.add(mesh);
    return mesh;
  });
  const [stitches, purls] = meshes;
  const m = new THREE.Matrix4();
  instances.forEach((list, k) => list.forEach((i, j) => {
    // A rib's knit stitches drawn in, a little narrower, as ribbing pulls them.
    const s = g.kind[i] === Kind.Rib && !purl(i) ? 0.8 : 1;
    const t = LEAN[g.stitch[i]] ?? 0;
    const up = [0, 1, 2].map((x) => f.up[3 * i + x] + t * f.along[3 * i + x]);
    m.set(
      f.along[3 * i] * s, up[0], f.out[3 * i], positions[3 * i],
      f.along[3 * i + 1] * s, up[1], f.out[3 * i + 1], positions[3 * i + 1],
      f.along[3 * i + 2] * s, up[2], f.out[3 * i + 2], positions[3 * i + 2],
      0, 0, 0, 1,
    );
    meshes[k].setMatrixAt(j, m);
  }));

  // The beads: room for every star there is, drawn as many as there are.
  const beadGeometry = new THREE.IcosahedronGeometry(1, 2);
  const beadMaterial = new THREE.MeshPhysicalMaterial({
    roughness: 0.12, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.06,
  });
  const MAX_BEADS = 6000;
  const beadMesh = new THREE.InstancedMesh(beadGeometry, beadMaterial, MAX_BEADS);
  beadMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BEADS * 3), 3);
  beadMesh.count = 0;
  group.add(beadMesh);
  const toneColours = BEAD_TONES.map((t) => new THREE.Color(t.colour));

  const nightColour = new THREE.Color(), milkyColour = new THREE.Color();
  const own = new THREE.Color();
  const colour = (yarn: Uint8Array, night: string, milky: string, colours?: Float32Array) => {
    nightColour.set(night);
    milkyColour.set(milky);
    const of = (i: number) => (colours ? own.setRGB(colours[3 * i], colours[3 * i + 1], colours[3 * i + 2], THREE.SRGBColorSpace) : yarn[i] ? milkyColour : nightColour);
    instances.forEach((list, k) => {
      const sc = meshes[k].instanceColor!.array as Float32Array;
      list.forEach((i, j) => {
        const c = of(i);
        sc[3 * j] = c.r; sc[3 * j + 1] = c.g; sc[3 * j + 2] = c.b;
      });
      meshes[k].instanceColor!.needsUpdate = true;
    });
    const shade = 0.62;
    for (let k = 0; k < backOwner.length; k++) {
      const c = of(backOwner[k]);
      backColours[3 * k] = c.r * shade; backColours[3 * k + 1] = c.g * shade; backColours[3 * k + 2] = c.b * shade;
    }
    back.attributes.color.needsUpdate = true;
  };

  const beads = (list: Bead[]) => {
    const count = Math.min(list.length, MAX_BEADS);
    const bc = beadMesh.instanceColor!.array as Float32Array;
    for (let k = 0; k < count; k++) {
      const { stitch: i, size, tone } = list[k];
      const r = BEAD_SIZES[size].radiusCm;
      const lift = 0.1 + r * 0.85;
      m.makeScale(r, r, r);
      m.setPosition(
        positions[3 * i] + f.out[3 * i] * lift,
        positions[3 * i + 1] + f.out[3 * i + 1] * lift,
        positions[3 * i + 2] + f.out[3 * i + 2] * lift,
      );
      beadMesh.setMatrixAt(k, m);
      const c = toneColours[tone];
      bc[3 * k] = c.r; bc[3 * k + 1] = c.g; bc[3 * k + 2] = c.b;
    }
    beadMesh.count = count;
    beadMesh.instanceMatrix.needsUpdate = true;
    beadMesh.instanceColor!.needsUpdate = true;
  };

  // Chain stitch: a link of thread every few millimetres along each line, lying on the knitting.
  const linkGeometry = new THREE.SphereGeometry(1, 10, 6);
  const linkMaterial = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.08 });
  const MAX_LINKS = 30000;
  const links = new THREE.InstancedMesh(linkGeometry, linkMaterial, MAX_LINKS);
  links.count = 0;
  group.add(links);
  const LINK = 0.4;
  const embroidery = (stretches: Stretch[], thread: string) => {
    linkMaterial.color.set(thread);
    let count = 0;
    const t = new THREE.Vector3(), nrm = new THREE.Vector3(), side = new THREE.Vector3(), p = new THREE.Vector3();
    for (const stretch of stretches) {
      // The straight line from end to end, lying just off the knitting.
      const line = straighten(stretch.stitches, positions, f.out, 0.2);
      const pts = stretch.stitches.map((s, k) => [
        line[3 * k], line[3 * k + 1], line[3 * k + 2], f.out[3 * s], f.out[3 * s + 1], f.out[3 * s + 2],
      ]);
      // Along it, a link at a time.
      let at = LINK / 2;
      for (let k = 0; k + 1 < pts.length && count < MAX_LINKS; k++) {
        const [a, b] = [pts[k], pts[k + 1]];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        if (length < 1e-6) continue;
        while (at < length && count < MAX_LINKS) {
          const u = at / length;
          p.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
          t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
          nrm.set(a[3] + (b[3] - a[3]) * u, a[4] + (b[4] - a[4]) * u, a[5] + (b[5] - a[5]) * u);
          nrm.addScaledVector(t, -nrm.dot(t)).normalize();
          side.crossVectors(nrm, t);
          const [l, w, h] = [LINK * 0.62, 0.11, 0.07];
          m.set(
            t.x * l, side.x * w, nrm.x * h, p.x,
            t.y * l, side.y * w, nrm.y * h, p.y,
            t.z * l, side.z * w, nrm.z * h, p.z,
            0, 0, 0, 1,
          );
          links.setMatrixAt(count++, m);
          at += LINK;
        }
        at -= length;
      }
    }
    links.count = count;
    links.instanceMatrix.needsUpdate = true;
  };

  const pick = (ray: THREE.Raycaster) => {
    for (const mesh of meshes) mesh.computeBoundingSphere();
    const hit = ray.intersectObjects(meshes, false)[0];
    if (!hit || hit.instanceId === undefined) return -1;
    return instances[meshes.findIndex((mesh) => mesh === hit.object)][hit.instanceId] ?? -1;
  };

  const ringGeometry = new THREE.TorusGeometry(0.75 * Math.max(g.stitchCm, g.rowCm), 0.09, 8, 32);
  const ringMaterial = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  const ring = new THREE.Mesh(ringGeometry, ringMaterial);
  ring.visible = false;
  group.add(ring);
  const mark = (s: number) => {
    ring.visible = s >= 0;
    if (s < 0) return;
    const o = new THREE.Vector3(f.out[3 * s], f.out[3 * s + 1], f.out[3 * s + 2]);
    ring.position.set(positions[3 * s], positions[3 * s + 1], positions[3 * s + 2]).addScaledVector(o, 0.25);
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), o);
  };

  const dispose = () => {
    ringGeometry.dispose(); ringMaterial.dispose();
    back.dispose(); backMaterial.dispose(); vGeometry.dispose(); pGeometry.dispose(); vMaterial.dispose(); beadGeometry.dispose(); beadMaterial.dispose();
    linkGeometry.dispose(); linkMaterial.dispose();
    stitches.dispose(); purls.dispose(); beadMesh.dispose(); links.dispose();
  };
  return { group, colour, beads, embroidery, pick, mark, dispose };
};
