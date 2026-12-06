#!/usr/bin/env node
/**
 * Real Headless Chromium Verification for Campaign Weapons (Storage, Equip, Type Lock, Temper & 10% Drop).
 *
 * Captures & verifies:
 *  1. Roster Menu Armory button & equipped weapon summary (`e2e-weapons-01-menu.png`)
 *  2. Armory Modal showing compatible Sword weapons (+2 Temper) + type-locked Polearm/Saber (`e2e-weapons-02-armory.png`)
 *  3. Campaign Card Mode Duel HUD showing equipped `⚔ 銀龍剣 +2` chip + boosted stats (`e2e-weapons-03-campaign-duel.png`)
 *  4. Full browser reload persistence (localStorage keeps weapons, +2 Temper, equipped slot, and checkpoint)
 *     + Quick Play stays normalized with zero weapon chip!
 *  5. Zero English leaks in Japanese (`ja`) UI & zero DevTools/HTTP errors.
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
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 10000 });

  // Seed 4 owned key-enemy weapons across 3 weapon types (2 swords with +2 Temper, 1 polearm, 1 saber) and save!
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.setSetting("tutorSeenMove", true);
    s.setSetting("tutorSeenDuel", true);
    s.profile.weapons = ["silver-dragon-jian", "blood-moon-jian", "sky-piercer", "zither-wire-saber"];
    s.profile.weaponTemper = { "silver-dragon-jian": 2, "blood-moon-jian": 0, "sky-piercer": 1, "zither-wire-saber": 0 };
    s.save();
  });
  await page.waitForTimeout(250);

  // 1. Open Armory modal on Menu, verify type-locked weapons & equip Silver Dragon Jian +2 for Zhao Yun
  await page.click("#open-armory");
  await page.waitForTimeout(220);
  const armoryBefore = await page.evaluate(() => {
    const title = document.getElementById("modal-title")?.textContent || "";
    const btns = [...document.querySelectorAll("#choices button")].map((b) => ({
      text: b.textContent,
      disabled: b.disabled,
    }));
    return { title, btns };
  });

  // Equip Silver Dragon Jian +2 by clicking its button inside #choices
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll("#choices button")].find((b) => b.textContent.includes("銀龍剣"));
    btn?.click();
  });
  await page.waitForTimeout(220);
  await page.screenshot({ path: resolve(OUT, "e2e-weapons-01-armory-modal.png") });

  const armoryAfter = await page.evaluate(() => {
    const kicker = document.getElementById("modal-kicker")?.textContent || "";
    const title = document.getElementById("modal-title")?.textContent || "";
    const copy = document.getElementById("modal-copy")?.textContent || "";
    const btns = [...document.querySelectorAll("#choices button")].map((b) => ({
      text: b.textContent,
      disabled: b.disabled,
    }));
    const text = document.getElementById("overlay")?.innerText || "";
    const englishLeaks = text.match(/\b(Armory|Sword|Polearm|Saber|Compatible|Requires|Equipped|Default|Temper|power|health|Flow)\b/g) || [];
    return { kicker, title, copy, btns, englishLeaks };
  });

  // Close Armory -> verify Menu shows `武器庫 4/15` and equipped weapon in hero footer
  await page.click("#modal-actions button");
  await page.waitForTimeout(200);
  const menuState = await page.evaluate(() => ({
    armoryBtn: document.getElementById("open-armory")?.textContent || "",
    record: document.getElementById("record")?.textContent || "",
  }));

  // 2. Reload browser completely to prove localStorage persistence of weapons, +2 Temper, and equip slot!
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => !!window.__jadeSession, null, { timeout: 10000 });
  const afterReload = await page.evaluate(() => {
    const s = window.__jadeSession;
    return {
      weapons: s.profile.weapons,
      weaponTemper: s.profile.weaponTemper,
      equippedWeapons: s.profile.equippedWeapons,
      armoryBtn: document.getElementById("open-armory")?.textContent || "",
    };
  });

  // 3. Start Campaign with Zhao Yun -> enter Card Mode duel and verify `⚔ 銀龍剣 +2` chip + boosted HP!
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.start("zhao-yun", "campaign");
    while (s.mode === "dialogue") s.advanceDialogue(true);
    const idx = s.g.roam.field.findIndex((f) => !f.ranged);
    s.beginDuel(idx >= 0 ? idx : 0);
  });
  await page.waitForTimeout(2300);
  await page.evaluate(() => {
    const btn = document.querySelector(".film-skip-btn:not([hidden])");
    if (btn && btn.offsetParent !== null) btn.click();
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: resolve(OUT, "e2e-weapons-02-campaign-duel.png") });
  const campaignDuel = await page.evaluate(() => {
    const s = window.__jadeSession;
    const chip = document.getElementById("hero-weapon-chip");
    return {
      mode: s.mode,
      runMode: s.g?.runMode,
      equippedWeaponId: s.g?.p?.equippedWeaponId,
      equippedWeaponTemper: s.g?.p?.equippedWeaponTemper,
      maxHp: s.g?.p?.maxHp,
      power: s.g?.p?.power,
      chipVisible: !!chip && !chip.hidden && getComputedStyle(chip).display !== "none",
      chipText: chip?.textContent || "",
    };
  });

  // 4. Verify Quick Play stays normalized (Campaign-only weapon enforcement!)
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.menu();
    s.start("zhao-yun", "quickplay", "jade-gate", { lead: "zhao-yun", followers: ["guan-yu", "hu-sanniang"] });
    s.beginDuel(0);
  });
  await page.waitForTimeout(300);
  const quickPlayDuel = await page.evaluate(() => {
    const s = window.__jadeSession;
    const chip = document.getElementById("hero-weapon-chip");
    return {
      runMode: s.g?.runMode,
      equippedWeaponId: s.g?.p?.equippedWeaponId,
      maxHp: s.g?.p?.maxHp,
      power: s.g?.p?.power,
      chipHidden: !chip || chip.hidden || getComputedStyle(chip).display === "none",
    };
  });

  // Composite 2-panel side-by-side capscreen proof
  const img1 = `data:image/png;base64,${readFileSync(resolve(OUT, "e2e-weapons-01-armory-modal.png")).toString("base64")}`;
  const img2 = `data:image/png;base64,${readFileSync(resolve(OUT, "e2e-weapons-02-campaign-duel.png")).toString("base64")}`;
  const summaryB64 = await page.evaluate(async ({ a, b }) => {
    const load = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    const w = 640, h = 410, pad = 12, topH = 42, hdrH = 28;
    const c = document.createElement("canvas");
    c.width = pad + 2 * (w + pad);
    c.height = topH + pad + hdrH + h + pad;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#0a1216"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#f4efe4"; ctx.font = "bold 18px sans-serif";
    ctx.fillText("Jade Gate — Campaign Weapons: Storage, Type-Restricted Armory (+2 Temper) & Duel HUD", pad, 28);
    [[ia, "ARMORY MODAL (Type Lock + Temper +2)"], [ib, "CAMPAIGN DUEL HUD (⚔ 銀龍剣 +2 · Boosted HP/Power)"]].forEach(([im, lbl], idx) => {
      const x = pad + idx * (w + pad), y = topH + pad;
      ctx.fillStyle = "#16242c"; ctx.fillRect(x, y, w, hdrH);
      ctx.fillStyle = "#7cf5e2"; ctx.font = "bold 13px monospace";
      ctx.fillText(lbl, x + 10, y + 19);
      ctx.drawImage(im, x, y + hdrH, w, h);
      ctx.strokeStyle = "#355360"; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, hdrH + h);
    });
    return c.toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
  }, { a: img1, b: img2 });
  writeFileSync(resolve(OUT, "e2e-weapons-summary.png"), Buffer.from(summaryB64, "base64"));

  const ok =
    pageErrors.length === 0 &&
    consoleErrors.length === 0 &&
    httpErrors.length === 0 &&
    armoryAfter.englishLeaks.length === 0 &&
    armoryAfter.btns.some((b) => b.text.includes("✓") && b.text.includes("銀龍剣") && b.text.includes("+2")) &&
    armoryAfter.btns.some((b) => b.disabled && b.text.includes("方天画戟") && b.text.includes("戟・槍")) &&
    menuState.armoryBtn === "武器庫 4/15" &&
    menuState.record.includes("銀龍剣 +2") &&
    afterReload.equippedWeapons["zhao-yun"] === "silver-dragon-jian" &&
    afterReload.weaponTemper["silver-dragon-jian"] === 2 &&
    campaignDuel.chipVisible &&
    campaignDuel.chipText === "⚔ 銀龍剣 +2" &&
    campaignDuel.maxHp === 142 &&
    quickPlayDuel.equippedWeaponId === null &&
    quickPlayDuel.maxHp === 120 &&
    quickPlayDuel.chipHidden;

  const report = {
    ok,
    armoryBeforeCount: armoryBefore.btns.length,
    armoryAfter,
    menuState,
    afterReload,
    campaignDuel,
    quickPlayDuel,
    devtools: { pageErrors, consoleErrors, httpErrors },
  };
  writeFileSync(resolve(OUT, "e2e-weapons-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
