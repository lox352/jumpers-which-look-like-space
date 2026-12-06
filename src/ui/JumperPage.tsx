import { useCallback, useEffect, useMemo, useState } from "react";
import { knittingFor, oursKnitted, progressOf, stitchWhere } from "../pattern/sweatshop";
import { floats, metres } from "../sky/chart";
import { Stretch, threadMetres } from "../sky/embroidery";
import { Design, designAt, toAddress } from "../state";
import { Project, fingerprintOf, linkOf, loadKnitting, removeProject, safariTab, updateProject } from "../jumpers/projects";
import { Chart } from "./Chart";
import { Finishing, MadeOf } from "./Makings";
import { Facing, Sides, Stage } from "./Stage";
import { frames } from "./knitting";
import { useBody } from "./useBody";
import { SendNote } from "./SendNote";
import { canSendNotes } from "./note";
import { DIRECTIONS, PROJECTIONS, YOKES, knittedShare, skyWords } from "./words";

/*
 * A jumper being knitted: its own pages, away from the designer. The
 * knitting, a step at a time, and nothing else beside it; and the jumper
 * itself, on a body as far as it is knitted, with what it is made of and
 * how to finish it: the parts of a pattern its chart can't say. Its stitches are as they were written down when it
 * was started (see jumpers/pack.ts): only its colours, as they are shown,
 * and its embroidery can change here. Anything else is a copy, made in the
 * designer.
 */

export type Tab = "knit" | "body";

interface Props {
  project: Project;
  tab: Tab;
  onTab: (tab: Tab) => void;
  onHome: () => void;
  /** Open the designer on this design, to make a new jumper from it. */
  onCopy: (address: string) => void;
}

const noLines: Stretch[] = [];

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 0xff) / 255, (n & 0xff) / 255];
};
/** The unknitted part of the jumper: its yarns, faded most of the way to the paper. */
const PALE = 0.7;
const PAPER = rgb("#efece6");

export function JumperPage({ project, tab, onTab, onHome, onCopy }: Props) {
  const design: Design = useMemo(() => designAt(project.design, "level"), [project.design]);
  const knitting = useMemo(() => loadKnitting(project.id), [project.id]);
  const { garment, positions, isSettled, mannequin } = useBody(design.construction, design.size, design.gauge, design.backNeck, design.direction);
  const fits = useMemo(
    () => !!garment && !!knitting && knitting.yarn.length === garment.count && fingerprintOf(garment) === project.fingerprint,
    [garment, knitting, project.fingerprint],
  );

  /*
   * How far it has got: kept as each step is done. The chart counts its
   * steps as well as its stitches - a join, a marker, stitches put on hold
   * (see pattern/sweatshop) - and keeps that; the rest of the site, and an
   * older jumper, count the stitches knitted. It is only knitted once the
   * last bind-off is: until then, one stitch short at most.
   */
  const counted = useMemo(() => (garment && fits ? knittingFor(garment) : undefined), [garment, fits]);
  const [step, setStep] = useState(project.step);
  const stepAt = step ?? (counted ? progressOf(counted, project.progress) : 0);
  const stitchesOf = useCallback(
    (n: number) => (!garment || !counted ? project.progress : n >= counted.last ? garment.count : Math.min(oursKnitted(counted, n), garment.count - 1)),
    [garment, counted, project.progress],
  );
  const progress = stitchesOf(stepAt);
  // Where it has got to, in the chart's words.
  const [at, setAt] = useState(project.at);
  const onProgress = useCallback((n: number, where: string) => {
    setStep(n);
    setAt(where);
    updateProject(project.id, { progress: stitchesOf(n), step: n, at: where });
  }, [project.id, stitchesOf]);

  // The colours, and the embroidery: changed freely, as nothing moves.
  const change = useCallback((patch: Partial<Design>) => updateProject(project.id, { design: toAddress({ ...design, ...patch }) }), [design, project.id]);

  const lines = design.embroidery && knitting ? knitting.embroidery.stretches : noLines;
  const constellationOf = useCallback((s: number) => {
    const k = knitting?.sky[s] ?? -1;
    return k >= 0 ? knitting!.names[k] : undefined;
  }, [knitting]);

  const floatReport = useMemo(() => (garment && knitting && fits ? floats(garment, knitting.yarn) : undefined), [garment, knitting, fits]);
  const yarnMetres = useMemo(() => (garment && knitting && fits ? metres(garment, knitting.yarn) : undefined), [garment, knitting, fits]);

  // On the body: what is knitted in its colours, the rest pale; the beads as they go on; the embroidery once it is all knitted.
  const stitchFrames = useMemo(() => (garment && positions ? frames(garment, positions) : undefined), [garment, positions]);
  const shown = useMemo(() => {
    if (!garment || !knitting || !fits) return undefined;
    const night = rgb(design.night), milky = rgb(design.milky);
    const out = new Float32Array(3 * garment.count);
    for (let i = 0; i < garment.count; i++) {
      const c = knitting.yarn[i] ? milky : night;
      const pale = garment.worked[i] >= progress ? PALE : 0;
      for (let k = 0; k < 3; k++) out[3 * i + k] = c[k] + (PAPER[k] - c[k]) * pale;
    }
    return out;
  }, [garment, knitting, fits, design.night, design.milky, progress]);
  const beadsOn = useMemo(() => (knitting && garment ? knitting.beads.filter((b) => garment.worked[b.stitch] < progress) : []), [knitting, garment, progress]);
  const [showBody, setShowBody] = useState(true);
  const [picked, setPicked] = useState(-1);

  const [copied, setCopied] = useState<string>();
  const [facing, setFacing] = useState<Facing>();
  const copyLink = () => {
    const link = linkOf({ ...project, progress, step: stepAt });
    if (!link) return;
    const href = `${window.location.origin}${window.location.pathname}#${link}`;
    navigator.clipboard?.writeText(href).then(
      () => { setCopied("Link copied"); window.setTimeout(() => setCopied(undefined), 2000); },
      () => setCopied("Could not copy"),
    );
  };
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(project.name);
  useEffect(() => setName(project.name), [project.name]);
  const rename = () => {
    setRenaming(false);
    if (name.trim() && name.trim() !== project.name) updateProject(project.id, { name: name.trim() });
    else setName(project.name);
  };
  const remove = () => {
    if (!window.confirm(`Delete “${project.name}”, and how far it has got? It can't be undone, unless you have its link.`)) return;
    removeProject(project.id);
    onHome();
  };

  const safari = safariTab();
  const done = garment ? progress >= garment.count : false;
  const share = garment ? Math.min(100, (progress / garment.count) * 100) : 0;
  const shareWords = knittedShare(progress, project.count);

  return (
    <div className="app jumper">
      <header className="masthead">
        <button className="back" onClick={onHome} aria-label="Your jumpers">
          <span aria-hidden="true">‹</span> Your jumpers
        </button>
        <h1>
          {renaming ? (
            <input className="rename" value={name} autoFocus maxLength={60} aria-label="Name"
              onChange={(e) => setName(e.target.value)} onBlur={rename}
              onKeyDown={(e) => { if (e.key === "Enter") rename(); if (e.key === "Escape") { setName(project.name); setRenaming(false); } }} />
          ) : (
            <button className="title" onClick={() => setRenaming(true)} title="Rename">{project.name}</button>
          )}
        </h1>
        <div className="segmented" role="group" aria-label="View">
          <button aria-pressed={tab === "knit"} onClick={() => onTab("knit")}>Knit</button>
          <button aria-pressed={tab === "body"} onClick={() => onTab("body")}>The jumper</button>
        </div>
      </header>

      <main className="workspace">
        <section className={`viewport view-${tab === "knit" ? "chart" : tab}`} aria-label={tab === "knit" ? "The knitting" : "The jumper on a body"}>
          {!knitting ? (
            <div className="trouble">
              <h2>This jumper's chart is missing</h2>
              <p>This browser has kept its name and how far it had got, but not the chart itself. If you copied its link, open it here to bring the chart back.</p>
            </div>
          ) : garment && !fits ? (
            <div className="trouble">
              <h2>This jumper's stitches no longer line up</h2>
              <p>
                The site now makes a {design.construction} yoke of chest {garment.size.chestCm}cm with different stitches from when this jumper was started, so its
                written-down chart would land on the wrong ones. Nothing of it has been changed: its chart, its progress and its link are kept as they were.
              </p>
              <p><button className="button" onClick={copyLink}>{copied ?? "Copy its link"}</button></p>
            </div>
          ) : !garment ? (
            <p className="loading">Casting on…</p>
          ) : tab === "knit" ? (
            <Chart
              garment={garment}
              yarn={knitting.yarn}
              beads={knitting.beads}
              embroidery={lines}
              night={design.night}
              milky={design.milky}
              thread={design.thread}
              constellationOf={constellationOf}
              progress={stepAt}
              onProgress={onProgress}
              startOpen={progress < garment.count}
            />
          ) : (
            positions && stitchFrames && shown && (
              <>
                <Stage
                  garment={garment}
                  positions={positions}
                  frames={stitchFrames}
                  yarn={knitting.yarn}
                  beads={beadsOn}
                  embroidery={done ? lines : noLines}
                  thread={design.thread}
                  night={design.night}
                  milky={design.milky}
                  colours={shown}
                  mannequin={isSettled ? mannequin : undefined}
                  showBody={showBody}
                  drag="view"
                  onTurn={() => undefined}
                  facing={facing}
                  onPick={setPicked}
                  picked={picked}
                />
                {picked >= 0 && (
                  <div className="overlay pick-card" role="status">
                    <button className="knit-close" onClick={() => setPicked(-1)} aria-label="Close">×</button>
                    <strong>{constellationOf(picked) ?? "Between the constellations"}</strong>
                    <span className="quiet">
                      {stitchWhere(garment, picked)} · {garment.worked[picked] < progress ? "knitted" : "not knitted yet"}
                    </span>
                  </div>
                )}
                <div className="overlay bottom-bar">
                  <Sides onFace={setFacing} />
                  {isSettled && (
                    <label className="check">
                      <input type="checkbox" checked={showBody} onChange={(e) => setShowBody(e.target.checked)} />
                      Body
                    </label>
                  )}
                </div>
                <p className="overlay above-bottom hint">
                  {done ? "All of it knitted." : progress > 0 ? `In colour, what is knitted: ${shareWords}. The rest is pale until it is.` : "Nothing knitted yet: it is pale until it is."} Drag to look round it, right-drag or two fingers to move it.
                </p>
              </>
            )
          )}
        </section>

        <aside className="panel">
          <section className="block">
            <h2>{done ? "Knitted" : progress > 0 ? `${shareWords} knitted` : "On the needles"}</h2>
            <div className="progress-bar" aria-hidden="true"><span style={{ width: `${share}%` }} /></div>
            <p className="note">
              {!done && progress > 0 && at ? `${at}. ` : ""}
              Started {new Date(project.startedAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}.
            </p>
            {tab !== "knit" && <button className="button wide" onClick={() => onTab("knit")}>{done ? "Look back over it" : progress > 0 ? "Carry on knitting" : "Start knitting"}</button>}
          </section>

          {tab === "body" && knitting && garment && fits && floatReport && yarnMetres && (
            <>
              <MadeOf
                garment={garment}
                beads={knitting.beads}
                yarnMetres={yarnMetres}
                floats={floatReport}
                embroidery={design.embroidery ? knitting.embroidery : undefined}
                night={design.night}
                milky={design.milky}
                thread={design.thread}
              />
              <Finishing embroidery={design.embroidery ? knitting.embroidery : undefined} done={done} />
            </>
          )}

          <section className="block">
            <h2>Colours</h2>
            <p className="note first">As they are shown here. Change them whenever you like: they move no stitch.</p>
            <div className="yarns">
              <label className="yarn">
                <input type="color" value={design.night} onChange={(e) => change({ night: e.target.value })} />
                <span>Night<small>{yarnMetres && tab === "knit" ? `about ${yarnMetres[0]}m` : ""}</small></span>
              </label>
              <label className="yarn">
                <input type="color" value={design.milky} onChange={(e) => change({ milky: e.target.value })} />
                <span>Milky Way<small>{yarnMetres && tab === "knit" ? `about ${yarnMetres[1]}m` : ""}</small></span>
              </label>
            </div>
            <label className="check embroider">
              <input type="checkbox" checked={design.embroidery} onChange={(e) => change({ embroidery: e.target.checked })} />
              Embroider the constellations
              <span className="check-note">Their figures in chain stitch, from bead to bead, once the knitting is done.</span>
            </label>
            {design.embroidery && knitting && (
              <div className="yarns">
                <label className="yarn">
                  <input type="color" value={design.thread} onChange={(e) => change({ thread: e.target.value })} />
                  <span>Thread<small>about {threadMetres(knitting.embroidery)}m, {knitting.embroidery.figures} figures</small></span>
                </label>
              </div>
            )}
          </section>

          <section className="block">
            <h2>Its stitches</h2>
            <dl className="facts">
              <div><dt>Yoke</dt><dd>{YOKES.find((y) => y.id === design.construction)!.name}</dd></div>
              <div><dt>Knitted</dt><dd>{DIRECTIONS.find((d) => d.id === design.direction)!.name}</dd></div>
              <div><dt>Chest</dt><dd>{garment?.size.chestCm ?? design.size}cm</dd></div>
              <div><dt>Tension</dt><dd>{design.gauge.stitches} sts, {design.gauge.rows} rounds to 10cm</dd></div>
              <div><dt>Sky</dt><dd>{skyWords(design)}</dd></div>
              <div><dt>Cast from</dt><dd>{PROJECTIONS.find((p) => p.id === design.projection)!.name}</dd></div>
              <div><dt>Beads</dt><dd>{knitting?.beads.length ?? 0}</dd></div>
              <div><dt>Stitches</dt><dd>{project.count.toLocaleString()}</dd></div>
            </dl>
            <p className="note">
              Fixed when it was started, so the knitting always matches its chart. To change any of it, make a copy: it opens in the designer as a new jumper,
              and this one stays as it is.
            </p>
            <button className="button ghost wide" onClick={() => onCopy(project.design)}>Make a copy to change</button>
          </section>

          <section className="block">
            <h2>Keeping it safe</h2>
            <p className="note first">
              This jumper is kept in this browser, on this device. Its link holds all of it, its chart and how far it has got: keep a copy somewhere, a note
              or an email to yourself, and opening it brings the jumper back anywhere.
            </p>
            <button className="button ghost wide" onClick={copyLink}>{copied ?? "Copy its link"}</button>
            {safari && (
              <p className="note">
                Safari clears what a site keeps if it isn't opened for a few weeks. Add this site to your Home Screen (Share, then Add to Home Screen)
                and it keeps your jumpers for good.
              </p>
            )}
          </section>

          {canSendNotes() && (
            <section className="block">
              <p className="note first">
                {/* Its design's link, not its own, which holds all its chart: too long for an email. */}
                <SendNote
                  className="link"
                  about="its design"
                  link={() => `${window.location.origin}${window.location.pathname}#${project.design}`}
                  progress={() => (done ? "All of it knitted" : progress > 0 ? `${shareWords} knitted${at ? `: ${at}` : ""}` : "Not started")}
                />{" "}
                about the site: something wrong in its chart, or an idea.
              </p>
            </section>
          )}

          <section className="block">
            <button className="link danger" onClick={remove}>Delete this jumper</button>
          </section>
        </aside>
      </main>
    </div>
  );
}
