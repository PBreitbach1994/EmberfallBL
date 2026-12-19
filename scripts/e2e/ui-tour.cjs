// Browser tour: screenshots of the main screens on desktop and phone, failing on any page error.
// Usage: NODE_PATH=<global node_modules with playwright> node scripts/e2e/ui-tour.cjs <out-dir>
const { chromium, devices } = require("playwright");
const { spawn } = require("node:child_process");
const { mkdtempSync, mkdirSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const OUT = process.argv[2] || "e2e-shots";
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const port = 3900 + Math.floor(Math.random() * 90);
  const base = `http://localhost:${port}`;
  const srv = spawn("node", [path.join(__dirname, "../../packages/server/dist/index.js")], { env: { ...process.env, DATA_DIR: mkdtempSync(path.join(tmpdir(), "ef-ui-")), PORT: String(port), BACKUP_HOURS: "0", INVITE_CODE: "secret", ANTHROPIC_API_KEY: "" }, stdio: "ignore" });
  await sleep(1500);
  const api = async (m, p, b, t) => { const h = { "content-type": "application/json" }; if (t) h.authorization = `Bearer ${t}`; const r = await fetch(base + p, { method: m, headers: h, body: b ? JSON.stringify(b) : undefined }); return r.json(); };
  const phill = await api("POST", "/api/auth/join", { name: "Phill", inviteCode: "secret" });
  await api("POST", "/api/campaign/edit", { scenario: { id: "cellar", state: "completed" } }, phill.token);
  const a = (await api("POST", "/api/characters/quick", { name: "Torvald", classId: "fighter", species: "human", background: "soldier" }, phill.token)).character;
  const b = (await api("POST", "/api/characters/quick", { name: "Ilse", classId: "wizard", species: "elf", background: "sage" }, phill.token)).character;
  const trek = (await api("POST", "/api/adventures", { scenarioId: "warren", characterIds: [a.id, b.id], companionIds: [], dmMode: "scripted", openSeats: 1 }, phill.token)).view;
  // a boss battle: the Hollow King's throne room (fire, high ground, a boss with phases and legendary actions)
  for (const id of ["warren", "chapel"]) await api("POST", "/api/campaign/edit", { scenario: { id, state: "completed" } }, phill.token);
  await api("POST", "/api/campaign/edit", { scenario: { id: "hollowKing", state: "available" } }, phill.token);
  const c1 = (await api("POST", "/api/characters/quick", { name: "Brakka", classId: "fighter", species: "dwarf", background: "soldier" }, phill.token)).character;
  const c2 = (await api("POST", "/api/characters/quick", { name: "Sister Ama", classId: "cleric", species: "human", background: "acolyte" }, phill.token)).character;
  const bossRes = await api("POST", "/api/adventures", { scenarioId: "hollowKing", characterIds: [c1.id, c2.id], companionIds: [], dmMode: "human", openSeats: 0 }, phill.token);
  if (!bossRes.view) console.log("boss adventure refused:", JSON.stringify(bossRes));
  const bossAdv = bossRes.view;
  const goto = await api("POST", `/api/adventures/${bossAdv.id}/act`, { action: { kind: "dmGoto", nodeId: "ritual" } }, phill.token);
  if (!goto.view?.encounter) console.log("boss battle did not start:", JSON.stringify(goto).slice(0, 300));
  // a hero who stays in town for the downtime board, and a town with a few buildings
  await api("POST", "/api/characters/quick", { name: "Wynn", classId: "rogue", species: "halfling", background: "criminal" }, phill.token);
  await api("POST", "/api/campaign/edit", { treasury: 400, materials: { timber: 8, iron: 4, herbs: 4 } }, phill.token);
  for (const id of ["alchemist", "watchtower"]) await api("POST", "/api/town/build", { buildingId: id }, phill.token);
  // a shared table: Bea joins the campaign and Phill's job; Phill votes and talks; Mallory can still take a seat
  const camp0 = (await api("GET", "/api/campaign", undefined, phill.token)).campaign;
  const bea = await api("POST", "/api/auth/join", { name: "Bea", inviteCode: "secret" });
  const mallory = await api("POST", "/api/auth/join", { name: "Mallory", inviteCode: "secret" });
  for (const u of [bea, mallory]) await api("POST", "/api/campaigns/join", { code: camp0.joinCode }, u.token);
  const odo = (await api("POST", "/api/characters/quick", { name: "Odo", classId: "fighter", species: "human", background: "soldier" }, phill.token)).character;
  const cass = (await api("POST", "/api/characters/quick", { name: "Cass", classId: "cleric", species: "dwarf", background: "acolyte" }, bea.token)).character;
  await api("POST", "/api/characters/quick", { name: "Mags", classId: "rogue", species: "elf", background: "criminal" }, mallory.token);
  const shared = (await api("POST", "/api/adventures", { scenarioId: "cellar", characterIds: [odo.id], companionIds: [], dmMode: "scripted", openSeats: 2 }, phill.token)).view;
  await api("POST", `/api/adventures/${shared.id}/join`, { characterId: cass.id }, bea.token);
  const firstOpt = shared.node.options.find((o) => o.available);
  await api("POST", `/api/adventures/${shared.id}/act`, { characterId: odo.id, action: { kind: "choose", optionId: firstOpt.id } }, phill.token);
  await api("POST", `/api/adventures/${shared.id}/act`, { characterId: odo.id, action: { kind: "chat", text: "Back in five — grabbing snacks!" } }, phill.token);
  const browser = await chromium.launch(); const errors = [];
  const session = async (opts, tag, steps, who = phill) => {
    const ctx = await browser.newContext(opts); const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`${tag}: ${e}`));
    await page.goto(base);
    await page.evaluate(([t, u]) => { localStorage.setItem("tavern.token", t); localStorage.setItem("tavern.user", JSON.stringify(u)); localStorage.setItem("tavern.spellTutorialSeen", JSON.stringify(["fighter", "wizard"])); }, [who.token, who.user]);
    await steps(page);
    await ctx.close();
  };
  const go = async (page, hash, name) => { await page.goto(`${base}/#${hash}`); await page.reload(); await sleep(1300); if (name) await page.screenshot({ path: `${OUT}/${name}.png` }); };
  await session({ viewport: { width: 1440, height: 900 } }, "desktop", async (page) => {
    await go(page, "tavern", "d-world");
    await page.locator(".mpin-open").first().click({ force: true }); await sleep(400);
    await page.locator(".drawer button.primary").click(); await sleep(500);
    await page.screenshot({ path: `${OUT}/d-assemble.png` });
    await page.keyboard.press("Escape");
    await go(page, "town", "d-town");
    await page.locator(".street-card .street-art").nth(1).click(); await sleep(400);
    await page.screenshot({ path: `${OUT}/d-town-building.png` }); await page.keyboard.press("Escape"); await sleep(200);
    await page.locator(".street-card.plaza button.primary").first().click(); await sleep(400);
    await page.screenshot({ path: `${OUT}/d-town-market.png` }); await page.keyboard.press("Escape"); await sleep(200);
    await page.locator(".town-tabs button", { hasText: "Spend the week" }).click(); await sleep(800);
    await page.screenshot({ path: `${OUT}/d-town-downtime.png` });
    await page.locator(".dt-card:not([disabled])", { hasText: "Labour" }).click(); await sleep(400);
    await page.screenshot({ path: `${OUT}/d-town-downtime-options.png` });
    await page.locator(".dt-options button").first().click(); await sleep(900);
    await page.screenshot({ path: `${OUT}/d-town-downtime-result.png` });
    await page.locator(".town-tabs button", { hasText: "Friends" }).click(); await sleep(400);
    await page.screenshot({ path: `${OUT}/d-town-people.png` });
    await go(page, "journal", "d-journal");
    for (const tab of ["Threats", "Factions", "People"]) { await page.locator(".book .tabs button", { hasText: tab }).click(); await sleep(300); await page.screenshot({ path: `${OUT}/d-journal-${tab.toLowerCase()}.png` }); }
    await go(page, "tavern");
    await page.locator(".mpin-contract").first().click({ force: true }); await sleep(400);
    await page.screenshot({ path: `${OUT}/d-world-contract.png` });
    await go(page, `adventure/${trek.id}`, "d-trek-day1");
    for (let i = 0; i < 8; i++) {
      if (await page.locator(".travel-btn:not([disabled])").count()) { await page.click(".travel-btn"); await sleep(900); await page.screenshot({ path: `${OUT}/d-trek-after-travel-${i}.png` }); continue; }
      if (await page.locator(".trek-dock .choice-card:not([disabled])").count()) { await page.screenshot({ path: `${OUT}/d-trek-camp.png` }); await page.locator(".trek-dock .choice-card").first().click(); await sleep(900); continue; }
      break;
    }
    await go(page, "tavern", "d-world-after");
    await go(page, `adventure/${bossAdv.id}`, "d-boss");
    const fire = page.locator(".battleboard");
    const box = await fire.boundingBox();
    if (box) { await page.mouse.move(box.x + box.width * (2.5 / 18), box.y + box.height * (1.5 / 13)); await sleep(300); await page.screenshot({ path: `${OUT}/d-boss-hover.png` }); }
  });
  // the shared table, seen by each player
  await session({ viewport: { width: 1440, height: 900 } }, "bea", async (page) => {
    await go(page, "tavern", "t-bea-world");
    await go(page, `adventure/${shared.id}`, "t-bea-vote");
    await page.locator(".chat-btn").click(); await sleep(400);
    await page.screenshot({ path: `${OUT}/t-bea-chat.png` });
  }, bea);
  await session({ viewport: { width: 1440, height: 900 } }, "mallory", async (page) => {
    await go(page, `adventure/${shared.id}`, "t-mallory-seat");
  }, mallory);
  await session({ ...devices["iPhone 13"] }, "phone", async (page) => {
    await go(page, "tavern", "m-world");
    await go(page, "town", "m-town");
    await page.locator(".town-tabs button", { hasText: "Spend the week" }).click(); await sleep(800);
    await page.screenshot({ path: `${OUT}/m-town-downtime.png` });
    await go(page, `adventure/${trek.id}`, "m-trek");
    await go(page, `adventure/${bossAdv.id}`, "m-boss");
  });
  console.log(JSON.stringify({ errors }));
  await browser.close(); srv.kill();
  process.exit(errors.length ? 1 : 0);
})();
