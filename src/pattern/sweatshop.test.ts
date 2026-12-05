import { describe, expect, it } from "vitest";
import { Stitch as Code, Piece, constructions, knit } from "../garment/garment";
import { sizes } from "../garment/sizes";
import { isStep, worksInto } from "../sweatshop/pattern/Stitch";
import { countedAt } from "../sweatshop/reading/counted";
import { holdRegions } from "../sweatshop/reading/holds";
import { markerRoutes } from "../sweatshop/reading/marker-routes";
import { currentRun, positionOf } from "../sweatshop/reading/progress";
import { chartViews, viewFollowedAt } from "../sweatshop/reading/views";
import { SWEATSHOP_PATTERN, SWEATSHOP_PIECES, inYarns, knittingOf, oursKnitted, progressOf } from "./sweatshop";

const pattern = SWEATSHOP_PATTERN as never;

describe("the jumper as Sweat Shop knits it", () => {
  for (const [construction, backNeck] of constructions.flatMap((c) => [[c, "level"], [c, "raised"]] as const)) {
    const g = knit(construction, sizes[2], undefined, { backNeck });
    const k = knittingOf(g);
    const { stitches, rounds, holds } = k.built;
    const stitchesOf = (piece: number) => g.rounds.filter((r) => r.piece === piece);

    it(`gives each of our stitches its own, in the order they are worked, and back (${construction}, ${backNeck})`, () => {
      // Counted, and checked once: eighty thousand expectations are slow.
      let wrong = 0;
      let previous = 0;
      for (let w = 0; w < g.count; w++) {
        const s = k.order[w];
        if (g.worked[s] !== w || !(k.ids[s] > previous) || k.ours[k.ids[s]] !== s) wrong++;
        previous = k.ids[s];
      }
      stitches.forEach((stitch, id) => {
        if (stitch.id !== id || stitch.links.some((link) => !(link < id))) wrong++;
      });
      expect(wrong).toBe(0);
      expect(k.last).toBe(stitches.length - 1);
    });

    it(`works each stitch into the one it was knitted into (${construction}, ${backNeck})`, () => {
      let checked = 0;
      for (let s = 0; s < g.count; s += 17) {
        // Made from no stitch below: a make-one from the bar, a pick-up from the edge.
        if (g.into[s] < 0 || [Code.M1L, Code.M1R, Code.PickUp, Code.CastOn].includes(g.stitch[s] as never)) continue;
        expect(worksInto(stitches[k.ids[s]])[0]).toBe(k.ids[g.into[s]]);
        checked++;
      }
      expect(checked).toBeGreaterThan(100);
    });

    it(`casts on, joins in the round and places a marker for its start (${construction}, ${backNeck})`, () => {
      const join = stitches.findIndex((s) => s.type === "join");
      expect(stitches.slice(1, join).every((s) => s.type === "castOn")).toBe(true);
      expect(join - 1).toBe(g.rounds[0].length);
      expect(stitches[join + 1]).toMatchObject({ type: "marker", marker: "the start of the round" });
      expect(stitches.filter((s) => s.type === "join")).toHaveLength(1);
    });

    it(`changes needles between the rib and the rest (${construction}, ${backNeck})`, () => {
      // From the neckband to the yoke, the yoke to the hem, and each sleeve to its cuff.
      expect(stitches.filter((s) => s.type === "needles")).toHaveLength(4);
    });

    it(`puts each sleeve's stitches on hold in the dividing round, and takes them up again (${construction}, ${backNeck})`, () => {
      expect(holds.map((h) => h.holder).sort()).toEqual(["sleeve-left", "sleeve-right"]);
      for (const held of holds) {
        const sleeve = stitchesOf(held.holder === "sleeve-right" ? Piece.SleeveRight : Piece.SleeveLeft)[0];
        // The sleeve's first round picks up the underarm, then works the held stitches.
        expect(held.stitches.length + (held.edge?.length ?? 0)).toBe(sleeve.length);
        expect(stitches[held.heldAt]).toMatchObject({ type: "hold", holder: held.holder });
        expect(stitches[held.heldAt - held.stitches.length + 1]).toMatchObject({ type: "hold", holder: held.holder });
        expect(stitches[held.resumedAt!]).toMatchObject({ type: "resume", holder: held.holder });
        expect(held.resumedAt!).toBeGreaterThan(held.heldAt);
      }
      expect(holdRegions(stitches, holds).every((r) => r.region.size > 0)).toBe(true);
    });

    it(`binds off the hem and both cuffs (${construction}, ${backNeck})`, () => {
      const ends = rounds.filter((round) => round.every((id) => stitches[id].type === "bindOff" || stitches[id].type === "bindOffPurl"));
      expect(ends).toHaveLength(3);
      expect(ends.at(-1)!.at(-1)).toBe(k.last);
    });

    it(`says what to do at each step: the join, the hold, the resume (${construction}, ${backNeck})`, () => {
      const { index } = countedAt(pattern, k.built, 0);
      const join = stitches.findIndex((s) => s.type === "join");
      expect(positionOf(stitches, join - 1, index).joinNext).toBeTruthy();
      const held = holds[0];
      // The stitches go on hold a step each, the last of them its heldAt.
      const at = positionOf(stitches, held.heldAt - held.stitches.length, index);
      expect(at.holdNext).toMatchObject({ holder: held.holder, count: held.stitches.length });
      const resume = positionOf(stitches, held.resumedAt! - 1, countedAt(pattern, k.built, held.resumedAt! - 1).index);
      expect(resume.resumeNext).toMatchObject({ holder: held.holder, count: held.stitches.length });
      expect(positionOf(stitches, k.last, index).finished).toBe(true);
    });

    it(`has a view of its chart for the yoke, the body and each sleeve (${construction}, ${backNeck})`, () => {
      const views = chartViews(k.built, SWEATSHOP_PIECES).filter((v) => !v.stageOf);
      expect(views.map((v) => v.label)).toEqual(["From the neck", "Body", "Right sleeve", "Left sleeve"]);
      // Knitting a sleeve, the chart is that sleeve's.
      const right = holds.find((h) => h.holder === "sleeve-right")!;
      const all = chartViews(k.built, SWEATSHOP_PIECES);
      expect(all[viewFollowedAt(all, k.built, right.resumedAt! + 5)].label).toBe("Right sleeve");
    });
  }

  it("raises the back of the neck with German short rows, turned at each end", () => {
    const g = knit("raglan", sizes[2], undefined, { backNeck: "raised" });
    const k = knittingOf(g);
    const { stitches, roundKinds } = k.built;
    expect(roundKinds.filter((kind) => kind !== "round")).toEqual(["right", "wrong", "right", "wrong", "right", "wrong", "right"]);
    expect(stitches.filter((s) => s.type === "turn")).toHaveLength(6);
    // A wrong-side row is purled back the other way, and looks from the right side like the knitting round it.
    const wrongRow = k.built.rounds[roundKinds.indexOf("wrong")];
    expect(wrongRow.every((id) => stitches[id].type === "p1" && stitches[id].wrongSide)).toBe(true);
    const placesOf = (id: number) => g.fraction[k.ours[id]];
    expect(placesOf(wrongRow[0])).toBeGreaterThan(placesOf(wrongRow[wrongRow.length - 1]));
    expect(k.built.roundLabels.filter((l) => /short row \d/.test(l))).toHaveLength(6);
  });

  it("places a raglan's four markers in the yoke and takes them off in the dividing round", () => {
    const g = knit("raglan", sizes[2]);
    const k = knittingOf(g);
    const routes = markerRoutes(k.built).filter((r) => r.marker.includes("raglan"));
    expect(routes).toHaveLength(4);
    const dividing = k.built.holds[0].heldAt;
    for (const route of routes) {
      expect(route.off).toBeDefined();
      expect(Math.abs(route.off! - dividing)).toBeLessThan(g.rounds.find((r) => r.piece === Piece.Body)!.length);
    }
  });

  it("changes only the yarns for a new sky, and catches long floats", () => {
    const g = knit("round", sizes[1]);
    const k = knittingOf(g);
    const yarn = new Uint8Array(g.count).map((_, s) => (s % 20 < 2 ? 1 : 0));
    const dyed = inYarns(k, yarn);
    expect(dyed[k.ids[1]].slot).toBe("B");
    expect(dyed[k.ids[4]].slot).toBe("A");
    expect(dyed[k.ids[4]].links).toBe(k.built.stitches[k.ids[4]].links);
    expect(dyed.some((s) => s.catch)).toBe(true);
  });

  it("counts progress both ways: steps and all, and stitches knitted", () => {
    const g = knit("round", sizes[1]);
    const k = knittingOf(g);
    for (const n of [0, 1, 500, g.count - 1, g.count]) expect(oursKnitted(k, progressOf(k, n))).toBe(n);
    expect(progressOf(k, g.count)).toBe(k.last);
    // A step after a stitch counts no stitch more.
    const hold = k.built.holds[0].heldAt;
    expect(oursKnitted(k, hold)).toBe(oursKnitted(k, hold - 1));
    expect(isStep(k.built.stitches[hold])).toBe(true);
  });

  it("works a stitch alone where it says to: a bead's", () => {
    const g = knit("round", sizes[1]);
    const k = knittingOf(g);
    const stitches = inYarns(k, new Uint8Array(g.count));
    const { index } = countedAt(pattern, k.built, 0);
    // Well into the yoke, a plain round in one yarn.
    const yoke = g.rounds.find((r) => r.piece === Piece.Yoke && r.length > 100)!;
    const from = k.ids[yoke.start + 10] - 1;
    const plain = currentRun(stitches, from, index)!;
    expect(plain.length).toBeGreaterThan(5);
    const alone = new Set([k.ids[yoke.start + 13]]);
    expect(currentRun(stitches, from, { ...index, alone })!.length).toBe(3);
    expect(currentRun(stitches, from + 3, { ...index, alone })!.length).toBe(1);
  });
});
