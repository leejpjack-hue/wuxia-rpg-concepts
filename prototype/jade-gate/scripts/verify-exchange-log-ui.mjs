#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Verification & Capscreen Capture for Issue #217 (WU-CARD-176):
 * "During a Card Mode duel, a compact 1-line exchange log shows what just happened."
 *
 * Captures & verifies on BOTH Desktop (1280x820) and Phone (390x700):
 *  1. Before Turn 1: last-exchange line is hidden.
 *  2. After each card resolution: the compact line updates in #173 why vocabulary.
 *  3. Expanding shows the current duel's turn history; a new duel resets it.
 *  4. The line sits below portraits and above action buttons with zero overlap.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-exchange-log");
mkdirSync(OUT, { recursive: true });

const pwPath = [
  resolve(ROOT, "../../.worktrees/tools/node_modules/playwright-core/index.mjs"),
  resolve(ROOT, "../../.worktrees/tools/node_modules/playwright-core/index.js"),
  "/tmp/pw-tools/node_modules/playwright-core/index.mjs",
  "/tmp/pw-tools/node_modules/playwright-core/index.js",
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
const launchOpts = { headless: true, args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"] };
if (existsSync("/usr/bin/google-chrome")) launchOpts.executablePath = "/usr/bin/google-chrome";
const browser = await chromium.launch(launchOpts);

const pageErrors = [];
const consoleErrors = [];
const httpErrors = [];

function attachLogs(page) {
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/favicon\.ico|Failed to load resource/.test(m.text())) consoleErrors.push(m.text());
  });
  page.on("response", (r) => {
    if (r.status() >= 400 && !/favicon\.ico/.test(r.url())) httpErrors.push(`${r.status()} ${r.url()}`);
  });
}

async function startDuel(page) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });
  return page.evaluate(() => {
    const s = window.__jadeSession;
    s.setSetting("language", "en");
    s.setSetting("reducedMotion", true);
    s.setSetting("tutorSkipped", true);
    s.start("zhao-yun", "campaign", "jade-gate");
    while (s.mode === "dialogue") s.advanceDialogue(true);
    const idx = s.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
    s.beginDuel(idx);
    return {
      hiddenBefore: !!document.getElementById("duel-exchange-log")?.hidden,
      lastExchange: s.g.duel.lastExchange,
    };
  });
}

async function resolveTurn(page, action) {
  return page.evaluate((act) => {
    const s = window.__jadeSession;
    s.combat.act(act);
    const log = document.getElementById("duel-exchange-log");
    const line = document.getElementById("duel-exchange-line");
    return {
      line: line?.textContent || "",
      hidden: !!log?.hidden,
      historyLen: s.g.duel.exchangeHistory?.length || 0,
      lastCard: s.g.duel.lastExchange?.heroCard || null,
      rival: s.g.enemies[0]?.name || null,
    };
  }, action);
}

function layoutCheck() {
  const log = document.getElementById("duel-exchange-log");
  const table = document.getElementById("duel-table");
  const actions = document.getElementById("duel-actions");
  const hero = document.getElementById("hero-card");
  const enemy = document.getElementById("enemy-card");
  const film = document.querySelector(".strike-film");
  const logRect = log?.getBoundingClientRect();
  const tableRect = table?.getBoundingClientRect();
  const actionsRect = actions?.getBoundingClientRect();
  const heroRect = hero?.getBoundingClientRect();
  const enemyRect = enemy?.getBoundingClientRect();
  const filmRect = film && !film.hidden ? film.getBoundingClientRect() : null;
  const overlaps = (a, b) => !!a && !!b && !(a.bottom <= b.top + 1 || a.top >= b.bottom - 1 || a.right <= b.left + 1 || a.left >= b.right - 1);
  const actionButtons = [...document.querySelectorAll("#duel-actions button")].filter((btn) => !btn.hidden);
  const coveredButtons = actionButtons.filter((btn) => overlaps(logRect, btn.getBoundingClientRect())).map((btn) => btn.id);
  return {
    logVisible: !!log && !log.hidden,
    line: document.getElementById("duel-exchange-line")?.textContent || "",
    belowPortraits: !!logRect && !!tableRect && logRect.top >= tableRect.bottom - 1,
    aboveActions: !!logRect && !!actionsRect && logRect.bottom <= actionsRect.top + 1,
    overlapsHero: overlaps(logRect, heroRect),
    overlapsEnemy: overlaps(logRect, enemyRect),
    overlapsFilm: overlaps(logRect, filmRect),
    coveredButtons,
    overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    historyHidden: !!document.getElementById("duel-exchange-history")?.hidden,
    historyCount: document.querySelectorAll("#duel-exchange-history li").length,
  };
}

try {
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const dPage = await dCtx.newPage();
  attachLogs(dPage);
  const dStart = await startDuel(dPage);
  await dPage.waitForTimeout(150);
  const dTurn1 = await resolveTurn(dPage, "guard");
  await dPage.waitForTimeout(150);
  await dPage.evaluate(() => document.getElementById("duel-exchange-log")?.scrollIntoView({ block: "center", behavior: "instant" }));
  await dPage.screenshot({ path: resolve(OUT, "01-desktop-last-exchange.png") });
  const dTurn2 = await resolveTurn(dPage, "attack");
  await dPage.evaluate(() => document.getElementById("duel-exchange-toggle")?.click());
  await dPage.waitForTimeout(100);
  await dPage.screenshot({ path: resolve(OUT, "02-desktop-history-expanded.png") });
  const desktop = await dPage.evaluate(layoutCheck);
  const desktopExpanded = await dPage.evaluate(() => ({
    expanded: document.getElementById("duel-exchange-toggle")?.getAttribute("aria-expanded"),
    historyCount: document.querySelectorAll("#duel-exchange-history li").length,
    lines: [...document.querySelectorAll("#duel-exchange-history li span")].map((n) => n.textContent),
  }));
  await dPage.evaluate(() => {
    const s = window.__jadeSession;
    s.setSetting("reducedMotion", false);
    s.g.p.flow = 100;
    const tech = document.getElementById("card-technique");
    tech?.click();
    tech?.click();
  });
  await dPage.waitForTimeout(700);
  await dPage.screenshot({ path: resolve(OUT, "05-desktop-cutin-no-overlap.png") });
  const desktopCutin = await dPage.evaluate(() => {
    const film = document.querySelector(".strike-film");
    const log = document.getElementById("duel-exchange-log");
    const table = document.getElementById("duel-table");
    const filmRect = film && !film.hidden ? film.getBoundingClientRect() : null;
    const logRect = log?.getBoundingClientRect();
    const tableRect = table?.getBoundingClientRect();
    const overlaps = (a, b) => !!a && !!b && !(a.bottom <= b.top + 1 || a.top >= b.bottom - 1 || a.right <= b.left + 1 || a.left >= b.right - 1);
    return {
      filmVisible: !!film && !film.hidden,
      logVisible: !!log && !log.hidden,
      belowPortraits: !!logRect && !!tableRect && logRect.top >= tableRect.bottom - 1,
      overlapsFilm: overlaps(logRect, filmRect),
    };
  });
  await dPage.waitForTimeout(4500);
  const desktopReset = await dPage.evaluate(() => {
    const s = window.__jadeSession;
    while (s.mode === "playing" && s.g.enemies[0]?.hp > 0 && s.g.p.hp > 0) {
      if (!s.combat.act(s.g.p.flow >= 25 ? "technique" : "attack")) s.combat.act("guard");
    }
    if (s.g.duel?.result?.pending) s.acknowledgeFirstDuelResult();
    const idx = s.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
    s.beginDuel(idx);
    return {
      hidden: !!document.getElementById("duel-exchange-log")?.hidden,
      historyLen: s.g.duel.exchangeHistory?.length || 0,
      lastExchange: s.g.duel.lastExchange,
    };
  });
  await dCtx.close();

  const mCtx = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const mPage = await mCtx.newPage();
  attachLogs(mPage);
  const mStart = await startDuel(mPage);
  await mPage.waitForTimeout(150);
  const mTurn1 = await resolveTurn(mPage, "guard");
  await mPage.waitForTimeout(150);
  await mPage.screenshot({ path: resolve(OUT, "03-phone-last-exchange.png") });
  const phone = await mPage.evaluate(layoutCheck);
  await resolveTurn(mPage, "attack");
  await mPage.evaluate(() => document.getElementById("duel-exchange-toggle")?.click());
  await mPage.waitForTimeout(100);
  await mPage.screenshot({ path: resolve(OUT, "04-phone-history-expanded.png") });
  const phoneExpanded = await mPage.evaluate(layoutCheck);
  await mCtx.close();

  const compCtx = await browser.newContext({ viewport: { width: 1460, height: 980 } });
  const compPage = await compCtx.newPage();
  const img = (f) => readFileSync(resolve(OUT, f)).toString("base64");
  await compPage.setContent(`<!doctype html><html><body style="margin:0;padding:20px;background:#081012;color:#f5ebd6;font-family:system-ui,sans-serif">
    <h1 style="margin:0 0 14px;font-size:19px;color:#e7c27a">Issue #217 (WU-CARD-176) — Compact last-exchange line (Desktop 1280×820 & Phone 390×700)</h1>
    <div style="display:grid;grid-template-columns:1.4fr 1fr;gap:14px;align-items:start">
      <div class="card"><div class="cap">DESKTOP — LAST EXCHANGE AFTER GUARD</div><img src="data:image/png;base64,${img("01-desktop-last-exchange.png")}"></div>
      <div class="card"><div class="cap">PHONE — LAST EXCHANGE ABOVE ACTIONS</div><img src="data:image/png;base64,${img("03-phone-last-exchange.png")}"></div>
      <div class="card"><div class="cap">DESKTOP — EXPANDED TURN HISTORY</div><img src="data:image/png;base64,${img("02-desktop-history-expanded.png")}"></div>
      <div class="card"><div class="cap">PHONE — EXPANDED TURN HISTORY</div><img src="data:image/png;base64,${img("04-phone-history-expanded.png")}"></div>
      <div class="card"><div class="cap">DESKTOP — SAKUGA CUT-IN DOES NOT COVER THE LINE</div><img src="data:image/png;base64,${img("05-desktop-cutin-no-overlap.png")}"></div>
    </div>
    <style>.card{background:#121e20;border:1px solid #e7c27a55;border-radius:8px;overflow:hidden}.cap{padding:8px 11px;font-size:11px;font-weight:700;letter-spacing:.05em;color:#f3d997;border-bottom:1px solid #ffffff16}img{display:block;width:100%;height:auto}</style>
  </body></html>`);
  await compPage.screenshot({ path: resolve(OUT, "e2e-exchange-log-summary.png"), fullPage: true });
  await compCtx.close();

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    dStart.hiddenBefore === true &&
    mStart.hiddenBefore === true &&
    dTurn1.hidden === false &&
    /Your Guard/.test(dTurn1.line) &&
    dTurn2.historyLen === 2 &&
    dTurn2.line !== dTurn1.line &&
    desktop.logVisible === true &&
    desktop.belowPortraits === true &&
    desktop.aboveActions === true &&
    desktop.overlapsHero === false &&
    desktop.overlapsEnemy === false &&
    desktop.coveredButtons.length === 0 &&
    desktop.overflowX === false &&
    desktopExpanded.expanded === "true" &&
    desktopExpanded.historyCount === 2 &&
    desktopCutin.filmVisible === true &&
    desktopCutin.logVisible === true &&
    desktopCutin.belowPortraits === true &&
    desktopCutin.overlapsFilm === false &&
    desktopReset.hidden === true &&
    desktopReset.historyLen === 0 &&
    desktopReset.lastExchange === null &&
    mTurn1.hidden === false &&
    phone.logVisible === true &&
    phone.belowPortraits === true &&
    phone.aboveActions === true &&
    phone.overlapsHero === false &&
    phone.overlapsEnemy === false &&
    phone.coveredButtons.length === 0 &&
    phone.overflowX === false &&
    phoneExpanded.historyCount === 2 &&
    phoneExpanded.coveredButtons.length === 0 &&
    phoneExpanded.aboveActions === true;

  const report = {
    ok,
    dStart,
    dTurn1,
    dTurn2,
    desktop,
    desktopExpanded,
    desktopCutin,
    desktopReset,
    mStart,
    mTurn1,
    phone,
    phoneExpanded,
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-exchange-log-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
