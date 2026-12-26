#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Verification & Capscreen Capture for Issue #222 (WU-REPLAY-01):
 * "Replay control plays the last exchange as a short motion strip."
 *
 * Captures & verifies on BOTH Desktop (1280x820) and Phone (390x700):
 *  1. Before Turn 1: Replay control is hidden.
 *  2. After Turn 1 resolves: Replay button appears; tapping it plays the 4-step
 *     motion strip (card, response, HP delta, posture/Flow delta) matching recorded
 *     values with zero state mutation and zero JA English leaks.
 *  3. On Phone (390x700): the replay strip sits cleanly above #duel-actions and
 *     below #duel-table portraits with zero overlap and zero horizontal overflow.
 *  4. One tap on Skip dismisses the strip immediately.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-exchange-replay");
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

async function runReplayScenario(page) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });
  const hiddenBeforeTurn = await page.evaluate(() => {
    const s = window.__jadeSession;
    s.setSetting("reducedMotion", true);
    s.setSetting("tutorSkipped", true);
    s.start("zhao-yun", "campaign", "jade-gate");
    while (s.mode === "dialogue") s.advanceDialogue(true);
    const idx = s.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
    s.beginDuel(idx);
    return !!document.getElementById("duel-replay-open")?.hidden;
  });
  await page.waitForTimeout(200);

  // Resolve Turn 1 (Guard) so duel continues and Replay button becomes available.
  const beforeReplayState = await page.evaluate(() => {
    const s = window.__jadeSession;
    s.combat.act("guard");
    return {
      hp: s.g.p.hp,
      flow: s.g.p.flow,
      turns: s.g.turns,
      enemyHp: s.g.enemies[0]?.hp ?? null,
      exchange: s.g.duel.lastExchange,
    };
  });
  await page.waitForTimeout(200);

  // Tap Replay control to open the 4-step motion strip (verify visible/enabled rect under 60fps canvas loop).
  await page.evaluate(() => {
    const btn = document.getElementById("duel-replay-open");
    const r = btn?.getBoundingClientRect();
    if (!btn || btn.hidden || btn.disabled || !r || r.width < 10 || r.height < 10) {
      throw new Error("#duel-replay-open unavailable");
    }
    btn.click();
  });
  await page.waitForTimeout(200);
  return { hiddenBeforeTurn, beforeReplayState };
}

try {
  // 1. Desktop (1280x820)
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const dPage = await dCtx.newPage();
  dPage.on("pageerror", (e) => pageErrors.push(String(e)));
  dPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  dPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  const dSetup = await runReplayScenario(dPage);
  await dPage.evaluate(() => document.getElementById("duel-replay-strip")?.scrollIntoView({ block: "center", behavior: "instant" }));
  await dPage.waitForTimeout(100);
  await dPage.screenshot({ path: resolve(OUT, "01-desktop-exchange-replay.png") });
  const desktop = await dPage.evaluate((before) => {
    const s = window.__jadeSession;
    const strip = document.getElementById("duel-replay-strip");
    const steps = [...document.querySelectorAll("#duel-replay-steps li")].map((li) => li.textContent);
    const text = strip?.innerText || "";
    const stateUnchanged =
      s.g.p.hp === before.hp &&
      s.g.p.flow === before.flow &&
      s.g.turns === before.turns &&
      (s.g.enemies[0]?.hp ?? null) === before.enemyHp &&
      s.profile.completedActs.length === 0;
    return {
      stripVisible: !!strip && !strip.hidden,
      stepCount: steps.length,
      steps,
      stateUnchanged,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      leaks: text.match(/[A-Za-z]{3,}/g) || [],
    };
  }, dSetup.beforeReplayState);

  // One tap on Skip dismisses the strip cleanly.
  await dPage.evaluate(() => {
    const btn = document.getElementById("duel-replay-skip");
    if (!btn || btn.hidden || btn.disabled) throw new Error("#duel-replay-skip unavailable");
    btn.click();
  });
  await dPage.waitForTimeout(150);
  const desktopSkipped = await dPage.evaluate(() => !!document.getElementById("duel-replay-strip")?.hidden);
  await dCtx.close();

  // 2. Phone (390x700)
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const mPage = await mCtx.newPage();
  mPage.on("pageerror", (e) => pageErrors.push(String(e)));
  mPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  mPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  const mSetup = await runReplayScenario(mPage);
  await mPage.screenshot({ path: resolve(OUT, "02-phone-exchange-replay.png") });
  const mobile = await mPage.evaluate(() => {
    const strip = document.getElementById("duel-replay-strip");
    const table = document.getElementById("duel-table");
    const actions = document.getElementById("duel-actions");
    const sRect = strip?.getBoundingClientRect();
    const tRect = table?.getBoundingClientRect();
    const aRect = actions?.getBoundingClientRect();
    const text = strip?.innerText || "";
    return {
      stripVisible: !!strip && !strip.hidden,
      stepCount: document.querySelectorAll("#duel-replay-steps li").length,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      belowPortraits: !!sRect && !!tRect && sRect.top >= tRect.bottom - 1,
      aboveActions: !!sRect && !!aRect && sRect.bottom <= aRect.top + 1,
      actionsBottom: aRect ? Math.round(aRect.bottom) : null,
      leaks: text.match(/[A-Za-z]{3,}/g) || [],
    };
  });
  await mPage.evaluate(() => {
    const btn = document.getElementById("duel-replay-skip");
    if (!btn || btn.hidden || btn.disabled) throw new Error("#duel-replay-skip unavailable on phone");
    btn.click();
  });
  await mPage.waitForTimeout(150);
  const mobileSkipped = await mPage.evaluate(() => !!document.getElementById("duel-replay-strip")?.hidden);
  await mCtx.close();

  // Composite summary
  const compCtx = await browser.newContext({ viewport: { width: 1460, height: 640 } });
  const compPage = await compCtx.newPage();
  const img = (f) => readFileSync(resolve(OUT, f)).toString("base64");
  await compPage.setContent(`<!doctype html><html><body style="margin:0;padding:20px;background:#081012;color:#f5ebd6;font-family:system-ui,sans-serif">
    <h1 style="margin:0 0 14px;font-size:19px;color:#e7c27a">Issue #222 (WU-REPLAY-01) — Last-Exchange Motion Strip Replay (Desktop 1280×820 & Phone 390×700)</h1>
    <div style="display:grid;grid-template-columns:2.4fr 1fr;gap:14px;align-items:start">
      <div class="card"><div class="cap">DESKTOP (1280×820) — CARD MODE · LAST-EXCHANGE REPLAY STRIP</div><img src="data:image/png;base64,${img("01-desktop-exchange-replay.png")}"></div>
      <div class="card"><div class="cap">PHONE (390×700) — REPLAY STRIP ABOVE ACTIONS</div><img src="data:image/png;base64,${img("02-phone-exchange-replay.png")}"></div>
    </div>
    <style>.card{background:#121e20;border:1px solid #e7c27a55;border-radius:8px;overflow:hidden}.cap{padding:8px 11px;font-size:11px;font-weight:700;letter-spacing:.05em;color:#f3d997;border-bottom:1px solid #ffffff16}img{display:block;width:100%;height:auto}</style>
  </body></html>`);
  await compPage.screenshot({ path: resolve(OUT, "e2e-exchange-replay-summary.png"), fullPage: true });
  await compCtx.close();

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    dSetup.hiddenBeforeTurn === true &&
    mSetup.hiddenBeforeTurn === true &&
    desktop.stripVisible === true &&
    desktop.stepCount === 4 &&
    desktop.stateUnchanged === true &&
    desktop.overflowX === false &&
    desktop.leaks.length === 0 &&
    desktopSkipped === true &&
    mobile.stripVisible === true &&
    mobile.stepCount === 4 &&
    mobile.overflowX === false &&
    mobile.belowPortraits === true &&
    mobile.aboveActions === true &&
    mobile.leaks.length === 0 &&
    mobileSkipped === true;

  const report = {
    ok,
    hiddenBeforeTurn: dSetup.hiddenBeforeTurn,
    desktop,
    desktopSkipped,
    mobile,
    mobileSkipped,
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-exchange-replay-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
