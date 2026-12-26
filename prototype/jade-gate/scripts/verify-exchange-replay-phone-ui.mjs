#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Verification & Capscreen Capture for Issue #224 (WU-REPLAY-03):
 * "Replay works on phone without covering action buttons."
 *
 * Captures & verifies on BOTH Phone (390x700) and Desktop (1280x820):
 *  1. Phone (390x700) with Replay open:
 *     - Strip sits strictly below #duel-table portraits and above #duel-actions.
 *     - ALL 4 core action buttons stay inside the 700px viewport (bottom <= 700)
 *       AND elementFromPoint hit-testing confirms the strip NEVER covers any action button.
 *     - Tapping an action button while Replay is open resolves the turn and dismisses Replay.
 *  2. OS prefers-reduced-motion: reduce (even when in-game reducedMotion is false!):
 *     - Replay renders all 4 steps immediately as still frames ("still") in order 1-4.
 *  3. Desktop (1280x820) layout stays unchanged apart from the strip.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-replay-phone");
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

async function enterDuelAndAttack(page, { settingReduced = false } = {}) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });
  await page.evaluate((red) => {
    const s = window.__jadeSession;
    s.setSetting("reducedMotion", red);
    s.setSetting("tutorSkipped", true);
    s.start("zhao-yun", "campaign", "jade-gate");
    while (s.mode === "dialogue") s.advanceDialogue(true);
    const idx = s.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
    s.beginDuel(idx);
    s.combat.act("attack");
  }, settingReduced);
  await page.waitForTimeout(200);
}

try {
  // 1. Phone (390x700) with OS prefers-reduced-motion: reduce (in-game reducedMotion = false!)
  const mCtx = await browser.newContext({
    viewport: { width: 390, height: 700 },
    reducedMotion: "reduce",
  });
  const mPage = await mCtx.newPage();
  mPage.on("pageerror", (e) => pageErrors.push(String(e)));
  mPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  mPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await enterDuelAndAttack(mPage, { settingReduced: false });
  await mPage.evaluate(() => document.getElementById("duel-replay-open")?.click());
  await mPage.waitForTimeout(200);
  await mPage.screenshot({ path: resolve(OUT, "01-phone-replay-unblocked.png"), animations: "disabled", timeout: 60000 });

  const phone = await mPage.evaluate(() => {
    const strip = document.getElementById("duel-replay-strip");
    const table = document.getElementById("duel-table");
    const actions = document.getElementById("duel-actions");
    const sRect = strip?.getBoundingClientRect();
    const tRect = table?.getBoundingClientRect();
    const aRect = actions?.getBoundingClientRect();
    const coreButtons = ["card-attack", "card-guard", "card-technique", "card-tea"].map((id) => {
      const btn = document.getElementById(id);
      const r = btn?.getBoundingClientRect();
      const cx = r ? r.left + r.width / 2 : -1;
      const cy = r ? r.top + r.height / 2 : -1;
      const topEl = (cx >= 0 && cy >= 0 && cy < window.innerHeight) ? document.elementFromPoint(cx, cy) : null;
      const unblocked = !!topEl && (topEl === btn || btn.contains(topEl));
      return {
        id,
        inViewport: !!r && r.top >= 0 && r.bottom <= window.innerHeight + 1,
        bottom: r ? Math.round(r.bottom) : null,
        unblocked,
      };
    });
    const steps = [...document.querySelectorAll("#duel-replay-steps li")];
    const states = steps.map((li) => li.dataset.state);
    const numbers = steps.map((li) => li.querySelector(".replay-step-num")?.textContent || "");
    const opacities = steps.map((li) => Number(getComputedStyle(li).opacity));
    const allText = strip?.innerText || "";
    return {
      stripVisible: !!strip && !strip.hidden,
      reducedAttr: strip?.dataset?.reducedMotion,
      states,
      numbers,
      opacities,
      belowPortraits: !!sRect && !!tRect && sRect.top >= tRect.bottom - 1,
      aboveActions: !!sRect && !!aRect && sRect.bottom <= aRect.top + 1,
      actionsBottom: aRect ? Math.round(aRect.bottom) : null,
      coreButtons,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      leaks: allText.match(/[A-Za-z]{3,}/g) || [],
    };
  });

  // Verify tapping an action button directly while Replay is open dismisses Replay without being blocked.
  await mPage.evaluate(() => document.getElementById("card-guard")?.click());
  await mPage.waitForTimeout(250);
  const afterActionTap = await mPage.evaluate(() => ({
    stripHidden: !!document.getElementById("duel-replay-strip")?.hidden,
    bodyHasOpenClass: document.body.classList.contains("duel-replay-open"),
    turns: window.__jadeSession.g.turns,
  }));
  await mCtx.close();

  // 2. Desktop (1280x820): verify desktop layout unchanged apart from the strip.
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const dPage = await dCtx.newPage();
  dPage.on("pageerror", (e) => pageErrors.push(String(e)));
  dPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  dPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await enterDuelAndAttack(dPage, { settingReduced: true });
  const desktopBefore = await dPage.evaluate(() => {
    const t = document.getElementById("duel-table")?.getBoundingClientRect();
    const a = document.getElementById("duel-actions");
    const actionsCols = a ? getComputedStyle(a).gridTemplateColumns.split(" ").length : 0;
    return { tableHeight: t ? Math.round(t.height) : null, actionsCols };
  });
  await dPage.evaluate(() => document.getElementById("duel-replay-open")?.click());
  await dPage.waitForTimeout(200);
  await dPage.evaluate(() => document.getElementById("duel-replay-strip")?.scrollIntoView({ block: "center", behavior: "instant" }));
  await dPage.waitForTimeout(100);
  await dPage.screenshot({ path: resolve(OUT, "02-desktop-replay-unchanged.png"), animations: "disabled", timeout: 60000 });
  const desktopAfter = await dPage.evaluate(() => {
    const t = document.getElementById("duel-table")?.getBoundingClientRect();
    const s = document.getElementById("duel-replay-strip")?.getBoundingClientRect();
    const aEl = document.getElementById("duel-actions");
    const a = aEl?.getBoundingClientRect();
    const cols = getComputedStyle(document.getElementById("duel-replay-steps")).gridTemplateColumns.split(" ").length;
    const actionsCols = aEl ? getComputedStyle(aEl).gridTemplateColumns.split(" ").length : 0;
    return {
      tableHeight: t ? Math.round(t.height) : null,
      actionsCols,
      gridCols: cols,
      belowPortraits: !!s && !!t && s.top >= t.bottom - 1,
      aboveActions: !!s && !!a && s.bottom <= a.top + 1,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
  await dCtx.close();

  // Composite summary
  const compCtx = await browser.newContext({ viewport: { width: 1460, height: 640 } });
  const compPage = await compCtx.newPage();
  const img = (f) => readFileSync(resolve(OUT, f)).toString("base64");
  await compPage.setContent(`<!doctype html><html><body style="margin:0;padding:20px;background:#081012;color:#f5ebd6;font-family:system-ui,sans-serif">
    <h1 style="margin:0 0 14px;font-size:19px;color:#e7c27a">Issue #224 (WU-REPLAY-03) — Phone Replay Above Unblocked Action Deck & OS Reduced-Motion Still Frames</h1>
    <div style="display:grid;grid-template-columns:1fr 2.4fr;gap:14px;align-items:start">
      <div class="card"><div class="cap">PHONE (390×700) · OS REDUCED MOTION — ALL 4 ACTIONS IN VIEWPORT & UNBLOCKED</div><img src="data:image/png;base64,${img("01-phone-replay-unblocked.png")}"></div>
      <div class="card"><div class="cap">DESKTOP (1280×820) — LAYOUT UNCHANGED APART FROM STRIP</div><img src="data:image/png;base64,${img("02-desktop-replay-unchanged.png")}"></div>
    </div>
    <style>.card{background:#121e20;border:1px solid #e7c27a55;border-radius:8px;overflow:hidden}.cap{padding:8px 11px;font-size:11px;font-weight:700;letter-spacing:.05em;color:#f3d997;border-bottom:1px solid #ffffff16}img{display:block;width:100%;height:auto}</style>
  </body></html>`);
  await compPage.screenshot({ path: resolve(OUT, "e2e-replay-phone-summary.png"), fullPage: true });
  await compCtx.close();

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    phone.stripVisible === true &&
    phone.reducedAttr === "true" &&
    JSON.stringify(phone.states) === JSON.stringify(["still", "still", "still", "still"]) &&
    JSON.stringify(phone.numbers) === JSON.stringify(["1", "2", "3", "4"]) &&
    phone.opacities.every((o) => o === 1) &&
    phone.belowPortraits === true &&
    phone.aboveActions === true &&
    phone.coreButtons.every((b) => b.inViewport && b.unblocked) &&
    phone.overflowX === false &&
    phone.leaks.length === 0 &&
    afterActionTap.stripHidden === true &&
    afterActionTap.bodyHasOpenClass === false &&
    Math.abs(desktopBefore.tableHeight - desktopAfter.tableHeight) <= 4 &&
    desktopBefore.actionsCols === desktopAfter.actionsCols &&
    desktopAfter.gridCols === 4 &&
    desktopAfter.belowPortraits === true &&
    desktopAfter.aboveActions === true &&
    desktopAfter.overflowX === false;

  const report = {
    ok,
    phone,
    afterActionTap,
    desktopBefore,
    desktopAfter,
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-replay-phone-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
