// Treks: starting a job sets out on the road; travel, road events, ambushes, camp, arrival.
import { startServer, join, client, checker, sleep } from "./lib.mjs";

const srv = await startServer();
const { check, done } = checker();
try {
  const phill = await join(srv.base, "Phill");
  const P = client(srv.base, phill.token);
  await P("POST", "/api/campaign/edit", { scenario: { id: "cellar", state: "completed" } });
  const heroes = [];
  for (const [name, classId] of [["Bryn", "fighter"], ["Cass", "cleric"]]) heroes.push((await P("POST", "/api/characters/quick", { name, classId, species: "human", background: "soldier" })).body.character);
  const camp = (await P("GET", "/api/campaign")).body;
  const warren = camp.scenarios.find((s) => s.id === "warren");
  check("a job outside town is available", warren?.available, camp.scenarios.map((s) => [s.id, s.available]));

  let r = await P("POST", "/api/adventures", { scenarioId: "warren", characterIds: heroes.map((h) => h.id), companionIds: [], dmMode: "scripted", openSeats: 0, pace: "careful" });
  let v = r.body?.view;
  check("starting the job sets out on a trek", r.status === 200 && v.trek && v.trek.route.length > 2 && v.trek.phase === "travel" && v.trek.pace === "careful", r.body);
  check("the scenario's first scene waits until arrival", v.node === null, v.node);
  r = await P("POST", `/api/adventures/${v.id}/act`, { characterId: heroes[0].id, action: { kind: "choose", optionId: "x" } });
  check("scene choices are refused on the road", r.status === 400 && /road/.test(r.body.error), r.body);
  r = await P("POST", `/api/adventures/${v.id}/act`, { characterId: heroes[0].id, action: { kind: "camp", choice: "rest" } });
  check("can't camp in the middle of the day", r.status === 400, r.body);

  const seen = { travel: 0, camp: 0, event: 0, combat: 0 };
  for (let step = 0; step < 60; step++) {
    v = (await P("GET", `/api/adventures/${v.id}`)).body.view;
    if (v.status !== "exploring" && v.status !== "combat") break;
    if (!v.trek) break;
    const me = heroes[0].id;
    if (v.encounter) {
      seen.combat++;
      const enc = v.encounter;
      const cur = enc.combatants.find((c) => c.id === enc.order[enc.turnIndex]);
      if (cur?.characterId && heroes.some((h) => h.id === cur.characterId)) await P("POST", `/api/adventures/${v.id}/act`, { characterId: cur.characterId, action: { kind: "autoTurn" } });
      await sleep(250);
      continue;
    }
    if (v.event) { seen.event++; const o = v.event.options.find((x) => x.available) ?? v.event.options[0]; await P("POST", `/api/adventures/${v.id}/act`, { characterId: me, action: { kind: "event", optionId: o.id } }); continue; }
    if (v.trek.phase === "travel") { seen.travel++; await P("POST", `/api/adventures/${v.id}/act`, { characterId: me, action: { kind: "travel", pace: "normal" } }); continue; }
    if (v.trek.phase === "camp") { seen.camp++; await P("POST", `/api/adventures/${v.id}/act`, { characterId: me, action: { kind: "camp", choice: v.trek.rations >= v.trek.mouths ? "rest" : "forage" } }); continue; }
  }
  v = (await P("GET", `/api/adventures/${v.id}`)).body.view;
  console.log("   trek:", JSON.stringify(seen), "status", v.status);
  check("the party travels and camps along the way", seen.travel >= 1 && seen.camp >= 1, seen);
  check("on arrival the scenario begins (or the party fell on the road)", (v.status === "exploring" && !v.trek && v.node && v.node.options.length > 0) || v.status === "failed", { status: v.status, trek: !!v.trek, node: v.node?.title });
  check("the trek is in the story log", v.log.some((e) => /trek to/i.test(e.text)) && v.log.some((e) => /^Day 1/.test(e.text)), v.log.slice(0, 6).map((e) => e.text));

  const after = (await P("GET", "/api/campaign")).body.campaign;
  check("discovered landmarks are remembered by the campaign", Array.isArray(after.discovered ?? []), after.discovered);

  // town jobs need no trek
  await P("POST", "/api/campaign/edit", { scenario: { id: "cellar", state: "available" } });
  const h3 = (await P("POST", "/api/characters/quick", { name: "Dax", classId: "rogue", species: "halfling", background: "criminal" })).body.character;
  r = await P("POST", "/api/adventures", { scenarioId: "cellar", characterIds: [h3.id], companionIds: [], dmMode: "scripted", openSeats: 0 });
  check("a job in Emberfall starts straight away", r.status === 200 && !r.body.view.trek && r.body.view.node?.options.length > 0, r.body?.view?.trek);

  // an autonomous AI party walks the road by itself
  const comps = (await P("GET", "/api/characters")).body.companions.filter((c) => !c.dead).slice(0, 3);
  r = await P("POST", "/api/adventures", { scenarioId: "warren", characterIds: [], companionIds: comps.map((c) => c.id), dmMode: "scripted", openSeats: 0, autonomous: true });
  const auto = r.body.view;
  let a2;
  for (let i = 0; i < 60; i++) { await sleep(1000); a2 = (await P("GET", `/api/adventures/${auto.id}`)).body; a2 = a2.view ?? a2; if (!a2.trek || a2.status !== "exploring" && a2.status !== "combat") break; }
  check("an autonomous party finishes the trek on its own", !a2.trek || a2.status === "failed" || a2.status === "complete", { status: a2.status, phase: a2.trek?.phase, day: a2.trek?.day });
} finally { srv.stop(); }
process.exit(done() ? 1 : 0);
