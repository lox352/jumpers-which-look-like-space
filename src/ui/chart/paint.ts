import { Garment, Stitch } from "../../garment/garment";
import { ChartLayout } from "../../pattern/layout";
import { BEAD_TONES, Bead } from "../../sky/chart";
import { Stretch } from "../../sky/embroidery";
import { ColumnMap } from "./columns";

/*
 * The chart painted a piece at a time onto a canvas, as Sweat Shop's is:
 * only the rows and stitches that reach into the region asked for are
 * visited, so a frame of scrolling costs what is on screen, whatever the
 * size of the jumper.
 *
 * Only the columns taking room for the rows in view are drawn (see
 * columns.ts): where columns are closed up between two stitches that touch,
 * a dashed line says so.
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
  /** In place of the yarns, a colour for each stitch: the test sphere. */
  colours?: string[];
  /** The embroidery: straight lines from star to star. */
  embroidery: Stretch[];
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

export const chartSize = (scene: ChartScene, geo: Geometry, map: ColumnMap) => ({
  width: Math.ceil(2 * geo.margin + map.showing * geo.cw + geo.gutter),
  height: Math.ceil(2 * geo.margin + scene.layout.rows * geo.ch),
});

/**
 * A cell's left and top edges on the chart: column 1 at the right, row 1 at
 * the foot, and only the columns taking room counted across. A column closed
 * up stands at the edge it would open from.
 */
export const cellAt = (scene: ChartScene, geo: Geometry, map: ColumnMap, s: number) => ({
  x: geo.margin + map.leftOf[Math.round(scene.layout.column[s])] * geo.cw,
  y: geo.margin + (scene.layout.rows - scene.layout.row[s]) * geo.ch,
});

/** The rows, first and last, any part of which is between these heights down the chart. */
export const rowsWithin = (scene: ChartScene, geo: Geometry, y0: number, y1: number): [number, number] => {
  const { rows } = scene.layout;
  return [
    Math.max(1, rows - Math.floor((y1 - geo.margin) / geo.ch)),
    Math.min(rows, rows - Math.floor((y0 - geo.margin) / geo.ch)),
  ];
};

/** The stitch under a point on the chart, or -1. */
export const stitchAt = (scene: ChartScene, geo: Geometry, map: ColumnMap, x: number, y: number) => {
  const { layout } = scene;
  const r = layout.rows - Math.floor((y - geo.margin) / geo.ch);
  const k = Math.floor((x - geo.margin) / geo.cw);
  if (r < 1 || r > layout.rows || k < 0 || k >= map.showing) return -1;
  const c = map.order[k];
  for (const s of scene.rows[r]) if (Math.round(layout.column[s]) === c) return s;
  return -1;
};

/**
 * The embroidery's straight lines on this chart: each stretch's ends, in as
 * many pieces as the chart has it in - none where it is not on this chart,
 * and two where it crosses from one piece to another.
 */
export const embroideryLines = (scene: ChartScene): [number, number][] => {
  const { layout } = scene;
  const lines: [number, number][] = [];
  for (const { stitches } of scene.embroidery) {
    let from = -1;
    const close = (to: number) => { if (from >= 0 && to !== from) lines.push([from, to]); from = -1; };
    for (let k = 0; k < stitches.length; k++) {
      const s = stitches[k], prev = stitches[k - 1];
      if (!layout.row[s]) { close(prev); continue; }
      if (from >= 0 && (Math.abs(layout.row[prev] - layout.row[s]) > 2 || Math.abs(layout.column[prev] - layout.column[s]) > 2.5)) close(prev);
      if (from < 0) from = s;
    }
    close(stitches[stitches.length - 1]);
  }
  return lines;
};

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
  /** Where columns are closed up between two stitches that touch. */
  closed: "rgba(50, 66, 255, 0.6)",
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
  map: ColumnMap,
  view: { x: number; y: number; width: number; height: number },
  ratio: number,
  marks: Marks,
  lines: [number, number][],
) => {
  const { layout, g } = scene;
  const { cw, ch, margin } = geo;
  const at = (s: number) => cellAt(scene, geo, map, s);
  ctx.setTransform(ratio, 0, 0, ratio, -view.x * ratio, -view.y * ratio);
  ctx.fillStyle = COLOURS.paper;
  ctx.fillRect(view.x, view.y, view.width, view.height);
  const width = map.showing * cw, height = layout.rows * ch;
  ctx.fillStyle = COLOURS.ground;
  ctx.fillRect(margin, margin, width, height);

  const [firstRow, lastRow] = rowsWithin(scene, geo, view.y, view.y + view.height);
  const top = margin + (layout.rows - lastRow) * ch, bottom = margin + (layout.rows - firstRow + 1) * ch;
  const k0 = Math.max(0, Math.floor((view.x - margin) / cw)), k1 = Math.min(map.showing, Math.ceil((view.x + view.width - margin) / cw));
  const visible = (s: number) => {
    const k = map.leftOf[Math.round(layout.column[s])];
    return k >= k0 - 1 && k <= k1;
  };
  const yarns = [scene.night, scene.milky];

  // The stitches in their yarns.
  for (let r = firstRow; r <= lastRow; r++) {
    for (const s of scene.rows[r]) {
      if (!visible(s)) continue;
      const { x, y } = at(s);
      ctx.fillStyle = scene.colours ? scene.colours[s] : yarns[scene.yarn[s]];
      ctx.fillRect(x, y, cw + 0.5, ch + 0.5);
    }
  }

  // The rules between cells, every tenth heavier, counted from the chart's right and foot.
  if (cw >= 5) {
    ctx.lineWidth = 1 / ratio;
    for (const heavy of [false, true]) {
      ctx.strokeStyle = heavy ? COLOURS.heavy : COLOURS.rule;
      ctx.beginPath();
      for (let k = k0; k <= k1; k++) {
        if (((map.showing - k) % 10 === 0) !== heavy) continue;
        ctx.moveTo(margin + k * cw, top);
        ctx.lineTo(margin + k * cw, bottom);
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
  // Where columns are closed up.
  ctx.strokeStyle = COLOURS.closed;
  ctx.lineWidth = Math.max(1.5, cw * 0.14);
  ctx.setLineDash([Math.max(2, ch * 0.5), Math.max(2, ch * 0.5)]);
  ctx.beginPath();
  for (let k = Math.max(1, k0); k <= Math.min(map.showing - 1, k1); k++) {
    if (map.order[k - 1] - map.order[k] <= 1) continue;
    ctx.moveTo(margin + k * cw, top);
    ctx.lineTo(margin + k * cw, bottom);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Marks and beads.
  if (cw >= 7) {
    ctx.lineWidth = Math.max(1, cw * 0.09);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let r = firstRow; r <= lastRow; r++) {
      for (const s of scene.rows[r]) {
        if (g.stitch[s] === Stitch.Knit || !visible(s)) continue;
        const { x, y } = at(s);
        const ink = inkOn(scene.colours ? scene.colours[s] : yarns[scene.yarn[s]]);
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
      const { x, y } = at(s);
      ctx.beginPath();
      ctx.arc(x + cw / 2, y + ch / 2, Math.max(1.2, Math.min(cw, ch) * BEAD_RADIUS[bead.size]), 0, Math.PI * 2);
      ctx.fillStyle = BEAD_TONES[bead.tone].colour;
      ctx.fill();
      if (cw >= 5) {
        ctx.lineWidth = Math.max(0.75, cw * 0.06);
        ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
        ctx.stroke();
      }
    }
  }

  // The embroidery: straight from star to star.
  if (lines.length) {
    const centre = (s: number): [number, number] => {
      const { x, y } = at(s);
      return [x + cw / 2, y + ch / 2];
    };
    for (const [colour, w] of [["rgba(0, 0, 0, 0.55)", Math.max(2.2, cw * 0.36)], [scene.thread, Math.max(1.2, cw * 0.2)]] as const) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = w;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const [a, b] of lines) {
        ctx.moveTo(...centre(a));
        ctx.lineTo(...centre(b));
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
        const { x, y } = at(s);
        ctx.fillRect(x, y, cw + 0.5, ch + 0.5);
      }
    }
  }

  const outline = (s: number, colour: string, dashed: boolean) => {
    if (s < 0 || !layout.row[s]) return;
    const { x, y } = at(s);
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
  ctx.font = `${Math.min(12, Math.max(9, ch * 0.8))}px "Instrument Sans Variable", system-ui, sans-serif`;
  ctx.fillStyle = COLOURS.numbers;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (let r = firstRow; r <= lastRow; r++) {
    if (r % every && r !== 1) continue;
    ctx.fillText(String(r), margin + width + 6, margin + (layout.rows - r + 0.5) * ch);
  }
};
