import { type Stitch, isFabric, worksInto } from "../pattern/Stitch";
import { kinds } from "../pattern/kinds";
import type { Held } from "../pattern/rounds";

/**
 * Stitches on hold, and everything that will be knitted from them.
 *
 * Putting stitches on hold is setting a region of the knitting aside: a run
 * of consecutive stitches goes onto waste yarn, and nothing that grows out of
 * them - every stitch knitted into them, and into those, at whatever remove -
 * can be knitted until they are taken up again. Where stitches were cast on
 * in their place, as at a sleeve's underarm, the piece that takes them up
 * picks up out of that edge as well, to go round with them, and what grows
 * out of those is set aside with them too. So a sleeve's region is its held
 * stitches, the stitches it picks up out of its underarm and all of their
 * descendants: the whole sleeve. The underarm cast-on itself is not - the
 * body is knitted on from it.
 *
 * A region is on hold from the step that holds it until the step that takes
 * it up again, whenever in the knitting that comes: nothing about it depends
 * on which piece is knitted first. Stitches held a part at a time - a
 * sleeve's underarm, either side of where its rounds begin - are a region a
 * part, each on hold from the step that holds it: until then they are on the
 * needles, and on the chart the knitting is on.
 *
 * The held stitches themselves are knitted, and only wait; what is to be
 * knitted from them is what the chart crosshatches, wherever a view shows
 * it. The chart being knitted shows only what is on the needles, where it
 * came from and where it goes (see views), so it is mostly the views looked
 * through that show it. On the chart being knitted there is only a stitch to
 * be knitted from a held stitch and a live one together, where a fitted
 * yoke's decreases take a sleeve's stitch in with the body's: it can no more
 * be knitted than the rest till the held stitch is taken up. An underarm
 * held to be grafted has nothing knitted from it: the graft fastens it off.
 */
export interface HoldRegion extends Held {
  /** The held stitches, those picked up to go with them, and every stitch knitted from them. */
  region: Set<number>;
  /** The region but for the held stitches: what is to be knitted from them. */
  toKnit: Set<number>;
  /**
   * What taking them up again does: begins the piece they are held for, as
   * a sleeve knitted from the top down is; joins them to the piece being
   * knitted, part way round it, as a sleeve is joined to the body from the
   * bottom up; or grafts them, as an underarm is.
   */
  takenUp: "begun" | "joined" | "grafted";
}

/** How held stitches are taken up again, by the step that does it: see HoldRegion.takenUp. */
const takenUpBy = (stitches: Stitch[], at: number | undefined): HoldRegion["takenUp"] => {
  if (at === undefined) return "begun";
  if (stitches[at]?.type === "graft") return "grafted";
  // Part way round the piece knitted before it, rather than to begin another.
  let before = at - 1;
  while (before > 0 && !isFabric(stitches[before])) before--;
  let after = at + 1;
  while (after < stitches.length && !isFabric(stitches[after])) after++;
  return stitches[before] && stitches[after] && stitches[before].piece === stitches[after].piece ? "joined" : "begun";
};

export const holdRegions = (stitches: Stitch[], holds: Held[]): HoldRegion[] =>
  holds.flatMap((held) => (held.parts?.length ? held.parts : [{ at: held.heldAt, stitches: held.stitches }]).map((part) => {
    const region = new Set(part.stitches);
    const edge = new Set(held.edge);
    const first = part.stitches.reduce((least, id) => Math.min(least, id), Infinity);
    // Stitches are in the order they are worked, so a stitch's parents always come before it.
    for (let id = first + 1; id < stitches.length; id++) {
      const stitch = stitches[id];
      // The steps that hold them are no part of what is held.
      if (!isFabric(stitch)) continue;
      if (stitch.type === "pickUp" && stitch.from !== undefined && edge.has(stitch.from)) {
        region.add(id);
        continue;
      }
      for (let link = 0; link < kinds[stitch.type].takes; link++) {
        if (region.has(stitch.links[link])) {
          region.add(id);
          break;
        }
      }
    }
    const toKnit = new Set(region);
    for (const id of part.stitches) toKnit.delete(id);
    return { ...held, stitches: part.stitches, parts: [part], heldAt: part.at, region, toKnit, takenUp: takenUpBy(stitches, held.resumedAt) };
  }));

/**
 * The regions on hold once the knitting has got as far as `progress`. A
 * graft takes its stitches up and grafts them at once, a pair a step, so
 * they come off hold as the knitting comes to it: they are what the chart
 * it is on then is of (see views' changesUp).
 */
export const onHoldAt = (regions: HoldRegion[], progress: number): HoldRegion[] =>
  regions.filter((region) => {
    if (region.heldAt > progress || region.resumedAt === undefined) return region.heldAt <= progress;
    return progress < region.resumedAt - (region.takenUp === "grafted" ? 1 : 0);
  });

const knitFrom = new WeakMap<Stitch[], Map<number, number>>();

/**
 * The stitch knitted into a stitch put on hold, once its piece takes it up:
 * the sleeve's first over it. While the stitch is the one to hold, that is
 * where the knitting is taken to be - as though the stitch to come were
 * knitted there now, and it is in hand twice: held, and then knitted.
 */
export const knittedFromHeld = (stitches: Stitch[], held: number): number | undefined => {
  let over = knitFrom.get(stitches);
  if (!over) {
    over = new Map();
    const waiting = new Set(stitches.filter((stitch) => stitch.type === "hold").flatMap(worksInto));
    for (const stitch of waiting.size > 0 ? stitches : []) {
      if (!isFabric(stitch)) continue;
      for (const below of worksInto(stitch)) if (waiting.has(below) && !over.has(below)) over.set(below, stitch.id);
    }
    knitFrom.set(stitches, over);
  }
  return over.get(held);
};
