// The Emberfall Marches as a hex map. Deterministic (the same every time, on server and browser), so the
// web can draw it and the trek rules (Phase 2) can walk it. Geography follows the campaign's lore:
// the Frostbound Peaks to the north, the Ashwood to the west, the Greywater river running north-east to
// south, the Barrow Hills in the south-east, the Mirelands in the south-west and Emberfall in the middle.
import type { Effect } from "./types.js";

export type Terrain = "plains" | "farmland" | "forest" | "hills" | "mountains" | "marsh" | "water";

export interface HexTile { q: number; r: number; terrain: Terrain; region: string; river?: boolean; road?: boolean }
export interface Landmark { id: string; name: string; q: number; r: number; kind: "ruin" | "shrine" | "camp" | "crossing" | "tower" | "stones"; description: string; found: string; reward: Effect[] }

export const WORLD_COLS = 30;
export const WORLD_ROWS = 20;

export const TERRAIN_INFO: Record<Terrain, { name: string; travelDays: number; color: string; description: string }> = {
  plains: { name: "Plains", travelDays: 0.5, color: "#c9b77f", description: "Open grassland. Easy going." },
  farmland: { name: "Farmland", travelDays: 0.5, color: "#d3c27c", description: "Fields and hedgerows around Emberfall." },
  forest: { name: "Forest", travelDays: 1, color: "#5f7a45", description: "The Ashwood: old trees, older paths." },
  hills: { name: "Hills", travelDays: 1, color: "#a58a5c", description: "Rolling barrow-hills and broken ground." },
  mountains: { name: "Mountains", travelDays: 2, color: "#8c8072", description: "The Frostbound Peaks. Cold and steep." },
  marsh: { name: "Marsh", travelDays: 1.5, color: "#7d8a5a", description: "Reeds, sinkholes and biting flies." },
  water: { name: "Lake", travelDays: 99, color: "#6f97b3", description: "Deep water. Find a crossing." },
};

/** Deterministic 0..1 noise for a cell. */
function noise(q: number, r: number, salt = 0): number {
  let h = (q * 374761393 + r * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Percent position (as in Scenario.mapPosition) → hex column/row. */
export function hexFromPercent(p: [number, number]): { q: number; r: number } {
  return { q: Math.max(0, Math.min(WORLD_COLS - 1, Math.round((p[0] / 100) * (WORLD_COLS - 1)))), r: Math.max(0, Math.min(WORLD_ROWS - 1, Math.round((p[1] / 100) * (WORLD_ROWS - 1)))) };
}

/** Odd-row offset coordinates → cube, for distances and lines. */
function toCube(q: number, r: number) { const x = q - (r - (r & 1)) / 2; return { x, z: r, y: -x - r }; }
function fromCube(c: { x: number; z: number }) { return { q: c.x + (c.z - (c.z & 1)) / 2, r: c.z }; }
export function hexDistance(a: { q: number; r: number }, b: { q: number; r: number }): number {
  const A = toCube(a.q, a.r), B = toCube(b.q, b.r);
  return Math.max(Math.abs(A.x - B.x), Math.abs(A.y - B.y), Math.abs(A.z - B.z));
}
export function hexNeighbors(q: number, r: number): { q: number; r: number }[] {
  const odd = r & 1;
  const d = odd ? [[1, 0], [-1, 0], [0, -1], [1, -1], [0, 1], [1, 1]] : [[1, 0], [-1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]];
  return d.map(([dq, dr]) => ({ q: q + dq, r: r + dr })).filter((h) => h.q >= 0 && h.r >= 0 && h.q < WORLD_COLS && h.r < WORLD_ROWS);
}
export function hexLine(a: { q: number; r: number }, b: { q: number; r: number }): { q: number; r: number }[] {
  const n = hexDistance(a, b);
  const A = toCube(a.q, a.r), B = toCube(b.q, b.r);
  const out: { q: number; r: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const t = n === 0 ? 0 : i / n;
    let x = A.x + (B.x - A.x) * t + 1e-6, y = A.y + (B.y - A.y) * t + 1e-6, z = A.z + (B.z - A.z) * t - 2e-6;
    let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
    const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
    if (dx > dy && dx > dz) rx = -ry - rz; else if (dy > dz) ry = -rx - rz; else rz = -rx - ry;
    void ry;
    out.push(fromCube({ x: rx, z: rz }));
  }
  return out;
}

export const TOWN_HEX = hexFromPercent([50, 52]);

// The Greywater: from the peaks in the north-east down to the south edge.
const RIVER_POINTS: [number, number][] = [[98, 30], [82, 38], [68, 46], [60, 58], [55, 70], [50, 82], [42, 100]];

export const LANDMARKS: Landmark[] = [
  { id: "oldKeep", name: "The Old Keep", ...hexFromPercent([84, 47]), kind: "ruin", description: "The black keep of Valdren's last king. The fog comes from here.",
    found: "Through the fog the Old Keep rises, black and roofless. Something in the gatehouse still keeps watch; the party marks the way and leaves before it notices them.", reward: [{ kind: "xp", amount: 60 }, { kind: "flag", flag: "sawOldKeep" }] },
  { id: "watchtower", name: "Broken Watchtower", ...hexFromPercent([30, 15]), kind: "tower", description: "A toppled signal tower on the old north road.",
    found: "A signal tower lies broken across the old north road. In its rubble: a soldier's strongbox, rusted shut, and a view of half the Marches.", reward: [{ kind: "xp", amount: 40 }, { kind: "gold", amount: 25 }] },
  { id: "stones", name: "The Nine Stones", ...hexFromPercent([12, 64]), kind: "stones", description: "A ring of standing stones the Ashwood will not grow over.",
    found: "Nine grey stones stand in a clearing the forest will not touch. Resting a hand on the tallest, each of you feels old warmth, like a hearth remembered.", reward: [{ kind: "xp", amount: 50 }, { kind: "heal", dice: "2d8", who: "all" }, { kind: "flag", flag: "touchedNineStones" }] },
  { id: "ferry", name: "Greywater Ferry", ...hexFromPercent([61, 60]), kind: "crossing", description: "A rope ferry, and the only safe crossing for miles.",
    found: "Old Hobb's rope ferry creaks across the Greywater. He takes you over for a story and points out where the river is fordable.", reward: [{ kind: "xp", amount: 25 }, { kind: "flag", flag: "knowsFerry" }] },
  { id: "shrine", name: "Dawnfather's Wayshrine", ...hexFromPercent([70, 80]), kind: "shrine", description: "A roadside shrine where travellers leave a candle.",
    found: "A weathered wayshrine to the Dawnfather, candle stubs still warm. You light one of your own; the road feels a little safer.", reward: [{ kind: "xp", amount: 30 }, { kind: "rest", type: "short" }] },
  { id: "camp", name: "Trapper's Camp", ...hexFromPercent([38, 30]), kind: "camp", description: "A seasonal camp of trappers and prospectors.",
    found: "Smoke and dogs and dried meat: a trappers' camp. They trade you rations for news from town and warn you about the wolves.", reward: [{ kind: "xp", amount: 25 }, { kind: "item", itemId: "rations", qty: 4 }] },
  { id: "barrow", name: "The King's Barrow", ...hexFromPercent([86, 84]), kind: "ruin", description: "A grass-grown burial mound with a sealed stone door.",
    found: "A great barrow, its stone door sealed with Valdren's sunburst. Grave-goods lie scattered where robbers fled in a hurry.", reward: [{ kind: "xp", amount: 50 }, { kind: "material", id: "relic", qty: 1 }] },
  { id: "mill", name: "Drowned Mill", ...hexFromPercent([24, 92]), kind: "ruin", description: "A mill half-sunk in the Mirelands.",
    found: "A waterwheel turns slowly in the marsh, driving nothing. The miller's tools are still good iron.", reward: [{ kind: "xp", amount: 35 }, { kind: "material", id: "iron", qty: 1 }] },
  { id: "hermit", name: "The Hermit's Hollow", ...hexFromPercent([6, 36]), kind: "camp", description: "A hut of woven branches deep in the Ashwood.",
    found: "A hermit with moss in her beard shares tea that tastes of pine. She knows every path in the Ashwood, and now so do you.", reward: [{ kind: "xp", amount: 35 }, { kind: "material", id: "herbs", qty: 2 }, { kind: "flag", flag: "metHermit" }] },
  { id: "pass", name: "Ravensgate Pass", ...hexFromPercent([62, 16]), kind: "tower", description: "A cairn-marked pass into the Frostbound Peaks.",
    found: "Cairns mark the safe way up into the peaks. Someone has been keeping them; someone who doesn't want travellers lost.", reward: [{ kind: "xp", amount: 45 }, { kind: "flag", flag: "knowsRavensgate" }] },
];

function baseTerrain(q: number, r: number): { terrain: Terrain; region: string } {
  const x = (q / (WORLD_COLS - 1)) * 100, y = (r / (WORLD_ROWS - 1)) * 100;
  const n = noise(q, r), n2 = noise(q, r, 7);
  const town = hexDistance({ q, r }, TOWN_HEX);
  if (town <= 2) return { terrain: town === 0 ? "plains" : "farmland", region: "Emberfall" };
  if (y < 12 + n * 6) return { terrain: "mountains", region: "The Frostbound Peaks" };
  if (y < 22 + n2 * 6) return { terrain: n > 0.35 ? "hills" : "mountains", region: "The Frostbound Foothills" };
  if (x < 36 + n * 6 && y > 24 && y < 82) return { terrain: n2 > 0.12 ? "forest" : "plains", region: "The Ashwood" };
  if (x < 32 && y >= 82) return { terrain: n > 0.25 ? "marsh" : "water", region: "The Mirelands" };
  if (x > 66 && y > 64) return { terrain: n > 0.3 ? "hills" : "plains", region: "The Barrow Hills" };
  if (x > 74 && y > 34 && y <= 64) return { terrain: n > 0.6 ? "hills" : n > 0.25 ? "plains" : "forest", region: "The Keep Marches" };
  if (town <= 4) return { terrain: n > 0.82 ? "forest" : "farmland", region: "Emberfall" };
  return { terrain: n > 0.86 ? "forest" : n > 0.76 ? "hills" : "plains", region: "The Open Marches" };
}

function build(): HexTile[] {
  const tiles: HexTile[] = [];
  for (let r = 0; r < WORLD_ROWS; r++) for (let q = 0; q < WORLD_COLS; q++) tiles.push({ q, r, ...baseTerrain(q, r) });
  const at = (q: number, r: number) => tiles[r * WORLD_COLS + q];
  for (let i = 0; i < RIVER_POINTS.length - 1; i++) {
    for (const h of hexLine(hexFromPercent(RIVER_POINTS[i]), hexFromPercent(RIVER_POINTS[i + 1]))) {
      const t = at(h.q, h.r);
      if (t && t.terrain !== "mountains") { t.river = true; if (t.terrain === "farmland" || t.terrain === "forest") t.terrain = "plains"; }
    }
  }
  return tiles;
}

export const WORLD_TILES: HexTile[] = build();
export const RIVER_PATH: { q: number; r: number }[] = RIVER_POINTS.slice(0, -1).flatMap((p, i) => hexLine(hexFromPercent(p), hexFromPercent(RIVER_POINTS[i + 1])).slice(i ? 1 : 0));

export function worldTileAt(q: number, r: number): HexTile | undefined {
  if (q < 0 || r < 0 || q >= WORLD_COLS || r >= WORLD_ROWS) return undefined;
  return WORLD_TILES[r * WORLD_COLS + q];
}

/** Where a scenario sits on the hex map; scenarios set in Emberfall itself sit beside the town. */
export function scenarioHex(mapPosition: [number, number], taken: Set<string> = new Set()): { q: number; r: number } {
  let h = hexFromPercent(mapPosition);
  if (hexDistance(h, TOWN_HEX) === 0) h = { q: TOWN_HEX.q + 1, r: TOWN_HEX.r - 1 };
  // nudge off occupied hexes so pins never overlap
  const key = (x: { q: number; r: number }) => `${x.q},${x.r}`;
  if (taken.has(key(h)) || hexDistance(h, TOWN_HEX) === 0) {
    const ring = hexNeighbors(h.q, h.r).find((n) => !taken.has(key(n)) && hexDistance(n, TOWN_HEX) > 0);
    if (ring) h = ring;
  }
  taken.add(key(h));
  return h;
}

/** Roads from Emberfall to each place, following the straightest hex line (treks will refine travel). */
export function roadTo(h: { q: number; r: number }): { q: number; r: number }[] {
  return hexLine(TOWN_HEX, h);
}
