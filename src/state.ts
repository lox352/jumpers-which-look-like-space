import { BackNeck, Construction, Direction, constructions } from "./garment/garment";
import { Gauge, defaultGauge, gaugeAllowed, sizes } from "./garment/sizes";
import { MilkyWayStyle } from "./sky/chart";
import { ProjectionKind, UnderArms } from "./sky/projection";
import { BEARINGS, Pose } from "./place/orient";
import { Matrix, decode, encode, presetById } from "./sky/rotation";

/*
 * Everything a design is, kept in the address so that a design can be sent
 * to someone as a link, and in this browser so that it is there next time.
 */

/** A sky chosen as it was over a place at a moment: the turn of the sky follows from it. */
export interface SkySource {
  latitude: number;
  longitude: number;
  /** The clock time there, as YYYY-MM-DDTHH:MM. */
  when: string;
  /** Whose clock, where a place is on a boundary between zones. */
  zone?: string;
  /** Degrees from north through east: which way the chest faced, or the head pointed. */
  bearing: number;
  pose: Pose;
  /** What the place is called, if it was found by name. */
  label?: string;
}

export interface Design {
  construction: Construction;
  size: string;
  /**
   * The back of the neck raised by short rows, or level. Every new design is
   * raised; a jumper started before short rows came, whose design says
   * nothing, stays level, stitch for stitch (see projects.ts).
   */
  backNeck: BackNeck;
  /**
   * Which way it is knitted: from the neck down, or from the hem and the
   * cuffs up. The same jumper either way, the same stitches in the same
   * colours; only the order they are knitted in differs, and so its chart and
   * its steps. A design that says nothing is knitted from the top.
   */
  direction: Direction;
  /** The tension, stitches and rounds to 10cm. */
  gauge: Gauge;
  projection: ProjectionKind;
  /** Whether the side of the body under each arm takes the stars it shares with the sleeve over it. */
  underArms: UnderArms;
  /** Evenly spread or conformal: whether each sleeve's sky folds back under the arm, or is cut there, a seam down the inside of the arm. */
  sleeves: Sleeves;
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
  /** A debugging aid: a marked, coloured sphere in the sky's place, to see how the sky is laid on the jumper. */
  testSphere: boolean;
  /** Where the sky's turn came from, if from a place and a moment. */
  source?: SkySource;
}

export type Sleeves = "folded" | "seam";

/**
 * A new design: what the site opens on with nothing in its address, and what
 * Reset to defaults goes back to. A raglan knitted from the bottom up, with
 * Polaris at the neck and the constellations embroidered.
 */
export const defaultDesign: Design = {
  construction: "raglan",
  size: "96",
  backNeck: "raised",
  direction: "up",
  gauge: defaultGauge,
  projection: "conformal",
  underArms: "both",
  sleeves: "seam",
  rotation: presetById("polaris")!.matrix,
  mirrored: true,
  magnitudeLimit: 5,
  milkyWay: "solid",
  outline: 1,
  night: "#1c2140",
  milky: "#4b1f6e",
  embroidery: true,
  thread: "#c9d3ea",
  testSphere: false,
};

/**
 * What an address means by leaving a setting out, whatever a new design
 * starts from. An address says only where a design differs from these, as it
 * always has: so a link written before the defaults changed, and every
 * jumper kept with one, still means what it did. Knitted from the top, at
 * the standard tension, the sky folded under the sleeves and beaded under
 * the arms, mirrored, nothing embroidered.
 */
const unsaid: Pick<Design, "direction" | "gauge" | "underArms" | "sleeves" | "mirrored" | "embroidery" | "testSphere"> = {
  direction: "down",
  gauge: defaultGauge,
  underArms: "both",
  sleeves: "folded",
  mirrored: true,
  embroidery: false,
  testSphere: false,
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
  p.set("neck", d.backNeck);
  if (d.direction !== unsaid.direction) p.set("knit", d.direction);
  if (d.gauge.stitches !== unsaid.gauge.stitches || d.gauge.rows !== unsaid.gauge.rows) p.set("gauge", `${d.gauge.stitches}x${d.gauge.rows}`);
  p.set("cast", d.projection);
  if (d.underArms !== unsaid.underArms) p.set("arms", d.underArms);
  if (d.sleeves !== unsaid.sleeves) p.set("sleeves", d.sleeves);
  p.set("sky", encode(d.rotation));
  if (d.mirrored !== unsaid.mirrored) p.set("mirror", "0");
  p.set("mag", String(d.magnitudeLimit));
  p.set("mw", d.milkyWay);
  p.set("edge", String(d.outline));
  p.set("night", d.night.slice(1));
  p.set("milky", d.milky.slice(1));
  if (d.embroidery !== unsaid.embroidery) {
    p.set("lines", "1");
    p.set("thread", d.thread.slice(1));
  }
  if (d.testSphere !== unsaid.testSphere) p.set("test", "1");
  if (d.source) {
    const s = d.source;
    p.set("place", `${s.latitude},${s.longitude}`);
    p.set("when", s.when);
    if (s.zone) p.set("tz", s.zone);
    p.set("face", String(s.bearing));
    if (s.pose === "lying") p.set("pose", "lying");
    if (s.label) p.set("name", s.label);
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
  const neck = p.get("neck");
  if (neck === "level" || neck === "raised") out.backNeck = neck;
  const knitted = p.get("knit");
  if (knitted === "up" || knitted === "down") out.direction = knitted;
  const [stitches, rows] = (p.get("gauge") ?? "").split("x").map(Number);
  if (gaugeAllowed({ stitches, rows })) out.gauge = { stitches, rows };
  const cast = p.get("cast");
  if (cast === "radial" || cast === "even" || cast === "conformal") out.projection = cast;
  // "sleeve" is what the one-bead choice was first called.
  if (p.get("arms") === "once" || p.get("arms") === "sleeve") out.underArms = "once";
  if (p.get("sleeves") === "seam") out.sleeves = "seam";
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
  if (p.get("test") === "1") out.testSphere = true;
  const place = (p.get("place") ?? "").split(",").map(Number);
  const when = p.get("when");
  const face = Number(p.get("face") ?? 180);
  if (
    place.length === 2 && Math.abs(place[0]) <= 90 && Math.abs(place[1]) <= 180 && place.every(Number.isFinite) &&
    when && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when)
  ) {
    out.source = {
      latitude: place[0],
      longitude: place[1],
      when,
      zone: p.get("tz") || undefined,
      bearing: BEARINGS.some((b) => b.degrees === face) ? face : 180,
      pose: p.get("pose") === "lying" ? "lying" : "standing",
      label: p.get("name") || undefined,
    };
  }
  return out;
};

/**
 * The design an address says, what it leaves out as it always has (see
 * unsaid). One that says nothing of the back of the neck was written before
 * short rows came: a design to carry on with is raised, as every new one
 * is, but a jumper started then is level (`neck`).
 */
export const designAt = (address: string, neck: BackNeck = "raised"): Design => ({ ...defaultDesign, ...unsaid, backNeck: neck, ...fromAddress(address) });

/**
 * A design is kept in the address alone, so a link carries it and a page
 * opened without one starts from the defaults, as a first visit does.
 */
export const keep = (d: Design) => window.history.replaceState(null, "", `#${toAddress(d)}`);
