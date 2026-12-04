import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Garment, Stitch } from "../garment/garment";
import { PIECE_NAMES, STITCH_WORDS, Step, beadWords, notesAfter, notesBefore, roundNumber, stepsFrom } from "../pattern/instructions";
import { SWEATSHOP_PIECES, fromSweatShop, inYarns, knittingOf, toSweatShop } from "../pattern/sweatshop";
import { BEAD_SIZES, BEAD_TONES, Bead } from "../sky/chart";
import { Stretch } from "../sky/embroidery";
import SweatShopChart from "../sweatshop/ui/chart/Chart";
import { type ChartOverlay, defaultColours, laidOutPlaces, laidOutRows, paintRegion } from "../sweatshop/ui/chart/chart-painter";
import { sceneFor } from "../sweatshop/ui/chart/view-scene";
import { type Palette, inkOn } from "../sweatshop/reading/palette";
import type { ChartLayout } from "../sweatshop/reading/layout";

/*
 * The chart a knitter knits from: Sweat Shop's own, brought over whole. The
 * whole jumper on one chart, the yoke and above it the body and both
 * sleeves side by side, every stitch over the stitch it was knitted into,
 * read from the foot up and each row from right to left. It is painted on
 * tiles as they come into view, closes up the columns and rows nothing in
 * view has a stitch in, pinches and zooms, and follows the knitting a
 * stitch at a time: see src/sweatshop/ui/chart.
 *
 * Laid over it, the jumper's own: the beads on their stitches, the
 * embroidery from star to star, and the test sphere's colours in place of
 * the yarns. Under it, the knitting: where you are, what to do next and
 * how many of it.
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
  /** How many stitches are knitted: given with onProgress, for a jumper being knitted. */
  progress?: number;
  onProgress?: (progress: number) => void;
  /** Whether to open on the knitting, a step at a time. */
  startOpen?: boolean;
  /** Not yet a jumper being knitted: what starting it does. */
  onStart?: () => void;
}

/** A bead's radius on the chart, as a share of a cell, by its size: the brightest stars the biggest. */
const BEAD_SHARE = [0.42, 0.34, 0.26];

/**
 * The embroidery as lines between the middles of stitches on the chart: each
 * stretch from one end to the other, but broken where it leaves one piece's
 * columns for another's - from the yoke onto a sleeve, say, which stands
 * beside the body on the chart and not where it is on the jumper.
 */
/**
 * How far apart on the chart two stitches next to each other along a stretch
 * can be, in cells, and still be the same piece's: a stretch steps up to
 * three stitches at a time on the jumper (see embroider), and moving from
 * the yoke onto a sleeve, or across the body's beginning of the round, is
 * tens of columns.
 */
const APART = 6;

const embroideryPairs = (stretches: Stretch[], layout: ChartLayout): ChartOverlay["lines"] & object => {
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
      const id = toSweatShop(s);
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

export function Chart(props: Props) {
  const { garment: g, yarn, beads, embroidery, night, milky, thread, colours, constellationOf, onProgress, onStart } = props;
  const knittable = !!onProgress;
  const [knitting, setKnitting] = useState(() => knittable && !!props.startOpen);
  // Knitting, the chart and its steps are all there is: on a phone they fill the screen, and the page under them stays put.
  useEffect(() => {
    if (!knitting) return;
    document.documentElement.classList.add("knitting-open");
    return () => document.documentElement.classList.remove("knitting-open");
  }, [knitting]);
  const next = props.progress ?? 0;
  const latest = useRef(next);
  latest.current = next;
  const history = useRef<number[]>([]);

  // The knitting as Sweat Shop reads it, laid out once for the jumper; a new sky changes only its yarns.
  const base = useMemo(() => knittingOf(g), [g]);
  const stitches = useMemo(() => inYarns(base.stitches, yarn), [base, yarn]);
  const palette: Palette = useMemo(() => ({
    A: { name: "Night", hex: night, approximate: false },
    B: { name: "Milky Way", hex: milky, approximate: false },
  }), [night, milky]);
  const beadAt = useMemo(() => new Map(beads.map((b) => [b.stitch, b])), [beads]);
  const overlay: ChartOverlay = useMemo(() => {
    const lines = embroideryPairs(embroidery, base.layout);
    return {
      colour: colours ? (id: number) => colours[fromSweatShop(id)] : undefined,
      dots: new Map(beads.map((b) => [toSweatShop(b.stitch), { fill: BEAD_TONES[b.tone].colour, size: BEAD_SHARE[b.size] ?? 0.3 }])),
      lines: lines.pairs.length > 0 ? { ...lines, colour: thread } : undefined,
    };
  }, [beads, embroidery, base, colours, thread]);

  const where = useCallback((s: number) => {
    const r = g.rounds[g.round[s]];
    return { piece: PIECE_NAMES[r.piece], round: roundNumber(g, g.round[s]), of: g.rounds.filter((x) => x.piece === r.piece).length, stitch: s - r.start + 1, stitches: r.length };
  }, [g]);
  const yarnName = (y: number) => (y ? "Milky Way" : "Night");
  const yarnHex = (y: number) => (y ? milky : night);

  // ---- the knitting
  const steps = useMemo(() => (next < g.count ? stepsFrom(g, yarn, beadAt, next, 7) : []), [g, yarn, beadAt, next]);
  const go = useCallback((to: number) => {
    if (!onProgress) return;
    history.current.push(latest.current);
    if (history.current.length > 500) history.current.shift();
    latest.current = Math.max(0, Math.min(g.count, to));
    onProgress(latest.current);
  }, [g.count, onProgress]);
  const undo = useCallback(() => {
    if (!onProgress) return;
    const back = history.current.pop();
    latest.current = back !== undefined ? back : Math.max(0, latest.current - 1);
    onProgress(latest.current);
  }, [onProgress]);
  const done = useCallback(() => { if (steps[0]) go(steps[0].stitch + steps[0].count); }, [steps, go]);
  const roundDone = useCallback(() => {
    if (next >= g.count) return;
    const r = g.rounds[g.round[next]];
    go(r.start + r.length);
  }, [g, next, go]);
  useEffect(() => {
    if (!knitting) return;
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input, textarea, select")) return;
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); done(); }
      else if (e.key === "Backspace") { e.preventDefault(); undo(); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [knitting, done, undo]);
  // Sweat Shop's progress is the last stitch worked, counted from its stitch 0, which is no stitch: the number of ours knitted.
  const jump = useCallback((progress: number) => { if (!knittable) return; go(progress); setKnitting(true); }, [go, knittable]);

  const pickerNote = useCallback((id: number) => {
    const s = fromSweatShop(id);
    if (s < 0 || s >= g.count) return null;
    const sky = constellationOf?.(s);
    const bead = beadAt.get(s);
    const w = where(s);
    return (
      <div className="picker-sky">
        <p>{w.piece}, round {w.round}, stitch {w.stitch} of {w.stitches}{g.stitch[s] === Stitch.M1L ? ": M1L" : g.stitch[s] === Stitch.M1R ? ": M1R" : ""}.</p>
        {bead && <p>A bead: {beadWords(bead)}.</p>}
        {sky && <p className="stitch-sky">In {sky}</p>}
      </div>
    );
  }, [g, beadAt, constellationOf, where]);

  const download = () => {
    const cell = 12;
    const { layout, scene } = sceneFor(base.layout, { stitches, rounds: base.rounds, face: "right", names: base.names, pieces: SWEATSHOP_PIECES });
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
      cell, left, width, top, height, palette, progress: 0, hatch: [], onHold: [], overlay,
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

  return (
    <div className={`chart${knitting ? " is-knitting" : ""}`}>
      <div className="chart-tools">
        <span className="quiet chart-hint">Pinch or ctrl-scroll to zoom; tap a stitch for what it is.</span>
        <button className="link" onClick={download}>Download PNG</button>
      </div>

      <div className="chart-body">
        <SweatShopChart
          stitches={stitches}
          rounds={base.rounds}
          layout={base.layout}
          palette={palette}
          progress={next}
          follow={knitting}
          followAt={0.3}
          onJump={knittable ? jump : undefined}
          labels={base.labels}
          names={base.names}
          pieces={SWEATSHOP_PIECES}
          kinds={base.kinds}
          roundPieces={base.roundPieces}
          overlay={overlay}
          pickerNote={pickerNote}
          markers={base.markers}
        />
      </div>

      <div className="knitting">
        {!knittable ? (
          <div className="knitting-closed">
            <div>
              <strong>Knit along</strong>
              <span className="quiet"> Start knitting it, and the chart follows you round a stitch at a time.</span>
            </div>
            {onStart && <button className="button" onClick={onStart}>Start knitting</button>}
          </div>
        ) : !knitting ? (
          <div className="knitting-closed">
            <div>
              <strong>{next > 0 ? (next >= g.count ? "Knitted" : `${Math.round((next / g.count) * 100)}% knitted`) : "Knit along"}</strong>
              <span className="quiet">
                {next > 0 && next < g.count ? ` ${where(next).piece}, round ${where(next).round}, stitch ${where(next).stitch}` : " The chart follows you, a step at a time."}
              </span>
            </div>
            <button className="button" onClick={() => setKnitting(true)}>{next > 0 && next < g.count ? "Carry on" : next >= g.count ? "Look back" : "Start knitting"}</button>
          </div>
        ) : (
          <KnitPanel
            g={g}
            next={next}
            steps={steps}
            where={next < g.count ? where(next) : undefined}
            yarnName={yarnName}
            yarnHex={yarnHex}
            onDone={done}
            onRound={roundDone}
            onUndo={undo}
            onRestart={() => go(0)}
            onClose={() => setKnitting(false)}
          />
        )}
      </div>

      {!knitting && <ChartKey night={night} milky={milky} thread={thread} embroidered={embroidery.length > 0} />}
    </div>
  );
}

interface Where { piece: string; round: number; of: number; stitch: number; stitches: number }

/**
 * A step as a chip in its yarn: how many, or, for a stitch with a bead, the
 * bead itself on the yarn, in its tone and at its size, as the chart shows it.
 */
function Swatch({ hex, bead, children }: { hex: string; bead?: Bead; children?: React.ReactNode }) {
  if (bead) {
    const tone = BEAD_TONES[bead.tone];
    return (
      <span className="run run-bead" style={{ background: hex }} role="img" aria-label={`1 stitch with a ${tone.name.toLowerCase()} bead`}>
        <span style={{ background: tone.colour, width: `${2 * (BEAD_SHARE[bead.size] ?? 0.3) * 100}%` }} />
      </span>
    );
  }
  return <span className="run" style={{ background: hex, color: inkOn(hex) }}>{children}</span>;
}

function stepWords(step: Step, yarnName: (y: number) => string) {
  const { code, count, bead } = step;
  const yarn = yarnName(step.yarn);
  if (step.rib) return `Rib ${count}: ${code === Stitch.Purl ? "p1, k1" : "k1, p1"} in ${yarn}`;
  if (bead) return `${code === Stitch.Purl ? "Purl" : "Knit"} 1 in ${yarn}, with a bead`;
  switch (code) {
    case Stitch.Knit: return `Knit ${count} in ${yarn}`;
    case Stitch.Purl: return `Purl ${count} in ${yarn}`;
    case Stitch.CastOn: return `Cast on ${count} in ${yarn}`;
    case Stitch.PickUp: return `Pick up and knit ${count} in ${yarn}`;
    default: return `${STITCH_WORDS[code].short} in ${yarn}`;
  }
}

function KnitPanel(p: {
  g: Garment;
  next: number;
  steps: Step[];
  where?: Where;
  yarnName: (y: number) => string;
  yarnHex: (y: number) => string;
  onDone: () => void;
  onRound: () => void;
  onUndo: () => void;
  onRestart: () => void;
  onClose: () => void;
}) {
  const { g, next, steps, where } = p;
  const step = steps[0];
  const before = step ? notesBefore(g, step.stitch) : [];
  const after = step ? notesAfter(g, step.stitch + step.count - 1) : [];
  return (
    <div className="knit-panel">
      <div className="knit-bar" aria-hidden="true"><span style={{ width: `${(next / g.count) * 100}%` }} /></div>
      <button className="knit-close" onClick={p.onClose} aria-label="Fold the knitting away">⌄</button>
      {!step || !where ? (
        <div className="knit-step">
          <strong className="knit-what">Every stitch is knitted.</strong>
          <p className="quiet">Weave in the ends and block it; the Pattern tells the embroidery and the finishing.</p>
          <div className="knit-actions"><button className="button ghost" onClick={p.onUndo}>Undo</button><button className="button ghost" onClick={p.onRestart}>Start again</button></div>
        </div>
      ) : (
        <>
          <p className="knit-where">
            <strong>{where.piece}</strong>, round {where.round} of {where.of} · stitch {where.stitch} of {where.stitches}
          </p>
          {before.map((n) => <p key={n} className="knit-note">{n}</p>)}
          <div className="knit-step">
            <Swatch hex={p.yarnHex(step.yarn)} bead={step.bead}>{step.count}</Swatch>
            <div>
              <strong className="knit-what">{stepWords(step, p.yarnName)}</strong>
              {step.bead && (
                <span className="quiet">
                  Bead: {beadWords(step.bead)}. Slide it onto the stitch with a fine crochet hook, put the stitch back on the left needle, and knit it.
                </span>
              )}
              {!step.bead && step.code !== Stitch.Knit && step.code !== Stitch.Purl && <span className="quiet">{STITCH_WORDS[step.code].long}.</span>}
              {after.map((n) => <span key={n} className="quiet"> Then: {n}</span>)}
            </div>
          </div>
          <div className="knit-coming" aria-label="Coming next">
            {steps.slice(1).map((s) => (
              <span key={s.stitch} title={stepWords(s, p.yarnName)}>
                <Swatch hex={p.yarnHex(s.yarn)} bead={s.bead}>{s.code === Stitch.Knit || s.code === Stitch.Purl || s.rib ? s.count : STITCH_WORDS[s.code].short.split(" ")[0]}</Swatch>
              </span>
            ))}
          </div>
          <div className="knit-actions">
            <button className="button" onClick={p.onDone}>Done</button>
            <button className="button ghost" onClick={p.onRound}>Round done</button>
            <button className="button ghost" onClick={p.onUndo} disabled={next === 0}>Undo</button>
          </div>
          <p className="knit-keys">Space or Enter: done · Backspace: undo</p>
        </>
      )}
    </div>
  );
}


function ChartKey({ night, milky, thread, embroidered }: { night: string; milky: string; thread: string; embroidered: boolean }) {
  const cell = (fill: string, children?: React.ReactNode) => (
    <svg viewBox="0 0 16 16" className="key-cell" aria-hidden="true"><rect width="16" height="16" fill={fill} />{children}</svg>
  );
  return (
    <ul className="chart-key">
      <li>{cell(night)}Night</li>
      <li>{cell(milky)}Milky Way</li>
      {BEAD_TONES.map((t, i) => (
        <li key={t.name} title={t.note}>
          {cell(night, <circle cx="8" cy="8" r="5" fill={t.colour} stroke="rgba(0,0,0,.55)" />)}
          {i === 0 ? `bead: ${t.name.toLowerCase()}` : t.name.toLowerCase()}
        </li>
      ))}
      {embroidered && (
        <li>{cell(night, <><path d="M1 14 L15 2" stroke="rgba(0,0,0,.55)" strokeWidth="4.5" strokeLinecap="round" /><path d="M1 14 L15 2" stroke={thread} strokeWidth="2.6" strokeLinecap="round" /></>)}embroidery</li>
      )}
      <li className="key-sizes">{BEAD_SIZES.map((b) => b.name).join(" · ")}: larger dots for brighter stars</li>
    </ul>
  );
}
