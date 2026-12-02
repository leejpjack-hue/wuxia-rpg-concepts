#!/usr/bin/env node
/**
 * Headless Chromium Japanese-Mode (`ja`) UI & Item Localization Proof (Issue #193).
 * Verifies zero leaked English text on live rendered DOM across:
 *   1. Card Mode (carried curios + tooltips + enemy title + special arts 6-0/Q/R + combat log)
 *   2. Pass Merchant Shop modal (carried curios + stock + Renown copy)
 *   3. Codex modal (heroes, rivals, curios)
 *   4. Tea House / Waystation (meridian acupoints + crossing cavities)
 * Saves real Chromium capscreens to `capscreens-isekai-motion/e2e-ja-*.png`.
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
      const ext = extname(abs).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      res.end(readFileSync(abs));
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolveServer({ server, url: `http://127.0.0.1:${port}` });
    });
  });
}

const { server, url } = await startStaticServer();
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
});

const consoleErrors = [];
const pageErrors = [];
const httpErrors = [];

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);

  const scanVisibleLeaks = async (rootSelector) => page.evaluate((sel) => {
    const root = document.querySelector(sel);
    if (!root) return { visibleTextLen: 0, leaks: [] };
    const allow = /^(?:WASD|Space|Esc|Shift|Q-Doll|RPG|English)$/i;
    const leaks = [];
    const checkText = (where, text) => {
      const clean = (text || "").trim();
      if (!clean) return;
      const words = clean.match(/[A-Za-z]{3,}/g) || [];
      const bad = words.filter((w) => !allow.test(w));
      if (bad.length) leaks.push({ where, bad, sample: clean.slice(0, 120) });
    };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const el = node.parentElement;
      if (!el || el.closest("[hidden]") || getComputedStyle(el).display === "none") continue;
      if (el.tagName === "OPTION" && el.value === "en") continue;
      checkText(el.id || el.className || el.tagName, node.textContent);
    }
    for (const el of root.querySelectorAll("*")) {
      if (el.closest("[hidden]") || getComputedStyle(el).display === "none") continue;
      if (el.hasAttribute("title")) checkText(`${el.className || el.tagName}[title]`, el.getAttribute("title"));
      for (const pseudo of ["::before", "::after"]) {
        const c = getComputedStyle(el, pseudo).content;
        if (c && c !== "none" && c !== "normal" && c !== '""') {
          checkText(`${el.id || el.className || el.tagName}${pseudo}`, c.replace(/^["']|["']$/g, ""));
        }
      }
    }
    return { visibleTextLen: root.innerText.length, leaks };
  }, rootSelector);

  // 1. Card Mode in JA with carried curios, tooltips, status chips, enemy title, special arts, and combat log
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.setSetting("language", "ja");
    s.start("zhao-yun", "quickplay", "jade-gate", { lead: "zhao-yun", followers: ["guan-yu", "hu-sanniang"] });
    s.g.curios = ["jade-pendant", "twin-irons", "night-eye", "ashen-tally"];
    s.beginDuel(0);
    const e = s.g.enemies[0];
    e.id = "ashen-priest";
    e.kind = "ashen-priest";
    e.name = "Ashen Priest";
    e.title = "BANNER CHOIR";
    e.art = "warden-sprite";
    e.hp = e.maxHp = 220;
    s.g.p.hp = s.g.p.maxHp - 25;
    s.g.p.flow = 80;
    s.g.duel.charged = 1.45;
    s.g.duel.status.hero.bleed = { turns: 2, amount: 3 };
    s.g.duel.status.enemy.vulnerable = { turns: 2, bonus: 0.35 };
    s.combat.act("guard");
    s.bus.emit("card:changed", s.g);
  });
  await page.waitForTimeout(2400);
  await page.screenshot({ path: resolve(OUT, "e2e-ja-card-items.png"), fullPage: true });
  const cardScan = await scanVisibleLeaks("#play");
  const curioTooltips = await page.evaluate(() =>
    [...document.querySelectorAll("#curio-icons .curio-chip")].map((el) => el.getAttribute("title")),
  );

  // 2. Pass Merchant Shop modal with carried curios
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.menu();
    s.start("zhao-yun", "campaign");
    while (s.mode === "dialogue") s.advanceDialogue(true);
    s.beginDuel(0);
    s.g.curios = ["jade-pendant", "twin-irons", "night-eye"];
    s.g.score = 620;
    s.g.map.shop = { stock: s.draftShopStock(), bought: [] };
    s.transition("map");
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: resolve(OUT, "e2e-ja-shop.png") });
  const shopScan = await scanVisibleLeaks("#overlay");

  // 3. Codex modal with unlocked heroes, rivals, and curios
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.unlockCodex("rivals", "bandit");
    s.unlockCodex("rivals", "ashen-priest");
    s.unlockCodex("rivals", "pugilist");
    s.unlockCodex("curios", "jade-pendant");
    s.unlockCodex("curios", "twin-irons");
    s.unlockCodex("curios", "night-eye");
    s.menu();
    document.getElementById("open-codex").click();
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: resolve(OUT, "e2e-ja-codex.png") });
  const codexScan = await scanVisibleLeaks("#overlay");

  // 4. Tea House / Waystation Meridians
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.profile.wallet = 1200;
    s.save();
    s.transition("waystation");
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: resolve(OUT, "e2e-ja-tea-meridians.png") });
  const teaScan = await scanVisibleLeaks("#overlay");

  const report = {
    ok:
      pageErrors.length === 0 &&
      consoleErrors.length === 0 &&
      httpErrors.length === 0 &&
      cardScan.leaks.length === 0 &&
      shopScan.leaks.length === 0 &&
      codexScan.leaks.length === 0 &&
      teaScan.leaks.length === 0 &&
      curioTooltips.length === 4,
    curioTooltips,
    scans: { cardScan, shopScan, codexScan, teaScan },
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-ja-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
