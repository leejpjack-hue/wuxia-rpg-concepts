#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Verification & Capscreen Capture for Issue #171:
 * "Follower catalog stays readable as catalog only, with no invented duel HP."
 *
 * Captures & verifies on BOTH Desktop (1280x820) and Phone (390x700):
 *  1. Quick Play run between encounters -> Pause -> "従者一覧" (Followers):
 *     lists active lead + 2 living followers in plain language with NO invented duel HP
 *     numbers and NO Assist/tag-in controls.
 *  2. Return-visit reload -> Menu "#open-followers": saved party remains readable as
 *     catalog only across sessions with zero premature Act II unlock.
 *  3. Tea House on Phone (390x700) remains untouched (5 actions) with zero regressions.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-follower-catalog");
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

async function openQuickPlayFollowers(page) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.setSetting("reducedMotion", true);
    s.setSetting("tutorSkipped", true);
    s.start("zhao-yun", "quickplay", "jade-gate", {
      lead: "zhao-yun",
      followers: ["hu-sanniang", "lu-zhishen"],
    });
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const btn = document.getElementById("roam-pause");
    if (!btn || btn.hidden || btn.disabled) throw new Error("#roam-pause unavailable");
    btn.click();
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll("#modal-actions button")].find((b) => b.textContent === "従者一覧");
    btn?.click();
  });
  await page.waitForTimeout(250);
}

try {
  // 1. Desktop (1280x820): Quick Play between encounters -> Followers catalog + return-visit reload
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const dPage = await dCtx.newPage();
  dPage.on("pageerror", (e) => pageErrors.push(String(e)));
  dPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  dPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await openQuickPlayFollowers(dPage);
  await dPage.screenshot({ path: resolve(OUT, "01-desktop-follower-catalog.png") });
  const desktop = await dPage.evaluate(() => {
    const title = document.getElementById("modal-title")?.textContent || "";
    const copy = document.getElementById("modal-copy")?.textContent || "";
    const rows = [...document.querySelectorAll("#choices > *")].map((el) => el.textContent);
    const actions = [...document.querySelectorAll("#modal-actions button")].map((b) => b.textContent);
    const all = [title, copy, ...rows, ...actions].join(" ");
    const leaks = all.match(/[A-Za-z]{3,}/g) || [];
    const inventedHp = /\d+\s*\/\s*\d+/.test(all);
    return {
      title,
      copy,
      rows,
      actions,
      inventedHp,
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

  // Return-visit reload -> Menu "#open-followers" opens saved-party catalog cleanly.
  await dPage.reload({ waitUntil: "networkidle" });
  await dPage.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });
  await dPage.click("#open-followers");
  await dPage.waitForTimeout(200);
  const returnMenu = await dPage.evaluate(() => {
    const btnText = document.getElementById("open-followers")?.textContent || "";
    const title = document.getElementById("modal-title")?.textContent || "";
    const copy = document.getElementById("modal-copy")?.textContent || "";
    const rows = [...document.querySelectorAll("#choices > *")].map((el) => el.textContent);
    const actions = [...document.querySelectorAll("#modal-actions button")].map((b) => b.textContent);
    const all = [title, copy, ...rows, ...actions].join(" ");
    return {
      btnText,
      title,
      copy,
      rows,
      actions,
      inventedHp: /\d+\s*\/\s*\d+/.test(all),
      leaks: all.match(/[A-Za-z]{3,}/g) || [],
    };
  });
  await dCtx.close();

  // 2. Phone (390x700): Quick Play Followers catalog + Menu overflow check + Tea House untouched check
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const mPage = await mCtx.newPage();
  mPage.on("pageerror", (e) => pageErrors.push(String(e)));
  mPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  mPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await openQuickPlayFollowers(mPage);
  await mPage.screenshot({ path: resolve(OUT, "02-phone-follower-catalog.png") });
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

  // Verify Tea House on Phone still has its 5 clean actions (no regression to #170).
  await mPage.evaluate(() => {
    const s = window.__jadeSession;
    s.profile.lastDuelRecap = {
      opponent: "Guan Yu",
      opponentKind: "hero-guan-yu",
      won: true,
      reason: "You win: your Strike dropped Guan Yu.",
      actId: "jade-gate",
      turns: 2,
    };
    s.menu();
    s.start("zhao-yun", "campaign", "jade-gate");
    while (s.mode === "dialogue") s.advanceDialogue(true);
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
    <h1 style="margin:0 0 14px;font-size:19px;color:#e7c27a">Issue #171 — Catalog-Only Follower View, No Invented Duel HP (Desktop 1280×820 & Phone 390×700)</h1>
    <div style="display:grid;grid-template-columns:2.4fr 1fr;gap:14px;align-items:start">
      <div class="card"><div class="cap">DESKTOP (1280×820) — BETWEEN ENCOUNTERS · PAUSE → FOLLOWER CATALOG</div><img src="data:image/png;base64,${img("01-desktop-follower-catalog.png")}"></div>
      <div class="card"><div class="cap">PHONE (390×700) — PAUSE → FOLLOWER CATALOG</div><img src="data:image/png;base64,${img("02-phone-follower-catalog.png")}"></div>
    </div>
    <style>.card{background:#121e20;border:1px solid #e7c27a55;border-radius:8px;overflow:hidden}.cap{padding:8px 11px;font-size:11px;font-weight:700;letter-spacing:.05em;color:#f3d997;border-bottom:1px solid #ffffff16}img{display:block;width:100%;height:auto}</style>
  </body></html>`);
  await compPage.screenshot({ path: resolve(OUT, "e2e-follower-catalog-summary.png"), fullPage: true });
  await compCtx.close();

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    desktop.leaks.length === 0 &&
    desktop.inventedHp === false &&
    desktop.actions.length === 1 &&
    desktop.actions[0] === "閉じる" &&
    desktop.rows.some((t) => t.includes("従者（名簿のみ） · 2")) &&
    desktop.rows.some((t) => t.includes("扈三娘") && t.includes("名簿のみ")) &&
    desktop.rows.some((t) => t.includes("魯智深") && t.includes("名簿のみ")) &&
    desktop.completedActs.length === 0 &&
    desktop.overflowX === false &&
    desktopAfterClose === "exploring" &&
    returnMenu.btnText === "従者一覧 2" &&
    returnMenu.inventedHp === false &&
    returnMenu.leaks.length === 0 &&
    returnMenu.actions.length === 1 &&
    returnMenu.actions[0] === "閉じる" &&
    returnMenu.rows.some((t) => t.includes("扈三娘") && t.includes("名簿のみ")) &&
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
    desktop,
    desktopAfterClose,
    returnMenu,
    mobile,
    mobileTeaFit,
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-follower-catalog-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
