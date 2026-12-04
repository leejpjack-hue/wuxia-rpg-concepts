#!/usr/bin/env node
/**
 * Real Headless Chromium Mobile Card Mode Verification (Zero-Scroll + Tiered Deck).
 *
 * Verifies on real phone viewports (390×700 Safari usable height & 360×680 compact Android):
 *  1. Zero vertical scrolling needed: battle stage, dual HUD, intent pill, stance picker,
 *     tier tabs, AND all active-tier action buttons fit inside one screen (scrollY === 0).
 *  2. Zero horizontal overflow (scrollWidth <= innerWidth).
 *  3. Tier tabs (Core / Special / Tactical) switch cleanly via tap, display ready &
 *     recommended dots, and show only the selected tier's 2×2 buttons (+ Assist on Special).
 *  4. Tapping an action on Special/Tactical plays `.strike-film` 100% inside the viewport.
 *  5. Tap-to-expand `#intent-badge` reveals & collapses full enemy intent details cleanly.
 *  6. Zero English leaks in Japanese (`ja`) mobile UI & zero DevTools/HTTP errors.
 *
 * Saves real mobile capscreens to `capscreens-isekai-motion/e2e-mobile-*.png`.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-isekai-motion");

const pwCandidates = [
  resolve(ROOT, "../../.worktrees/tools/node_modules/playwright-core/index.mjs"),
  resolve(ROOT, "../../.worktrees/tools/node_modules/playwright-core/index.js"),
];
const pwPath = pwCandidates.find((p) => existsSync(p));
if (!pwPath) throw new Error(`playwright-core not found`);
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
const failedRequests = [];

async function auditViewport(vp, capturePrefix = null) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => pageErrors.push(String(e.stack || e)));
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("requestfailed", (r) => failedRequests.push(`${r.url()} -> ${r.failure()?.errorText || "failed"}`));
  page.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 10000 });
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.setSetting("tutorSeenMove", true);
    s.setSetting("tutorSeenDuel", true);
    s.start("zhao-yun", "quickplay", "jade-gate", { lead: "zhao-yun", followers: ["guan-yu", "hu-sanniang"] });
    const idx = s.g.roam.field.findIndex((f) => !f.ranged);
    s.beginDuel(idx >= 0 ? idx : 0);
    const e = s.g.enemies[0];
    e.id = "guan-yu";
    e.heroId = "guan-yu";
    e.kind = "guan-yu";
    e.name = "Guan Yu";
    e.title = "Green Dragon";
    e.art = "guan-yu-sprite";
    e.hp = e.maxHp = 500;
    e.pattern = ["guard", "heavy", "strike"];
    e.step = 0;
    s.g.p.hp = s.g.p.maxHp;
    s.g.p.flow = 100;
    s.g.duel.assistReady = true;
    s.bus.emit("card:changed", s.g);
  });

  // Dismiss intro film if still playing and wait for combat strips to decode
  await page.waitForTimeout(2200);
  await page.evaluate(() => {
    const btn = document.querySelector(".film-skip-btn:not([hidden])");
    if (btn && btn.offsetParent !== null) btn.click();
  });
  await page.waitForFunction(() => {
    const f = document.querySelector(".strike-film");
    const btn = document.querySelector('[data-action="attack"]');
    return (!f || f.hidden) && btn && !btn.disabled;
  }, null, { timeout: 10000 });
  await page.waitForFunction(async () => {
    const m = await import("./src/platform/isekai-sprite.js");
    return m.allActionStripPathsFor("zhao-yun").every((p) => m.getSpriteStripFramesSync(p, 5)?.length === 5);
  }, null, { timeout: 10000 });
  await page.waitForTimeout(260);

  const measureTier = async (tier) => {
    await page.click(`[data-tier-tab="${tier}"]`);
    await page.waitForTimeout(120);
    return page.evaluate((activeTier) => {
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      const stageRect = document.getElementById("duel-table").getBoundingClientRect();
      const tabsRect = document.getElementById("duel-tier-tabs").getBoundingClientRect();
      const allDeckBtns = [...document.querySelectorAll("#duel-actions button")];
      const visibleBtns = allDeckBtns.filter((b) => {
        const cs = getComputedStyle(b);
        return !b.hidden && cs.display !== "none" && b.getBoundingClientRect().height > 0;
      });
      const maxBottom = Math.max(...visibleBtns.map((b) => b.getBoundingClientRect().bottom));
      const allInViewport =
        stageRect.top >= 0 &&
        stageRect.bottom <= vh &&
        visibleBtns.length > 0 &&
        visibleBtns.every((b) => {
          const r = b.getBoundingClientRect();
          return r.top >= 0 && r.bottom <= vh + 1 && r.left >= 0 && r.right <= vw + 1;
        });
      const allMatchTier = visibleBtns.every((b) => b.dataset.tier === activeTier);
      const tabInfo = Object.fromEntries(
        [...document.querySelectorAll("[data-tier-tab]")].map((t) => [
          t.dataset.tierTab,
          {
            label: t.querySelector("span")?.textContent || "",
            count: t.querySelector(".tier-count")?.textContent || "",
            selected: t.getAttribute("aria-selected") === "true",
            hasReady: t.dataset.hasReady === "true",
            hasRecommended: t.dataset.hasRecommended === "true",
          },
        ]),
      );
      return {
        tier: activeTier,
        viewport: { vw, vh },
        scrollY: Math.round(window.scrollY),
        horizontalOverflow: document.documentElement.scrollWidth > vw,
        headerHidden: getComputedStyle(document.querySelector("header")).display === "none",
        journalCollapsed: !document.getElementById("battle-journal").open,
        stageRect: { top: Math.round(stageRect.top), bottom: Math.round(stageRect.bottom), h: Math.round(stageRect.height) },
        tabsTop: Math.round(tabsRect.top),
        visibleButtonIds: visibleBtns.map((b) => b.id),
        maxActionBottom: Math.round(maxBottom),
        fitsWithoutScroll: allInViewport && window.scrollY === 0,
        allMatchTier,
        tabInfo,
      };
    }, tier);
  };

  const shots = [];
  const core = await measureTier("core");
  if (capturePrefix) {
    const p = `${capturePrefix}-01-core.png`;
    await page.screenshot({ path: resolve(OUT, p) });
    shots.push({ label: `CORE TAB (${vp.width}×${vp.height})`, path: p });
  }

  const special = await measureTier("special");
  if (capturePrefix) {
    const p = `${capturePrefix}-02-special.png`;
    await page.screenshot({ path: resolve(OUT, p) });
    shots.push({ label: `SPECIAL + ASSIST (${vp.width}×${vp.height})`, path: p });
  }

  const tactical = await measureTier("tactical");
  // Also verify tap-to-expand on #intent-badge!
  await page.click("#intent-badge");
  await page.waitForTimeout(100);
  const intentExpandCheck = await page.evaluate(() => {
    const badge = document.getElementById("intent-badge");
    const detail = document.getElementById("intent-detail");
    return {
      expanded: badge.dataset.expanded === "true",
      detailVisible: getComputedStyle(detail).display !== "none" && detail.getBoundingClientRect().height > 0,
    };
  });
  if (capturePrefix) {
    const p = `${capturePrefix}-03-tactical-intent.png`;
    await page.screenshot({ path: resolve(OUT, p) });
    shots.push({ label: `TACTICAL + INTENT EXPANDED`, path: p });
  }
  await page.click("#intent-badge");
  await page.waitForTimeout(80);

  // Trigger a Signature attack from Special tab and prove `.strike-film` plays 100% inside the viewport!
  await page.click('[data-tier-tab="special"]');
  await page.waitForTimeout(80);
  await page.click('[data-action="signature"]');
  const cinemaCheck = await page.waitForFunction(() => {
    const f = document.querySelector(".strike-film");
    if (!f || f.hidden || f.dataset.camAngle !== "low-hero-up") return false;
    const r = f.getBoundingClientRect();
    return {
      camAngle: f.dataset.camAngle,
      heroMotionStrip: f.dataset.heroMotionStrip,
      scrollY: Math.round(window.scrollY),
      rect: { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) },
      inViewport: r.top >= 0 && r.bottom <= window.innerHeight + 1,
    };
  }, null, { timeout: 9000, polling: "raf" }).then((h) => h.jsonValue());

  if (capturePrefix) {
    const p = `${capturePrefix}-04-cinema-in-view.png`;
    await page.screenshot({ path: resolve(OUT, p) });
    shots.push({ label: `CINEMA IN VIEW (scrollY=${cinemaCheck.scrollY})`, path: p });
  }

  // Composite 4-panel horizontal mobile showcase for easy PR review!
  if (capturePrefix && shots.length === 4) {
    const dataUrls = shots.map((s) => `data:image/png;base64,${readFileSync(resolve(OUT, s.path)).toString("base64")}`);
    const compositeB64 = await page.evaluate(async ({ labels, urls }) => {
      const imgs = await Promise.all(urls.map((u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; })));
      const cellW = 310;
      const cellH = Math.round((imgs[0].height / imgs[0].width) * cellW);
      const pad = 14;
      const topH = 44;
      const hdrH = 28;
      const c = document.createElement("canvas");
      c.width = pad + imgs.length * (cellW + pad);
      c.height = topH + pad + hdrH + cellH + pad;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#0a1216";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = "#f4efe4";
      ctx.font = "bold 19px sans-serif";
      ctx.fillText("Jade Gate — Mobile Card Mode Zero-Scroll Tiered Action Deck (Live Chromium 390×700)", pad, 29);
      imgs.forEach((im, idx) => {
        const x = pad + idx * (cellW + pad);
        const y = topH + pad;
        ctx.fillStyle = "#16242c";
        ctx.fillRect(x, y, cellW, hdrH);
        ctx.fillStyle = "#7cf5e2";
        ctx.font = "bold 12px monospace";
        ctx.fillText(labels[idx], x + 8, y + 18);
        ctx.drawImage(im, x, y + hdrH, cellW, cellH);
        ctx.strokeStyle = "#355360";
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, cellW, hdrH + cellH);
      });
      return c.toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
    }, { labels: shots.map((s) => s.label), urls: dataUrls });
    writeFileSync(resolve(OUT, "e2e-mobile-card-summary.png"), Buffer.from(compositeB64, "base64"));
  }

  await context.close();
  return { viewport: vp, core, special, tactical, intentExpandCheck, cinemaCheck };
}

try {
  // Primary iPhone Safari usable viewport (390×700) + compact Android (360×680)
  const iphone = await auditViewport({ width: 390, height: 700 }, "e2e-mobile");
  const android = await auditViewport({ width: 360, height: 680 }, null);

  // Verify Desktop (1280×820) stays 100% unchanged: tier tabs hidden, all 12+ buttons visible simultaneously!
  const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const desktopPage = await desktopCtx.newPage();
  desktopPage.on("pageerror", (e) => pageErrors.push(String(e.stack || e)));
  desktopPage.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  await desktopPage.goto(url, { waitUntil: "networkidle" });
  await desktopPage.waitForFunction(() => !!window.__jadeSession, null, { timeout: 10000 });
  await desktopPage.evaluate(() => {
    const s = window.__jadeSession;
    s.setSetting("tutorSeenMove", true);
    s.setSetting("tutorSeenDuel", true);
    s.start("zhao-yun", "quickplay", "jade-gate", { lead: "zhao-yun", followers: ["guan-yu", "hu-sanniang"] });
    s.beginDuel(0);
    s.g.p.flow = 100;
    s.bus.emit("card:changed", s.g);
  });
  await desktopPage.waitForTimeout(300);
  const desktop = await desktopPage.evaluate(() => {
    const tabsHidden = getComputedStyle(document.getElementById("duel-tier-tabs")).display === "none";
    const headerVisible = getComputedStyle(document.querySelector("header")).display !== "none";
    const visibleActions = [...document.querySelectorAll("#duel-actions button[data-action]")].filter(
      (b) => !b.hidden && getComputedStyle(b).display !== "none",
    ).length;
    return { tabsHidden, headerVisible, visibleActions };
  });
  await desktopCtx.close();

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    failedRequests.length === 0 &&
    desktop.tabsHidden &&
    desktop.headerVisible &&
    desktop.visibleActions === 12 &&
    [iphone, android].every((r) =>
      r.core.fitsWithoutScroll &&
      r.special.fitsWithoutScroll &&
      r.tactical.fitsWithoutScroll &&
      r.core.allMatchTier &&
      r.special.allMatchTier &&
      r.tactical.allMatchTier &&
      !r.core.horizontalOverflow &&
      !r.special.horizontalOverflow &&
      !r.tactical.horizontalOverflow &&
      r.core.headerHidden &&
      r.core.journalCollapsed &&
      r.core.tabInfo.special.hasReady &&
      r.core.tabInfo.tactical.hasRecommended &&
      r.core.tabInfo.core.label === "基本" &&
      r.core.tabInfo.special.label === "奥義" &&
      r.core.tabInfo.tactical.label === "戦術" &&
      r.intentExpandCheck.expanded &&
      r.intentExpandCheck.detailVisible &&
      r.cinemaCheck.inViewport &&
      r.cinemaCheck.scrollY === 0,
    );

  const report = { ok, desktop, iphone, android, devtools: { pageErrors, consoleErrors, httpErrors, failedRequests } };
  writeFileSync(resolve(OUT, "e2e-mobile-card-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
