import { useCallback, useEffect, useMemo, useState } from "react";
import { Designer } from "./Designer";
import { LINK, Project, fromLink, listProjects, onProjects } from "./jumpers/projects";
import { designAt, storedDesign } from "./state";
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
 *   design                  the designer, on the design last worked on
 *   yoke=...                the designer, on the design the address is
 *
 * With nothing after the #, the site opens where it is most likely wanted:
 * on the knitting, if one jumper is on the needles; on your jumpers, if
 * there are others; and in the designer, if there are none.
 */

type Route =
  | { page: "home" }
  | { page: "jumper"; id: string; tab: Tab }
  | { page: "keep"; link: string }
  | { page: "design"; address?: string };

const opening = (projects: Project[]): string => {
  const going = projects.filter((p) => p.progress < p.count);
  if (going.length === 1) return `jumper=${going[0].id}`;
  return projects.length > 0 ? "jumpers" : "design";
};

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

export function App() {
  const [projects, setProjects] = useState(listProjects);
  useEffect(() => onProjects(() => setProjects(listProjects())), []);

  const [hash, setHash] = useState(() => {
    if (here()) return here();
    const to = opening(listProjects());
    window.history.replaceState(null, "", `#${to}`);
    return to;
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
          initial={route.address ? designAt(route.address) : storedDesign()}
          projects={projects}
          onHome={home}
          onStarted={open}
        />
      );
  }
}
