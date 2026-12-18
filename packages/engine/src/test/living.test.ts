import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLOCKS, FACTIONS, Rng, advanceDays, applyEffects, clockView, ensureCalendar, finish, marketPriceFactor, quickBuild, remember,
  rollRumours, scenarioConsequences, shiftStanding, standingTier, startAdventure, startTrek,
  type AdventureContext, type CampaignState,
} from "../index.js";
import { SCENARIOS } from "../campaign/content/index.js";

function campaign(): CampaignState {
  return {
    id: "c", name: "T", createdAt: 0, week: 1, season: "summer", prosperity: 3, reputation: 0, treasury: 50,
    materials: { timber: 0, iron: 0, herbs: 0, relic: 0 }, buildings: {}, unlockedScenarios: [], completedScenarios: [], failedScenarios: [], flags: [],
    unlockedClasses: [], roadDeck: [], townDeck: [], retired: [], chronicle: [],
    settings: { difficulty: "normal", hardcore: false, flanking: false, aiDm: false, aiCompanionBanter: false, autoReactions: true, maxPartySize: 6, allowAutonomousParties: true },
  } as unknown as CampaignState;
}

test("the calendar runs in days; a new week ticks the world", () => {
  const c = campaign();
  ensureCalendar(c);
  assert.equal(c.day, 1);
  advanceDays(c, 6);
  assert.equal(c.week, 1);
  advanceDays(c, 1);
  assert.equal(c.week, 2, "day 8 is week 2");
  assert.ok((c.rumours ?? []).length > 0, "a new week brings fresh rumours");
  const old = campaign(); old.week = 5;
  ensureCalendar(old);
  assert.equal(old.day, 29, "older campaigns pick up their day from the week");
});

test("threat clocks start with their arc, tick weekly, and stop when the villain is beaten", () => {
  const c = campaign();
  ensureCalendar(c);
  advanceDays(c, 7);
  const prog = (id: "goblins" | "fog") => (c.clocks ?? {})[id]?.progress;
  assert.equal(prog("goblins"), undefined, "nothing ticks before the story starts");
  c.completedScenarios.push("cellar");
  const notes = advanceDays(c, 14);
  assert.equal(prog("goblins"), 2);
  assert.ok(notes.some((n) => /Goblin Exodus/.test(n)), "stage text reaches the chronicle");
  c.completedScenarios.push("warren");
  advanceDays(c, 28);
  assert.equal(prog("goblins"), 2, "beaten villains stop advancing");
  assert.ok(clockView(c).find((x) => x.id === "goblins")?.resolved);
  // the fog arc started when the warren was done
  assert.ok((prog("fog") ?? 0) >= 4);
  const prosperityBefore = 3;
  assert.ok(c.prosperity < prosperityBefore, "the fog reaching the farms costs prosperity");
});

test("factions shift within -3..+3 and unlock perks", () => {
  const c = campaign();
  assert.equal(standingTier(0), "Neutral");
  shiftStanding(c, "guild", 5);
  assert.equal(c.factions?.guild, 3);
  assert.equal(standingTier(3), "Allied");
  assert.equal(marketPriceFactor(c), 0.9);
  shiftStanding(c, "guild", -6);
  assert.equal(marketPriceFactor(c), 1.15);
  assert.equal(Object.keys(FACTIONS).length, 6);
});

test("NPCs remember, with bounded disposition and a short memory", () => {
  const c = campaign();
  for (let i = 0; i < 20; i++) remember(c, "Dorna Vell", `deed ${i}`, 1);
  const n = c.npcs!["dorna vell"];
  assert.equal(n.disposition, 5);
  assert.equal(n.memories.length, 12);
  assert.equal(n.memories.at(-1)!.text, "deed 19");
});

test("scenario consequences follow the choices made", () => {
  const c = campaign();
  scenarioConsequences(c, "warren", "success", ["goblinAllies"]);
  assert.equal(c.factions?.goblins, 2);
  assert.equal(c.factions?.watch, 1);
  assert.ok(c.npcs?.["gritch two knives"]?.memories.length);
  const d = campaign();
  scenarioConsequences(d, "warren", "success", ["goblinsDriven"]);
  assert.equal(d.factions?.goblins, -2);
});

test("effects can shift standing, add memories and push clocks", () => {
  const sheet = quickBuild("Bryn", "u", "fighter", "human", "soldier", "a");
  const ctx: AdventureContext = { campaign: campaign(), scenario: SCENARIOS.warren, characters: new Map([[sheet.id, sheet]]) };
  const adv = startAdventure("x", ctx, [{ characterId: sheet.id, controller: { kind: "ai-player" }, userId: "ai" }], { dmMode: "scripted", hostUserId: "u", seed: 1 });
  applyEffects(adv, ctx, [{ kind: "standing", faction: "river", amount: 1 }, { kind: "remember", npc: "Old Hobb", text: "Paid the toll in song.", disposition: 1 }, { kind: "clock", clock: "flood", amount: 2 }]);
  assert.equal(ctx.campaign.factions?.river, 1);
  assert.equal(ctx.campaign.npcs?.["old hobb"]?.disposition, 1);
  assert.equal(ctx.campaign.clocks?.flood?.progress, 2);
  assert.ok(adv.log.some((e) => /Greywater Folk: Neutral → Friendly/.test(e.text)));
});

test("finishing a job passes the days of the trek, the job and the way home", () => {
  const sheet = quickBuild("Bryn", "u", "fighter", "human", "soldier", "a");
  const ctx: AdventureContext = { campaign: campaign(), scenario: SCENARIOS.warren, characters: new Map([[sheet.id, sheet]]) };
  const adv = startAdventure("x", ctx, [{ characterId: sheet.id, controller: { kind: "ai-player" }, userId: "ai" }], { dmMode: "scripted", hostUserId: "u", seed: 1 });
  const trek = startTrek(adv, ctx, { safe: true })!;
  trek.day = 3;
  finish(adv, ctx, "success");
  assert.equal(ctx.campaign.day, 1 + 3 + 1 + (trek.returnDays ?? 0));
  assert.ok(adv.log.some((e) => /journey home takes/.test(e.text)));
  assert.ok(ctx.campaign.npcs?.["widow hanne"], "people met in scenes are remembered");
});

test("rumours draw on threats, landmarks and factions", () => {
  const c = campaign();
  c.completedScenarios.push("cellar");
  const r = rollRumours(c, new Rng(3));
  assert.equal(r.length, 3);
  assert.ok(r.every((x) => x.text.length > 10));
  assert.ok(Object.keys(CLOCKS).length >= 4);
});

test("the Greywater arc opens when the company has proved itself", () => {
  const c = campaign();
  ensureCalendar(c);
  c.completedScenarios.push("warren");
  advanceDays(c, 7);
  assert.ok(!c.unlockedScenarios.includes("ferryToll"), "not before week 3");
  const notes = advanceDays(c, 7);
  assert.ok(c.unlockedScenarios.includes("ferryToll"), "Old Hobb goes missing in week 3");
  assert.ok(notes.some((n) => /Old Hobb/.test(n)));
  assert.ok(c.npcs?.["marrow"]);
  // the flood clock starts once the first part is done
  c.completedScenarios.push("ferryToll");
  advanceDays(c, 14);
  assert.ok((c.clocks?.flood?.progress ?? 0) >= 2);
});
