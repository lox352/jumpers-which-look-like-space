import { useEffect, useMemo, useState } from "react";
import { Mannequin, ShapeEntry, loadMannequin, loadShape, loadShapeIndex } from "../assets";
import { BackNeck, Construction, Direction, bottomUp, knit, twinned } from "../garment/garment";
import { Gauge, defaultGauge, sizeById } from "../garment/sizes";
import { transferShape } from "../garment/transfer";

/*
 * A jumper's stitches, and where they lie on a body: the shape settled for
 * its yoke and size at the standard tension, carried over to its own if
 * another (see transfer.ts). Shared by the designer and a jumper's pages.
 *
 * Knitted from the bottom up, a jumper is the one from the top down turned
 * over (see garment's bottomUp), each stitch where its twin is. That one is
 * the `shape`: what is settled on a body, and what the sky is laid on. The
 * `garment` is the one knitted, drawn and charted, from the top down the
 * same jumper.
 */
export function useBody(construction: Construction, sizeId: string, gauge: Gauge, backNeck: BackNeck, direction: Direction = "down") {
  const [shapeIndex, setShapeIndex] = useState<Record<string, ShapeEntry>>();
  useEffect(() => { loadShapeIndex().then(setShapeIndex); }, []);
  // A level neck's shapes are its own: see scripts/settle.ts.
  const key = `${construction}-${sizeId}${backNeck === "level" ? "-level" : ""}`;
  const entry = shapeIndex?.[key];
  const { stitches, rows } = gauge;
  const standard = stitches === defaultGauge.stitches && rows === defaultGauge.rows;
  // The jumper at the standard tension, which is the one settled on a body; and at this one, if another.
  const reference = useMemo(
    () => (shapeIndex ? knit(construction, sizeById(sizeId), defaultGauge, { wrist: entry?.wrist, backNeck }) : undefined),
    [shapeIndex, construction, sizeId, entry, backNeck],
  );
  const shape = useMemo(
    () => (standard ? reference : shapeIndex ? knit(construction, sizeById(sizeId), { stitches, rows }, { wrist: entry?.wrist, backNeck }) : undefined),
    [standard, reference, shapeIndex, construction, sizeId, stitches, rows, entry, backNeck],
  );
  // The settled shape, once asked for: positions if there is one, none if not.
  const [settled, setSettled] = useState<{ key: string; positions?: Float32Array }>();
  useEffect(() => {
    if (!reference) return;
    let live = true;
    loadShape(key, reference.count).then((positions) => { if (live) setSettled({ key, positions }); });
    return () => { live = false; };
  }, [reference, key]);
  // At another tension, the settled shape carried over to its stitches.
  const shapePositions = useMemo(() => {
    if (!shape || !reference) return undefined;
    const settledShape = settled?.key === key && settled.positions?.length === reference.count * 3 ? settled.positions : undefined;
    if (!settledShape) return shape.position;
    return shape === reference ? settledShape : transferShape(shape, reference, settledShape);
  }, [shape, reference, settled, key]);
  const isSettled = !!shape && shapePositions !== shape.position;
  // Whether the shape has been asked for: until it has, what lies where is not yet known.
  const shapeKnown = !!reference && settled?.key === key;

  // The jumper knitted: the shape itself, or turned over to be knitted from the bottom up, each stitch where its twin lies.
  const garment = useMemo(() => (shape && direction === "up" ? bottomUp(shape) : shape), [shape, direction]);
  const positions = useMemo(
    () => (garment?.twin && shapePositions ? twinned(garment.twin, shapePositions) : shapePositions),
    [garment, shapePositions],
  );

  const [mannequin, setMannequin] = useState<Mannequin>();
  useEffect(() => {
    let live = true;
    loadMannequin(sizeId).then((m) => { if (live) setMannequin(m); });
    return () => { live = false; };
  }, [sizeId]);

  return { key, entry, standard, shape, shapePositions, garment, positions, isSettled, shapeKnown, mannequin };
}
