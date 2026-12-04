import { Garment, Stitch } from "../../garment/garment";
import { ChartLayout } from "../../pattern/layout";
import { BEAD_TONES, Bead } from "../../sky/chart";

/*
 * The chart painted a piece at a time onto a canvas, as Sweat Shop's is:
 * only the rows and stitches that reach into the region asked for are
 * visited, so a frame of scrolling costs what is on screen, whatever the
 * size of the jumper.
 *
 * The layers, in order: the ground where the chart has no stitch, each
 * stitch in its yarn, the rules between cells, the stitch's mark, its bead,
 * the embroidery over it all, the veil over work done, and the round
 * numbers down the right-hand edge.
 */

export interface ChartScene {
  g: Garment;
  layout: ChartLayout;
  /** Each row's stitches, by row from 1, in order across the chart. */
  rows: Int32Array[];
  yarn: Uint8Array;
  beadAt: Map<number, Bead>;
  /** The embroidery's runs, as stitch ids. */
  embroidery: number[][];
  night: string;
  milky: string;
  thread: string;
}

export interface Geometry {
  /** A cell's size in CSS pixels. */
  cw: number;
  ch: number;
  /** Room round the cells, and for the round numbers on the right. */
  margin: number;
  gutter: number;
}

export const geometryFor = (g: Garment, cw: number): Geometry => ({
  cw,
  ch: cw * (g.rowCm / g.stitchCm),
  margin: Math.max(10, cw * 1.5),
  gutter: Math.max(30, cw * 3.2),
});

export const chartSize = (scene: ChartScene, geo: Geometry) => ({
  width: Math.ceil(2 * geo.margin + scene.layout.columns * geo.cw + geo.gutter),
  height: Math.ceil(2 * geo.margin + scene.layout.rows * geo.ch),
});

/** A cell's left and top edges on the chart: column 1 at the right, row 1 at the foot. */
export const cellAt = (scene: ChartScene, geo: Geometry, s: number) => ({
  x: geo.margin + (scene.layout.columns - scene.layout.column[s]) * geo.cw,
  y: geo.margin + (scene.layout.rows - scene.layout.row[s]) * geo.ch,
});

export const rowsOf = (g: Garment, layout: ChartLayout): Int32Array[] => {
  const counts = new Int32Array(layout.rows + 2);
  for (let s = 0; s < g.count; s++) if (layout.row[s]) counts[layout.row[s]]++;
  const rows = Array.from({ length: layout.rows + 1 }, (_, r) => new Int32Array(counts[r]));
  const fill = new Int32Array(layout.rows + 2);
  for (let s = 0; s < g.count; s++) {
    const r = layout.row[s];
    if (r) rows[r][fill[r]++] = s;
  }
  for (const row of rows) row.sort((a, b) => layout.column[a] - layout.column[b]);
  return rows;
};

/** The stitch under a point on the chart, or -1. */
export const stitchAt = (scene: ChartScene, geo: Geometry, x: number, y: number) => {
  const { layout } = scene;
  const r = layout.rows - Math.floor((y - geo.margin) / geo.ch);
  if (r < 1 || r > layout.rows) return -1;
  const c = layout.columns - (x - geo.margin) / geo.cw + 0.5;
  for (const s of scene.rows[r]) if (Math.abs(layout.column[s] - c) <= 0.5) return s;
  return -1;
};

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const inkOn = (hex: string) => (luminance(hex) > 0.45 ? "rgba(20, 20, 26, 0.9)" : "rgba(255, 255, 255, 0.92)");

export const COLOURS = {
  ground: "#dcd6cb",
  paper: "#efece6",
  rule: "rgba(0, 0, 0, 0.28)",
  heavy: "rgba(0, 0, 0, 0.62)",
  numbers: "#6d6961",
  accent: "#3242ff",
  ink: "#15151a",
};

/**
 * A stitch's mark in a unit cell, as Sweat Shop draws its symbols: a dot for
 * a purl, a leaning stroke for a decrease, a strand with a stitch lifted out
 * of it for a make-one (its top leaning the way it leans), a hanging loop
 * for a cast-on, and a stitch drawn up out of an edge for a pick-up.
 */
const mark = (ctx: CanvasRenderingContext2D, code: number, x: number, y: number, w: number, h: number) => {
  const near = 0.24, far = 0.76, mid = 0.5;
  const P = (u: number, v: number): [number, number] => [x + u * w, y + v * h];
  const line = (...pts: [number, number][]) => {
    ctx.beginPath();
    ctx.moveTo(...P(...pts[0]));
    for (const p of pts.slice(1)) ctx.lineTo(...P(...p));
    ctx.stroke();
  };
  switch (code) {
    case Stitch.Purl:
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) * 0.13, 0, Math.PI * 2);
      ctx.fill();
      break;
    case Stitch.K2tog: line([near, far], [far, near]); break;
    case Stitch.SSK: line([near, near], [far, far]); break;
    case Stitch.M1L: line([near, far], [far, far]); line([mid, far], [0.36, near]); break;
    case Stitch.M1R: line([near, far], [far, far]); line([mid, far], [0.64, near]); break;
    case Stitch.CastOn: {
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * Math.PI;
        const p = P(mid + 0.22 * Math.cos(a), 0.42 + 0.26 * Math.sin(a));
        if (i) ctx.lineTo(...p); else ctx.moveTo(...p);
      }
      ctx.stroke();
      line([near, 0.3], [far, 0.3]);
      break;
    }
    case Stitch.PickUp: {
      line([mid, far], [mid, mid]);
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI + (i / 8) * Math.PI;
        const p = P(mid + 0.17 * Math.cos(a), 0.42 + 0.2 * Math.sin(a));
        if (i) ctx.lineTo(...p); else ctx.moveTo(...p);
      }
      ctx.stroke();
      break;
    }
  }
};

/** A bead's dot, by its size, as a fraction of a cell. */
const BEAD_RADIUS = [0.4, 0.34, 0.28];

export interface Marks {
  /** The next stitch to knit, outlined; -1 for none. */
  next: number;
  /** Stitches before this are knitted, and veiled. */
  done: number;
  /** A stitch picked out on the chart, outlined dashed; -1 for none. */
  selected: number;
}

/**
 * Paints the part of the chart in view: `view` is its left and top on the
 * chart and its size, in CSS pixels, and the canvas is that size times `ratio`.
 */
export const paint = (
  ctx: CanvasRenderingContext2D,
  scene: ChartScene,
  geo: Geometry,
  view: { x: number; y: number; width: number; height: number },
  ratio: number,
  marks: Marks,
) => {
  const { layout, g } = scene;
  const { cw, ch, margin } = geo;
  ctx.setTransform(ratio, 0, 0, ratio, -view.x * ratio, -view.y * ratio);
  ctx.fillStyle = COLOURS.paper;
  ctx.fillRect(view.x, view.y, view.width, view.height);
  const width = layout.columns * cw, height = layout.rows * ch;
  ctx.fillStyle = COLOURS.ground;
  ctx.fillRect(margin, margin, width, height);

  const firstRow = Math.max(1, layout.rows - Math.floor((view.y + view.height - margin) / ch));
  const lastRow = Math.min(layout.rows, layout.rows - Math.floor((view.y - margin) / ch));
  const fromColumn = layout.columns - (view.x + view.width - margin) / cw - 1;
  const toColumn = layout.columns - (view.x - margin) / cw + 1;
  const visible = (s: number) => layout.column[s] >= fromColumn && layout.column[s] <= toColumn;
  const yarns = [scene.night, scene.milky];

  // The stitches in their yarns.
  for (let r = firstRow; r <= lastRow; r++) {
    for (const s of scene.rows[r]) {
      if (!visible(s)) continue;
      const { x, y } = cellAt(scene, geo, s);
      ctx.fillStyle = yarns[scene.yarn[s]];
      ctx.fillRect(x, y, cw + 0.5, ch + 0.5);
    }
  }

  // The rules between cells, every tenth heavier, counted from the chart's right and foot.
  if (cw >= 5) {
    ctx.lineWidth = 1 / ratio;
    const c0 = Math.max(0, Math.floor(fromColumn)), c1 = Math.min(layout.columns, Math.ceil(toColumn));
    for (const heavy of [false, true]) {
      ctx.strokeStyle = heavy ? COLOURS.heavy : COLOURS.rule;
      ctx.beginPath();
      for (let c = c0; c <= c1; c++) {
        if ((c % 10 === 0) !== heavy) continue;
        const x = margin + (layout.columns - c) * cw;
        ctx.moveTo(x, margin + (layout.rows - lastRow) * ch);
        ctx.lineTo(x, margin + (layout.rows - firstRow + 1) * ch);
      }
      for (let r = firstRow - 1; r <= lastRow; r++) {
        if ((r % 10 === 0) !== heavy) continue;
        const y = margin + (layout.rows - r) * ch;
        ctx.moveTo(Math.max(margin, view.x), y);
        ctx.lineTo(Math.min(margin + width, view.x + view.width), y);
      }
      ctx.stroke();
    }
  }

  // Marks and beads.
  if (cw >= 7) {
    ctx.lineWidth = Math.max(1, cw * 0.09);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let r = firstRow; r <= lastRow; r++) {
      for (const s of scene.rows[r]) {
        if (g.stitch[s] === Stitch.Knit || !visible(s)) continue;
        const { x, y } = cellAt(scene, geo, s);
        const ink = inkOn(yarns[scene.yarn[s]]);
        ctx.strokeStyle = ink;
        ctx.fillStyle = ink;
        mark(ctx, g.stitch[s], x, y, cw, ch);
      }
    }
  }
  for (let r = firstRow; r <= lastRow; r++) {
    for (const s of scene.rows[r]) {
      const bead = scene.beadAt.get(s);
      if (!bead || !visible(s)) continue;
      const { x, y } = cellAt(scene, geo, s);
      const radius = Math.max(1.2, Math.min(cw, ch) * BEAD_RADIUS[bead.size]);
      ctx.beginPath();
      ctx.arc(x + cw / 2, y + ch / 2, radius, 0, Math.PI * 2);
      ctx.fillStyle = BEAD_TONES[bead.tone].colour;
      ctx.fill();
      if (cw >= 5) {
        ctx.lineWidth = Math.max(0.75, cw * 0.06);
        ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
        ctx.stroke();
      }
    }
  }

  // The embroidery: a line through the middles of the stitches it covers, broken where the chart is.
  if (scene.embroidery.length) {
    const centre = (s: number) => {
      const { x, y } = cellAt(scene, geo, s);
      return [x + cw / 2, y + ch / 2];
    };
    for (const [colour, w] of [["rgba(0, 0, 0, 0.55)", Math.max(2.2, cw * 0.36)], [scene.thread, Math.max(1.2, cw * 0.2)]] as const) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = w;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (const path of scene.embroidery) {
        let pen = false;
        for (let k = 0; k < path.length; k++) {
          const s = path[k];
          if (!layout.row[s]) { pen = false; continue; }
          const [x, y] = centre(s);
          const prev = k > 0 ? path[k - 1] : -1;
          const joined = pen && prev >= 0 && layout.row[prev] &&
            Math.abs(layout.row[prev] - layout.row[s]) <= 2 && Math.abs(layout.column[prev] - layout.column[s]) <= 2.5;
          if (joined) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
          pen = true;
        }
      }
      ctx.stroke();
    }
  }

  // Work done, veiled.
  if (marks.done > 0) {
    ctx.fillStyle = "rgba(239, 236, 230, 0.5)";
    for (let r = firstRow; r <= lastRow; r++) {
      for (const s of scene.rows[r]) {
        if (s >= marks.done || !visible(s)) continue;
        const { x, y } = cellAt(scene, geo, s);
        ctx.fillRect(x, y, cw + 0.5, ch + 0.5);
      }
    }
  }

  const outline = (s: number, colour: string, dashed: boolean) => {
    if (s < 0 || !layout.row[s]) return;
    const { x, y } = cellAt(scene, geo, s);
    ctx.setLineDash(dashed ? [3, 2] : []);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#ffffff";
    ctx.strokeRect(x - 1.5, y - 1.5, cw + 3, ch + 3);
    ctx.lineWidth = 2;
    ctx.strokeStyle = colour;
    ctx.strokeRect(x - 1.5, y - 1.5, cw + 3, ch + 3);
    ctx.setLineDash([]);
  };
  outline(marks.selected, COLOURS.ink, true);
  outline(marks.next, COLOURS.accent, false);

  // The round numbers, down the right-hand edge.
  const every = ch >= 11 ? 1 : ch >= 4 ? 5 : 10;
  const size = Math.min(12, Math.max(9, ch * 0.8));
  ctx.font = `${size}px "Instrument Sans Variable", system-ui, sans-serif`;
  ctx.fillStyle = COLOURS.numbers;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (let r = firstRow; r <= lastRow; r++) {
    if (r % every && r !== 1) continue;
    ctx.fillText(String(r), margin + width + 6, margin + (layout.rows - r + 0.5) * ch);
  }
};
