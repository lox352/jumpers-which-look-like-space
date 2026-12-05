import { Construction, Garment } from "../garment/garment";
import { roundWhere } from "../pattern/sweatshop";
import { Design } from "../state";
import { presets } from "../sky/rotation";

/* The yokes and the ways of casting the sky on, as the designer and a jumper's pages name them. */

export const YOKES: { id: Construction; name: string; note: string }[] = [
  { id: "round", name: "Round", note: "Increases spread round the whole yoke in a few rounds: the sky runs on unbroken over the shoulders." },
  { id: "fitted", name: "Fitted", note: "A round yoke shaped to the body: increases go where the shoulders need the room, the same either side." },
  { id: "raglan", name: "Raglan", note: "Four lines of two stitches from the neck to the underarms, a marker in each, increases either side." },
];

export const PROJECTIONS = [
  { id: "radial" as const, name: "From the chest", note: "Each stitch shows the sky in its direction from the middle of the chest, as if the wearer stood in it." },
  { id: "even" as const, name: "Evenly spread", note: "Equal areas of knitting, as it hangs, hold equal areas of sky, as nearly as they can while each patch keeps its shape. Each sleeve shows the sky beside it, carried on from the side of the body, so a star near the side can be on the body and the sleeve." },
  { id: "conformal" as const, name: "Conformal", note: "The knitting laid onto the sky keeping its shapes as it hangs, so a constellation looks as it does in the sky, only larger or smaller. Each round is close to a line of latitude, as on a hat. Each sleeve shows the sky beside it, carried on from the side of the body at the same scale, so a star near the side can be on the body and the sleeve." },
];

export const DIRECTIONS = [
  {
    id: "down" as const,
    name: "From the top down",
    note: "Cast on at the neck and knitted down in one piece: the yoke, then the body to the hem, then each sleeve picked up round its armhole and knitted to the cuff. It can be tried on as it grows.",
  },
  {
    id: "up" as const,
    name: "From the bottom up",
    note: "Each sleeve knitted from its cuff and the body from its hem, then all three joined onto one needle and the yoke knitted up to the neck; the underarms are grafted shut at the end. The same jumper, stitch for stitch, its stitches' Vs pointing down rather than up.",
  },
];

export const SLEEVES = [
  { id: "folded" as const, name: "Folded, no seam", note: "Each sleeve's sky runs out round the outside of the arm and folds back under it, mirrored: no edge anywhere, only two creases where the sky turns back, and each sleeve shows half as much different sky, twice over." },
  { id: "seam" as const, name: "A seam under the arm", note: "Each sleeve's sky runs once round the arm, all of it different, and meets itself down the inside of the arm, where the rounds begin: a seam, the sky either side of it far apart, out of sight with the arm down." },
];

/** Where a design's sky came from, in words. */
export const skyWords = (d: Design) => {
  if (d.source) {
    const when = d.source.when.replace("T", " at ");
    return `${d.source.label ? `Over ${d.source.label}` : `Over ${d.source.latitude.toFixed(2)}, ${d.source.longitude.toFixed(2)}`}, ${when}`;
  }
  const preset = presets.find((p) => p.matrix.every((v, k) => Math.abs(v - d.rotation[k]) < 1e-3));
  return preset ? preset.name : "Turned by hand";
};

export const defaultName = (d: Design, chestCm: number) =>
  d.source?.label ? `The sky over ${d.source.label.split(",")[0]}` : `${YOKES.find((y) => y.id === d.construction)!.name} yoke, ${chestCm}cm`;

/** Where the knitting has got to, in words: the round of the next stitch, as the chart names it. */
export const whereWords = (g: Garment, progress: number) => {
  if (progress <= 0) return "Not started";
  if (progress >= g.count) return "Knitted";
  return roundWhere(g, progress) ?? "Started";
};

/** How much is knitted, as a percentage: to a tenth while it is under ten. */
export const knittedShare = (progress: number, count: number) => {
  const share = Math.min(100, (progress / count) * 100);
  return share < 10 ? `${Math.floor(share * 10) / 10}%` : `${Math.floor(share)}%`;
};
