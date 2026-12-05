import { useEffect, useRef, useState } from "react";
import { Garment } from "../garment/garment";
import { DIRECTIONS, PROJECTIONS, YOKES, defaultName, skyWords } from "./words";
import { Design } from "../state";

/*
 * Starting a jumper: naming it, seeing once more what it is, and being told
 * what can change of it afterwards - its colours and its embroidery - and
 * what cannot, being its stitches.
 */

interface Props {
  design: Design;
  garment: Garment;
  beads?: number;
  /** Whether the sky is laid on and can be written down. */
  ready: boolean;
  /** How far the sky is laid on, while it is being. */
  progress?: number;
  error?: string;
  onStart: (name: string) => void;
  onClose: () => void;
}

export function StartSheet({ design, garment, beads, ready, progress, error, onStart, onClose }: Props) {
  const [name, setName] = useState(() => defaultName(design, garment.size.chestCm));
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.select(); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const yoke = YOKES.find((y) => y.id === design.construction)!.name;
  const cast = PROJECTIONS.find((p) => p.id === design.projection)!.name;
  return (
    <div className="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="sheet" role="dialog" aria-modal="true" aria-labelledby="start-title" onSubmit={(e) => { e.preventDefault(); if (ready) onStart(name); }}>
        <h2 id="start-title">Start knitting</h2>
        <label className="field">
          <span>Call it</span>
          <input ref={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </label>
        <dl className="facts">
          <div><dt>Yoke</dt><dd>{yoke}</dd></div>
          <div><dt>Knitted</dt><dd>{DIRECTIONS.find((d) => d.id === design.direction)!.name}</dd></div>
          <div><dt>Chest</dt><dd>{garment.size.chestCm}cm</dd></div>
          <div><dt>Tension</dt><dd>{garment.gauge.stitches} sts, {garment.gauge.rows} rounds to 10cm</dd></div>
          <div><dt>Sky</dt><dd>{skyWords(design)}</dd></div>
          <div><dt>Cast from</dt><dd>{cast}</dd></div>
          <div><dt>Stars</dt><dd>{beads ?? "…"} beads, brighter than {design.magnitudeLimit.toFixed(1)}</dd></div>
          <div><dt>Stitches</dt><dd>{garment.count.toLocaleString()}</dd></div>
        </dl>
        <p className="note">
          Its stitches are written down as they are now, and stay so: nothing changed here, or on this site later, moves one. You can still change
          its yarns' colours as they are shown, and whether its constellations are embroidered. To change anything else, make a copy of it.
        </p>
        {error && <p className="note error">{error}</p>}
        <div className="sheet-actions">
          <button type="button" className="button ghost" onClick={onClose}>Not yet</button>
          <button type="submit" className="button" disabled={!ready}>
            {ready ? "Start knitting" : `Laying the sky on…${progress !== undefined ? ` ${Math.round(progress * 100)}%` : ""}`}
          </button>
        </div>
      </form>
    </div>
  );
}
