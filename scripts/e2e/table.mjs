// The shared table: two players in one party vote on choices, talk out of character, and a human DM whispers.
import { startServer, join, client, checker, sleep } from "./lib.mjs";

const srv = await startServer();
const { check, done } = checker();
try {
  const phill = await join(srv.base, "Phill");
  const P0 = client(srv.base, phill.token);
  const camp = (await P0("GET", "/api/campaign")).body.campaign;
  const P = client(srv.base, phill.token, camp.id);
  const bea = await join(srv.base, "Bea");
  const B0 = client(srv.base, bea.token);
  let r = await B0("POST", "/api/campaigns/join", { code: camp.joinCode });
  check("a friend joins the campaign with its code", r.status === 200, r.body);
  const B = client(srv.base, bea.token, camp.id);
  const mk = (C, name, classId, species, background) => C("POST", "/api/characters/quick", { name, classId, species, background }).then((x) => x.body.character);
  const bryn = await mk(P, "Bryn", "fighter", "human", "soldier");
  const cass = await mk(B, "Cass", "cleric", "dwarf", "acolyte");

  // Phill starts the cellar job (in town: no trek) with a seat open for Bea
  r = await P("POST", "/api/adventures", { scenarioId: "cellar", characterIds: [bryn.id], companionIds: [], dmMode: "scripted", openSeats: 1 });
  let v = r.body?.view;
  check("an adventure starts with an open seat", r.status === 200 && v?.openSeats === 1, r.body);
  r = await B("POST", `/api/adventures/${v.id}/join`, { characterId: cass.id });
  check("the friend takes the seat", r.status === 200 && r.body.view.party.some((p) => p.characterId === cass.id), r.body);

  // first choice: a vote
  v = (await P("GET", `/api/adventures/${v.id}`)).body.view;
  const opts = v.node.options.filter((o) => o.available);
  const nodeBefore = v.node.id;
  r = await P("POST", `/api/adventures/${v.id}/act`, { characterId: bryn.id, action: { kind: "choose", optionId: opts[0].id } });
  v = r.body?.view;
  check("with two players, a choice opens a vote instead of acting", r.status === 200 && !!v?.vote && v.node.id === nodeBefore, { status: r.status, vote: v?.vote, err: r.body?.error });
  check("the vote shows who backed what", v.vote?.voters.find((x) => x.name === "Phill")?.optionId === opts[0].id, v?.vote);
  check("the table is waiting on Bea", JSON.stringify(v.waitingOn) === JSON.stringify([bea.user.id]), v?.waitingOn);
  const sums = (await B("GET", "/api/adventures")).body.adventures;
  check("Bea's adventure list says it's her turn", sums.find((s) => s.id === v.id)?.waitingOn?.includes(bea.user.id), sums.map((s) => s.waitingOn));
  r = await B("POST", `/api/adventures/${v.id}/act`, { characterId: cass.id, action: { kind: "callVote" } });
  check("only the host can call a vote early", r.status === 400, r.body);
  const other = opts[1] ?? opts[0];
  r = await B("POST", `/api/adventures/${v.id}/act`, { characterId: cass.id, action: { kind: "choose", optionId: other.id } });
  v = r.body?.view;
  check("when everyone has voted the party acts", r.status === 200 && !v.vote && v.log.some((e) => /The party has decided/.test(e.text)), { vote: v?.vote, tail: v?.log.slice(-4).map((e) => e.text) });
  if (other.id !== opts[0].id) check("a tie goes to the host's choice", v.log.some((e) => e.text.includes(`The party has decided: ${opts[0].label}`)), v.log.slice(-3).map((e) => e.text));

  // table talk
  r = await P("POST", `/api/adventures/${v.id}/act`, { characterId: bryn.id, action: { kind: "chat", text: "brb, getting snacks" } });
  const seen = (await B("GET", `/api/adventures/${v.id}`)).body.view;
  check("table talk reaches the other player, outside the story log", seen.chat?.some((l) => l.text === "brb, getting snacks" && l.name === "Phill") && !seen.log.some((e) => e.text.includes("snacks")), seen.chat);
  r = await B("POST", `/api/adventures/${v.id}/act`, { characterId: cass.id, action: { kind: "chat", text: "psst", to: phill.user.id } });
  check("players can't whisper each other (only the DM)", r.status === 400, r.body);

  // a human-DM table: Phill runs it, Bea plays
  const dax = await mk(B, "Dax", "rogue", "halfling", "criminal");
  const ilse = await mk(P, "Ilse", "wizard", "elf", "sage");
  r = await P("POST", "/api/adventures", { scenarioId: "cellar", characterIds: [ilse.id], companionIds: [], dmMode: "human", openSeats: 1 });
  const d = r.body?.view;
  check("a human-DM adventure starts", r.status === 200 && d?.dmUserId === phill.user.id, r.body);
  await B("POST", `/api/adventures/${d.id}/join`, { characterId: dax.id });
  r = await P("POST", `/api/adventures/${d.id}/act`, { action: { kind: "chat", text: "You feel watched.", to: bea.user.id } });
  check("the DM whispers to a player", r.status === 200, r.body);
  const mallory = await join(srv.base, "Mallory");
  await client(srv.base, mallory.token)("POST", "/api/campaigns/join", { code: camp.joinCode });
  const M = client(srv.base, mallory.token, camp.id);
  const bv = (await B("GET", `/api/adventures/${d.id}`)).body.view;
  const mv = (await M("GET", `/api/adventures/${d.id}`)).body.view;
  check("only the whispered player sees the whisper", bv.chat?.some((l) => l.text === "You feel watched." && l.to === bea.user.id) && !mv.chat?.some((l) => l.text === "You feel watched."), { bea: bv.chat, mallory: mv.chat });
  r = await B("POST", `/api/adventures/${d.id}/act`, { characterId: dax.id, action: { kind: "chat", text: "I check my pockets.", to: phill.user.id } });
  check("a player whispers back to the DM", r.status === 200, r.body);
  const hp0 = bv.party.find((p) => p.characterId === dax.id).hp;
  r = await P("POST", `/api/adventures/${d.id}/act`, { action: { kind: "dmHp", characterId: dax.id, amount: -3 } });
  const hp1 = r.body?.view?.party.find((p) => p.characterId === dax.id)?.hp;
  check("the DM can hurt a hero", r.status === 200 && hp1 === Math.max(1, hp0 - 3), { hp0, hp1, err: r.body?.error });
  r = await P("POST", `/api/adventures/${d.id}/act`, { action: { kind: "dmCondition", characterId: dax.id, condition: "poisoned", on: true } });
  check("the DM can set a condition", r.body?.view?.party.find((p) => p.characterId === dax.id)?.conditions.includes("poisoned"), r.body?.error);
  r = await B("POST", `/api/adventures/${d.id}/act`, { characterId: dax.id, action: { kind: "dmHp", characterId: dax.id, amount: 50 } });
  check("players can't use DM tools", r.status === 400, r.status);
  await sleep(50);
} finally {
  srv.stop();
}
process.exit(done() ? 1 : 0);
