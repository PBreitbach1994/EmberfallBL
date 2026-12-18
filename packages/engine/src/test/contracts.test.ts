import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Rng, advanceDays, autoPlayTurn, chooseOption, contractScenario, contractScenarioId, ensureCalendar, postContract, quickBuild,
  refreshContracts, settleEncounter, shiftStanding, startAdventure, validateScenario, worldTileAt,
  type AdventureContext, type CampaignState, type ContractTemplate,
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

test("every contract template produces a valid, reachable scenario", () => {
  const c = campaign();
  shiftStanding(c, "goblins", 2); shiftStanding(c, "river", 1);
  const templates: ContractTemplate[] = ["bounty", "escort", "relief", "rescue", "salvage", "goblinFavour", "weir", "patrol"];
  for (const t of templates) {
    for (let seed = 1; seed <= 6; seed++) {
      const ct = postContract(c, new Rng(seed * 31 + t.length), t);
      assert.ok(ct, `${t} posts`);
      const sc = contractScenario(ct!);
      const errs = validateScenario(sc);
      assert.deepEqual(errs, [], `${t}: ${errs.join("; ")}`);
      assert.ok(SCENARIOS[contractScenarioId(ct!)], "registered");
      assert.notEqual(worldTileAt(ct!.q, ct!.r)?.terrain, "water");
      assert.ok(ct!.level >= 1 && ct!.level <= 5);
    }
  }
});

test("factions that hate you don't post work", () => {
  const c = campaign();
  shiftStanding(c, "watch", -3);
  for (let i = 0; i < 40; i++) { const ct = postContract(c, new Rng(i)); if (ct) assert.notEqual(ct.faction, "watch"); }
});

test("the board keeps three contracts; old ones come down after three weeks", () => {
  const c = campaign();
  ensureCalendar(c);
  refreshContracts(c, new Rng(9));
  assert.equal(c.contracts!.length, 3);
  const first = c.contracts![0].id;
  advanceDays(c, 7 * 5);
  assert.equal(c.contracts!.length, 3, "topped up weekly");
  assert.ok(!c.contracts!.some((x) => x.id === first), "expired contracts are taken down");
  assert.ok(c.pastContracts!.some((x) => x.id === first), "but kept for old adventures");
  assert.ok(!c.unlockedScenarios.includes(`ct_${first}`));
});

test("a contract plays from arrival to payday and raises the faction's standing", () => {
  let wins = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const c = campaign();
    const ct = postContract(c, new Rng(seed * 7), "bounty")!;
    const sheets = [quickBuild("A", "u", "fighter", "human", "soldier", "a"), quickBuild("B", "u", "cleric", "dwarf", "acolyte", "b"), quickBuild("C", "u", "rogue", "halfling", "criminal", "c")];
    const ctx: AdventureContext = { campaign: c, scenario: SCENARIOS[contractScenarioId(ct)], characters: new Map(sheets.map((s) => [s.id, s])) };
    const adv = startAdventure("x", ctx, sheets.map((s) => ({ characterId: s.id, controller: { kind: "ai-player" }, userId: "ai" })), { dmMode: "scripted", hostUserId: "u", seed });
    chooseOption(adv, ctx, "charge");
    let n = 0;
    while (adv.encounter && adv.encounter.status === "active" && n++ < 600) autoPlayTurn(adv.encounter);
    settleEncounter(adv, ctx);
    if (adv.nodeId === "aftermath") { chooseOption(adv, ctx, "home"); }
    if (adv.status === "complete") {
      wins++;
      assert.equal(c.factions?.watch, 1, "the Watch thinks better of you");
      assert.ok(!(c.contracts ?? []).some((x) => x.id === ct.id), "a finished contract leaves the board");
      assert.ok(c.npcs?.[ct.patron.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()]);
    }
  }
  assert.ok(wins >= 15, `three level-1 heroes usually win a level-1 bounty (${wins}/24)`);
});
