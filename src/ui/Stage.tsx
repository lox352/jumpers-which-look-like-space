import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Garment, Piece } from "../garment/garment";
import { Mannequin } from "../assets";
import { Bead } from "../sky/chart";
import { Stretch } from "../sky/embroidery";
import { Vector } from "../sky/rotation";
import { Frames, Knitting, buildKnitting } from "./knitting";

/*
 * The jumper on its body, in three dimensions. Dragging turns the sky inside
 * it, or turns the view round it.
 */

export type DragMode = "sky" | "view";

/** Which way to look at the jumper from, about its middle; `at` tells one ask from the next. */
export interface Facing { yaw: number; at: number }

/**
 * The jumper drawn for a card, the picture a link to its design shows where
 * it is posted: from in front, or from behind at `yaw` a half turn, framed
 * to the knitting with room round it, `width` by `height` pixels on nothing -
 * the card lays its own ground under it. Without the body, as a jumper is
 * shown for sale, so nothing but the knitting is in it. Drawn `scale` times
 * over and shrunk, so its stitches are smooth. The view on screen is left as
 * it was. Undefined until the jumper is there.
 */
export type Snapshot = (width: number, height: number, yaw: number, scale?: number) => HTMLCanvasElement | undefined;

const SIDES = [
  { label: "Front", yaw: 0 },
  { label: "Side", yaw: Math.PI / 2 },
  { label: "Back", yaw: Math.PI },
];

/** Front, side and back: the view turned there, and the jumper back in the middle of it. */
export function Sides({ onFace }: { onFace: (facing: Facing) => void }) {
  return (
    <div className="segmented small" role="group" aria-label="Look at the jumper from">
      {SIDES.map((side) => (
        <button key={side.label} onClick={() => onFace({ yaw: side.yaw, at: Date.now() })}>{side.label}</button>
      ))}
    </div>
  );
}

// Where the view looks, and from how high, at first and when it is turned to a side.
const MIDDLE = new THREE.Vector3(0, -4, 0);
const UP = new THREE.Vector3(0, 1, 0);
const PITCH = Math.atan2(8, 250);
/** How far inside its skin the body is drawn, in cm. */
const INSET_CM = 0.5;

interface Props {
  garment: Garment;
  positions: Float32Array;
  frames: Frames;
  yarn: Uint8Array;
  beads: Bead[];
  /** The constellations' lines; none if they are not embroidered. */
  embroidery: Stretch[];
  thread: string;
  night: string;
  milky: string;
  /** In place of the yarns, a colour for each stitch: the test sphere. */
  colours?: Float32Array;
  mannequin?: Mannequin;
  showBody: boolean;
  drag: DragMode;
  /** The sky turned about an axis in the jumper's frame, by an angle in radians, as content on the jumper moves. */
  onTurn: (axis: Vector, angle: number) => void;
  /** Turn the view to a side, when this changes. */
  facing?: Facing;
  onDragging?: (dragging: boolean) => void;
  /** A stitch tapped or clicked, or -1 for none. */
  onPick?: (s: number) => void;
  /** The stitch to ring. */
  picked?: number;
  /** Given the way to draw the jumper for a card, while there is one: see Snapshot. */
  snapshot?: { current: Snapshot | undefined };
}

interface World {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  knitting?: Knitting;
  body?: THREE.Mesh;
  render: () => void;
}

export function Stage(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<World>();
  const latest = useRef(props);
  latest.current = props;

  // The scene, once.
  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 5, 2000);
    camera.position.set(0, 4, 250);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(MIDDLE);
    controls.enableDamping = true;
    controls.dampingFactor = 0.12;
    controls.minDistance = 40;
    controls.maxDistance = 420;
    controls.enablePan = true;

    scene.add(new THREE.HemisphereLight("#fffaf2", "#a59c92", 1.1));
    const key = new THREE.DirectionalLight("#fff4e6", 2.1);
    key.position.set(-120, 160, 200);
    scene.add(key);
    const fill = new THREE.DirectionalLight("#dfe8ff", 0.7);
    fill.position.set(160, 40, 120);
    scene.add(fill);
    const rim = new THREE.DirectionalLight("#ffffff", 1.2);
    rim.position.set(40, 120, -220);
    scene.add(rim);

    let frame = 0;
    const render = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (controls.update()) render();
        renderer.render(scene, camera);
      });
    };
    controls.addEventListener("change", render);
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = `${w}px`;
      renderer.domElement.style.height = `${h}px`;
      camera.aspect = w / Math.max(1, h);
      // Narrow screens stand further back, so the sleeves stay in frame.
      camera.zoom = Math.min(1, camera.aspect / 0.75);
      camera.updateProjectionMatrix();
      render();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    world.current = { renderer, scene, camera, controls, render };
    resize();

    const snapshot: Snapshot = (width, height, yaw, scale = 2) => {
      const knitting = world.current?.knitting;
      if (!knitting) return undefined;
      // Framed to where the stitches lie: their middle, and how far they reach each way from it.
      const { positions } = latest.current;
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < positions.length; k++) {
        lo[k % 3] = Math.min(lo[k % 3], positions[k]);
        hi[k % 3] = Math.max(hi[k % 3], positions[k]);
      }
      const centre = new THREE.Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
      const card = new THREE.PerspectiveCamera(16, width / height, 5, 4000);
      const tan = Math.tan(THREE.MathUtils.degToRad(card.fov / 2));
      // Far enough off that its height, and its width across the sleeves, both fit with room to spare.
      const distance = Math.max((hi[1] - lo[1]) / 2 / tan, (hi[0] - lo[0]) / 2 / (tan * card.aspect)) * 1.18 + (hi[2] - lo[2]) / 2;
      card.position.set(centre.x + distance * Math.sin(yaw), centre.y, centre.z + distance * Math.cos(yaw));
      card.lookAt(centre);
      // The lights go round with it, so the back is lit as the front is; and no stitch is ringed.
      const lights = scene.children.filter((one): one is THREE.DirectionalLight => one instanceof THREE.DirectionalLight);
      const placed = lights.map((light) => light.position.clone());
      for (const light of lights) light.position.applyAxisAngle(UP, yaw);
      knitting.mark(-1);
      const body = world.current?.body;
      const bodyShown = body?.visible ?? false;
      if (body) body.visible = false;
      const size = renderer.getSize(new THREE.Vector2());
      const ratio = renderer.getPixelRatio();
      renderer.setPixelRatio(1);
      renderer.setSize(width * scale, height * scale, false);
      renderer.render(scene, card);
      const out = document.createElement("canvas");
      out.width = width;
      out.height = height;
      const pen = out.getContext("2d")!;
      pen.imageSmoothingQuality = "high";
      pen.drawImage(renderer.domElement, 0, 0, width, height);
      // All as it was, in the same moment, so the screen never shows the card's frame.
      lights.forEach((light, k) => light.position.copy(placed[k]));
      knitting.mark(latest.current.picked ?? -1);
      if (body) body.visible = bodyShown;
      renderer.setPixelRatio(ratio);
      renderer.setSize(size.x, size.y, false);
      renderer.render(scene, camera);
      return out;
    };
    if (latest.current.snapshot) latest.current.snapshot.current = snapshot;

    /*
     * Turning the sky. One finger, or the left button, turns it any way,
     * about the axis square to the drag, so what is under the pointer
     * follows it: space has no up. Two fingers turn it too: their twist
     * about the line of sight, as a map is turned under them, their moving
     * together as one finger does. Shift-drag swaps the sky and the
     * view; the right or middle button moves the jumper across the view,
     * whichever the drag turns.
     */
    const canvas = renderer.domElement;
    const ours = (e: PointerEvent) =>
      e.pointerType === "touch" ? latest.current.drag === "sky" : e.button === 0 && (latest.current.drag === "sky") !== e.shiftKey;
    // Before the controls see the press: the left button is theirs only when the drag is not the sky's.
    const buttons = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const sky = latest.current.drag === "sky";
      // The controls look round on a shifted pan, and pan on a shifted look.
      controls.mouseButtons.LEFT = ours(e) ? (null as unknown as THREE.MOUSE) : sky ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    };
    el.addEventListener("pointerdown", buttons, { capture: true });
    const axes = () => ({
      right: new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion),
      up: new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion),
      toward: new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion),
    });
    const turnAnyWay = (dx: number, dy: number) => {
      const length = Math.hypot(dx, dy);
      if (!length) return;
      const { right, up } = axes();
      const axis = right.multiplyScalar(dy / length).addScaledVector(up, dx / length);
      latest.current.onTurn([axis.x, axis.y, axis.z], length * 0.006);
    };
    // The screen's y runs down, so a twist the clock's way is a turn the other way about the axis towards you.
    const twistBy = (turn: number) => {
      const { toward } = axes();
      if (turn) latest.current.onTurn([toward.x, toward.y, toward.z], -turn);
    };
    const wrap = (angle: number) => angle - Math.round(angle / (2 * Math.PI)) * 2 * Math.PI;
    let last: { x: number; y: number; id: number } | null = null;
    const touches = new Map<number, { x: number; y: number }>();
    let two: { angle: number; x: number; y: number } | null = null;
    const twoOf = () => {
      const [a, b] = [...touches.values()];
      return { angle: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    const down = (e: PointerEvent) => {
      if (!ours(e)) return;
      canvas.setPointerCapture(e.pointerId);
      if (e.pointerType === "touch") {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2) {
          // A second finger: from one finger's turn to two's.
          last = null;
          two = twoOf();
          return;
        }
        if (touches.size > 2) return;
      }
      last = { x: e.clientX, y: e.clientY, id: e.pointerId };
      latest.current.onDragging?.(true);
    };
    const move = (e: PointerEvent) => {
      if (touches.has(e.pointerId)) {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (two && touches.size === 2) {
          const now = twoOf();
          twistBy(wrap(now.angle - two.angle));
          turnAnyWay(now.x - two.x, now.y - two.y);
          two = now;
          return;
        }
      }
      if (!last || e.pointerId !== last.id) return;
      const from = last;
      last = { ...last, x: e.clientX, y: e.clientY };
      turnAnyWay(e.clientX - from.x, e.clientY - from.y);
    };
    const up = (e: PointerEvent) => {
      if (touches.delete(e.pointerId)) {
        if (touches.size < 2) two = null;
        if (touches.size > 0) {
          // A finger lifted from two: no turn on from the one left, which would jump.
          if (last?.id === e.pointerId) last = null;
          return;
        }
        last = null;
        latest.current.onDragging?.(false);
        return;
      }
      if (!last || e.pointerId !== last.id) return;
      last = null;
      latest.current.onDragging?.(false);
    };
    // A tap or click, not a drag, picks the stitch under it.
    let press: { x: number; y: number; at: number } | null = null;
    const pressDown = (e: PointerEvent) => { press = e.isPrimary ? { x: e.clientX, y: e.clientY, at: performance.now() } : null; };
    const pressUp = (e: PointerEvent) => {
      if (!press || !e.isPrimary) return;
      const { x, y, at } = press;
      press = null;
      if (Math.hypot(e.clientX - x, e.clientY - y) > 5 || performance.now() - at > 600) return;
      const knitting = world.current?.knitting;
      if (!knitting || !latest.current.onPick) return;
      const box = canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1), camera);
      latest.current.onPick(knitting.pick(ray));
    };
    canvas.addEventListener("pointerdown", pressDown);
    canvas.addEventListener("pointerup", pressUp);
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      el.removeEventListener("pointerdown", buttons, { capture: true });
      canvas.removeEventListener("pointerdown", pressDown);
      canvas.removeEventListener("pointerup", pressUp);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      controls.dispose();
      world.current?.knitting?.dispose();
      renderer.dispose();
      el.removeChild(canvas);
      world.current = undefined;
      if (latest.current.snapshot?.current === snapshot) latest.current.snapshot.current = undefined;
    };
  }, []);

  // Who the buttons and fingers belong to: the left button is settled as it is pressed, above.
  useEffect(() => {
    const w = world.current!;
    const sky = props.drag === "sky";
    w.controls.mouseButtons = {
      LEFT: sky ? (null as unknown as THREE.MOUSE) : THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.PAN,
    };
    // On a touch screen the sky's fingers are all the sky's: one spins it, two turn it any way. The view's are the view's: one looks round, two come closer or move it.
    w.controls.touches = {
      ONE: sky ? (null as unknown as THREE.TOUCH) : THREE.TOUCH.ROTATE,
      TWO: sky ? (null as unknown as THREE.TOUCH) : THREE.TOUCH.DOLLY_PAN,
    };
    w.renderer.domElement.style.cursor = sky ? "grab" : "default";
  }, [props.drag]);

  // The knitting, whenever the jumper or where it lies changes.
  useEffect(() => {
    const w = world.current!;
    w.knitting?.dispose();
    if (w.knitting) w.scene.remove(w.knitting.group);
    const knitting = buildKnitting(props.garment, props.positions, props.frames);
    w.knitting = knitting;
    w.scene.add(knitting.group);
    const { yarn, night, milky, colours, beads, embroidery, thread, picked } = latest.current;
    knitting.colour(yarn, night, milky, colours);
    knitting.mark(picked ?? -1);
    knitting.beads(beads);
    knitting.embroidery(embroidery, thread);
    w.render();
  }, [props.garment, props.positions, props.frames]);

  useEffect(() => {
    const w = world.current!;
    w.knitting?.colour(props.yarn, props.night, props.milky, props.colours);
    w.render();
  }, [props.yarn, props.night, props.milky, props.colours]);

  useEffect(() => {
    const w = world.current!;
    w.knitting?.beads(props.beads);
    w.render();
  }, [props.beads]);

  useEffect(() => {
    const w = world.current!;
    w.knitting?.embroidery(props.embroidery, props.thread);
    w.render();
  }, [props.embroidery, props.thread]);

  useEffect(() => {
    const w = world.current!;
    w.knitting?.mark(props.picked ?? -1);
    w.render();
  }, [props.picked]);

  // Front, side or back, when asked: the short way round, and back to the middle if the jumper was moved off it.
  useEffect(() => {
    const w = world.current!;
    if (!props.facing) return;
    const { camera, controls } = w;
    const offset = camera.position.clone().sub(controls.target);
    const distance = offset.length();
    const from = { yaw: Math.atan2(offset.x, offset.z), pitch: Math.asin(offset.y / distance), target: controls.target.clone() };
    const yaw = from.yaw + (((props.facing.yaw - from.yaw) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 450);
      const ease = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      const y = from.yaw + (yaw - from.yaw) * ease;
      const pitch = from.pitch + (PITCH - from.pitch) * ease;
      controls.target.lerpVectors(from.target, MIDDLE, ease);
      camera.position.set(Math.sin(y) * Math.cos(pitch), Math.sin(pitch), Math.cos(y) * Math.cos(pitch)).multiplyScalar(distance).add(controls.target);
      camera.lookAt(controls.target);
      w.render();
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [props.facing]);

  // Where the neck's edge comes to on the body, highest: above it, the body is drawn as it is.
  const neckTop = useMemo(() => {
    let top = -Infinity;
    const { garment, positions } = props;
    for (let s = 0; s < garment.count; s++) if (garment.piece[s] === Piece.Neck) top = Math.max(top, positions[3 * s + 1]);
    return Math.round(top);
  }, [props.garment, props.positions]);

  // The body under it: drawn half a centimetre inside its skin, so that where the jumper is tight the skin
  // does not show through between the stitches' Vs; not the head, where moved in the lips and eyelids pinch.
  useEffect(() => {
    const w = world.current!;
    if (w.body) {
      w.scene.remove(w.body);
      w.body.geometry.dispose();
      (w.body.material as THREE.Material).dispose();
      w.body = undefined;
    }
    if (props.mannequin) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(props.mannequin.positions, 3));
      geometry.setIndex(new THREE.BufferAttribute(props.mannequin.triangles, 1));
      geometry.computeVertexNormals();
      const position = geometry.getAttribute("position") as THREE.BufferAttribute;
      const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
      const inset = Float32Array.from(position.array as Float32Array);
      for (let v = 0; v < position.count; v++) {
        const by = INSET_CM * Math.min(1, Math.max(0, (neckTop + 2 - inset[3 * v + 1]) / 4));
        for (let k = 0; k < 3; k++) inset[3 * v + k] -= by * normal.getComponent(v, k);
      }
      geometry.setAttribute("position", new THREE.BufferAttribute(inset, 3));
      const material = new THREE.MeshStandardMaterial({ color: "#d8d1c6", roughness: 0.78, metalness: 0 });
      w.body = new THREE.Mesh(geometry, material);
      w.scene.add(w.body);
    }
    w.render();
  }, [props.mannequin, neckTop]);

  useEffect(() => {
    const w = world.current!;
    if (w.body) w.body.visible = props.showBody;
    w.render();
  }, [props.showBody, props.mannequin, neckTop]);

  return <div className="stage" ref={host} />;
}
