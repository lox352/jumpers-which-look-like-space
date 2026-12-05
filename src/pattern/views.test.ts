import { describe, expect, it } from "vitest";
import { constructions, knit } from "../garment/garment";
import { sizes } from "../garment/sizes";
import { type Stitch, isFabric, isMakeOne, isStep, worksInto } from "../sweatshop/pattern/Stitch";
import { boundOff } from "../sweatshop/pattern/kinds";
import { holdRegions } from "../sweatshop/reading/holds";
import { type ChartView, chartViews, viewFollowedAt } from "../sweatshop/reading/views";
import { knittingOf } from "./sweatshop";

/*
 * The chart being knitted shows only what is on the needles, everything it
 * was knitted out of and everything to be knitted out of it: stitches put on
 * hold leave it, and held stitches come onto it only as they are taken up
 * again. Worked out here afresh, by playing the knitting through a stitch at
 * a time, and held against the views at every place a knitter can stop.
 */

/** What a stitch is knitted out of: what it is worked into. */
const below = (stitches: Stitch[], id: number) => worksInto(stitches[id]).filter((one) => isFabric(stitches[one]));

/**
 * What is on the needles and on hold as the knitting is played through, a
 * step at a time: each stitch made takes the place of those it is worked
 * into, a hold slips one onto its holder, taking a holder up puts all of its
 * back, and a graft fastens off one from each of two.
 */
function* played(stitches: Stitch[]) {
  const live = new Set<number>();
  const held = new Map<string, Set<number>>();
  for (const stitch of stitches) {
    if (stitch.type === "hold") {
      const one = stitch.links[0];
      live.delete(one);
      const holder = stitch.holder ?? "";
      if (!held.has(holder)) held.set(holder, new Set());
      held.get(holder)!.add(one);
    } else if (stitch.type === "resume") {
      for (const one of held.get(stitch.holder ?? "") ?? []) live.add(one);
      held.delete(stitch.holder ?? "");
    } else if (stitch.type === "graft") {
      for (const one of worksInto(stitch)) for (const waiting of held.values()) waiting.delete(one);
    } else if (isFabric(stitch)) {
      for (const one of worksInto(stitch)) live.delete(one);
      if (!boundOff(stitch.type)) live.add(stitch.id);
    }
    yield { progress: stitch.id, live, held: [...held.values()].flatMap((one) => [...one]) };
  }
}

/** Live stitches, all they were knitted out of, and all knitted out of them: through a make-one's bar, but not into a pick-up. */
const closure = (stitches: Stitch[], live: Iterable<number>): Set<number> => {
  const out = new Set(live);
  const waiting = [...out];
  while (waiting.length > 0) {
    for (const one of below(stitches, waiting.pop()!)) {
      if (out.has(one)) continue;
      out.add(one);
      waiting.push(one);
    }
  }
  const after = new Set(live);
  const first = Math.min(...after);
  for (let id = first + 1; id < stitches.length; id++) {
    const stitch = stitches[id];
    if (!isFabric(stitch) || stitch.type === "pickUp" || stitch.type === "pickUpPurl") continue;
    const beside = isMakeOne(stitch) ? stitch.links[stitch.links.length - 1] : undefined;
    if ((beside !== undefined && after.has(beside)) || worksInto(stitch).some((one) => after.has(one))) after.add(id);
  }
  after.forEach((id) => out.add(id));
  return out;
};

/** Where a knitter can stop: after a stitch, or after a run of steps the panel says as one, such as a run of stitches slipped onto one holder. */
const atRest = (stitches: Stitch[], progress: number) => {
  const here = stitches[progress];
  const next = stitches[progress + 1];
  return !isStep(here) || !next || next.type !== here.type || next.holder !== here.holder;
};

describe.each([["from the neck down", "down"], ["from the hem up", "up"]] as const)("knitted %s", (_, direction) => {
  describe.each(constructions)("the %s yoke's chart", (construction) => {
    const k = knittingOf(knit(construction, sizes[2], undefined, { backNeck: "raised", direction }));
    const { stitches, holds } = k.built;
    const views = chartViews(k.built, k.pieces);
    const viewAt = (progress: number): ChartView => views[viewFollowedAt(views, k.built, progress)];

    it("shows every stitch on the needles and none on hold, wherever the knitter stops", () => {
      // Gathered, and checked once: a hundred thousand expectations are slow.
      const wrong: string[] = [];
      let checked = 0;
      for (const { progress, live, held } of played(stitches)) {
        if (!atRest(stitches, progress)) continue;
        const changing = isStep(stitches[progress]) || isStep(stitches[progress + 1] ?? stitches[progress]);
        if (!changing && progress % 47 !== 0) continue;
        const view = viewAt(progress);
        for (const id of live) if (!view.members.has(id)) wrong.push(`live stitch ${id} not on ${view.id} at ${progress}`);
        // A graft's view shows the stitches it fastens off, back on the needles to be grafted.
        if (view.kind !== "graft") for (const id of held) if (view.members.has(id)) wrong.push(`held stitch ${id} on ${view.id} at ${progress}`);
        checked++;
      }
      expect(wrong.slice(0, 10)).toEqual([]);
      expect(checked).toBeGreaterThan(1000);
    });

    it("shows, after each hold or joining, what is on the needles, what it was knitted out of and what is to be knitted out of it", () => {
      // From the neck down a sleeve begun from its held stitches picks up round its underarm too: its view is the sleeve's.
      const changes = new Set(
        stitches
          .filter((stitch, id) => (stitch.type === "hold" || (direction === "up" && stitch.type === "resume")) && atRest(stitches, id))
          .map((stitch) => stitch.id),
      );
      let staged = 0;
      for (const { progress, live } of played(stitches)) {
        if (!changes.has(progress) || live.size === 0) continue;
        // Once the stitches cast on in its place are on the needles too.
        let done = progress;
        while (stitches[done + 1] && (stitches[done + 1].type === "castOn" || stitches[done + 1].type === "marker")) done++;
        const castOn = stitches.slice(progress + 1, done + 1).filter(isFabric).map((stitch) => stitch.id);
        const view = viewAt(progress);
        const expected = closure(stitches, [...live, ...castOn]);
        expect([...view.members].filter((id) => !expected.has(id)), `${view.id}: more than that`).toEqual([]);
        expect([...expected].filter((id) => !view.members.has(id)), `${view.id}: less than that`).toEqual([]);
        staged++;
      }
      expect(staged).toBeGreaterThan(0);
    });

    it("crosshatches what is to be knitted from held stitches, not the held stitches", () => {
      for (const region of holdRegions(stitches, holds)) {
        for (const id of region.stitches) expect(region.toKnit.has(id)).toBe(false);
        expect(region.toKnit.size).toBe(region.region.size - region.stitches.length);
      }
    });
  });
});
