// Treks: the overland journey from Emberfall to a job, played day by day on the hex map.
// Each day the party travels as far as pace, terrain and weather allow; the road may bring an
// event card or an ambush; passing near a landmark discovers it for the whole campaign; and each
// night the party makes camp: rest (eats rations), forage, or press on through the dark.
import { Rng } from "../dice.js";
import type { CharacterSheet } from "../types.js";
import { MONSTERS } from "../data/monsters.js";
import { goblinsFriendly, houndsScouts } from "./living.js";
import { watchtowerUp } from "./downtime.js";
import { longRest } from "../rules/character.js";
import {
  LANDMARKS, TERRAIN_INFO, TOWN_HEX, hexDistance, hexNeighbors, scenarioHex, worldTileAt, type Landmark, type Terrain,
} from "./worldmap.js";
import { aliveSheets, applyEffects, beginEncounter, logEntry, resolveCheck, type AdventureContext, type AdventureState } from "./adventure.js";
import type { CampaignState, EncounterDef } from "./types.js";

export type Pace = "careful" | "normal" | "fast";
export type Weather = "clear" | "overcast" | "rain" | "storm" | "heat" | "fog" | "snow" | "blizzard";
export type CampChoice = "rest" | "forage" | "pressOn";

export interface Hex { q: number; r: number }

export interface TrekState {
  route: Hex[];
  at: number;               // index into route of the party's hex
  day: number;              // 1-based day of the journey
  pace: Pace;
  weather: Weather;
  phase: "travel" | "camp" | "arrived";
  /** landmarks found on this trek (also recorded on the campaign) */
  found: string[];
  /** a Pathfinder's Map keeps the party off dangerous roads */
  safe?: boolean;
  /** history for the map trail */
  trail: { day: number; at: number; weather: Weather }[];
  /** the scenario's opening scene has been shown after arriving */
  announced?: boolean;
  /** days for the journey home once the job is done */
  returnDays?: number;
}

export const PACES: Record<Pace, { name: string; budget: number; encounter: number; spot: number; blurb: string }> = {
  careful: { name: "Careful", budget: 2.8, encounter: 0.6, spot: 2, blurb: "Slower, but you spot trouble — and landmarks — from further off." },
  normal: { name: "Steady", budget: 4, encounter: 1, spot: 1, blurb: "A sensible day's march." },
  fast: { name: "Forced march", budget: 5.5, encounter: 1.3, spot: 0, blurb: "Cover ground fast, but you'll miss things and walk into trouble." },
};

export const WEATHER: Record<Weather, { name: string; icon: string; speed: number; encounter: number; text: string }> = {
  clear: { name: "Clear", icon: "☀", speed: 1, encounter: 1, text: "The sky is clear and the going is good." },
  overcast: { name: "Overcast", icon: "☁", speed: 1, encounter: 1, text: "Low grey cloud hangs over the Marches." },
  rain: { name: "Rain", icon: "🌧", speed: 0.8, encounter: 0.9, text: "A steady rain turns the road to mud." },
  storm: { name: "Storm", icon: "⛈", speed: 0.5, encounter: 0.7, text: "Thunder rolls and the wind tears at your cloaks; you make little headway." },
  heat: { name: "Heat", icon: "🔥", speed: 0.85, encounter: 1, text: "The sun beats down without mercy." },
  fog: { name: "Fog", icon: "🌫", speed: 0.9, encounter: 1.25, text: "Fog lies thick; shapes loom and vanish beside the road." },
  snow: { name: "Snow", icon: "❄", speed: 0.75, encounter: 0.9, text: "Snow falls softly, muffling every sound." },
  blizzard: { name: "Blizzard", icon: "🌨", speed: 0.45, encounter: 0.6, text: "A blizzard howls down from the peaks. You can barely see each other." },
};

const WEATHER_TABLE: Record<"summer" | "winter", [Weather, number][]> = {
  summer: [["clear", 45], ["overcast", 20], ["rain", 15], ["storm", 7], ["heat", 8], ["fog", 5]],
  winter: [["clear", 28], ["overcast", 20], ["snow", 25], ["blizzard", 10], ["fog", 17]],
};

/** Chance per day of something happening on the road, by terrain. */
const DANGER: Record<Terrain, number> = { farmland: 0.15, plains: 0.3, forest: 0.45, hills: 0.4, mountains: 0.5, marsh: 0.5, water: 0 };

const RIVER_CROSSING = 0.5;

function stepCost(to: Hex): number {
  const t = worldTileAt(to.q, to.r);
  if (!t || t.terrain === "water") return Infinity;
  let c = TERRAIN_INFO[t.terrain].travelDays;
  const ferry = LANDMARKS.find((l) => l.id === "ferry")!;
  if (t.river && !(t.q === ferry.q && t.r === ferry.r)) c += RIVER_CROSSING;
  return c;
}

/** The easiest route from one hex to another (A*). */
export function findRoute(from: Hex, to: Hex): Hex[] {
  const key = (h: Hex) => `${h.q},${h.r}`;
  const open = new Map<string, { h: Hex; g: number; f: number }>([[key(from), { h: from, g: 0, f: hexDistance(from, to) * 0.5 }]]);
  const came = new Map<string, Hex>();
  const best = new Map<string, number>([[key(from), 0]]);
  while (open.size) {
    let cur = [...open.values()].reduce((a, b) => (b.f < a.f ? b : a));
    open.delete(key(cur.h));
    if (cur.h.q === to.q && cur.h.r === to.r) {
      const path = [cur.h];
      let k = key(cur.h);
      while (came.has(k)) { const p = came.get(k)!; path.unshift(p); k = key(p); }
      return path;
    }
    for (const n of hexNeighbors(cur.h.q, cur.h.r)) {
      const c = stepCost(n);
      if (!isFinite(c)) continue;
      const g = cur.g + c;
      if (g < (best.get(key(n)) ?? Infinity)) {
        best.set(key(n), g);
        came.set(key(n), cur.h);
        open.set(key(n), { h: n, g, f: g + hexDistance(n, to) * 0.5 });
      }
    }
  }
  return [from, to];
}

export function routeCost(route: Hex[]): number { return route.slice(1).reduce((s, h) => s + stepCost(h), 0); }
/** Rough days of travel at a pace in fair weather. */
export function estimateDays(route: Hex[], pace: Pace = "normal"): number { return Math.max(1, Math.ceil(routeCost(route) / PACES[pace].budget)); }

export function routeToScenario(mapPosition: [number, number], location = ""): Hex[] {
  if (/emberfall/i.test(location)) return [];       // jobs in town need no trek
  const dest = scenarioHex(mapPosition);
  if (hexDistance(dest, TOWN_HEX) <= 1) return [];
  return findRoute(TOWN_HEX, dest);
}

export function rollWeather(rng: Rng, season: "summer" | "winter"): Weather {
  const table = WEATHER_TABLE[season];
  let n = rng.int(1, table.reduce((s, [, w]) => s + w, 0));
  for (const [w, wt] of table) { n -= wt; if (n <= 0) return w; }
  return "clear";
}

/** Rations carried by the living party. */
export function partyRations(sheets: CharacterSheet[]): number {
  return sheets.reduce((n, s) => n + (s.inventory.find((i) => i.itemId === "rations")?.qty ?? 0), 0);
}
function eatRations(sheets: CharacterSheet[], n: number): number {
  let left = n;
  for (const s of [...sheets].sort((a, b) => (b.inventory.find((i) => i.itemId === "rations")?.qty ?? 0) - (a.inventory.find((i) => i.itemId === "rations")?.qty ?? 0))) {
    const inv = s.inventory.find((i) => i.itemId === "rations");
    if (!inv) continue;
    const take = Math.min(inv.qty, left);
    inv.qty -= take; left -= take;
    if (inv.qty <= 0) s.inventory = s.inventory.filter((i) => i !== inv);
    if (!left) break;
  }
  return n - left;
}

export function startTrek(adv: AdventureState, ctx: AdventureContext, opts: { safe?: boolean; pace?: Pace } = {}): TrekState | undefined {
  const route = routeToScenario(ctx.scenario.mapPosition, ctx.scenario.location);
  if (route.length < 2) return undefined;
  const rng = new Rng(adv.rngState);
  const weather = rollWeather(rng, ctx.campaign.season);
  adv.rngState = rng.state;
  const trek: TrekState = { route, at: 0, day: 1, pace: opts.pace ?? "normal", weather, phase: "travel", found: [], safe: opts.safe, trail: [{ day: 1, at: 0, weather }], returnDays: estimateDays(route) };
  adv.trek = trek;
  const days = estimateDays(route);
  adv.log.push(logEntry("system", `🧭 The trek to ${ctx.scenario.location}`));
  adv.log.push(logEntry("narration", `The party shoulders their packs and leaves Emberfall by the ${compass(route[0], route[route.length - 1])} road. ${ctx.scenario.location} lies about ${days} day${days === 1 ? "" : "s"}' travel away. ${WEATHER[weather].text}`, undefined, { authored: true }));
  return trek;
}

function compass(a: Hex, b: Hex): string {
  const dx = b.q - a.q, dy = b.r - a.r;
  const ns = dy < -1 ? "north" : dy > 1 ? "south" : "";
  const ew = dx < -1 ? "west" : dx > 1 ? "east" : "";
  return ns && ew ? `${ns}-${ew}ern` : ns ? `${ns}ern` : ew ? `${ew}ern` : "old";
}

function discover(adv: AdventureState, ctx: AdventureContext, l: Landmark) {
  const c = ctx.campaign;
  c.discovered = c.discovered ?? [];
  const first = !c.discovered.includes(l.id);
  if (!adv.trek!.found.includes(l.id)) adv.trek!.found.push(l.id);
  if (first) {
    c.discovered.push(l.id);
    adv.log.push(logEntry("system", `📍 Discovered: ${l.name}`));
    adv.log.push(logEntry("narration", l.found, undefined, { authored: true }));
    applyEffects(adv, ctx, l.reward);
  } else {
    adv.log.push(logEntry("system", `You pass ${l.name} again.`));
  }
}

export interface TravelResult { arrived: boolean; event?: "card" | "ambush"; hexes: number }

/** Travel one day. Returns what happened; the caller draws an event card when asked. */
export function travelDay(adv: AdventureState, ctx: AdventureContext, pace?: Pace): TravelResult {
  const trek = adv.trek!;
  if (trek.phase !== "travel") throw new Error("The party is not on the road right now.");
  if (pace) trek.pace = pace;
  const rng = new Rng(adv.rngState);
  const p = PACES[trek.pace], w = WEATHER[trek.weather];
  let budget = p.budget * w.speed;
  const start = trek.at;
  const sheets = aliveSheets(adv, ctx);
  // exhaustion slows the whole party
  const tired = Math.max(0, ...sheets.map((s) => s.exhaustion));
  if (tired >= 2) budget *= 0.75;
  while (trek.at < trek.route.length - 1) {
    const next = trek.route[trek.at + 1];
    const c = stepCost(next);
    if (c > budget && trek.at > start) break;    // always move at least one hex a day
    budget -= c;
    trek.at++;
    const spot = (trek.weather === "fog" ? Math.min(1, p.spot) : p.spot) + (houndsScouts(ctx.campaign) && trek.pace === "careful" ? 1 : 0);
    for (const l of LANDMARKS) {
      if (trek.found.includes(l.id)) continue;
      const d = hexDistance(l, trek.route[trek.at]);
      if (d === 0 || d <= spot) discover(adv, ctx, l);
    }
    if (budget <= 0) break;
  }
  const here = worldTileAt(trek.route[trek.at].q, trek.route[trek.at].r)!;
  const moved = trek.at - start;
  const left = trek.route.length - 1 - trek.at;
  adv.log.push(logEntry("system", `Day ${trek.day} · ${w.icon} ${w.name} · ${TERRAIN_INFO[here.terrain].name}, ${here.region}`));
  adv.log.push(logEntry("narration", dayText(rng, here.terrain, trek.weather, moved, left, ctx.scenario.location), undefined, { authored: true }));
  trek.trail.push({ day: trek.day, at: trek.at, weather: trek.weather });

  let event: TravelResult["event"];
  if (!trek.safe) {
    const chance = DANGER[here.terrain] * p.encounter * w.encounter * (watchtowerUp(ctx.campaign) ? 0.85 : 1);
    if (rng.next() < chance) event = rng.next() < 0.45 ? "ambush" : "card";
  }
  adv.rngState = rng.state;
  const arrived = trek.at >= trek.route.length - 1;
  if (event === "ambush") {
    const def = ambushFor(here.terrain, here.region, ctx, rng, trek.pace === "careful", sheets);
    adv.rngState = rng.state;
    adv.log.push(logEntry("system", `⚔ Ambush! ${def.name}`));
    adv.log.push(logEntry("narration", AMBUSH_TEXT[def.id] ?? "Figures burst from cover on either side of the road!", undefined, { authored: true }));
    adv.trekEncounter = def;
    beginEncounter(adv, ctx, def);
  }
  trek.phase = arrived ? "arrived" : "camp";
  if (arrived) adv.log.push(logEntry("system", `The party reaches ${ctx.scenario.location}.`));
  return { arrived, event, hexes: moved };
}

const DAY_OPENERS: Record<Terrain, string[]> = {
  plains: ["The road runs straight through tall grass.", "Wind ripples across open grassland.", "Larks rise from the grass as you pass."],
  farmland: ["You pass hedgerows and fields of barley.", "Farmers pause their work to watch you go by.", "A cart track winds between stone walls."],
  forest: ["The Ashwood closes in overhead.", "Old trees creak; the path is little more than a deer trail.", "Shafts of light fall through the canopy."],
  hills: ["The way climbs over rolling barrow-hills.", "You crest hill after hill, each one hiding the next.", "Wind hisses through the heather on the slopes."],
  mountains: ["The path climbs between grey crags.", "Your breath smokes in the thin, cold air.", "Scree slides underfoot as you pick your way upward."],
  marsh: ["You wade through reeds and sucking mud.", "Will-o'-wisps glimmer far off across the bog.", "The ground quakes underfoot; you test every step."],
  water: ["Water stretches ahead."],
};

function dayText(rng: Rng, t: Terrain, w: Weather, moved: number, left: number, dest: string): string {
  const open = rng.pick(DAY_OPENERS[t]);
  const prog = moved === 0 ? "You make almost no progress." : left === 0 ? `By evening, ${dest} is in sight.` : left <= 2 ? `${dest} can't be far now.` : "By nightfall the road still stretches on.";
  return `${open} ${WEATHER[w].text} ${prog}`;
}

// ---------------------------------------------------------------------------------------------
// Ambushes on the road (monsters scale with the party automatically)

const OPEN_MAP = [
  "##############",
  "#HH........HH#",
  "#..%......%..#",
  "#............#",
  "#....::::....#",
  "#............#",
  "#..%......%..#",
  "#............#",
  "##############",
];
const FOREST_MAP = [
  "##############",
  "#%.*..%...*.%#",
  "#..*........*#",
  "#.%....%..%..#",
  "#....****....#",
  "#..%.....%...#",
  "#.*...%....*.#",
  "#%..*....%...#",
  "##############",
];
const MARSH_MAP = [
  "##############",
  "#~~..::..:~~.#",
  "#~...:....:..#",
  "#..%....~~...#",
  "#....::::~...#",
  "#.~~.....:..%#",
  "#:...%...~~..#",
  "#~~:.....::.~#",
  "##############",
];
const PEAK_MAP = [
  "##############",
  "####..%..#####",
  "#HH..::...HH##",
  "#..%....%....#",
  "#.##.........#",
  "#.##....%.:..#",
  "#..........:.#",
  "##...%.......#",
  "##############",
];

/** Where ambushers lurk on the road maps: round the edges, away from the party in the middle. */
const LURK: [number, number][] = [[2, 1], [11, 1], [1, 7], [12, 7], [6, 1], [12, 4], [1, 4], [7, 7], [4, 7], [9, 1]];

/** 2024 "Low difficulty" XP budget per hero: a road skirmish, not a boss fight. */
const LOW_XP = [0, 50, 100, 150, 250, 500, 600, 750, 1000, 1300, 1600];

/** Open squares to place n creatures on, round the edges of a map and away from its centre (where the party stands). */
export function spawnSpots(map: string[], n: number): [number, number][] {
  const h = map.length, w = map[0].length;
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const open: { p: [number, number]; d: number }[] = [];
  const standable = (ch?: string) => ch === "." || ch === ":" || ch === "H" || ch === "*" || ch === "=";
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (standable(map[y][x])) open.push({ p: [x, y], d: Math.hypot((x - cx) / w, (y - cy) / h) });
  // prefer the authored lurking spots when they're open, then the furthest open squares
  const pref = LURK.filter(([x, y]) => standable(map[y]?.[x]));
  const rest = open.sort((a, b) => b.d - a.d).map((o) => o.p).filter((p) => !pref.some((q) => q[0] === p[0] && q[1] === p[1]));
  const all = [...pref, ...rest];
  return Array.from({ length: n }, (_, i) => all[i % all.length]);
}

function ambush(id: string, name: string, map: string[], monsterIds: string[], surprise?: "party" | "enemy"): EncounterDef {
  const spots = spawnSpots(map, monsterIds.length);
  return {
    id, name, map, objective: "Survive the ambush.", surprise,
    monsters: monsterIds.map((monsterId, i) => ({ monsterId, at: spots[i] })),
    partyStart: [[6, 4], [7, 4], [6, 5], [7, 5], [5, 4], [8, 4]],
    onVictory: { text: "The last of them falls or flees. You catch your breath, bind your wounds and take to the road again." },
    onDefeat: { text: "Beaten and bloodied, the party is driven back the way it came, all the way to Emberfall." },
  };
}

const AMBUSH_TEXT: Record<string, string> = {
  wolves: "A howl, answered from three sides. Grey shapes slip between the trees, circling closer.",
  spiders: "Silk glistens across the path a moment too late — the webs shiver, and something large drops from above.",
  bandits: "\"Your purses or your lives!\" Bandits rise from behind the rocks, bows drawn.",
  goblins: "Shrieking war-cries! Goblins pour out of the gully, waving rusty blades.",
  dead: "The mud heaves. Grey hands claw up out of the bog, and the drowned dead rise to meet you.",
  shades: "The light goes thin and cold. Shadows peel away from the stones and drift toward you.",
  frost: "Ice cracks on the ridge above. White fur, blue eyes — the mountain's hunters have found you.",
};

/** Themes by terrain: which creatures, on which map. Cheapest first. */
const THEMES: Record<string, { name: string; map: string[]; pool: string[] }> = {
  wolves: { name: "Wolves in the Ashwood", map: FOREST_MAP, pool: ["wolf", "direWolf"] },
  spiders: { name: "Webs across the path", map: FOREST_MAP, pool: ["wolf", "giantSpider"] },
  bandits: { name: "Bandits on the road", map: OPEN_MAP, pool: ["bandit", "thug", "banditCaptain"] },
  goblins: { name: "Goblin raiders", map: PEAK_MAP, pool: ["goblinWarrior", "hobgoblinWarrior", "goblinBoss"] },
  dead: { name: "The drowned dead", map: MARSH_MAP, pool: ["zombie", "ghoul"] },
  shades: { name: "Shadows from the barrows", map: OPEN_MAP, pool: ["skeleton", "shadow", "wight"] },
  frost: { name: "Hunters of the peaks", map: PEAK_MAP, pool: ["wolf", "iceMephit", "winterWolf"] },
  rivals: { name: "The Ashen Banners", map: OPEN_MAP, pool: ["scout", "thug", "warriorVeteran"] },
};

/** Build a road ambush that fits the party: an XP budget from their levels, spent on the terrain's creatures. */
/** Which creatures haunt a stretch of the Marches. */
export function themesFor(t: Terrain, region: string, c: CampaignState): string[] {
  const themes: string[] = [];
  if (t === "forest") themes.push("wolves", "spiders");
  if (t === "hills" || t === "plains" || t === "farmland") themes.push("bandits");
  if ((t === "hills" || t === "mountains") && !goblinsFriendly(c)) themes.push("goblins");
  if (t === "marsh") themes.push("dead");
  if (region === "The Keep Marches" || region === "The Barrow Hills") themes.push("shades");
  if (t === "mountains" && c.season === "winter") themes.push("frost");
  if (!themes.length) themes.push("bandits");
  return themes;
}

/** Spend an XP budget (2024 Low difficulty per hero × budgetMul) on a theme's creatures. */
export function buildSkirmish(themeId: string, levels: number[], rng: Rng, budgetMul = 1, maxCount?: number): { name: string; map: string[]; monsters: string[] } {
  const th = THEMES[themeId] ?? THEMES.bandits;
  let budget = (levels.length ? levels : [1]).reduce((s, l) => s + (LOW_XP[Math.min(LOW_XP.length - 1, Math.max(1, l))] ?? 50), 0) * budgetMul;
  const xpOf = (m: string) => MONSTERS[m]?.xp ?? 50;
  const picks: string[] = [];
  const cap = maxCount ?? Math.max(1, levels.length) + 2;
  while (picks.length < cap) {
    const affordable = th.pool.filter((m) => MONSTERS[m] && xpOf(m) <= budget);
    if (!affordable.length) break;
    // prefer a mix: mostly the cheaper creatures, sometimes the strongest that fits
    const m = rng.next() < 0.3 ? affordable[affordable.length - 1] : affordable[0];
    picks.push(m);
    budget -= xpOf(m);
  }
  if (!picks.length) picks.push(th.pool[0]);
  return { name: th.name, map: th.map, monsters: picks };
}

export const LURK_SPOTS = LURK;
export { AMBUSH_TEXT };

function ambushFor(t: Terrain, region: string, ctx: AdventureContext, rng: Rng, careful: boolean, party: CharacterSheet[]): EncounterDef {
  const surprise = careful || watchtowerUp(ctx.campaign) ? undefined : rng.next() < 0.35 ? "party" as const : undefined;
  const id = rng.pick(themesFor(t, region, ctx.campaign));
  const sk = buildSkirmish(id, party.map((p) => p.level), rng);
  return ambush(id, sk.name, sk.map, sk.monsters, surprise);
}

// ---------------------------------------------------------------------------------------------
// Camp

export const CAMP_CHOICES: Record<CampChoice, { name: string; blurb: string }> = {
  rest: { name: "Make camp and rest", blurb: "Eat a ration each and take a long rest: full HP, spell slots back. No rations? A hungry night, and exhaustion." },
  forage: { name: "Forage and hunt", blurb: "Spend the evening hunting (Survival check). Success brings rations for everyone; you rest lightly (short rest)." },
  pressOn: { name: "Press on through the night", blurb: "Gain half a day's travel. Everyone makes a Constitution save or gains a level of exhaustion." },
};

export function campOptions(adv: AdventureState, ctx: AdventureContext) {
  const sheets = aliveSheets(adv, ctx);
  const have = partyRations(sheets);
  return (Object.keys(CAMP_CHOICES) as CampChoice[]).map((id) => ({
    id, label: CAMP_CHOICES[id].name, blurb: CAMP_CHOICES[id].blurb,
    note: id === "rest" ? (have >= sheets.length ? `Uses ${sheets.length} of ${have} rations.` : `Only ${have} rations for ${sheets.length} — ${sheets.length - have} go hungry.`) : id === "forage" ? "Survival DC 12 (best forager)" : "Con DC 12 each",
  }));
}

export function makeCamp(adv: AdventureState, ctx: AdventureContext, choice: CampChoice, actorId?: string): { night?: "ambush" } {
  const trek = adv.trek!;
  if (trek.phase !== "camp") throw new Error("It isn't time to make camp.");
  const sheets = aliveSheets(adv, ctx);
  const rng = new Rng(adv.rngState);
  const here = worldTileAt(trek.route[trek.at].q, trek.route[trek.at].r)!;
  adv.log.push(logEntry("system", `⛺ Night ${trek.day}: ${CAMP_CHOICES[choice].name}`));
  if (choice === "rest") {
    const ate = eatRations(sheets, sheets.length);
    const hungry = sheets.slice(ate);
    sheets.forEach((s, i) => {
      if (i < ate) longRest(s);
      else { s.exhaustion = Math.min(6, s.exhaustion + 1); }
    });
    adv.log.push(logEntry("narration", hungry.length
      ? `You make camp. There isn't food for everyone: ${hungry.map((s) => s.name).join(", ")} go${hungry.length === 1 ? "es" : ""} to sleep hungry and wake weaker (exhaustion).`
      : "You make camp, eat, and sleep soundly by the fire. Everyone wakes rested.", undefined, { authored: true }));
  } else if (choice === "forage") {
    adv.rngState = rng.state;
    const r = resolveCheck(adv, ctx, { skill: "survival", dc: 12, who: "best" }, actorId, "Forage");
    if (r.success) {
      const forager = sheets.find((s) => s.id === r.results[0]?.characterId) ?? sheets[0];
      const inv = forager.inventory.find((i) => i.itemId === "rations");
      const n = sheets.length + 1;
      if (inv) inv.qty += n; else forager.inventory.push({ itemId: "rations", qty: n });
      adv.log.push(logEntry("loot", `🍖 ${forager.name} brings back enough for ${n} rations.`, forager.id));
    } else adv.log.push(logEntry("narration", "The hunt turns up nothing but wet boots.", undefined, { authored: true }));
    for (const s of sheets) { s.hp = Math.min(s.maxHp, s.hp + Math.max(1, Math.floor(s.maxHp / 4))); }
    adv.log.push(logEntry("narration", "You doze in turns around a small fire.", undefined, { authored: true }));
  } else {
    for (const s of sheets) {
      const save = rng.int(1, 20) + Math.floor((s.abilities.con - 10) / 2);
      if (save < 12) { s.exhaustion = Math.min(6, s.exhaustion + 1); adv.log.push(logEntry("roll", `${s.name} Con save ${save} vs 12 — exhaustion.`, s.id)); }
      else adv.log.push(logEntry("roll", `${s.name} Con save ${save} vs 12 — keeps going.`, s.id));
    }
    adv.log.push(logEntry("narration", "You march on under the stars, stumbling with weariness.", undefined, { authored: true }));
  }
  // night-time danger (not when you march: you're a moving target in the dark, but rarely caught)
  const r2 = new Rng(adv.rngState ^ 0x5bd1e995);
  const nightChance = trek.safe ? 0 : DANGER[here.terrain] * (choice === "pressOn" ? 0.3 : 0.35);
  let night: "ambush" | undefined;
  if (r2.next() < nightChance) night = "ambush";
  // next day
  trek.day++;
  trek.weather = rollWeather(r2, ctx.campaign.season);
  adv.rngState = r2.state;
  trek.phase = "travel";
  if (choice === "pressOn") {
    // half a day's progress before dawn
    const budget0 = PACES[trek.pace].budget;
    let budget = budget0 / 2;
    while (trek.at < trek.route.length - 1 && stepCost(trek.route[trek.at + 1]) <= budget) { budget -= stepCost(trek.route[trek.at + 1]); trek.at++; }
    if (trek.at >= trek.route.length - 1) { trek.phase = "arrived"; adv.log.push(logEntry("system", `At dawn the party reaches ${ctx.scenario.location}.`)); }
  }
  if (night) {
    const def = ambushFor(here.terrain, here.region, ctx, r2, false, sheets);
    def.surprise = choice === "rest" ? "party" : undefined;
    adv.rngState = r2.state;
    adv.log.push(logEntry("system", `⚔ Night attack! ${def.name}`));
    adv.log.push(logEntry("narration", `In the dead of night the watch cries out. ${AMBUSH_TEXT[def.id] ?? ""}`, undefined, { authored: true }));
    adv.trekEncounter = def;
    beginEncounter(adv, ctx, def);
  } else if (trek.phase === "travel") {
    adv.log.push(logEntry("narration", `Dawn of day ${trek.day}. ${WEATHER[trek.weather].text}`, undefined, { authored: true }));
  }
  return { night };
}

/** A compact view of the trek for clients. */
export function trekView(adv: AdventureState, ctx: AdventureContext) {
  const t = adv.trek;
  if (!t) return undefined;
  const sheets = aliveSheets(adv, ctx);
  const here = t.route[t.at];
  const tile = worldTileAt(here.q, here.r)!;
  return {
    route: t.route, at: t.at, day: t.day, pace: t.pace, weather: t.weather, phase: t.phase, found: t.found, safe: !!t.safe, trail: t.trail,
    destination: ctx.scenario.location,
    terrain: tile.terrain, region: tile.region,
    daysLeft: t.at >= t.route.length - 1 ? 0 : Math.max(1, Math.ceil(routeCost(t.route.slice(t.at)) / (PACES[t.pace].budget * WEATHER[t.weather].speed))),
    rations: partyRations(sheets), mouths: sheets.length,
    campOptions: t.phase === "camp" ? campOptions(adv, ctx) : [],
  };
}
export type TrekView = NonNullable<ReturnType<typeof trekView>>;
