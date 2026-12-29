#!/usr/bin/env node
/**
 * Headless Chromium proof for Issue #221:
 * Continue after a cleared vanguard names last fight Break the vanguard,
 * next step Run the archers' gauntlet, and the pass HUD matches that later encounter.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-continue-restore");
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
}

function attachErrors(page) {
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const loc = m.location()?.url || "";
    consoleErrors.push(`${m.text()} ${loc}`.trim());
  });
  page.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });
}

async function readLanding(page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll("#choices > *")].map((el) => el.textContent);
    return {
      mode: window.__jadeSession.mode,
      continueLanding: window.__jadeSession.continueLanding,
      encounterIndex: window.__jadeSession.g?.encounterIndex,
      encounter: window.__jadeSession.encounter?.title || null,
      vanguardCleared: window.__jadeSession.openAreaCleared("vanguard"),
      remainingAreas: [...new Set((window.__jadeSession.g?.roam?.field || []).map((r) => r.area))],
      kicker: document.getElementById("modal-kicker")?.textContent || "",
      title: document.getElementById("modal-title")?.textContent || "",
      rows,
      hud: document.getElementById("roam-objective")?.textContent || "",
      overlayHidden: !!document.getElementById("overlay")?.hidden,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
}

try {
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const dPage = await dCtx.newPage();
  attachErrors(dPage);
  await seedClearedVanguard(dPage, "en");
  await continueAfterReload(dPage, "en");
  const desktopLanding = await readLanding(dPage);
  await dPage.locator("#modal-actions button.primary").scrollIntoViewIfNeeded();
  await dPage.screenshot({ path: resolve(OUT, "01-desktop-continue-landing.png") });
  await dPage.click("#modal-actions button.primary");
  await dPage.waitForTimeout(250);
  const desktopHud = await readLanding(dPage);
  await dPage.screenshot({ path: resolve(OUT, "02-desktop-pass-hud.png") });
  await dCtx.close();

  const mCtx = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const mPage = await mCtx.newPage();
  attachErrors(mPage);
  await seedClearedVanguard(mPage, "en");
  await continueAfterReload(mPage, "en");
  const phoneLanding = await readLanding(mPage);
  await mPage.locator("#modal-actions button.primary").scrollIntoViewIfNeeded();
  await mPage.screenshot({ path: resolve(OUT, "03-phone-continue-landing.png") });
  await mPage.click("#modal-actions button.primary");
  await mPage.waitForTimeout(250);
  const phoneHud = await readLanding(mPage);
  await mPage.screenshot({ path: resolve(OUT, "04-phone-pass-hud.png") });
  await mCtx.close();

  const jaCtx = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const jaPage = await jaCtx.newPage();
  attachErrors(jaPage);
  await seedClearedVanguard(jaPage, "ja");
  await continueAfterReload(jaPage, "ja");
  const jaLanding = await readLanding(jaPage);
  await jaPage.locator("#modal-actions button.primary").scrollIntoViewIfNeeded();
  await jaPage.screenshot({ path: resolve(OUT, "05-phone-continue-landing-ja.png") });
  await jaPage.click("#modal-actions button.primary");
  await jaPage.waitForTimeout(250);
  const jaHud = await readLanding(jaPage);
  await jaCtx.close();

  const compCtx = await browser.newContext({ viewport: { width: 1460, height: 980 } });
  const compPage = await compCtx.newPage();
  const img = (f) => readFileSync(resolve(OUT, f)).toString("base64");
  await compPage.setContent(`<!doctype html><html><body style="margin:0;padding:20px;background:#081012;color:#f5ebd6;font-family:system-ui,sans-serif">
    <h1 style="margin:0 0 14px;font-size:19px;color:#e7c27a">Issue #221 — Continue after cleared vanguard names last fight and later pass HUD</h1>
    <div style="display:grid;grid-template-columns:1.6fr 1fr;gap:14px;align-items:start">
      <div class="card"><div class="cap">DESKTOP 1280×820 — CONTINUE LANDING</div><img src="data:image/png;base64,${img("01-desktop-continue-landing.png")}"></div>
      <div class="card"><div class="cap">PHONE 390×700 — CONTINUE LANDING</div><img src="data:image/png;base64,${img("03-phone-continue-landing.png")}"></div>
      <div class="card"><div class="cap">DESKTOP 1280×820 — PASS HUD AFTER DISMISS</div><img src="data:image/png;base64,${img("02-desktop-pass-hud.png")}"></div>
      <div class="card"><div class="cap">PHONE 390×700 — PASS HUD AFTER DISMISS</div><img src="data:image/png;base64,${img("04-phone-pass-hud.png")}"></div>
    </div>
    <style>.card{background:#121e20;border:1px solid #e7c27a55;border-radius:8px;overflow:hidden}.cap{padding:8px 11px;font-size:11px;font-weight:700;letter-spacing:.05em;color:#f3d997;border-bottom:1px solid #ffffff16}img{display:block;width:100%;height:auto}</style>
  </body></html>`);
  await compPage.screenshot({ path: resolve(OUT, "e2e-continue-restore-summary.png"), fullPage: true });
  await compCtx.close();

  const landingOk = (snap, last, next) =>
    snap.continueLanding === true &&
    snap.encounterIndex === 1 &&
    snap.vanguardCleared === true &&
    snap.rows.some((t) => t.includes(last)) &&
    snap.rows.some((t) => t.includes(next)) &&
    snap.remainingAreas.every((area) => !String(area).startsWith("vanguard")) &&
    snap.overflowX === false;

  const hudOk = (snap, title) =>
    snap.continueLanding === false &&
    snap.mode === "exploring" &&
    snap.encounterIndex === 1 &&
    snap.encounter === "Run the archers' gauntlet" &&
    snap.hud === title &&
    snap.overlayHidden === true &&
    snap.overflowX === false;

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.filter((text) => !/favicon\.ico/.test(text)).length === 0 &&
    httpErrors.filter((text) => !/favicon\.ico/.test(text)).length === 0 &&
    landingOk(desktopLanding, "Break the vanguard", "Run the archers' gauntlet") &&
    hudOk(desktopHud, "Run the archers' gauntlet") &&
    landingOk(phoneLanding, "Break the vanguard", "Run the archers' gauntlet") &&
    hudOk(phoneHud, "Run the archers' gauntlet") &&
    landingOk(jaLanding, "先鋒を突破せよ", "弓兵の待ち伏せを突破せよ") &&
    hudOk(jaHud, "弓兵の待ち伏せを突破せよ");

  const report = {
    ok,
    issue: 221,
    desktopLanding,
    desktopHud,
    phoneLanding,
    phoneHud,
    jaLanding,
    jaHud,
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-continue-restore-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
