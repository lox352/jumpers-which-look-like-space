import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Construction } from "./garment/garment";
import { GAUGE_LIMITS, Gauge, defaultGauge, gaugeAllowed, sizeById, sizes } from "./garment/sizes";
import { yarnFor } from "./pattern/instructions";
import { BEAD_SIZES, BEAD_TONES, Bead, HALFTONE, chartSky, floats, metres } from "./sky/chart";
import { fromTheAxis, outermost, prepare, radial, sheetsOf } from "./sky/projection";
import { fold } from "./sky/fold";
import { Matrix, Vector, apply, axisAngle, multiply, mirrorOf, orthonormalise, presets, transpose } from "./sky/rotation";
import { constellationAt } from "./sky/constellation";
import { stitchWhere } from "./pattern/sweatshop";
import { Design, keep, toAddress } from "./state";
import { Chart } from "./ui/Chart";
import { Stretch, embroider, threadMetres } from "./sky/embroidery";
import { carryEmbroidery, carrySky, carryThrees, twinOf } from "./sky/twins";
import { asHex, raDec, testColours } from "./sky/testSphere";
import { SkyGlobe } from "./ui/SkyGlobe";
import { SkyFromPlace } from "./ui/SkyFromPlace";
import { DragMode, Facing, Sides, Snapshot, Stage } from "./ui/Stage";
import { cardWords, drawCard } from "./ui/card";
import { copyWhenMade, linkWithCard } from "./ui/share";
import { frames } from "./ui/knitting";
import type { SpreadKind, SpreadReply, SpreadRequest } from "./sky/spread.worker";
import { useBody } from "./ui/useBody";
import { DIRECTIONS, PROJECTIONS, SLEEVES, YOKES, whereWords } from "./ui/words";
import { freeze } from "./jumpers/pack";
import { Project, oldProgress, startProject, tookIn } from "./jumpers/projects";
import { StartSheet } from "./ui/StartSheet";
import { SendNote } from "./ui/SendNote";
import { canSendNotes } from "./ui/note";

/** Drags not yet applied to the sky. */
type Turning = { axis: Vector; angle: number }[];

interface Props {
  /** The design to begin from. */
  initial: Design;
  /** The jumpers being knitted, for the way to them. */
  projects: Project[];
  onHome: () => void;
  /** A jumper started from this design: go to it. */
  onStarted: (id: string) => void;
  /** Start the design again from the defaults. */
  onReset: () => void;
}

/*
 * The designer: everything about a jumper that is decided before it is
 * started. Starting it writes its knitting down as a jumper of its own (see
 * jumpers/projects.ts), and from then on it is knitted from there.
 */
export function Designer({ initial, projects, onHome, onStarted, onReset }: Props) {
  const [design, setDesign] = useState<Design>(initial);
  const update = useCallback((patch: Partial<Design>) => setDesign((d) => ({ ...d, ...patch })), []);
  const setRotation = useCallback((rotation: Matrix) => update({ rotation }), [update]);
  const setGauge = useCallback((gauge: Gauge) => { if (gaugeAllowed(gauge)) update({ gauge }); }, [update]);
  useEffect(() => {
    const t = window.setTimeout(() => keep(design), 250);
    return () => window.clearTimeout(t);
  }, [design]);

  const [view, setView] = useState<"body" | "chart">("body");
  const [drag, setDrag] = useState<DragMode>("sky");
  const [facing, setFacing] = useState<Facing>();
  const [showBody, setShowBody] = useState(true);

  /*
   * The knitting, and where it lies on a body. The sky is laid on its shape,
   * the jumper from the top down, and carried over stitch by stitch to the
   * one knitted, if that is knitted from the bottom up: see sky/twins.
   */
  const { entry, standard, shape, shapePositions, garment, positions, isSettled, shapeKnown, mannequin } = useBody(
    design.construction, design.size, design.gauge, design.backNeck, design.direction,
  );

  const stitchFrames = useMemo(() => (garment && positions ? frames(garment, positions) : undefined), [garment, positions]);

  // Which way each stitch looks.
  const radialDirections = useMemo(() => (shape && shapePositions ? radial(shape, shapePositions) : undefined), [shape, shapePositions]);
  // The even and conformal projections are worked out away from the page: see spread.worker.
  const spreadKind: SpreadKind | undefined = design.projection === "even" || design.projection === "conformal" ? design.projection : undefined;
  const [spread, setSpread] = useState<{ for: Float32Array; kind: SpreadKind; directions: Float32Array }>();
  const [spreadProgress, setSpreadProgress] = useState<number>();
  const worker = useRef<Worker>();
  const requestId = useRef(0);
  useEffect(() => {
    if (!spreadKind || !shape || !shapePositions) return;
    if (spread?.for === shapePositions && spread.kind === spreadKind) return;
    worker.current ??= new Worker(new URL("./sky/spread.worker.ts", import.meta.url), { type: "module" });
    const id = ++requestId.current;
    setSpreadProgress(0);
    const w = worker.current;
    const listen = (e: MessageEvent<SpreadReply>) => {
      if (e.data.id !== requestId.current) return;
      if ("progress" in e.data) setSpreadProgress(e.data.progress);
      else {
        setSpread({ for: shapePositions, kind: spreadKind, directions: e.data.directions });
        setSpreadProgress(undefined);
      }
    };
    w.addEventListener("message", listen);
    const request: SpreadRequest = { id, kind: spreadKind, construction: design.construction, size: design.size, gauge: design.gauge, wrist: entry?.wrist, backNeck: design.backNeck, positions: shapePositions.slice() };
    w.postMessage(request, [request.positions.buffer]);
    return () => w.removeEventListener("message", listen);
  }, [spreadKind, shape, shapePositions, design.construction, design.size, design.gauge, design.backNeck, entry, spread]);
  useEffect(() => () => worker.current?.terminate(), []);

  const projection = useMemo(() => {
    if (!shape || !shapePositions || !radialDirections) return undefined;
    const once = design.underArms === "once" ? fromTheAxis(shape, shapePositions) : undefined;
    if (spreadKind && spread?.for === shapePositions && spread.kind === spreadKind) {
      // Each sleeve's sky comes cut down its underarm: folded there unless the design keeps the seam.
      const folded = design.sleeves !== "seam";
      return prepare(folded ? fold(shape, spread.directions.slice()) : spread.directions, { sheets: sheetsOf(shape, folded), once });
    }
    return prepare(radialDirections, { shows: outermost(shape, shapePositions, radialDirections), once });
  }, [shape, shapePositions, radialDirections, spreadKind, spread, design.underArms, design.sleeves]);
  const spreadPending = !!spreadKind && spreadProgress !== undefined;
  // Whether the sky on the knitting is the one chosen, laid on the jumper as it lies on its body: only then can it be started.
  const skyReady = shapeKnown && !!projection && (!spreadKind || (!!spread && spread.for === shapePositions && spread.kind === spreadKind));

  const sky = useMemo(
    () =>
      shape && garment && projection
        ? carrySky(garment, chartSky(shape, projection.directions, projection.beads, {
          rotation: design.rotation, mirrored: design.mirrored, magnitudeLimit: design.magnitudeLimit, milkyWay: design.milkyWay, outline: design.outline,
        }, projection.once))
        : undefined,
    [shape, garment, projection, design.rotation, design.mirrored, design.magnitudeLimit, design.milkyWay, design.outline],
  );

  // The embroidery, laid on the shape and carried over to the knitting, as the sky is.
  const embroiderAll = useCallback(
    () => (shape && garment && shapePositions && projection
      ? carryEmbroidery(garment, embroider(shape, shapePositions, projection.beads, design.rotation, design.mirrored, projection.once))
      : undefined),
    [shape, garment, shapePositions, projection, design.rotation, design.mirrored],
  );
  const embroidery = useMemo(() => (design.embroidery ? embroiderAll() : undefined), [design.embroidery, embroiderAll]);
  const noLines = useMemo(() => [] as Stretch[], []);
  const noBeads = useMemo(() => [] as Bead[], []);

  // Where in the sky a stitch looks, and the constellation there: its twin's, knitted from the bottom up.
  const skyAt = useCallback((stitch: number) => {
    if (!projection || !garment || stitch < 0) return undefined;
    const s = twinOf(garment, stitch);
    const d = projection.directions;
    if (!d[3 * s] && !d[3 * s + 1] && !d[3 * s + 2]) return undefined;
    const v = apply(multiply(design.rotation, mirrorOf(design.mirrored)), [d[3 * s], d[3 * s + 1], d[3 * s + 2]]);
    const [ra, dec] = raDec(...v);
    const h = Math.floor(ra / 15), m = Math.floor((ra / 15 - h) * 60);
    return {
      constellation: constellationAt(...v)?.name,
      at: `${h}h ${String(m).padStart(2, "0")}m, ${dec >= 0 ? "+" : "−"}${Math.abs(Math.round(dec))}°`,
    };
  }, [projection, garment, design.rotation, design.mirrored]);
  const constellationOf = useCallback((s: number) => {
    const sky = skyAt(s);
    return sky?.constellation && `${sky.constellation}, looking out at ${sky.at}`;
  }, [skyAt]);
  const [picked, setPicked] = useState(-1);
  useEffect(() => setPicked(-1), [garment]);
  const pickedSky = skyAt(picked);

  // The test sphere, in the sky's place.
  const testSphere = useMemo(
    () => (design.testSphere && shape && garment && projection
      ? carryThrees(garment, testColours(shape, projection.directions, design.rotation, design.mirrored))
      : undefined),
    [design.testSphere, shape, garment, projection, design.rotation, design.mirrored],
  );
  const testHex = useMemo(() => (testSphere ? asHex(testSphere) : undefined), [testSphere]);

  // Turning the sky: drags gathered and applied once a frame.
  const turning = useRef<Turning>([]);
  const frame = useRef(0);
  const turn = useCallback((axis: Vector, angle: number) => {
    turning.current.push({ axis, angle });
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const turns = turning.current;
      turning.current = [];
      setDesign((d) => {
        const mirror = mirrorOf(d.mirrored);
        let rotation: Matrix = d.rotation;
        for (const { axis: a, angle: t } of turns) {
          // Content at v moves to Rv: the sky now at v is what was at R^-1 v.
          rotation = multiply(multiply(multiply(rotation, mirror), transpose(axisAngle(a, t))), mirror);
        }
        // Turned by hand, the sky is no longer the one over a place.
        return { ...d, rotation: orthonormalise(rotation), source: undefined };
      });
    });
  }, []);

  const tally = useMemo(() => {
    const counts = BEAD_SIZES.map(() => BEAD_TONES.map(() => 0));
    for (const b of sky?.beads ?? []) counts[b.size][b.tone]++;
    return counts;
  }, [sky]);
  const floatReport = useMemo(() => (garment && sky ? floats(garment, sky.yarn) : undefined), [garment, sky]);
  const yarnMetres = useMemo(() => (garment && sky ? metres(garment, sky.yarn) : undefined), [garment, sky]);
  const activePreset = presets.find((p) => p.matrix.every((v, k) => Math.abs(v - design.rotation[k]) < 1e-3));

  // Starting it: its knitting written down, as it is now.
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string>();
  const start = useCallback((name: string, progress = 0) => {
    if (!skyReady || !garment || !projection || !sky) return;
    try {
      const lines = embroidery ?? embroiderAll();
      if (!lines) return;
      const knitting = freeze(garment, sky.yarn, sky.beads, lines, carryThrees(garment, projection.directions), design.rotation, design.mirrored);
      const project = startProject({ name, design: toAddress({ ...design, testSphere: false }), garment, knitting, progress, at: whereWords(garment, progress) });
      onStarted(project.id);
    } catch (e) {
      setStartError(e instanceof Error ? e.message : String(e));
    }
  }, [skyReady, garment, projection, sky, embroidery, embroiderAll, design, onStarted]);

  // Knitting followed before jumpers were kept as jumpers, for this design: kept now as a jumper of its own.
  // Every jumper then was knitted from the top down, with a level neck.
  const takingIn = useRef(false);
  useEffect(() => {
    if (takingIn.current || !skyReady || projects.length > 0 || design.direction !== "down" || design.backNeck !== "level") return;
    const was = oldProgress(design.construction, design.size, design.gauge, standard);
    if (!was) return;
    takingIn.current = true;
    tookIn();
    start("My jumper", was);
  }, [skyReady, projects.length, design.direction, design.backNeck, design.construction, design.size, design.gauge, standard, start]);

  // The way to draw the jumper for a design's card, while it is on screen: see card.
  const snapshot = useRef<Snapshot | undefined>(undefined);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    // For the scripts that draw the site's own card: the design on screen's, as a data URL.
    const hooks = window as unknown as { __card?: () => Promise<string | undefined> };
    hooks.__card = async () => {
      const blob = await drawCard(snapshot.current);
      if (!blob) return undefined;
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(blob);
      });
    };
    return () => {
      delete hooks.__card;
    };
  }, []);

  // Copy link: a link that shows the design's card where it is posted, made while the button says so. See share.
  const [copied, setCopied] = useState<"no" | "making" | "yes">("no");
  const share = () => {
    if (copied === "making") return;
    keep(design);
    const plain = window.location.href;
    const link = linkWithCard(plain, toAddress(design), cardWords(design, sizeById(design.size).chestCm), drawCard(snapshot.current));
    setCopied("making");
    copyWhenMade(link)
      .then(() => {
        setCopied("yes");
        window.setTimeout(() => setCopied("no"), 1600);
      })
      .catch(async () => {
        setCopied("no");
        window.prompt("Copy this link", await link);
      });
  };

  const size = sizeById(design.size);

  return (
    <div className="app">
      <header className="masthead">
        <h1>
          <span className="mark" aria-hidden="true" />
          Jumpers which look like space
        </h1>
        {projects.length > 0 && (
          <button className="share quiet-button" onClick={onHome}>Your jumpers <span className="count">{projects.length}</span></button>
        )}
        <div className="segmented" role="group" aria-label="View">
          <button aria-pressed={view === "body"} onClick={() => setView("body")}>On the body</button>
          <button aria-pressed={view === "chart"} onClick={() => setView("chart")}>Chart</button>
        </div>
        <button className="share" onClick={share} aria-busy={copied === "making"}>
          {copied === "making" ? "Making link…" : copied === "yes" ? "Link copied" : "Copy link"}
        </button>
      </header>

      <main className="workspace">
        <section className={`viewport view-${view}`} aria-label={view === "body" ? "The jumper on a body" : "The chart"}>
          {view === "body" && garment && positions && stitchFrames && sky && (
            <>
              <Stage
                garment={garment}
                positions={positions}
                frames={stitchFrames}
                yarn={sky.yarn}
                beads={testSphere ? noBeads : sky.beads}
                embroidery={embroidery?.stretches ?? noLines}
                thread={design.thread}
                night={design.night}
                milky={design.milky}
                colours={testSphere}
                mannequin={isSettled ? mannequin : undefined}
                showBody={showBody}
                drag={drag}
                onTurn={turn}
                facing={facing}
                onPick={setPicked}
                picked={picked}
                snapshot={snapshot}
              />
              {picked >= 0 && garment && (
                <div className="overlay pick-card" role="status">
                  <button className="knit-close" onClick={() => setPicked(-1)} aria-label="Close">×</button>
                  <strong>{pickedSky?.constellation ?? (pickedSky ? "Between the constellations" : "Ribbing: no sky")}</strong>
                  <span className="quiet">
                    {stitchWhere(garment, picked)}
                    {pickedSky && ` · looking out at ${pickedSky.at}`}
                  </span>
                </div>
              )}
              <div className="overlay top-left">
                <div className="segmented small" role="group" aria-label="Dragging turns">
                  <span className="segmented-label">Drag turns</span>
                  <button aria-pressed={drag === "sky"} onClick={() => setDrag("sky")}>the sky</button>
                  <button aria-pressed={drag === "view"} onClick={() => setDrag("view")}>the view</button>
                </div>
              </div>
              <p className="overlay above-bottom hint">
                {drag === "sky"
                  ? "Drag across the jumper, or twist two fingers, to turn the sky inside it. Shift-drag to look round, right-drag to move the jumper."
                  : "Drag to look round the jumper, right-drag or two fingers to move it. Scroll or pinch to come closer; shift-drag spins the sky."}
                {!isSettled && " Drawn, not settled on a body: no shape has been settled for this one yet."}
              </p>
              <div className="overlay bottom-bar">
                <Sides onFace={setFacing} />
                <div className="bottom-bar-end">
                  {spreadPending && (
                    <p className="working">
                      {spreadKind === "conformal" ? "Laying the sky on conformally…" : "Spreading the sky evenly…"} {Math.round((spreadProgress ?? 0) * 100)}%
                    </p>
                  )}
                  {isSettled && (
                      <label className="check">
                        <input type="checkbox" checked={showBody} onChange={(e) => setShowBody(e.target.checked)} />
                        Body
                      </label>
                  )}
                </div>
              </div>
            </>
          )}
          {view === "chart" && garment && sky && (
            <Chart
              garment={garment}
              yarn={sky.yarn}
              beads={testSphere ? noBeads : sky.beads}
              embroidery={embroidery?.stretches ?? noLines}
              night={design.night}
              milky={design.milky}
              thread={design.thread}
              colours={testHex}
              constellationOf={constellationOf}
              onStart={() => setStarting(true)}
            />
          )}
          {!garment && <p className="loading">Casting on…</p>}
        </section>

        <aside className="panel">
          <section className="block">
            <h2><span className="step">1</span>Yoke</h2>
            <div className="choices">
              {YOKES.map((y) => (
                <button key={y.id} className="choice" aria-pressed={design.construction === y.id} onClick={() => update({ construction: y.id })}>
                  <YokeIcon kind={y.id} />
                  <span className="choice-name">{y.name}</span>
                </button>
              ))}
            </div>
            <p className="note">{YOKES.find((y) => y.id === design.construction)!.note}</p>
          </section>

          <section className="block">
            <h2><span className="step">2</span>Size</h2>
            <div className="chips" role="group" aria-label="Finished chest">
              {sizes.map((s) => (
                <button key={s.id} className="chip" aria-pressed={design.size === s.id} onClick={() => update({ size: s.id })}>{s.chestCm}</button>
              ))}
            </div>
            <p className="note">
              Finished chest in centimetres, worn with about 10cm of ease. Neck {size.neckCm}, upper arm {size.upperArmCm}, yoke {size.yokeDepthCm} deep,
              body {size.bodyLengthCm} and sleeves {size.sleeveLengthCm} from the underarm.
            </p>
            <h3>Tension</h3>
            <div className="tension">
              <Stepper label="Stitches" unit="to 10cm" value={design.gauge.stitches} limits={GAUGE_LIMITS.stitches}
                onChange={(stitches) => setGauge({ stitches, rows: Math.max(design.gauge.rows, stitches) })} />
              <Stepper label="Rounds" unit="to 10cm" value={design.gauge.rows} limits={[Math.max(GAUGE_LIMITS.rows[0], design.gauge.stitches), GAUGE_LIMITS.rows[1]]}
                onChange={(rows) => setGauge({ ...design.gauge, rows })} />
              {!standard && <button className="link" onClick={() => setGauge(defaultGauge)}>Standard</button>}
            </div>
            <p className="note">
              Over the colourwork, after blocking. About {yarnFor(design.gauge).weight} wool on {yarnFor(design.gauge).main} needles
              {garment && <>: {garment.counts.body} stitches round the body, {garment.rounds.length} rounds in all</>}.
            </p>
          </section>

          <section className="block">
            <h2><span className="step">3</span>Sky</h2>
            <SkyGlobe rotation={design.rotation} mirrored={design.mirrored} night={design.night} milky={design.milky} testSphere={design.testSphere} onTurn={turn} />
            <p className="note">Drag either disc, or the jumper itself, to turn the sky inside it.</p>
            <SkyFromPlace source={design.source} rotation={design.rotation} onSource={(source) => update({ source })} onRotation={setRotation} />
            <ul className="presets">
              {presets.map((p) => (
                <li key={p.id}>
                  <button className="preset" aria-pressed={activePreset?.id === p.id} onClick={() => update({ rotation: p.matrix, source: undefined })}>
                    <span className="preset-name">{p.name}</span>
                    <span className="preset-note">{p.note}</span>
                  </button>
                </li>
              ))}
            </ul>
            <label className="check">
              <input type="checkbox" checked={design.mirrored} onChange={(e) => update({ mirrored: e.target.checked })} />
              As seen from Earth
              <span className="check-note">Constellations read as they do overhead, not reversed as on a celestial globe.</span>
            </label>
            <label className="check">
              <input type="checkbox" checked={design.testSphere} onChange={(e) => update({ testSphere: e.target.checked })} />
              Test sphere
              <span className="check-note">To see how the sky is laid on the jumper: a marked, coloured sphere in its place. For looking only; the chart keeps the sky.</span>
            </label>
            <h3>Cast from</h3>
            <div className="segmented wide" role="group" aria-label="Projection">
              {PROJECTIONS.map((p) => (
                <button key={p.id} aria-pressed={design.projection === p.id} onClick={() => update({ projection: p.id })}>{p.name}</button>
              ))}
            </div>
            <p className="note">
              {PROJECTIONS.find((p) => p.id === design.projection)!.note}
            </p>
            {spreadKind && (
              <>
                <h3>Under the sleeves</h3>
                <div className="segmented wide" role="group" aria-label="Sleeves">
                  {SLEEVES.map((s) => (
                    <button key={s.id} aria-pressed={design.sleeves === s.id} onClick={() => update({ sleeves: s.id })}>{s.name}</button>
                  ))}
                </div>
                <p className="note">{SLEEVES.find((s) => s.id === design.sleeves)!.note}</p>
              </>
            )}
          </section>

          <section className="block">
            <h2><span className="step">4</span>Milky Way</h2>
            <div className="segmented wide" role="group" aria-label="Milky Way">
              <button aria-pressed={design.milkyWay === "solid"} onClick={() => update({ milkyWay: "solid" })}>Solid band</button>
              <button aria-pressed={design.milkyWay === "halftone"} onClick={() => update({ milkyWay: "halftone" })}>Halftone</button>
            </div>
            {design.milkyWay === "solid" ? (
              <label className="range">
                <span>Edge <output>{["", "widest", "wide", "middle", "narrow", "core"][design.outline]}</output></span>
                <input type="range" min={1} max={5} step={1} value={design.outline} onChange={(e) => update({ outline: Number(e.target.value) })} />
              </label>
            ) : (
              <p className="note">Five brightnesses dithered in the two yarns: {HALFTONE.slice(1).map((h) => `${Math.round(h * 100)}%`).join(", ")} Milky Way.</p>
            )}
            <div className="yarns">
              <label className="yarn">
                <input type="color" value={design.night} onChange={(e) => update({ night: e.target.value })} />
                <span>Night<small>{yarnMetres ? `about ${yarnMetres[0]}m` : ""}</small></span>
              </label>
              <label className="yarn">
                <input type="color" value={design.milky} onChange={(e) => update({ milky: e.target.value })} />
                <span>Milky Way<small>{yarnMetres ? `about ${yarnMetres[1]}m` : ""}</small></span>
              </label>
            </div>
          </section>

          <section className="block">
            <h2><span className="step">5</span>Stars</h2>
            <label className="range">
              <span>Brighter than magnitude <output>{design.magnitudeLimit.toFixed(1)}</output></span>
              <input type="range" min={1} max={5.5} step={0.1} value={design.magnitudeLimit} onChange={(e) => update({ magnitudeLimit: Number(e.target.value) })} />
            </label>
            <h3>Under the arms</h3>
            <div className="segmented wide" role="group" aria-label="Stars under the arms">
              <button aria-pressed={design.underArms === "both"} onClick={() => update({ underArms: "both" })}>Body and sleeves</button>
              <button aria-pressed={design.underArms === "once"} onClick={() => update({ underArms: "once" })}>Once, farthest out</button>
            </div>
            <p className="note">
              {design.underArms === "both"
                ? design.projection === "radial"
                  ? "The side of the body under each arm looks out at the same sky as the sleeve over it. Both take its stars, so they show when an arm is raised."
                  : design.sleeves === "seam"
                    ? "A star can lie in more than one place: on a sleeve and on the side of the body under it, which look out at the same sky. It is beaded in each, so it shows wherever the arm is."
                    : "A star can lie in more than one place: on a sleeve and on the side of the body under it, which look out at the same sky, and on both halves of a sleeve, whose sky folds back under the arm. It is beaded in each, so it shows wherever the arm is."
                : "Each star gets one bead. Where it could go in more than one place, it goes on whichever lies farthest out from the middle of the jumper: as it hangs, usually the outside of the sleeve. The figures' embroidery follows the beads."}
            </p>
            {sky && (
              <table className="tally">
                <thead>
                  <tr>
                    <th scope="col">Beads</th>
                    {BEAD_TONES.map((t) => (
                      <th scope="col" key={t.name} title={t.note}><span className="swatch" style={{ background: t.colour }} />{t.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {BEAD_SIZES.map((s, i) => (
                    <tr key={s.name}>
                      <th scope="row" title={s.note}>{s.name}</th>
                      {tally[i].map((n, j) => <td key={j}>{n || "·"}</td>)}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr><th scope="row">All</th><td colSpan={4}>{sky.beads.length} beads</td></tr>
                </tfoot>
              </table>
            )}
            <label className="check embroider">
              <input type="checkbox" checked={design.embroidery} onChange={(e) => update({ embroidery: e.target.checked })} />
              Embroider the constellations
              <span className="check-note">Their figures in chain stitch over the knitting, from bead to bead, once it is done.</span>
            </label>
            {design.embroidery && (
              <div className="yarns">
                <label className="yarn">
                  <input type="color" value={design.thread} onChange={(e) => update({ thread: e.target.value })} />
                  <span>Thread<small>{embroidery ? `about ${threadMetres(embroidery)}m, ${embroidery.figures} figures` : ""}</small></span>
                </label>
              </div>
            )}
            {sky && (
              <p className="note">
                {sky.lost > 0 && `${sky.lost} star${sky.lost === 1 ? "" : "s"} fall into the neck, the hem or a cuff. `}
                {sky.hidden > 0 && `${sky.hidden} share a stitch with a brighter one and are left out.`}
              </p>
            )}
          </section>

          <section className="block">
            <h2><span className="step">6</span>Knitting it</h2>
            <div className="segmented wide" role="group" aria-label="Which way it is knitted">
              {DIRECTIONS.map((d) => (
                <button key={d.id} aria-pressed={design.direction === d.id} onClick={() => update({ direction: d.id })}>{d.name}</button>
              ))}
            </div>
            <p className="note">{DIRECTIONS.find((d) => d.id === design.direction)!.note}</p>
            <p className="note">
              The <button className="link" onClick={() => setView("chart")}>chart</button> has every stitch. Start knitting it,
              and it is kept as a jumper of its own: its stitches written down as they are, to follow round a stitch at a time,
              with what to buy and how to finish it.
            </p>
            <button className="button wide" onClick={() => setStarting(true)}>Start knitting this jumper</button>
            {floatReport && garment && (
              <dl className="facts">
                <div><dt>Stitches</dt><dd>{garment.count.toLocaleString()}</dd></div>
                <div><dt>Two-colour rounds</dt><dd>{floatReport.twoColourRounds} of {floatReport.fabricRounds}</dd></div>
                <div><dt>Longest float</dt><dd>{floatReport.longest} stitches</dd></div>
                <div><dt>Floats to catch</dt><dd>{floatReport.catches ? `${floatReport.catches}, in ${floatReport.roundsOver} rounds` : "none over 7"}</dd></div>
                <div><dt>Tension</dt><dd>{garment.gauge.stitches} sts, {garment.gauge.rows} rounds to 10cm</dd></div>
              </dl>
            )}
          </section>

          <button className="button ghost wide" onClick={onReset}>Reset to defaults</button>
          <p className="note">Every choice above back as it first was. Your jumpers are kept.</p>

          {projects.length > 0 && (
            <p className="note">
              <button className="link" onClick={onHome}>Your jumpers</button>: {projects.length === 1 ? "one" : projects.length} on the needles or done.
            </p>
          )}
          {canSendNotes() && (
            <p className="note">
              <SendNote className="link" about="this design" link={() => window.location.href} /> about the site: something not right, an idea, or a jumper you've knitted.
            </p>
          )}
          <footer className="credits">
            Stars and Milky Way from d3-celestial (Olaf Frohn, BSD-3). Bodies from Anny (NAVER Corp., Apache-2.0; MakeHuman assets, CC0).
          </footer>
        </aside>
      </main>
      {starting && garment && (
        <StartSheet
          design={design}
          garment={garment}
          beads={sky?.beads.length}
          ready={skyReady}
          progress={spreadProgress}
          error={startError}
          onStart={(name) => start(name)}
          onClose={() => { setStarting(false); setStartError(undefined); }}
        />
      )}
    </div>
  );
}

function YokeIcon({ kind }: { kind: Construction }) {
  // The yoke from above: the neck, and where its increases lie.
  const lines = kind === "raglan" ? [45, 135, 225, 315] : kind === "fitted" ? [45, 135, 225, 315] : [];
  const rings = kind === "round" ? [0.42, 0.56, 0.7, 0.84] : kind === "fitted" ? [0.42, 0.56] : [];
  return (
    <svg viewBox="-1 -1 2 2" className="yoke-icon" aria-hidden="true">
      <circle r="0.95" className="yoke-outline" />
      <circle r="0.28" className="yoke-neck" />
      {rings.map((r) => <circle key={r} r={r} className="yoke-ring" />)}
      {lines.map((a) => {
        const t = (a * Math.PI) / 180;
        const from = kind === "fitted" ? 0.62 : 0.3;
        return <line key={a} x1={Math.cos(t) * from} y1={Math.sin(t) * from} x2={Math.cos(t) * 0.95} y2={Math.sin(t) * 0.95} className="yoke-line" />;
      })}
    </svg>
  );
}

/** A whole number, a step up or down at a time, or typed. */
function Stepper({ label, unit, value, limits, onChange }: { label: string; unit: string; value: number; limits: readonly [number, number]; onChange: (v: number) => void }) {
  const [lo, hi] = limits;
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = (v: number) => { if (Number.isInteger(v) && v >= lo && v <= hi) onChange(v); else setText(String(value)); };
  return (
    <div className="stepper">
      <span className="stepper-label">{label}</span>
      <div className="stepper-row">
        <button onClick={() => commit(value - 1)} disabled={value <= lo} aria-label={`Fewer ${label.toLowerCase()}`}>−</button>
        <input inputMode="numeric" value={text} aria-label={`${label} ${unit}`}
          onChange={(e) => setText(e.target.value)} onBlur={() => commit(Number(text))} onKeyDown={(e) => { if (e.key === "Enter") commit(Number(text)); }} />
        <button onClick={() => commit(value + 1)} disabled={value >= hi} aria-label={`More ${label.toLowerCase()}`}>+</button>
      </div>
      <span className="stepper-unit">{unit}</span>
    </div>
  );
}
