// Town & downtime: spend a hero's week, craft at the workshops, build something that changes the world.
import { startServer, join, client, checker } from "./lib.mjs";

const srv = await startServer();
const { check, done } = checker();
try {
  const phill = await join(srv.base, "Phill");
  const P = client(srv.base, phill.token);
  const hero = (await P("POST", "/api/characters/quick", { name: "Bryn", classId: "fighter", species: "human", background: "soldier" })).body.character;
  let r = await P("GET", `/api/town/downtime/${hero.id}`);
  const acts = Object.fromEntries((r.body?.activities ?? []).map((a) => [a.id, a]));
  check("the downtime board lists the week's activities", r.status === 200 && acts.work?.available && acts.labour?.available && r.body.used === false, r.body);
  check("activities without their building are locked", acts.train && !acts.train.available && /Training Yard/.test(acts.train.reason ?? ""), acts.train);

  const gold0 = hero.gold;
  r = await P("POST", "/api/town/downtime", { characterId: hero.id, activity: "work", option: "watch" });
  check("honest work pays", r.status === 200 && r.body.character.gold > gold0 && r.body.result.text, r.body);
  r = await P("POST", "/api/town/downtime", { characterId: hero.id, activity: "labour", option: "timber" });
  check("one activity a week", r.status === 400 && /already spent this week/.test(r.body?.error ?? ""), r.body);
  r = await P("GET", `/api/town/downtime/${hero.id}`);
  check("the board shows the week is spent", r.body?.used === true, r.body?.used);

  // a new week: downtime comes back. Fund the town and build the watchtower and the Copper Still.
  await P("POST", "/api/campaign/edit", { week: 2, treasury: 500, materials: { timber: 10, iron: 5, herbs: 5 } });
  r = await P("POST", "/api/town/build", { buildingId: "watchtower" });
  let camp = (await P("GET", "/api/campaign")).body;
  check("building the watchtower marks landmarks on the map", r.status === 200 && (camp.campaign.revealed ?? []).length === 2, { msg: r.body?.message, revealed: camp.campaign.revealed });
  check("the chronicle records what the building changed", camp.campaign.chronicle.some((e) => /marked on your map/.test(e.text)), camp.campaign.chronicle.slice(-4));
  r = await P("POST", "/api/town/build", { buildingId: "alchemist" });
  camp = (await P("GET", "/api/campaign")).body;
  check("Ottoline Fenn arrives with the Copper Still", Object.values(camp.campaign.npcs ?? {}).some((n) => n.name === "Ottoline Fenn"), Object.keys(camp.campaign.npcs ?? {}));
  r = await P("POST", "/api/town/build", { buildingId: "palisade" });
  check("the palisade can be built", r.status === 200, r.body);

  const herbs = camp.campaign.materials.herbs;
  r = await P("POST", "/api/town/downtime", { characterId: hero.id, activity: "craft", option: "brew:potionHealing" });
  camp = (await P("GET", "/api/campaign")).body;
  const potions = r.body?.character?.inventory?.find((i) => i.itemId === "potionHealing")?.qty ?? 0;
  check("brewing uses the town's herbs and makes potions", r.status === 200 && camp.campaign.materials.herbs === herbs - 1 && potions >= 1, { status: r.status, body: r.body?.result, herbs: camp.campaign.materials.herbs });

  // someone else can't spend your hero's week
  const other = await join(srv.base, "Mallory");
  const O = client(srv.base, other.token);
  await P("POST", "/api/campaign/edit", { week: 3 });
  r = await O("POST", "/api/town/downtime", { characterId: hero.id, activity: "work", option: "tavern" });
  check("only the owner spends a hero's downtime", r.status === 403 || r.status === 404, r.status);
} finally {
  srv.stop();
}
process.exit(done() ? 1 : 0);
