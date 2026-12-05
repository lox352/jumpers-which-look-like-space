import { useMemo, useState } from "react";
import { sizeById } from "../garment/sizes";
import { designAt } from "../state";
import { Linked, Project, byRecent, getProject, keepLinked, removeProject, safariTab } from "../jumpers/projects";
import { YOKES, knittedShare, skyWords } from "./words";

/*
 * Your jumpers: every one started in this browser, the latest knitted
 * first, each a way back to its knitting; and the way to design another.
 */

interface Props {
  projects: Project[];
  onOpen: (id: string) => void;
  onDesign: () => void;
}

const share = (p: Project) => Math.min(100, (p.progress / p.count) * 100);

function JumperCard({ project, children }: { project: Project; children?: React.ReactNode }) {
  const design = useMemo(() => designAt(project.design, "level"), [project.design]);
  const yoke = YOKES.find((y) => y.id === design.construction)!.name;
  const done = project.progress >= project.count;
  return (
    <article className="jumper-card">
      <div className="jumper-swatch" aria-hidden="true" style={{ background: `linear-gradient(160deg, ${design.night} 0 46%, ${design.milky} 46% 60%, ${design.night} 60%)` }} />
      <div className="jumper-card-text">
        <h2>{project.name}</h2>
        <p className="quiet">{yoke} yoke, chest {sizeById(design.size).chestCm}cm{design.direction === "up" ? ", from the bottom up" : ""} · {skyWords(design)}</p>
        <div className="progress-bar" aria-hidden="true"><span style={{ width: `${share(project)}%` }} /></div>
        <p className="jumper-at">
          <strong>{done ? "Knitted" : project.progress > 0 ? `${knittedShare(project.progress, project.count)} knitted` : "Not started"}</strong>
          {!done && project.progress > 0 && project.at && <span className="quiet"> · {project.at}</span>}
        </p>
      </div>
      {children}
    </article>
  );
}

export function Home({ projects, onOpen, onDesign }: Props) {
  const safari = safariTab();
  const list = byRecent(projects);
  const remove = (p: Project) => {
    if (window.confirm(`Delete “${p.name}”, and how far it has got? It can't be undone, unless you have its link.`)) removeProject(p.id);
  };
  return (
    <div className="app home">
      <header className="masthead">
        <h1>
          <span className="mark" aria-hidden="true" />
          Jumpers which look like space
        </h1>
        <button className="share" onClick={onDesign}>Design a jumper</button>
      </header>
      <main className="home-main">
        <h2 className="home-title">Your jumpers</h2>
        {list.length === 0 && <p className="quiet">None yet. Design one, and start knitting it: it is kept here, with how far it has got.</p>}
        <div className="jumper-list">
          {list.map((p) => (
            <JumperCard key={p.id} project={p}>
              <div className="jumper-actions">
                <button className="button" onClick={() => onOpen(p.id)}>
                  {p.progress >= p.count ? "Look back" : p.progress > 0 ? "Carry on" : "Start knitting"}
                </button>
                <button className="link danger" onClick={() => remove(p)}>Delete</button>
              </div>
            </JumperCard>
          ))}
          <button className="jumper-card new" onClick={onDesign}>
            <span className="plus" aria-hidden="true">+</span>
            <span><strong>Design another</strong><span className="quiet"> The designer opens on the last design you worked on.</span></span>
          </button>
        </div>
        <section className="keeping">
          <h3>Kept in this browser</h3>
          <p>
            Your jumpers are kept here, on this device, and nowhere else. Each one's link holds all of it, its chart and how far it has got: copy it from the
            jumper's page and keep it somewhere, and opening it brings the jumper back, here or anywhere.
          </p>
          {safari && (
            <p>
              <strong>On an {safari === "iphone" ? "iPhone" : "iPad"}</strong>, Safari clears what a site keeps if it isn't opened for a few weeks. Add this
              site to your Home Screen (Share, then Add to Home Screen) and it keeps your jumpers for good.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}

/** A jumper opened from its link: kept here, if wanted. */
export function FromLink({ linked, onOpen, onHome }: { linked?: Linked; onOpen: (id: string) => void; onHome: () => void }) {
  const [error, setError] = useState<string>();
  const here = linked ? getProject(linked.project.id) : undefined;
  const keepIt = () => {
    if (!linked) return;
    try {
      keepLinked(linked);
      onOpen(linked.project.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="app home">
      <header className="masthead">
        <h1>
          <span className="mark" aria-hidden="true" />
          Jumpers which look like space
        </h1>
      </header>
      <main className="home-main">
        {!linked ? (
          <>
            <h2 className="home-title">This link is not whole</h2>
            <p className="quiet">Part of it may have been lost on the way: copy it again from the jumper's page.</p>
            <button className="button" onClick={onHome}>Your jumpers</button>
          </>
        ) : (
          <>
            <h2 className="home-title">A jumper from its link</h2>
            <div className="jumper-list">
              <JumperCard project={linked.project} />
            </div>
            {here ? (
              <p>
                This browser has it already, {here.progress >= here.count ? "knitted" : `${knittedShare(here.progress, here.count)} knitted`}. Keep the link's in its place, or open
                the one here.
              </p>
            ) : (
              <p>Keep it in this browser to carry on knitting it here.</p>
            )}
            {error && <p className="note error">{error}</p>}
            <div className="sheet-actions start">
              <button className="button" onClick={keepIt}>{here ? "Keep the link's" : "Keep it here"}</button>
              {here && <button className="button ghost" onClick={() => onOpen(here.id)}>Open the one here</button>}
              <button className="button ghost" onClick={onHome}>Not now</button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
