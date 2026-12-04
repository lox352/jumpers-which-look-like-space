import { useEffect, useMemo, useRef, useState } from "react";
import { Garment, Kind, Piece } from "../garment/garment";
import { BEAD_SIZES, BEAD_TONES, Bead } from "../sky/chart";

/*
 * The pattern as a knitter reads it. The yoke as a disc seen from above, the
 * neck in the middle and the front at the foot; under it, the body opened
 * out from the back, its front in the middle, between the sleeves, each
 * round of a sleeve centred on the top of the arm. One square a stitch, in
 * its yarn; a bead a dot.
 */

interface Props {
  garment: Garment;
  yarn: Uint8Array;
  beads: Bead[];
  night: string;
  milky: string;
}

const hex = (c: string): [number, number, number] => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)) as [number, number, number];

interface Layout {
  width: number;
  height: number;
  /** Which stitch a cell of the chart is, or -1. */
  cells: Int32Array;
  /** Where each stitch's cell is centred, for its bead. */
  centres: Float32Array;
  cell: number;
}

const layOut = (g: Garment, cell: number): Layout => {
  const rowsOf = (pieces: number[]) => g.rounds.filter((r) => pieces.includes(r.piece));
  const yokeRounds = rowsOf([Piece.Neck, Piece.Yoke]);
  const bodyRounds = rowsOf([Piece.Body, Piece.Hem]);
  const rightRounds = rowsOf([Piece.SleeveRight, Piece.CuffRight]);
  const leftRounds = rowsOf([Piece.SleeveLeft, Piece.CuffLeft]);
  const h = cell * (g.rowCm / g.stitchCm);
  const widest = (rs: typeof yokeRounds) => Math.max(...rs.map((r) => r.length));
  const bodyW = widest(bodyRounds) * cell, sleeveW = widest(rightRounds) * cell;
  const gap = Math.max(12, cell * 8);
  // The yoke: the neck opening as wide as the neck is, then one ring a round.
  const neckRadius = (yokeRounds[0].length * cell) / (2 * Math.PI);
  const yokeRadius = neckRadius + yokeRounds.length * h;
  const width = Math.ceil(Math.max(bodyW + 2 * sleeveW + 2 * gap, 2 * yokeRadius) + 2 * gap);
  const lowerTop = Math.ceil(2 * yokeRadius + 2 * gap);
  const lowerRows = Math.max(bodyRounds.length, rightRounds.length);
  const height = Math.ceil(lowerTop + lowerRows * h + gap);
  const cells = new Int32Array(width * height).fill(-1);
  const centres = new Float32Array(g.count * 2);
  const cx = width / 2, cy = gap + yokeRadius;

  // The disc: rounds start at the middle of the back, at the top, and go round the wearer's right first: seen
  // from in front and above, that is anticlockwise.
  for (let y = 0; y < 2 * yokeRadius + 2; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - cx, dy = y + gap - 1 + 0.5 - cy;
      const rr = Math.hypot(dx, dy);
      const ring = Math.floor((rr - neckRadius) / h);
      if (ring < 0 || ring >= yokeRounds.length) continue;
      const round = yokeRounds[ring];
      const turn = ((Math.atan2(-dx, -dy) / (2 * Math.PI)) + 1) % 1;
      const k = Math.min(round.length - 1, Math.floor(turn * round.length));
      cells[(y + gap - 1) * width + x] = round.start + k;
    }
  }
  yokeRounds.forEach((round, ring) => {
    const rr = neckRadius + (ring + 0.5) * h;
    for (let k = 0; k < round.length; k++) {
      const a = ((k + 0.5) / round.length) * 2 * Math.PI;
      centres[2 * (round.start + k)] = cx - Math.sin(a) * rr;
      centres[2 * (round.start + k) + 1] = cy - Math.cos(a) * rr;
    }
  });
  // The body opens at the back, so drawn as knitted its front falls in the middle; a sleeve opens under the
  // arm, so the top of the arm does.
  const block = (rounds: typeof yokeRounds, left: number, w: number) => {
    rounds.forEach((round, row) => {
      const top = lowerTop + row * h;
      const span = round.length * cell;
      const x0 = left + (w - span) / 2;
      for (let k = 0; k < round.length; k++) {
        const i = round.start + k;
        const xa = Math.round(x0 + k * cell), xb = Math.round(x0 + (k + 1) * cell);
        const ya = Math.round(top), yb = Math.round(top + h);
        for (let y = ya; y < Math.max(yb, ya + 1); y++) for (let x = xa; x < Math.max(xb, xa + 1); x++) cells[y * width + x] = i;
        centres[2 * i] = x0 + (k + 0.5) * cell;
        centres[2 * i + 1] = top + h / 2;
      }
    });
  };
  const left = (width - (bodyW + 2 * sleeveW + 2 * gap)) / 2;
  block(rightRounds, left, sleeveW);
  block(bodyRounds, left + sleeveW + gap, bodyW);
  block(leftRounds, left + sleeveW + gap + bodyW + gap, sleeveW);
  return { width, height, cells, centres, cell };
};

const ZOOMS = [1, 2, 4];

export function Chart({ garment, yarn, beads, night, milky }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  const layout = useMemo(() => layOut(garment, 2 * zoom), [garment, zoom]);

  useEffect(() => {
    const c = canvas.current!;
    const { width, height, cells, centres } = layout;
    c.width = width;
    c.height = height;
    c.style.width = `${width}px`;
    c.style.height = `${height}px`;
    const ctx = c.getContext("2d")!;
    const image = ctx.createImageData(width, height);
    const N = hex(night), M = hex(milky);
    const rib = (i: number) => garment.kind[i] === Kind.Rib;
    for (let p = 0; p < cells.length; p++) {
      const i = cells[p];
      const o = 4 * p;
      if (i < 0) continue;
      const colour = yarn[i] ? M : N;
      const ribShade = rib(i) ? 0.82 : 1;
      image.data[o] = colour[0] * ribShade;
      image.data[o + 1] = colour[1] * ribShade;
      image.data[o + 2] = colour[2] * ribShade;
      image.data[o + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    for (const b of beads) {
      const x = centres[2 * b.stitch], y = centres[2 * b.stitch + 1];
      const r = Math.max(1.2, layout.cell * (b.size === 0 ? 1.1 : b.size === 1 ? 0.85 : 0.62));
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = BEAD_TONES[b.tone].colour;
      ctx.fill();
      if (layout.cell >= 4) {
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(0,0,0,0.45)";
        ctx.stroke();
      }
    }
  }, [layout, yarn, beads, night, milky, garment]);

  const download = () => {
    canvas.current?.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `jumper-chart-${garment.construction}-${garment.size.id}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  };

  return (
    <div className="chart">
      <div className="chart-tools">
        <div className="segmented small" role="group" aria-label="Zoom">
          {ZOOMS.map((z) => (
            <button key={z} aria-pressed={zoom === z} onClick={() => setZoom(z)}>{z}×</button>
          ))}
        </div>
        <ul className="chart-key">
          {BEAD_SIZES.map((s, k) => (
            <li key={s.name}><span className={`dot size-${k}`} />{s.name}</li>
          ))}
        </ul>
        <button className="link" onClick={download}>Download chart</button>
      </div>
      <div className="chart-scroll">
        <canvas ref={canvas} />
        <p className="chart-caption">
          Yoke from above, the front at the foot; body and sleeves opened out, the front of the body in the middle. One square a stitch; a dot a bead.
        </p>
      </div>
    </div>
  );
}
