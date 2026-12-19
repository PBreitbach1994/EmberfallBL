import { test } from "node:test";
import assert from "node:assert/strict";
import { VOTE_PATIENCE_MS, addChat, castVote, chatFor, forceVote, liveVote, needsVote, voters, type AdventureState } from "../index.js";

function adv(): AdventureState {
  return {
    id: "a", campaignId: "c", scenarioId: "s", nodeId: "n1", status: "exploring", log: [], scenarioFlags: [], usedOptions: [], visited: [], narration: {},
    rngState: 1, startedAt: 0, updatedAt: 0, dmMode: "scripted", hostUserId: "u1", earnedGold: 0, earnedXp: 0, kills: {}, title: "T", openSeats: 0,
    party: [
      { characterId: "h1", controller: { kind: "human", userId: "u1" }, userId: "u1" },
      { characterId: "h2", controller: { kind: "human", userId: "u2" }, userId: "u2" },
      { characterId: "h3", controller: { kind: "human", userId: "u3" }, userId: "u3" },
      { characterId: "h4", controller: { kind: "ai-player" }, userId: "ai" },
    ],
  } as unknown as AdventureState;
}

test("voters are the humans with a living hero; solo players never vote", () => {
  const a = adv();
  assert.deepEqual(voters(a, () => true), ["u1", "u2", "u3"]);
  assert.deepEqual(voters(a, (id) => id !== "h2"), ["u1", "u3"]);
  assert.equal(needsVote(a, ["u1"]), false);
  assert.equal(needsVote(a, ["u1", "u2"]), true);
  a.dmMode = "human";
  assert.equal(needsVote(a, ["u1", "u2"]), false, "a human DM resolves choices instead");
});

test("a majority settles the vote; the first backer acts", () => {
  const a = adv();
  const vs = ["u1", "u2", "u3"];
  assert.equal(castVote(a, "choose", "u2", "sneak", "h2", vs, 1), undefined);
  assert.ok(liveVote(a));
  const r = castVote(a, "choose", "u3", "sneak", "h3", vs, 2);
  assert.deepEqual(r, { optionId: "sneak", characterId: "h2" });
  assert.equal(a.vote, undefined, "a settled vote clears");
});

test("when everyone has voted, ties go to the host", () => {
  const a = adv();
  const vs = ["u1", "u2"];
  castVote(a, "choose", "u2", "fight", "h2", vs, 1);
  const r = castVote(a, "choose", "u1", "talk", "h1", vs, 2);
  assert.equal(r?.optionId, "talk");
});

test("changing a vote, and a stale vote resetting when the scene moves on", () => {
  const a = adv();
  const vs = ["u1", "u2", "u3"];
  castVote(a, "choose", "u1", "fight", "h1", vs, 1);
  castVote(a, "choose", "u1", "talk", "h1", vs, 2);
  assert.equal(a.vote?.votes.u1.optionId, "talk");
  a.nodeId = "n2";
  assert.equal(liveVote(a), undefined, "the old vote was about another scene");
  castVote(a, "choose", "u2", "run", "h2", vs, 3);
  assert.deepEqual(Object.keys(a.vote!.votes), ["u2"]);
});

test("the host can call a vote; others only after waiting", () => {
  const a = adv();
  const vs = ["u1", "u2", "u3"];
  castVote(a, "camp", "u2", "rest", "h2", vs, 1000);
  assert.throws(() => forceVote(a, "u3", vs, 2000), /host/);
  const late = forceVote(a, "u3", vs, 1000 + VOTE_PATIENCE_MS);
  assert.equal(late?.optionId, "rest");
  castVote(a, "camp", "u2", "forage", "h2", vs, 5000);
  assert.equal(forceVote(a, "u1", vs, 5001)?.optionId, "forage");
});

test("table talk and whispers", () => {
  const a = adv() as AdventureState & { chat?: unknown[] };
  addChat(a, { userId: "u1", name: "Phill", text: "  brb, snacks  " });
  addChat(a, { userId: "dm", name: "DM", text: "You notice a draught.", to: "u2", toName: "Bea" });
  assert.equal(chatFor(a, "u1").length, 1);
  assert.equal(chatFor(a, "u2").length, 2, "the whisper reaches its player");
  assert.equal(chatFor(a, "dm").length, 2, "and its sender");
  assert.equal(chatFor(a, "u1")[0].text, "brb, snacks");
  for (let i = 0; i < 200; i++) addChat(a, { userId: "u1", name: "P", text: String(i) });
  assert.equal(a.chat!.length, 150);
});
