#!/usr/bin/env node
/**
 * Headless Chromium proof for Issue #252:
 * Phone pass HUD shows the later encounter title after Continue and after retry,
 * while 構え比較 · 玉衡 and pause stay reachable without horizontal overflow.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-phone-pass-hud");
mkdirSync(OUT, { recursive: true });

const pwPath = [
  resolve(ROOT, "../../.worktrees/tools/node_modules/playwright-core/index.mjs"),
  resolve(ROOT, "../../.worktrees/tools/node_modules/playwright-core/index.js"),
  "/home/ubuntu/.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core/index.js",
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
const browser = await chromium.launch({
  headless: true,
  executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined,
  args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
});

const pageErrors = [];
const consoleErrors = [];
const httpErrors = [];

function attachErrors(page) {
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const loc = m.location()?.url || "";
    consoleErrors.push(`${m.text()} ${loc}`.trim());
  });
  page.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });
}

async function seedClearedVanguard(page, language) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });
  await page.evaluate((lang) => {
    const s = window.__jadeSession;
    s.setSetting("language", lang);
    s.setSetting("reducedMotion", true);
    s.setSetting("tutorSkipped", true);
    s.start("zhao-yun", "campaign", "jade-gate");
    while (s.mode === "dialogue") s.advanceDialogue(true);
    while (s.mode === "exploring" && s.g.roam.field.some((r) => String(r.area).startsWith("vanguard"))) {
      const idx = s.g.roam.field.findIndex((r) => String(r.area).startsWith("vanguard") && !r.ranged);
      if (idx < 0) break;
      s.beginDuel(idx);
      s.g.enemies[0].hp = 1;
      s.combat.act("attack");
      if (s.g.duel?.result?.pending) s.acknowledgeFirstDuelResult();
    }
    if (s.mode === "upgrade") s.chooseDiscipline("power");
    s.pause();
    s.menu();
  }, language);
}

async function continueAfterReload(page, language) {
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 15000 });
  await page.evaluate((lang) => {
    window.__jadeSession.setSetting("language", lang);
  }, language);
  await page.click("#continue");
  await page.waitForTimeout(200);
  await page.click("#modal-actions button.primary");
  await page.waitForTimeout(250);
}

async function retryLaterEncounter(page) {
  await page.evaluate(() => {
    const s = window.__jadeSession;
    const laterIdx = s.g.roam.field.findIndex((r) => !r.ranged);
    s.beginDuel(laterIdx);
    s.g.p.hp = 1;
    s.combat.act("attack");
  });
  await page.waitForTimeout(200);
  await page.click("#modal-actions button.primary");
  await page.waitForTimeout(250);
}

async function readHud(page) {
  return page.evaluate(() => {
    const heading = document.querySelector("#roam .duel-heading > div:first-child");
    const h1 = document.getElementById("roam-objective");
    const loadout = document.getElementById("roam-loadout");
    const pause = document.getElementById("roam-pause");
    const hr = heading.getBoundingClientRect();
    const h1r = h1.getBoundingClientRect();
    const lr = loadout.getBoundingClientRect();
    const pr = pause.getBoundingClientRect();
    const inView = (r) => r.width > 8 && r.height > 8 && r.left >= -1 && r.right <= window.innerWidth + 1 && r.top >= -1 && r.bottom <= window.innerHeight + 1;
    return {
      mode: window.__jadeSession.mode,
      encounter: window.__jadeSession.encounter?.title || null,
      title: h1.textContent,
      headingWidth: hr.width,
      h1Width: h1r.width,
      titleReadable: h1r.width >= 48 && h1r.height >= 12,
      loadoutText: loadout.textContent,
      loadoutVisible: inView(lr),
      pauseVisible: inView(pr),
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
}

function hudOk(snap, title, loadout) {
  return snap.mode === "exploring"
    && snap.encounter === "Run the archers' gauntlet"
    && snap.title === title
    && snap.headingWidth > 0
    && snap.titleReadable
    && snap.loadoutText === loadout
    && snap.loadoutVisible
    && snap.pauseVisible
    && snap.overflowX === false;
}

try {
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const phonePage = await phoneCtx.newPage();
  attachErrors(phonePage);
  await seedClearedVanguard(phonePage, "ja");
  await continueAfterReload(phonePage, "ja");
  const phoneContinue = await readHud(phonePage);
  await phonePage.screenshot({ path: resolve(OUT, "01-phone-continue-hud.png") });
  await retryLaterEncounter(phonePage);
  const phoneRetry = await readHud(phonePage);
  await phonePage.screenshot({ path: resolve(OUT, "02-phone-retry-hud.png") });
  await phoneCtx.close();

  const deskCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const deskPage = await deskCtx.newPage();
  attachErrors(deskPage);
  await seedClearedVanguard(deskPage, "ja");
  await continueAfterReload(deskPage, "ja");
  const desktopHud = await readHud(deskPage);
  await deskPage.screenshot({ path: resolve(OUT, "03-desktop-continue-hud.png") });
  await deskCtx.close();

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.filter((text) => !/favicon\.ico/.test(text)).length === 0 &&
    httpErrors.filter((text) => !/favicon\.ico/.test(text)).length === 0 &&
    hudOk(phoneContinue, "弓兵の待ち伏せを突破せよ", "構え比較 · 玉衡") &&
    hudOk(phoneRetry, "弓兵の待ち伏せを突破せよ", "構え比較 · 玉衡") &&
    hudOk(desktopHud, "弓兵の待ち伏せを突破せよ", "構え比較 · 玉衡");

  const report = { ok, issue: 252, phoneContinue, phoneRetry, desktopHud, devtools: { pageErrors, consoleErrors, httpErrors } };
  writeFileSync(resolve(OUT, "e2e-phone-pass-hud-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
