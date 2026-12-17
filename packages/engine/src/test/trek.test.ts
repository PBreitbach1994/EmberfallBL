import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LANDMARKS, PACES, Rng, XP_THRESHOLDS, autoPlayTurn, estimateDays, findRoute, levelUp, makeCamp, partyRations, quickBuild,
  routeCost, routeToScenario, settleEncounter, startAdventure, startTrek, travelDay, trekView, worldTileAt, TOWN_HEX,
  type AdventureContext, type CampaignState, type CharacterSheet, type PartyMember,
} from "../index.js";
import { SCENARIOS } from "../campaign/content/index.js";

function campaign(season: "summer" | "winter" = "summer"): CampaignState {
  return {
    id: "c", name: "Test", createdAt: 0, week: 1, season, prosperity: 1, reputation: 0, treasury: 50,
    materials: { timber: 0, iron: 0, herbs: 0, relic: 0 }, buildings: {}, unlockedScenarios: [], completedScenarios: [], failedScenarios: [], flags: [],
    unlockedClasses: ["fighter", "rogue", "cleric", "wizard"], roadDeck: [], townDeck: [], retired: [], chronicle: [],
    settings: { difficulty: "normal", hardcore: false, flanking: false, aiDm: false, aiCompanionBanter: false, autoReactions: true, maxPartySize: 6, allowAutonomousParties: true },
  } as unknown as CampaignState;
}
function party(level = 2): CharacterSheet[] {
  const ps = [quickBuild("Bryn", "u", "fighter", "human", "soldier", "a"), quickBuild("Cass", "u", "cleric", "dwarf", "acolyte", "b"), quickBuild("Dax", "u", "rogue", "halfling", "criminal", "c")];
  for (const s of ps) while (s.level < level) { s.xp = XP_THRESHOLDS[s.level + 1]; levelUp(s); }
  return ps;
}
function setup(scenarioId: string, seed: number, season: "summer" | "winter" = "summer") {
  const sheets = party();
  const ctx: AdventureContext = { campaign: campaign(season), scenario: SCENARIOS[scenarioId], characters: new Map(sheets.map((s) => [s.id, s])) };
  const members: PartyMember[] = sheets.map((s) => ({ characterId: s.id, controller: { kind: "ai-player" }, userId: "ai" }));
  const adv = startAdventure("adv", ctx, members, { dmMode: "scripted", hostUserId: "u", seed });
  return { adv, ctx, sheets };
}

test("every job outside Emberfall has a walkable route; town jobs need none", () => {
  for (const s of Object.values(SCENARIOS)) {
    const r = routeToScenario(s.mapPosition, s.location);
    if (/emberfall/i.test(s.location)) { assert.equal(r.length, 0, s.id); continue; }
    assert.ok(r.length >= 2, `${s.id} has a route`);
    assert.deepEqual(r[0], TOWN_HEX);
    for (const h of r) assert.notEqual(worldTileAt(h.q, h.r)?.terrain, "water", `${s.id} route avoids lakes`);
    assert.ok(isFinite(routeCost(r)));
    const d = estimateDays(r);
    assert.ok(d >= 1 && d <= 4, `${s.id}: ${d} days`);
  }
});

test("routes prefer easy ground: going round the forest beats going through when it's close", () => {
  const a = { q: 15, r: 10 }, b = { q: 3, r: 10 };
  const r = findRoute(a, b);
  const straight = Math.abs(a.q - b.q);
  assert.ok(routeCost(r) <= straight * 1, "never worse than the straight forest slog");
});

test("a full trek: travel, camp, ambushes and arrival", () => {
  let ambushes = 0, cards = 0, arrived = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const { adv, ctx, sheets } = setup("frostfall", seed * 7919);
    for (const s of sheets) s.inventory.push({ itemId: "rations", qty: 3 });
    const trek = startTrek(adv, ctx)!;
    assert.ok(trek && trek.route.length > 2);
    for (let guard = 0; guard < 30 && adv.status !== "failed"; guard++) {
      if (adv.encounter) {
        let n = 0;
        while (adv.encounter.status === "active" && n++ < 400) autoPlayTurn(adv.encounter);
        settleEncounter(adv, ctx);
        continue;
      }
      if (trek.phase === "arrived") { arrived++; break; }
      if (trek.phase === "travel") { const r = travelDay(adv, ctx); if (r.event === "ambush") ambushes++; if (r.event === "card") cards++; }
      else makeCamp(adv, ctx, partyRations(sheets.filter((s) => !s.dead)) >= sheets.length ? "rest" : "forage");
    }
  }
  assert.ok(arrived >= 18, `most parties arrive (${arrived}/25)`);
  assert.ok(ambushes > 0 && cards > 0, `the road brings both ambushes (${ambushes}) and events (${cards})`);
});

test("resting eats rations; going hungry causes exhaustion", () => {
  const { adv, ctx, sheets } = setup("warren", 3);
  for (const s of sheets) s.inventory = s.inventory.filter((i) => i.itemId !== "rations");
  sheets[0].inventory.push({ itemId: "rations", qty: 2 });
  ctx.campaign.discovered = LANDMARKS.map((l) => l.id);   // no landmark rewards muddying the count
  const trek = startTrek(adv, ctx, { safe: true })!;
  travelDay(adv, ctx);
  if (trek.phase === "arrived") return;
  makeCamp(adv, ctx, "rest");
  assert.equal(partyRations(sheets), 0);
  assert.equal(sheets.filter((s) => s.exhaustion > 0).length, 1, "one hero went hungry");
  assert.equal(trek.phase, "travel");
  assert.equal(trek.day, 2);
});

test("a Pathfinder's Map keeps the road safe", () => {
  for (let seed = 1; seed < 20; seed++) {
    const { adv, ctx } = setup("rimeQueen", seed);
    const trek = startTrek(adv, ctx, { safe: true })!;
    for (let g = 0; g < 10 && trek.phase !== "arrived"; g++) {
      const r = trek.phase === "travel" ? travelDay(adv, ctx) : (makeCamp(adv, ctx, "pressOn"), { event: undefined });
      assert.equal(r.event, undefined);
      assert.equal(adv.encounter, undefined);
    }
  }
});

test("travelling near a landmark discovers it once for the whole campaign, with its reward", () => {
  // Trapper's Camp sits on the way north-west
  const camp = LANDMARKS.find((l) => l.id === "camp")!;
  let found = false;
  for (const id of Object.keys(SCENARIOS)) {
    const s = SCENARIOS[id];
    const r = routeToScenario(s.mapPosition, s.location);
    if (!r.some((h) => Math.abs(h.q - camp.q) + Math.abs(h.r - camp.r) <= 1)) continue;
    const { adv, ctx } = setup(id, 11);
    const trek = startTrek(adv, ctx, { safe: true, pace: "careful" })!;
    for (let g = 0; g < 12 && trek.phase !== "arrived"; g++) trek.phase === "travel" ? travelDay(adv, ctx) : makeCamp(adv, ctx, "pressOn");
    if (ctx.campaign.discovered?.includes("camp")) { found = true; assert.ok(adv.log.some((e) => /Discovered: Trapper's Camp/.test(e.text))); break; }
  }
  assert.ok(found, "some route passes the Trapper's Camp and finds it");
});

test("pace changes how far you get", () => {
  const { adv: a1, ctx: c1 } = setup("rimeQueen", 5);
  const { adv: a2, ctx: c2 } = setup("rimeQueen", 5);
  startTrek(a1, c1, { safe: true, pace: "careful" }); startTrek(a2, c2, { safe: true, pace: "fast" });
  a1.trek!.weather = "clear"; a2.trek!.weather = "clear";
  travelDay(a1, c1); travelDay(a2, c2);
  assert.ok(a2.trek!.at > a1.trek!.at, `fast (${a2.trek!.at}) outpaces careful (${a1.trek!.at})`);
  assert.ok(PACES.fast.budget > PACES.careful.budget);
  const v = trekView(a2, c2)!;
  assert.equal(v.destination, SCENARIOS.rimeQueen.location);
  void new Rng(1);
});
