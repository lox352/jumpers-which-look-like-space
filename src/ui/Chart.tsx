import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Garment } from "../garment/garment";
import { beadWords } from "../pattern/instructions";
import { knittingFor, inYarns } from "../pattern/sweatshop";
import { BEAD_SIZES, BEAD_TONES, Bead } from "../sky/chart";
import { Stretch } from "../sky/embroidery";
import SweatShopChart from "../sweatshop/ui/chart/Chart";
import ViewTabs from "../sweatshop/ui/chart/ViewTabs";
import { type ChartOverlay, defaultColours, laidOutPlaces, laidOutRows, paintRegion } from "../sweatshop/ui/chart/chart-painter";
import { sceneFor } from "../sweatshop/ui/chart/view-scene";
import { faceAfter, holdsIn, needleChangesIn } from "../sweatshop/ui/chart/chart-marks";
import KnittingPanel, { type StepWords } from "../sweatshop/ui/components/KnittingPanel";
import { KeySheet } from "../sweatshop/ui/components/KnitKey";
import Button from "../sweatshop/ui/components/ui/Button";
import { countedAt, viewChart } from "../sweatshop/reading/counted";
import { holdRegions as holdRegionsOf } from "../sweatshop/reading/holds";
import { makeOnesAtMarkers } from "../sweatshop/reading/marker-routes";
import { currentRun, positionOf, roundNames, roundWhats, totals, whereYouAre } from "../sweatshop/reading/progress";
import { keyEntryAt } from "../sweatshop/reading/stitch-key";
import { startOf } from "../sweatshop/reading/spans";
import type { Stitch } from "../sweatshop/pattern/Stitch";
import { type ChartView, chartViews, viewFollowedAt } from "../sweatshop/reading/views";
import type { Palette } from "../sweatshop/reading/palette";
import type { ChartLayout } from "../sweatshop/reading/layout";

/*
 * The chart a knitter knits from: Sweat Shop's chart page, brought over
 * whole (its src/ui/components/Project.tsx). The jumper is written out as
 * Sweat Shop's knitting is, every stitch and every step in the order it is
 * worked - the cast-on and the join, the markers placed and taken off, the
 * change of needles, the sleeves' stitches put on hold in the dividing round
 * and taken up again to begin each sleeve, the bind-offs: see
 * pattern/sweatshop.
 *
 * Its views, each its own chart, as tabs over it: from the neck down to the
 * dividing round, the body, and each sleeve, what is to be knitted from held
 * stitches crosshatched while they wait. While you knit, the chart follows you a stitch at a time,
 * and under it the knitting panel says what to do next, steps and all; while
 * you look around, a bar says where the knitting is, with the key.
 *
 * Laid over it, the jumper's own: the beads on their stitches, the
 * embroidery from star to star, and the test sphere's colours in place of
 * the yarns. A stitch with a bead is a run of its own in the panel, which
 * says how to put the bead on.
 */

interface Props {
  garment: Garment;
  yarn: Uint8Array;
  beads: Bead[];
  embroidery: Stretch[];
  /** The constellation a stitch looks out at, if any. */
  constellationOf?: (s: number) => string | undefined;
  night: string;
  milky: string;
  thread: string;
  /** In place of the yarns, a colour for each stitch: the test sphere. */
  colours?: string[];
  /**
   * How far the knitting has got, as Sweat Shop counts it: the last stitch
   * or step worked (see pattern/sweatshop's progressOf). Given with
   * onProgress, for a jumper being knitted.
   */
  progress?: number;
  /** Given the new progress, and where that is in words, as the chart names it: "Body, round 80, stitch 12". */
  onProgress?: (progress: number, where: string) => void;
  /** Whether to open on the knitting, a step at a time. */
  startOpen?: boolean;
  /** Not yet a jumper being knitted: what starting it does. */
  onStart?: () => void;
}

/** A bead's radius on the chart, as a share of a cell, by its size: the brightest stars the biggest. */
const BEAD_SHARE = [0.42, 0.34, 0.26];

/** How many taps back Undo goes: Sweat Shop's. */
const UNDO_LIMIT = 100;

/** How near the knitting is to a view of the chart, in stitches, for it to be laid out ahead: Sweat Shop's. */
const AHEAD_OF_VIEW = 600;

/**
 * How far apart on the chart two stitches next to each other along a stretch
 * can be, in cells, and still be the same piece's: a stretch steps up to
 * three stitches at a time on the jumper (see embroider), and moving from
 * the yoke onto a sleeve, or across the body's beginning of the round, is
 * tens of columns.
 */
const APART = 6;

/**
 * The embroidery as lines between the middles of stitches on the chart: each
 * stretch from one end to the other, but broken where it leaves the view, or
 * one piece's columns for another's.
 */
const embroideryPairs = (stretches: Stretch[], layout: ChartLayout, ids: Int32Array): ChartOverlay["lines"] & object => {
  const pairs: [number, number][] = [];
  let across = 0;
  let down = 0;
  for (const { stitches } of stretches) {
    let from = -1;
    let prev = -1;
    const close = (to: number) => {
      if (from >= 0 && to !== from) {
        const a = layout.cells.get(from)!;
        const b = layout.cells.get(to)!;
        pairs.push([from, to]);
        across = Math.max(across, Math.abs(a.column - b.column));
        down = Math.max(down, Math.abs(a.row - b.row));
      }
      from = -1;
    };
    for (const s of stitches) {
      const id = ids[s];
      const cell = layout.cells.get(id);
      if (!cell) { close(prev); prev = -1; continue; }
      const before = prev >= 0 ? layout.cells.get(prev) : undefined;
      if (from >= 0 && before && (Math.abs(before.row - cell.row) > APART || Math.abs(before.column - cell.column) > APART)) close(prev);
      if (from < 0) from = id;
      prev = id;
    }
    close(prev);
  }
  return { pairs, colour: "", across: Math.ceil(across) + 1, down: down + 1 };
};

/** "Under 1%", "3%": how far through, never rounded up to done. Sweat Shop's. */
const percentKnitted = (worked: number, percent: number) => `${worked > 0 && percent < 1 ? "Under 1" : Math.floor(percent)}%`;

/**
 * Under the chart while you look around it and are not knitting: where the
 * knitting is, the key, and the way back to the needles. Sweat Shop's.
 */
function LookBar({ percent, worked, where, finished, onKnit, onKey }: {
  percent: number; worked: number; where: string; finished: boolean; onKnit: () => void; onKey: () => void;
}) {
  return (
    <section className="stage-bar look-bar" aria-label="Your progress">
      <div className="stage-bar-text">
        <strong>{finished ? "Finished" : where}</strong>
        <span className="quiet">{finished ? "100%" : percentKnitted(worked, percent)} knitted</span>
      </div>
      <Button variant="quiet" onClick={onKey}>Key</Button>
      <Button variant="primary" onClick={onKnit}>{finished ? "See the last stitch" : worked > 0 ? "Keep knitting" : "Start knitting"}</Button>
    </section>
  );
}

export function Chart(props: Props) {
  const { garment: g, yarn, beads, embroidery, night, milky, thread, colours, constellationOf, onProgress, onStart } = props;
  const knittable = !!onProgress;
  const progress = props.progress ?? 0;
  const [knitting, setKnitting] = useState(() => knittable && !!props.startOpen);
  // Knitting, the chart and its steps are all there is: on a phone they fill the screen, and the page under them stays put.
  useEffect(() => {
    if (!knitting) return;
    document.documentElement.classList.add("knitting-open");
    return () => document.documentElement.classList.remove("knitting-open");
  }, [knitting]);

  // ---- the knitting, as Sweat Shop reads it: worked out once for the jumper; a new sky changes only its yarns.
  const base = useMemo(() => knittingFor(g), [g]);
  const built = base.built;
  const stitches = useMemo(() => inYarns(base, yarn), [base, yarn]);
  const { pattern, pieces, notes } = base;
  const { view: counted, index: countedIndex } = countedAt(pattern as never, built, progress);
  const beadAt = useMemo(() => new Map(beads.map((b) => [b.stitch, b])), [beads]);
  // Each bead's stitch a run of its own: see RoundIndex.alone.
  const alone = useMemo(() => new Set(beads.map((b) => base.ids[b.stitch])), [beads, base]);
  const index = useMemo(() => ({ ...countedIndex, alone }), [countedIndex, alone]);
  const holdRegions = useMemo(() => holdRegionsOf(built.stitches, built.holds), [built]);
  const views = useMemo(() => chartViews(built, pieces), [built, pieces]);
  const following = viewFollowedAt(views, built, progress);

  /*
   * Which of the chart's views it shows: the one the knitting is in while you
   * knit, and otherwise the one you pick. The tabs are the views of the
   * finished pattern; part way through the dividing round the knitting is on
   * a stage on the way to the next of them, and its tab is that view's.
   */
  const [chosenView, setChosenView] = useState<string>();
  useEffect(() => {
    if (knitting) setChosenView(undefined);
  }, [knitting]);
  const knittingIn = views[following];
  const finished = useMemo(() => views.filter((one) => !one.stageOf), [views]);
  const tabOf = (view?: ChartView) => view?.stageOf ?? view?.id;
  const chosen = !knitting ? views.find((one) => one.id === chosenView) : undefined;
  const shownView = chosen && chosen.id !== tabOf(knittingIn) ? chosen : knittingIn;
  const chart = shownView ? viewChart(built, counted, shownView) : { layout: counted.layout, markers: counted.markers };
  /*
   * From the bottom up, a view that begins part way up its chart opens where
   * it begins: the yoke's at the round joining the pieces, over all of them,
   * and an underarm's at the stitches held to be grafted, over their columns.
   */
  const startAt = shownView && built.bottomUp
    ? [shownView.begins, shownView.generator[0]].find((id) => (chart.layout.cells.get(id)?.row ?? 0) > 1)
    : undefined;
  const nextView = useMemo(
    () => (knitting ? views.filter((one) => one.begins > progress).sort((a, b) => a.begins - b.begins)[0] : undefined),
    [knitting, views, progress],
  );

  const names = useMemo(() => roundNames(index), [index]);
  const whats = useMemo(() => roundWhats(index), [index]);
  const makeOnes = useMemo(() => makeOnesAtMarkers({ stitches, knitting: built.knitting }), [stitches, built.knitting]);
  const counts = totals(index, progress);
  const position = positionOf(stitches, progress, index);
  const run = currentRun(stitches, progress, index);
  const face = faceAfter([], progress);
  const currentStitch = run ? keyEntryAt(stitches, run.startId, notes)?.id : undefined;

  /*
   * The view the knitting comes to next, laid out a moment ahead while it is
   * near, and its chart made: a sleeve put on hold takes the chart to what is
   * left on the needles, and laying that out in the tap is slow on a phone.
   */
  const ahead = nextView && nextView.begins - progress <= AHEAD_OF_VIEW ? nextView : undefined;
  useEffect(() => {
    if (!ahead) return;
    let timer = setTimeout(() => {
      const { layout, markers } = viewChart(built, counted, ahead);
      timer = setTimeout(() => {
        sceneFor(layout, { stitches, rounds: counted.rounds, face, markers, names, pieces, holdRegions });
      }, 50);
    }, 600);
    return () => clearTimeout(timer);
  }, [ahead, built, counted, stitches, face, names, pieces, holdRegions]);

  // ---- progress, and taking it back
  const [history, setHistory] = useState<number[]>([]);
  const latest = useRef(progress);
  latest.current = progress;
  const go = useCallback((to: number) => {
    latest.current = to;
    const at = positionOf(stitches, to, { ...countedAt(pattern as never, built, to).index, alone });
    onProgress?.(to, at.finished ? "Knitted" : to <= 0 ? "Not started" : at.stitchInRound > 0 ? `${whereYouAre(at)}, stitch ${at.stitchInRound}` : whereYouAre(at));
  }, [onProgress, stitches, built, alone, pattern]);
  const setProgress = useCallback((next: number) => {
    if (!onProgress) return;
    const from = latest.current;
    const to = Math.max(0, Math.min(base.last, next));
    if (to === from) return;
    go(to);
    setHistory((past) => [...past.slice(-(UNDO_LIMIT - 1)), from]);
  }, [onProgress, base.last, go]);
  const undo = useCallback(() => {
    const previous = history.at(-1);
    if (previous === undefined || !onProgress) return;
    go(previous);
    setHistory((past) => past.slice(0, -1));
  }, [history, onProgress, go]);

  /*
   * Opening or closing the knitting rearranges everything around the chart:
   * hold the chart where it is on screen rather than letting it jump, by its
   * top right corner. Sweat Shop's.
   */
  const held = useRef<{ right: number; top: number }>();
  const toggle = (open: boolean) => {
    const sheet = document.querySelector(".chart-sheets");
    if (sheet) {
      const box = sheet.getBoundingClientRect();
      held.current = { right: box.right, top: box.top };
    }
    setKnitting(open);
  };
  useLayoutEffect(() => {
    const was = held.current;
    held.current = undefined;
    const sheet = document.querySelector(".chart-sheets");
    const scroller = sheet?.closest<HTMLElement>(".chart-scroll");
    if (!was || !sheet || !scroller) return;
    const now = sheet.getBoundingClientRect();
    scroller.scrollTop += now.top - was.top;
    scroller.scrollLeft += now.right - was.right;
  }, [knitting]);

  // The full key, over the lower part of the screen.
  const [keyOpen, setKeyOpen] = useState(false);
  const closeKey = useCallback(() => setKeyOpen(false), []);
  useEffect(() => setKeyOpen(false), [knitting]);

  // ---- the jumper's own, over the chart
  const palette: Palette = useMemo(() => ({
    A: { name: "Night", hex: night, approximate: false },
    B: { name: "Milky Way", hex: milky, approximate: false },
  }), [night, milky]);
  const dots = useMemo(
    () => new Map(beads.map((b) => [base.ids[b.stitch], { fill: BEAD_TONES[b.tone].colour, size: BEAD_SHARE[b.size] ?? 0.3 }])),
    [beads, base],
  );
  const colour = useMemo(() => (colours ? (id: number) => (base.ours[id] >= 0 ? colours[base.ours[id]] : undefined) : undefined), [colours, base]);
  const overlay: ChartOverlay = useMemo(() => {
    const lines = embroideryPairs(embroidery, chart.layout, base.ids);
    return { colour: colour as ChartOverlay["colour"], dots, lines: lines.pairs.length > 0 ? { ...lines, colour: thread } : undefined };
  }, [embroidery, chart.layout, base, colour, dots, thread]);

  const pickerNote = useCallback((id: number) => {
    const s = base.ours[id];
    if (s === undefined || s < 0) return null;
    const sky = constellationOf?.(s);
    const bead = beadAt.get(s);
    if (!sky && !bead) return null;
    return (
      <div className="picker-sky">
        {bead && <p>A bead: {beadWords(bead)}.</p>}
        {sky && <p className="stitch-sky">In {sky}</p>}
      </div>
    );
  }, [base, beadAt, constellationOf]);

  const aloneNote = useCallback((id: number) => {
    const bead = beadAt.get(base.ours[id]);
    if (!bead) return undefined;
    return {
      said: `With a ${BEAD_TONES[bead.tone].name.toLowerCase()} bead`,
      how: `${beadWords(bead)}. Slide it onto the stitch with a fine crochet hook, put the stitch back on the left needle, and knit it.`,
    };
  }, [base, beadAt]);

  // A step in the pattern's own words, where it has any: from the bottom up, the holds, the joins and the grafts.
  const stepNote = useCallback(
    (step: Stitch): StepWords | undefined => base.said.get(startOf(built.stitches, step.id)),
    [base, built],
  );

  const download = () => {
    const cell = 12;
    const lines = embroideryPairs(embroidery, counted.layout, base.ids);
    const whole: ChartOverlay = { ...overlay, lines: lines.pairs.length > 0 ? { ...lines, colour: thread } : undefined };
    const { layout, scene } = sceneFor(counted.layout, { stitches, rounds: counted.rounds, face: "right", markers: counted.markers, names, pieces });
    const { left, width } = laidOutPlaces(layout.columns, cell);
    const { top, height } = laidOutRows(layout.rows, cell);
    const margin = 2 * cell;
    const gutter = 3 * cell;
    const c = document.createElement("canvas");
    c.width = layout.columns * cell + margin + gutter;
    c.height = layout.rows * cell + 2 * margin;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.translate(margin, margin);
    paintRegion(ctx, { x: -margin, y: -margin, width: c.width, height: c.height }, scene, {
      cell, left, width, top, height, palette, progress: 0, hatch: [], onHold: [], overlay: whole,
      colours: { ...defaultColours, ground: "#ffffff", paper: "#ffffff" }, ratio: 1, numbers: true,
    });
    c.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `jumper-chart-${g.construction}-${g.size.id}.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
  };

  const tabs = finished.length > 1 && shownView && (
    <ViewTabs views={finished} shown={tabOf(shownView)!} current={knittable ? tabOf(knittingIn) : undefined} onShow={setChosenView} />
  );

  return (
    <div className={`chart${knitting ? " is-knitting" : " is-looking"}`} data-view={shownView?.id}>
      {!knitting && (
        <div className="chart-tools">
          {tabs}
          <button className="link" onClick={download}>Download PNG</button>
        </div>
      )}

      <div className="chart-body">
        <SweatShopChart
          key={shownView?.id}
          stitches={stitches}
          rounds={counted.rounds}
          layout={chart.layout}
          markers={chart.markers}
          startAt={startAt}
          palette={palette}
          progress={progress}
          follow={knitting}
          onJump={knitting ? setProgress : undefined}
          labels={whats}
          names={names}
          stitchNotes={notes}
          pieces={pieces}
          kinds={counted.kinds}
          roundPieces={counted.pieces}
          holdRegions={holdRegions}
          overlay={overlay}
          pickerNote={pickerNote}
        />
      </div>

      {knitting ? (
        <KnittingPanel
          stitches={stitches}
          index={index}
          palette={palette}
          progress={progress}
          setProgress={setProgress}
          onStop={() => toggle(false)}
          canUndo={history.length > 0}
          onUndo={undo}
          notes={notes}
          onOpenKey={() => setKeyOpen(true)}
          makeOnesAtMarkers={makeOnes}
          aloneNote={aloneNote}
          stepNote={stepNote}
        />
      ) : knittable ? (
        <LookBar
          percent={counts.percent}
          worked={counts.worked}
          where={whereYouAre(position)}
          finished={position.finished}
          onKnit={() => toggle(true)}
          onKey={() => setKeyOpen(true)}
        />
      ) : (
        <section className="stage-bar look-bar" aria-label="Knit along">
          <div className="stage-bar-text">
            <strong>Knit along</strong>
            <span className="quiet">Start knitting it, and the chart follows you, a step at a time.</span>
          </div>
          <Button variant="quiet" onClick={() => setKeyOpen(true)}>Key</Button>
          {onStart && <Button variant="primary" onClick={onStart}>Start knitting</Button>}
        </section>
      )}

      {keyOpen && (
        <KeySheet
          stitches={stitches}
          palette={palette}
          notes={notes}
          current={currentStitch}
          needles={needleChangesIn(stitches, built.rounds, names)}
          holds={holdsIn(stitches, built.rounds, pieces)}
          face={face}
          onClose={closeKey}
        >
          <JumperKey night={night} thread={thread} embroidered={embroidery.length > 0} beads={beads.length > 0} />
        </KeySheet>
      )}
    </div>
  );
}

/** The key to what the jumper lays over Sweat Shop's chart: its beads, by tone and size, and its embroidery. */
function JumperKey({ night, thread, embroidered, beads }: { night: string; thread: string; embroidered: boolean; beads: boolean }) {
  if (!beads && !embroidered) return null;
  const cell = (fill: string, children?: React.ReactNode) => (
    <svg viewBox="0 0 16 16" className="key-cell" aria-hidden="true"><rect width="16" height="16" fill={fill} />{children}</svg>
  );
  return (
    <>
      <h3 className="jumper-key-head">Over the stitches</h3>
      <ul className="chart-key">
        {beads && BEAD_TONES.map((t, i) => (
          <li key={t.name} title={t.note}>
            {cell(night, <circle cx="8" cy="8" r="5" fill={t.colour} stroke="rgba(0,0,0,.55)" />)}
            {i === 0 ? `bead: ${t.name.toLowerCase()}` : t.name.toLowerCase()}
          </li>
        ))}
        {embroidered && (
          <li>{cell(night, <><path d="M1 14 L15 2" stroke="rgba(0,0,0,.55)" strokeWidth="4.5" strokeLinecap="round" /><path d="M1 14 L15 2" stroke={thread} strokeWidth="2.6" strokeLinecap="round" /></>)}embroidery, once it is knitted</li>
        )}
        {beads && <li className="key-sizes">{BEAD_SIZES.map((b) => b.name).join(" · ")}: larger dots for brighter stars</li>}
      </ul>
    </>
  );
}
