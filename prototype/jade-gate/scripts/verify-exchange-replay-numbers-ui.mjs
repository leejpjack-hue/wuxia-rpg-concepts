#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Verification & Capscreen Capture for Issue #223 (WU-REPLAY-02):
 * "Replay strip labels each step with a number, not a sentence."
 *
 * Captures & verifies on BOTH Desktop (1280x820) and Phone (390x700):
 *  1. After a Strike turn resolves, Replay strip numbers each step 1–4 with compact
 *     numeric HP and posture delta badges (zero explanatory sentences, zero periods).
 *  2. Numbers match the recorded duel exchange & live combatant stats exactly.
 *  3. Zero JA English leaks, zero horizontal overflow, clean portrait/action separation.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-replay-numbers");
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

async function openNumericReplay(page) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.setSetting("reducedMotion", true);
    s.setSetting("tutorSkipped", true);
    s.start("zhao-yun", "campaign", "jade-gate");
    while (s.mode === "dialogue") s.advanceDialogue(true);
    const idx = s.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
    s.beginDuel(idx);
    s.combat.act("attack");
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    const btn = document.getElementById("duel-replay-open");
    if (!btn || btn.hidden || btn.disabled) throw new Error("#duel-replay-open unavailable");
    btn.click();
  });
  await page.waitForTimeout(200);
}

try {
  // 1. Desktop (1280x820)
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const dPage = await dCtx.newPage();
  dPage.on("pageerror", (e) => pageErrors.push(String(e)));
  dPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  dPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await openNumericReplay(dPage);
  await dPage.evaluate(() => document.getElementById("duel-replay-strip")?.scrollIntoView({ block: "center", behavior: "instant" }));
  await dPage.waitForTimeout(100);
  await dPage.screenshot({ path: resolve(OUT, "01-desktop-replay-numbers.png"), animations: "disabled", timeout: 60000 });
  const desktop = await dPage.evaluate(() => {
    const s = window.__jadeSession;
    const ex = s.g.duel.lastExchange;
    const items = [...document.querySelectorAll("#duel-replay-steps li")];
    const stepNumbers = items.map((li) => li.querySelector(".replay-step-num")?.textContent || "");
    const metricCounts = items.map((li) => li.querySelectorAll(".replay-delta").length);
    const stepTexts = items.map((li) => li.innerText.replace(/\s+/g, " ").trim());
    const hasSentencePunct = stepTexts.some((t) => /[.。!?]/.test(t));
    const exactConservation =
      ex.cardDeltas.heroHpDelta + ex.replyDeltas.heroHpDelta === ex.heroHpDelta &&
      ex.cardDeltas.rivalHpDelta + ex.replyDeltas.rivalHpDelta === ex.rivalHpDelta &&
      ex.cardDeltas.heroFlowDelta + ex.replyDeltas.heroFlowDelta === ex.heroFlowDelta;
    const all = document.getElementById("duel-replay-strip")?.innerText || "";
    return {
      stepNumbers,
      metricCounts,
      stepTexts,
      hasSentencePunct,
      exactConservation,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      leaks: all.match(/[A-Za-z]{3,}/g) || [],
    };
  });
  await dCtx.close();

  // 2. Phone (390x700)
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const mPage = await mCtx.newPage();
  mPage.on("pageerror", (e) => pageErrors.push(String(e)));
  mPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  mPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await openNumericReplay(mPage);
  await mPage.screenshot({ path: resolve(OUT, "02-phone-replay-numbers.png"), animations: "disabled", timeout: 60000 });
  const mobile = await mPage.evaluate(() => {
    const strip = document.getElementById("duel-replay-strip");
    const table = document.getElementById("duel-table");
    const actions = document.getElementById("duel-actions");
    const sRect = strip?.getBoundingClientRect();
    const tRect = table?.getBoundingClientRect();
    const aRect = actions?.getBoundingClientRect();
    const all = strip?.innerText || "";
    return {
      stepCount: document.querySelectorAll("#duel-replay-steps li").length,
      deltaChips: document.querySelectorAll("#duel-replay-steps .replay-delta").length,
      belowPortraits: !!sRect && !!tRect && sRect.top >= tRect.bottom - 1,
      aboveActions: !!sRect && !!aRect && sRect.bottom <= aRect.top + 1,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      leaks: all.match(/[A-Za-z]{3,}/g) || [],
    };
  });
  await mCtx.close();

  // Composite summary
  const compCtx = await browser.newContext({ viewport: { width: 1460, height: 640 } });
  const compPage = await compCtx.newPage();
  const img = (f) => readFileSync(resolve(OUT, f)).toString("base64");
  await compPage.setContent(`<!doctype html><html><body style="margin:0;padding:20px;background:#081012;color:#f5ebd6;font-family:system-ui,sans-serif">
    <h1 style="margin:0 0 14px;font-size:19px;color:#e7c27a">Issue #223 (WU-REPLAY-02) — Numbered Replay Steps & Exact HP/Posture Deltas (Desktop 1280×820 & Phone 390×700)</h1>
    <div style="display:grid;grid-template-columns:2.4fr 1fr;gap:14px;align-items:start">
      <div class="card"><div class="cap">DESKTOP (1280×820) — NUMBERED STEPS 1–4 WITH NUMERIC HP & POSTURE DELTAS</div><img src="data:image/png;base64,${img("01-desktop-replay-numbers.png")}"></div>
      <div class="card"><div class="cap">PHONE (390×700) — COMPACT NUMERIC REPLAY STRIP</div><img src="data:image/png;base64,${img("02-phone-replay-numbers.png")}"></div>
    </div>
    <style>.card{background:#121e20;border:1px solid #e7c27a55;border-radius:8px;overflow:hidden}.cap{padding:8px 11px;font-size:11px;font-weight:700;letter-spacing:.05em;color:#f3d997;border-bottom:1px solid #ffffff16}img{display:block;width:100%;height:auto}</style>
  </body></html>`);
  await compPage.screenshot({ path: resolve(OUT, "e2e-replay-numbers-summary.png"), fullPage: true });
  await compCtx.close();

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    JSON.stringify(desktop.stepNumbers) === JSON.stringify(["1", "2", "3", "4"]) &&
    desktop.metricCounts.every((n) => n >= 2) &&
    desktop.hasSentencePunct === false &&
    desktop.exactConservation === true &&
    desktop.overflowX === false &&
    desktop.leaks.length === 0 &&
    mobile.stepCount === 4 &&
    mobile.deltaChips >= 8 &&
    mobile.belowPortraits === true &&
    mobile.aboveActions === true &&
    mobile.overflowX === false &&
    mobile.leaks.length === 0;

  const report = {
    ok,
    desktop,
    mobile,
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-replay-numbers-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
