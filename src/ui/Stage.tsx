import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Garment } from "../garment/garment";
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
  onDragging?: (dragging: boolean) => void;
  /** A stitch tapped or clicked, or -1 for none. */
  onPick?: (s: number) => void;
  /** The stitch to ring. */
  picked?: number;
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
    controls.target.set(0, -4, 0);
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

    /*
     * Turning the sky: a drag across the screen turns the sky about the axis
     * square to it, in the view's frame; on a touch screen, two fingers
     * twisted turn it about the line of sight, as a map is turned under them.
     */
    let last: { x: number; y: number; id: number } | null = null;
    const touches = new Map<number, { x: number; y: number }>();
    let twist: number | null = null;
    const angleOf = () => {
      const [a, b] = [...touches.values()];
      return Math.atan2(b.y - a.y, b.x - a.x);
    };
    const down = (e: PointerEvent) => {
      if (latest.current.drag !== "sky" || e.button !== 0 || e.shiftKey) return;
      renderer.domElement.setPointerCapture(e.pointerId);
      if (e.pointerType === "touch") {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2) {
          // A second finger: from a drag to a twist.
          last = null;
          twist = angleOf();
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
        if (twist !== null && touches.size === 2) {
          const angle = angleOf();
          let turn = angle - twist;
          if (turn > Math.PI) turn -= 2 * Math.PI;
          if (turn < -Math.PI) turn += 2 * Math.PI;
          twist = angle;
          // The screen's y runs down, so a twist the clock's way is a turn the other way about the axis towards you.
          const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
          if (turn) latest.current.onTurn([axis.x, axis.y, axis.z], -turn);
          return;
        }
      }
      if (!last || e.pointerId !== last.id) return;
      const dx = e.clientX - last.x, dy = e.clientY - last.y;
      last = { ...last, x: e.clientX, y: e.clientY };
      const length = Math.hypot(dx, dy);
      if (!length) return;
      const axis = new THREE.Vector3(dy / length, dx / length, 0).applyQuaternion(camera.quaternion);
      latest.current.onTurn([axis.x, axis.y, axis.z], length * 0.006);
    };
    const up = (e: PointerEvent) => {
      if (touches.delete(e.pointerId)) {
        if (touches.size < 2) twist = null;
        if (touches.size > 0) {
          // A finger lifted from a twist: no drag on from the one left, which would jump.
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
    const canvas = renderer.domElement;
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
    };
  }, []);

  // Who the left button belongs to.
  useEffect(() => {
    const w = world.current!;
    const sky = props.drag === "sky";
    w.controls.mouseButtons = {
      LEFT: sky ? (null as unknown as THREE.MOUSE) : THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: sky ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN,
    };
    // On a touch screen the sky's fingers are all the sky's: one turns it, two twist it. The view's are the view's: one looks round, two come closer or move it.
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

  // The body under it.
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
      const material = new THREE.MeshStandardMaterial({ color: "#d8d1c6", roughness: 0.78, metalness: 0 });
      w.body = new THREE.Mesh(geometry, material);
      w.scene.add(w.body);
    }
    w.render();
  }, [props.mannequin]);

  useEffect(() => {
    const w = world.current!;
    if (w.body) w.body.visible = props.showBody;
    w.render();
  }, [props.showBody, props.mannequin]);

  return <div className="stage" ref={host} />;
}
