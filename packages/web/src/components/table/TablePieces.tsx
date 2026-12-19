// Pieces of the shared table: the party vote banner, table talk with DM whispers, and the take-a-seat card.
import { useEffect, useMemo, useRef, useState } from "react";
import type { AdventureAction, AdventureView, CharacterSheet } from "@tavern/engine";
import { CLASSES } from "@tavern/engine";
import { Drawer } from "./Drawer";
import { Portrait } from "../art/Portrait";
import { api, attempt, toast } from "../../api";

/** Who has voted for what: shown above the choices while a party vote is open. */
export function VoteBanner({ view, me, act }: { view: AdventureView; me: string; act: (a: AdventureAction) => void }) {
  const v = view.vote;
  if (!v) return null;
  const waiting = v.voters.filter((x) => !x.optionId);
  const mine = v.voters.find((x) => x.userId === me);
  return (
    <div className="vote-banner" role="status">
      <span>🗳 <strong>Party vote</strong> — {waiting.length ? <>waiting on {waiting.map((w) => (w.userId === me ? "you" : w.name)).join(", ")}</> : "everyone has voted"}</span>
      {mine && !mine.optionId && <span className="small">Pick a choice below to cast your vote. A majority decides.</span>}
      {mine?.optionId && <span className="small muted">You can change your vote until it's decided.</span>}
      {v.canCall && <button className="tiny" onClick={() => act({ kind: "callVote" })}>Call the vote now</button>}
    </div>
  );
}

/** Names of the voters backing one option. */
export function votersFor(view: AdventureView, optionId: string): string[] {
  return (view.vote?.voters ?? []).filter((x) => x.optionId === optionId).map((x) => x.name);
}

export function VoteChips({ names }: { names: string[] }) {
  if (!names.length) return null;
  return <span className="vote-chips">{names.map((n) => <span key={n} className="vote-chip">🗳 {n}</span>)}</span>;
}

/** Out-of-character chat for the table; the DM can whisper to one player, and players can whisper back. */
export function TableChat({ view, me, act, onClose, onSeen }: { view: AdventureView; me: string; act: (a: AdventureAction) => Promise<void> | void; onClose: () => void; onSeen: (n: number) => void }) {
  const [text, setText] = useState("");
  const [to, setTo] = useState("");
  const lines = view.chat ?? [];
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { onSeen(lines.length); end.current?.scrollIntoView({ block: "end" }); }, [lines.length]);
  const isDm = view.dmUserId === me;
  const players = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of view.party) if (p.controller === "human" && p.userId !== me && p.userName) m.set(p.userId, p.userName);
    return [...m.entries()];
  }, [view.party, me]);
  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setText("");
    await act({ kind: "chat", text: t, to: to || undefined });
  };
  return (
    <Drawer title="Table talk" kicker={`Out of character · ${(view.present ?? []).length} at the table`} onClose={onClose}
      footer={
        <div className="chat-compose">
          {(isDm ? players.length > 0 : !!view.dmUserId && view.dmUserId !== me) && (
            <select value={to} onChange={(e) => setTo(e.target.value)} aria-label="Send to">
              <option value="">Everyone</option>
              {isDm ? players.map(([id, name]) => <option key={id} value={id}>Whisper to {name}</option>) : <option value={view.dmUserId}>Whisper to the DM</option>}
            </select>
          )}
          <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void send(); } }} placeholder="Say something to the table…" aria-label="Message" maxLength={600} />
          <button className="primary" disabled={!text.trim()} onClick={send}>Send</button>
        </div>
      }>
      <div className="chat-lines">
        {!lines.length && <p className="muted small">Nothing said yet. Table talk stays out of the story log.</p>}
        {lines.map((l) => (
          <div key={l.id} className={`chat-line ${l.userId === me ? "mine" : ""} ${l.to ? "whisper" : ""}`}>
            <div className="small muted">{l.name}{l.to ? ` → ${l.to === me ? "you" : l.toName ?? "?"} (whisper)` : ""} · {new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
            <div>{l.text}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
    </Drawer>
  );
}

/** For someone watching an adventure with open seats: bring one of your heroes to the table. */
export function TakeSeat({ view, heroes, onJoined }: { view: AdventureView; heroes: CharacterSheet[]; onJoined: (v: AdventureView) => void }) {
  const ready = heroes.filter((h) => !h.dead && !h.retired && !h.activeAdventureId);
  const busy = heroes.filter((h) => !h.dead && !h.retired && h.activeAdventureId);
  const join = async (id: string) => {
    const r = await attempt(() => api<{ view: AdventureView }>(`/adventures/${view.id}/join`, { body: { characterId: id } }));
    if (r) { toast("You've taken a seat at the table."); onJoined(r.view); }
  };
  return (
    <section className="take-seat">
      <div className="drawer-kicker">{view.openSeats} open seat{view.openSeats === 1 ? "" : "s"}</div>
      <h2>Take a seat at this table</h2>
      {!ready.length ? (
        <p className="small muted">{busy.length ? "Your heroes are all out on other adventures." : "You need a hero first — make one on the Party page."}</p>
      ) : (
        <div className="seat-heroes">
          {ready.map((h) => (
            <button key={h.id} className="seat-hero" onClick={() => join(h.id)}>
              <Portrait seed={h.id} species={h.species} classId={h.classId} size={44} />
              <span><strong>{h.name}</strong><span className="small muted"> L{h.level} {CLASSES[h.classId]?.name}</span></span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** Copy a link friends can open to watch or join this adventure. */
export async function copyInvite(id: string) {
  const url = `${location.origin}${location.pathname}#adventure/${id}`;
  try { await navigator.clipboard.writeText(url); toast("Invite link copied — send it to a friend in this campaign."); }
  catch { prompt("Copy this link:", url); }
}
