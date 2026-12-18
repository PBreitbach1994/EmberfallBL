// Arc 3: The Greywater Compact (levels 2-5).
// Valdren's first kings made a compact with the spirit of the Greywater: water for the fields, and every
// midsummer a gift — first fruits, a song, a silver coin from every boat. Thirty years ago the Copper Road
// merchants stopped paying the boat-silver, and the town forgot. The river has not forgotten.
// It opens when Old Hobb the ferryman goes missing (a story hook in the living world) and ends with the
// flood: renew the Compact, bind the river with the temple's rite, or fight Mother Greywater herself.
// Maps: '#' wall, '.' floor, ':' difficult, '~' water, 'O' pit, '+' door, '%' cover. Coordinates are [x, y].
import type { Scenario } from "../types.js";

const ARC = "The Greywater Compact";

// ---------------------------------------------------------------------------------------------
// 1. The Ferryman's Toll (levels 2-3)

const RIVER_MAP = [
  "################",
  "#..:~~~~~~~~~~.#",
  "#..:~~~~.....~~#",
  "#..::~~~.....~~#",
  "#...:~~~.....~~#",
  "#...::~~.....~~#",
  "#....:~~~~~~~~~#",
  "#....::~~~~~~::#",
  "#.....::::::::.#",
  "################",
];
const WEIR_MAP = [
  "################",
  "#~~~~~~~~~~~~~~#",
  "#~~~%%%%%%%%~~~#",
  "#..:........:..#",
  "#..............#",
  "#....%....%....#",
  "#..............#",
  "#:............:#",
  "################",
];

export const ferryToll: Scenario = {
  id: "ferryToll",
  name: "The Ferryman's Toll",
  hook: "\"Hobb's gone. Ferry came back across the Greywater empty, rope chewed through. The river folk say she took him for the toll. What toll?\" — Marrow, eel-wife of the Greywater",
  summary: "Old Hobb the ferryman has vanished and his ferry drifts empty. The river folk whisper about a toll nobody has paid in thirty years — and the Greywater is rising out of season.",
  location: "Greywater Ferry",
  recommendedLevel: [2, 3],
  arc: ARC,
  mapPosition: [63, 62],
  start: "landing",
  rewards: {
    xp: 300, gold: 50,
    effects: [{ kind: "standing", faction: "river", amount: 1 }, { kind: "remember", npc: "Old Hobb the Ferryman", text: "The company pulled him out of the river's grip.", disposition: 3 }, { kind: "clock", clock: "flood", amount: 1 }],
    unlocks: ["sunkenAbbey"],
  },
  nodes: {
    landing: {
      id: "landing",
      title: "The Empty Ferry",
      text: "The ferry knocks against the landing, empty, its tow-rope frayed to a brush. Eel-traps hang from every post, and a knot of river folk watch you from under their hoods. The Greywater is high — far too high for the season — and very quiet. A broad woman with scaled forearms steps forward: Marrow, who speaks for the eel-wives.",
      dmNotes: "Hobb was taken by the drowned to be 'the toll' — the river spirit is collecting what she's owed. He's alive, tangled in the old weir on the far bank. Marrow knows the old midsummer gift stopped when the merchants refused the boat-silver; she's ashamed the river folk let it lapse too.",
      npcs: [
        { id: "marrow", name: "Marrow", role: "Eel-wife, speaker for the river folk", personality: "Blunt, superstitious, protective of her people; ashamed of an old failing.", voice: "Low and slow, like the river; never says the spirit's name aloud.", attitude: "indifferent", secrets: ["The river folk stopped making the midsummer gift too, once the merchants did."] },
      ],
      improv: { maxGold: 10, allowedItems: ["rations", "rope", "torch"], maxDc: 15 },
      options: [
        { id: "rope", label: "Examine the frayed tow-rope", check: { skill: "investigation", dc: 12, who: "best" },
          success: { text: "Not cut — chewed. By something with a great many small teeth, and dragged downstream. Toward the old weir on the far bank.", effects: [{ kind: "flag", flag: "hobbAtWeir" }] },
          failure: { text: "A rope, frayed. Could be anything. The river isn't telling." } },
        { id: "marrow", label: "Ask Marrow what 'the toll' means", check: { skill: "insight", dc: 13, who: "best" },
          success: { text: "Marrow looks away. 'Midsummer. A gift for her: first fruits, a song, a silver coin from every boat. The merchants stopped paying thirty years back. Then… so did we.' Her voice drops. 'She's collecting.'", effects: [{ kind: "flag", flag: "knowsCompact" }, { kind: "remember", npc: "Marrow", text: "She told the company the shame of the river folk.", disposition: 1 }] },
          failure: { text: "'Old talk,' Marrow says, and won't say more." } },
        { id: "song", label: "Sing an old river song to the water", hidden: true, check: { skill: "performance", dc: 13, who: "best" },
          success: { text: "The river folk fall silent, then one by one join in. When the song ends the water ripples, once, like a sigh. Marrow stares at you. 'She heard that.'", effects: [{ kind: "flag", flag: "sangToRiver" }, { kind: "standing", faction: "river", amount: 1 }] },
          failure: { text: "Your voice cracks. Somebody laughs. The river doesn't care." } },
        { id: "cross", label: "Take the ferry across to the far bank", success: { text: "You haul on the old guide-rope. Halfway across, the water begins to boil.", goto: "crossing" } },
      ],
    },
    crossing: {
      id: "crossing",
      title: "Midstream",
      text: "Halfway across, grey shapes rise around the ferry — drowned men with weed in their hair, and beneath them something long and grey that wraps the hull.",
      options: [],
      encounter: {
        id: "midstream", name: "Midstream", map: RIVER_MAP, partyStart: [[9, 3], [10, 3], [11, 3], [9, 4], [10, 4], [11, 4]],
        monsters: [{ monsterId: "greywaterEel", at: [4, 4] }, { monsterId: "drowned", at: [3, 2] }, { monsterId: "drowned", at: [6, 7] }],
        objective: "Survive the crossing.", scaling: { perExtraHero: "drowned", perMissingHero: "drowned" },
        onVictory: { text: "The eel sinks in a slick of black blood, and the drowned slide back under. The ferry grinds onto the far bank.", goto: "weir" },
        onDefeat: { text: "You're dragged, half-drowned, back to the near bank by the river folk.", goto: "failedCrossing" },
      },
    },
    weir: {
      id: "weir",
      title: "The Old Weir",
      text: "Downstream on the far bank, the old Valdren weir is a dam of drowned timber and bones. Tangled in it, up to his chin in the current, is Old Hobb — alive, blue-lipped, and surrounded by drowned men who stand in the water and simply watch him, as if waiting for something.",
      improv: { maxGold: 10, allowedItems: ["potionHealing", "rope"], maxDc: 15 },
      npcs: [{ id: "hobb", name: "Old Hobb the Ferryman", role: "The missing ferryman", personality: "Wry, stubborn, ninety years old by his own count.", voice: "Cracked, cheerful even now.", attitude: "friendly" }],
      options: [
        { id: "free", label: "Wade in and cut Hobb free", check: { skill: "athletics", dc: 13, who: "best" },
          success: { text: "You haul Hobb out of the timber. The drowned turn their heads to follow you — and then sink, slowly, as if disappointed.", goto: "compact" },
          failure: { text: "The current takes your legs. The drowned close in.", goto: "weirFight" } },
        { id: "offer", label: "Throw a silver coin into the river for Hobb's toll", requires: { flag: "knowsCompact" }, check: { skill: "persuasion", dc: 12, who: "best" },
          success: { text: "The coin turns as it sinks. The drowned bow, very slightly, and let Hobb go. The river takes its silver.", goto: "compact", effects: [{ kind: "gold", amount: -5 }, { kind: "flag", flag: "paidToll" }, { kind: "standing", faction: "river", amount: 1 }] },
          failure: { text: "The coin sinks. Nothing happens. Then the drowned start wading toward you.", goto: "weirFight" } },
        { id: "fight", label: "Clear the drowned off the weir", success: { text: "Steel out. You go in.", goto: "weirFight" } },
      ],
    },
    weirFight: {
      id: "weirFight",
      title: "The Drowned Watch",
      text: "The drowned turn from Hobb toward you.",
      options: [],
      encounter: {
        id: "weirFight", name: "The Drowned Watch", map: WEIR_MAP, partyStart: [[6, 6], [7, 6], [8, 6], [9, 6], [5, 6], [10, 6]],
        monsters: [{ monsterId: "drowned", at: [3, 3] }, { monsterId: "drowned", at: [12, 3] }, { monsterId: "drowned", at: [7, 3] }],
        objective: "Free Hobb.", scaling: { perExtraHero: "drowned", perMissingHero: "drowned" },
        onVictory: { text: "The last of them sinks. You drag Hobb out onto the bank, coughing up half the Greywater.", goto: "compact" },
        onDefeat: { text: "You're driven back. Hobb is lost to the river — for now.", goto: "failedCrossing" },
      },
    },
    compact: {
      id: "compact",
      title: "What the River Is Owed",
      text: "Wrapped in your cloaks by a fire, Hobb tells you the whole of it: the Compact of the Greywater, made by Valdren's first kings. Water for the fields, and every midsummer a gift. 'The terms were cut in stone, in the abbey of Saint Wendreth out in the Mirelands. Half-drowned now, that place. If anybody means to make this right, they'll want that stone.' He grins at you with three teeth. 'And I'll want my ferry back.'",
      options: [
        { id: "home", label: "Bring Hobb home to his ferry", success: { text: "The river folk cheer Hobb home. Marrow presses something into your hands: a river-pearl, and a promise.", goto: "done", effects: [{ kind: "item", itemId: "potionHealing", qty: 1 }] } },
      ],
    },
    done: { id: "done", title: "Back Across", text: "Hobb takes his ferry back across the Greywater, singing badly. The water is still too high.", options: [], end: "success" },
    failedCrossing: { id: "failedCrossing", title: "The River Wins", text: "You make it back to the near bank, beaten. The river folk mutter that she'll take more than Hobb before midsummer.", options: [], end: "failure" },
  },
};

// ---------------------------------------------------------------------------------------------
// 2. The Sunken Abbey (levels 3-4)

const ABBEY_MAP = [
  "################",
  "#~~.%......%.~~#",
  "#~............~#",
  "#..##......##..#",
  "#..............#",
  "#..##..::..##..#",
  "#......::......#",
  "#~............~#",
  "#~~..........~~#",
  "################",
];

export const sunkenAbbey: Scenario = {
  id: "sunkenAbbey",
  name: "The Sunken Abbey",
  hook: "\"The Compact's cut in stone in Saint Wendreth's abbey, out past the drowned mill. Bring it back and we'll know what's owed.\" — Old Hobb",
  summary: "The tablet of the Greywater Compact lies in the half-drowned Abbey of Saint Wendreth in the Mirelands. Its drowned monks still keep their vigil — and something older has made the abbey its home.",
  location: "The Abbey of Saint Wendreth, in the Mirelands",
  recommendedLevel: [3, 4],
  arc: ARC,
  mapPosition: [20, 86],
  start: "bog",
  requires: { scenarios: ["ferryToll"] },
  rewards: { xp: 450, gold: 70, effects: [{ kind: "material", id: "relic", qty: 1 }], unlocks: ["riversDue"] },
  nodes: {
    bog: {
      id: "bog",
      title: "The Bog Road",
      text: "The Mirelands swallow the old causeway in places, and lights move out over the water where no one carries a lantern. Somewhere ahead, a bell tolls under the water.",
      improv: { maxGold: 5, allowedItems: ["rations", "torch", "rope"], maxDc: 15 },
      options: [
        { id: "guide", label: "Pick a safe path through the bog", check: { skill: "survival", dc: 13, who: "best" },
          success: { text: "You keep to the drowned causeway's spine and arrive dry-footed at the abbey's broken gate.", goto: "nave" },
          failure: { text: "The bog takes a boot, then a leg. You arrive soaked, chilled and stinking of marsh-gas.", goto: "nave", effects: [{ kind: "damage", dice: "2d6", type: "poison", who: "all" }] } },
        { id: "lights", label: "Study the lights over the water", check: { skill: "nature", dc: 14, who: "best" },
          success: { text: "Marsh-gas — and something guiding it. The lights lead travellers into the deep water, not to the abbey. You go the other way, and find the true path.", goto: "nave", effects: [{ kind: "flag", flag: "sawHagLights" }] },
          failure: { text: "You follow the lights a little way. Then a little further. Then you're thigh-deep and something brushes your leg.", goto: "nave", effects: [{ kind: "damage", dice: "1d8", type: "cold", who: "all" }] } },
      ],
    },
    nave: {
      id: "nave",
      title: "The Drowned Nave",
      text: "Half the abbey stands in black water. In the nave, drowned monks in rotted habits kneel in rows in the flood, heads bowed, as if still at prayer. At the far end, steps rise out of the water to the chapter house — and the tablet.",
      dmNotes: "The monks are drowned ones; they only rise if disturbed. A group Stealth check lets the party pass. The Mire Hag, Grandmother Sedge, has claimed the tablet and waits in the chapter house.",
      improv: { maxGold: 10, allowedItems: ["potionHealing"], maxDc: 15 },
      options: [
        { id: "sneak", label: "Slip past the kneeling monks", check: { skill: "stealth", dc: 13, who: "group" },
          success: { text: "Not one of them stirs. You climb the steps to the chapter house.", goto: "sedge" },
          failure: { text: "A sword-scabbard knocks a pew. Every head comes up at once.", goto: "monks" } },
        { id: "pray", label: "Kneel and pray with the dead monks", hidden: true, check: { skill: "religion", dc: 14, who: "best" },
          success: { text: "You speak the old dawn-prayer. Slowly, the monks lie down in the water, one after another, and are still at last.", goto: "sedge", effects: [{ kind: "standing", faction: "temple", amount: 1 }, { kind: "flag", flag: "monksAtRest" }] },
          failure: { text: "The words come out wrong. The monks rise.", goto: "monks" } },
        { id: "fight", label: "Put the dead monks down", success: { text: "You wade in.", goto: "monks" } },
      ],
    },
    monks: {
      id: "monks",
      title: "The Vigil Breaks",
      text: "The drowned monks rise from the water.",
      options: [],
      encounter: {
        id: "monks", name: "The Drowned Vigil", map: ABBEY_MAP, partyStart: [[6, 8], [7, 8], [8, 8], [9, 8], [5, 7], [10, 7]],
        monsters: [{ monsterId: "drowned", at: [3, 2], name: "Drowned Monk" }, { monsterId: "drowned", at: [12, 2], name: "Drowned Monk" }, { monsterId: "drowned", at: [7, 4], name: "Drowned Prior" }, { monsterId: "greywaterEel", at: [2, 7] }],
        objective: "Reach the chapter house.", scaling: { perExtraHero: "drowned", perMissingHero: "drowned" },
        onVictory: { text: "The monks sink back into the flood. The way to the chapter house is clear.", goto: "sedge" },
        onDefeat: { text: "You're driven out of the abbey and back into the bog.", goto: "lost" },
      },
    },
    sedge: {
      id: "sedge",
      title: "Grandmother Sedge",
      text: "In the chapter house a crone with weed for hair sits on the tablet like a broody hen, picking her teeth with a monk's finger-bone. 'The Compact,' she croaks. 'I keep it now. Keeper's fee, dearies. Everything has its price on the river.'",
      dmNotes: "Grandmother Sedge, a mire hag. She'll trade the tablet for a memory (each hero forgets something dear — narrative), for silver, or be tricked. She fights if threatened. She is honest about bargains — hags keep their word, terribly.",
      npcs: [{ id: "sedge", name: "Grandmother Sedge", role: "A mire hag, keeper of the river's bargains", personality: "Greedy, gleeful, strictly honest about bargains.", voice: "A wet cackle; calls everyone 'dearie'.", attitude: "indifferent", secrets: ["She drowned Saint Wendreth's abbey herself, a century ago, when the monks cheated her."] }],
      improv: { maxGold: 20, allowedItems: [], maxDc: 16 },
      options: [
        { id: "memory", label: "Pay with a memory (each of you forgets something dear)", success: { text: "Sedge leans close and breathes in. Something leaves you — a face, a song, the smell of home. You'll never know what. She slides the tablet across the floor, licking her lips.", goto: "tablet", effects: [{ kind: "flag", flag: "paidSedgeMemory" }, { kind: "xp", amount: 100 }] } },
        { id: "silver", label: "Pay her in silver (100 gp)", requires: { gold: 100 }, success: { text: "Sedge counts every coin twice, biting each one. Then she shoves the tablet at you with her foot.", goto: "tablet", effects: [{ kind: "gold", amount: -100 }] } },
        { id: "trick", label: "Trick her into giving it up", check: { skill: "deception", dc: 15, who: "best" },
          success: { text: "You convince her the tablet is cursed, and she was the one it was always meant to curse. She throws it at you, spitting. A hag's bargain is a hag's bargain — even a bad one.", goto: "tablet", effects: [{ kind: "remember", npc: "Grandmother Sedge", text: "The company tricked her. Hags never forget.", disposition: -4 }] },
          failure: { text: "Sedge's eyes go flat and black. 'Liar,' she says, and rises.", goto: "hagFight" } },
        { id: "fight", label: "Take it from her by force", success: { text: "She laughs like a drain, and the water rises.", goto: "hagFight" } },
      ],
    },
    hagFight: {
      id: "hagFight",
      title: "The Hag's Price",
      text: "Grandmother Sedge rises, taller than she should be.",
      options: [],
      encounter: {
        id: "hag", name: "Grandmother Sedge", map: ABBEY_MAP, partyStart: [[6, 8], [7, 8], [8, 8], [9, 8], [5, 7], [10, 7]],
        monsters: [{ monsterId: "mireHag", at: [7, 2], name: "Grandmother Sedge" }, { monsterId: "drowned", at: [3, 4] }, { monsterId: "drowned", at: [12, 4] }],
        objective: "Take the tablet.", scaling: { perExtraHero: "drowned", perMissingHero: "drowned" },
        onVictory: { text: "Sedge dissolves into a puddle of bog-water and laughter. The tablet is yours.", goto: "tablet", effects: [{ kind: "gold", amount: 40 }] },
        onDefeat: { text: "Sedge flings you out into the bog. 'Come back with my fee, dearies!'", goto: "lost" },
      },
    },
    tablet: {
      id: "tablet",
      title: "The Compact of the Greywater",
      text: "The tablet is heavy grey slate, the old Valdren letters still sharp: WATER FOR THE FIELDS. AT MIDSUMMER, A GIFT: FIRST FRUITS, A SONG, A COIN FROM EVERY BOAT. KEEP THE COMPACT AND THE RIVER KEEPS YOU. Below, smaller, newer and cruder: a rite of binding, scratched by some long-dead abbot who wanted the river chained instead. Who should have this stone?",
      options: [
        { id: "river", label: "Give it to the river folk, to renew the Compact", success: { text: "Marrow takes the tablet with shaking hands. 'We'll keep it this time. All of us.' The river folk will remember who brought it home.", goto: "done", effects: [{ kind: "flag", flag: "compactToRiver" }, { kind: "standing", faction: "river", amount: 2 }, { kind: "clock", clock: "flood", amount: -1 }] } },
        { id: "temple", label: "Give it to Brother Oswin, for the rite of binding", success: { text: "Brother Oswin studies the abbot's scratched rite late into the night. 'It could be done,' he says at last. 'God forgive us, it could be done.'", goto: "done", effects: [{ kind: "flag", flag: "compactToTemple" }, { kind: "standing", faction: "temple", amount: 1 }, { kind: "standing", faction: "river", amount: -1 }] } },
        { id: "guild", label: "Sell it to the Copper Road merchants", success: { text: "Dorna Vell pays well for a stone that proves the merchants owe thirty years of boat-silver — so it can disappear. The river folk hear about it by nightfall.", goto: "done", effects: [{ kind: "flag", flag: "compactSold" }, { kind: "gold", amount: 120 }, { kind: "standing", faction: "guild", amount: 1 }, { kind: "standing", faction: "river", amount: -2 }, { kind: "clock", clock: "flood", amount: 1 }] } },
      ],
    },
    done: { id: "done", title: "Out of the Mire", text: "You leave the abbey to the bog and the bell. Behind you, the Greywater keeps rising.", options: [], end: "success" },
    lost: { id: "lost", title: "The Mire Keeps It", text: "You stagger home through the bog without the tablet. The river is still rising.", options: [], end: "failure" },
  },
};

// ---------------------------------------------------------------------------------------------
// 3. The River's Due (levels 4-5)

const SPRING_MAP = [
  "################",
  "#~~~~~~~~~~~~~~#",
  "#~~~~~~~~~~~~~~#",
  "#~~~..:..:..~~~#",
  "#~~....%%....~~#",
  "#~.....::.....~#",
  "#..%........%..#",
  "#..............#",
  "#:............:#",
  "################",
];

export const riversDue: Scenario = {
  id: "riversDue",
  name: "The River's Due",
  hook: "\"The Greywater's over the south fields and still rising. If anybody's going to the spring to settle this, it's now.\" — Captain Sabine Roe",
  summary: "The Greywater floods the Marches. At its spring below the peaks, Mother Greywater has risen to collect thirty years of what she's owed. Renew the old Compact, bind her with the temple's rite — or face the river itself.",
  location: "The Springs of the Greywater",
  recommendedLevel: [4, 5],
  arc: ARC,
  mapPosition: [90, 34],
  start: "flood",
  requires: { scenarios: ["sunkenAbbey"] },
  rewards: { xp: 700, gold: 120, effects: [{ kind: "prosperity", amount: 1 }, { kind: "reputation", amount: 1 }], unlocks: [] },
  nodes: {
    flood: {
      id: "flood",
      title: "The Flooded Fields",
      text: "The road to the springs runs through drowned farmland. On a half-sunk barn roof, a family waves torn sheets at you. The water is still rising.",
      improv: { maxGold: 10, allowedItems: ["rope", "rations"], maxDc: 16 },
      options: [
        { id: "rescue", label: "Get the family off the roof", check: { skill: "athletics", dc: 14, who: "group" },
          success: { text: "Ropes, a borrowed door for a raft, and a great deal of swearing. The family reaches high ground, and they'll tell everyone in Emberfall what you did.", goto: "spring", effects: [{ kind: "reputation", amount: 1 }, { kind: "standing", faction: "watch", amount: 1 }] },
          failure: { text: "You get them off — barely, and at a cost. The current batters you all.", goto: "spring", effects: [{ kind: "damage", dice: "2d6", type: "bludgeoning", who: "all" }] } },
        { id: "press", label: "There's no time — press on to the springs", success: { text: "You leave them to the river folk's boats and hurry on. You hope the boats come.", goto: "spring" } },
      ],
    },
    spring: {
      id: "spring",
      title: "Mother Greywater",
      text: "At the springs the water stands up out of the pool like a woman made of river: tall, grey, crowned with weed, eyes like drowned moons. Her voice is every stream you have ever heard. 'THIRTY YEARS,' she says. 'NO FRUITS. NO SONG. NO SILVER. I KEPT MY WORD. WHO KEEPS YOURS?'",
      dmNotes: "Mother Greywater is not evil — she's owed. Renewing the Compact needs a gift (song or silver) and honest words. The binding rite needs the temple to have the tablet (flag compactToTemple) and a Religion check. Or the party can fight her. Her answer depends on how they treated the river folk.",
      npcs: [{ id: "mother", name: "Mother Greywater", role: "The spirit of the Greywater", personality: "Ancient, proud, grieving; keeps bargains to the letter.", voice: "Many voices at once, like rain on water.", attitude: "hostile", secrets: ["She would rather be thanked than paid."] }],
      improv: { maxGold: 0, allowedItems: [], maxDc: 18 },
      options: [
        { id: "renew", label: "Renew the Compact: a song, silver, and a promise", requires: { gold: 50 }, check: { skill: "persuasion", dc: 15, who: "best" },
          success: { text: "You pay the silver into the spring and sing, badly, the song the river folk taught you, and promise that Emberfall will keep the midsummer gift. Mother Greywater is silent a long time. Then she bows her great grey head, and sinks, and the flood sighs back toward its banks.", goto: "renewed", effects: [{ kind: "gold", amount: -50 }] },
          failure: { text: "'WORDS,' she says, and the water rises around your knees. 'I HAVE HAD WORDS BEFORE.'", goto: "battle" } },
        { id: "bind", label: "Speak Brother Oswin's rite of binding", requires: { flag: "compactToTemple" }, check: { skill: "religion", dc: 15, who: "best" },
          success: { text: "The abbot's rite catches her like a net. Mother Greywater screams with the sound of a weir breaking and shrinks, and shrinks, until she is a pool, and the pool is only water. The flood drains away. The river is quiet — too quiet.", goto: "bound" },
          failure: { text: "The rite falters on your tongue. She rises in fury.", goto: "battle" } },
        { id: "fight", label: "Stand and fight the river", success: { text: "She comes for you like a flood.", goto: "battle" } },
      ],
    },
    battle: {
      id: "battle",
      title: "The River Rises",
      text: "Mother Greywater surges out of the spring.",
      options: [],
      encounter: {
        id: "mother", name: "Mother Greywater", map: SPRING_MAP, partyStart: [[6, 7], [7, 7], [8, 7], [9, 7], [5, 8], [10, 8]],
        monsters: [{ monsterId: "motherGreywater", at: [7, 3] }, { monsterId: "drowned", at: [3, 5] }, { monsterId: "drowned", at: [12, 5] }],
        objective: "Break the river's fury.", scaling: { perExtraHero: "drowned", perMissingHero: "drowned" },
        onVictory: { text: "Mother Greywater breaks apart like a wave on rock, and is gone. The flood drains away over days. The river runs on, without a spirit in it.", goto: "slain" },
        onDefeat: { text: "The river throws you out of the springs half-drowned. The flood goes on.", goto: "swept" },
      },
    },
    renewed: { id: "renewed", title: "The Compact Kept", text: "By midsummer, Emberfall has a new festival: first fruits, a song, a coin from every boat. The river folk light lanterns for your company on the water.", onEnter: [{ kind: "standing", faction: "river", amount: 2 }, { kind: "remember", npc: "Mother Greywater", text: "The company renewed the Compact and kept their word.", disposition: 4 }, { kind: "flag", flag: "c:compactRenewed" }], options: [], end: "success" },
    bound: { id: "bound", title: "The River Bound", text: "The Greywater is tame now: no floods, no gifts owed — and no eels, no songs on the water, and a strange flat silence where the river's voice used to be. Brother Oswin is praised in the temple. Marrow won't look at you.", onEnter: [{ kind: "standing", faction: "temple", amount: 2 }, { kind: "standing", faction: "river", amount: -2 }, { kind: "flag", flag: "c:riverBound" }], options: [], end: "success" },
    slain: { id: "slain", title: "A River Without a Spirit", text: "The merchants celebrate: no more owed. The river folk hold a wake on the water for three nights.", onEnter: [{ kind: "standing", faction: "guild", amount: 1 }, { kind: "standing", faction: "river", amount: -1 }, { kind: "flag", flag: "c:riverSlain" }], options: [], end: "success" },
    swept: { id: "swept", title: "Swept Away", text: "The flood keeps its grip on the Marches.", options: [], end: "failure" },
  },
};

export const ARC3_SCENARIOS: Record<string, Scenario> = { ferryToll, sunkenAbbey, riversDue };
