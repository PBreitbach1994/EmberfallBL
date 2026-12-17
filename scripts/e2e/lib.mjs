// Shared helpers for the end-to-end checks: start a throwaway server, sign people in, call the API.
// Run after `npm run build`. Each check uses its own temporary data folder and port.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as pjoin, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = pjoin(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function startServer(env = {}) {
  const dir = mkdtempSync(pjoin(tmpdir(), "emberfall-e2e-"));
  const port = 4100 + Math.floor(Math.random() * 800);
  const proc = spawn("node", [pjoin(ROOT, "packages/server/dist/index.js")], {
    env: { ...process.env, DATA_DIR: dir, PORT: String(port), BACKUP_HOURS: "0", INVITE_CODE: "secret", ANTHROPIC_API_KEY: "", ...env },
    stdio: ["ignore", "ignore", "pipe"],
  });
  proc.stderr.on("data", (d) => { if (!/Experimental|trace-warnings/.test(String(d))) process.stdout.write("[server] " + d); });
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 50; i++) { try { await fetch(base + "/api/health"); break; } catch { await sleep(100); } }
  return { base, dir, stop: () => { proc.kill(); try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } } };
}

export async function join(base, name) {
  const r = await fetch(base + "/api/auth/join", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, inviteCode: "secret" }) });
  return r.json();
}

export function client(base, token, campaignId) {
  return async (method, path, body) => {
    const h = { "content-type": "application/json", authorization: `Bearer ${token}` };
    if (campaignId) h["x-campaign"] = campaignId;
    const r = await fetch(base + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}

export function checker() {
  let fails = 0;
  const check = (name, ok, detail) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  " + JSON.stringify(detail)?.slice(0, 600)}`); if (!ok) fails++; };
  const done = () => { console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED"); return fails; };
  return { check, done };
}
