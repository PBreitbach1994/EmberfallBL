import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Rng, advanceDays, buildingStory, buildingWeekly, contractScenario, disposition, doDowntime, downtimeActivities, ensureCalendar, folkPerk, forgeables,
  postContract, quickBuild, remember, rivalTick, shiftRival, townFolkView, weeklyTick,
  type CampaignState,
} from "../index.js";

function campaign(): CampaignState {
  return {
    id: "c", name: "T", createdAt: 0, week: 1, season: "summer", prosperity: 3, reputation: 0, treasury: 50,
    materials: { timber: 5, iron: 5, herbs: 5, relic: 0 }, buildings: { tavern: 1, smithy: 1, temple: 1 }, unlockedScenarios: [], completedScenarios: [], failedScenarios: [], flags: [],
    unlockedClasses: [], roadDeck: [], townDeck: [], retired: [], chronicle: [],
    settings: { difficulty: "normal", hardcore: false, flanking: false, aiDm: false, aiCompanionBanter: false, autoReactions: true, maxPartySize: 6, allowAutonomousParties: true },
  } as unknown as CampaignState;
}
const hero = () => { const s = quickBuild("Ada", "u", "fighter", "human", "soldier", "ada"); s.gold = 200; return s; };

test("each hero gets one downtime activity a week", () => {
  const c = campaign(), s = hero();
  const r = doDowntime(c, s, "work", "watch", new Rng(1));
  assert.ok(r.text.length > 0);
  assert.ok((r.gold ?? 0) > 0, "work pays");
  assert.throws(() => doDowntime(c, s, "work", "watch", new Rng(2)), /already spent this week/);
  ensureCalendar(c); advanceDays(c, 7);
  assert.equal(c.week, 2);
  assert.doesNotThrow(() => doDowntime(c, s, "labour", "timber", new Rng(3)));
});

test("activities need their buildings", () => {
  const c = campaign(), s = hero();
  const acts = Object.fromEntries(downtimeActivities(c, s).map((a) => [a.id, a]));
  assert.equal(acts.train.available, false, "no training yard yet");
  assert.equal(acts.research.available, false, "no library yet");
  assert.equal(acts.recuperate.available, true, "the temple heals from level 1");
  assert.ok(acts.craft.options.every((o) => o.id.startsWith("forge:")), "only the smithy: no brewing");
  assert.throws(() => doDowntime(c, s, "train", "drill", new Rng(1)), /Training Yard/);
  c.buildings.trainingYard = 1; c.buildings.alchemist = 1; c.buildings.library = 1;
  const acts2 = Object.fromEntries(downtimeActivities(c, s).map((a) => [a.id, a]));
  assert.ok(acts2.train.available && acts2.research.available);
  assert.ok(acts2.craft.options.some((o) => o.id === "brew:potionHealing"));
  assert.ok(!acts2.craft.options.some((o) => o.id === "brew:potionGreaterHealing"), "greater potions need the Copper Still at level 2");
  const xp = s.xp;
  doDowntime(c, s, "train", "drill", new Rng(1));
  assert.equal(s.xp, xp + 40);
});

test("crafting spends the town's materials and the hero's gold", () => {
  const c = campaign(), s = hero();
  c.buildings.alchemist = 1;
  const gold = s.gold, herbs = c.materials.herbs;
  const r = doDowntime(c, s, "craft", "brew:potionHealing", new Rng(5));
  assert.equal(c.materials.herbs, herbs - 1);
  assert.equal(s.gold, gold - 15);
  assert.ok((s.inventory.find((i) => i.itemId === "potionHealing")?.qty ?? 0) >= 1, r.text);
  const s2 = hero();
  const f = forgeables(c).find((x) => x.itemId === "longsword")!;
  assert.ok(f.gold < 15, "forging costs less than the market");
  const iron = c.materials.iron;
  doDowntime(c, s2, "craft", "forge:longsword", new Rng(1));
  assert.equal(c.materials.iron, iron - 1);
  assert.ok(s2.inventory.some((i) => i.itemId === "longsword"));
  c.materials.iron = 0;
  const s3 = hero();
  assert.throws(() => doDowntime(c, s3, "craft", "forge:longsword", new Rng(1)), /iron/);
});

test("town folk warm to the company and grant perks", () => {
  const c = campaign();
  assert.equal(folkPerk(c, "Hesk Tallowmere"), false);
  const before = forgeables(c).find((x) => x.itemId === "longsword")!.gold;
  remember(c, "Hesk Tallowmere", "friends", 3);
  assert.equal(folkPerk(c, "Hesk Tallowmere"), true);
  assert.ok(forgeables(c).find((x) => x.itemId === "longsword")!.gold < before, "Hesk's friendship makes forging cheaper");
  assert.ok(!townFolkView(c).some((f) => f.name === "Ottoline Fenn"), "the alchemist arrives with the Copper Still");
  // carousing until someone becomes a friend
  let friends = 0;
  for (let i = 0; i < 40; i++) {
    const s = hero();
    try { doDowntime(c, s, "carouse", "marta ironbell", new Rng(100 + i)); } catch { /* */ }
    friends = disposition(c, "Marta Ironbell");
  }
  assert.ok(friends >= 3, "a few good evenings make Marta a friend");
});

test("research reveals landmarks and slows threats", () => {
  const c = campaign();
  c.buildings.library = 1;
  c.completedScenarios = ["warren"];
  c.clocks = { fog: { progress: 3 } };
  let revealed = 0, slowed = false;
  for (let i = 0; i < 30 && (!revealed || !slowed); i++) {
    const s = hero(); s.abilities.int = 18;
    const r1 = doDowntime(c, s, "research", "maps", new Rng(i));
    if (r1.success) revealed = (c.revealed ?? []).length;
    const s2 = hero();
    const r2 = doDowntime(c, s2, "research", "threat:fog", new Rng(500 + i));
    if (r2.success) slowed = true;
  }
  assert.ok(revealed > 0, "a landmark is marked on the map");
  assert.ok(slowed && (c.clocks?.fog?.progress ?? 3) < 3, "the fog is set back");
});

test("recuperating heals and eases exhaustion", () => {
  const c = campaign(), s = hero();
  s.hp = 1; s.exhaustion = 2;
  doDowntime(c, s, "recuperate", "rest", new Rng(1));
  assert.equal(s.hp, s.maxHp);
  assert.equal(s.exhaustion, 1);
  c.buildings.temple = 3;
  const s2 = hero(); s2.exhaustion = 3;
  doDowntime(c, s2, "recuperate", "rest", new Rng(1));
  assert.equal(s2.exhaustion, 0, "the restored high altar cures everything");
});

test("the Ashen Banners arrive, take work, and can be humbled", () => {
  const c = campaign();
  c.week = 2;
  const notes: string[] = [];
  rivalTick(c, new Rng(1), notes, () => undefined, () => false);
  assert.ok(c.rival, "the rival company arrives in week 2");
  const rng = new Rng(7);
  postContract(c, rng); postContract(c, rng); postContract(c, rng);
  c.contracts![0].claimed = true;
  let took = 0;
  for (let i = 0; i < 20; i++) rivalTick(c, new Rng(i), notes, (id) => { took++; assert.notEqual(id, c.contracts![0].id, "never a contract a party is on"); }, () => false);
  assert.ok(took > 0, "the Banners take contracts");
  c.rival!.renown = 4;
  let posted = false;
  rivalTick(c, new Rng(3), notes, () => undefined, () => { posted = true; return true; });
  assert.ok(posted, "at renown 4 a rivalry contract is posted");
  const ct = postContract(c, new Rng(9), "rivals")!;
  const sc = contractScenario(ct);
  const enc = sc.nodes.clash.encounter!;
  assert.ok(enc.monsters.some((m) => m.name === "Captain Vesna Crane"), "Vesna leads her company");
  assert.ok(sc.rewards.effects!.some((e) => e.kind === "rival"));
  shiftRival(c, -3, notes);
  assert.equal(c.rival!.renown, 1);
  // never drawn at random
  for (let i = 0; i < 50; i++) { const x = postContract(campaign(), new Rng(i)); assert.notEqual(x?.template, "rivals"); }
});

test("buildings change the world", () => {
  const c = campaign();
  const notes = buildingStory(c, "watchtower", 1, new Rng(1));
  assert.equal((c.revealed ?? []).length, 2, "the watchtower marks two landmarks");
  assert.ok(notes.length >= 2);
  c.buildings.bank = 1; c.treasury = 400;
  const n2: string[] = [];
  buildingWeekly(c, n2);
  assert.equal(c.treasury, 420);
  c.treasury = 5000; buildingWeekly(c, n2);
  assert.equal(c.treasury, 5050, "interest is capped at 50 gp");
  // the palisade spares prosperity from a full threat clock
  const w = campaign();
  w.completedScenarios = ["cellar"]; w.clocks = { goblins: { progress: 4 } }; w.prosperity = 3;
  weeklyTick(w, [], 1);
  assert.equal(w.prosperity, 2);
  w.buildings.palisade = 1;
  weeklyTick(w, [], 2);
  assert.equal(w.prosperity, 2, "behind the palisade, prosperity holds");
});
