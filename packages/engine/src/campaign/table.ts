// The table: what happens between the players rather than in the story. When two or more people share a
// party, choices go to a vote; table talk (out of character) lives beside the story log, and a human DM can
// whisper to one player. Who the table is waiting on drives "your turn" alerts.
import type { AdventureState } from "./adventure.js";

export type VoteKind = "choose" | "event" | "camp";

export interface TableVote {
  kind: VoteKind;
  /** what is being decided (node id, event id or camp night): a vote resets if the scene moves on */
  key: string;
  /** userId -> their pick */
  votes: Record<string, { optionId: string; characterId?: string; at: number }>;
  openedAt: number;
}

export interface ChatLine { id: string; userId: string; name: string; text: string; at: number; to?: string; toName?: string }

/** Ask the host to decide once a vote has been open this long (anyone in the party may then call it). */
export const VOTE_PATIENCE_MS = 120_000;

/** The people who vote: each distinct human controlling a living member of the party. */
export function voters(adv: AdventureState, alive: (characterId: string) => boolean): string[] {
  const out: string[] = [];
  for (const p of adv.party) if (p.controller.kind === "human" && alive(p.characterId) && !out.includes(p.controller.userId)) out.push(p.controller.userId);
  return out;
}

/** Does a choice need a vote? Only when two or more people share the party and no human DM runs the table. */
export function needsVote(adv: AdventureState, voterIds: string[]): boolean {
  return adv.dmMode !== "human" && voterIds.length >= 2;
}

export function voteKey(adv: AdventureState, kind: VoteKind): string {
  if (kind === "event") return `event:${adv.pendingEvent ?? ""}`;
  if (kind === "camp") return `camp:${adv.trek?.day ?? 0}`;
  return `node:${adv.nodeId}`;
}

/** Tally a vote; returns the winning option once it's decided (a majority, everyone voted, or forced by the host). */
export function tally(vote: TableVote, voterIds: string[], hostUserId: string, force = false): { optionId: string; characterId?: string } | undefined {
  const entries = Object.entries(vote.votes).filter(([uid]) => voterIds.includes(uid)).sort((a, b) => a[1].at - b[1].at);
  if (!entries.length) return undefined;
  const counts = new Map<string, number>();
  for (const [, v] of entries) counts.set(v.optionId, (counts.get(v.optionId) ?? 0) + 1);
  const top = Math.max(...counts.values());
  const winners = [...counts.entries()].filter(([, n]) => n === top).map(([id]) => id);
  const majority = top > voterIds.length / 2;
  const everyone = voterIds.every((u) => vote.votes[u]);
  if (!majority && !everyone && !force) return undefined;
  let pick = winners[0];
  if (winners.length > 1) {
    const host = vote.votes[hostUserId];
    pick = host && winners.includes(host.optionId) ? host.optionId : entries.find(([, v]) => winners.includes(v.optionId))![1].optionId;
  }
  // the first person to back the winner acts on it (their hero rolls any check)
  const first = entries.find(([, v]) => v.optionId === pick)![1];
  return { optionId: pick, characterId: first.characterId };
}

/** Record a vote. Returns the decision when the vote is settled (and clears it). */
export function castVote(adv: AdventureState & { vote?: TableVote }, kind: VoteKind, userId: string, optionId: string, characterId: string | undefined, voterIds: string[], now = Date.now()) {
  const key = voteKey(adv, kind);
  if (!adv.vote || adv.vote.key !== key || adv.vote.kind !== kind) adv.vote = { kind, key, votes: {}, openedAt: now };
  adv.vote.votes[userId] = { optionId, characterId, at: now };
  const result = tally(adv.vote, voterIds, adv.hostUserId);
  if (result) adv.vote = undefined;
  return result;
}

/** Settle an open vote now (the host, or anyone in the party after the vote has waited a while). */
export function forceVote(adv: AdventureState & { vote?: TableVote }, userId: string, voterIds: string[], now = Date.now()) {
  const v = adv.vote;
  if (!v) return undefined;
  const patient = now - v.openedAt >= VOTE_PATIENCE_MS;
  if (userId !== adv.hostUserId && !(patient && voterIds.includes(userId))) throw new Error(`Only the host can call the vote${patient ? "" : " yet"}.`);
  const r = tally(v, voterIds, adv.hostUserId, true);
  if (!r) throw new Error("Nobody has voted yet.");
  adv.vote = undefined;
  return { kind: v.kind, ...r };
}

/** Is a stored vote still about the current decision? */
export function liveVote(adv: AdventureState & { vote?: TableVote }): TableVote | undefined {
  const v = adv.vote;
  return v && v.key === voteKey(adv, v.kind) ? v : undefined;
}

/** Add a line of table talk (kept to the last 150). */
export function addChat(adv: AdventureState & { chat?: ChatLine[] }, line: Omit<ChatLine, "id" | "at">, now = Date.now()): ChatLine {
  const l: ChatLine = { ...line, text: line.text.trim().slice(0, 600), id: `${now.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, at: now };
  adv.chat = [...(adv.chat ?? []), l].slice(-150);
  return l;
}

/** The lines one person may see: everything public, plus whispers to or from them. */
export function chatFor(adv: AdventureState & { chat?: ChatLine[] }, userId: string): ChatLine[] {
  return (adv.chat ?? []).filter((l) => !l.to || l.to === userId || l.userId === userId);
}
