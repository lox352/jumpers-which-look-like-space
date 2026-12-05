import { Garment, Twin, ofTwins, twinned } from "../garment/garment";
import { Bead, SkyChart } from "./chart";
import { Embroidery } from "./embroidery";

/*
 * The sky carried over from a jumper knitted from the top down to the same
 * jumper knitted from the bottom up (see garment's bottomUp). Everything
 * about the sky is worked out on the one from the top down, the jumper the
 * rest of the site knows - laid on the shape it settles to on a body - and
 * each stitch here takes its twin's: its yarn, its bead, its place on the
 * embroidery. The same jumper, the same colours on the same stitches,
 * whichever way it is knitted.
 *
 * Knitted the other way, the few make-ones of the yoke's first round from
 * the top down are never made. Anything of theirs goes to the stitch beside
 * each that stands half over it: a bead there, if that stitch has none
 * already, and the embroidery passing over it.
 */

const heres = new WeakMap<Twin, Int32Array>();

/** Each stitch from the top down's stitch here: its twin, or for one never made, the stitch beside it. */
export const hereOf = (twin: Twin): Int32Array => {
  let out = heres.get(twin);
  if (!out) {
    out = twin.here.slice();
    for (const [s, t] of twin.over) if (out[t] < 0) out[t] = s;
    heres.set(twin, out);
  }
  return out;
};

/** The sky's yarns and beads, on the stitches here. A bead whose stitch here already has one, a brighter star's, is left out, as on one stitch. */
export const carrySky = (g: Garment, sky: SkyChart): SkyChart => {
  if (!g.twin) return sky;
  const here = hereOf(g.twin);
  const yarn = ofTwins(g, sky.yarn, (n) => new Uint8Array(n));
  // The beads come brightest first: the first on a stitch keeps it.
  const taken = new Map<number, Bead>();
  let hidden = sky.hidden;
  for (const bead of sky.beads) {
    const s = here[bead.stitch];
    if (s < 0 || taken.has(s)) {
      hidden++;
      continue;
    }
    taken.set(s, { ...bead, stitch: s });
  }
  return { yarn, beads: [...taken.values()], lost: sky.lost, hidden };
};

/** The embroidery's lines, over the stitches here. */
export const carryEmbroidery = (g: Garment, e: Embroidery): Embroidery => {
  if (!g.twin) return e;
  const here = hereOf(g.twin);
  const stretches = e.stretches
    .map((stretch) => {
      const stitches: number[] = [];
      for (const t of stretch.stitches) {
        const s = here[t];
        if (s >= 0 && s !== stitches[stitches.length - 1]) stitches.push(s);
      }
      return { ...stretch, stitches };
    })
    .filter((stretch) => stretch.stitches.length > 1);
  return { ...e, stretches };
};

/** Three numbers a stitch - a direction, a colour - here. */
export const carryThrees = (g: Garment, values: Float32Array): Float32Array => (g.twin ? twinned(g.twin, values) : values);

/** A stitch here's twin from the top down: the stitch to ask about the sky. */
export const twinOf = (g: Garment, s: number) => (g.twin && s >= 0 ? g.twin.of[s] : s);
