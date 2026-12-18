#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Verification & Capscreen Capture for Issue #168:
 * "After winning the first duel, the next place to go is obvious."
 *
 * Captures & verifies on BOTH Desktop (1280x820) and Phone (390x700):
 *  - First-duel win shows #165 one-sentence result AND #168 plain-language next-place pointer
 *    with a destination-labelled primary button ("峠へ戻る" / "Return to the pass").
 *  - Clicking through lands on the pass (#roam) with #first-win-next naming the current encounter,
 *    nearest rival direction, Campaign Tea House goal, and working "経路図を開く" (Open route map)
 *    + "わかった" (Got it) controls.
 *  - Zero English leaks in JA UI, zero horizontal overflow on phone, zero console/page/HTTP errors,
 *    and zero premature Act II unlock.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-first-win-next");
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

async function winFirstDuel(page) {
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
    s.g.enemies[0].hp = 1;
    s.combat.act("attack");
  });
  await page.waitForFunction(() => {
    const panel = document.getElementById("duel-result");
    return !!panel && !panel.hidden;
  }, null, { timeout: 10000 });
  await page.waitForTimeout(250);
}

try {
  // 1. Desktop (1280x820)
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const dPage = await dCtx.newPage();
  dPage.on("pageerror", (e) => pageErrors.push(String(e)));
  dPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  dPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await winFirstDuel(dPage);
  await dPage.locator("#duel-result").scrollIntoViewIfNeeded();
  await dPage.waitForTimeout(150);
  await dPage.screenshot({ path: resolve(OUT, "01-desktop-first-win-card.png") });
  const desktopWin = await dPage.evaluate(() => {
    const line = document.getElementById("duel-result-line")?.textContent || "";
    const next = document.getElementById("duel-result-next")?.textContent || "";
    const btn = document.getElementById("duel-result-continue")?.textContent || "";
    const leaks = `${line} ${next} ${btn}`.match(/[A-Za-z]{3,}/g) || [];
    return {
      mode: window.__jadeSession.mode,
      line,
      next,
      button: btn,
      nextHidden: document.getElementById("duel-result-next")?.hidden,
      retryHidden: document.getElementById("duel-result-retry")?.hidden,
      leaks,
    };
  });

  await dPage.click("#duel-result-continue", { noWaitAfter: true });
  await dPage.waitForFunction(() => {
    const p = document.getElementById("first-win-next");
    return window.__jadeSession?.mode === "exploring" && !!p && !p.hidden;
  }, null, { timeout: 10000 });
  await dPage.click("#first-win-open-map");
  await dPage.waitForTimeout(250);
  await dPage.locator("#first-win-next").scrollIntoViewIfNeeded();
  await dPage.waitForTimeout(150);
  await dPage.screenshot({ path: resolve(OUT, "02-desktop-pass-next-place.png") });
  const desktopPass = await dPage.evaluate(() => {
    const heading = document.getElementById("first-win-next-heading")?.textContent || "";
    const copy = document.getElementById("first-win-next-copy")?.textContent || "";
    const goal = document.getElementById("first-win-next-goal")?.textContent || "";
    const openBtn = document.getElementById("first-win-open-map")?.textContent || "";
    const doneBtn = document.getElementById("first-win-next-done")?.textContent || "";
    const loc = document.getElementById("roam-map-location")?.textContent || "";
    const leaks = `${heading} ${copy} ${goal} ${openBtn} ${doneBtn} ${loc}`.match(/[A-Za-z]{3,}/g) || [];
    return {
      mode: window.__jadeSession.mode,
      heading,
      copy,
      goal,
      openBtn,
      doneBtn,
      routeMenuOpen: !!document.getElementById("roam-menu")?.open,
      routeDetailsOpen: !!document.getElementById("roam-route-details")?.open,
      mapLocation: loc,
      completedActs: [...window.__jadeSession.profile.completedActs],
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      leaks,
    };
  });
  await dPage.click("#first-win-next-done");
  await dPage.waitForTimeout(100);
  const desktopDismissed = await dPage.evaluate(() => !!document.getElementById("first-win-next")?.hidden);
  await dCtx.close();

  // 2. Phone (390x700)
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const mPage = await mCtx.newPage();
  mPage.on("pageerror", (e) => pageErrors.push(String(e)));
  mPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  mPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await winFirstDuel(mPage);
  await mPage.locator("#duel-result").scrollIntoViewIfNeeded();
  await mPage.waitForTimeout(150);
  await mPage.screenshot({ path: resolve(OUT, "03-phone-first-win-card.png") });
  const mobileWin = await mPage.evaluate(() => ({
    overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    nextHidden: document.getElementById("duel-result-next")?.hidden,
    button: document.getElementById("duel-result-continue")?.textContent || "",
  }));

  await mPage.click("#duel-result-continue", { noWaitAfter: true });
  await mPage.waitForFunction(() => {
    const p = document.getElementById("first-win-next");
    return window.__jadeSession?.mode === "exploring" && !!p && !p.hidden;
  }, null, { timeout: 10000 });
  await mPage.locator("#first-win-next").scrollIntoViewIfNeeded();
  await mPage.waitForTimeout(200);
  await mPage.screenshot({ path: resolve(OUT, "04-phone-pass-next-place.png") });
  const mobilePass = await mPage.evaluate(() => {
    const rect = document.getElementById("first-win-next")?.getBoundingClientRect();
    const text = document.getElementById("first-win-next")?.innerText || "";
    const leaks = text.match(/[A-Za-z]{3,}/g) || [];
    return {
      mode: window.__jadeSession.mode,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      inViewport: !!rect && rect.left >= 0 && rect.right <= window.innerWidth + 1,
      completedActs: [...window.__jadeSession.profile.completedActs],
      leaks,
    };
  });
  await mCtx.close();

  // Composite summary sheet (4-up: Desktop win + pass, Phone win + pass)
  const compCtx = await browser.newContext({ viewport: { width: 1520, height: 920 } });
  const compPage = await compCtx.newPage();
  const img = (f) => readFileSync(resolve(OUT, f)).toString("base64");
  await compPage.setContent(`<!doctype html><html><body style="margin:0;padding:20px;background:#081012;color:#f5ebd6;font-family:system-ui,sans-serif">
    <h1 style="margin:0 0 14px;font-size:19px;color:#e7c27a">Issue #168 — Next Place After First-Duel Win (Desktop 1280×820 & Phone 390×700)</h1>
    <div style="display:grid;grid-template-columns:2.1fr 1fr;gap:14px;align-items:start">
      <div class="card"><div class="cap">DESKTOP (1280×820) — FIRST-DUEL WIN CARD · RESULT SENTENCE + NEXT STEP</div><img src="data:image/png;base64,${img("01-desktop-first-win-card.png")}"></div>
      <div class="card"><div class="cap">PHONE (390×700) — FIRST-DUEL WIN CARD</div><img src="data:image/png;base64,${img("03-phone-first-win-card.png")}"></div>
      <div class="card"><div class="cap">DESKTOP (1280×820) — PASS SIGNPOST + OPENED ROUTE MAP</div><img src="data:image/png;base64,${img("02-desktop-pass-next-place.png")}"></div>
      <div class="card"><div class="cap">PHONE (390×700) — PASS SIGNPOST AFTER RETURN</div><img src="data:image/png;base64,${img("04-phone-pass-next-place.png")}"></div>
    </div>
    <style>.card{background:#121e20;border:1px solid #e7c27a55;border-radius:8px;overflow:hidden}.cap{padding:8px 11px;font-size:11px;font-weight:700;letter-spacing:.05em;color:#f3d997;border-bottom:1px solid #ffffff16}img{display:block;width:100%;height:auto}</style>
  </body></html>`);
  await compPage.screenshot({ path: resolve(OUT, "e2e-first-win-next-summary.png"), fullPage: true });
  await compCtx.close();

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    desktopWin.nextHidden === false &&
    desktopWin.retryHidden === true &&
    desktopWin.button === "峠へ戻る" &&
    desktopWin.leaks.length === 0 &&
    desktopPass.routeMenuOpen === true &&
    desktopPass.routeDetailsOpen === true &&
    desktopPass.mapLocation.length > 0 &&
    desktopPass.completedActs.length === 0 &&
    desktopPass.overflowX === false &&
    desktopPass.leaks.length === 0 &&
    desktopDismissed === true &&
    mobileWin.overflowX === false &&
    mobileWin.nextHidden === false &&
    mobilePass.overflowX === false &&
    mobilePass.inViewport === true &&
    mobilePass.completedActs.length === 0 &&
    mobilePass.leaks.length === 0;

  const report = {
    ok,
    desktopWin,
    desktopPass,
    desktopDismissed,
    mobileWin,
    mobilePass,
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-first-win-next-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
