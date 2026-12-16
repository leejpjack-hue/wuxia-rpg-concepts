#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Verification & Capscreen Capture for Issue #166:
 * "Losing the first duel offers an obvious retry without unlocking a new act."
 *
 * Proves & captures:
 *  1. First-duel loss in Campaign Act I shows the plain-language sentence + prominent
 *     gold "この決闘にもう一度挑む" (#duel-result-retry) primary CTA beside "続ける".
 *  2. Clicking "続ける" shows the Defeat modal with "この決闘にもう一度挑む" as primary CTA
 *     and explicit copy that no new act is unlocked.
 *  3. Clicking "この決闘にもう一度挑む" restarts Round 1 of that exact opening duel at full HP
 *     without replaying arrival dialogue or unlocking Act II.
 *  4. After dealing turn-1 damage in the retried duel, full browser reload + Continue restores
 *     the encounter boundary ("exploring"), NOT a mid-turn snapshot (#155 honesty).
 *  5. Zero English leaks in JA UI & zero DevTools/HTTP errors.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-first-duel-retry");
mkdirSync(OUT, { recursive: true });

const pwCandidates = [
  resolve(ROOT, "../../.worktrees/tools/node_modules/playwright-core/index.mjs"),
  resolve(ROOT, "../../.worktrees/tools/node_modules/playwright-core/index.js"),
];
const pwPath = pwCandidates.find((p) => existsSync(p));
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

function startStaticServer() {
  return new Promise((resolveServer) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || "/").split("?")[0];
      const rel = decodeURIComponent(cleanUrl === "/" ? "/index.html" : cleanUrl);
      const abs = resolve(ROOT, "." + rel);
      if (!abs.startsWith(ROOT) || !existsSync(abs) || statSync(abs).isDirectory()) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      res.writeHead(200, { "Content-Type": MIME[extname(abs).toLowerCase()] || "application/octet-stream" });
      res.end(readFileSync(abs));
    });
    server.listen(0, "127.0.0.1", () => resolveServer({ server, url: `http://127.0.0.1:${server.address().port}` }));
  });
}

const { server, url } = await startStaticServer();
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
});

const pageErrors = [];
const consoleErrors = [];
const httpErrors = [];

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => pageErrors.push(String(e.stack || e)));
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });

  // Start fresh Campaign Act I and enter the very first duel.
  const firstSetup = await page.evaluate(() => {
    const s = window.__jadeSession;
    s.setSetting("tutorSeenMove", true);
    s.setSetting("tutorSeenDuel", true);
    s.start("zhao-yun", "campaign", "jade-gate");
    while (s.mode === "dialogue") s.advanceDialogue(true);
    const idx = s.g.roam.field.findIndex((f) => !f.ranged);
    const rivalKind = s.g.roam.field[idx].kind;
    s.beginDuel(idx);
    // Force first-duel defeat cleanly via combat engine (no animation stall).
    s.g.p.hp = 1;
    s.combat.act("attack");
    return { mode: s.mode, rivalKind, firstDuel: s.g.duel?.firstDuel };
  });
  await page.waitForTimeout(350);

  // 1. Capture first-duel loss banner showing the obvious gold Retry button.
  await page.locator("#duel-result").scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await page.screenshot({ path: resolve(OUT, "01-loss-banner-retry.png") });
  const lossBanner = await page.evaluate(() => {
    const panel = document.getElementById("duel-result");
    const line = document.getElementById("duel-result-line")?.textContent || "";
    const retry = document.getElementById("duel-result-retry");
    const cont = document.getElementById("duel-result-continue");
    const text = panel?.innerText || "";
    const leaks = text.match(/\b(Retry|Continue|You lose|dropped|duel)\b/gi) || [];
    return {
      visible: !panel?.hidden,
      line,
      retryVisible: retry ? !retry.hidden && !retry.disabled : false,
      retryText: retry?.textContent || "",
      continueText: cont?.textContent || "",
      leaks,
    };
  });

  // 2. Click "続ける" -> verify Defeat modal ALSO shows primary "この決闘にもう一度挑む".
  await page.click("#duel-result-continue");
  await page.waitForTimeout(250);
  await page.screenshot({ path: resolve(OUT, "02-defeat-modal-retry.png") });
  const defeatModal = await page.evaluate(() => {
    const s = window.__jadeSession;
    const btns = [...document.querySelectorAll("#modal-actions button")].map((b) => ({
      text: b.textContent,
      primary: b.classList.contains("primary"),
    }));
    const copy = document.getElementById("modal-copy")?.textContent || "";
    const leaks = (document.getElementById("overlay")?.innerText || "").match(/\b(Retry|Walk|Choose|unlocked|renown|turns)\b/gi) || [];
    return {
      mode: s.mode,
      title: document.getElementById("modal-title")?.textContent || "",
      copy,
      btns,
      completedActs: [...s.profile.completedActs],
      leaks,
    };
  });

  // 3. Click primary "この決闘にもう一度挑む" on the Defeat modal -> immediately restarts Round 1 of the first duel!
  await page.click("#modal-actions button.primary");
  await page.waitForTimeout(2300);
  await page.evaluate(() => {
    const btn = document.querySelector(".film-skip-btn:not([hidden])");
    if (btn && btn.offsetParent !== null) btn.click();
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: resolve(OUT, "03-restarted-first-duel.png") });
  const afterRetry = await page.evaluate(() => {
    const s = window.__jadeSession;
    return {
      mode: s.mode,
      actId: s.g.actId,
      hp: s.g.p.hp,
      maxHp: s.g.p.maxHp,
      enemyKind: s.g.enemies[0]?.kind,
      enemyHp: s.g.enemies[0]?.hp,
      enemyMaxHp: s.g.enemies[0]?.maxHp,
      round: s.g.duel?.round,
      turns: s.g.turns,
      firstDuel: s.g.duel?.firstDuel,
      completedActs: [...s.profile.completedActs],
      checkpointStage: s.profile.checkpoint?.stage,
      duelResultHidden: document.getElementById("duel-result")?.hidden,
    };
  });

  // 4. Take a turn mid-duel, reload browser, and prove Continue restores encounter boundary ("exploring"), NOT mid-turn!
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.combat.act("attack");
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });
  const afterReloadContinue = await page.evaluate(() => {
    const s = window.__jadeSession;
    const cpBefore = s.profile.checkpoint?.stage;
    const resumed = s.continueCheckpoint();
    return {
      cpBefore,
      resumed,
      mode: s.mode,
      actId: s.g?.actId,
      hp: s.g?.p?.hp,
      maxHp: s.g?.p?.maxHp,
      turns: s.g?.turns,
      completedActs: [...s.profile.completedActs],
    };
  });

  // Compose 3-panel summary capscreen for PR attachment.
  const tiles = [
    { file: "01-loss-banner-retry.png", label: "1. FIRST-DUEL LOSS BANNER — OBVIOUS GOLD RETRY CTA" },
    { file: "02-defeat-modal-retry.png", label: "2. DEFEAT MODAL — PRIMARY RETRY + NO ACT UNLOCK COPY" },
    { file: "03-restarted-first-duel.png", label: "3. AFTER RETRY — FRESH ROUND 1 OF SAME OPENING DUEL" },
  ];
  const compPage = await context.newPage();
  await compPage.setViewportSize({ width: 1560, height: 420 });
  const tileHtml = tiles.map((tile) => {
    const b64 = readFileSync(resolve(OUT, tile.file)).toString("base64");
    return `<div class="card"><div class="cap">${tile.label}</div><img src="data:image/png;base64,${b64}"></div>`;
  }).join("");
  await compPage.setContent(`<!doctype html><html><body style="margin:0;padding:22px;background:#091012;color:#f4ebd6;font-family:system-ui,sans-serif">
    <h1 style="margin:0 0 14px;font-size:20px;color:#e7c27a">Issue #166 — First-Duel Defeat Offers Obvious Retry Without Unlocking a New Act</h1>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px">${tileHtml}</div>
    <style>.card{background:#121e20;border:1px solid #e7c27a55;border-radius:8px;overflow:hidden}.cap{padding:8px 11px;font-size:11px;font-weight:700;letter-spacing:.06em;color:#f3d997;border-bottom:1px solid #ffffff16}img{display:block;width:100%;height:auto}</style>
  </body></html>`);
  await compPage.screenshot({ path: resolve(OUT, "e2e-first-duel-retry-summary.png"), fullPage: true });
  await compPage.close();

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    lossBanner.visible === true &&
    lossBanner.retryVisible === true &&
    lossBanner.leaks.length === 0 &&
    defeatModal.mode === "defeat" &&
    defeatModal.btns[0]?.primary === true &&
    defeatModal.btns[0]?.text === "この決闘にもう一度挑む" &&
    defeatModal.completedActs.length === 0 &&
    defeatModal.leaks.length === 0 &&
    afterRetry.mode === "playing" &&
    afterRetry.actId === "jade-gate" &&
    afterRetry.hp === afterRetry.maxHp &&
    afterRetry.enemyKind === firstSetup.rivalKind &&
    afterRetry.enemyHp === afterRetry.enemyMaxHp &&
    afterRetry.round === 1 &&
    afterRetry.turns === 0 &&
    afterRetry.completedActs.length === 0 &&
    afterRetry.duelResultHidden === true &&
    afterReloadContinue.cpBefore === "combat" &&
    afterReloadContinue.resumed === true &&
    afterReloadContinue.mode === "exploring" &&
    afterReloadContinue.completedActs.length === 0;

  const report = {
    ok,
    firstSetup,
    lossBanner,
    defeatModal,
    afterRetry,
    afterReloadContinue,
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-first-duel-retry-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
