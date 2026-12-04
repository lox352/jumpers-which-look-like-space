import { Construction, constructions } from "./garment/garment";
import { sizes } from "./garment/sizes";
import { MilkyWayStyle } from "./sky/chart";
import { ProjectionKind } from "./sky/projection";
import { Matrix, decode, encode, presets } from "./sky/rotation";

/*
 * Everything a design is, kept in the address so that a design can be sent
 * to someone as a link, and in this browser so that it is there next time.
 */

export interface Design {
  construction: Construction;
  size: string;
  projection: ProjectionKind;
  rotation: Matrix;
  mirrored: boolean;
  magnitudeLimit: number;
  milkyWay: MilkyWayStyle;
  outline: number;
  night: string;
  milky: string;
  /** Whether the constellations' figures are embroidered over the knitting, and in what. */
  embroidery: boolean;
  thread: string;
}

export const defaultDesign: Design = {
  construction: "round",
  size: "106",
  projection: "radial",
  rotation: presets[0].matrix,
  mirrored: true,
  magnitudeLimit: 4,
  milkyWay: "solid",
  outline: 1,
  night: "#1c2140",
  milky: "#4b1f6e",
  embroidery: false,
  thread: "#c9d3ea",
};

const colour = (text: string | null) => (text && /^[0-9a-f]{6}$/i.test(text) ? `#${text.toLowerCase()}` : undefined);
const within = (text: string | null, lo: number, hi: number) => {
  const v = Number(text);
  return text !== null && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined;
};

export const toAddress = (d: Design) => {
  const p = new URLSearchParams();
  p.set("yoke", d.construction);
  p.set("size", d.size);
  p.set("cast", d.projection);
  p.set("sky", encode(d.rotation));
  if (!d.mirrored) p.set("mirror", "0");
  p.set("mag", String(d.magnitudeLimit));
  p.set("mw", d.milkyWay);
  p.set("edge", String(d.outline));
  p.set("night", d.night.slice(1));
  p.set("milky", d.milky.slice(1));
  if (d.embroidery) {
    p.set("lines", "1");
    p.set("thread", d.thread.slice(1));
  }
  return p.toString();
};

export const fromAddress = (text: string): Partial<Design> => {
  const p = new URLSearchParams(text);
  const out: Partial<Design> = {};
  const yoke = p.get("yoke");
  if (yoke && (constructions as readonly string[]).includes(yoke)) out.construction = yoke as Construction;
  const size = p.get("size");
  if (size && sizes.some((s) => s.id === size)) out.size = size;
  const cast = p.get("cast");
  if (cast === "radial" || cast === "even") out.projection = cast;
  const sky = decode(p.get("sky"));
  if (sky) out.rotation = sky;
  if (p.get("mirror") === "0") out.mirrored = false;
  const mag = within(p.get("mag"), 1, 5.5);
  if (mag !== undefined) out.magnitudeLimit = mag;
  const mw = p.get("mw");
  if (mw === "solid" || mw === "halftone") out.milkyWay = mw;
  const edge = within(p.get("edge"), 1, 5);
  if (edge !== undefined) out.outline = Math.round(edge);
  const night = colour(p.get("night"));
  if (night) out.night = night;
  const milky = colour(p.get("milky"));
  if (milky) out.milky = milky;
  if (p.get("lines") === "1") out.embroidery = true;
  const thread = colour(p.get("thread"));
  if (thread) out.thread = thread;
  return out;
};

const STORE = "jumpers.design";

export const initialDesign = (): Design => {
  const hash = window.location.hash.slice(1);
  if (hash) return { ...defaultDesign, ...fromAddress(hash) };
  try {
    const saved = window.localStorage.getItem(STORE);
    if (saved) return { ...defaultDesign, ...fromAddress(saved) };
  } catch {
    // Private windows may refuse storage; the default will do.
  }
  return defaultDesign;
};

export const keep = (d: Design) => {
  const address = toAddress(d);
  window.history.replaceState(null, "", `#${address}`);
  try {
    window.localStorage.setItem(STORE, address);
  } catch {
    // As above.
  }
};
