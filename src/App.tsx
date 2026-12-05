import { useCallback, useEffect, useMemo, useState } from "react";
import { Designer } from "./Designer";
import { LINK, fromLink, listProjects, oldProgress, onProjects } from "./jumpers/projects";
import { defaultGauge } from "./garment/sizes";
import { defaultDesign, designAt } from "./state";
import { FromLink, Home } from "./ui/Home";
import { JumperPage, Tab } from "./ui/JumperPage";

/*
 * Two rooms: the designer, where a jumper is decided, and your jumpers,
 * where each one started is knitted from its own written-down chart. Which
 * is which is in the address, after the #:
 *
 *   jumpers                 your jumpers
 *   jumper=<id>[&on=...]    a jumper's pages: its knitting, or the jumper itself (on=body; on=pattern, from before, opens it too)
 *   keep=<link>             a jumper from its link, to keep here
 *   design                  the designer, on the defaults
 *   yoke=...                the designer, on the design the address is
 *
 * With nothing after the #, the site opens on the designer as a first
 * visit sees it, whatever this browser has seen before: your jumpers are a
 * button away. Only your jumpers are kept in the browser; a design is kept
 * in its address.
 */

type Route =
  | { page: "home" }
  | { page: "jumper"; id: string; tab: Tab }
  | { page: "keep"; link: string }
  | { page: "design"; address?: string };

const routeOf = (hash: string): Route => {
  if (hash === "jumpers") return { page: "home" };
  if (hash === "design" || hash === "") return { page: "design" };
  const p = new URLSearchParams(hash);
  const id = p.get("jumper");
  if (id) {
    const on = p.get("on");
    return { page: "jumper", id, tab: on === "body" || on === "pattern" ? "body" : "knit" };
  }
  const link = p.get(LINK);
  if (link) return { page: "keep", link };
  return { page: "design", address: hash };
};

const here = () => window.location.hash.slice(1);

/** The design this browser kept before a design was kept in its address alone, taken out of it. */
const keptDesign = (): string | undefined => {
  try {
    const kept = window.localStorage.getItem("jumpers.design") ?? undefined;
    window.localStorage.removeItem("jumpers.design");
    return kept;
  } catch {
    return undefined;
  }
};

export function App() {
  const [projects, setProjects] = useState(listProjects);
  useEffect(() => onProjects(() => setProjects(listProjects())), []);

  const [hash, setHash] = useState(() => {
    const kept = keptDesign();
    if (here() || !kept || listProjects().length > 0) return here();
    // Knitting followed before jumpers were kept, waiting for the design it was for: opened on it this once, to be taken in.
    const d = designAt(kept);
    const standard = d.gauge.stitches === defaultGauge.stitches && d.gauge.rows === defaultGauge.rows;
    if (!oldProgress(d.construction, d.size, d.gauge, standard)) return here();
    // As it was knitted then: every jumper had a level neck.
    const address = new URLSearchParams(kept);
    if (!address.has("neck")) address.set("neck", "level");
    const then = address.toString();
    window.history.replaceState(null, "", `#${then}`);
    return then;
  });
  // Each arrival by the address - a link followed, back or forward - starts the page afresh.
  const [arrival, setArrival] = useState(0);
  useEffect(() => {
    const moved = () => {
      setHash(here());
      setArrival((n) => n + 1);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", moved);
    return () => window.removeEventListener("hashchange", moved);
  }, []);
  const go = useCallback((to: string) => { window.location.hash = to; }, []);
  const replace = useCallback((to: string) => {
    window.history.replaceState(null, "", `#${to}`);
    setHash(to);
  }, []);

  const route = useMemo(() => routeOf(hash), [hash]);
  const home = useCallback(() => go("jumpers"), [go]);
  const open = useCallback((id: string) => go(`jumper=${id}`), [go]);
  const design = useCallback(() => go("design"), [go]);
  const linked = useMemo(() => (route.page === "keep" ? fromLink(route.link) : undefined), [route]);

  switch (route.page) {
    case "home":
      return <Home projects={projects} onOpen={open} onDesign={design} />;
    case "keep":
      return <FromLink linked={linked} onOpen={(id) => replace(`jumper=${id}`)} onHome={() => replace("jumpers")} />;
    case "jumper": {
      const project = projects.find((p) => p.id === route.id);
      if (!project) {
        return <Home projects={projects} onOpen={open} onDesign={design} />;
      }
      return (
        <JumperPage
          key={project.id}
          project={project}
          tab={route.tab}
          onTab={(tab) => replace(tab === "knit" ? `jumper=${project.id}` : `jumper=${project.id}&on=${tab}`)}
          onHome={home}
          onCopy={(address) => go(address)}
        />
      );
    }
    case "design":
      return (
        <Designer
          key={arrival}
          initial={route.address ? designAt(route.address) : defaultDesign}
          projects={projects}
          onHome={home}
          onStarted={open}
          onReset={() => { replace("design"); setArrival((n) => n + 1); }}
        />
      );
  }
}
