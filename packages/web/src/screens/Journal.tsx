// The company's journal: the chronicle of what happened, the Wall of Lanterns, and what's known of the world.
import { useState } from "react";
import { CLASSES, LANDMARKS } from "@tavern/engine";
import type { AppCtx } from "../App";
import { CLASS_ICON } from "../components/ui";

type Tab = "chronicle" | "wall" | "world";

export function Journal({ ctx }: { ctx: AppCtx }) {
  const [tab, setTab] = useState<Tab>("chronicle");
  const campaign = ctx.campaign;
  if (!campaign) return <div className="stage-loading">Finding the journal…</div>;
  const c = campaign.campaign;
  const byWeek = new Map<number, string[]>();
  for (const e of [...c.chronicle].reverse()) byWeek.set(e.week, [...(byWeek.get(e.week) ?? []), e.text]);
  const done = campaign.scenarios.filter((s) => s.completed);
  return (
    <div className="journal book">
      <header className="book-head">
        <div className="drawer-kicker">The company of {c.name}</div>
        <h1>Journal</h1>
        <div className="tabs">
          <button className={tab === "chronicle" ? "active" : ""} onClick={() => setTab("chronicle")}>Chronicle</button>
          <button className={tab === "wall" ? "active" : ""} onClick={() => setTab("wall")}>Wall of Lanterns ({c.retired.length})</button>
          <button className={tab === "world" ? "active" : ""} onClick={() => setTab("world")}>The Marches</button>
        </div>
      </header>
      {tab === "chronicle" && (
        <div className="book-page">
          {!c.chronicle.length && <p className="muted">No tales told yet. Yours could be the first.</p>}
          {[...byWeek.entries()].map(([week, items]) => (
            <section key={week} className="chron-week">
              <h3>Week {week}</h3>
              <ul>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
            </section>
          ))}
        </div>
      )}
      {tab === "wall" && (
        <div className="book-page">
          <p className="muted">Every hero who hung up their sword — or was laid to rest — has a lantern on the wall of the Broken Lantern.</p>
          {!c.retired.length && <p className="muted">The wall is bare. For now.</p>}
          <ul className="lantern-wall">
            {c.retired.map((r) => (
              <li key={r.characterId}>
                <span className="lantern-glyph">🏮</span>
                <strong>{r.name}</strong>{r.prestige ? " ★" : ""}
                <span className="small muted">{CLASS_ICON[r.classId]} {CLASSES[r.classId]?.name} · week {r.week}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {tab === "world" && (
        <div className="book-page">
          <h2>{campaign.world.name}</h2>
          {campaign.world.overview.split(/\n+/).map((p, i) => <p key={i} className="prose">{p}</p>)}
          <h3>Places found ({(c.discovered ?? []).length} of {LANDMARKS.length})</h3>
          {(c.discovered ?? []).length ? (
            <ul>{LANDMARKS.filter((l) => c.discovered?.includes(l.id)).map((l) => <li key={l.id}><strong>{l.name}</strong> <span className="muted small">— {l.description}</span></li>)}</ul>
          ) : <p className="muted">Nothing yet. Travel the Marches — the careful pace spots more.</p>}
          <h3>Deeds done</h3>
          {done.length ? <ul>{done.map((s) => <li key={s.id}><strong>{s.name}</strong> <span className="muted small">— {s.location}</span></li>)}</ul> : <p className="muted">None yet.</p>}
          {c.flags.length > 0 && <><h3>What the Marches remember</h3><p className="small muted">{c.flags.map((f) => f.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()).join(" · ")}</p></>}
        </div>
      )}
    </div>
  );
}
