// The company's journal: the chronicle of what happened, the Wall of Lanterns, and what's known of the world.
import { useState } from "react";
import { CLASSES, FACTIONS, LANDMARKS, clockView, standing, standingTier, type FactionId } from "@tavern/engine";
import type { AppCtx } from "../App";
import { CLASS_ICON } from "../components/ui";

type Tab = "chronicle" | "factions" | "people" | "threats" | "wall" | "world";

export function Journal({ ctx }: { ctx: AppCtx }) {
  const [tab, setTab] = useState<Tab>("chronicle");
  const campaign = ctx.campaign;
  if (!campaign) return <div className="stage-loading">Finding the journal…</div>;
  const c = campaign.campaign;
  const byWeek = new Map<number, string[]>();
  for (const e of [...c.chronicle].reverse()) byWeek.set(e.week, [...(byWeek.get(e.week) ?? []), e.text]);
  const done = campaign.scenarios.filter((s) => s.completed && !s.id.startsWith("ct_"));
  const threats = clockView(c);
  const people = Object.values(c.npcs ?? {}).sort((a, b) => (b.lastSeenWeek ?? 0) - (a.lastSeenWeek ?? 0) || b.memories.length - a.memories.length);
  return (
    <div className="journal book">
      <header className="book-head">
        <div className="drawer-kicker">The company of {c.name}</div>
        <h1>Journal</h1>
        <div className="tabs">
          <button className={tab === "chronicle" ? "active" : ""} onClick={() => setTab("chronicle")}>Chronicle</button>
          <button className={tab === "threats" ? "active" : ""} onClick={() => setTab("threats")}>Threats{threats.some((t) => t.active) ? ` (${threats.filter((t) => t.active).length})` : ""}</button>
          <button className={tab === "factions" ? "active" : ""} onClick={() => setTab("factions")}>Factions</button>
          <button className={tab === "people" ? "active" : ""} onClick={() => setTab("people")}>People ({people.length})</button>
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
      {tab === "threats" && (
        <div className="book-page one-col">
          <p className="muted">Threats grow every week their villain goes unchecked. Finish the right job to end one.</p>
          {!threats.length && <p className="muted">All quiet, for now.</p>}
          <ul className="threats">
            {threats.map((t) => (
              <li key={t.id} className={t.resolved ? "resolved" : ""}>
                <Clock progress={t.progress} max={t.max} resolved={t.resolved} />
                <div>
                  <strong>{t.name}</strong> {t.resolved ? <span className="small">— ended</span> : t.progress >= t.max ? <span className="small warn-ink">— at its worst</span> : null}
                  <div className="small muted">{t.villain}</div>
                </div>
              </li>
            ))}
          </ul>
          {(c.rumours ?? []).length > 0 && (
            <>
              <h3>Talk in the common room (week {c.week})</h3>
              <ul className="rumours">{(c.rumours ?? []).map((r, i) => <li key={i}>“{r.text}” <span className="small muted">— {r.source}</span></li>)}</ul>
            </>
          )}
        </div>
      )}
      {tab === "factions" && (
        <div className="book-page one-col">
          <p className="muted">How the powers of the Marches see your company, from Hated (−3) to Allied (+3). Your choices move them.</p>
          <ul className="factions">
            {(Object.keys(FACTIONS) as FactionId[]).map((f) => {
              const n = standing(c, f);
              const perk = n >= 2 ? FACTIONS[f].perks[2] : n <= -2 ? FACTIONS[f].perks[-2] : undefined;
              return (
                <li key={f}>
                  <div className="row spread"><strong>{FACTIONS[f].name}</strong><span className={`tier tier-${n}`}>{standingTier(n)}</span></div>
                  <div className="standing-bar" aria-label={`${standingTier(n)} (${n})`}>{[-3, -2, -1, 0, 1, 2, 3].map((v) => <span key={v} className={`pip ${v === 0 ? "mid" : ""} ${(n > 0 && v > 0 && v <= n) || (n < 0 && v < 0 && v >= n) ? (n > 0 ? "on-good" : "on-bad") : ""}`} />)}</div>
                  <div className="small muted">{FACTIONS[f].leader} · {FACTIONS[f].blurb}</div>
                  {perk ? <div className="small perk">{n >= 2 ? "✦ " : "⚠ "}{perk}</div> : <div className="small muted">At Trusted: {FACTIONS[f].perks[2]}</div>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {tab === "people" && (
        <div className="book-page">
          {!people.length && <p className="muted">You haven't met anyone worth remembering. Yet.</p>}
          {people.map((p) => (
            <section key={p.name} className="person">
              <div className="row spread"><strong>{p.name}</strong><span className={`disp ${p.disposition > 0 ? "good" : p.disposition < 0 ? "bad" : ""}`}>{p.disposition > 2 ? "Devoted" : p.disposition > 0 ? "Warm" : p.disposition < -2 ? "Bitter enemy" : p.disposition < 0 ? "Cold" : "Acquainted"}</span></div>
              {p.faction && <div className="small muted">{FACTIONS[p.faction]?.name}</div>}
              {p.memories.length ? <ul className="small">{p.memories.slice(-4).reverse().map((m, i) => <li key={i}><span className="muted">wk {m.week}</span> {m.text}</li>)}</ul> : <p className="small muted">Met in week {p.lastSeenWeek ?? "?"}.</p>}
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

/** A threat clock drawn as a circle of segments. */
function Clock({ progress, max, resolved }: { progress: number; max: number; resolved?: boolean }) {
  const R = 18, C = 22;
  const seg = (i: number) => {
    const a0 = (i / max) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / max) * 2 * Math.PI - Math.PI / 2;
    return `M${C} ${C} L${C + R * Math.cos(a0)} ${C + R * Math.sin(a0)} A${R} ${R} 0 0 1 ${C + R * Math.cos(a1)} ${C + R * Math.sin(a1)} Z`;
  };
  return (
    <svg width={44} height={44} viewBox="0 0 44 44" className={`clock ${resolved ? "resolved" : ""}`} aria-label={`${progress} of ${max}`}>
      {Array.from({ length: max }, (_, i) => <path key={i} d={seg(i)} className={i < progress ? "filled" : ""} />)}
    </svg>
  );
}
