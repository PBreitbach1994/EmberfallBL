// Downtime: what heroes do in Emberfall between adventures. Each hero gets one activity per campaign week:
// honest work, training, crafting at the town's workshops, a night out, research in Wren's library, hauling
// for the rebuilding, or a week in the temple's care. The people of Emberfall remember who drank with them and
// who worked beside them; friends grant perks. A rival company, the Ashen Banners, competes for the same work.
import { Rng } from "../dice.js";
import { rollCheck } from "../rules/checks.js";
import { skillBonus } from "../rules/character.js";
import { ARMOR, WEAPONS, itemCost, itemName } from "../data/equipment.js";
import type { CharacterSheet, Skill } from "../types.js";
import { BUILDINGS } from "./content/buildings.js";
import { LANDMARKS } from "./worldmap.js";
import { CLOCKS, FACTIONS, advanceClock, clockView, npcKey, remember, shiftStanding, type ClockId, type FactionId } from "./living.js";
import type { CampaignState } from "./types.js";

// ---------------------------------------------------------------------------------------------
// The town's services (which building levels are built)

export function townServices(c: CampaignState): Set<string> {
  const out = new Set<string>();
  for (const [id, lvl] of Object.entries(c.buildings)) {
    const def = BUILDINGS[id];
    if (!def) continue;
    for (let i = 0; i < lvl && i < def.levels.length; i++) for (const u of def.levels[i].unlocks) out.add(u);
  }
  return out;
}
const built = (c: CampaignState, id: string, level = 1) => (c.buildings[id] ?? 0) >= level;

// ---------------------------------------------------------------------------------------------
// The people of Emberfall

export interface TownFolk { name: string; role: string; where: string; faction?: FactionId; perk: string; likes: string }

export const TOWN_FOLK: TownFolk[] = [
  { name: "Marta Ironbell", role: "Keeper of the Broken Lantern", where: "tavern", perk: "Rooms at the Lantern are free for your company.", likes: "Honest work and good stories." },
  { name: "Hesk Tallowmere", role: "Smith", where: "smithy", faction: "guild", perk: "Forging at Hesk's costs 20% less.", likes: "People who sweat at the forge." },
  { name: "Brother Oswin", role: "Priest of the Dawnfather", where: "temple", faction: "temple", perk: "A week in the temple's care is free.", likes: "Charity and patience." },
  { name: "Dorna Vell", role: "Head of the Copper Road Merchants", where: "market", faction: "guild", perk: "Sell to the market for 60% of the price, not half.", likes: "A sharp bargain and a loyal customer." },
  { name: "Old Wren", role: "Librarian", where: "library", perk: "+2 to research in the library.", likes: "Questions, old maps and quiet." },
  { name: "Captain Sabine Roe", role: "Captain of the Watch", where: "watch", faction: "watch", perk: "Work for the Watch pays double.", likes: "Reliable blades on the wall." },
  { name: "Ottoline Fenn", role: "Alchemist of the Copper Still", where: "alchemist", perk: "One extra potion each time you brew.", likes: "Rare herbs and steady hands." },
];

/** A town person's disposition toward the company (-5..5). */
export function disposition(c: CampaignState, name: string): number { return c.npcs?.[npcKey(name)]?.disposition ?? 0; }
/** Does this person like the company enough to grant their perk? */
export function folkPerk(c: CampaignState, name: string): boolean { return disposition(c, name) >= 3; }

export function townFolkView(c: CampaignState) {
  return TOWN_FOLK.filter((f) => f.name !== "Ottoline Fenn" || built(c, "alchemist")).map((f) => {
    const n = c.npcs?.[npcKey(f.name)];
    return { ...f, disposition: n?.disposition ?? 0, perkActive: (n?.disposition ?? 0) >= 3, lastMemory: n?.memories.at(-1)?.text };
  });
}

// ---------------------------------------------------------------------------------------------
// The rival company

export interface RivalState { name: string; leader: string; renown: number; deeds: { week: number; text: string }[]; humbled?: number }

export const RIVAL_NAME = "The Ashen Banners";
export const RIVAL_LEADER = "Captain Vesna Crane";

function rivalDeed(c: CampaignState, text: string) {
  if (!c.rival) return;
  c.rival.deeds.push({ week: c.week, text });
  if (c.rival.deeds.length > 12) c.rival.deeds = c.rival.deeds.slice(-12);
}

/** Shift the rival's renown (scenario effect "rival"). Negative amounts humble them. */
export function shiftRival(c: CampaignState, amount: number, notes: string[]) {
  if (!c.rival) return;
  const before = c.rival.renown;
  c.rival.renown = Math.max(0, Math.min(6, before + amount));
  if (amount < 0) {
    c.rival.humbled = (c.rival.humbled ?? 0) + 1;
    rivalDeed(c, "Humbled by your company.");
    notes.push(`⚔ ${RIVAL_NAME} are humbled. Their renown falls (${before} → ${c.rival.renown}).`);
  }
}

/** Each week the Ashen Banners chase work too. Called by the weekly tick; posts nothing itself except via the hooks given. */
export function rivalTick(c: CampaignState, rng: Rng, notes: string[], takeContract: (id: string) => void, postRivalry: () => boolean) {
  if (!c.rival) {
    if (c.week < 2) return;
    c.rival = { name: RIVAL_NAME, leader: RIVAL_LEADER, renown: 1, deeds: [{ week: c.week, text: "Arrived in Emberfall and took rooms at the Gilded Stag." }] };
    notes.push(`⚔ A rival company has come to Emberfall: ${RIVAL_NAME}, led by ${RIVAL_LEADER}. They want the same work you do.`);
    return;
  }
  const board = c.contracts ?? [];
  if (board.filter((x) => !x.claimed).length >= 2 && rng.next() < 0.5) {
    const free = board.filter((x) => x.template !== "rivals" && !x.claimed);
    const taken = free.length ? rng.pick(free) : undefined;
    if (taken) {
      takeContract(taken.id);
      c.rival.renown = Math.min(6, c.rival.renown + 1);
      rivalDeed(c, `Took the contract "${taken.title}".`);
      notes.push(`⚔ ${RIVAL_NAME} snapped up a contract before you could: ${taken.title}.`);
    }
  }
  if (c.rival.renown >= 4 && !board.some((x) => x.template === "rivals") && postRivalry()) {
    notes.push(`⚔ ${RIVAL_LEADER} is muscling in on the caravans. Dorna Vell has posted a contract to put the Ashen Banners in their place.`);
  }
}

// ---------------------------------------------------------------------------------------------
// Activities

export type DowntimeId = "work" | "train" | "craft" | "carouse" | "research" | "labour" | "recuperate";

export interface DowntimeOption { id: string; label: string; note?: string; cost?: number; disabled?: string; group?: string }
export interface DowntimeActivity { id: DowntimeId; name: string; icon: string; blurb: string; available: boolean; reason?: string; options: DowntimeOption[] }

export interface DowntimeResult { text: string; success: boolean; roll?: string; gold?: number; xp?: number; items?: { itemId: string; qty: number }[]; chronicle?: string }

const EMPLOYERS: { id: string; name: string; npc: string; faction?: FactionId; skills: Skill[] }[] = [
  { id: "watch", name: "Stand a watch on the wall", npc: "Captain Sabine Roe", faction: "watch", skills: ["perception", "athletics"] },
  { id: "temple", name: "Help at the temple infirmary", npc: "Brother Oswin", faction: "temple", skills: ["medicine", "religion"] },
  { id: "guild", name: "Keep the books for the merchants", npc: "Dorna Vell", faction: "guild", skills: ["insight", "persuasion"] },
  { id: "tavern", name: "Work the Lantern's common room", npc: "Marta Ironbell", skills: ["performance", "persuasion"] },
];

const BREWS: { id: string; itemId: string; level: number; gold: number; herbs: number; skill: Skill; dc: number; yields: [number, number] }[] = [
  { id: "potionHealing", itemId: "potionHealing", level: 1, gold: 15, herbs: 1, skill: "medicine", dc: 12, yields: [1, 2] },
  { id: "antitoxin", itemId: "antitoxin", level: 1, gold: 15, herbs: 1, skill: "medicine", dc: 12, yields: [1, 2] },
  { id: "alchemistsFire", itemId: "alchemistsFire", level: 1, gold: 20, herbs: 1, skill: "nature", dc: 13, yields: [1, 2] },
  { id: "potionGreaterHealing", itemId: "potionGreaterHealing", level: 2, gold: 50, herbs: 2, skill: "medicine", dc: 14, yields: [0, 1] },
];

const LABOUR: { id: "timber" | "iron" | "herbs"; label: string; skills: Skill[]; dc: number }[] = [
  { id: "timber", label: "Fell and haul timber from the Ashwood edge", skills: ["athletics"], dc: 10 },
  { id: "iron", label: "Dig old iron out of the Valdren ruins", skills: ["athletics", "investigation"], dc: 13 },
  { id: "herbs", label: "Gather herbs in the hedgerows", skills: ["nature", "survival"], dc: 12 },
];

export const workPay = (s: CharacterSheet) => 4 + 2 * s.level;
export const trainCost = (s: CharacterSheet) => 10 * s.level;
export const trainXp = (s: CharacterSheet) => 40 * s.level;
export const carouseCost = (s: CharacterSheet) => 4 + s.level;
export const recuperateCost = (c: CampaignState) => (folkPerk(c, "Brother Oswin") ? 0 : 10);

/** Forgeable weapons and armour at Hesk's (needs the smithy). */
export function forgeables(c: CampaignState): { itemId: string; name: string; gold: number; iron: number }[] {
  const sv = townServices(c);
  const discount = folkPerk(c, "Hesk Tallowmere") ? 0.4 : 0.6;
  const out: { itemId: string; name: string; gold: number; iron: number }[] = [];
  if (sv.has("shop:weapons1")) for (const w of Object.values(WEAPONS)) out.push({ itemId: w.id, name: w.name, gold: Math.max(1, Math.round(itemCost(w.id) * discount)), iron: 1 });
  for (const a of Object.values(ARMOR)) {
    const tier2 = a.category === "heavy" || a.baseAc >= 15;
    if ((sv.has("shop:armor1") && !tier2) || (sv.has("shop:armor2") && tier2)) out.push({ itemId: a.id, name: a.name, gold: Math.max(1, Math.round(itemCost(a.id) * discount)), iron: tier2 ? 2 : 1 });
  }
  return out;
}

const unrevealedLandmarks = (c: CampaignState) => LANDMARKS.filter((l) => !(c.discovered ?? []).includes(l.id) && !(c.revealed ?? []).includes(l.id));

export function downtimeUsed(c: CampaignState, s: CharacterSheet): boolean { return s.downtimeWeek === c.week; }

/** What this hero could do this week. */
export function downtimeActivities(c: CampaignState, s: CharacterSheet): DowntimeActivity[] {
  const sv = townServices(c);
  const herbs = c.materials.herbs ?? 0, iron = c.materials.iron ?? 0;
  const gp = (n: number) => (s.gold < n ? `Needs ${n} gp.` : undefined);
  const acts: DowntimeActivity[] = [];

  acts.push({ id: "work", name: "Honest work", icon: "🪙", blurb: `A week's wages (about ${workPay(s)} gp) and a chance to win friends.`, available: true,
    options: EMPLOYERS.map((e) => ({ id: e.id, label: e.name, note: `${e.npc} · ${e.skills.map(skillLabel).join(" or ")} DC 12${e.id === "watch" && folkPerk(c, "Captain Sabine Roe") ? " · double pay" : ""}` })) });

  acts.push({ id: "train", name: "Train", icon: "⚔", blurb: `Drill at the Training Yard: ${trainXp(s)} XP for ${trainCost(s)} gp.`,
    available: sv.has("service:retrain"), reason: sv.has("service:retrain") ? undefined : "Build the Training Yard first.",
    options: [{ id: "drill", label: "Drill with the yard-master", cost: trainCost(s), disabled: gp(trainCost(s)) }] });

  const craft: DowntimeOption[] = [];
  if (built(c, "alchemist")) for (const b of BREWS) {
    if (!built(c, "alchemist", b.level)) continue;
    craft.push({ id: `brew:${b.id}`, group: "Brew at the Copper Still", label: `Brew ${itemName(b.itemId)}`, cost: b.gold,
      note: `${b.gold} gp + ${b.herbs} herbs · ${skillLabel(b.skill)} DC ${b.dc} · makes ${b.yields[1]}${b.yields[0] !== b.yields[1] ? ` (${b.yields[0]} on a failure)` : ""}`,
      disabled: gp(b.gold) ?? (herbs < b.herbs ? `The town has only ${herbs} herbs.` : undefined) });
  }
  for (const f of forgeables(c)) craft.push({ id: `forge:${f.itemId}`, group: "Forge at Hesk's", label: `Forge ${f.name}`, cost: f.gold,
    note: `${f.gold} gp + ${f.iron} iron (market price ${itemCost(f.itemId)} gp)`, disabled: gp(f.gold) ?? (iron < f.iron ? `The town has only ${iron} iron.` : undefined) });
  acts.push({ id: "craft", name: "Craft", icon: "⚒", blurb: "Make potions or gear at the town's workshops, cheaper than buying, using the town's herbs and iron.",
    available: craft.length > 0, reason: craft.length ? undefined : "Needs Hesk's smithy or the Copper Still.", options: craft });

  acts.push({ id: "carouse", name: "Carouse", icon: "🍺", blurb: `A night out (${carouseCost(s)} gp) to make a friend in town and hear the gossip. It can go wrong.`, available: true,
    options: townFolkView(c).map((f) => ({ id: npcKey(f.name), label: `Spend the evening with ${f.name}`, note: `${f.role} · likes ${f.likes.toLowerCase()} · ${dispositionLabel(f.disposition)}`, cost: carouseCost(s), disabled: gp(carouseCost(s)) })) });

  const research: DowntimeOption[] = [];
  if (sv.has("service:lore")) {
    const hidden = unrevealedLandmarks(c).length;
    research.push({ id: "maps", label: "Pore over old maps of the Marches", note: hidden ? `Reveals a landmark on the world map (${hidden} still unknown)` : "Every landmark is already known", disabled: hidden ? undefined : "Nothing left to find on the maps." });
    for (const k of clockView(c).filter((x) => x.active && x.progress > 0)) research.push({ id: `threat:${k.id}`, label: `Study ${k.name}`, note: `Learn its weakness and set it back a step (${k.progress}/${k.max})` });
  }
  acts.push({ id: "research", name: "Research", icon: "📜", blurb: "Old Wren's library: find landmarks on old maps, or study a threat to slow it down.",
    available: sv.has("service:lore"), reason: sv.has("service:lore") ? undefined : "Build Wren's Library first.", options: research });

  acts.push({ id: "labour", name: "Labour for the town", icon: "🪵", blurb: "Bring in materials for the town's buildings.", available: true,
    options: LABOUR.map((l) => ({ id: l.id, label: l.label, note: `+1 ${l.id} for the town · ${l.skills.map(skillLabel).join(" or ")} DC ${l.dc}` })) });

  const rc = recuperateCost(c);
  const full = sv.has("service:restoration");
  acts.push({ id: "recuperate", name: "Recuperate", icon: "🕯", blurb: `A week in the temple's care${rc ? ` (${rc} gp)` : " (free)"}: full health and ${full ? "every ailment, exhaustion and condition cured" : "one level of exhaustion eased"}.`,
    available: sv.has("service:heal"), reason: sv.has("service:heal") ? undefined : "The temple isn't open.",
    options: [{ id: "rest", label: "Rest under Brother Oswin's care", cost: rc, disabled: gp(rc) }] });
  return acts;
}

const SKILL_LABELS: Partial<Record<Skill, string>> = { animalHandling: "Animal Handling", sleightOfHand: "Sleight of Hand" };
const skillLabel = (k: Skill) => SKILL_LABELS[k] ?? k[0].toUpperCase() + k.slice(1);
export const dispositionLabel = (d: number) => (d >= 4 ? "devoted" : d >= 3 ? "a friend" : d >= 1 ? "warm" : d <= -3 ? "hostile" : d <= -1 ? "cool" : "a stranger");

function bestCheck(rng: Rng, s: CharacterSheet, skills: Skill[], dc: number, extra = 0) {
  const skill = skills.reduce((a, b) => (skillBonus(s, b) > skillBonus(s, a) ? b : a));
  const r = rollCheck(rng, s, { characterId: s.id, skill, dc });
  const total = r.total + extra;
  return { success: total >= dc, natural: r.natural, total, label: `${skillLabel(skill)} ${total} vs DC ${dc}${extra ? ` (+${extra})` : ""}` };
}

function give(s: CharacterSheet, itemId: string, qty: number) {
  if (qty <= 0) return;
  const inv = s.inventory.find((i) => i.itemId === itemId);
  if (inv) inv.qty += qty; else s.inventory.push({ itemId, qty });
}

/** Spend this hero's week. Mutates the campaign and the sheet. Throws Error with a player-facing message. */
export function doDowntime(c: CampaignState, s: CharacterSheet, activity: DowntimeId, optionId: string, rng: Rng): DowntimeResult {
  if (s.dead) throw new Error(`${s.name} is dead.`);
  if (downtimeUsed(c, s)) throw new Error(`${s.name} has already spent this week. Downtime comes back when the calendar turns to week ${c.week + 1}.`);
  const act = downtimeActivities(c, s).find((a) => a.id === activity);
  if (!act) throw new Error("Unknown activity.");
  if (!act.available) throw new Error(act.reason ?? "Not available.");
  const opt = act.options.find((o) => o.id === optionId);
  if (!opt) throw new Error("Pick what to do.");
  if (opt.disabled) throw new Error(opt.disabled);
  const res = runActivity(c, s, activity, optionId, rng);
  s.downtimeWeek = c.week;
  return res;
}

function runActivity(c: CampaignState, s: CharacterSheet, activity: DowntimeId, optionId: string, rng: Rng): DowntimeResult {
  switch (activity) {
    case "work": {
      const e = EMPLOYERS.find((x) => x.id === optionId)!;
      const r = bestCheck(rng, s, e.skills, 12);
      let pay = r.success ? workPay(s) : Math.ceil(workPay(s) / 3);
      if (e.id === "watch" && folkPerk(c, "Captain Sabine Roe")) pay *= 2;
      s.gold += pay;
      let text = r.success ? `${s.name} puts in a good week's work and earns ${pay} gp.` : `A rough week: ${s.name} earns only ${pay} gp.`;
      if (r.success) {
        remember(c, e.npc, `${s.name} worked a week for them, and worked well.`, 1, e.faction);
        text += ` ${e.npc} won't forget it.`;
        if (r.natural === 20 && e.faction) {
          const st = shiftStanding(c, e.faction, 1);
          if (st.after > st.before) text += ` Word spreads: ${FACTIONS[e.faction].name} think better of your company.`;
        }
      }
      return { text, success: r.success, roll: r.label, gold: pay, chronicle: `${s.name} worked for ${e.npc}.` };
    }
    case "train": {
      const cost = trainCost(s), xp = trainXp(s);
      s.gold -= cost; s.xp += xp;
      return { text: `${s.name} drills all week in the Training Yard: ${xp} XP.`, success: true, gold: -cost, xp };
    }
    case "craft": {
      const [kind, id] = optionId.split(":");
      if (kind === "brew") {
        const b = BREWS.find((x) => x.id === id)!;
        s.gold -= b.gold; c.materials.herbs -= b.herbs;
        const extra = folkPerk(c, "Ottoline Fenn") ? 1 : 0;
        const r = bestCheck(rng, s, [b.skill], b.dc);
        let made = (r.success ? b.yields[1] : b.yields[0]) + (r.success || b.yields[0] > 0 ? extra : 0);
        let item = b.itemId;
        if (made === 0) { item = "potionHealing"; made = 1; }
        give(s, item, made);
        remember(c, "Ottoline Fenn", r.success ? `${s.name} brewed well at the Copper Still.` : undefined, r.success ? 1 : 0);
        const text = r.success ? `${s.name} brews ${made} × ${itemName(item)}${extra ? " (Ottoline adds one of her own)" : ""}.` : `The brew goes cloudy. ${s.name} saves ${made} × ${itemName(item)}.`;
        return { text, success: r.success, roll: r.label, gold: -b.gold, items: [{ itemId: item, qty: made }], chronicle: `${s.name} brewed ${itemName(item)} at the Copper Still.` };
      }
      const f = forgeables(c).find((x) => x.itemId === id)!;
      s.gold -= f.gold; c.materials.iron -= f.iron;
      give(s, f.itemId, 1);
      remember(c, "Hesk Tallowmere", `${s.name} sweated a week at the forge making ${f.name}.`, 1, "guild");
      return { text: `${s.name} works the forge beside Hesk all week and walks out with ${f.name}.`, success: true, gold: -f.gold, items: [{ itemId: f.itemId, qty: 1 }], chronicle: `${s.name} forged ${f.name} at Hesk's.` };
    }
    case "carouse": {
      const folk = TOWN_FOLK.find((f) => npcKey(f.name) === optionId)!;
      const cost = carouseCost(s);
      s.gold -= cost;
      const r = bestCheck(rng, s, ["persuasion", "performance"], 12);
      const gossip = pickGossip(c, rng);
      if (r.natural === 1) {
        const dmg = rng.int(1, 6);
        s.hp = Math.max(1, s.hp - dmg);
        if (c.rival) rivalDeed(c, `Brawled with ${s.name} at the Gilded Stag.`);
        return { text: `It ends in a brawl with ${c.rival ? `the ${RIVAL_NAME}` : "some drovers"}. ${s.name} wakes up bruised (−${dmg} HP) and a few coins lighter.`, success: false, roll: r.label, gold: -cost, chronicle: `${s.name} started a brawl in Emberfall.` };
      }
      if (!r.success) {
        s.exhaustion = Math.min(6, (s.exhaustion ?? 0) + 1);
        return { text: `${s.name} drinks too much and says the wrong thing. ${folk.name} is unimpressed, and the morning is painful (1 level of exhaustion; rest it off).`, success: false, roll: r.label, gold: -cost };
      }
      const warm = r.natural === 20 ? 2 : 1;
      const n = remember(c, folk.name, `Shared a long evening with ${s.name}.`, warm, folk.faction);
      if (gossip) (c.rumours = c.rumours ?? []).push({ week: c.week, text: gossip, source: folk.name });
      const perkNow = n.disposition >= 3 && n.disposition - warm < 3;
      return { text: `${s.name} and ${folk.name} talk late into the night.${perkNow ? ` ${folk.name} counts your company as friends now: ${folk.perk}` : ""}${gossip ? ` They let slip: "${gossip}"` : ""}`, success: true, roll: r.label, gold: -cost, chronicle: perkNow ? `${folk.name} became a friend of the company.` : undefined };
    }
    case "research": {
      const extra = folkPerk(c, "Old Wren") ? 2 : 0;
      const r = bestCheck(rng, s, ["investigation", "history", "arcana"], 12, extra);
      if (optionId === "maps") {
        if (!r.success) return { text: `${s.name} reads until the candles gutter and finds nothing new.`, success: false, roll: r.label };
        const l = rng.pick(unrevealedLandmarks(c));
        c.revealed = [...(c.revealed ?? []), l.id];
        remember(c, "Old Wren", `${s.name} found ${l.name} on one of her old maps.`, 1);
        return { text: `On a crumbling Valdren map ${s.name} finds ${l.name}: ${l.description} It's marked on your world map now.`, success: true, roll: r.label, chronicle: `${s.name} found ${l.name} on an old map in Wren's Library.` };
      }
      const id = optionId.split(":")[1] as ClockId;
      const def = CLOCKS[id];
      if (!def) throw new Error("Unknown threat.");
      if (!r.success) return { text: `${s.name} studies ${def.name} all week but learns nothing useful.`, success: false, roll: r.label };
      const notes: string[] = [];
      advanceClock(c, id, -1, notes);
      return { text: `${s.name} finds an old account of ${def.villain}, and the Watch acts on it. ${def.name} is set back a step.`, success: true, roll: r.label, chronicle: `${s.name}'s research set back ${def.name}.` };
    }
    case "labour": {
      const l = LABOUR.find((x) => x.id === optionId)!;
      const r = bestCheck(rng, s, l.skills, l.dc);
      if (r.success) c.materials[l.id] = (c.materials[l.id] ?? 0) + 1;
      return { text: r.success ? `${s.name} brings in 1 ${l.id} for the town stores.` : `A hard, fruitless week. ${s.name} has blisters to show for it, nothing more.`, success: r.success, roll: r.label, chronicle: r.success ? `${s.name} brought ${l.id} in for the rebuilding.` : undefined };
    }
    case "recuperate": {
      const cost = recuperateCost(c);
      s.gold -= cost;
      s.hp = s.maxHp;
      const full = townServices(c).has("service:restoration");
      if (full) { s.exhaustion = 0; s.conditions = []; } else s.exhaustion = Math.max(0, (s.exhaustion ?? 0) - 1);
      remember(c, "Brother Oswin", undefined, 0, "temple");
      return { text: `${s.name} spends a quiet week in the temple. Full health${full ? ", and every ailment cured" : ", and the worst of the weariness gone"}.`, success: true, gold: -cost };
    }
  }
}

function pickGossip(c: CampaignState, rng: Rng): string | undefined {
  const pool: string[] = [];
  for (const l of LANDMARKS) if (!(c.discovered ?? []).includes(l.id)) pool.push(`Somebody's been out to ${l.name}. ${l.description}`);
  for (const k of clockView(c).filter((x) => x.active)) pool.push(...CLOCKS[k.id].rumours);
  if (c.rival) pool.push(`${RIVAL_LEADER} has been boasting that the Ashen Banners will own every contract in the Marches by winter.`);
  return pool.length ? rng.pick(pool) : undefined;
}

// ---------------------------------------------------------------------------------------------
// Buildings that change the world when they're built

/** Story beats when a building reaches a level. Returns chronicle notes. */
export function buildingStory(c: CampaignState, id: string, level: number, rng: Rng): string[] {
  const notes: string[] = [];
  const reveal = (n: number) => {
    for (let i = 0; i < n; i++) {
      const pool = unrevealedLandmarks(c);
      if (!pool.length) return;
      const l = rng.pick(pool);
      c.revealed = [...(c.revealed ?? []), l.id];
      notes.push(`🗺 ${l.name} is now marked on your map.`);
    }
  };
  if (id === "watchtower" && level === 1) {
    notes.push("🗼 From the new watchtower, lookouts can see deep into the Marches. Parties on the road won't be taken by surprise.");
    reveal(2);
    const st = shiftStanding(c, "hounds", 1);
    if (st.after > st.before) notes.push("▲ The Grey Hounds approve: a town that keeps watch is worth defending.");
  }
  if (id === "library" && level === 1) { remember(c, "Old Wren", "The company built her a library at last.", 2); notes.push("📜 Old Wren weeps over her new shelves, and promises your company the run of them."); }
  if (id === "library" && level === 2) reveal(1);
  if (id === "temple" && level === 3) { const st = shiftStanding(c, "temple", 1); if (st.after > st.before) notes.push("▲ The high altar is restored. The Temple of the Dawnfather counts your company among its friends."); }
  if (id === "smithy" && level === 2) { remember(c, "Hesk Tallowmere", "The company paid for his second forge.", 2, "guild"); notes.push("⚒ Hesk fires up the second forge and swears your company will never pay full price for a buckle again."); }
  if (id === "alchemist" && level === 1) { remember(c, "Ottoline Fenn", "The company opened the Copper Still and gave her a place to work.", 1); notes.push("⚗ Ottoline Fenn, a soot-faced alchemist from the south, takes over the Copper Still."); }
  if (id === "palisade" && level === 1) notes.push("🛡 A timber palisade rings Emberfall. Raiders and threats won't bleed the town's prosperity any more.");
  if (id === "palisade" && level === 2) { const st = shiftStanding(c, "watch", 1); if (st.after > st.before) notes.push("▲ Stone gatehouses on the palisade: the Watch can finally hold the walls. Captain Roe is grateful."); }
  if (id === "tavern" && level >= 2) remember(c, "Marta Ironbell", `The company paid to expand the Broken Lantern (level ${level}).`, 1);
  return notes;
}

/** Weekly effects of buildings: bank interest. */
export function buildingWeekly(c: CampaignState, notes: string[]) {
  const sv = townServices(c);
  if (sv.has("service:interest") && c.treasury > 0) {
    const interest = Math.min(50, Math.floor(c.treasury * 0.05));
    if (interest > 0) { c.treasury += interest; notes.push(`🏦 The counting-house pays ${interest} gp interest into the treasury.`); }
  }
}

/** Does the town's palisade protect it from threats draining prosperity? */
export const palisadeUp = (c: CampaignState) => built(c, "palisade");
/** Watchtower: parties on treks can't be surprised, and fewer road encounters find them. */
export const watchtowerUp = (c: CampaignState) => built(c, "watchtower");
/** Training Yard level 2: +10% scenario XP. */
export const xpBonusFactor = (c: CampaignState) => (townServices(c).has("xpBonus") ? 1.1 : 1);
/** Sale price fraction at the market (Dorna's friendship). */
export const sellFraction = (c: CampaignState) => (folkPerk(c, "Dorna Vell") ? 0.6 : 0.5);
/** Marta's friendship: free rooms. */
export const freeRooms = (c: CampaignState) => folkPerk(c, "Marta Ironbell");

