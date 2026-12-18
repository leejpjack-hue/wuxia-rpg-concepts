#!/usr/bin/env node
/**
 * Runtime Headless Chromium verification for Issue #203:
 * Confirms `animation.html` loads cleanly using existing on-disk backdrops & sprites
 * with zero 404 errors after `assets/animation/` removal.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-animation-check");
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
    res.writeHead(404);
    res.end("Not Found");
    return;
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

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  page.on("pageerror", (e) => pageErrors.push(String(e.stack || e)));
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`); });

  await page.goto(`${url}/animation.html`, { waitUntil: "networkidle" });
  await page.waitForTimeout(450);

  const audit = await page.evaluate(() => {
    const backdrop = document.querySelector("#stage .backdrop");
    const castImgs = [...document.querySelectorAll("#stage .cast img")];
    const visibleBroken = [...document.images]
      .filter((img) => !img.hidden && img.getAttribute("src") && (!img.complete || img.naturalWidth === 0))
      .map((img) => img.getAttribute("src"));
    return {
      scene: document.getElementById("stage")?.dataset?.scene || "",
      backdropSrc: backdrop?.getAttribute("src") || "",
      backdropLoaded: !!(backdrop?.complete && backdrop.naturalWidth > 0),
      castCount: castImgs.length,
      visibleBroken,
    };
  });
  await page.screenshot({ path: resolve(OUT, "01-animation-stage-green.png") });

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    audit.backdropLoaded === true &&
    audit.visibleBroken.length === 0 &&
    !audit.backdropSrc.includes("assets/animation/");

  const report = { ok, audit, devtools: { pageErrors, consoleErrors, httpErrors } };
  writeFileSync(resolve(OUT, "e2e-animation-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
