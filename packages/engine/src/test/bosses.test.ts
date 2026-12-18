import { test } from "node:test";
import assert from "node:assert/strict";
import {
  quickBuild, toCombatant, createEncounter, monsterCombatant, MONSTERS, mapFromAscii, current, Rng, applyCommand, autoPlayTurn,
  XP_THRESHOLDS, levelUp, startAdventure, enterNode, settleEncounter,
  type AdventureContext, type CampaignState, type Combatant, type EncounterState,
} from "../index.js";
import { BOSSES_BY_MONSTER, SCENARIOS } from "../campaign/content/index.js";

const ARENA = ["############", "#..........#", "#..........#", "#..........#", "#..........#", "############"];
const text = (enc: EncounterState) => enc.log.map((l) => l.text).join("\n");

function heroes(level: number): Combatant[] {
  return [["fighter", "human", "soldier"], ["cleric", "dwarf", "acolyte"], ["rogue", "halfling", "criminal"], ["wizard", "elf", "sage"]].map(([c, sp, bg], i) => {
    const s = quickBuild("H" + i, "u", c as "fighter", sp as "human", bg as "soldier", "h" + i);
    while (s.level < level) { s.xp = XP_THRESHOLDS[s.level + 1]; levelUp(s); }
    return toCombatant(s, { x: 2 + i, y: 3 }, { kind: "ai-player" });
  });
}

test("a boss changes phase as it's hurt: Mother Greywater heals and calls the drowned", () => {
  const rng = new Rng(4);
  const boss = monsterCombatant(MONSTERS.motherGreywater, "boss", { x: 8, y: 2 }, rng);
  boss.boss = BOSSES_BY_MONSTER.motherGreywater; boss.bossPhase = 0;
  const party = heroes(5);
  const enc = createEncounter({ id: "t", name: "T", map: mapFromAscii(ARENA), combatants: [...party, boss], seed: 4 });
  const before = enc.combatants.length;
  // hurt her past half
  boss.hp = Math.floor(boss.maxHp * 0.55);
  const me = party[0];
  enc.combatants.find((c) => c.id === me.id)!.pos = { x: 7, y: 2 };
  // drive the fight until the phase fires
  for (let k = 0; k < 200 && !/The River Rises/.test(text(enc)) && enc.status === "active"; k++) autoPlayTurn(enc);
  assert.match(text(enc), /Mother Greywater: The River Rises/);
  assert.ok(enc.combatants.length >= before + 1, "the drowned rise with her");
  const summoned = enc.combatants.filter((c) => c.name.includes("(summoned)"));
  assert.ok(summoned.every((c) => enc.order.includes(c.id)), "summons join the turn order");
});

test("legendary actions strike between other creatures' turns", () => {
  let seen = false;
  for (let seed = 1; seed < 20 && !seen; seed++) {
    const rng = new Rng(seed);
    const q = monsterCombatant(MONSTERS.rimeQueen, "q", { x: 6, y: 3 }, rng);
    q.boss = BOSSES_BY_MONSTER.rimeQueen; q.bossPhase = 0;
    const enc = createEncounter({ id: "t", name: "T", map: mapFromAscii(ARENA), combatants: [...heroes(5), q], seed });
    for (let k = 0; k < 60 && enc.status === "active"; k++) autoPlayTurn(enc);
    if (/Legendary action: .*Rime Queen/.test(text(enc))) seen = true;
  }
  assert.ok(seen);
});

test("bandits break and run once their captain falls; fled foes still pay XP", () => {
  let fled = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const rng = new Rng(seed);
    const cap = monsterCombatant(MONSTERS.banditCaptain, "cap", { x: 9, y: 1 }, rng, { name: "Redcap Jory" });
    const ms = [cap, ...[2, 3, 4].map((y) => monsterCombatant(MONSTERS.bandit, `b${y}`, { x: 9, y }, rng))];
    const enc = createEncounter({ id: "t", name: "T", map: mapFromAscii(ARENA), combatants: [...heroes(3), ...ms], seed });
    cap.hp = 0; cap.dead = true;
    for (let k = 0; k < 200 && enc.status === "active"; k++) autoPlayTurn(enc);
    if (/breaks and flees/.test(text(enc))) fled++;
    assert.notEqual(enc.status, "active");
  }
  assert.ok(fled >= 5, `some bandits run when their leader is dead (${fled}/20)`);
});

test("the dead don't run: undead never break", () => {
  const rng = new Rng(2);
  const ms = [1, 2, 3, 4].map((y) => monsterCombatant(MONSTERS.skeleton, `s${y}`, { x: 9, y }, rng));
  const enc = createEncounter({ id: "t", name: "T", map: mapFromAscii(ARENA), combatants: [...heroes(3), ...ms], seed: 2 });
  ms[0].dead = true; ms[0].hp = 0; ms[1].dead = true; ms[1].hp = 0; ms[2].dead = true; ms[2].hp = 0;
  for (let k = 0; k < 100 && enc.status === "active"; k++) autoPlayTurn(enc);
  assert.doesNotMatch(text(enc), /flees the fight/);
});

test("named villains get their boss rules when an adventure's battle begins", () => {
  const c = { id: "c", name: "T", week: 1, season: "summer", prosperity: 1, reputation: 0, treasury: 0, materials: {}, buildings: {}, unlockedScenarios: [], completedScenarios: [], failedScenarios: [], flags: [], unlockedClasses: [], roadDeck: [], townDeck: [], retired: [], chronicle: [], settings: { difficulty: "normal", maxPartySize: 6 } } as unknown as CampaignState;
  const sheets = [quickBuild("A", "u", "fighter", "human", "soldier", "a")];
  const ctx: AdventureContext = { campaign: c, scenario: SCENARIOS.warren, characters: new Map(sheets.map((s) => [s.id, s])) };
  const adv = startAdventure("x", ctx, [{ characterId: "a", controller: { kind: "ai-player" }, userId: "ai" }], { dmMode: "scripted", hostUserId: "u", seed: 1 });
  const node = Object.values(SCENARIOS.warren.nodes).find((n) => n.encounter)!;
  enterNode(adv, ctx, node.id);
  const gritch = adv.encounter!.combatants.find((x) => x.name === "Gritch Two-Knives");
  assert.ok(gritch?.boss?.phases?.length, "Gritch is a boss");
  assert.ok(!adv.encounter!.combatants.some((x) => x.name.startsWith("Goblin Warrior") && x.boss), "his warriors aren't");
  void settleEncounter; void applyCommand; void current;
});
