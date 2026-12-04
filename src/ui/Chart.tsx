import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Garment, Piece, Stitch } from "../garment/garment";
import { CHART_VIEWS, ChartViewId, layOutView } from "../pattern/layout";
import { PIECE_NAMES, STITCH_WORDS, Step, beadWords, notesAfter, notesBefore, roundNumber, stepsFrom } from "../pattern/instructions";
import { BEAD_SIZES, BEAD_TONES, Bead } from "../sky/chart";
import { Stretch } from "../sky/embroidery";
import { ChartScene, Geometry, cellAt, chartSize, embroideryLines, geometryFor, inkOn, paint, rowsOf, rowsWithin, stitchAt } from "./chart/paint";
import { ColumnWindow, everyColumn } from "./chart/columns";

/*
 * The chart a knitter knits from, after Sweat Shop's: the whole jumper on
 * one chart, the yoke and above it the body and both sleeves side by side,
 * every stitch over the stitch it was knitted into - or each piece on its
 * own. Read from the foot up, and each row from right to left.
 *
 * As in Sweat Shop, the chart closes up as it scrolls: the columns no row in
 * view has a stitch in, between stitches that touch in the knitting, give
 * up their room, so the stitches on the needles stand side by side.
 *
 * Under it, the knitting: where you are, what to do next and how many of it,
 * the chart following along and veiling what is done.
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
  /** Where this jumper's knitting is kept: one place for each yoke and size. */
  progressKey: string;
}

const ZOOMS = [2, 3, 4, 6, 9, 13, 18, 26];
/** Under the chart, and kept clear when following the knitting: where the knitting panel sits, over the chart on a wide screen. */
const useRoom = () => {
  const narrow = "(max-width: 900px)";
  const [room, setRoom] = useState(() => (window.matchMedia(narrow).matches ? 16 : 240));
  useEffect(() => {
    const query = window.matchMedia(narrow);
    const change = () => setRoom(query.matches ? 16 : 240);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return room;
};

const viewOf = (g: Garment, s: number): ChartViewId => {
  const p = g.piece[s];
  return p === Piece.Neck || p === Piece.Yoke ? "yoke" : p === Piece.Body || p === Piece.Hem ? "body" : p === Piece.SleeveRight || p === Piece.CuffRight ? "right" : "left";
};

const readProgress = (key: string) => {
  try {
    const v = Number(window.localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
};

export function Chart(props: Props) {
  const { garment: g, yarn, beads, embroidery, night, milky, thread, progressKey, colours } = props;
  const ROOM = useRoom();
  const [view, setView] = useState<ChartViewId>("whole");
  const [zoom, setZoom] = useState(4);
  const [selected, setSelected] = useState(-1);
  const [knitting, setKnitting] = useState(false);
  const [next, setNext] = useState(() => readProgress(progressKey));
  const history = useRef<number[]>([]);
  useEffect(() => { setNext(readProgress(progressKey)); history.current = []; }, [progressKey]);
  useEffect(() => {
    try { window.localStorage.setItem(progressKey, String(next)); } catch { /* storage refused: it lasts the visit */ }
  }, [next, progressKey]);

  const layout = useMemo(() => layOutView(g, view), [g, view]);
  const rows = useMemo(() => rowsOf(g, layout), [g, layout]);
  const beadAt = useMemo(() => new Map(beads.map((b) => [b.stitch, b])), [beads]);
  const scene: ChartScene = useMemo(
    () => ({ g, layout, rows, yarn, beadAt, embroidery, night, milky, thread, colours }),
    [g, layout, rows, yarn, beadAt, embroidery, night, milky, thread, colours],
  );
  const geo: Geometry = useMemo(() => geometryFor(g, ZOOMS[zoom]), [g, zoom]);
  const lines = useMemo(() => embroideryLines(scene), [scene]);

  // ---- which columns take room, for the rows in view
  const columnWindow = useMemo(() => {
    const round = g.round, rounds = g.rounds;
    const joined = (a: number, b: number) => {
      if (round[a] !== round[b]) return false;
      const r = rounds[round[a]];
      return Math.abs(a - b) === 1 || Math.abs(a - b) === r.length - 1;
    };
    return new ColumnWindow(rows, layout.column, layout.columns, joined);
  }, [g, rows, layout]);
  const [map, setMap] = useState(() => columnWindow.map);
  useEffect(() => setMap(columnWindow.map), [columnWindow]);
  const size = useMemo(() => chartSize(scene, geo, map), [scene, geo, map]);

  // ---- painting what is in view
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const marks = { next: knitting ? next : -1, done: knitting || next > 0 ? next : 0, selected };
  const latest = useRef({ scene, geo, size, marks, map, lines });
  latest.current = { scene, geo, size, marks, map, lines };
  const spacer = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const offset = useCallback(() => {
    const el = scroller.current!;
    return { x: Math.max(0, (el.clientWidth - latest.current.size.width) / 2), y: Math.max(0, (el.clientHeight - latest.current.size.height) / 2) };
  }, []);

  /**
   * Brings the column window to the rows between these heights on the chart,
   * and where that opens or closes columns, keeps the column at the middle of
   * the view where it is on the screen. Says whether anything moved.
   */
  const reach = useCallback((y0: number, y1: number) => {
    const el = scroller.current;
    if (!el) return false;
    const { scene: sc, geo: ge, map: was } = latest.current;
    const [first, last] = rowsWithin(sc, ge, y0, y1);
    if (!columnWindow.moveTo(first, last)) return false;
    const now = columnWindow.map;
    // The column at the middle of the view, and how far into it the middle falls.
    const o = offset();
    const mid = el.scrollLeft - o.x + el.clientWidth / 2 - ge.margin;
    const k = Math.max(0, Math.min(was.showing - 1, Math.floor(mid / ge.cw)));
    const into = mid - k * ge.cw;
    const anchor = was.order[k];
    const width = Math.ceil(2 * ge.margin + now.showing * ge.cw + ge.gutter);
    latest.current.map = now;
    latest.current.size = { ...latest.current.size, width };
    if (spacer.current) spacer.current.style.width = `${width}px`;
    // A map from another chart's columns has nothing to keep in place.
    if (anchor !== undefined && was.leftOf.length === now.leftOf.length) {
      el.scrollLeft = ge.margin + now.leftOf[anchor] * ge.cw + into + offset().x - el.clientWidth / 2;
    }
    setMap(now);
    return true;
  }, [columnWindow, offset]);
  const reachView = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const o = offset();
    reach(el.scrollTop - o.y, el.scrollTop - o.y + el.clientHeight);
  }, [reach, offset]);
  const draw = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const el = scroller.current, c = canvas.current;
      if (!el || !c) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const w = el.clientWidth, h = el.clientHeight;
      if (c.width !== Math.round(w * ratio) || c.height !== Math.round(h * ratio)) {
        c.width = Math.round(w * ratio);
        c.height = Math.round(h * ratio);
        c.style.width = `${w}px`;
        c.style.height = `${h}px`;
      }
      const ctx = c.getContext("2d")!;
      const o = offset();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#efece6";
      ctx.fillRect(0, 0, c.width, c.height);
      const { scene: sc, geo: ge, marks: mk, map: mp, lines: ln } = latest.current;
      paint(ctx, sc, ge, mp, { x: el.scrollLeft - o.x, y: el.scrollTop - o.y, width: w, height: h }, ratio, mk, ln);
    });
  }, [offset]);
  const scrolled = useCallback(() => { reachView(); draw(); }, [reachView, draw]);
  useEffect(draw, [draw, scene, geo, size, next, knitting, selected, lines]);
  useEffect(() => { reachView(); draw(); }, [reachView, draw, geo]);
  useEffect(() => {
    const el = scroller.current!;
    const observer = new ResizeObserver(draw);
    observer.observe(el);
    return () => { observer.disconnect(); cancelAnimationFrame(frame.current); frame.current = 0; };
  }, [draw]);

  /** Scrolls a stitch into view, if this chart has it: centred, or only as far as it takes. */
  const show = useCallback((s: number, centred: boolean) => {
    const el = scroller.current;
    if (!el || s < 0 || !layout.row[s]) return;
    // Where it goes down the chart does not depend on the columns; across does, so open them for the rows it brings into view first.
    const { y } = cellAt(scene, geo, latest.current.map, s);
    let o = offset();
    const cy = y + o.y + geo.ch / 2;
    let top = el.scrollTop;
    const pad = Math.min(160, el.clientWidth / 4);
    if (centred || cy < top + pad || cy > top + el.clientHeight - ROOM - 40) top = cy - (el.clientHeight - ROOM) / 2;
    top = Math.max(0, top);
    reach(top - o.y, top - o.y + el.clientHeight);
    const x = cellAt(scene, geo, latest.current.map, s).x;
    o = offset();
    const cx = x + o.x + geo.cw / 2;
    let left = el.scrollLeft;
    if (centred || cx < left + pad || cx > left + el.clientWidth - pad) left = cx - el.clientWidth / 2;
    el.scrollTo({ left, top });
  }, [layout, scene, geo, offset, ROOM, reach]);

  // A new chart opens where the work is: at the stitch to knit next, or where the knitting starts, at the foot on the right.
  const opened = useRef("");
  useEffect(() => {
    const el = scroller.current!;
    const key = `${progressKey}:${view}:${zoom}`;
    if (opened.current === key) return;
    opened.current = key;
    const target = next > 0 && layout.row[Math.min(next, g.count - 1)] ? Math.min(next, g.count - 1) : selected >= 0 && layout.row[selected] ? selected : -1;
    requestAnimationFrame(() => {
      if (target >= 0) show(target, true);
      else el.scrollTo({ left: el.scrollWidth, top: el.scrollHeight });
    });
  }, [progressKey, view, zoom, layout, next, selected, show, g.count]);
  useEffect(() => { if (knitting) show(Math.min(next, g.count - 1), false); }, [knitting, next, show, g.count]);

  const pick = (e: React.MouseEvent) => {
    const el = scroller.current!;
    const box = el.getBoundingClientRect();
    const o = offset();
    const s = stitchAt(scene, geo, latest.current.map, e.clientX - box.left + el.scrollLeft - o.x, e.clientY - box.top + el.scrollTop - o.y);
    setSelected(s === selected ? -1 : s);
  };

  // ---- the knitting
  const steps = useMemo(() => (next < g.count ? stepsFrom(g, yarn, beadAt, next, 7) : []), [g, yarn, beadAt, next]);
  const go = useCallback((to: number) => {
    setNext((was) => {
      history.current.push(was);
      if (history.current.length > 500) history.current.shift();
      return Math.max(0, Math.min(g.count, to));
    });
  }, [g.count]);
  const undo = useCallback(() => {
    const back = history.current.pop();
    setNext((was) => (back !== undefined ? back : Math.max(0, was - 1)));
  }, []);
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

  const download = () => {
    const big = geometryFor(g, 12);
    const every = everyColumn(layout.columns);
    const whole = chartSize(scene, big, every);
    const c = document.createElement("canvas");
    c.width = whole.width;
    c.height = whole.height;
    paint(c.getContext("2d")!, scene, big, every, { x: 0, y: 0, ...whole }, 1, { next: -1, done: 0, selected: -1 }, lines);
    c.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `jumper-chart-${g.construction}-${g.size.id}-${view}.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
  };

  const yarnName = (y: number) => (y ? "Milky Way" : "Night");
  const yarnHex = (y: number) => (y ? milky : night);
  const where = (s: number) => {
    const r = g.rounds[g.round[s]];
    return { piece: PIECE_NAMES[r.piece], round: roundNumber(g, g.round[s]), of: g.rounds.filter((x) => x.piece === r.piece).length, stitch: s - r.start + 1, stitches: r.length };
  };

  return (
    <div className="chart">
      <div className="chart-tools">
        <div className="segmented small" role="group" aria-label="Chart">
          {CHART_VIEWS.map((v) => (
            <button key={v.id} aria-pressed={view === v.id} onClick={() => setView(v.id)}>{v.name}</button>
          ))}
        </div>
        <div className="zoom" role="group" aria-label="Zoom">
          <button onClick={() => setZoom((z) => Math.max(0, z - 1))} disabled={zoom === 0} aria-label="Smaller">−</button>
          <button onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} disabled={zoom === ZOOMS.length - 1} aria-label="Larger">+</button>
        </div>
        <button className="link" onClick={download}>Download PNG</button>
      </div>

      <div className="chart-frame">
        <div className="chart-scroll" ref={scroller} onScroll={scrolled} onClick={pick}>
          {/* Room under the chart for its foot to come up clear of the knitting. */}
          <div ref={spacer} style={{ width: size.width, height: size.height + ROOM }} />
        </div>
        <canvas ref={canvas} className="chart-canvas" aria-label={`The chart: ${CHART_VIEWS.find((v) => v.id === view)!.name.toLowerCase()}`} />

        {selected >= 0 && !knitting && (
          <div className="chart-pick">
            <StitchCard g={g} s={selected} yarn={yarn} beadAt={beadAt} where={where(selected)} yarnName={yarnName} yarnHex={yarnHex} constellation={props.constellationOf?.(selected)} />
            <div className="chart-pick-actions">
              <button className="button" onClick={() => { go(selected); setKnitting(true); setSelected(-1); }}>Knit from here</button>
              <button className="link" onClick={() => setSelected(-1)}>Close</button>
            </div>
          </div>
        )}

        <div className={`knitting${knitting ? " open" : ""}`}>
          {!knitting ? (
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
              onChart={next < g.count && !!layout.row[next]}
              otherView={next < g.count ? viewOf(g, next) : "whole"}
              onView={setView}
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
      </div>

      <ChartKey night={night} milky={milky} thread={thread} embroidered={embroidery.length > 0} />
    </div>
  );
}

interface Where { piece: string; round: number; of: number; stitch: number; stitches: number }

function Swatch({ hex, children }: { hex: string; children?: React.ReactNode }) {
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
  onChart: boolean;
  otherView: ChartViewId;
  onView: (v: ChartViewId) => void;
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
            {!p.onChart && (
              <> · <button className="link" onClick={() => p.onView(p.otherView)}>show it on its chart</button></>
            )}
          </p>
          {before.map((n) => <p key={n} className="knit-note">{n}</p>)}
          <div className="knit-step">
            <Swatch hex={p.yarnHex(step.yarn)}>{step.count}</Swatch>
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
              <span key={s.stitch} title={stepWords(s, p.yarnName)} className={s.bead ? "beaded" : ""}>
                <Swatch hex={p.yarnHex(s.yarn)}>{s.code === Stitch.Knit || s.code === Stitch.Purl || s.rib ? s.count : STITCH_WORDS[s.code].short.split(" ")[0]}</Swatch>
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

function StitchCard(p: { g: Garment; s: number; yarn: Uint8Array; beadAt: Map<number, Bead>; where: Where; yarnName: (y: number) => string; yarnHex: (y: number) => string; constellation?: string }) {
  const { g, s, where } = p;
  const bead = p.beadAt.get(s);
  return (
    <div className="stitch-card">
      <Swatch hex={p.yarnHex(p.yarn[s])} />
      <div>
        <strong>{where.piece}, round {where.round}, stitch {where.stitch} of {where.stitches}</strong>
        <span className="quiet">
          {STITCH_WORDS[g.stitch[s]].long} in {p.yarnName(p.yarn[s])}.{bead && ` A bead: ${beadWords(bead)}.`}
        </span>
        {p.constellation && <span className="stitch-sky">In {p.constellation}</span>}
      </div>
    </div>
  );
}

function ChartKey({ night, milky, thread, embroidered }: { night: string; milky: string; thread: string; embroidered: boolean }) {
  const symbol = (code: number, hex: string) => (
    <svg viewBox="0 0 16 14" className="key-cell" aria-hidden="true">
      <rect width="16" height="14" fill={hex} />
      <KeyMark code={code} ink={inkOn(hex)} />
    </svg>
  );
  return (
    <ul className="chart-key">
      <li>{symbol(Stitch.Knit, night)}Night</li>
      <li>{symbol(Stitch.Knit, milky)}Milky Way</li>
      <li>{symbol(Stitch.Purl, night)}purl</li>
      <li>{symbol(Stitch.M1L, night)}M1L</li>
      <li>{symbol(Stitch.M1R, night)}M1R</li>
      <li>{symbol(Stitch.K2tog, night)}k2tog</li>
      <li>{symbol(Stitch.SSK, night)}ssk</li>
      <li>{symbol(Stitch.CastOn, night)}cast on</li>
      <li>{symbol(Stitch.PickUp, night)}pick up</li>
      <li><svg viewBox="0 0 16 14" className="key-cell" aria-hidden="true"><rect width="16" height="14" fill="#dcd6cb" /></svg>no stitch</li>
      {BEAD_TONES.map((t, i) => (
        <li key={t.name} title={t.note}>
          <svg viewBox="0 0 16 14" className="key-cell" aria-hidden="true"><rect width="16" height="14" fill={night} /><circle cx="8" cy="7" r="4.5" fill={t.colour} stroke="rgba(0,0,0,.55)" /></svg>
          {i === 0 ? `bead: ${t.name.toLowerCase()}` : t.name.toLowerCase()}
        </li>
      ))}
      {embroidered && (
        <li><svg viewBox="0 0 16 14" className="key-cell" aria-hidden="true"><rect width="16" height="14" fill={night} /><path d="M1 12 L15 2" stroke="rgba(0,0,0,.55)" strokeWidth="4" strokeLinecap="round" /><path d="M1 12 L15 2" stroke={thread} strokeWidth="2.2" strokeLinecap="round" /></svg>embroidery</li>
      )}
      <li className="key-sizes">{BEAD_SIZES.map((b) => b.name).join(" · ")}: larger dots for brighter stars</li>
    </ul>
  );
}

function KeyMark({ code, ink }: { code: number; ink: string }) {
  const s = { stroke: ink, strokeWidth: 1.4, fill: "none", strokeLinecap: "round" as const };
  const W = 16, H = 14, near = 0.24, far = 0.76;
  const P = (u: number, v: number) => `${u * W},${v * H}`;
  switch (code) {
    case Stitch.Purl: return <circle cx={W / 2} cy={H / 2} r={1.9} fill={ink} />;
    case Stitch.K2tog: return <polyline points={`${P(near, far)} ${P(far, near)}`} {...s} />;
    case Stitch.SSK: return <polyline points={`${P(near, near)} ${P(far, far)}`} {...s} />;
    case Stitch.M1L: return <><polyline points={`${P(near, far)} ${P(far, far)}`} {...s} /><polyline points={`${P(0.5, far)} ${P(0.36, near)}`} {...s} /></>;
    case Stitch.M1R: return <><polyline points={`${P(near, far)} ${P(far, far)}`} {...s} /><polyline points={`${P(0.5, far)} ${P(0.64, near)}`} {...s} /></>;
    case Stitch.CastOn: return <><path d={`M${P(0.28, 0.42)} A${0.22 * W} ${0.26 * H} 0 0 0 ${P(0.72, 0.42)}`} {...s} /><polyline points={`${P(near, 0.3)} ${P(far, 0.3)}`} {...s} /></>;
    case Stitch.PickUp: return <><polyline points={`${P(0.5, far)} ${P(0.5, 0.5)}`} {...s} /><path d={`M${P(0.33, 0.42)} A${0.17 * W} ${0.2 * H} 0 0 1 ${P(0.67, 0.42)}`} {...s} /></>;
    default: return null;
  }
}
