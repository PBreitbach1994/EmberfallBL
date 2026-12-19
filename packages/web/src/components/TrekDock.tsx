// The trek controls shown in the adventure's bottom dock while the party is on the road.
import { useState } from "react";
import { VoteChips } from "./table/TablePieces";
import { PACES, TERRAIN_INFO, WEATHER, type AdventureAction, type Pace, type TrekView } from "@tavern/engine";

export function TrekDock({ trek, canAct, busy, act, votes }: { trek: TrekView; canAct: boolean; busy: boolean; act: (a: AdventureAction) => void; votes?: (optionId: string) => string[] }) {
  const [pace, setPace] = useState<Pace>(trek.pace);
  const w = WEATHER[trek.weather];
  const short = trek.rations < trek.mouths;
  return (
    <>
      <div className="dock-head trek-status">
        <strong>{trek.phase === "camp" ? `Night ${trek.day}` : `Day ${trek.day} on the road`}</strong>
        <span className="trek-chip" title={w.text}>{w.icon} {w.name}</span>
        <span className="trek-chip" title={TERRAIN_INFO[trek.terrain].description}>{TERRAIN_INFO[trek.terrain].name} · {trek.region}</span>
        <span className="trek-chip">🧭 {trek.daysLeft === 0 ? "Arriving" : `~${trek.daysLeft} day${trek.daysLeft === 1 ? "" : "s"} to ${trek.destination}`}</span>
        <span className={`trek-chip ${short ? "warn" : ""}`} title="Each hero eats one ration when you rest for the night">🍞 {trek.rations} ration{trek.rations === 1 ? "" : "s"} · {trek.mouths} to feed</span>
        {trek.safe && <span className="trek-chip good">🗺 Safe roads</span>}
      </div>
      {trek.phase === "travel" && (
        <div className="trek-travel">
          <div className="pace-picker" role="radiogroup" aria-label="Pace">
            {(Object.keys(PACES) as Pace[]).map((p) => (
              <button key={p} role="radio" aria-checked={pace === p} className={`pace ${pace === p ? "on" : ""}`} onClick={() => setPace(p)} title={PACES[p].blurb}>
                <strong>{PACES[p].name}</strong><span>{PACES[p].blurb}</span>
              </button>
            ))}
          </div>
          <button className="primary big travel-btn" disabled={!canAct || busy} onClick={() => act({ kind: "travel", pace })}>
            {busy ? "Travelling…" : `Travel on ›`}
          </button>
        </div>
      )}
      {trek.phase === "camp" && (
        <div className="choice-grid">
          {trek.campOptions.map((o) => (
            <button key={o.id} className="choice-card" disabled={!canAct || busy} onClick={() => act({ kind: "camp", choice: o.id })}>
              <span className="choice-label">{o.id === "rest" ? "⛺" : o.id === "forage" ? "🏹" : "🌙"} {o.label}</span>
              <span className="choice-why">{o.blurb}</span>
              <span className="checklabel">{o.note}</span>
              <VoteChips names={votes?.(o.id) ?? []} />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
