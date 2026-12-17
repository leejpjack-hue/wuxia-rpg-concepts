#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Verification & Capscreen Capture for Issue #205:
 * "Weapon storage is readable between encounters: stored, equipped, and dropped weapons in plain language."
 *
 * Captures & verifies on BOTH Desktop (1280x820) and Phone (390x700):
 *  - Return session Continue lands at encounter boundary ("exploring").
 *  - Weapon storage opens cleanly between encounters (Pause -> Armory on both desktop and phone).
 *  - Displays stored count, equipped status, weapon type, type restriction, recorded enemy drop source
 *    ("入手元：灰旗の守将" / "入手元：呂布"), and unrecorded source fallback ("入手元：記録なし").
 *  - Zero English leaks in JA UI, zero horizontal overflow on phone, zero console/page/HTTP errors.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-weapon-storage");
mkdirSync(OUT, { recursive: true });

const pwPath = [
  resolve(ROOT, "../../.worktrees/tools/node_modules/playwright-core/index.mjs"),
  resolve(ROOT, "../../.worktrees/tools/node_modules/playwright-core/index.js"),
].find((p) => existsSync(p));
if (!pwPath) throw new Error("playwright-core not found");
const pwMod = await import(pathToFileURL(pwPath).href);
const chromium = pwMod.chromium || pwMod.default?.chromium;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

const server = http.createServer((req, res) => {
  const cleanUrl = (req.url || "/").split("?")[0];
  const rel = decodeURIComponent(cleanUrl === "/" ? "/index.html" : cleanUrl);
  const abs = resolve(ROOT, "." + rel);
  if (!abs.startsWith(ROOT) || !existsSync(abs) || statSync(abs).isDirectory()) {
    res.writeHead(404); res.end("Not Found"); return;
  }
  res.writeHead(200, { "Content-Type": MIME[extname(abs).toLowerCase()] || "application/octet-stream" });
  res.end(readFileSync(abs));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"] });

const pageErrors = [];
const consoleErrors = [];
const httpErrors = [];

async function seedAndContinue(page) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.setSetting("tutorSkipped", true);
    s.profile.weapons = ["silver-dragon-jian", "blood-moon-jian", "sky-piercer"];
    s.profile.weaponTemper = { "silver-dragon-jian": 2, "blood-moon-jian": 0, "sky-piercer": 1 };
    s.profile.weaponSources = { "silver-dragon-jian": "warden", "sky-piercer": "lu-bu-rival" };
    s.equipWeapon("zhao-yun", "silver-dragon-jian");
    s.start("zhao-yun", "campaign", "jade-gate");
    while (s.mode === "dialogue") s.advanceDialogue(true);
    s.checkpoint("combat");
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => {
    const btn = document.getElementById("continue");
    return !!window.__jadeSession && !!btn && !btn.hidden && !btn.disabled;
  }, null, { polling: 200, timeout: 25000 });
  await page.click("#continue", { noWaitAfter: true });
  await page.waitForTimeout(600);
  const afterClick = await page.evaluate(() => ({
    mode: window.__jadeSession?.mode,
    cp: window.__jadeSession?.profile?.checkpoint?.stage,
    saveStatus: document.getElementById("save-status")?.textContent,
    appStatus: document.getElementById("app-status")?.textContent,
    contDisabled: document.getElementById("continue")?.disabled,
    contHidden: document.getElementById("continue")?.hidden,
  }));
  if (afterClick.mode !== "exploring") {
    throw new Error(`Continue did not enter exploring: ${JSON.stringify({ afterClick, pageErrors, consoleErrors, httpErrors })}`);
  }
}

try {
  // 1. Desktop (1280x820): Return session Continue -> open Armory between encounters
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const dPage = await dCtx.newPage();
  dPage.on("pageerror", (e) => pageErrors.push(String(e)));
  dPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  dPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await seedAndContinue(dPage);
  await dPage.click("#roam-pause");
  await dPage.waitForTimeout(200);
  await dPage.evaluate(() => {
    const btn = [...document.querySelectorAll("#modal-actions button")].find((b) => b.textContent.includes("武器庫"));
    btn?.click();
  });
  await dPage.waitForTimeout(250);
  await dPage.screenshot({ path: resolve(OUT, "01-desktop-weapon-storage.png") });
  const desktop = await dPage.evaluate(() => {
    const s = window.__jadeSession;
    const copy = document.getElementById("modal-copy")?.textContent || "";
    const items = [...document.querySelectorAll("#choices button")].map((b) => b.textContent);
    const text = document.getElementById("overlay")?.innerText || "";
    const leaks = text.match(/\b(Stored|Equipped|Dropped by|Source not recorded|Requires|Sword|Polearm)\b/g) || [];
    return { mode: s.mode, checkpointStage: s.profile.checkpoint?.stage, copy, items, leaks };
  });
  await dPage.click("#modal-actions button"); // Close Armory -> returns to Pause
  await dPage.waitForTimeout(150);
  await dPage.click("#modal-actions button.primary"); // Resume journey -> exploring
  await dPage.waitForTimeout(150);
  const desktopAfterClose = await dPage.evaluate(() => window.__jadeSession.mode);
  await dCtx.close();

  // 2. Phone (390x700): Return session Continue -> open Pause -> Armory between encounters
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const mPage = await mCtx.newPage();
  mPage.on("pageerror", (e) => pageErrors.push(String(e)));
  mPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  mPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await seedAndContinue(mPage);
  await mPage.click("#roam-pause");
  await mPage.waitForTimeout(200);
  await mPage.evaluate(() => {
    const btn = [...document.querySelectorAll("#modal-actions button")].find((b) => b.textContent.includes("武器庫"));
    btn?.click();
  });
  await mPage.waitForTimeout(250);
  await mPage.screenshot({ path: resolve(OUT, "02-phone-weapon-storage.png") });
  const mobile = await mPage.evaluate(() => {
    const text = document.getElementById("overlay")?.innerText || "";
    const leaks = text.match(/\b(Stored|Equipped|Dropped by|Source not recorded|Requires|Sword|Polearm)\b/g) || [];
    return {
      mode: window.__jadeSession.mode,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      itemsCount: document.querySelectorAll("#choices button").length,
      leaks,
    };
  });

  await mCtx.close();

  // Composite side-by-side summary (Desktop + Phone)
  const compCtx = await browser.newContext({ viewport: { width: 1460, height: 640 } });
  const compPage = await compCtx.newPage();
  const b1 = readFileSync(resolve(OUT, "01-desktop-weapon-storage.png")).toString("base64");
  const b2 = readFileSync(resolve(OUT, "02-phone-weapon-storage.png")).toString("base64");
  await compPage.setContent(`<!doctype html><html><body style="margin:0;padding:20px;background:#081012;color:#f5ebd6;font-family:system-ui,sans-serif">
    <h1 style="margin:0 0 14px;font-size:19px;color:#e7c27a">Issue #205 — Readable Weapon Storage Between Encounters (Desktop 1280×820 & Phone 390×700)</h1>
    <div style="display:grid;grid-template-columns:2.4fr 1fr;gap:14px;align-items:start">
      <div class="card"><div class="cap">DESKTOP (1280×820) — AFTER CONTINUE · STORED, EQUIPPED & DROP SOURCES</div><img src="data:image/png;base64,${b1}"></div>
      <div class="card"><div class="cap">PHONE (390×700) — PAUSE → ARMORY</div><img src="data:image/png;base64,${b2}"></div>
    </div>
    <style>.card{background:#121e20;border:1px solid #e7c27a55;border-radius:8px;overflow:hidden}.cap{padding:8px 11px;font-size:11px;font-weight:700;letter-spacing:.05em;color:#f3d997;border-bottom:1px solid #ffffff16}img{display:block;width:100%;height:auto}</style>
  </body></html>`);
  await compPage.screenshot({ path: resolve(OUT, "e2e-weapon-storage-summary.png"), fullPage: true });

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    desktop.leaks.length === 0 &&
    mobile.leaks.length === 0 &&
    desktop.checkpointStage === "combat" &&
    desktopAfterClose === "exploring" &&
    desktop.items.some((t) => t.includes("銀龍剣") && t.includes("装備中") && t.includes("入手元：灰旗の守将")) &&
    desktop.items.some((t) => t.includes("血月天子剣") && t.includes("保管中") && t.includes("入手元：記録なし")) &&
    desktop.items.some((t) => t.includes("方天画戟") && t.includes("保管中") && t.includes("必要武器種：戟・槍") && t.includes("入手元：呂布")) &&
    mobile.overflowX === false;

  const report = { ok, desktop, desktopAfterClose, mobile, devtools: { pageErrors, consoleErrors, httpErrors } };
  writeFileSync(resolve(OUT, "e2e-weapon-storage-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
  await compCtx.close();
} finally {
  await browser.close();
  server.close();
}
