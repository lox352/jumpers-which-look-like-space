import { Garment } from "../garment/garment";
import { Frozen, fromBase64, pack, toBase64, unpack } from "./pack";

/*
 * Your jumpers: each one started from a design, its knitting written down
 * at the moment it was started (see pack.ts), and how far it has got.
 *
 * Kept in this browser, as two things: a short list of every jumper - its
 * name, its design as an address, how far it has got - written each time a
 * stitch is done; and each one's knitting, a few kilobytes written once.
 *
 * What may change once a jumper is started is only what moves no stitch:
 * the colours of its yarns as they are shown, and whether its
 * constellations are embroidered, and in what. Anything else is a new
 * jumper: a copy, back in the designer.
 */

export interface Project {
  id: string;
  name: string;
  /** Its design, as an address: see state.ts. Only the colours and the embroidery in it change. */
  design: string;
  /** Its stitches. */
  count: number;
  /** Its stitches' fingerprint, when it was started: see fingerprintOf. */
  fingerprint: string;
  /** How many stitches are knitted. */
  progress: number;
  /**
   * How far the knitting has got as the chart counts it, steps and all: the
   * last stitch or step worked (see pattern/sweatshop's progressOf). Absent
   * for a jumper kept before the chart counted steps: its progress says.
   */
  step?: number;
  /** Where the knitting has got to, in words. */
  at?: string;
  startedAt: string;
  updatedAt: string;
}

const LIST = "jumpers.projects";
const knittingKey = (id: string) => `jumpers.chart.${id}`;

const storage = (): Storage | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

const isProject = (p: unknown): p is Project => {
  const q = p as Project;
  return !!q && typeof q.id === "string" && typeof q.name === "string" && typeof q.design === "string" && typeof q.count === "number" &&
    typeof q.progress === "number" && typeof q.fingerprint === "string";
};

export const listProjects = (): Project[] => {
  try {
    const list = JSON.parse(storage()?.getItem(LIST) ?? "[]");
    return Array.isArray(list) ? list.filter(isProject) : [];
  } catch {
    return [];
  }
};

/** The most recently knitted first. */
export const byRecent = (list: Project[]) => [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

const writeList = (list: Project[]) => {
  const s = storage();
  if (!s) throw new Error("This browser is not keeping anything for this site: a private window, perhaps.");
  s.setItem(LIST, JSON.stringify(list));
  notify();
};

export const getProject = (id: string) => listProjects().find((p) => p.id === id);

export const loadKnitting = (id: string): Frozen | undefined => {
  const text = storage()?.getItem(knittingKey(id));
  if (!text) return undefined;
  try {
    return unpack(text);
  } catch {
    return undefined;
  }
};

const newId = () => {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
};

/**
 * A jumper's stitches, as a short text: the same for the same stitches, and
 * all but certainly not for any others. Its knitting is written down by
 * stitch, so it means what it meant only if its stitches are the same.
 */
export const fingerprintOf = (g: Garment) => {
  // FNV-1a, over the count, and each stitch's piece, kind, stitch and what it was knitted into.
  let h = 0x811c9dc5;
  const add = (v: number) => {
    for (let k = 0; k < 4; k++) {
      h ^= (v >>> (8 * k)) & 0xff;
      h = Math.imul(h, 0x01000193);
    }
  };
  add(g.count);
  add(g.rounds.length);
  for (const r of g.rounds) add(r.length);
  for (let s = 0; s < g.count; s++) {
    add(g.piece[s] | (g.kind[s] << 8) | (g.stitch[s] << 16));
    add(g.into[s]);
  }
  return `${g.count}-${(h >>> 0).toString(36)}`;
};

/** Starts a jumper: its knitting written down, and it put first in the list. */
export const startProject = (p: { name: string; design: string; garment: Garment; knitting: Frozen; progress?: number; at?: string }): Project => {
  const s = storage();
  if (!s) throw new Error("This browser is not keeping anything for this site: a private window, perhaps.");
  const now = new Date().toISOString();
  const project: Project = {
    id: newId(),
    name: p.name.trim() || "My jumper",
    design: p.design,
    count: p.garment.count,
    fingerprint: fingerprintOf(p.garment),
    progress: p.progress ?? 0,
    at: p.at,
    startedAt: now,
    updatedAt: now,
  };
  s.setItem(knittingKey(project.id), pack(p.knitting));
  try {
    writeList([project, ...listProjects()]);
  } catch (e) {
    s.removeItem(knittingKey(project.id));
    throw e;
  }
  askToKeep();
  return project;
};

/** Changes what may change of a jumper: its name, how far it has got, its colours. */
export const updateProject = (id: string, patch: Partial<Pick<Project, "name" | "progress" | "step" | "at" | "design">>) => {
  const list = listProjects();
  const k = list.findIndex((p) => p.id === id);
  if (k < 0) return undefined;
  list[k] = { ...list[k], ...patch, updatedAt: new Date().toISOString() };
  writeList(list);
  return list[k];
};

export const removeProject = (id: string) => {
  writeList(listProjects().filter((p) => p.id !== id));
  storage()?.removeItem(knittingKey(id));
};

// ---- Told when the list changes, in this page or another.
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());
export const onProjects = (f: () => void) => {
  listeners.add(f);
  const other = (e: StorageEvent) => { if (e.key === LIST) f(); };
  window.addEventListener("storage", other);
  return () => {
    listeners.delete(f);
    window.removeEventListener("storage", other);
  };
};

/*
 * A jumper's link: the jumper whole, its knitting and all, in an address. A
 * browser may clear what a site keeps: for room, or, Safari, after a few
 * weeks of the site not being opened. Whatever holds the link - a note, an
 * email to yourself - holds the jumper, and opening it anywhere offers to
 * keep it there.
 */
export const LINK = "keep";

interface Written {
  v: 1;
  i: string;
  n: string;
  d: string;
  c: number;
  f: string;
  p: number;
  t?: number;
  a?: string;
  s: string;
  u: string;
}

export const linkOf = (p: Project): string | undefined => {
  const knitting = storage()?.getItem(knittingKey(p.id));
  if (!knitting) return undefined;
  const w: Written = { v: 1, i: p.id, n: p.name, d: p.design, c: p.count, f: p.fingerprint, p: p.progress, t: p.step, a: p.at, s: p.startedAt, u: p.updatedAt };
  // The jumper, then its knitting, which is already fit for an address.
  return `${LINK}=${toBase64(new TextEncoder().encode(JSON.stringify(w)))}.${knitting}`;
};

export interface Linked {
  project: Project;
  knitting: string;
}

/** A jumper from its link, if the link is whole. */
export const fromLink = (text: string): Linked | undefined => {
  try {
    const [about, knitting] = text.split(".");
    const w = JSON.parse(new TextDecoder().decode(fromBase64(about))) as Written;
    if (w.v !== 1) return undefined;
    const project: Project = { id: w.i, name: w.n, design: w.d, count: w.c, fingerprint: w.f, progress: w.p, step: typeof w.t === "number" ? w.t : undefined, at: w.a, startedAt: w.s, updatedAt: w.u };
    if (!isProject(project)) return undefined;
    if (unpack(knitting).yarn.length !== project.count) return undefined;
    return { project, knitting };
  } catch {
    return undefined;
  }
};

/** Keeps a jumper from a link in this browser, in place of any it has of the same. */
export const keepLinked = ({ project, knitting }: Linked) => {
  const s = storage();
  if (!s) throw new Error("This browser is not keeping anything for this site: a private window, perhaps.");
  s.setItem(knittingKey(project.id), knitting);
  writeList([project, ...listProjects().filter((p) => p.id !== project.id)]);
  askToKeep();
};

/*
 * Asking the browser to keep what the site stores, as Sweat Shop does: a
 * browser asked marks the site's storage as not to be cleared for room, if
 * it will. Asked when there is a jumper to keep, and once a visit.
 */
let asked = false;
export const askToKeep = () => {
  if (asked) return;
  asked = true;
  try {
    void navigator.storage?.persist?.().catch(() => undefined);
  } catch {
    // A browser that can't be asked keeps what it keeps.
  }
};

/**
 * Whether this is Safari on an iPhone or iPad, in a tab rather than on the
 * Home Screen, where Safari clears what a site keeps once it has gone
 * unopened for a while.
 */
export const safariTab = (): "iphone" | "ipad" | undefined => {
  if ((navigator as Navigator & { standalone?: boolean }).standalone !== false) return undefined;
  const says = navigator.userAgent;
  if (/iPhone|iPod/.test(says)) return "iphone";
  if (/iPad/.test(says) || (/Macintosh/.test(says) && navigator.maxTouchPoints > 1)) return "ipad";
  return undefined;
};

/*
 * Knitting followed before jumpers were kept as jumpers: how far it had got,
 * kept by yoke, size and tension alone. Taken in once, as a jumper of its
 * own, from the design last worked on, if that is the one it was for.
 */
const TAKEN_IN = "jumpers.takenIn";

export const oldProgress = (construction: string, size: string, gauge: { stitches: number; rows: number }, standard: boolean): number => {
  const s = storage();
  if (!s || s.getItem(TAKEN_IN)) return 0;
  const v = Number(s.getItem(`jumpers.knitting.${construction}-${size}${standard ? "" : `-${gauge.stitches}x${gauge.rows}`}`));
  return Number.isFinite(v) && v > 0 ? v : 0;
};

export const tookIn = () => {
  try {
    storage()?.setItem(TAKEN_IN, "1");
  } catch {
    // As above.
  }
};
