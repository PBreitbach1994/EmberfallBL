import { Vignette } from "../components/art/Vignette";
import { Portrait } from "../components/art/Portrait";
import { Dice } from "../components/DiceArena";
import { SPECIES } from "@tavern/engine";
const speciesId = (name: string) => Object.values(SPECIES).find((s) => s.name === name)?.id ?? "human";
import { useEffect, useState } from "react";
import type { AdventureAction, AdventureView } from "@tavern/engine";
import { CLASSES } from "@tavern/engine";
import type { AppCtx } from "../App";
import { api, attempt, useAdventure } from "../api";
import { CLASS_ICON, Pill } from "../components/ui";
import { Log } from "../components/Log";
import { Combat } from "./Combat";
import { DmPanel, spawnAction } from "./DmPanel";
import { Icon } from "../components/table/icons";
import { HexMap } from "../components/art/HexMap";
import { TrekDock } from "../components/TrekDock";
import { TableChat, TakeSeat, VoteBanner, VoteChips, copyInvite, votersFor } from "../components/table/TablePieces";
import { nudge } from "../components/table/TurnAlerts";

export function Adventure({ ctx, id }: { ctx: AppCtx; id: string }) {
  const { view, setView, error } = useAdventure(id);
  // follow the story: when new entries arrive outside a battle, bring the newest text into view
  const storyLen = view && !view.encounter ? view.log.length : 0;
  useEffect(() => {
    if (!storyLen) return;
    const el = document.querySelector(".stage-adventure");
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [storyLen]);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [actorId, setActorId] = useState<string>("");
  const [spawning, setSpawning] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [seenChat, setSeenChat] = useState<number | null>(null);
  const me = ctx.user.id;
  // a nudge when the table starts waiting on you while this tab is in the background
  const myTurn = !!view?.waitingOn?.includes(me);
  useEffect(() => { if (myTurn && document.hidden && view) nudge(view.title, view.id); }, [myTurn]);
  const chatLen = view?.chat?.length ?? 0;
  useEffect(() => { if (seenChat === null && view) setSeenChat(chatLen); }, [view?.id, chatLen]);

  if (error) return <div className="panel error">{error} <button onClick={() => ctx.go({ name: "tavern" })}>Back to the tavern</button></div>;
  if (!view) return <div className="panel">Unrolling the map…</div>;

  const myMembers = view.party.filter((p) => p.userId === me && p.controller === "human" && !p.dead);
  const isDm = view.dmUserId === me;
  const inParty = view.party.some((p) => p.userId === me) || isDm || view.hostUserId === me;
  const actingId = myMembers.find((p) => p.characterId === actorId)?.characterId ?? myMembers[0]?.characterId;
  const over = view.status === "complete" || view.status === "failed" || view.status === "retreated";

  const act = async (action: AdventureAction, characterId?: string) => {
    setBusy(true);
    const r = await attempt(() => api<{ view: AdventureView }>(`/adventures/${view.id}/act`, { body: { characterId: characterId ?? actingId, action } }));
    setBusy(false);
    if (r) setView(r.view);
  };

  const say = async () => {
    const t = text.trim();
    if (!t) return;
    setText("");
    await act({ kind: "say", text: t }, actingId);
  };


  const back = () => { ctx.refreshCampaign(); ctx.refreshCharacters(); ctx.go({ name: "tavern" }); };
  const options = view.event ? view.event.options : view.node?.options ?? [];
  const optionKind = view.event ? "event" : "choose";
  const trek = view.trek;
  const sceneTitle = view.event ? view.event.title : trek ? (trek.phase === "camp" ? `Night ${trek.day}` : `Day ${trek.day} on the road`) : view.node?.title;

  return (
    <div className={`adventure scene-table ${view.encounter ? "in-combat" : ""}`}>
      <Dice log={view.log} combatLog={view.encounter?.log} skins={view.diceSkins} />
      <header className="scene-bar">
        <button className="icon-btn" onClick={back} aria-label="Back to the map" title="Back to the map"><Icon name="back" /></button>
        <div className="scene-bar-title">
          <div className="drawer-kicker">{view.encounter ? "⚔ Battle" : view.event || trek ? "On the road" : "Adventure"}{sceneTitle ? ` · ${sceneTitle}` : ""}</div>
          <h1>{view.title}</h1>
        </div>
        <div className="scene-bar-tags">
          <Pill>{view.dmMode === "ai" ? "AI DM" : view.dmMode === "human" ? "Human DM" : "Scripted DM"}</Pill>
          {view.autonomous && <Pill kind="muted">AI party</Pill>}
          {!inParty && <Pill kind="muted">Spectating</Pill>}
          {view.thinking && <span className="thinking">The DM is thinking<span className="dots">…</span></span>}
          {myTurn && <span className="your-turn">Your turn</span>}
          <button className="tiny" onClick={() => copyInvite(view.id)} title="Copy a link to this adventure">🔗 Invite</button>
          <button className="tiny chat-btn" onClick={() => setChatOpen(true)} aria-label="Table talk">
            💬 Table{chatLen > (seenChat ?? chatLen) ? <span className="rail-badge">{chatLen - (seenChat ?? chatLen)}</span> : null}
          </button>
          {inParty && !over && view.hostUserId === me && <button className="tiny" onClick={() => { if (confirm("Retreat to Emberfall? The scenario will count as a retreat.")) act({ kind: "retreat" }); }}>Retreat</button>}
        </div>
      </header>

      <div className="party-strip" aria-label="The party">
        {view.party.map((p) => {
          const pct = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));
          const myComp = p.userId === me;
          return (
            <div key={p.characterId} className={`party-token ${p.dead ? "dead" : ""} ${p.characterId === actingId ? "acting" : ""} ${p.controller === "human" && (view.present ?? []).includes(p.userId) ? "present" : ""}`} title={`${p.name} — L${p.level} ${CLASSES[p.classId]?.name ?? ""} · AC ${p.ac} · ${p.hp}/${p.maxHp} HP`}>
              <div className="token-ring" style={{ ["--hp" as string]: `${pct * 360}deg`, ["--hpc" as string]: pct > 0.5 ? "#6fae5a" : pct > 0.25 ? "#d9a441" : "#c8503f" }}>
                <Portrait seed={p.characterId} species={speciesId(p.species)} classId={p.classId} size={46} dead={p.dead} />
              </div>
              <div className="token-text">
                <strong>{p.name}</strong>
                <span className="small muted">{CLASS_ICON[p.classId] ?? ""} L{p.level} · {p.hp}/{p.maxHp} · AC {p.ac} · {p.controller === "human" ? (p.userName ?? "player") : "AI"}</span>
                {p.conditions.length > 0 && <span className="small warn-text">{p.conditions.join(", ")}</span>}
                {myComp && !over && !p.dead && (
                  p.controller === "ai-player"
                    ? <button className="linkbtn small" onClick={() => act({ kind: "takeOver", characterId: p.characterId })}>Take over</button>
                    : <button className="linkbtn small" onClick={() => act({ kind: "release", characterId: p.characterId })}>Hand to AI</button>
                )}
              </div>
            </div>
          );
        })}
        {view.dmMode === "human" && view.dmUserId && <div className={`party-token dm-token ${(view.present ?? []).includes(view.dmUserId) ? "present" : ""}`}><div className="token-ring empty">🎲</div><div className="token-text"><strong>Dungeon Master</strong><span className="small muted">{view.dmUserId === me ? "you" : "human DM"}</span></div></div>}
        {view.openSeats > 0 && <div className="party-token open-seat"><div className="token-ring empty">+</div><div className="token-text"><strong>Open seat</strong><span className="small muted">{view.openSeats} free — share the 🔗 Invite link</span></div></div>}
      </div>

      {over && (
        <section className={`outcome-card outcome-${view.status}`}>
          <div className="drawer-kicker">The tale is told</div>
          <h2>{view.status === "complete" ? "🏆 Victory" : view.status === "retreated" ? "🏳 Retreat" : "☠ Defeat"}</h2>
          {view.summary && <p>{view.summary.outcome}</p>}
          {view.summary && <div className="row"><Pill>{view.summary.xp} XP</Pill><Pill>{view.summary.gold} gp</Pill>{view.summary.embers ? <Pill>🔥 +{view.summary.embers} Embers</Pill> : null}</div>}
          <button className="primary big" onClick={back}>Return to the map</button>
        </section>
      )}

      <div className="scene-body">
        <div className="scene-main">
          {view.encounter ? (
            <Combat view={view} me={me} act={act} mapClickOverride={isDm && spawning ? (p) => { act(spawnAction(spawning, p)); setSpawning(null); } : undefined} />
          ) : (
            <article className="story-page">
              {trek ? (
                <div className="trek-map">
                  <HexMap pins={[]} onPick={() => undefined} discovered={ctx.campaign?.campaign.discovered ?? []} revealed={ctx.campaign?.campaign.revealed ?? []} winter={ctx.campaign?.campaign.season === "winter"} zoom={0.5}
                    route={{ path: trek.route, at: trek.at, destination: trek.destination }} />
                </div>
              ) : (
                <Vignette text={view.event ? `road ${view.event.title} ${view.event.text.slice(0, 80)}` : `${view.scenarioId} ${view.title} ${view.node?.title ?? ""}`} seed={view.event?.id ?? view.node?.id ?? view.id} height={150} />
              )}
              <Log entries={view.log} filter={(e) => e.kind !== "roll"} />
              {view.event && (
                <div className="road-event">
                  <div className="drawer-kicker">Road event</div>
                  <h2>{view.event.title}</h2>
                  <p className="prose">{view.event.text}</p>
                </div>
              )}
            </article>
          )}
          {isDm && view.dmInfo && <DmPanel view={view} act={act} spawning={spawning} setSpawning={setSpawning} />}
        </div>
        <aside className="scene-side">
          <section className="side-card">
            <h3>{view.encounter ? "Story so far" : "Dice & discoveries"}</h3>
            {view.encounter
              ? <Log entries={view.log} compact filter={(e) => e.kind === "narration" || e.kind === "dialogue" || e.kind === "system"} />
              : <Log entries={view.log} compact filter={(e) => e.kind === "roll" || e.kind === "check" || e.kind === "loot" || e.kind === "level"} />}
          </section>
        </aside>
      </div>

      {!inParty && !over && view.openSeats > 0 && <TakeSeat view={view} heroes={ctx.characters} onJoined={(v) => { setView(v); void ctx.refreshCharacters(); }} />}
      {!view.encounter && !over && trek && !view.event && (
        <section className="choice-dock trek-dock" aria-label="The road">
          <VoteBanner view={view} me={me} act={(a) => act(a)} />
          <TrekDock trek={trek} canAct={inParty && !busy} busy={busy} act={(a) => act(a)} votes={(id) => votersFor(view, id)} />
        </section>
      )}
      {!view.encounter && !over && (view.event || view.node) && (
        <section className="choice-dock" aria-label="What will you do?">
          <div className="dock-head">
            <strong>{sceneTitle}</strong>
            {view.node && !view.event && view.node.npcs.length > 0 && (
              <span className="npc-chips">{view.node.npcs.map((n) => <span key={n.name} className="npc-chip" title={n.role}>{n.name}</span>)}</span>
            )}
          </div>
          <VoteBanner view={view} me={me} act={(a) => act(a)} />
          <div className="choice-grid">
            {options.map((o) => (
              <button key={o.id} className="choice-card" disabled={!inParty || !o.available || busy || (isDm && !myMembers.length)} onClick={() => act({ kind: optionKind, optionId: o.id } as AdventureAction)} title={o.reason}>
                <span className="choice-label">{o.label}</span>
                {o.check && <span className="checklabel">🎲 {o.check}</span>}
                {!o.available && o.reason && <span className="choice-why">{o.reason}</span>}
                <VoteChips names={votersFor(view, o.id)} />
              </button>
            ))}
          </div>
          {!view.event && myMembers.length > 0 && (
            <div className="speak-bar">
              {myMembers.length > 1 && (
                <select value={actingId} onChange={(e) => setActorId(e.target.value)} aria-label="Who acts">
                  {myMembers.map((p) => <option key={p.characterId} value={p.characterId}>{p.name}</option>)}
                </select>
              )}
              <textarea rows={1} value={text} onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); say(); } }}
                placeholder={view.dmMode === "scripted" ? "Speak in character (the scripted DM only resolves the choices above)" : "Or say what you do — speak, act, investigate…"}
                disabled={busy} aria-label="What do you do?" />
              <button className="primary" disabled={busy || !text.trim()} onClick={say}>Act</button>
            </div>
          )}
        </section>
      )}
      {chatOpen && <TableChat view={view} me={me} act={(a) => act(a)} onClose={() => setChatOpen(false)} onSeen={(n) => setSeenChat(n)} />}
    </div>
  );
}
