import { describe, expect, it } from "vitest";
import { Stitch as Code, Piece, constructions, knit } from "../garment/garment";
import { sizes } from "../garment/sizes";
import { isFabric, isMakeOne, isStep, worksInto } from "../sweatshop/pattern/Stitch";
import { kinds } from "../sweatshop/pattern/kinds";
import { countedAt, seamLayout, viewChart } from "../sweatshop/reading/counted";
import { holdRegions, onHoldAt } from "../sweatshop/reading/holds";
import { rowName } from "../sweatshop/reading/layout";
import { markerRoutes } from "../sweatshop/reading/marker-routes";
import { currentRun, positionOf, roundNames } from "../sweatshop/reading/progress";
import { spansOf } from "../sweatshop/reading/spans";
import { castOnPartWay } from "../sweatshop/reading/stitch-key";
import { type ChartView, chartViews, viewFollowedAt } from "../sweatshop/reading/views";
import { numberedRows } from "../sweatshop/ui/chart/chart-scene";
import { SWEATSHOP_PATTERN, SWEATSHOP_PIECES, inYarns, knittingOf, oursKnitted, progressOf, roundWhere, stitchWhere } from "./sweatshop";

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

describe("the jumper knitted from the bottom up", () => {
  for (const [construction, backNeck] of constructions.flatMap((c) => [[c, "level"], [c, "raised"]] as const)) {
    const g = knit(construction, sizes[2], undefined, { backNeck, direction: "up" });
    const k = knittingOf(g);
    const { stitches, rounds, holds, roundPieces } = k.built;
    const pattern = k.pattern as never;
    const held = (holder: string) => holds.find((h) => h.holder === holder)!;
    const joining = rounds[roundPieces.indexOf("yoke")];

    it(`gives each of our stitches its own, in the order they are worked (${construction}, ${backNeck})`, () => {
      let wrong = 0;
      let previous = 0;
      for (let w = 0; w < g.count; w++) {
        const s = k.order[w];
        if (g.worked[s] !== w || !(k.ids[s] > previous) || k.ours[k.ids[s]] !== s) wrong++;
        previous = k.ids[s];
      }
      stitches.forEach((stitch, id) => {
        if (stitch.id !== id || stitch.links.some((link) => !(link >= 0 && link < id))) wrong++;
      });
      expect(wrong).toBe(0);
      expect(k.built.bottomUp).toBe(true);
    });

    it(`works every loop once, but the bound-off ones, and holds some on the way (${construction}, ${backNeck})`, () => {
      const worked = new Map<number, number>();
      for (const stitch of stitches) {
        if (stitch.type === "hold") continue;
        for (const below of worksInto(stitch)) worked.set(below, (worked.get(below) ?? 0) + 1);
      }
      const wrong = stitches.filter((stitch) => isFabric(stitch) && (worked.get(stitch.id) ?? 0) !== (kinds[stitch.type].finishes ? 0 : 1));
      expect(wrong.map((stitch) => `${stitch.id} ${stitch.type}`)).toEqual([]);
    });

    it(`casts on each cuff and the hem, joins each in the round and marks its start (${construction}, ${backNeck})`, () => {
      expect([...new Set(roundPieces)]).toEqual(["sleeve-right", "sleeve-left", "body", "yoke"]);
      expect(stitches.filter((s) => s.type === "join")).toHaveLength(3);
      for (const piece of ["sleeve-right", "sleeve-left", "body"]) {
        const castOn = rounds[roundPieces.indexOf(piece)];
        expect(castOn.every((id) => stitches[id].type === "castOn")).toBe(true);
        const after = castOn[castOn.length - 1];
        expect(stitches[after + 1].type).toBe("join");
        expect(stitches[after + 2]).toMatchObject({ type: "marker" });
        // A cast-on of its own, not one part way round another piece's.
        expect(castOnPartWay(castOn[0], (id) => stitches[id])).toBe(false);
      }
      // Nothing cast on at an underarm, nor picked up out of one: the underarms are grafted.
      expect(stitches.filter((s) => s.type === "pickUp" || (s.type === "castOn" && castOnPartWay(s.id, (id) => stitches[id])))).toHaveLength(0);
    });

    it(`holds each sleeve's top and underarm, and the body's underarms in the joining round (${construction}, ${backNeck})`, () => {
      expect(holds.map((h) => h.holder).sort()).toEqual([
        "body-left-underarm", "body-right-underarm", "sleeve-left", "sleeve-left-underarm", "sleeve-right", "sleeve-right-underarm",
      ]);
      const joiningAt = joining[0];
      for (const side of ["left", "right"]) {
        const top = held(`sleeve-${side}`), sleeve = held(`sleeve-${side}-underarm`), body = held(`body-${side}-underarm`);
        // Held as the sleeve ends, before the body is begun; taken up in the joining round.
        expect(top.heldAt).toBeLessThan(joiningAt);
        expect(stitches[top.resumedAt!]).toMatchObject({ type: "resume", holder: `sleeve-${side}`, count: top.stitches.length });
        expect(top.resumedAt!).toBeGreaterThan(joiningAt);
        expect(top.resumedAt!).toBeLessThan(joining[joining.length - 1]);
        // The underarms, the sleeve's held either side of the start of its round, wait to be grafted.
        expect(sleeve.parts.length).toBeGreaterThanOrEqual(1);
        expect(sleeve.stitches.length).toBe(body.stitches.length);
        expect(body.heldAt).toBeGreaterThan(joiningAt);
        expect(stitches[sleeve.resumedAt!].type).toBe("graft");
        expect(body.resumedAt).toBe(sleeve.resumedAt);
        // The sleeve's stitches are all held, top and underarm: its last round.
        const last = rounds[roundPieces.lastIndexOf(`sleeve-${side}`)];
        expect(new Set([...top.stitches, ...sleeve.stitches])).toEqual(new Set(last));
      }
      expect(holdRegions(stitches, holds).every((r) => r.region.size > 0)).toBe(true);
    });

    it(`knits each sleeve's top into the joining round in the order it was held (${construction}, ${backNeck})`, () => {
      for (const side of ["left", "right"]) {
        const top = held(`sleeve-${side}`);
        const order = new Map(top.stitches.map((id, n) => [id, n]));
        const knitted = joining.flatMap((id) => worksInto(stitches[id])).filter((below) => order.has(below)).map((below) => order.get(below)!);
        expect(knitted.length).toBeGreaterThan(0);
        expect(knitted).toEqual([...knitted].sort((a, b) => a - b));
        // Every held stitch knitted, a decrease taking two.
        expect(new Set(knitted).size).toBe(top.stitches.length);
      }
    });

    it(`grafts each underarm, the body's to the sleeve's, after the neck is bound off (${construction}, ${backNeck})`, () => {
      const grafts = stitches.filter((s) => s.type === "graft");
      const neck = rounds[rounds.length - 1];
      expect(neck.every((id) => stitches[id].type === "bindOff" || stitches[id].type === "bindOffPurl")).toBe(true);
      expect(grafts.every((s) => s.id > neck[neck.length - 1])).toBe(true);
      expect(grafts[grafts.length - 1].id).toBe(k.last);
      for (const side of ["left", "right"]) {
        const body = new Set(held(`body-${side}-underarm`).stitches), sleeve = new Set(held(`sleeve-${side}-underarm`).stitches);
        const pairs = grafts.filter((s) => s.holder === `sleeve-${side}-underarm`);
        expect(pairs).toHaveLength(body.size);
        expect(pairs.every((s) => body.has(s.links[0]) && sleeve.has(s.links[1]))).toBe(true);
      }
      // Said and done as one run each.
      expect(spansOf(stitches).filter((span) => span.type === "graft").map((span) => span.end - span.start)).toEqual(
        ["left", "right"].map((side) => held(`body-${side}-underarm`).stitches.length),
      );
    });

    it(`says where you are and what to do at each step (${construction}, ${backNeck})`, () => {
      const at = (progress: number) => positionOf(stitches, progress, countedAt(pattern, k.built, progress).index);
      expect(at(0)).toMatchObject({ round: 1, row: 1, piece: { label: "Right sleeve" } });
      const under = held("sleeve-right-underarm");
      const first = at(under.parts[0].at - under.parts[0].stitches.length);
      expect(first.holdNext).toMatchObject({ holder: "sleeve-right-underarm", count: under.parts[0].stitches.length });
      const top = held("sleeve-left");
      const resume = at(top.resumedAt! - 1);
      expect(resume.resumeNext).toMatchObject({ holder: "sleeve-left", count: top.stitches.length });
      expect(resume.piece?.label).toBe("Yoke");
      // The yoke counts on from the body, whose cast-on is its round 1.
      const bodyRounds = roundPieces.filter((piece) => piece === "body").length;
      expect(resume.row).toBe(bodyRounds + 1);
      const graft = at(held("sleeve-left-underarm").resumedAt! - 1);
      expect(graft.graftNext).toMatchObject({ holder: "sleeve-left-underarm", count: held("body-left-underarm").stitches.length });
      expect(at(k.last).finished).toBe(true);
      // Each in the pattern's own words: the holds, the joins and the grafts.
      const said = [...k.said.keys()].map((id) => stitches[id].type).sort();
      // A run of holds for each part of each holder.
      const runs = holds.reduce((n, h) => n + h.parts.length, 0);
      expect(said).toEqual(["graft", "graft", ...Array(runs).fill("hold"), "resume", "resume"]);
      expect(k.said.get(top.resumedAt!)?.heading).toBe("Join the left sleeve");
    });

    it(`names its rounds by each piece's own count (${construction}, ${backNeck})`, () => {
      const names = roundNames(countedAt(pattern, k.built, 0).index);
      expect(names[0]).toMatch(/^Right sleeve, /);
      expect(names[roundPieces.indexOf("body") + 1]).toBe("Body, round 2");
      const bodyRounds = roundPieces.filter((piece) => piece === "body").length;
      expect(names[roundPieces.indexOf("yoke")]).toBe(`Yoke, round ${bodyRounds + 1}`);
    });

    /*
     * A view of the chart, by hand: the stitches on the needles that make it,
     * everything they were worked out of and everything worked out of them -
     * into one of them, or made beside one.
     */
    const lineageOf = (generator: number[]): Set<number> => {
      const found = new Set(generator);
      const down = [...generator];
      while (down.length > 0) {
        for (const below of worksInto(stitches[down.pop()!])) {
          if (!isFabric(stitches[below]) || found.has(below)) continue;
          found.add(below);
          down.push(below);
        }
      }
      const up = new Set(generator);
      for (const stitch of stitches) {
        if (!isFabric(stitch) || up.has(stitch.id)) continue;
        const from = isMakeOne(stitch) ? [stitch.links[stitch.links.length - 1]] : worksInto(stitch);
        if (from.some((id) => up.has(id))) up.add(stitch.id);
      }
      for (const id of up) found.add(id);
      return found;
    };
    const views = chartViews(k.built, k.pieces);
    const followed = (progress: number) => views[viewFollowedAt(views, k.built, progress)];

    it(`makes each view of its chart from what is on the needles as they change (${construction}, ${backNeck})`, () => {
      // A tab for each piece as it is begun, the yoke once the sleeves are joined to the body, and each underarm as it is grafted.
      const tabs = views.filter((view) => !view.stageOf);
      expect(tabs.map((view) => view.label)).toEqual(["Right sleeve", "Left sleeve", "Body", "Yoke", "Left underarm", "Right underarm"]);
      // The rest are stages on the way to one, as stitches go on hold or are joined a lot at a time, and shown under its tab.
      for (const stage of views.filter((view) => view.stageOf)) expect(tabs.find((tab) => tab.id === stage.stageOf)?.label).toBe(stage.label);
      // Each exactly what is on the needles, where it came from and where it goes.
      for (const view of views) expect(view.members).toEqual(lineageOf(view.generator));
      expect(followed(held("sleeve-left").heldAt + 10).label).toBe("Body");
      expect(followed(k.last).id).toBe(`graft-${stitches[k.last].holder}`);
      const { view: counted } = countedAt(pattern, k.built, 0);
      for (const view of views) {
        const { layout } = viewChart(k.built, counted, view);
        const fabric = [...view.members].filter((id) => isFabric(stitches[id]));
        expect(fabric.every((id) => layout.cells.has(id))).toBe(true);
        // Each chart begins at the cast-on below it, its first row round 1 of the piece begun with it.
        expect(Math.min(...[...layout.cells.values()].map((cell) => cell.row))).toBe(1);
        if (view.kind === "piece") expect(layout.names?.[1]).toBe(1);
      }
      // The yoke's is the whole sweater but its underarms, whose own views have them.
      const yoke = tabs.find((view) => view.label === "Yoke")!;
      const underarms = holds.filter((h) => h.holder.endsWith("-underarm")).flatMap((h) => h.stitches);
      expect(underarms.filter((id) => yoke.members.has(id))).toEqual([]);
      const covered = new Set([yoke, ...tabs.filter((view) => view.kind === "graft")].flatMap((view) => [...view.members]));
      expect(stitches.filter((s) => isFabric(s) && !covered.has(s.id))).toHaveLength(0);
    });

    it(`never shows stitches on hold in the chart you knit from, nor a sleeve till it is joined (${construction}, ${backNeck})`, () => {
      const regions = holdRegions(stitches, holds);
      const shown: string[] = [];
      const grown = new Set<number>();
      let was = "";
      for (let progress = 0; progress <= k.last; progress++) {
        const view = followed(progress);
        const onHold = onHoldAt(regions, progress);
        // Checked as either changes.
        const now = `${view.id} ${onHold.map((region) => region.heldAt).join()}`;
        if (now === was) continue;
        was = now;
        for (const region of onHold) {
          for (const id of region.stitches) if (view.members.has(id)) shown.push(`${view.id} shows ${region.holder}'s ${id} at ${progress}`);
          for (const id of region.region) if (view.members.has(id) && !region.stitches.includes(id)) grown.add(id);
        }
      }
      expect(shown).toEqual([]);
      // What is to be knitted from them only where it is to be knitted from yours as well: in a fitted yoke, a decrease taking one of each.
      expect([...grown].every((id) => stitches[id].piece === "yoke")).toBe(true);
      if (construction !== "fitted") expect(grown.size).toBe(0);
      for (const side of ["left", "right"]) {
        const top = held(`sleeve-${side}`);
        const sleeve = (view: ChartView) => stitches.filter((s) => s.piece === `sleeve-${side}` && view.members.has(s.id)).length;
        expect(sleeve(followed(top.resumedAt! - 1))).toBe(0);
        expect(top.stitches.every((id) => followed(top.resumedAt!).members.has(id))).toBe(true);
        // A sleeve's underarm goes on hold a part at a time, either side of where its rounds begin, each from its own step.
        const parts = regions.filter((region) => region.holder === `sleeve-${side}-underarm`);
        expect(parts.map((part) => part.heldAt)).toEqual(held(`sleeve-${side}-underarm`).parts.map((part) => part.at));
        expect(parts.every((part) => part.takenUp === "grafted")).toBe(true);
        expect(regions.find((region) => region.holder === `sleeve-${side}`)?.takenUp).toBe("joined");
      }
    });

    it(`grafts each underarm in a view of its own, the sleeve's side turned round over the body's, head to head (${construction}, ${backNeck})`, () => {
      const { view: counted } = countedAt(pattern, k.built, 0);
      for (const side of ["Left", "Right"]) {
        const holder = `sleeve-${side.toLowerCase()}-underarm`;
        const view = views.find((one) => one.kind === "graft" && one.holder === holder)!;
        expect(view.label).toBe(`${side} underarm`);
        // Pair by pair, the body's and the sleeve's it is grafted to.
        const pairs = stitches.filter((s) => s.type === "graft" && s.holder === holder).map(worksInto);
        expect(view.generator).toEqual(pairs.flat());
        expect(followed(pairs.length > 0 ? stitches.find((s) => s.type === "graft" && s.holder === holder)!.id - 1 : 0).id).toBe(view.id);
        // Each of the sleeve's held stitches straight over the body's it is grafted to, in the row over theirs, where the chart turns round.
        const { layout } = viewChart(k.built, counted, view);
        const at = (id: number) => layout.cells.get(id)!;
        const row = at(pairs[0][0]).row;
        expect(layout.turnedAbove).toBe(row);
        for (const [body, sleeve] of pairs) {
          expect(at(body).row).toBe(row);
          expect([at(sleeve).row, at(sleeve).column]).toEqual([row + 1, at(body).column]);
        }
        // Both rows numbered where they meet: the body's round and the sleeve's grafted together.
        expect(numberedRows(layout)).toEqual(expect.arrayContaining([row, row + 1]));
        // Every stitch in a place of its own, the sleeve's over the turn, each under what it was knitted out of; every row called by its round.
        const taken = new Set<string>();
        for (const id of view.members) {
          const cell = at(id);
          const key = `${cell.row}:${cell.column}`;
          expect(taken.has(key), `stitch ${id} at ${key}`).toBe(false);
          taken.add(key);
          const turned = view.turned!.has(id);
          expect(cell.row > row, `stitch ${id}`).toBe(turned);
          expect(rowName(layout, cell.row)).toBe(layout.numbers![cell.round - 1]);
          for (const below of worksInto(stitches[id])) {
            if (!view.members.has(below)) continue;
            if (turned) expect(at(below).row, `stitch ${id} under ${below}`).toBeGreaterThan(cell.row);
            else expect(at(below).row, `stitch ${id} over ${below}`).toBeLessThan(cell.row);
          }
        }
      }
    });

    it(`lays the whole out with every stitch in a place of its own (${construction}, ${backNeck})`, () => {
      const layout = seamLayout(k.built);
      const places = new Set<string>();
      let clashes = 0;
      layout.cells.forEach((cell) => {
        const key = `${cell.row}:${Math.round(cell.column * 2)}`;
        if (places.has(key)) clashes++;
        places.add(key);
      });
      expect(clashes).toBe(0);
      expect(stitches.filter((s) => isFabric(s) && !layout.cells.has(s.id))).toHaveLength(0);
      // The joining round's row is named on from the body's last.
      const bodyRounds = roundPieces.filter((piece) => piece === "body").length;
      const row = layout.cells.get(joining[0])!.row;
      expect(layout.names?.[row]).toBe(bodyRounds + 1);
      expect(layout.names?.[row - 1]).toBe(bodyRounds);
    });

    it(`lays each underarm out as the joining round comes to it: the body's, then the sleeve's, then the sleeve's top (${construction}, ${backNeck})`, () => {
      const layout = seamLayout(k.built);
      // Read from the right, as the chart is: a column further on round is a larger one.
      const column = (id: number) => layout.cells.get(id)!.column;
      const bodyLast = rounds[roundPieces.lastIndexOf("body")];
      for (const side of ["left", "right"]) {
        const body = held(`body-${side}-underarm`).stitches;
        const columns = body.map(column), top = held(`sleeve-${side}`).stitches.map(column);
        const under = held(`sleeve-${side}-underarm`).stitches.map(column);
        // Straight after the stitches it follows round the body, and before anything of the sleeve's.
        expect(Math.min(...columns)).toBe(column(bodyLast[bodyLast.indexOf(body[0]) - 1]) + 1);
        expect(Math.max(...columns)).toBe(Math.min(...columns) + body.length - 1);
        expect(Math.max(...columns)).toBeLessThan(Math.min(...under, ...top));
      }
    });
  }

  it("ends each marker no step takes off with the last round it is in: bound off, or put on hold", () => {
    for (const direction of ["down", "up"] as const) {
      const k = knittingOf(knit("round", sizes[2], undefined, { backNeck: "raised", direction }));
      const { stitches, rounds } = k.built;
      const routes = markerRoutes(k.built).filter((route) => route.off === undefined);
      expect(routes.length).toBeGreaterThanOrEqual(3);
      for (const route of routes) {
        const last = rounds.find((round) => round[0] === route.rounds[route.rounds.length - 1].start)!;
        expect(route.ends).toBe(last[last.length - 1]);
        expect(kinds[stitches[route.ends!].type].finishes || stitches[route.ends! + 1]?.type === "hold").toBe(true);
      }
    }
  });

  it("places a raglan's four markers in the joining round and takes them off in the yoke's last round", () => {
    const g = knit("raglan", sizes[2], undefined, { direction: "up" });
    const k = knittingOf(g);
    const { rounds, roundPieces } = k.built;
    const routes = markerRoutes(k.built).filter((r) => r.marker.includes("raglan"));
    expect(routes).toHaveLength(4);
    const joining = rounds[roundPieces.indexOf("yoke")];
    for (const route of routes) {
      expect(route.placed).toBeGreaterThan(joining[0]);
      expect(route.placed).toBeLessThan(joining[joining.length - 1]);
      expect(route.off).toBeDefined();
      expect(route.rounds.length).toBeGreaterThan(10);
    }
  });
});

describe("where a stitch is, in the chart's words", () => {
  const firstOf = (g: ReturnType<typeof knit>, piece: number) => g.rounds.find((r) => r.piece === piece)!;
  const roundsOf = (g: ReturnType<typeof knit>, ...pieces: number[]) => g.rounds.filter((r) => pieces.includes(r.piece)).length;

  it("counts from the top down from the neck's cast-on, the body and sleeves on from the yoke", () => {
    const g = knit("round", sizes[3], undefined, { backNeck: "raised" });
    // The cast-on is the chart's first round.
    expect(stitchWhere(g, firstOf(g, Piece.Neck).start)).toMatch(/^Yoke, round 2, stitch \d+$/);
    const yoke = 1 + roundsOf(g, Piece.Neck, Piece.Yoke);
    expect(roundWhere(g, firstOf(g, Piece.Body).start)).toBe(`Body, round ${yoke + 1}`);
    expect(roundWhere(g, firstOf(g, Piece.SleeveLeft).start)).toBe(`Left sleeve, round ${yoke + 1}`);
  });

  it("counts from the bottom up each piece from its own cast-on, and the yoke on from the body", () => {
    const g = knit("round", sizes[3], undefined, { backNeck: "raised", direction: "up" });
    expect(roundWhere(g, firstOf(g, Piece.CuffRight).start)).toBe("Right sleeve, round 2");
    expect(roundWhere(g, firstOf(g, Piece.SleeveRight).start)).toBe(`Right sleeve, round ${2 + roundsOf(g, Piece.CuffRight)}`);
    expect(roundWhere(g, firstOf(g, Piece.Hem).start)).toBe("Body, round 2");
    const body = 1 + roundsOf(g, Piece.Hem, Piece.Body);
    // The joining round, and the neckband after the yoke and its short rows.
    expect(roundWhere(g, firstOf(g, Piece.Yoke).start)).toBe(`Yoke, round ${body + 1}`);
    expect(roundWhere(g, firstOf(g, Piece.Neck).start)).toBe(`Yoke, round ${body + roundsOf(g, Piece.Yoke) + 1}`);
    // Each stitch of a round its own place along it.
    const r = firstOf(g, Piece.Body);
    const places = Array.from({ length: r.length }, (_, i) => Number(stitchWhere(g, r.start + i)!.split("stitch ")[1]));
    expect(new Set(places).size).toBe(r.length);
    expect(Math.min(...places)).toBe(1);
    expect(Math.max(...places)).toBe(r.length);
  });
});
