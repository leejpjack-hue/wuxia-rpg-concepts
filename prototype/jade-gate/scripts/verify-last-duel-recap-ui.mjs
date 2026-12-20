#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Verification & Capscreen Capture for Issue #170:
 * "Player can reopen a plain recap of the last completed duel."
 *
 * Captures & verifies on BOTH Desktop (1280x820) and Phone (390x700):
 *  1. Session 1 completes a duel on Act I (win), then reloads (Session 2 return visit).
 *  2. Menu shows #open-recap ("前回の決闘") separately from Codex ("図鑑").
 *  3. Continue -> Pause -> "前回の決闘" opens the plain-language recap (opponent, outcome,
 *     main reason, place/turns) with zero English leaks, zero horizontal overflow, and unclipped Close.
 *  4. Also checks Tea House modal on Phone (390x700) with the new "前回の決闘" button present
 *     so all 5 actions remain cleanly visible inside the phone viewport.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-last-duel-recap");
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

async function playDuelAndReload(page) {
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
    s.acknowledgeFirstDuelResult();
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => {
    const btn = document.getElementById("continue");
    return !!window.__jadeSession && !!btn && !btn.hidden && !btn.disabled;
  }, null, { polling: 200, timeout: 25000 });
}

try {
  // 1. Desktop (1280x820): Return session -> Continue -> Pause -> Last duel recap
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const dPage = await dCtx.newPage();
  dPage.on("pageerror", (e) => pageErrors.push(String(e)));
  dPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  dPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await playDuelAndReload(dPage);
  const menuRecapVisible = await dPage.evaluate(() => {
    const b = document.getElementById("open-recap");
    return !!b && !b.hidden && b.textContent === "前回の決闘";
  });
  await dPage.click("#continue", { noWaitAfter: true });
  await dPage.waitForTimeout(500);
  await dPage.click("#roam-pause");
  await dPage.waitForTimeout(200);
  await dPage.evaluate(() => {
    const btn = [...document.querySelectorAll("#modal-actions button")].find((b) => b.textContent === "前回の決闘");
    btn?.click();
  });
  await dPage.waitForTimeout(250);
  await dPage.screenshot({ path: resolve(OUT, "01-desktop-last-duel-recap.png") });
  const desktop = await dPage.evaluate(() => {
    const kicker = document.getElementById("modal-kicker")?.textContent || "";
    const title = document.getElementById("modal-title")?.textContent || "";
    const copy = document.getElementById("modal-copy")?.textContent || "";
    const rows = [...document.querySelectorAll("#choices > *")].map((el) => el.textContent);
    const leaks = [kicker, title, copy, ...rows].join(" ").match(/[A-Za-z]{3,}/g) || [];
    return {
      mode: window.__jadeSession.mode,
      kicker,
      title,
      copy,
      rows,
      completedActs: [...window.__jadeSession.profile.completedActs],
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      leaks,
    };
  });
  await dPage.click("#modal-actions button"); // Close -> Pause
  await dPage.waitForTimeout(150);
  await dPage.click("#modal-actions button.primary"); // Resume -> exploring
  await dPage.waitForTimeout(150);
  const desktopAfterClose = await dPage.evaluate(() => window.__jadeSession.mode);
  await dCtx.close();

  // 2. Phone (390x700): Return session -> Continue -> Pause -> Last duel recap + Tea House fit check
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const mPage = await mCtx.newPage();
  mPage.on("pageerror", (e) => pageErrors.push(String(e)));
  mPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  mPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await playDuelAndReload(mPage);
  await mPage.click("#continue", { noWaitAfter: true });
  await mPage.waitForTimeout(500);
  await mPage.click("#roam-pause");
  await mPage.waitForTimeout(200);
  await mPage.evaluate(() => {
    const btn = [...document.querySelectorAll("#modal-actions button")].find((b) => b.textContent === "前回の決闘");
    btn?.click();
  });
  await mPage.waitForTimeout(250);
  await mPage.screenshot({ path: resolve(OUT, "02-phone-last-duel-recap.png") });
  const mobile = await mPage.evaluate(() => {
    const closeBtn = document.querySelector("#modal-actions button");
    const rect = closeBtn?.getBoundingClientRect();
    const choices = [...document.querySelectorAll("#choices button")];
    const squashed = choices.filter((b) => b.scrollHeight > b.clientHeight + 2).length;
    const text = document.getElementById("overlay")?.innerText || "";
    const leaks = text.match(/[A-Za-z]{3,}/g) || [];
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      closeVisible: !!rect && rect.bottom <= window.innerHeight + 1,
      squashedChoices: squashed,
      leaks,
    };
  });

  // Also check Tea House on Phone with all 5 action buttons (including "前回の決闘").
  await mPage.evaluate(() => {
    const s = window.__jadeSession;
    s.menu();
    s.transition("waystation");
  });
  await mPage.waitForTimeout(250);
  const mobileTeaFit = await mPage.evaluate(() => {
    const actions = [...document.querySelectorAll("#modal-actions button")];
    const lastRect = actions.at(-1)?.getBoundingClientRect();
    const choices = [...document.querySelectorAll("#choices button")];
    const squashed = choices.filter((b) => b.scrollHeight > b.clientHeight + 2).length;
    return {
      actionCount: actions.length,
      actionsVisible: !!lastRect && lastRect.bottom <= window.innerHeight + 1,
      lastActionBottom: lastRect ? Math.round(lastRect.bottom) : null,
      squashedChoices: squashed,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
  await mCtx.close();

  // Composite summary
  const compCtx = await browser.newContext({ viewport: { width: 1460, height: 640 } });
  const compPage = await compCtx.newPage();
  const img = (f) => readFileSync(resolve(OUT, f)).toString("base64");
  await compPage.setContent(`<!doctype html><html><body style="margin:0;padding:20px;background:#081012;color:#f5ebd6;font-family:system-ui,sans-serif">
    <h1 style="margin:0 0 14px;font-size:19px;color:#e7c27a">Issue #170 — Plain Recap of Last Completed Duel (Desktop 1280×820 & Phone 390×700)</h1>
    <div style="display:grid;grid-template-columns:2.4fr 1fr;gap:14px;align-items:start">
      <div class="card"><div class="cap">DESKTOP (1280×820) — RETURN SESSION · PAUSE → LAST DUEL RECAP</div><img src="data:image/png;base64,${img("01-desktop-last-duel-recap.png")}"></div>
      <div class="card"><div class="cap">PHONE (390×700) — PAUSE → LAST DUEL RECAP</div><img src="data:image/png;base64,${img("02-phone-last-duel-recap.png")}"></div>
    </div>
    <style>.card{background:#121e20;border:1px solid #e7c27a55;border-radius:8px;overflow:hidden}.cap{padding:8px 11px;font-size:11px;font-weight:700;letter-spacing:.05em;color:#f3d997;border-bottom:1px solid #ffffff16}img{display:block;width:100%;height:auto}</style>
  </body></html>`);
  await compPage.screenshot({ path: resolve(OUT, "e2e-last-duel-recap-summary.png"), fullPage: true });
  await compCtx.close();

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    menuRecapVisible === true &&
    desktop.leaks.length === 0 &&
    desktop.completedActs.length === 0 &&
    desktop.overflowX === false &&
    desktop.rows.some((t) => t.startsWith("対戦相手：")) &&
    desktop.rows.some((t) => t === "結果：勝利") &&
    desktop.rows.some((t) => t.startsWith("決着の理由：")) &&
    desktopAfterClose === "exploring" &&
    mobile.overflowX === false &&
    mobile.closeVisible === true &&
    mobile.squashedChoices === 0 &&
    mobile.leaks.length === 0 &&
    mobileTeaFit.actionCount === 5 &&
    mobileTeaFit.actionsVisible === true &&
    mobileTeaFit.squashedChoices === 0 &&
    mobileTeaFit.overflowX === false;

  const report = {
    ok,
    menuRecapVisible,
    desktop,
    desktopAfterClose,
    mobile,
    mobileTeaFit,
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-last-duel-recap-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
