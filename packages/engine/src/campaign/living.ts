// The living world: a day-by-day calendar, factions that remember how you treated them, NPCs with
// memories, threat clocks that tick each week while their villains go unchecked, and the rumours the
// tavern trades in. Authored scenarios move these through effects and the consequence table below;
// the AI DM moves them (within limits) through its remember / shift_standing tools.
import { Rng } from "../dice.js";
import { LANDMARKS } from "./worldmap.js";
import type { CampaignState } from "./types.js";
import { postContract, refreshContracts, retireContract } from "./contracts.js";
import { buildingWeekly, palisadeUp, rivalTick } from "./downtime.js";

// ---------------------------------------------------------------------------------------------
// Factions

export type FactionId = "watch" | "temple" | "guild" | "goblins" | "hounds" | "river";

export interface FactionDef { id: FactionId; name: string; leader: string; blurb: string; perks: Record<number, string> }

export const FACTIONS: Record<FactionId, FactionDef> = {
  watch: { id: "watch", name: "The Emberfall Watch", leader: "Captain Sabine Roe", blurb: "Twenty tired soldiers holding a frontier town together.",
    perks: { 2: "Watch bounties pay 25% more.", "-2": "The Watch eyes you as trouble; its contracts dry up." } },
  temple: { id: "temple", name: "Temple of the Dawnfather", leader: "Brother Oswin", blurb: "A leaking temple and the only healers for fifty miles.",
    perks: { 2: "Raise Dead and Resurrection cost 20% less.", "-2": "The temple turns you away from blessings." } },
  guild: { id: "guild", name: "The Copper Road Merchants", leader: "Dorna Vell", blurb: "Caravaners, smugglers and shopkeepers — the town's purse.",
    perks: { 2: "10% off everything in the market.", "-2": "Prices rise 15% for you." } },
  goblins: { id: "goblins", name: "Gritch's Goblins", leader: "Gritch Two-Knives", blurb: "The warren clan, driven from their tunnels by something worse.",
    perks: { 2: "Goblins wave you through on the road instead of ambushing you.", "-2": "Goblin raiders hunt your caravans." } },
  hounds: { id: "hounds", name: "The Grey Hounds", leader: "Captain Varro Kade", blurb: "A mercenary company holding the high passes.",
    perks: { 2: "The Hounds share their scouts: careful marches find more.", "-2": "The Hounds sell your routes to bandits." } },
  river: { id: "river", name: "The Greywater Folk", leader: "Old Hobb the Ferryman", blurb: "Ferrymen, eel-fishers and bargefolk who live by the river's mood.",
    perks: { 2: "The ferry carries you free, and river folk warn you of floods.", "-2": "No boat on the Greywater will take you." } },
};

export const STANDING_TIERS: Record<number, string> = { [-3]: "Hated", [-2]: "Hostile", [-1]: "Wary", 0: "Neutral", 1: "Friendly", 2: "Trusted", 3: "Allied" };
export const standingTier = (n: number) => STANDING_TIERS[Math.max(-3, Math.min(3, Math.round(n)))];
export function standing(c: CampaignState, f: FactionId): number { return c.factions?.[f] ?? 0; }
export function shiftStanding(c: CampaignState, f: FactionId, amount: number): { before: number; after: number } {
  c.factions = c.factions ?? {};
  const before = c.factions[f] ?? 0;
  const after = Math.max(-3, Math.min(3, before + amount));
  c.factions[f] = after;
  return { before, after };
}

// ---------------------------------------------------------------------------------------------
// People and their memories

export interface NpcMemory { name: string; disposition: number; memories: { week: number; text: string }[]; faction?: FactionId; lastSeenWeek?: number }
export const npcKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function remember(c: CampaignState, name: string, text: string | undefined, disposition = 0, faction?: FactionId): NpcMemory {
  c.npcs = c.npcs ?? {};
  const k = npcKey(name);
  const n = c.npcs[k] ?? { name, disposition: 0, memories: [] };
  n.disposition = Math.max(-5, Math.min(5, n.disposition + disposition));
  if (text) {
    n.memories.push({ week: c.week, text: text.slice(0, 240) });
    if (n.memories.length > 12) n.memories = n.memories.slice(-12);
  }
  if (faction) n.faction = faction;
  n.lastSeenWeek = c.week;
  c.npcs[k] = n;
  return n;
}
export function meet(c: CampaignState, name: string) { const n = remember(c, name, undefined, 0); return n; }

// ---------------------------------------------------------------------------------------------
// Threat clocks

export type ClockId = "fog" | "goblins" | "winter" | "flood";

export interface ClockDef {
  id: ClockId; name: string; max: number; villain: string;
  /** active once these scenarios are complete/unlocked (any), until resolvedBy completes */
  startsWith: string[]; resolvedBy: string;
  stages: Record<number, { text: string; prosperity?: number; reputation?: number; flag?: string }>;
  /** what happens each week once the clock is full */
  full: { text: string; prosperity?: number };
  rumours: string[];
}

export const CLOCKS: Record<ClockId, ClockDef> = {
  goblins: {
    id: "goblins", name: "The Goblin Exodus", max: 4, villain: "Whatever drove the goblins from the Warren",
    startsWith: ["cellar"], resolvedBy: "warren",
    stages: { 2: { text: "Goblins raid outlying farms for food — not for gold. Farmers say they looked starved, and scared." }, 4: { text: "Desperate goblin bands strip the Ashwood farms bare.", prosperity: -1 } },
    full: { text: "The Ashwood farms go hungry while the goblins raid.", prosperity: -1 },
    rumours: ["A shepherd swears the goblins in the Ashwood were running FROM something, not towards the farms.", "Somebody's taking chickens from the Ashwood farms — and leaving scratched apologies on the coop doors."],
  },
  fog: {
    id: "fog", name: "The Fog from the Old Keep", max: 6, villain: "Aldric, the Hollow King",
    startsWith: ["warren", "chapel"], resolvedBy: "hollowKing",
    stages: { 2: { text: "Cattle near the Old Keep are found drained and cold, and the fog lingers past noon." }, 4: { text: "The fog reaches the Emberfall farms. People lock their doors before dusk.", prosperity: -1 }, 6: { text: "Grey riders are seen in the fog. The Hollow King's host is stirring.", reputation: -1, flag: "c:fogRisen" } },
    full: { text: "The fog smothers the Marches; trade falters.", prosperity: -1 },
    rumours: ["The fog came down past the mill again last night. Nobody's dog would go out in it.", "Old Wren says the Old Keep's bell rang at midnight — and the Old Keep has no bell.", "A tinker swears he saw a crowned man on the walls of the Old Keep, watching the road."],
  },
  winter: {
    id: "winter", name: "The Long Winter", max: 8, villain: "Queen Ysmay, the Rime Queen",
    startsWith: ["frostfall"], resolvedBy: "rimeQueen",
    stages: { 3: { text: "Frost comes early to the high farms; wolves come down from the peaks." }, 6: { text: "Snow falls in Emberfall out of season. Firewood doubles in price.", prosperity: -1 }, 8: { text: "Winter will not end. The Rime Queen's cold holds the Marches.", flag: "c:longWinter" } },
    full: { text: "The endless winter bites; Emberfall burns its fences for warmth.", prosperity: -1 },
    rumours: ["Ice on the Greywater in midsummer. The ferrymen are spooked.", "Travellers from the pass talk of a palace of ice where no palace was.", "The Grey Hounds are buying every fur in the market."],
  },
  flood: {
    id: "flood", name: "The Rising Greywater", max: 6, villain: "Mother Greywater, the river's old spirit",
    startsWith: ["ferryToll"], resolvedBy: "riversDue",
    stages: { 2: { text: "The Greywater rises against the season. Eel-traps come up full of drowned crows." }, 4: { text: "The river floods the low fields. The ferry stops running at night.", prosperity: -1, flag: "c:ferryClosedNights" }, 6: { text: "The Greywater bursts its banks: the river road and half the farms are under water.", prosperity: -1, flag: "c:greatFlood" } },
    full: { text: "Flood water stands in Emberfall's lower streets.", prosperity: -1 },
    rumours: ["The eel-fishers have stopped singing on the river. They say she doesn't like it any more.", "Old Hobb hasn't been seen at the ferry for days.", "The water in the Greywater tastes of salt and copper, the fisherwives say."],
  },
};

export interface ClockState { progress: number; started?: number; resolved?: boolean }

function clockActive(c: CampaignState, def: ClockDef): boolean {
  if (c.completedScenarios.includes(def.resolvedBy)) return false;
  return def.startsWith.some((s) => c.completedScenarios.includes(s));
}

export function clockView(c: CampaignState) {
  return (Object.keys(CLOCKS) as ClockId[]).map((id) => {
    const def = CLOCKS[id];
    const st = c.clocks?.[id];
    const resolved = c.completedScenarios.includes(def.resolvedBy) && !!st;
    return { id, name: def.name, villain: def.villain, max: def.max, progress: st?.progress ?? 0, active: clockActive(c, def), resolved, started: !!st };
  }).filter((x) => x.started || x.active);
}

export function advanceClock(c: CampaignState, id: ClockId, amount: number, notes: string[]) {
  const def = CLOCKS[id];
  c.clocks = c.clocks ?? {};
  const st = c.clocks[id] ?? (c.clocks[id] = { progress: 0, started: c.week });
  const before = st.progress;
  st.progress = Math.max(0, Math.min(def.max, st.progress + amount));
  for (let p = before + 1; p <= st.progress; p++) {
    const stage = def.stages[p];
    if (!stage) continue;
    notes.push(`⏳ ${def.name}: ${stage.text}`);
    if (stage.prosperity && !palisadeUp(c)) c.prosperity = Math.max(0, c.prosperity + stage.prosperity);
    if (stage.reputation) c.reputation += stage.reputation;
    if (stage.flag && !c.flags.includes(stage.flag)) c.flags.push(stage.flag);
  }
}

// ---------------------------------------------------------------------------------------------
// The calendar

export function ensureCalendar(c: CampaignState) {
  if (c.day === undefined) c.day = (c.week - 1) * 7 + 1;
}

/** Advance the calendar day by day; each new week the world moves on. Returns chronicle-worthy notes. */
export function advanceDays(c: CampaignState, days: number, seed = Date.now() >>> 0): string[] {
  ensureCalendar(c);
  const notes: string[] = [];
  for (let i = 0; i < Math.max(0, Math.round(days)); i++) {
    c.day = (c.day ?? 1) + 1;
    const week = Math.floor((c.day - 1) / 7) + 1;
    while (c.week < week) {
      c.week++;
      if (c.week % 10 === 0) c.season = c.season === "summer" ? "winter" : "summer";
      weeklyTick(c, notes, seed + c.week);
    }
  }
  return notes;
}

export function weeklyTick(c: CampaignState, notes: string[], seed: number) {
  // threats advance while their villains go unchecked
  for (const def of Object.values(CLOCKS)) {
    if (!clockActive(c, def)) continue;
    const st = c.clocks?.[def.id];
    if (st && st.progress >= def.max) {
      notes.push(`⏳ ${def.name}: ${def.full.text}${palisadeUp(c) && def.full.prosperity ? " The palisade holds; the town's prosperity is spared." : ""}`);
      if (def.full.prosperity && !palisadeUp(c)) c.prosperity = Math.max(0, c.prosperity + def.full.prosperity);
      continue;
    }
    advanceClock(c, def.id, 1, notes);
  }
  if (c.flags.includes("c:longWinter") && !c.completedScenarios.includes("rimeQueen")) c.season = "winter";
  storyHooks(c, notes);
  // the rival company chases work first (the board is topped up after); the bank pays interest
  rivalTick(c, new Rng(seed ^ 0x51ed), notes, (id) => retireContract(c, id), () => !!postContract(c, new Rng(seed ^ 0x7a11), "rivals"));
  buildingWeekly(c, notes);
  // the factions post fresh work; stale contracts come down
  for (const ct of refreshContracts(c, new Rng(seed ^ 0x9e3779b9))) notes.push(`📌 New contract: ${ct.title} (${FACTIONS[ct.faction].name})`);
  c.rumours = rollRumours(c, new Rng(seed));
  for (const ct of (c.contracts ?? []).slice(0, 1)) c.rumours.push({ week: c.week, text: `${ct.patron} is paying ${ct.gold} gp for help near ${ct.location}.`, source: FACTIONS[ct.faction].name });
}

// ---------------------------------------------------------------------------------------------
// Story hooks: authored arcs that open because of the state of the world

export function storyHooks(c: CampaignState, notes: string[]) {
  const open = (id: string) => c.unlockedScenarios.includes(id) || c.completedScenarios.includes(id);
  // The Greywater Compact: once the company has proved itself, the ferryman goes missing
  if (!open("ferryToll") && c.week >= 3 && (c.completedScenarios.includes("warren") || c.completedScenarios.includes("chapel"))) {
    c.unlockedScenarios.push("ferryToll");
    notes.push("📜 Old Hobb the ferryman has gone missing, and the Greywater is rising out of season. The river folk are asking for help.");
    remember(c, "Marrow", "She came to the Broken Lantern asking for help finding Hobb.", 0, "river");
  }
}

// ---------------------------------------------------------------------------------------------
// Rumours

export function rollRumours(c: CampaignState, rng: Rng): { week: number; text: string; source: string }[] {
  const pool: { text: string; source: string }[] = [];
  for (const def of Object.values(CLOCKS)) if (clockActive(c, def)) for (const t of def.rumours) pool.push({ text: t, source: def.name });
  for (const l of LANDMARKS) if (!(c.discovered ?? []).includes(l.id)) pool.push({ text: LANDMARK_HINTS[l.id] ?? `Travellers talk of something worth seeing out in the Marches.`, source: "Travellers" });
  for (const [f, n] of Object.entries(c.factions ?? {}) as [FactionId, number][]) {
    const line = FACTION_GOSSIP[f]?.[n >= 2 ? "high" : n <= -2 ? "low" : "mid"];
    if (line) pool.push({ text: line, source: FACTIONS[f].name });
  }
  const picks = rng.shuffle([...pool]).slice(0, 3);
  return picks.map((p) => ({ week: c.week, ...p }));
}

const LANDMARK_HINTS: Record<string, string> = {
  oldKeep: "Nobody goes east past the barrow-hills any more. Not since the fog started coming from the black keep.",
  watchtower: "There's an old signal tower up the north road. Soldiers used to keep their pay chests there, they say.",
  stones: "Deep in the Ashwood there's a ring of stones where no tree grows. Touch them and old hurts ease.",
  ferry: "Old Hobb's ferry is the only safe crossing on the Greywater — if you can find it.",
  shrine: "Travellers going south light a candle at the Dawnfather's wayshrine. It's said to keep the road safe.",
  camp: "Trappers winter in a camp north-west of town. They'll trade food for news.",
  barrow: "The King's Barrow in the south-east was opened by robbers. They didn't take everything.",
  mill: "There's a drowned mill out in the Mirelands. Good iron in it, if you don't mind the bog.",
  hermit: "A hermit lives deep in the western Ashwood. She knows paths the goblins don't.",
  pass: "Someone keeps the cairns on Ravensgate Pass. Follow them and you won't get lost in the peaks.",
};

const FACTION_GOSSIP: Partial<Record<FactionId, { high: string; mid: string; low: string }>> = {
  watch: { high: "Captain Roe toasted your company in the guardhouse. Says Emberfall's safer for you.", mid: "The Watch is stretched thin — three posts empty and no pay since spring.", low: "The Watch has your names on a list. Not the good kind." },
  temple: { high: "Brother Oswin prays for your company by name at every dawn service.", mid: "The temple roof still leaks. Brother Oswin's begging for slate.", low: "Brother Oswin crosses the street when he sees your company coming." },
  guild: { high: "Dorna Vell says your company's credit is good at every stall in town.", mid: "Salt prices are up again. The caravans want guards.", low: "The merchants have been warning each other about you." },
  goblins: { high: "Goblin peddlers in the market, of all things — and they ask after your company.", mid: "Nobody knows where the warren goblins went.", low: "Goblin war-drums in the Ashwood again. They're looking for you." },
  hounds: { high: "The Grey Hounds call your company 'pack' now. That's not a small thing.", mid: "The Grey Hounds are hiring. They pay in silver and scars.", low: "The Grey Hounds are selling your routes, they say." },
  river: { high: "The river folk leave a lantern lit for your company at the ferry.", mid: "The ferry's slow these days. The river's in a mood.", low: "No boatman will take your coin. The river folk spit when your names are said." },
};

// ---------------------------------------------------------------------------------------------
// Consequences of the authored scenarios (who remembers what you did)

type Consequence = { standing?: [FactionId, number][]; remember?: [string, string, number, FactionId?][]; clock?: [ClockId, number][] };
type Rule = { when: "success" | "failure" | "any"; flag?: string } & Consequence;

export const CONSEQUENCES: Record<string, Rule[]> = {
  cellar: [
    { when: "success", remember: [["Marta Ironbell", "The company cleared the rats and worse out of her cellar.", 2]] },
    { when: "any", flag: "snikSpared", standing: [["goblins", 1]], remember: [["Snik", "They spared me in the tunnels. Snik remembers.", 3, "goblins"]] },
  ],
  warren: [
    { when: "success", standing: [["watch", 1]], remember: [["Widow Hanne", "The company ended the raids on the Ashwood farms.", 2]] },
    { when: "any", flag: "goblinAllies", standing: [["goblins", 2]], remember: [["Gritch Two-Knives", "Made a bargain with the company instead of a war.", 3, "goblins"]] },
    { when: "any", flag: "goblinsDriven", standing: [["goblins", -2], ["watch", 1]], remember: [["Gritch Two-Knives", "The company drove his clan out of the warren.", -3, "goblins"]] },
  ],
  chapel: [
    { when: "success", standing: [["temple", 1]] },
    { when: "any", flag: "ilseOath", remember: [["Sister Ilse", "The company held her to her oath, and kept faith with her.", 2, "temple"]] },
    { when: "any", flag: "bellRung", standing: [["temple", 1]] },
    { when: "any", flag: "riverCleansed", standing: [["river", 1]] },
  ],
  hollowKing: [
    { when: "success", standing: [["watch", 1], ["temple", 1]], remember: [["Captain Sabine Roe", "The company went into the Old Keep and came back out.", 2, "watch"]] },
    { when: "any", flag: "kingsBargainStruck", standing: [["temple", -1]] },
    { when: "failure", clock: [["fog", 2]] },
  ],
  frostfall: [
    { when: "success", standing: [["watch", 1]] },
    { when: "any", flag: "houndsRespect", standing: [["hounds", 1]], remember: [["Captain Varro Kade", "The company earned his grudging respect at the pass.", 1, "hounds"]] },
    { when: "any", flag: "houndsRivals", standing: [["hounds", -1]] },
  ],
  greyHounds: [
    { when: "any", flag: "houndsAllied", standing: [["hounds", 2]], remember: [["Captain Varro Kade", "Stood with the Hounds at the waystation.", 2, "hounds"]] },
    { when: "any", flag: "heldWaystation", standing: [["hounds", 1]] },
    { when: "any", flag: "pellExposed", standing: [["guild", -1], ["watch", 1]], remember: [["Pell Quickwhistle", "The company exposed his double-dealing.", -3, "guild"]] },
  ],
  pellsLedger: [
    { when: "any", flag: "pellJailed", standing: [["guild", -1], ["watch", 1]] },
    { when: "any", flag: "pellTurned", standing: [["guild", 1]], remember: [["Pell Quickwhistle", "The company gave him a way out, and he took it.", 2, "guild"]] },
    { when: "any", flag: "contractKept", standing: [["guild", 1]] },
    { when: "any", flag: "oswinSaved", standing: [["temple", 2]], remember: [["Brother Oswin", "The company saved his life.", 3, "temple"]] },
  ],
  glassMonastery: [{ when: "success", standing: [["temple", 1]] }],
  rimeQueen: [
    { when: "success", standing: [["watch", 1], ["temple", 1], ["hounds", 1]] },
    { when: "failure", clock: [["winter", 2]] },
  ],
  caravan: [
    { when: "success", standing: [["guild", 1]] },
    { when: "any", flag: "dornaFriend", standing: [["guild", 1]], remember: [["Dorna Vell", "The company kept her secret and took a cut — her kind of people.", 3, "guild"]] },
  ],
  mill: [
    { when: "any", flag: "druidTrust", remember: [["Hollin Fernsong", "The company trusted a wandering druid when no one else would.", 2]] },
    { when: "any", flag: "riverCleansed", standing: [["river", 1]], clock: [["flood", -1]] },
  ],
  festival: [{ when: "any", flag: "festivalSaved", standing: [["guild", 1], ["temple", 1]] }],
};

export function applyConsequence(c: CampaignState, k: Consequence, notes: string[]) {
  for (const [f, n] of k.standing ?? []) {
    const r = shiftStanding(c, f, n);
    if (r.after !== r.before) notes.push(`${n > 0 ? "▲" : "▼"} ${FACTIONS[f].name}: ${standingTier(r.before)} → ${standingTier(r.after)}`);
  }
  for (const [name, text, disp, fac] of k.remember ?? []) { remember(c, name, text, disp, fac); notes.push(`🧠 ${name} will remember this.`); }
  for (const [id, n] of k.clock ?? []) advanceClock(c, id, n, notes);
}

/** After a scenario ends: apply its consequence rules. Flags are the scenario's own plus the campaign's. */
export function scenarioConsequences(c: CampaignState, scenarioId: string, outcome: "success" | "failure" | "retreat", flags: string[]): string[] {
  const notes: string[] = [];
  const all = new Set([...flags, ...c.flags]);
  for (const r of CONSEQUENCES[scenarioId] ?? []) {
    if (r.when === "success" && outcome !== "success") continue;
    if (r.when === "failure" && outcome !== "failure") continue;
    if (r.flag && !all.has(r.flag)) continue;
    applyConsequence(c, r, notes);
  }
  return notes;
}

// ---------------------------------------------------------------------------------------------
// Faction perks the rules use

export function marketPriceFactor(c: CampaignState): number { const g = standing(c, "guild"); return g >= 2 ? 0.9 : g <= -2 ? 1.15 : 1; }
export function templeDiscount(c: CampaignState): number { return standing(c, "temple") >= 2 ? 0.8 : 1; }
export function goblinsFriendly(c: CampaignState): boolean { return standing(c, "goblins") >= 2; }
export function houndsScouts(c: CampaignState): boolean { return standing(c, "hounds") >= 2; }
