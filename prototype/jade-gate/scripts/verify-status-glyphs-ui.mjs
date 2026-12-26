#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Verification & Capscreen Capture for Issue #225 (WU-GLYPH-01):
 * "Each existing status effect gets one icon and a one-word label."
 *
 * Verifies & captures on BOTH Desktop (1280x820) and Phone (390x700):
 *  1. Every existing status (bleed, poison, stun, siphon, twin, mend, vulnerable, charged)
 *     renders on its combatant with 1 inline SVG icon and a strictly one-word label (zero English leaks in JA).
 *  2. Tapping a status glyph AND keyboard-focusing a status glyph reveal the full existing description
 *     in #hero-status-detail / #enemy-status-detail.
 *  3. On Phone (390x700), opening a status description does NOT cause horizontal overflow or block action buttons.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-status-glyphs");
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

async function setupDuelWithStatuses(page, { intentKind = "drain", language = "ja" } = {}) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });
  await page.evaluate(({ kind, lang }) => {
    const s = window.__jadeSession;
    s.setSetting("language", lang);
    s.setSetting("reducedMotion", true);
    s.setSetting("tutorSkipped", true);
    s.start("zhao-yun", "campaign", "jade-gate");
    while (s.mode === "dialogue") s.advanceDialogue(true);
    const idx = s.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
    s.beginDuel(idx);
    s.g.duel.status.hero.bleed = { turns: 2, amount: 3 };
    s.g.duel.status.hero.poison = { turns: 3, amount: 3 };
    s.g.duel.status.hero.stunned = true;
    s.g.duel.charged = 1.45;
    s.g.duel.status.enemy.bleed = { turns: 2, amount: 4 };
    s.g.duel.status.enemy.vulnerable = { turns: 2, bonus: 0.35 };
    s.g.enemies[0].pattern = [kind];
    s.g.enemies[0].move = 0;
    s.bus.emit("card:changed");
  }, { kind: intentKind, lang: language });
  await page.waitForTimeout(200);
}

async function inspectSide(page, side) {
  return page.evaluate((s) => {
    const line = document.getElementById(`${s}-status`);
    const detail = document.getElementById(`${s}-status-detail`);
    const buttons = [...(line?.querySelectorAll(".status-glyph") || [])];
    const items = buttons.map((btn) => {
      const label = btn.querySelector(".status-glyph-label")?.textContent?.trim() || "";
      const hasSvg = !!btn.querySelector("svg.status-glyph-svg");
      return {
        status: btn.dataset.status,
        label,
        oneWord: !!label && !/\s/.test(label),
        hasSvg,
        expanded: btn.getAttribute("aria-expanded"),
      };
    });
    const detailText = detail && !detail.hidden ? detail.textContent.trim() : "";
    return {
      items,
      detailVisible: !!detail && !detail.hidden,
      detailText,
      leaks: (items.map((i) => i.label).join(" ") + " " + detailText).match(/[A-Za-z]{3,}/g) || [],
    };
  }, side);
}

try {
  // 1. Desktop (1280x820): verify hero (bleed, poison, stun, charged) + enemy (bleed, vulnerable, siphon),
  //    tap hero bleed + keyboard-focus enemy siphon -> both full descriptions visible.
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const dPage = await dCtx.newPage();
  dPage.on("pageerror", (e) => pageErrors.push(String(e)));
  dPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  dPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await setupDuelWithStatuses(dPage, { intentKind: "drain", language: "ja" });
  await dPage.evaluate(() => {
    document.querySelector('#hero-status .status-glyph[data-status="bleed"]')?.click();
    document.querySelector('#enemy-status .status-glyph[data-status="siphon"]')?.focus();
  });
  await dPage.waitForTimeout(150);
  await dPage.screenshot({ path: resolve(OUT, "01-desktop-status-glyphs-detail.png"), animations: "disabled", timeout: 60000 });

  const desktopHero = await inspectSide(dPage, "hero");
  const desktopEnemySiphon = await inspectSide(dPage, "enemy");

  // Also verify twin & mend rival status glyphs live in Desktop Chromium.
  const rivalIntents = {};
  for (const kind of ["double", "mend"]) {
    await dPage.evaluate((k) => {
      const s = window.__jadeSession;
      s.g.enemies[0].pattern = [k];
      s.g.enemies[0].move = 0;
      s.bus.emit("card:changed");
      const statusId = k === "double" ? "twin" : "mend";
      document.querySelector(`#enemy-status .status-glyph[data-status="${statusId}"]`)?.click();
    }, kind);
    await dPage.waitForTimeout(120);
    rivalIntents[kind] = await inspectSide(dPage, "enemy");
  }
  await dPage.screenshot({ path: resolve(OUT, "03-desktop-rival-mend-glyph.png"), animations: "disabled", timeout: 60000 });

  const desktopOverflowX = await dPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  await dCtx.close();

  // 2. Phone (390x700): verify compact status glyphs & tapped full description without blocking actions or horizontal overflow.
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const mPage = await mCtx.newPage();
  mPage.on("pageerror", (e) => pageErrors.push(String(e)));
  mPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  mPage.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await setupDuelWithStatuses(mPage, { intentKind: "double", language: "ja" });
  await mPage.evaluate(() => {
    document.querySelector('#hero-status .status-glyph[data-status="poison"]')?.click();
    document.querySelector('#enemy-status .status-glyph[data-status="twin"]')?.click();
  });
  await mPage.waitForTimeout(150);
  await mPage.screenshot({ path: resolve(OUT, "02-phone-status-glyphs-detail.png"), animations: "disabled", timeout: 60000 });

  const phoneHero = await inspectSide(mPage, "hero");
  const phoneEnemy = await inspectSide(mPage, "enemy");
  const phoneLayout = await mPage.evaluate(() => {
    const table = document.getElementById("duel-table")?.getBoundingClientRect();
    const actions = document.getElementById("duel-actions")?.getBoundingClientRect();
    const coreButtons = ["card-attack", "card-guard", "card-technique", "card-tea"].map((id) => {
      const btn = document.getElementById(id);
      const r = btn?.getBoundingClientRect();
      const cx = r ? r.left + r.width / 2 : -1;
      const cy = r ? r.top + r.height / 2 : -1;
      const topEl = (cx >= 0 && cy >= 0 && cy < window.innerHeight) ? document.elementFromPoint(cx, cy) : null;
      return {
        id,
        unblocked: !!topEl && (topEl === btn || btn.contains(topEl)),
        bottom: r ? Math.round(r.bottom) : null,
      };
    });
    return {
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      tableAboveActions: !!table && !!actions && table.bottom <= actions.top + 1,
      coreButtons,
    };
  });
  await mCtx.close();

  // Composite summary
  const compCtx = await browser.newContext({ viewport: { width: 1480, height: 660 } });
  const compPage = await compCtx.newPage();
  const img = (f) => readFileSync(resolve(OUT, f)).toString("base64");
  await compPage.setContent(`<!doctype html><html><body style="margin:0;padding:20px;background:#081012;color:#f5ebd6;font-family:system-ui,sans-serif">
    <h1 style="margin:0 0 14px;font-size:19px;color:#e7c27a">Issue #225 (WU-GLYPH-01) — Combatant Status Glyphs (1 Icon + 1 Word) & Tap/Focus Full Descriptions</h1>
    <div style="display:grid;grid-template-columns:2.4fr 1fr;gap:14px;align-items:start">
      <div class="card"><div class="cap">DESKTOP (1280×820) — BLEED / POISON / STUN / CHARGED + VULNERABLE / SIPHON WITH TAP & FOCUS DETAILS</div><img src="data:image/png;base64,${img("01-desktop-status-glyphs-detail.png")}"></div>
      <div class="card"><div class="cap">PHONE (390×700) — POISON & TWIN DESCRIPTIONS OPEN, ACTIONS UNBLOCKED</div><img src="data:image/png;base64,${img("02-phone-status-glyphs-detail.png")}"></div>
    </div>
    <style>.card{background:#121e20;border:1px solid #e7c27a55;border-radius:8px;overflow:hidden}.cap{padding:8px 11px;font-size:11px;font-weight:700;letter-spacing:.05em;color:#f3d997;border-bottom:1px solid #ffffff16}img{display:block;width:100%;height:auto}</style>
  </body></html>`);
  await compPage.screenshot({ path: resolve(OUT, "e2e-status-glyphs-summary.png"), fullPage: true });
  await compCtx.close();

  const allSides = [desktopHero, desktopEnemySiphon, rivalIntents.double, rivalIntents.mend, phoneHero, phoneEnemy];
  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    allSides.every((s) => s.items.length > 0 && s.items.every((i) => i.oneWord && i.hasSvg) && s.detailVisible && s.detailText.length > 0 && s.leaks.length === 0) &&
    desktopHero.items.map((i) => i.status).join(",") === "bleed,poison,stun,charged" &&
    desktopEnemySiphon.items.map((i) => i.status).join(",") === "bleed,vulnerable,siphon" &&
    rivalIntents.double.items.some((i) => i.status === "twin") &&
    rivalIntents.mend.items.some((i) => i.status === "mend") &&
    desktopOverflowX === false &&
    phoneLayout.overflowX === false &&
    phoneLayout.tableAboveActions === true &&
    phoneLayout.coreButtons.every((b) => b.unblocked);

  const report = {
    ok,
    desktopHero,
    desktopEnemySiphon,
    rivalIntents,
    desktopOverflowX,
    phoneHero,
    phoneEnemy,
    phoneLayout,
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-status-glyphs-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
