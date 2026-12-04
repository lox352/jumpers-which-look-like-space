import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mannequin, ShapeEntry, loadMannequin, loadShape, loadShapeIndex } from "./assets";
import { Construction, knit } from "./garment/garment";
import { GAUGE_LIMITS, Gauge, defaultGauge, gaugeAllowed, sizeById, sizes } from "./garment/sizes";
import { transferShape } from "./garment/transfer";
import { yarnFor } from "./pattern/instructions";
import { BEAD_SIZES, BEAD_TONES, Bead, HALFTONE, chartSky, floats, metres } from "./sky/chart";
import { fromTheAxis, outermost, prepare, radial, sheetsOf } from "./sky/projection";
import { Matrix, Vector, apply, axisAngle, multiply, mirrorOf, orthonormalise, presets, transpose } from "./sky/rotation";
import { constellationAt } from "./sky/constellation";
import { PIECE_NAMES, roundNumber } from "./pattern/instructions";
import { Design, initialDesign, keep } from "./state";
import { Chart } from "./ui/Chart";
import { Pattern } from "./ui/Pattern";
import { Stretch, embroider, threadMetres } from "./sky/embroidery";
import { asHex, raDec, testColours } from "./sky/testSphere";
import { SkyGlobe } from "./ui/SkyGlobe";
import { SkyFromPlace } from "./ui/SkyFromPlace";
import { DragMode, Stage } from "./ui/Stage";
import { frames } from "./ui/knitting";
import type { SpreadKind, SpreadReply, SpreadRequest } from "./sky/spread.worker";

const YOKES: { id: Construction; name: string; note: string }[] = [
  { id: "round", name: "Round", note: "Increases spread round the whole yoke in a few rounds: the sky runs on unbroken over the shoulders." },
  { id: "fitted", name: "Fitted", note: "A round yoke shaped to the body: increases go where the shoulders need the room, the same either side." },
  { id: "raglan", name: "Raglan", note: "Four lines of two stitches from the neck to the underarms, a marker in each, increases either side." },
];

const PROJECTIONS = [
  { id: "radial" as const, name: "From the chest", note: "Each stitch shows the sky in its direction from the middle of the chest, as if the wearer stood in it." },
  { id: "even" as const, name: "Evenly spread", note: "Equal areas of knitting, as it hangs, hold equal areas of sky, as nearly as they can while each patch keeps its shape. Each sleeve shows the sky beside it, carried on from the side of the body, so a star near the side can be on the body and the sleeve. Each sleeve's sky runs out round the arm and folds back under it, mirrored, so there is no seam on the underside." },
  { id: "conformal" as const, name: "Conformal", note: "The knitting laid onto the sky keeping its shapes as it hangs, so a constellation looks as it does in the sky, only larger or smaller. Each round is close to a line of latitude, as on a hat. Each sleeve shows the sky beside it, carried on from the side of the body at the same scale, so a star near the side can be on the body and the sleeve. Each sleeve's sky runs out round the arm and folds back under it, mirrored, so there is no seam on the underside." },
];

/** Drags not yet applied to the sky. */
type Turning = { axis: Vector; angle: number }[];

export function App() {
  const [design, setDesign] = useState<Design>(initialDesign);
  const update = useCallback((patch: Partial<Design>) => setDesign((d) => ({ ...d, ...patch })), []);
  const setRotation = useCallback((rotation: Matrix) => update({ rotation }), [update]);
  const setGauge = useCallback((gauge: Gauge) => { if (gaugeAllowed(gauge)) update({ gauge }); }, [update]);
  useEffect(() => {
    const t = window.setTimeout(() => keep(design), 250);
    return () => window.clearTimeout(t);
  }, [design]);

  const [view, setView] = useState<"body" | "chart" | "pattern">("body");
  const [drag, setDrag] = useState<DragMode>("sky");
  const [showBody, setShowBody] = useState(true);

  // The knitting, and where it lies on a body.
  const [shapeIndex, setShapeIndex] = useState<Record<string, ShapeEntry>>();
  useEffect(() => { loadShapeIndex().then(setShapeIndex); }, []);
  const key = `${design.construction}-${design.size}`;
  const entry = shapeIndex?.[key];
  const standard = design.gauge.stitches === defaultGauge.stitches && design.gauge.rows === defaultGauge.rows;
  const gaugeKey = standard ? "" : `-${design.gauge.stitches}x${design.gauge.rows}`;
  // The jumper at the standard tension, which is the one settled on a body; and at this one, if another.
  const reference = useMemo(
    () => (shapeIndex ? knit(design.construction, sizeById(design.size), defaultGauge, { wrist: entry?.wrist }) : undefined),
    [shapeIndex, design.construction, design.size, entry],
  );
  const garment = useMemo(
    () => (standard ? reference : shapeIndex ? knit(design.construction, sizeById(design.size), design.gauge, { wrist: entry?.wrist }) : undefined),
    [standard, reference, shapeIndex, design.construction, design.size, design.gauge, entry],
  );
  const [settled, setSettled] = useState<{ key: string; positions: Float32Array } | undefined>();
  useEffect(() => {
    if (!reference) return;
    let live = true;
    loadShape(key, reference.count).then((positions) => { if (live) setSettled(positions ? { key, positions } : undefined); });
    return () => { live = false; };
  }, [reference, key]);
  // At another tension, the settled shape carried over to its stitches.
  const positions = useMemo(() => {
    if (!garment || !reference) return undefined;
    const shape = settled?.key === key && settled.positions.length === reference.count * 3 ? settled.positions : undefined;
    if (!shape) return garment.position;
    return garment === reference ? shape : transferShape(garment, reference, shape);
  }, [garment, reference, settled, key]);
  const isSettled = !!garment && positions !== garment.position;

  const [mannequin, setMannequin] = useState<Mannequin>();
  useEffect(() => {
    let live = true;
    loadMannequin(design.size).then((m) => { if (live) setMannequin(m); });
    return () => { live = false; };
  }, [design.size]);

  const stitchFrames = useMemo(() => (garment && positions ? frames(garment, positions) : undefined), [garment, positions]);

  // Which way each stitch looks.
  const radialDirections = useMemo(() => (garment && positions ? radial(garment, positions) : undefined), [garment, positions]);
  // The even and conformal projections are worked out away from the page: see spread.worker.
  const spreadKind: SpreadKind | undefined = design.projection === "even" || design.projection === "conformal" ? design.projection : undefined;
  const [spread, setSpread] = useState<{ for: Float32Array; kind: SpreadKind; directions: Float32Array }>();
  const [spreadProgress, setSpreadProgress] = useState<number>();
  const worker = useRef<Worker>();
  const requestId = useRef(0);
  useEffect(() => {
    if (!spreadKind || !garment || !positions) return;
    if (spread?.for === positions && spread.kind === spreadKind) return;
    worker.current ??= new Worker(new URL("./sky/spread.worker.ts", import.meta.url), { type: "module" });
    const id = ++requestId.current;
    setSpreadProgress(0);
    const w = worker.current;
    const listen = (e: MessageEvent<SpreadReply>) => {
      if (e.data.id !== requestId.current) return;
      if ("progress" in e.data) setSpreadProgress(e.data.progress);
      else {
        setSpread({ for: positions, kind: spreadKind, directions: e.data.directions });
        setSpreadProgress(undefined);
      }
    };
    w.addEventListener("message", listen);
    const request: SpreadRequest = { id, kind: spreadKind, construction: design.construction, size: design.size, gauge: design.gauge, wrist: entry?.wrist, positions: positions.slice() };
    w.postMessage(request, [request.positions.buffer]);
    return () => w.removeEventListener("message", listen);
  }, [spreadKind, garment, positions, design.construction, design.size, design.gauge, entry, spread]);
  useEffect(() => () => worker.current?.terminate(), []);

  const projection = useMemo(() => {
    if (!garment || !positions || !radialDirections) return undefined;
    const once = design.underArms === "once" ? fromTheAxis(garment, positions) : undefined;
    if (spreadKind && spread?.for === positions && spread.kind === spreadKind) {
      return prepare(spread.directions, { sheets: sheetsOf(garment), once });
    }
    return prepare(radialDirections, { shows: outermost(garment, positions, radialDirections), once });
  }, [garment, positions, radialDirections, spreadKind, spread, design.underArms]);
  const spreadPending = !!spreadKind && spreadProgress !== undefined;

  const sky = useMemo(
    () =>
      garment && projection
        ? chartSky(garment, projection.directions, projection.beads, {
          rotation: design.rotation, mirrored: design.mirrored, magnitudeLimit: design.magnitudeLimit, milkyWay: design.milkyWay, outline: design.outline,
        }, projection.once)
        : undefined,
    [garment, projection, design.rotation, design.mirrored, design.magnitudeLimit, design.milkyWay, design.outline],
  );

  const embroidery = useMemo(
    () => (design.embroidery && garment && positions && projection ? embroider(garment, positions, projection.beads, design.rotation, design.mirrored, projection.once) : undefined),
    [design.embroidery, garment, positions, projection, design.rotation, design.mirrored],
  );
  const noLines = useMemo(() => [] as Stretch[], []);
  const noBeads = useMemo(() => [] as Bead[], []);

  // Where in the sky a stitch looks, and the constellation there.
  const skyAt = useCallback((s: number) => {
    if (!projection || s < 0) return undefined;
    const d = projection.directions;
    if (!d[3 * s] && !d[3 * s + 1] && !d[3 * s + 2]) return undefined;
    const v = apply(multiply(design.rotation, mirrorOf(design.mirrored)), [d[3 * s], d[3 * s + 1], d[3 * s + 2]]);
    const [ra, dec] = raDec(...v);
    const h = Math.floor(ra / 15), m = Math.floor((ra / 15 - h) * 60);
    return {
      constellation: constellationAt(...v)?.name,
      at: `${h}h ${String(m).padStart(2, "0")}m, ${dec >= 0 ? "+" : "−"}${Math.abs(Math.round(dec))}°`,
    };
  }, [projection, design.rotation, design.mirrored]);
  const constellationOf = useCallback((s: number) => {
    const sky = skyAt(s);
    return sky?.constellation && `${sky.constellation}, looking out at ${sky.at}`;
  }, [skyAt]);
  const [picked, setPicked] = useState(-1);
  useEffect(() => setPicked(-1), [garment]);
  const pickedSky = skyAt(picked);

  // The test sphere, in the sky's place.
  const testSphere = useMemo(
    () => (design.testSphere && garment && projection ? testColours(garment, projection.directions, design.rotation, design.mirrored) : undefined),
    [design.testSphere, garment, projection, design.rotation, design.mirrored],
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

  const [copied, setCopied] = useState(false);
  const share = () => {
    keep(design);
    navigator.clipboard?.writeText(window.location.href).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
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
        <div className="segmented" role="group" aria-label="View">
          <button aria-pressed={view === "body"} onClick={() => setView("body")}>On the body</button>
          <button aria-pressed={view === "chart"} onClick={() => setView("chart")}>Chart</button>
          <button aria-pressed={view === "pattern"} onClick={() => setView("pattern")}>Pattern</button>
        </div>
        <button className="share" onClick={share}>{copied ? "Link copied" : "Copy link"}</button>
      </header>

      <main className="workspace">
        <section className={`viewport view-${view}`} aria-label={view === "body" ? "The jumper on a body" : view === "chart" ? "The chart" : "The pattern"}>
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
                onPick={setPicked}
                picked={picked}
              />
              {picked >= 0 && garment && (
                <div className="overlay pick-card" role="status">
                  <button className="knit-close" onClick={() => setPicked(-1)} aria-label="Close">×</button>
                  <strong>{pickedSky?.constellation ?? (pickedSky ? "Between the constellations" : "Ribbing: no sky")}</strong>
                  <span className="quiet">
                    {PIECE_NAMES[garment.rounds[garment.round[picked]].piece]}, round {roundNumber(garment, garment.round[picked])}, stitch{" "}
                    {picked - garment.rounds[garment.round[picked]].start + 1}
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
              <div className="overlay top-right">
                {isSettled && (
                  <label className="check">
                    <input type="checkbox" checked={showBody} onChange={(e) => setShowBody(e.target.checked)} />
                    Body
                  </label>
                )}
              </div>
              <p className="overlay bottom-left hint">
                {drag === "sky"
                  ? "Drag across the jumper to turn the sky inside it, or twist two fingers on it to turn the sky round. Right-drag to look round."
                  : "Drag to look round the jumper. Scroll or pinch to come closer."}
                {!isSettled && " Drawn, not settled on a body: no shape has been settled for this one yet."}
              </p>
              {spreadPending && (
                <p className="overlay bottom-right working">
                  {spreadKind === "conformal" ? "Laying the sky on conformally…" : "Spreading the sky evenly…"} {Math.round((spreadProgress ?? 0) * 100)}%
                </p>
              )}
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
              progressKey={`jumpers.knitting.${key}${gaugeKey}`}
            />
          )}
          {view === "pattern" && garment && sky && floatReport && yarnMetres && (
            <Pattern
              garment={garment}
              beads={sky.beads}
              yarnMetres={yarnMetres}
              floats={floatReport}
              embroidery={embroidery}
              rotation={design.rotation}
              night={design.night}
              milky={design.milky}
              thread={design.thread}
              onChart={() => setView("chart")}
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
              <span className="check-note">To see how the sky is laid on the jumper: a marked, coloured sphere in its place. For looking only; the pattern keeps the sky.</span>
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
            <p className="note first">
              The <button className="link" onClick={() => setView("chart")}>chart</button> has every stitch, and follows you round as you knit;
              the <button className="link" onClick={() => setView("pattern")}>pattern</button> has the rest, ready to print.
            </p>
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

          <footer className="credits">
            Stars and Milky Way from d3-celestial (Olaf Frohn, BSD-3). Bodies from Anny (NAVER Corp., Apache-2.0; MakeHuman assets, CC0).
          </footer>
        </aside>
      </main>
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
