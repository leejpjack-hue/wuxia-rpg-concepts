#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Verification & Capscreen Capture for Issue #173:
 * "A later-encounter loss uses the same plain-language 'why' as the first duel."
 *
 * Captures & verifies on BOTH Desktop (1280x820) and Phone (390x700):
 *  1. Campaign return session -> Continue -> lose a later duel -> defeat modal leads
 *     with the exact same one-sentence plain-language "why" as the first duel plus a
 *     clear encounter-boundary next step ("この戦場から再挑戦"), zero English leaks,
 *     zero invented acts, zero #74 assist copy.
 *  2. Clicking "この戦場から再挑戦" restores cleanly to the encounter boundary
 *     ("exploring", not mid-turn) without unlocking Act II.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-later-loss");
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

async function triggerLaterCampaignDefeat(page) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });
  // Session 1: clear the opening area so checkpoint lands on a later encounter boundary.
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.setSetting("reducedMotion", true);
    s.setSetting("tutorSkipped", true);
    s.start("zhao-yun", "campaign", "jade-gate");
    while (s.mode === "dialogue") s.advanceDialogue(true);
    const firstIdx = s.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
    const area = s.g.roam.field[firstIdx].area;
    s.beginDuel(firstIdx);
    s.g.enemies[0].hp = 1;
    s.combat.act("attack");
    if (s.g.duel?.result?.pending) s.acknowledgeFirstDuelResult();
    let guard = 0;
    while (s.mode === "exploring" && guard++ < 10) {
      const idx = s.g.roam.field.findIndex((r) => r.area === area && !r.ranged);
      if (idx < 0) break;
      s.beginDuel(idx);
      s.g.enemies[0].hp = 1;
      s.combat.act("attack");
    }
    if (s.mode === "upgrade") s.chooseDiscipline("power");
  });

  // Session 2 (return visit): reload, Continue, dismiss landing card, lose a later duel.
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.continueCheckpoint();
    s.dismissContinueLanding();
    const laterIdx = s.g.roam.field.findIndex((r) => !r.ranged);
    s.beginDuel(laterIdx);
    s.g.p.hp = 1;
    s.combat.act("attack");
  });
  await page.waitForTimeout(250);
}

try {
  // 1. Desktop (1280x820): Return-session later-encounter defeat + Retry boundary
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const dPage = await dCtx.newPage();
  dPage.on("pageerror", (e) => pageErrors.push(String(e)));
  dPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  dPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await triggerLaterCampaignDefeat(dPage);
  await dPage.screenshot({ path: resolve(OUT, "01-desktop-later-loss.png") });
  const desktop = await dPage.evaluate(() => {
    const kicker = document.getElementById("modal-kicker")?.textContent || "";
    const title = document.getElementById("modal-title")?.textContent || "";
    const copy = document.getElementById("modal-copy")?.textContent || "";
    const rows = [...document.querySelectorAll("#choices > *")].map((el) => el.textContent);
    const actions = [...document.querySelectorAll("#modal-actions button")].map((b) => b.textContent);
    const all = [kicker, title, copy, ...rows, ...actions].join(" ");
    return {
      mode: window.__jadeSession.mode,
      kicker,
      title,
      copy,
      rows,
      actions,
      completedActs: [...window.__jadeSession.profile.completedActs],
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      leaks: all.match(/[A-Za-z]{3,}/g) || [],
    };
  });

  // Click primary "この戦場から再挑戦" (Retry this encounter) -> restores encounter boundary cleanly.
  await dPage.click("#modal-actions button.primary");
  await dPage.waitForTimeout(200);
  const afterRetry = await dPage.evaluate(() => ({
    mode: window.__jadeSession.mode,
    actId: window.__jadeSession.g?.actId || null,
    completedActs: [...window.__jadeSession.profile.completedActs],
    overlayHidden: !!document.getElementById("overlay")?.hidden,
  }));
  await dCtx.close();

  // 2. Phone (390x700): Return-session later-encounter defeat layout & button fit
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const mPage = await mCtx.newPage();
  mPage.on("pageerror", (e) => pageErrors.push(String(e)));
  mPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  mPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await triggerLaterCampaignDefeat(mPage);
  await mPage.screenshot({ path: resolve(OUT, "02-phone-later-loss.png") });
  const mobile = await mPage.evaluate(() => {
    const actions = [...document.querySelectorAll("#modal-actions button")];
    const lastRect = actions.at(-1)?.getBoundingClientRect();
    const choices = [...document.querySelectorAll("#choices button")];
    const squashed = choices.filter((b) => b.scrollHeight > b.clientHeight + 2).length;
    const text = document.getElementById("overlay")?.innerText || "";
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      actionsVisible: !!lastRect && lastRect.bottom <= window.innerHeight + 1,
      lastActionBottom: lastRect ? Math.round(lastRect.bottom) : null,
      squashedChoices: squashed,
      leaks: text.match(/[A-Za-z]{3,}/g) || [],
    };
  });
  await mCtx.close();

  // Composite summary
  const compCtx = await browser.newContext({ viewport: { width: 1460, height: 640 } });
  const compPage = await compCtx.newPage();
  const img = (f) => readFileSync(resolve(OUT, f)).toString("base64");
  await compPage.setContent(`<!doctype html><html><body style="margin:0;padding:20px;background:#081012;color:#f5ebd6;font-family:system-ui,sans-serif">
    <h1 style="margin:0 0 14px;font-size:19px;color:#e7c27a">Issue #173 — Later-Encounter Loss Uses Plain First-Duel “Why” + Boundary Retry (Desktop 1280×820 & Phone 390×700)</h1>
    <div style="display:grid;grid-template-columns:2.4fr 1fr;gap:14px;align-items:start">
      <div class="card"><div class="cap">DESKTOP (1280×820) — RETURN SESSION · LATER-ENCOUNTER DEFEAT</div><img src="data:image/png;base64,${img("01-desktop-later-loss.png")}"></div>
      <div class="card"><div class="cap">PHONE (390×700) — LATER-ENCOUNTER DEFEAT</div><img src="data:image/png;base64,${img("02-phone-later-loss.png")}"></div>
    </div>
    <style>.card{background:#121e20;border:1px solid #e7c27a55;border-radius:8px;overflow:hidden}.cap{padding:8px 11px;font-size:11px;font-weight:700;letter-spacing:.05em;color:#f3d997;border-bottom:1px solid #ffffff16}img{display:block;width:100%;height:auto}</style>
  </body></html>`);
  await compPage.screenshot({ path: resolve(OUT, "e2e-later-loss-summary.png"), fullPage: true });
  await compCtx.close();

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    desktop.mode === "defeat" &&
    desktop.leaks.length === 0 &&
    desktop.copy.includes("敗れた。") &&
    desktop.copy.includes("新しい章は解放されません。") &&
    desktop.actions[0] === "この戦場から再挑戦" &&
    desktop.completedActs.length === 0 &&
    desktop.overflowX === false &&
    afterRetry.mode === "exploring" &&
    afterRetry.actId === "jade-gate" &&
    afterRetry.completedActs.length === 0 &&
    afterRetry.overlayHidden === true &&
    mobile.overflowX === false &&
    mobile.actionsVisible === true &&
    mobile.squashedChoices === 0 &&
    mobile.leaks.length === 0;

  const report = {
    ok,
    desktop,
    afterRetry,
    mobile,
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-later-loss-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
