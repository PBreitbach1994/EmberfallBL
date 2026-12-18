// The living world: calendar, contracts, faction standing, rumours, NPC memory — through the real API.
import { startServer, join, client, checker, sleep } from "./lib.mjs";

const srv = await startServer();
const { check, done } = checker();
try {
  const phill = await join(srv.base, "Phill");
  const P = client(srv.base, phill.token);
  let camp = (await P("GET", "/api/campaign")).body;
  const c0 = camp.campaign;
  check("a new campaign has a calendar, rumours and three contracts", c0.day === 1 && (c0.rumours ?? []).length >= 1 && (c0.contracts ?? []).length === 3, { day: c0.day, rumours: c0.rumours?.length, contracts: c0.contracts?.length });
  const ctPins = camp.scenarios.filter((s) => s.arc === "Contracts");
  check("contracts are on the job board and available", ctPins.length === 3 && ctPins.every((s) => s.available), ctPins.map((s) => [s.id, s.available]));

  // a full party of four takes the nearest contract
  const heroes = [];
  for (const [name, classId, species, background] of [["Bryn", "fighter", "human", "soldier"], ["Cass", "cleric", "dwarf", "acolyte"], ["Dax", "rogue", "halfling", "criminal"], ["Ilse", "wizard", "elf", "sage"]])
    heroes.push((await P("POST", "/api/characters/quick", { name, classId, species, background })).body.character);
  const ct = c0.contracts[0];
  const sid = `ct_${ct.id}`;
  let r = await P("POST", "/api/adventures", { scenarioId: sid, characterIds: heroes.map((h) => h.id), companionIds: [], dmMode: "scripted", openSeats: 0 });
  let v = r.body?.view;
  check("a contract starts with a trek to its hex", r.status === 200 && !!v?.trek, r.body);
  const mine = new Set(heroes.map((h) => h.id));
  const me = heroes[0].id;
  const act = (action, characterId = me) => P("POST", `/api/adventures/${v.id}/act`, { characterId, action });
  for (let step = 0; step < 120; step++) {
    v = (await P("GET", `/api/adventures/${v.id}`)).body.view;
    if (v.status !== "exploring" && v.status !== "combat") break;
    if (v.encounter) {
      const enc = v.encounter; const cur = enc.combatants.find((x) => x.id === enc.order[enc.turnIndex]);
      if (cur?.characterId && mine.has(cur.characterId)) await act({ kind: "autoTurn" }, cur.characterId);
      await sleep(150); continue;
    }
    if (v.event) { const o = v.event.options.find((x) => x.available) ?? v.event.options[0]; await act({ kind: "event", optionId: o.id }); continue; }
    if (v.trek?.phase === "travel") { await act({ kind: "travel" }); continue; }
    if (v.trek?.phase === "camp") { await act({ kind: "camp", choice: v.trek.rations >= v.trek.mouths ? "rest" : "forage" }); continue; }
    if (v.node) {
      const pick = v.node.options.find((o) => o.id === "charge" && o.available) ?? v.node.options.find((o) => o.id === "home" && o.available) ?? v.node.options.find((o) => o.available);
      if (!pick) break;
      await act({ kind: "choose", optionId: pick.id }); continue;
    }
  }
  v = (await P("GET", `/api/adventures/${v.id}`)).body.view;
  console.log("   contract ended:", v.status);
  camp = (await P("GET", "/api/campaign")).body;
  const c1 = camp.campaign;
  check("the contract is played to an end", v.status === "complete" || v.status === "failed", v.status);
  check("time passes: the trek, the job and the way home", c1.day > 2, c1.day);
  check("the finished contract comes off the board", !c1.contracts.some((x) => x.id === ct.id) && !camp.scenarios.some((s) => s.id === sid), c1.contracts.map((x) => x.id));
  if (v.status === "complete") {
    check("success raises the patron faction's standing", (c1.factions?.[ct.faction] ?? 0) >= 1, c1.factions);
    check("the patron remembers the company", Object.values(c1.npcs ?? {}).some((n) => n.name === ct.patron && n.memories.length), Object.keys(c1.npcs ?? {}));
  }
  check("the adventure log reports the journey home", v.log.some((e) => /journey home takes/.test(e.text)) || !v.trek, null);

  // the campaign editor keeps the calendar in step
  await P("POST", "/api/campaign/edit", { week: 6 });
  const c2 = (await P("GET", "/api/campaign")).body.campaign;
  check("setting the week moves the day too", c2.week === 6 && c2.day === 36, { week: c2.week, day: c2.day });
} finally { srv.stop(); }
process.exit(done() ? 1 : 0);
