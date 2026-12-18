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
  const browser = await chromium.launch(); const errors = [];
  const session = async (opts, tag, steps) => {
    const ctx = await browser.newContext(opts); const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`${tag}: ${e}`));
    await page.goto(base);
    await page.evaluate(([t, u]) => { localStorage.setItem("tavern.token", t); localStorage.setItem("tavern.user", JSON.stringify(u)); localStorage.setItem("tavern.spellTutorialSeen", JSON.stringify(["fighter", "wizard"])); }, [phill.token, phill.user]);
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
  });
  await session({ ...devices["iPhone 13"] }, "phone", async (page) => {
    await go(page, "tavern", "m-world");
    await go(page, `adventure/${trek.id}`, "m-trek");
  });
  console.log(JSON.stringify({ errors }));
  await browser.close(); srv.kill();
  process.exit(errors.length ? 1 : 0);
})();
