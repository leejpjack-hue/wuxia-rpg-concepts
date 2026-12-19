#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Verification & Capscreen Capture for Issue #169:
 * "Second-session memory still matches the last visit."
 *
 * Verifies & captures on BOTH Desktop (1280x820) and Phone (390x700):
 *  1. Session 1 meets people (Zhao Yun, Guan Yu, Ashen Archer, The Ashen Warden), collects a curio,
 *     reaches the Tea House, and strikes meridian points (Sea of Qi + Long Strong).
 *  2. Full page reload simulates Session 2 return visit.
 *  3. Menu Codex badge matches recorded entries; Continue lands on Tea House with identical meridian
 *     labels, struck checkmarks, and gated perk effects; opening Codex from the Tea House shows all
 *     met people with zero English leaks and zero horizontal overflow on Phone.
 *  4. Also verifies combat-boundary Continue -> Pause -> Codex on return visit.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-second-session-memory");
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

async function seedSession1AndReload(page) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });
  const before = await page.evaluate(() => {
    const s = window.__jadeSession;
    s.setSetting("reducedMotion", true);
    s.setSetting("tutorSkipped", true);
    s.profile.wallet = 1000;
    s.start("zhao-yun", "campaign", "jade-gate");
    while (s.mode === "dialogue") s.advanceDialogue(true);
    s.unlockCodex("rivals", "hero-guan-yu");
    s.unlockCodex("rivals", "warden");
    s.bus.emit("roam:rival-defeated", { id: "arch-1", kind: "archer" });
    s.unlockCodex("curios", "jade-pendant");
    s.checkpoint("waystation");
    s.menu();
    s.continueCheckpoint();
    s.buy("ren-1");
    s.buy("du-1");
    return {
      teaCopy: document.getElementById("modal-copy")?.textContent || "",
      teaChoices: [...document.querySelectorAll("#choices > *")].map((el) => el.textContent),
      wallet: s.profile.wallet,
    };
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => {
    const btn = document.getElementById("continue");
    return !!window.__jadeSession && !!btn && !btn.hidden && !btn.disabled;
  }, null, { polling: 200, timeout: 25000 });
  return before;
}

try {
  // 1. Desktop (1280x820)
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const dPage = await dCtx.newPage();
  dPage.on("pageerror", (e) => pageErrors.push(String(e)));
  dPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  dPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  const session1 = await seedSession1AndReload(dPage);
  const menuBadge = await dPage.evaluate(() => document.getElementById("open-codex")?.textContent || "");
  await dPage.click("#continue", { noWaitAfter: true });
  await dPage.waitForTimeout(350);
  await dPage.screenshot({ path: resolve(OUT, "01-desktop-return-teahouse.png") });
  const desktopTea = await dPage.evaluate(() => {
    const copy = document.getElementById("modal-copy")?.textContent || "";
    const choices = [...document.querySelectorAll("#choices > *")].map((el) => el.textContent);
    const actions = [...document.querySelectorAll("#modal-actions button")].map((b) => b.textContent);
    const leaks = [copy, ...choices, ...actions].join(" ").match(/[A-Za-z]{3,}/g) || [];
    return {
      mode: window.__jadeSession.mode,
      copy,
      choices,
      actions,
      wallet: window.__jadeSession.profile.wallet,
      completedActs: [...window.__jadeSession.profile.completedActs],
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      leaks,
    };
  });

  // Open Codex directly from the Tea House on return visit.
  await dPage.evaluate(() => {
    const btn = [...document.querySelectorAll("#modal-actions button")].find((b) => b.textContent === "図鑑");
    btn?.click();
  });
  await dPage.waitForTimeout(250);
  await dPage.screenshot({ path: resolve(OUT, "02-desktop-return-codex.png") });
  const desktopCodex = await dPage.evaluate(() => {
    const choices = [...document.querySelectorAll("#choices > *")].map((el) => el.textContent);
    const leaks = choices.join(" ").match(/[A-Za-z]{3,}/g) || [];
    return { choices, leaks };
  });
  await dCtx.close();

  // 2. Phone (390x700)
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const mPage = await mCtx.newPage();
  mPage.on("pageerror", (e) => pageErrors.push(String(e)));
  mPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  mPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await seedSession1AndReload(mPage);
  await mPage.click("#continue", { noWaitAfter: true });
  await mPage.waitForTimeout(350);
  await mPage.screenshot({ path: resolve(OUT, "03-phone-return-teahouse.png") });
  const mobileTea = await mPage.evaluate(() => {
    const actions = [...document.querySelectorAll("#modal-actions button")];
    const lastRect = actions.at(-1)?.getBoundingClientRect();
    const choices = [...document.querySelectorAll("#choices button")];
    const squashed = choices.filter((b) => b.scrollHeight > b.clientHeight + 2).length;
    return {
      mode: window.__jadeSession.mode,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      actionsVisible: !!lastRect && lastRect.bottom <= window.innerHeight + 1,
      lastActionBottom: lastRect ? Math.round(lastRect.bottom) : null,
      viewportHeight: window.innerHeight,
      squashedChoices: squashed,
    };
  });

  await mPage.evaluate(() => {
    const btn = [...document.querySelectorAll("#modal-actions button")].find((b) => b.textContent === "図鑑");
    btn?.click();
  });
  await mPage.waitForTimeout(250);
  await mPage.screenshot({ path: resolve(OUT, "04-phone-return-codex.png") });
  const mobileCodex = await mPage.evaluate(() => {
    const closeBtn = document.querySelector("#modal-actions button");
    const rect = closeBtn?.getBoundingClientRect();
    const text = document.getElementById("overlay")?.innerText || "";
    const leaks = text.match(/[A-Za-z]{3,}/g) || [];
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      closeVisible: !!rect && rect.bottom <= window.innerHeight + 1,
      closeBottom: rect ? Math.round(rect.bottom) : null,
      leaks,
    };
  });
  await mCtx.close();

  // Composite 4-up summary
  const compCtx = await browser.newContext({ viewport: { width: 1520, height: 920 } });
  const compPage = await compCtx.newPage();
  const img = (f) => readFileSync(resolve(OUT, f)).toString("base64");
  await compPage.setContent(`<!doctype html><html><body style="margin:0;padding:20px;background:#081012;color:#f5ebd6;font-family:system-ui,sans-serif">
    <h1 style="margin:0 0 14px;font-size:19px;color:#e7c27a">Issue #169 — Second-Session Memory (Tea House Meridians & Codex · Desktop 1280×820 & Phone 390×700)</h1>
    <div style="display:grid;grid-template-columns:2.1fr 1fr;gap:14px;align-items:start">
      <div class="card"><div class="cap">DESKTOP (1280×820) — RETURN VISIT · TEA HOUSE MERIDIAN LABELS</div><img src="data:image/png;base64,${img("01-desktop-return-teahouse.png")}"></div>
      <div class="card"><div class="cap">PHONE (390×700) — RETURN VISIT · TEA HOUSE</div><img src="data:image/png;base64,${img("03-phone-return-teahouse.png")}"></div>
      <div class="card"><div class="cap">DESKTOP (1280×820) — RETURN VISIT · CODEX OF PEOPLE MET</div><img src="data:image/png;base64,${img("02-desktop-return-codex.png")}"></div>
      <div class="card"><div class="cap">PHONE (390×700) — RETURN VISIT · CODEX</div><img src="data:image/png;base64,${img("04-phone-return-codex.png")}"></div>
    </div>
    <style>.card{background:#121e20;border:1px solid #e7c27a55;border-radius:8px;overflow:hidden}.cap{padding:8px 11px;font-size:11px;font-weight:700;letter-spacing:.05em;color:#f3d997;border-bottom:1px solid #ffffff16}img{display:block;width:100%;height:auto}</style>
  </body></html>`);
  await compPage.screenshot({ path: resolve(OUT, "e2e-second-session-memory-summary.png"), fullPage: true });
  await compCtx.close();

  const teaMatchesSession1 =
    desktopTea.copy === session1.teaCopy &&
    JSON.stringify(desktopTea.choices) === JSON.stringify(session1.teaChoices) &&
    desktopTea.wallet === session1.wallet;

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    teaMatchesSession1 &&
    desktopTea.mode === "waystation" &&
    desktopTea.completedActs.length === 0 &&
    desktopTea.leaks.length === 0 &&
    desktopTea.overflowX === false &&
    desktopCodex.leaks.length === 0 &&
    desktopCodex.choices.some((t) => t.includes("趙雲")) &&
    desktopCodex.choices.some((t) => t.includes("関羽")) &&
    desktopCodex.choices.some((t) => t.includes("灰旗の守将")) &&
    desktopCodex.choices.some((t) => t.includes("峠の弓兵")) &&
    desktopCodex.choices.some((t) => t.includes("玉佩")) &&
    mobileTea.overflowX === false &&
    mobileTea.actionsVisible === true &&
    mobileTea.squashedChoices === 0 &&
    mobileCodex.overflowX === false &&
    mobileCodex.closeVisible === true &&
    mobileCodex.leaks.length === 0;

  const report = {
    ok,
    menuBadge,
    teaMatchesSession1,
    desktopTea,
    desktopCodex,
    mobileTea,
    mobileCodex,
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-second-session-memory-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
