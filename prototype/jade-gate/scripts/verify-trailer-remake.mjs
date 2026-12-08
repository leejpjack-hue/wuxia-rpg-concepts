#!/usr/bin/env node
/**
 * Real Headless Chromium E2E Verification & Capscreen Capture for the Redone High-Energy + 柔倩 Trailer.
 *
 * Captures & verifies:
 *  - All transparent character cutouts keyed (`isekai-cutout` applied to every `[data-cutout]` img)
 *  - All 3 5-frame Sakuga battle strips sliced & rendered live on `#trailer-fx` canvas
 *  - 柔倩 (Grace & Charm) 5-heroine showcase with silk ribbons & sakura petals (`t = 2.75s`)
 *  - 剛烈 (Power & Styles) 5-warrior hot-house showcase (`t = 3.70s`)
 *  - 3-Band Sakuga Anime Eye-Flash showdown (`t = 4.55s`)
 *  - Live 5-Frame Sakuga Duel Clash Impact #1 (`t = 5.18s`) & Overdrive Impact #2 (`t = 5.94s`)
 *  - Multi-Style Squad Chapter Burst (`t = 6.75s`)
 *  - Grand 9-Hero Hot House of Legends Finale (`t = 9.50s`, JA & EN)
 *  - Mobile viewport (`390x700`) zero horizontal overflow & reduced-motion safety
 *  - Zero pageErrors, zero consoleErrors, zero HTTP 4xx/5xx errors
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-trailer-hothouse");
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
  ".wav": "audio/wav",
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

  await page.goto(`${url}/trailer.html`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__trailerDebug?.ready === true, null, { timeout: 25000 });
  await page.waitForTimeout(250);

  const screenEl = page.locator("#screen");

  // Audit transparent cutout coverage across every [data-cutout] element
  const cutoutAudit = await page.evaluate(() => {
    const imgs = [...document.querySelectorAll("img[data-cutout]")];
    const keyed = imgs.filter((img) => img.classList.contains("isekai-cutout")).length;
    const broken = [...document.images].filter((img) => !img.complete || img.naturalWidth === 0).map((img) => img.src);
    return { totalCutouts: imgs.length, keyed, broken };
  });

  // 1. Poster with Play Cover
  await screenEl.screenshot({ path: resolve(OUT, "01-poster.png") });

  // 2. 柔倩 (Grace & Charm) Heroine Gallery (t = 2.75s)
  const graceMeta = await page.evaluate(() => {
    const f = window.__trailerDebug.sample(2.75, { language: "ja" });
    return {
      scene: f.scene.id,
      shot: f.shot.id,
      mood: f.shot.mood,
      name: document.getElementById("portrait-name")?.textContent,
      role: document.getElementById("portrait-role")?.textContent,
      style: document.getElementById("portrait-style")?.textContent,
    };
  });
  await page.waitForTimeout(120);
  await screenEl.screenshot({ path: resolve(OUT, "02-grace-rouqian.png") });

  // 3. 剛烈 (Power & Styles) Hot-House Gallery (t = 3.70s)
  await page.evaluate(() => window.__trailerDebug.sample(3.70, { language: "ja" }));
  await page.waitForTimeout(120);
  await screenEl.screenshot({ path: resolve(OUT, "03-fury-hothouse.png") });

  // 4. 3-Band Sakuga Anime Eye-Flash Showdown (t = 4.62s)
  await page.evaluate(() => window.__trailerDebug.sample(4.62, { language: "ja" }));
  await page.waitForTimeout(120);
  await screenEl.screenshot({ path: resolve(OUT, "04-eye-clash.png") });

  // 5. Live 5-Frame Sakuga Duel Clash Impact #1 (t = 5.18s)
  const clashMeta = await page.evaluate(() => {
    const f = window.__trailerDebug.sample(5.18, { language: "ja" });
    const canvas = document.getElementById("trailer-fx");
    const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let nonZero = 0;
    for (let i = 3; i < data.length; i += 64) if (data[i] > 20) nonZero++;
    return {
      canvasClash: document.getElementById("screen").classList.contains("canvas-clash"),
      nonZeroSamples: nonZero,
      pose: f.pose,
      travel: f.effects.travel,
    };
  });
  await page.waitForTimeout(120);
  await screenEl.screenshot({ path: resolve(OUT, "05-sakuga-clash.png") });

  // 6. Overdrive Peak Finisher Impact #2 (t = 5.94s)
  await page.evaluate(() => window.__trailerDebug.sample(5.94, { language: "ja" }));
  await page.waitForTimeout(120);
  await screenEl.screenshot({ path: resolve(OUT, "06-overdrive.png") });

  // 7. Multi-Style Squad Burst — Bamboo River Grace (t = 6.75s)
  await page.evaluate(() => window.__trailerDebug.sample(6.75, { language: "ja" }));
  await page.waitForTimeout(120);
  await screenEl.screenshot({ path: resolve(OUT, "07-squad-river.png") });

  // 8. Grand 9-Hero Hot House of Legends Finale (t = 9.50s, JA)
  await page.evaluate(() => window.__trailerDebug.sample(9.50, { language: "ja" }));
  await page.waitForTimeout(120);
  await screenEl.screenshot({ path: resolve(OUT, "08-finale-ensemble.png") });

  // 9. English & Reduced Motion sanity verification
  const enReducedCheck = await page.evaluate(() => {
    const f = window.__trailerDebug.sample(9.50, { language: "en", reduced: true });
    return {
      lang: document.documentElement.lang,
      title: document.getElementById("end-title")?.textContent,
      line: document.getElementById("end-line")?.textContent,
      allEffectsZero: Object.values(f.effects).every((v) => v === 0),
    };
  });

  // 10. Mobile 390x700 viewport layout check
  await page.setViewportSize({ width: 390, height: 700 });
  await page.evaluate(() => window.__trailerDebug.sample(2.75, { language: "ja", reduced: false }));
  await page.waitForTimeout(150);
  const mobileCheck = await page.evaluate(() => ({
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    screenWidth: document.getElementById("screen").getBoundingClientRect().width,
  }));
  await page.screenshot({ path: resolve(OUT, "09-mobile.png") });

  // Compose a crisp 2x3 PR summary contact sheet (`e2e-trailer-summary.png`)
  const tiles = [
    { file: "02-grace-rouqian.png", label: "柔倩 GRACE · 5-HEROINE SILK & PETALS (2.75s)" },
    { file: "03-fury-hothouse.png", label: "剛烈 FURY · MULTI-STYLE SHARDS (3.70s)" },
    { file: "04-eye-clash.png", label: "SAKUGA 3-BAND EYE-FLASH SHOWDOWN (4.62s)" },
    { file: "05-sakuga-clash.png", label: "LIVE 5-FRAME DUEL CLASH · ZHAO YUN + HU SANNIANG VS LÜ BU (5.18s)" },
    { file: "07-squad-river.png", label: "HOT HOUSE SQUAD BURST · SILK & STEEL (6.75s)" },
    { file: "08-finale-ensemble.png", label: "GRAND 9-CHARACTER LEGEND ENSEMBLE FINALE (9.50s)" },
  ];
  const compPage = await context.newPage();
  await compPage.setViewportSize({ width: 1520, height: 1380 });
  const tileHtml = tiles.map((tile) => {
    const b64 = readFileSync(resolve(OUT, tile.file)).toString("base64");
    return `<div class="card"><div class="cap">${tile.label}</div><img src="data:image/png;base64,${b64}"></div>`;
  }).join("");
  await compPage.setContent(`<!doctype html><html><body style="margin:0;padding:24px;background:#070c0f;color:#f5ebd6;font-family:system-ui,sans-serif">
    <h1 style="margin:0 0 16px;font-size:21px;letter-spacing:.05em;color:#f0cc7a">Blades of the Four — Redone 10s Trailer: High-Energy Power × 柔倩 Grace × Hot House Ensemble</h1>
    <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:16px">${tileHtml}</div>
    <style>.card{background:#101a1e;border:1px solid #f0cc7a44;border-radius:8px;overflow:hidden}.cap{padding:9px 13px;font-size:12px;font-weight:700;letter-spacing:.08em;color:#ffd89b;border-bottom:1px solid #ffffff14}img{display:block;width:100%;height:auto}</style>
  </body></html>`);
  await compPage.screenshot({ path: resolve(OUT, "e2e-trailer-summary.png"), fullPage: true });
  await compPage.close();

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    cutoutAudit.broken.length === 0 &&
    cutoutAudit.keyed === cutoutAudit.totalCutouts &&
    clashMeta.canvasClash === true &&
    clashMeta.nonZeroSamples > 400 &&
    enReducedCheck.allEffectsZero === true &&
    mobileCheck.horizontalOverflow === false;

  const report = {
    ok,
    cutoutAudit,
    graceMeta,
    clashMeta,
    enReducedCheck,
    mobileCheck,
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-trailer-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
