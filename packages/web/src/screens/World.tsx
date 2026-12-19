// The hub: the world map of the Marches. Jobs are pins; parties out on the road are tokens on them.
import { useMemo, useState } from "react";
import type { AdventureSummary, ScenarioSummary } from "@tavern/engine";
import type { AppCtx } from "../App";
import { HexMap, useMapPins, type MapPin } from "../components/art/HexMap";
import { Vignette } from "../components/art/Vignette";
import { Drawer } from "../components/table/Drawer";
import { Icon } from "../components/table/icons";
import { CLASS_ICON, Pill } from "../components/ui";
import { FACTIONS, standing, standingTier } from "@tavern/engine";
import { DifficultyControl, JoinAdventure, StartAdventure } from "./Tavern";

const live = (a: AdventureSummary) => a.status === "exploring" || a.status === "combat";
const cleanHook = (h: string) => h.replace(/^["“]+|["”]+$/g, "");

export function World({ ctx }: { ctx: AppCtx }) {
  const campaign = ctx.campaign;
  const [selected, setSelected] = useState<string | null>(null);
  const [starting, setStarting] = useState<ScenarioSummary | null>(null);
  const [joining, setJoining] = useState<AdventureSummary | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const adventures = campaign?.adventures ?? [];
  const activeByScenario = useMemo(() => {
    const m: Record<string, number> = {};
    for (const a of adventures) if (live(a) && a.scenarioId) m[a.scenarioId] = (m[a.scenarioId] ?? 0) + 1;
    return m;
  }, [adventures]);
  const pins = useMapPins(campaign?.scenarios ?? [], activeByScenario);
  if (!campaign) return <div className="stage-loading">Unrolling the map…</div>;
  const c = campaign.campaign;
  const pick = pins.find((p) => p.id === selected);
  const open = campaign.scenarios.filter((s) => s.available && !s.completed);
  const active = adventures.filter(live);

  return (
    <div className={`world ${pick || listOpen ? "has-drawer" : ""}`}>
      <HexMap pins={pins} discovered={c.discovered ?? []} revealed={c.revealed ?? []} selectedId={selected} onPick={(p: MapPin) => { setSelected(p.id); setListOpen(false); }} winter={c.season === "winter"}>
        <div className="world-hud">
          <div className="hud-card">
            <div className="hud-title">{c.name}</div>
            <div className="hud-row">
              <span title="Days since the company formed">Day {c.day ?? (c.week - 1) * 7 + 1} · Week {c.week}</span>
              <span className={c.season === "winter" ? "cold" : "warm"}>{c.season === "winter" ? "❄ Winter" : "☀ Summer"}</span>
              <span title="How well Emberfall is doing">Prosperity {c.prosperity}</span>
              <span title="What the Marches think of you">Renown {c.reputation}</span>
            </div>
            <div className="hud-row">
              <DifficultyControl ctx={ctx} />
              {!campaign.aiAvailable && <Pill kind="warn">AI DM offline — scripted mode</Pill>}
              {c.settings.hardcore && <Pill kind="bad">Hardcore</Pill>}
            </div>
          </div>
          <button className="hud-jobs" onClick={() => { setListOpen(!listOpen); setSelected(null); }}>
            <Icon name="scroll" /> Job board <span className="count">{open.length}</span>
          </button>
        </div>

        {active.length > 0 && (
          <div className="parties-tray" aria-label="Parties on the road">
            {active.map((a) => (
              <div key={a.id} className="party-chip">
                <div className="party-chip-main" onClick={() => ctx.go({ name: "adventure", id: a.id })} role="button" tabIndex={0}>
                  <strong>{a.title}</strong>
                  <span className="small">{a.party.map((p) => `${CLASS_ICON[p.classId] ?? ""}${p.name}`).join(" · ")}</span>
                  <span className="small muted">{a.status === "combat" ? "⚔ In battle" : "On the road"} · {a.dmMode === "ai" ? "AI DM" : a.dmMode === "human" ? "Human DM" : "Scripted"}{a.autonomous ? " · AI party" : ""}</span>
                </div>
                <div className="party-chip-actions">
                  {a.openSeats > 0 && <button className="tiny" onClick={() => setJoining(a)}>Join ({a.openSeats})</button>}
                  <button className="tiny primary" onClick={() => ctx.go({ name: "adventure", id: a.id })}>Open</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </HexMap>

      {listOpen && (
        <Drawer title="The Job Board" kicker="Nailed up at the Broken Lantern" onClose={() => setListOpen(false)}>
          <ul className="joblist">
            {[...campaign.scenarios].sort((a, b) => Number(a.arc === "Contracts") - Number(b.arc === "Contracts") || Number(b.available && !b.completed) - Number(a.available && !a.completed) || a.recommendedLevel[0] - b.recommendedLevel[0]).flatMap((s, i, all) => [
              ...(s.arc === "Contracts" && all[i - 1]?.arc !== "Contracts" ? [<li key="ct-head" className="group">Contracts this week</li>] : []),
              (
              <li key={s.id} className={`${s.available ? "" : "locked"} ${s.completed ? "done" : ""}`}>
                <button onClick={() => { setSelected(s.id); setListOpen(false); }}>
                  <span className="job-name">{s.completed ? "✓ " : !s.available ? "🔒 " : ""}{s.name}</span>
                  <span className="small muted">{s.location} · level {s.recommendedLevel[0]}–{s.recommendedLevel[1]}</span>
                </button>
              </li>
              ),
            ])}
            {!campaign.scenarios.length && <li className="muted">The board is empty. Strange, for a frontier town.</li>}
          </ul>
        </Drawer>
      )}

      {pick && (
        <Drawer kicker={`${pick.scenario.arc} · ${pick.scenario.location}`} title={pick.scenario.name} onClose={() => setSelected(null)}
          footer={
            <div className="row end">
              {pick.scenario.available
                ? <button className="primary big" onClick={() => setStarting(pick.scenario)}>{pick.scenario.completed ? "Play it again" : "Assemble a party"}</button>
                : <span className="muted small">{pick.scenario.reason ?? "Not yet available."}</span>}
            </div>
          }>
          <Vignette text={`${pick.scenario.id} ${pick.scenario.name} ${pick.scenario.location}`} seed={pick.scenario.id} height={130} />
          <div className="row">
            <Pill>Level {pick.scenario.recommendedLevel[0]}–{pick.scenario.recommendedLevel[1]}</Pill>
            {pick.scenario.completed && <Pill kind="good">Completed</Pill>}
            {!pick.scenario.available && <Pill kind="muted">Locked</Pill>}
            {pick.parties > 0 && <Pill kind="warn">{pick.parties} part{pick.parties === 1 ? "y" : "ies"} there now</Pill>}
          </div>
          <blockquote className="hook">“{cleanHook(pick.scenario.hook)}”</blockquote>
          {pick.scenario.available ? <p>{pick.scenario.summary}</p> : <p className="muted">Rumours only. Finish earlier jobs to learn more.</p>}
          {(() => {
            const ct = (c.contracts ?? []).find((x) => `ct_${x.id}` === pick.id);
            if (!ct) return null;
            return (
              <div className="inset small">
                <strong>Contract</strong> for {FACTIONS[ct.faction].name} ({standingTier(standing(c, ct.faction))}) · posted by {ct.patron}<br />
                Pays {ct.gold} gp · comes down after week {ct.expiresWeek}{ct.expiresWeek - c.week <= 1 ? " (soon!)" : ""} · success improves your standing with them.
              </div>
            );
          })()}
          {active.filter((a) => a.scenarioId === pick.id).map((a) => (
            <div key={a.id} className="row spread inset">
              <span className="small">{a.party.map((p) => p.name).join(", ")} {a.party.length === 1 ? "is" : "are"} here now.</span>
              <button className="tiny" onClick={() => ctx.go({ name: "adventure", id: a.id })}>Open</button>
            </div>
          ))}
        </Drawer>
      )}

      {starting && <StartAdventure ctx={ctx} scenario={starting} onClose={() => setStarting(null)} />}
      {joining && <JoinAdventure ctx={ctx} adv={joining} onClose={() => setJoining(null)} />}
    </div>
  );
}
