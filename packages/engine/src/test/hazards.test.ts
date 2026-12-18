import { test } from "node:test";
import assert from "node:assert/strict";
import {
  quickBuild, toCombatant, createEncounter, monsterCombatant, MONSTERS, mapFromAscii, current, Rng, applyCommand, autoPlayTurn, findPath,
  type Combatant, type EncounterState,
} from "../index.js";

function fight(map: string[], heroAt: [number, number], monsters: { id: string; at: [number, number] }[], seed0 = 1, human = true): { enc: EncounterState; me: Combatant } {
  for (let seed = seed0; seed < seed0 + 400; seed++) {
    const s = quickBuild("Hero", "u", "fighter", "human", "soldier", "pc");
    const me = toCombatant(s, { x: heroAt[0], y: heroAt[1] }, human ? { kind: "human", userId: "u" } : { kind: "ai-player" });
    const rng = new Rng(seed);
    const ms = monsters.map((m, i) => monsterCombatant(MONSTERS[m.id], `m${i}`, { x: m.at[0], y: m.at[1] }, rng));
    const enc = createEncounter({ id: "t", name: "T", map: mapFromAscii(map), combatants: [me, ...ms], seed });
    if (current(enc).characterId === "pc") return { enc, me: current(enc) };
  }
  throw new Error("no seed");
}
const log = (enc: EncounterState) => enc.log.map((l) => l.text).join("\n");

const FIRE_LANE = [
  "##########",
  "#........#",
  "#.^^^^^^.#",
  "#........#",
  "##########",
];

test("walking around fire is preferred; walking into it burns", () => {
  const { enc, me } = fight(FIRE_LANE, [1, 2], [{ id: "giantRat", at: [8, 3] }]);
  // the move to the far side goes around the fire if it can
  applyCommand(enc, me.id, { type: "dash" });
  const r = applyCommand(enc, me.id, { type: "move", to: { x: 8, y: 2 } });
  assert.ok(r.ok, r.error);
  assert.doesNotMatch(log(enc), /flames/, "took the safe way round");
  const { enc: e2, me: m2 } = fight(FIRE_LANE, [1, 2], [{ id: "giantRat", at: [8, 3] }]);
  const hp = m2.hp;
  const r2 = applyCommand(e2, m2.id, { type: "move", to: { x: 3, y: 2 } });
  assert.ok(r2.ok, r2.error);
  assert.match(log(e2), /caught in the flames: \d+ fire/);
  assert.ok(m2.hp < hp || /flames: 0 fire/.test(log(e2)));
});

test("fire burns only once per turn, and again at the start of your turn", () => {
  const { enc, me } = fight(FIRE_LANE, [1, 1], [{ id: "giantRat", at: [8, 3] }]);
  applyCommand(enc, me.id, { type: "move", to: { x: 2, y: 2 } });
  applyCommand(enc, me.id, { type: "move", to: { x: 3, y: 2 } });
  assert.equal((log(enc).match(/flames/g) ?? []).length, 1);
});

test("ice can trip you and stop your movement", () => {
  const ICE = ["#########", "#.=====.#", "#.=====.#", "#########"];
  let tripped = false;
  for (let s = 1; s < 60 && !tripped; s++) {
    const { enc, me } = fight(ICE, [1, 1], [{ id: "giantRat", at: [7, 2] }], s * 13);
    applyCommand(enc, me.id, { type: "move", to: { x: 6, y: 1 } });
    if (me.conditions.includes("prone")) { tripped = true; assert.match(log(enc), /slips on the ice/); assert.notDeepEqual(me.pos, { x: 6, y: 1 }); }
  }
  assert.ok(tripped);
});

test("brambles slow and scratch", () => {
  const BR = ["#######", "#.***.#", "#######"];
  const { enc, me } = fight(BR, [1, 1], [{ id: "giantRat", at: [5, 1] }]);
  const p = findPath(enc, me, { x: 4, y: 1 });
  assert.equal(p?.cost, 30, "three bramble squares cost 10 ft each");
  applyCommand(enc, me.id, { type: "move", to: { x: 3, y: 1 } });
  assert.equal((log(enc).match(/Thorns rake/g) ?? []).length, 2);
});

test("high ground gives ranged attacks advantage", () => {
  const HIGH = ["##########", "#HH......#", "#HH......#", "##########"];
  for (let s = 1; s < 40; s++) {
    const { enc, me } = fight(HIGH, [1, 1], [{ id: "ogre", at: [7, 2] }], s);
    const bow = me.attacks.find((a) => a.kind === "ranged");
    if (!bow) continue;
    applyCommand(enc, me.id, { type: "attack", attackId: bow.id, targetId: "m0" });
    assert.match(log(enc), /high ground/);
    return;
  }
  assert.fail("no ranged attack found");
});

test("monsters walk around fire to reach you", () => {
  const MAP = ["##########", "#........#", "#.^^^^^^.#", "#........#", "##########"];
  let burned = 0, n = 0;
  for (let s = 1; s <= 15; s++) {
    const { enc } = fight(MAP, [4, 1], [{ id: "wolf", at: [4, 3] }], s * 7, false);
    let k = 0;
    while (enc.status === "active" && enc.round <= 2 && k++ < 30) autoPlayTurn(enc);
    n++;
    if (/Wolf.*(caught in|shoved into) the flames|flames.*Wolf/.test(log(enc))) burned++;
  }
  assert.ok(burned <= 2, `wolves avoid the fire (${burned}/${n} burned)`);
});
