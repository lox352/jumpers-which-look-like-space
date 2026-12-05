import { beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { Kind, constructions, knit } from "../garment/garment";
import { defaultGauge, sizeById, sizes } from "../garment/sizes";
import { chartSky } from "../sky/chart";
import { embroider } from "../sky/embroidery";
import { outermost, prepare, radial } from "../sky/projection";
import { presets } from "../sky/rotation";
import { freeze, pack, unpack } from "./pack";
import { fingerprintOf, fromLink, getProject, keepLinked, linkOf, listProjects, loadKnitting, removeProject, startProject, updateProject } from "./projects";

/*
 * A jumper once started: its knitting written down and read back the same,
 * kept in the browser, carried whole in its link; and every jumper's
 * stitches as they are, so that a change to how the site makes them -
 * which would leave every started jumper's chart on the wrong stitches -
 * cannot go unnoticed.
 */

const store = new Map<string, string>();
vi.stubGlobal("window", {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
});

const index = existsSync("public/shapes/index.json") ? JSON.parse(readFileSync("public/shapes/index.json", "utf8")) : {};
const garment = knit("round", sizeById("106"), defaultGauge, { wrist: index["round-106"]?.wrist });
const directions = radial(garment, garment.position);
const projection = prepare(directions, { shows: outermost(garment, garment.position, directions) });
const options = { rotation: presets[0].matrix, mirrored: true, magnitudeLimit: 4.5, milkyWay: "halftone" as const, outline: 1 };
const sky = chartSky(garment, projection.directions, projection.beads, options);
const lines = embroider(garment, garment.position, projection.beads, options.rotation, options.mirrored);
const frozen = freeze(garment, sky.yarn, sky.beads, lines, projection.directions, options.rotation, options.mirrored);

describe("a jumper's knitting, written down", () => {
  it("reads back exactly as it was", () => {
    const back = unpack(pack(frozen));
    expect(Array.from(back.yarn)).toEqual(Array.from(sky.yarn));
    const beads = [...sky.beads].sort((a, b) => a.stitch - b.stitch);
    expect(back.beads.map((b) => [b.stitch, b.size, b.tone])).toEqual(beads.map((b) => [b.stitch, b.size, b.tone]));
    back.beads.forEach((b, k) => {
      expect(b.star.magnitude).toBeCloseTo(beads[k].star.magnitude, 2);
      expect(Math.acos(Math.min(1, b.star.x * beads[k].star.x + b.star.y * beads[k].star.y + b.star.z * beads[k].star.z))).toBeLessThan(0.002);
    });
    expect(back.embroidery.stretches).toEqual(lines.stretches);
    expect(back.embroidery.figures).toBe(lines.figures);
    expect(back.embroidery.lengthCm).toBeCloseTo(lines.lengthCm, 1);
    expect(Array.from(back.sky)).toEqual(Array.from(frozen.sky));
    expect(back.names).toEqual(frozen.names);
  });

  it("says which constellation each stitch looks out at, and none for the ribs", () => {
    const looked = new Set(Array.from(frozen.sky).filter((k) => k >= 0));
    expect(looked.size).toBeGreaterThan(30);
    for (let s = 0; s < garment.count; s++) if (garment.kind[s] === Kind.Rib) expect(frozen.sky[s]).toBe(-1);
  });

  it("is small enough to keep many of, and to send as a link", () => {
    const text = pack(frozen);
    // A halftone Milky Way, the most runs of yarn, with stars to 4.5 and their figures: some tens of kilobytes.
    expect(text.length).toBeLessThan(60_000);
  });
});

describe("your jumpers", () => {
  beforeEach(() => store.clear());

  it("are kept, the latest first, with their knitting, and changed only in what may change", () => {
    const a = startProject({ name: "First", design: "yoke=round&size=106", garment, knitting: frozen });
    const b = startProject({ name: "  ", design: "yoke=round&size=106", garment, knitting: frozen, progress: 40 });
    expect(listProjects().map((p) => p.id)).toEqual([b.id, a.id]);
    expect(b.name).toBe("My jumper");
    expect(b.progress).toBe(40);
    expect(a.fingerprint).toBe(fingerprintOf(garment));
    expect(Array.from(loadKnitting(a.id)!.yarn)).toEqual(Array.from(sky.yarn));
    updateProject(a.id, { progress: 1234, at: "Yoke, round 9" });
    expect(getProject(a.id)).toMatchObject({ progress: 1234, at: "Yoke, round 9", name: "First" });
    removeProject(b.id);
    expect(listProjects().map((p) => p.id)).toEqual([a.id]);
    expect(loadKnitting(b.id)).toBeUndefined();
  });

  it("go whole into a link, and come back from it", () => {
    const a = startProject({ name: "Over Orkney", design: "yoke=fitted&size=106", garment, knitting: frozen, progress: 2000 });
    const link = linkOf(a)!;
    expect(link.startsWith("keep=")).toBe(true);
    store.clear();
    const linked = fromLink(link.slice("keep=".length))!;
    expect(linked.project).toMatchObject({ id: a.id, name: "Over Orkney", progress: 2000, fingerprint: a.fingerprint });
    keepLinked(linked);
    expect(getProject(a.id)?.progress).toBe(2000);
    expect(Array.from(loadKnitting(a.id)!.yarn)).toEqual(Array.from(sky.yarn));
    // Cut short on the way, it is not taken.
    expect(fromLink(link.slice("keep=".length, -40))).toBeUndefined();
  });
});

describe("every jumper's stitches", () => {
  it("are as they were: a started jumper's chart is written down by stitch", () => {
    const prints: Record<string, string> = {};
    for (const c of constructions) {
      for (const s of sizes) {
        const wrist = index[`${c}-${s.id}`]?.wrist;
        prints[`${c}-${s.id}`] = fingerprintOf(knit(c, s, defaultGauge, { wrist }));
        // And without the body's wrist, which only aims the sleeves.
        expect(fingerprintOf(knit(c, s, defaultGauge))).toBe(prints[`${c}-${s.id}`]);
        // Raised at the back of the neck by short rows, as every jumper started since is.
        prints[`${c}-${s.id}-raised`] = fingerprintOf(knit(c, s, defaultGauge, { wrist, backNeck: "raised" }));
        // And knitted from the bottom up: the same stitches, knitted in another order.
        prints[`${c}-${s.id}-raised-up`] = fingerprintOf(knit(c, s, defaultGauge, { wrist, backNeck: "raised", direction: "up" }));
      }
      prints[`${c}-106-24x32`] = fingerprintOf(knit(c, sizeById("106"), { stitches: 24, rows: 32 }));
      prints[`${c}-86-36x44`] = fingerprintOf(knit(c, sizeById("86"), { stitches: 36, rows: 44 }));
    }
    // If this fails, the site has changed how it makes a jumper's stitches: every jumper started before would no
    // longer line up with its chart. Make the change for new jumpers only, and keep the old way for the old ones.
    expect(prints).toMatchSnapshot();
  }, 120_000);
});
