import { useEffect, useRef } from "react";
import { milkyWayAt, milkyWayRaster, stars } from "../sky/catalogue";
import { Matrix, Vector, apply, describe, mirrorOf, multiply, transpose } from "../sky/rotation";
import { testColour } from "../sky/testSphere";

/*
 * The sky as it falls on the jumper, seen from the front and from the back:
 * two discs, each the half of the sky round one side of the wearer, as
 * though the jumper were a ball. Dragging on either turns the sky.
 */

interface Props {
  rotation: Matrix;
  mirrored: boolean;
  night: string;
  milky: string;
  /** The test sphere in the sky's place. */
  testSphere?: boolean;
  onTurn: (axis: Vector, angle: number) => void;
}

const SIZE = 132;

const hex = (c: string) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));

export function SkyGlobe({ rotation, mirrored, night, milky, testSphere, onTurn }: Props) {
  const front = useRef<HTMLCanvasElement>(null);
  const legend = useRef<HTMLCanvasElement>(null);
  const back = useRef<HTMLCanvasElement>(null);
  const latest = useRef(onTurn);
  latest.current = onTurn;

  useEffect(() => {
    const toSky = multiply(rotation, mirrorOf(mirrored));
    const toJumper = transpose(toSky);
    const raster = milkyWayRaster();
    const [n0, n1, n2] = hex(night), [m0, m1, m2] = hex(milky);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = Math.round(SIZE * dpr);
    [front, back].forEach((ref, side) => {
      const canvas = ref.current!;
      canvas.width = px;
      canvas.height = px;
      const ctx = canvas.getContext("2d")!;
      const image = ctx.createImageData(px, px);
      const r = px / 2;
      // Seen from the back, the wearer's left is on the left.
      const flip = side === 0 ? 1 : -1;
      for (let j = 0; j < px; j++) {
        for (let i = 0; i < px; i++) {
          const x = (i + 0.5 - r) / r, y = (r - j - 0.5) / r;
          const rr = x * x + y * y;
          const o = 4 * (j * px + i);
          if (rr > 1) { image.data[o + 3] = 0; continue; }
          const z = Math.sqrt(1 - rr) * flip;
          const v: Vector = [x * flip, y, z];
          const [sx, sy, sz] = apply(toSky, v);
          const shade = 0.78 + 0.22 * Math.sqrt(1 - rr);
          image.data[o + 3] = rr > 0.985 ? 255 * (1 - (rr - 0.985) / 0.015) : 255;
          if (testSphere) {
            const [cr, cg, cb] = testColour(sx, sy, sz);
            image.data[o] = cr * 255 * shade;
            image.data[o + 1] = cg * 255 * shade;
            image.data[o + 2] = cb * 255 * shade;
            continue;
          }
          const level = milkyWayAt(raster, sx, sy, sz);
          const t = level === 0 ? 0 : 0.35 + 0.13 * level;
          image.data[o] = (n0 + (m0 - n0) * t) * shade;
          image.data[o + 1] = (n1 + (m1 - n1) * t) * shade;
          image.data[o + 2] = (n2 + (m2 - n2) * t) * shade;
        }
      }
      ctx.putImageData(image, 0, 0);
      for (const star of testSphere ? [] : stars) {
        if (star.magnitude > 4.5) break;
        const [x, y, z] = apply(toJumper, [star.x, star.y, star.z]);
        if (z * flip <= 0) continue;
        const size = Math.max(0.5, (4.8 - star.magnitude) * 0.55) * dpr;
        ctx.beginPath();
        ctx.arc(r + x * flip * r, r - y * r, size, 0, Math.PI * 2);
        ctx.fillStyle = star.bv < 0 ? "#cfe0ff" : star.bv < 0.6 ? "#ffffff" : star.bv < 1.2 ? "#ffe6ad" : "#ffb27a";
        ctx.fill();
      }
      // The neck, where the yoke starts.
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = dpr;
      ctx.setLineDash([2 * dpr, 3 * dpr]);
      ctx.beginPath();
      ctx.ellipse(r, r - r * 0.93, r * 0.3, r * 0.08, 0, 0, Math.PI * 2);
      ctx.stroke();
    });
  }, [rotation, mirrored, night, milky, testSphere]);

  // The test sphere's key: the whole sky unrolled, right ascension along and declination up.
  useEffect(() => {
    const canvas = legend.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(2 * SIZE * dpr), h = Math.round(SIZE * dpr * 0.5);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    const image = ctx.createImageData(w, h);
    for (let j = 0; j < h; j++) {
      const dec = (90 - ((j + 0.5) / h) * 180) * (Math.PI / 180);
      for (let i = 0; i < w; i++) {
        // Right ascension grows to the left, as on a map of the sky seen from inside it.
        const ra = (1 - (i + 0.5) / w) * 2 * Math.PI;
        const [r, g, b] = testColour(Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec));
        const o = 4 * (j * w + i);
        image.data[o] = r * 255; image.data[o + 1] = g * 255; image.data[o + 2] = b * 255; image.data[o + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }, [testSphere]);

  useEffect(() => {
    const cleanups = [front, back].map((ref, side) => {
      const canvas = ref.current!;
      let last: { x: number; y: number; id: number } | null = null;
      const down = (e: PointerEvent) => {
        last = { x: e.clientX, y: e.clientY, id: e.pointerId };
        canvas.setPointerCapture(e.pointerId);
      };
      const move = (e: PointerEvent) => {
        if (!last || last.id !== e.pointerId) return;
        const dx = e.clientX - last.x, dy = e.clientY - last.y;
        last = { ...last, x: e.clientX, y: e.clientY };
        const l = Math.hypot(dx, dy);
        if (!l) return;
        // As the stage does from the front; from the back, left and right and near and far change places.
        const axis: Vector = side === 0 ? [dy / l, dx / l, 0] : [-dy / l, dx / l, 0];
        latest.current(axis, (l / (SIZE / 2)) * 1.2);
      };
      const up = () => { last = null; };
      canvas.addEventListener("pointerdown", down);
      canvas.addEventListener("pointermove", move);
      canvas.addEventListener("pointerup", up);
      canvas.addEventListener("pointercancel", up);
      return () => {
        canvas.removeEventListener("pointerdown", down);
        canvas.removeEventListener("pointermove", move);
        canvas.removeEventListener("pointerup", up);
        canvas.removeEventListener("pointercancel", up);
      };
    });
    return () => cleanups.forEach((c) => c());
  }, []);

  const { neck, chest } = describe(rotation);
  const at = ({ raHours, decDegrees }: { raHours: number; decDegrees: number }) => {
    const h = Math.floor(raHours), m = Math.floor((raHours - h) * 60);
    return `${h}h ${String(m).padStart(2, "0")}m, ${decDegrees >= 0 ? "+" : "−"}${Math.abs(Math.round(decDegrees))}°`;
  };

  return (
    <div className="globe">
      <div className="globe-discs">
        <figure>
          <canvas ref={front} style={{ width: SIZE, height: SIZE }} aria-label="The sky on the front of the jumper" />
          <figcaption>Front</figcaption>
        </figure>
        <figure>
          <canvas ref={back} style={{ width: SIZE, height: SIZE }} aria-label="The sky on the back of the jumper" />
          <figcaption>Back</figcaption>
        </figure>
      </div>
      {testSphere && (
        <figure className="globe-legend">
          <canvas ref={legend} style={{ width: 2 * SIZE, height: SIZE * 0.5 }} aria-label="The test sphere unrolled" />
          <figcaption>
            <span>24h</span><span>18h</span><span>12h</span><span>6h</span><span>0h</span>
          </figcaption>
          <p className="note">
            Hue is right ascension, lightness declination: white north pole, black south. White lines: the equator and 0h; dashed, 6h. Dark grid every 2h
            and 30°.
          </p>
        </figure>
      )}
      <dl className="globe-readout">
        <div><dt>Neck</dt><dd>{at(neck)}</dd></div>
        <div><dt>Chest</dt><dd>{at(chest)}</dd></div>
      </dl>
    </div>
  );
}
