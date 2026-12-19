// Contracts: the factions post work every week. Each contract is a small, complete scenario built from a
// template and a seed: a place on the hex map, an approach with skill checks, a fight sized for its level
// (or a clever way around it), and an aftermath. They expire if nobody takes them.
import { Rng } from "../dice.js";
import { SCENARIOS } from "./content/index.js";
import { MONSTERS } from "../data/monsters.js";
import { FACTIONS, standing, type FactionId } from "./living.js";
import { buildSkirmish, spawnSpots, themesFor } from "./trek.js";
import { LANDMARKS, TERRAIN_INFO, TOWN_HEX, WORLD_COLS, WORLD_ROWS, WORLD_TILES, hexDistance, type Terrain } from "./worldmap.js";
import type { CampaignState, Effect, Scenario, SceneNode } from "./types.js";

export type ContractTemplate = "bounty" | "escort" | "relief" | "rescue" | "salvage" | "goblinFavour" | "weir" | "patrol" | "rivals";

export interface Contract {
  id: string;               // scenario id is `ct_${id}`
  template: ContractTemplate;
  faction: FactionId;
  title: string;
  hook: string;
  location: string;
  q: number; r: number;
  level: number;
  gold: number;
  postedWeek: number;
  expiresWeek: number;
  seed: number;
  patron: string;
  theme: string;
  /** a party has set out on it (rivals won't take it) */
  claimed?: boolean;
}

export const contractScenarioId = (ct: Contract) => `ct_${ct.id}`;

interface TemplateDef {
  faction: FactionId;
  terrains: Terrain[];
  /** may this template be posted now? */
  when?: (c: CampaignState) => boolean;
  patrons: string[];
  title: (x: Ctx) => string;
  hook: (x: Ctx) => string;
  approach: { label: string; skill: "survival" | "investigation" | "perception" | "stealth" | "athletics" | "medicine" | "nature" | "insight"; text: string };
  clever?: { label: string; skill: "persuasion" | "deception" | "intimidation" | "medicine" | "nature" | "animalHandling"; dc: number; text: string };
  arrive: (x: Ctx) => string;
  victory: (x: Ctx) => string;
  aftermath: (x: Ctx) => string;
  extra?: Effect[];
  themes?: string[];
  /** only posted by the world (never drawn at random) */
  special?: boolean;
  /** a named leader among the foes */
  boss?: string;
}
interface Ctx { place: string; patron: string; foe: string; region: string }

const TEMPLATES: Record<ContractTemplate, TemplateDef> = {
  bounty: {
    faction: "watch", terrains: ["forest", "hills", "plains", "marsh", "mountains"], patrons: ["Captain Sabine Roe", "Sergeant Hale of the Watch"],
    title: (x) => `Bounty: ${x.foe} near ${x.place}`,
    hook: (x) => `"${x.foe} have been seen near ${x.place}. Clear them out. Pay on proof." — ${x.patron}`,
    approach: { label: "Track them to their lair", skill: "survival", text: "You find their trail and follow it to where they're holed up." },
    arrive: (x) => `${x.place}. Signs are everywhere: trampled ground, a dead fire, bones picked clean. Whatever the Watch wants dead is close.`,
    victory: () => "The last of them is down. You take proof for the Watch — an ugly business, but that's what bounties are.",
    aftermath: (x) => `${x.patron} counts the proof twice and pays in Watch silver.`,
  },
  escort: {
    faction: "guild", terrains: ["plains", "hills", "farmland"], patrons: ["Dorna Vell", "Master Callis the factor", "Widow Brenna's caravan"],
    title: (x) => `Escort the wagons to ${x.place}`,
    hook: (x) => `"Two wagons, one road, too many bandits. Guards wanted as far as ${x.place}." — ${x.patron}`,
    themes: ["bandits"],
    approach: { label: "Scout the road ahead of the wagons", skill: "perception", text: "You spot the ambush before it springs." },
    clever: { label: "Pay the road-toll the bandits are demanding (it's cheaper than blood)", skill: "persuasion", dc: 14, text: "The bandit chief takes a purse and a promise, and lets the wagons through." },
    arrive: (x) => `The wagons creak into ${x.place}. The road narrows between rocks — the kind of place you'd wait if you were a bandit.`,
    victory: () => "The bandits scatter into the hills. The wagons roll on, a little scratched.",
    aftermath: (x) => `${x.patron} pays you at journey's end and promises to remember your company.`,
  },
  relief: {
    faction: "temple", terrains: ["farmland", "plains", "hills", "marsh"], patrons: ["Brother Oswin", "Sister Ilse"],
    title: (x) => `Medicine for ${x.place}`,
    hook: (x) => `"Fever at ${x.place}, and the road's not safe for an old priest. Carry these herbs, and help if you can." — ${x.patron}`,
    approach: { label: "Tend the sick with the temple's herbs", skill: "medicine", text: "Your care breaks the worst of the fever." },
    clever: { label: "Find the source of the sickness", skill: "nature", dc: 13, text: "A dead thing in the well. You haul it out, and the fever has nowhere left to come from." },
    arrive: (x) => `${x.place} is quiet in the wrong way: shutters closed, a dog barking at nothing, someone coughing behind every door.`,
    victory: () => "The things that came out of the dark to prey on the sick are gone.",
    aftermath: (x) => `The villagers bless your names, and ${x.patron} lights a candle for your company.`,
    extra: [{ kind: "material", id: "herbs", qty: 1 }],
  },
  rescue: {
    faction: "watch", terrains: ["forest", "hills", "marsh", "mountains"], patrons: ["Captain Sabine Roe", "a frightened mother at the gate"],
    title: (x) => `Missing near ${x.place}`,
    hook: (x) => `"A shepherd's boy went looking for strays near ${x.place} three days ago. Bring him home." — ${x.patron}`,
    approach: { label: "Search for tracks", skill: "investigation", text: "Small boot-prints, then dragged heels. You follow them." },
    clever: { label: "Bargain for the boy's release", skill: "intimidation", dc: 15, text: "His captors decide he's not worth the trouble you promise them." },
    arrive: (x) => `${x.place}. A torn cap on a thornbush. Someone has been here, and recently.`,
    victory: () => "You find the boy tied up, scared, but alive.",
    aftermath: () => "You carry the boy home on your shoulders. His mother won't stop crying, and neither will half the Watch.",
  },
  salvage: {
    faction: "guild", terrains: ["hills", "marsh", "plains"], patrons: ["Hesk the smith", "Dorna Vell"], themes: ["shades", "dead", "bandits"],
    title: (x) => `Salvage: the ruins near ${x.place}`,
    hook: (x) => `"Old Valdren stonework near ${x.place}, full of good iron. Haul out what you can." — ${x.patron}`,
    approach: { label: "Pick a safe way through the rubble", skill: "athletics", text: "You find the solid beams and the safe footing." },
    arrive: (x) => `Broken walls rise out of the ground near ${x.place}, older than Emberfall. Something has made a home in them.`,
    victory: () => "The ruins are quiet now. You load up what the smiths will want.",
    aftermath: (x) => `${x.patron} pays for the haul and asks if there's more where that came from.`,
    extra: [{ kind: "material", id: "iron", qty: 2 }, { kind: "material", id: "timber", qty: 1 }],
  },
  goblinFavour: {
    faction: "goblins", terrains: ["forest", "hills"], when: (c) => standing(c, "goblins") >= 1, patrons: ["Gritch Two-Knives", "Snik"], themes: ["wolves", "spiders"],
    title: (x) => `A favour for the goblins near ${x.place}`,
    hook: (x) => `"Big teeth in our new tunnels near ${x.place}. Goblins pay. Goblins remember." — ${x.patron} (scratched on a board)`,
    approach: { label: "Hunt the beasts in the tunnels", skill: "stealth", text: "You creep up on their den unseen." },
    clever: { label: "Drive them off with fire and noise", skill: "animalHandling", dc: 14, text: "With torches and a lot of shouting, the beasts flee deeper into the hills." },
    arrive: (x) => `${x.patron} meets you near ${x.place}, bowing too low, and points a shaking finger at a dark hole in the hillside.`,
    victory: () => "The den is cleared. Goblins pour back into their tunnels, cheering in their high, rusty voices.",
    aftermath: (x) => `${x.patron} pays in strange coins and stranger promises.`,
  },
  weir: {
    faction: "river", terrains: ["marsh", "plains"], when: (c) => !!c.clocks?.flood || standing(c, "river") >= 1, patrons: ["Old Hobb the Ferryman", "the eel-wives of Greywater"], themes: ["dead"],
    title: (x) => `Clear the weir near ${x.place}`,
    hook: (x) => `"The weir near ${x.place} is choked, and what's choking it is moving. Clear it before the river rises." — ${x.patron}`,
    approach: { label: "Wade in and find the blockage", skill: "athletics", text: "You haul the rotten timber free — and find what was hiding under it." },
    arrive: (x) => `The weir near ${x.place} groans under a tangle of driftwood and worse. The water is very still.`,
    victory: () => "The drowned things are still again. The river runs freely through the weir.",
    aftermath: (x) => `${x.patron} thanks you in the river way: a song, a fish, and silver.`,
    extra: [{ kind: "clock", clock: "flood", amount: -1 }],
  },
  patrol: {
    faction: "hounds", terrains: ["mountains", "hills"], patrons: ["Captain Varro Kade", "Ilka Stormborn"], themes: ["goblins", "frost", "bandits"],
    title: (x) => `Patrol the heights near ${x.place}`,
    hook: (x) => `"We're spread thin. Walk the heights near ${x.place} and deal with whatever's there." — ${x.patron} of the Grey Hounds`,
    approach: { label: "Take the high ground", skill: "athletics", text: "You reach the ridge first and look down on them." },
    arrive: (x) => `Wind and stone near ${x.place}. Smoke rises from a gully below the ridge.`,
    victory: () => "The heights are clear. You leave a cairn so the Hounds know you came.",
    aftermath: (x) => `${x.patron} pays you Hound wages and calls you "pack" — almost.`,
  },
  rivals: {
    faction: "guild", terrains: ["plains", "hills", "farmland"], special: true, patrons: ["Dorna Vell"], themes: ["rivals"], boss: "Captain Vesna Crane",
    title: (x) => `Put the Ashen Banners in their place near ${x.place}`,
    hook: (x) => `"The Ashen Banners are 'protecting' my caravans near ${x.place} — for a third of the cargo. Show Vesna Crane this town has better blades." — ${x.patron}`,
    approach: { label: "Catch the Banners at their toll-camp", skill: "stealth", text: "You're among their tents before the sentries look up." },
    clever: { label: "Shame Vesna in front of her own company", skill: "intimidation", dc: 15, text: "Vesna Crane looks at her wavering sellswords, spits, and pulls them off the road. It costs her more than a beating would." },
    arrive: (x) => `A toll-camp straddles the road near ${x.place}, flying grey banners scorched black at the edges. Captain Vesna Crane is waiting with her arms folded.`,
    victory: () => "Vesna Crane yields, bleeding and furious. 'This isn't over,' she says. It is, for this season.",
    aftermath: (x) => `${x.patron} pays you, and makes sure every merchant in Emberfall hears who chased the Banners off the road.`,
    extra: [{ kind: "rival", amount: -3 }, { kind: "reputation", amount: 1 }],
  },
};

const FOE_NAMES: Record<string, string> = { rivals: "The Ashen Banners", wolves: "Wolves", spiders: "Giant spiders", bandits: "Bandits", goblins: "Goblin raiders", dead: "Walking dead", shades: "Barrow shades", frost: "Frost-wolves" };

function placeName(q: number, r: number, region: string, terrain: Terrain): string {
  const near = LANDMARKS.map((l) => ({ l, d: hexDistance(l, { q, r }) })).sort((a, b) => a.d - b.d)[0];
  if (near && near.d <= 2) return `${near.l.name}`;
  return `${TERRAIN_INFO[terrain].name === "Plains" ? "the open country" : `the ${TERRAIN_INFO[terrain].name.toLowerCase()}`} of ${region.replace(/^The /, "the ")}`;
}

/** Post a new contract for the campaign. */
export function postContract(c: CampaignState, rng: Rng, template?: ContractTemplate): Contract | undefined {
  const usable = (Object.keys(TEMPLATES) as ContractTemplate[]).filter((t) => !TEMPLATES[t].special && (TEMPLATES[t].when?.(c) ?? true) && standing(c, TEMPLATES[t].faction) > -2);
  const tpl = template ?? (usable.length ? rng.pick(usable) : undefined);
  if (!tpl) return undefined;
  const def = TEMPLATES[tpl];
  const taken = new Set((c.contracts ?? []).map((x) => `${x.q},${x.r}`));
  const spots = WORLD_TILES.filter((t) => def.terrains.includes(t.terrain) && !taken.has(`${t.q},${t.r}`) && hexDistance(t, TOWN_HEX) >= 3 && hexDistance(t, TOWN_HEX) <= 11);
  if (!spots.length) return undefined;
  const tile = rng.pick(spots);
  const dist = hexDistance(tile, TOWN_HEX);
  const progress = Math.floor(c.completedScenarios.filter((s) => !s.startsWith("ct_")).length / 3);
  // the company's progress sets the level; distant jobs are a little harder once you've some experience
  const level = Math.max(1, Math.min(5, 1 + progress + (progress > 0 && dist >= 8 ? 1 : 0)));
  const theme = rng.pick(def.themes ?? themesFor(tile.terrain, tile.region, c));
  const patron = rng.pick(def.patrons);
  const place = placeName(tile.q, tile.r, tile.region, tile.terrain);
  const x: Ctx = { place, patron, foe: FOE_NAMES[theme] ?? "Raiders", region: tile.region };
  const id = `${(c.id || "c").replace(/[^a-z0-9]/gi, "").slice(-5)}${c.week}${rng.int(1000, 9999)}${tpl.slice(0, 3)}`;
  const ct: Contract = {
    id, template: tpl, faction: def.faction, title: def.title(x).slice(0, 78), hook: def.hook(x).slice(0, 380), location: place[0].toUpperCase() + place.slice(1),
    q: tile.q, r: tile.r, level, gold: 20 + level * 25 + (tpl === "bounty" && standing(c, "watch") >= 2 ? 15 + level * 5 : 0),
    postedWeek: c.week, expiresWeek: c.week + 3, seed: rng.int(1, 2 ** 30), patron, theme,
  };
  c.contracts = [...(c.contracts ?? []), ct];
  registerContract(ct);
  if (!c.unlockedScenarios.includes(contractScenarioId(ct))) c.unlockedScenarios.push(contractScenarioId(ct));
  return ct;
}

/** Keep two or three contracts on the board: drop expired ones, post new ones. */
export function refreshContracts(c: CampaignState, rng: Rng): Contract[] {
  const posted: Contract[] = [];
  const expired = (c.contracts ?? []).filter((x) => x.expiresWeek < c.week);
  for (const x of expired) retireContract(c, x.id);
  const want = 3;
  for (let i = 0; (c.contracts ?? []).length < want && i < 6; i++) { const ct = postContract(c, rng); if (ct) posted.push(ct); }
  return posted;
}

/** Take a contract off the board (done, failed or expired); keep it around so old adventures still load. */
export function retireContract(c: CampaignState, id: string) {
  const ct = (c.contracts ?? []).find((x) => x.id === id || contractScenarioId(x) === id);
  if (!ct) return;
  c.contracts = (c.contracts ?? []).filter((x) => x !== ct);
  c.pastContracts = [...(c.pastContracts ?? []), ct].slice(-30);
  c.unlockedScenarios = c.unlockedScenarios.filter((s) => s !== contractScenarioId(ct));
}

export function registerContract(ct: Contract) { SCENARIOS[contractScenarioId(ct)] = contractScenario(ct); }
/** Put every campaign's contracts back into the scenario registry (after a restart). */
export function registerContracts(c: CampaignState) { for (const ct of [...(c.contracts ?? []), ...(c.pastContracts ?? [])]) registerContract(ct); }

/** Tuned with the contract simulation: a full party at the contract's level wins most fights, bloodied.
 *  Level-1 heroes are fragile, so the first contracts are gentler. */
export const CONTRACT_POWER = [1, 1.15, 1.55, 1.75, 1.85, 1.95];

const percent = (q: number, r: number): [number, number] => [(q / (WORLD_COLS - 1)) * 100, (r / (WORLD_ROWS - 1)) * 100];

/** Build the playable scenario for a contract (deterministic from the contract). */
export function contractScenario(ct: Contract): Scenario {
  const def = TEMPLATES[ct.template];
  const rng = new Rng(ct.seed);
  const tile = WORLD_TILES[ct.r * WORLD_COLS + ct.q];
  const x: Ctx = { place: ct.location, patron: ct.patron, foe: FOE_NAMES[ct.theme] ?? "Raiders", region: tile?.region ?? "" };
  const sk = buildSkirmish(ct.theme, [ct.level, ct.level, ct.level, ct.level], rng, 1.3, 5);
  const grunt = sk.monsters[0];
  const spots = spawnSpots(sk.map, sk.monsters.length);
  const monsters: { monsterId: string; at: [number, number]; name?: string }[] = sk.monsters.map((monsterId, i) => ({ monsterId, at: spots[i] }));
  if (def.boss && monsters.length) {
    const strongest = monsters.reduce((a, b) => ((MONSTERS[b.monsterId]?.xp ?? 0) > (MONSTERS[a.monsterId]?.xp ?? 0) ? b : a));
    strongest.name = def.boss;
  }
  const partyStart: [number, number][] = [[6, 4], [7, 4], [6, 5], [7, 5], [5, 4], [8, 4]];
  const dc = 10 + Math.min(5, ct.level);
  const reward: Effect[] = [{ kind: "standing", faction: ct.faction, amount: 1 }, { kind: "remember", npc: ct.patron, text: `The company did the job: ${ct.title}.`, disposition: 1 }, ...(def.extra ?? [])];
  const fight = (surprise?: "party" | "enemy"): SceneNode["encounter"] => ({
    id: surprise === "enemy" ? "strike" : "clash", name: sk.name, map: sk.map, partyStart, surprise, monsters,
    objective: "Finish the job.", scaling: { perExtraHero: grunt, perMissingHero: grunt }, power: CONTRACT_POWER[ct.level] ?? 1.6,
    onVictory: { text: def.victory(x), goto: "aftermath" },
    onDefeat: { text: "You're driven off, battered. The job will have to wait for someone else.", goto: "failed" },
  });
  const nodes: Record<string, SceneNode> = {
    arrive: {
      id: "arrive", title: ct.location, text: def.arrive(x),
      dmNotes: `A contract for ${FACTIONS[ct.faction].name}, posted by ${ct.patron}. Level ${ct.level}. Keep it grounded and quick: an approach, a fight or a clever way round it, and the payoff.`,
      npcs: [],
      improv: { maxGold: 5 + ct.level * 3, allowedItems: ["potionHealing", "rations", "torch", "rope"], maxDc: 15 },
      options: [
        { id: "approach", label: def.approach.label, check: { skill: def.approach.skill, dc, who: "best" },
          success: { text: def.approach.text, goto: "strike" },
          failure: { text: "It goes wrong. They know you're coming.", goto: "ambushed" } },
        ...(def.clever ? [{ id: "clever", label: def.clever.label, check: { skill: def.clever.skill, dc: def.clever.dc + Math.max(0, ct.level - 2), who: "best" as const },
          success: { text: def.clever.text, goto: "aftermath", effects: [{ kind: "xp" as const, amount: 50 * ct.level }] },
          failure: { text: "It doesn't work. Now they're angry.", goto: "ambushed" } }] : []),
        { id: "charge", label: "Go straight in", success: { text: "No more waiting. You go in.", goto: "clash" } },
      ],
    },
    strike: { id: "strike", title: "The Upper Hand", text: "You've caught them unready.", options: [], encounter: fight("enemy") },
    ambushed: { id: "ambushed", title: "Caught Out", text: "They're on you before you're ready.", options: [], encounter: fight("party") },
    clash: { id: "clash", title: "The Fight", text: "Steel out. Here they come.", options: [], encounter: fight() },
    aftermath: {
      id: "aftermath", title: "Job Done", text: "The work is done. There may be more here worth finding before you head home.",
      improv: { maxGold: 5 + ct.level * 4, allowedItems: ["potionHealing", "rations"], maxDc: 14 },
      options: [
        { id: "search", label: "Search the area before you leave", check: { skill: "investigation", dc: dc - 1, who: "best" },
          success: { text: "Tucked away where no one would look: something worth the trip.", goto: "paid", effects: [{ kind: "gold", amount: 5 + ct.level * 8 }] },
          failure: { text: "Nothing but mud and old bones.", goto: "paid" } },
        { id: "home", label: "Head home and collect the pay", success: { text: "Nothing more to do here.", goto: "paid" } },
      ],
    },
    paid: { id: "paid", title: "Paid in Full", text: def.aftermath(x), options: [], end: "success" },
    failed: { id: "failed", title: "A Hard Lesson", text: "You make it home, bloodied and empty-handed.", options: [], end: "failure" },
  };
  return {
    id: contractScenarioId(ct), name: ct.title, hook: ct.hook,
    summary: `${FACTIONS[ct.faction].name} want this done. ${ct.patron} pays ${ct.gold} gp. Posted week ${ct.postedWeek}; off the board after week ${ct.expiresWeek}.`,
    location: ct.location, recommendedLevel: [ct.level, Math.min(5, ct.level + 1)], arc: "Contracts", mapPosition: percent(ct.q, ct.r),
    start: "arrive", rewards: { xp: 60 * ct.level, gold: ct.gold, effects: reward, unlocks: [] }, nodes,
  } as Scenario;
}
