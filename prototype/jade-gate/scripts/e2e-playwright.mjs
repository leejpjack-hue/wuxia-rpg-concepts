#!/usr/bin/env node
/**
 * Real Headless Chromium (Playwright + DevTools) End-to-End Verification for Jade Gate.
 *
 * Serves `prototype/jade-gate/` over HTTP, drives real user flows in Chromium, collects
 * DevTools console/page/network errors, inspects live DOM/Canvas pixels, and saves real
 * browser capscreens under `capscreens-isekai-motion/e2e-*.png`.
 */
import http from "node:http";
import { readFileSync, existsSync, statSync, writeFileSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");
const OUT = resolve(ROOT, "capscreens-isekai-motion");

// Resolve locally installed playwright-core without downloading anything
const pwCandidates = [
  resolve(ROOT, "../../.worktrees/tools/node_modules/playwright-core/index.mjs"),
  resolve(ROOT, "../../.worktrees/tools/node_modules/playwright-core/index.js"),
  "/home/leejpjack/fight-motion-kit-hm-cam-10/node_modules/playwright-core/index.js",
];
const pwPath = pwCandidates.find((p) => existsSync(p));
if (!pwPath) throw new Error(`playwright-core not found in: ${pwCandidates.join(", ")}`);
const pwMod = await import(pathToFileURL(pwPath).href);
const chromium = pwMod.chromium || pwMod.default?.chromium;

const chromePath = "/home/leejpjack/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome";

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
  ".mp3": "audio/mpeg",
};

function startStaticServer() {
  return new Promise((resolveServer) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || "/").split("?")[0];
      let rel = decodeURIComponent(cleanUrl === "/" ? "/index.html" : cleanUrl);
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
const consoleWarnings = [];
const pageErrors = [];
const failedRequests = [];
const httpErrors = [];

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 1 });
  const page = await context.newPage();

  page.on("pageerror", (err) => pageErrors.push(String(err.stack || err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
    if (msg.type() === "warning") consoleWarnings.push(msg.text());
  });
  page.on("requestfailed", (req) => failedRequests.push(`${req.url()} -> ${req.failure()?.errorText || "failed"}`));
  page.on("response", (res) => {
    if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`);
  });

  // 1. Load Menu
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  await page.screenshot({ path: resolve(OUT, "e2e-01-menu.png") });

  const menuCheck = await page.evaluate(() => {
    const imgs = [...document.querySelectorAll("img")].filter((i) => !i.hidden && i.offsetWidth > 0);
    const broken = imgs.filter((i) => i.naturalWidth === 0).map((i) => i.src);
    return {
      visibleImgCount: imgs.length,
      brokenImgs: broken,
      hasSession: !!window.__jadeSession,
      mode: window.__jadeSession?.mode,
    };
  });

  // 2. Enter Quick Play (Zhao Yun + Guan Yu + Hu Sanniang) -> Roam Mode Q-Mode Chibi Walking & Sprint!
  await page.evaluate(() => {
    const s = window.__jadeSession;
    s.start("zhao-yun", "quickplay", "jade-gate", { lead: "zhao-yun", followers: ["guan-yu", "hu-sanniang"] });
  });
  // Wait for roam terrain + chibi 5-frame strips to load, then immediately walk & Qinggong Sprint left away from vanguard!
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(900);
  await page.keyboard.down("ShiftLeft");
  await page.keyboard.down("ArrowLeft");
  await page.waitForTimeout(420);
  await page.keyboard.up("ArrowLeft");
  await page.keyboard.up("ShiftLeft");
  await page.screenshot({ path: resolve(OUT, "e2e-02-roam-chibi.png") });

  const roamCheck = await page.evaluate(() => {
    const c = document.getElementById("roam-actors");
    const rect = c?.getBoundingClientRect();
    return {
      mode: window.__jadeSession?.mode,
      roamCanvasVisible: !!rect && rect.width > 200 && rect.height > 200,
      heroPos: { x: Math.round(window.__jadeSession?.g?.p?.x || 0), y: Math.round(window.__jadeSession?.g?.p?.y || 0) },
      stamina: Math.round(window.__jadeSession?.g?.roam?.stamina ?? -1),
    };
  });

  // 3. Enter Card Mode Duel against Guan Yu!
  const setupGuanYuDuel = async () => {
    await page.evaluate(() => {
      const s = window.__jadeSession;
      if (s.mode !== "playing") s.beginDuel(0);
      const e = s.g.enemies[0];
      e.id = "guan-yu";
      e.heroId = "guan-yu";
      e.kind = "guan-yu";
      e.name = "Guan Yu";
      e.title = "Green Dragon";
      e.art = "guan-yu-sprite";
      e.hp = e.maxHp = 500;
      s.g.p.hp = s.g.p.maxHp;
      s.g.p.flow = 100;
      s.bus.emit("card:changed", s.g);
    });
  };
  await setupGuanYuDuel();
  // Wait for intro film to finish (1.9s) + combat strips to warm!
  await page.waitForTimeout(2600);
  await page.screenshot({ path: resolve(OUT, "e2e-03-duel-idle.png") });

  // Measure live stage pixels while standing idle
  const idleCanvasStats = await page.evaluate(async () => {
    const c = document.getElementById("duel-stage-canvas");
    const ctx = c.getContext("2d");
    const sampleRight = () => {
      const d = ctx.getImageData(Math.round(c.width * 0.55), Math.round(c.height * 0.1), Math.round(c.width * 0.3), Math.round(c.height * 0.8)).data;
      let opaque = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 20) opaque++;
      return { data: d, opaque };
    };
    const s1 = sampleRight();
    await new Promise((r) => setTimeout(r, 450));
    const s2 = sampleRight();
    let bigDiff = 0;
    for (let i = 0; i < s1.data.length; i += 4) {
      if (Math.abs(s1.data[i] - s2.data[i]) + Math.abs(s1.data[i+1] - s2.data[i+1]) + Math.abs(s1.data[i+2] - s2.data[i+2]) > 90) {
        bigDiff++;
      }
    }
    const rect = c.getBoundingClientRect();
    const heroCard = document.getElementById("hero-card")?.getBoundingClientRect();
    return {
      stageSize: { w: Math.round(rect.width), h: Math.round(rect.height) },
      heroCardBelowStage: heroCard ? heroCard.top >= rect.bottom - 4 : null,
      rightOpaquePx: s1.opaque,
      idlePixelChangePct: Number(((bigDiff / Math.max(1, s1.opaque)) * 100).toFixed(2)),
    };
  });

  // Helper: wait deterministically for the exact camera angle (`dataset.camAngle`).
  // When `canvasSnap` is true, captures the composited stage+FX canvas inside the exact rAF tick (0ms drift for tight cuts!).
  const captureUltimateCut = async (wantAngle, offsetMs, fileName, canvasSnap = false) => {
    await setupGuanYuDuel();
    await page.waitForTimeout(120);
    await page.click('[data-action="ultimate"]');
    if (canvasSnap) {
      const dataUrl = await page.waitForFunction((angle) => {
        const film = document.querySelector(".strike-film");
        if (film?.dataset?.camAngle !== angle) return false;
        const s = document.querySelector(".film-stage-canvas");
        const fx = document.querySelector(".film-fx-canvas");
        if (!s) return false;
        const out = document.createElement("canvas");
        out.width = s.width; out.height = s.height;
        const ctx = out.getContext("2d");
        ctx.fillStyle = "#080f14"; ctx.fillRect(0, 0, out.width, out.height);
        ctx.drawImage(s, 0, 0);
        if (fx) ctx.drawImage(fx, 0, 0, out.width, out.height);
        return out.toDataURL("image/png");
      }, wantAngle, { timeout: 8000, polling: "raf" }).then((h) => h.jsonValue());
      writeFileSync(resolve(OUT, fileName), Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ""), "base64"));
    } else {
      await page.waitForFunction(
        (angle) => document.querySelector(".strike-film")?.dataset?.camAngle === angle,
        wantAngle,
        { timeout: 8000, polling: "raf" },
      );
      if (offsetMs > 0) await page.waitForTimeout(offsetMs);
      await page.screenshot({ path: resolve(OUT, fileName) });
    }
    const meta = await page.evaluate(() => {
      const film = document.querySelector(".strike-film");
      const cutin = document.querySelector(".film-cutin");
      const img = document.querySelector(".film-cutin-img");
      return {
        camAngle: film?.dataset?.camAngle,
        phase: film?.dataset?.phase,
        damageText: document.querySelector(".film-number")?.textContent,
        cutinVisible: !!(cutin && !cutin.hidden && parseFloat(getComputedStyle(cutin).opacity) > 0.1),
        cutinRect: cutin?.getBoundingClientRect()?.toJSON?.(),
        imgRect: img?.getBoundingClientRect()?.toJSON?.(),
        cutinIsCutout: img?.classList?.contains?.("isekai-cutout") || false,
        sakugaEyeMode: cutin?.dataset?.sakugaEye || null,
        skipText: document.querySelector(".film-skip-btn")?.textContent,
      };
    });
    // Skip cleanly (atomic DOM click avoids race if the film naturally completes right after screenshot!)
    const clickedSkip = await page.evaluate(() => {
      const btn = document.querySelector(".film-skip-btn:not([hidden])");
      if (btn && btn.offsetParent !== null) { btn.click(); return true; }
      return false;
    });
    if (!clickedSkip) await page.keyboard.press("Space");
    await page.waitForFunction(
      () => {
        const f = document.querySelector(".strike-film");
        return !f || f.hidden;
      },
      null,
      { timeout: 6000 },
    );
    await page.waitForTimeout(160);
    return meta;
  };

  // Capture ALL 6 key real-Chrome multi-angle cuts of Ultimate (6.4s) deterministically!
  const cutinMeta = await captureUltimateCut("close-hero-eyes", 0, "e2e-04-ultimate-cutin.png", false);
  const lowAngleMeta = await captureUltimateCut("low-hero-up", 0, "e2e-05-ultimate-low-angle.png", false);
  const splitClashMeta = await captureUltimateCut("split-clash", 0, "e2e-06-ultimate-split-clash.png", true);
  const skyVortexMeta = await captureUltimateCut("sky-dive", 0, "e2e-07-ultimate-sky-vortex.png", true);
  const dutchImpactMeta = await captureUltimateCut("dutch-impact", 0, "e2e-08-ultimate-dutch-impact.png", false);
  const zanshinMeta = await captureUltimateCut("zanshin-aftermath", 160, "e2e-09-ultimate-zanshin.png", false);

  // Also capture a second bespoke Sakuga Eye-Shot (Hu Sanniang) AND a Tier-2 Procedural Eye-Shot (Mu Guiying)!
  const captureHeroEyeShot = async (heroId, fileName) => {
    await page.evaluate((id) => {
      const s = window.__jadeSession;
      if (s.mode !== "menu") s.menu();
      const followers = ["zhao-yun", "guan-yu", "lu-zhishen"].filter((x) => x !== id).slice(0, 2);
      s.start(id, "quickplay", "jade-gate", { lead: id, followers });
      s.beginDuel(0);
      const e = s.g.enemies[0];
      e.hp = e.maxHp = 500;
      s.g.p.hp = s.g.p.maxHp;
      s.g.p.flow = 100;
      s.bus.emit("card:changed", s.g);
    }, heroId);
    await page.waitForTimeout(2600);
    await page.click('[data-action="ultimate"]');
    // Capture inside the exact rAF tick where close-hero-eyes reaches peak cutin opacity (0ms screenshot drift!)
    const snap = await page.waitForFunction(() => {
      const film = document.querySelector(".strike-film");
      const cutin = document.querySelector(".film-cutin");
      if (film?.dataset?.camAngle !== "close-hero-eyes" || !cutin || cutin.hidden) return false;
      if (parseFloat(cutin.style.opacity || "0") < 0.78) return false;
      const s = document.querySelector(".film-stage-canvas");
      const fx = document.querySelector(".film-fx-canvas");
      if (!s) return false;
      const out = document.createElement("canvas");
      out.width = s.width; out.height = s.height;
      const ctx = out.getContext("2d");
      ctx.fillStyle = "#020205"; ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(s, 0, 0);
      if (fx) ctx.drawImage(fx, 0, 0, out.width, out.height);
      return { dataUrl: out.toDataURL("image/png"), mode: cutin.dataset.sakugaEye || null };
    }, null, { timeout: 8000, polling: "raf" }).then((h) => h.jsonValue());
    writeFileSync(resolve(OUT, fileName), Buffer.from(snap.dataUrl.replace(/^data:image\/png;base64,/, ""), "base64"));
    await page.evaluate(() => document.querySelector(".film-skip-btn:not([hidden])")?.click());
    await page.waitForTimeout(260);
    return snap.mode;
  };
  const huEyeMode = await captureHeroEyeShot("hu-sanniang", "e2e-04b-hu-sanniang-eye-shot.png");
  const proceduralEyeMode = await captureHeroEyeShot("mu-guiying", "e2e-04c-procedural-eye-shot.png");

  // 4. Verify newly added 5-frame combat action strips live in Card Mode (Qin Liangyu vs. Night Heron)!
  await page.evaluate(() => {
    const s = window.__jadeSession;
    if (s.mode !== "menu") s.menu();
    s.start("qin-liangyu", "quickplay", "jade-gate", { lead: "qin-liangyu", followers: ["wu-song", "mu-guiying"] });
    s.beginDuel(0);
    const e = s.g.enemies[0];
    e.id = "night-heron";
    e.heroId = "night-heron";
    e.kind = "night-heron";
    e.name = "Night Heron";
    e.title = "Blind Zitherist";
    e.art = "night-heron-sprite";
    e.hp = e.maxHp = 500;
    s.g.p.hp = s.g.p.maxHp;
    s.g.p.flow = 100;
    s.bus.emit("card:changed", s.g);
  });
  await page.waitForTimeout(2600);
  await page.screenshot({ path: resolve(OUT, "e2e-10-new-combat-strips.png") });
  const newStripsCheck = await page.evaluate(() => {
    const entries = performance.getEntriesByType("resource").map((r) => r.name);
    const c = document.getElementById("duel-stage-canvas");
    const ctx = c?.getContext("2d");
    let leftOpaque = 0, rightOpaque = 0;
    if (c && ctx) {
      const ld = ctx.getImageData(Math.round(c.width * 0.14), Math.round(c.height * 0.12), Math.round(c.width * 0.30), Math.round(c.height * 0.78)).data;
      const rd = ctx.getImageData(Math.round(c.width * 0.56), Math.round(c.height * 0.12), Math.round(c.width * 0.30), Math.round(c.height * 0.78)).data;
      for (let i = 3; i < ld.length; i += 4) if (ld[i] > 20) leftOpaque++;
      for (let i = 3; i < rd.length; i += 4) if (rd[i] > 20) rightOpaque++;
    }
    return {
      qinLiangyuStripLoaded: entries.some((n) => n.includes("qin-liangyu-combat.jpg")),
      nightHeronStripLoaded: entries.some((n) => n.includes("night-heron-combat.jpg")),
      leftOpaquePx: leftOpaque,
      rightOpaquePx: rightOpaque,
    };
  });

  // Fire a real Strike with Qin Liangyu's new 5-frame strip and capture mid-impact!
  await page.click('[data-action="attack"]');
  await page.waitForFunction(
    () => {
      const film = document.querySelector(".strike-film");
      return film && !film.hidden && (film.dataset.phase === "impact" || film.dataset.phase === "strike");
    },
    null,
    { timeout: 6000, polling: "raf" },
  ).catch(() => {});
  await page.screenshot({ path: resolve(OUT, "e2e-10b-new-combat-slash.png") });
  await page.evaluate(() => document.querySelector(".film-skip-btn:not([hidden])")?.click());
  await page.waitForTimeout(300);

  // 5. Verify redesigned dark cyber-wuxia boss live in Card Mode (Zhao Yun vs. Cyber Ashen Sovereign)!
  await page.evaluate(() => {
    const s = window.__jadeSession;
    if (s.mode !== "menu") s.menu();
    s.start("zhao-yun", "quickplay", "jade-gate", { lead: "zhao-yun", followers: ["guan-yu", "hu-sanniang"] });
    s.beginDuel(0);
    const e = s.g.enemies[0];
    e.id = "sovereign";
    e.heroId = "sovereign";
    e.kind = "sovereign";
    e.name = "The Ashen Sovereign";
    e.title = "Throne of the Blood Moon";
    e.art = "sovereign-sprite";
    e.hp = e.maxHp = 500;
    s.g.p.hp = s.g.p.maxHp;
    s.g.p.flow = 100;
    s.bus.emit("card:changed", s.g);
  });
  await page.waitForTimeout(2600);
  await page.screenshot({ path: resolve(OUT, "e2e-11-cyber-boss-duel.png") });
  const cyberBossCheck = await page.evaluate(() => {
    const entries = performance.getEntriesByType("resource").map((r) => r.name);
    return {
      sovereignStripLoaded: entries.some((n) => n.includes("sovereign-combat.jpg")),
    };
  });

  // 6. Verify newly completed Q-Mode chibi walk strips (Lu Bu + Mu Guiying + Qin Liangyu) & court-hero Card Mode strips (Zhao Min vs. Yang Yuhuan)!
  await page.evaluate(() => {
    const s = window.__jadeSession;
    if (s.mode !== "menu") s.menu();
    s.start("lu-bu", "quickplay", "jade-gate", { lead: "lu-bu", followers: ["mu-guiying", "qin-liangyu"] });
  });
  await page.waitForFunction(
    async () => {
      const m = await import("./src/platform/isekai-sprite.js");
      return (
        m.getSpriteStripFramesSync("assets/chibi-strips/lu-bu-walk.jpg", 5)?.length === 5 &&
        m.getSpriteStripFramesSync("assets/chibi-strips/mu-guiying-walk.jpg", 5)?.length === 5 &&
        m.getSpriteStripFramesSync("assets/chibi-strips/qin-liangyu-walk.jpg", 5)?.length === 5
      );
    },
    null,
    { timeout: 10000 },
  );
  await page.waitForTimeout(260);
  await page.keyboard.down("ShiftLeft");
  await page.keyboard.down("ArrowLeft");
  await page.waitForTimeout(420);
  await page.keyboard.up("ArrowLeft");
  await page.keyboard.up("ShiftLeft");
  await page.waitForTimeout(120);
  await page.screenshot({ path: resolve(OUT, "e2e-12b-roam-new-chibis.png") });

  await page.evaluate(() => {
    const s = window.__jadeSession;
    if (s.mode !== "menu") s.menu();
    s.start("zhao-min", "quickplay", "jade-gate", { lead: "zhao-min", followers: ["yang-yuhuan", "zhen-huan"] });
    s.beginDuel(0);
    const e = s.g.enemies[0];
    e.id = "yang-yuhuan";
    e.heroId = "yang-yuhuan";
    e.kind = "hero-yang-yuhuan";
    e.name = "Yang Yuhuan";
    e.title = "Imperial Consort";
    e.art = "yang-yuhuan-sprite";
    e.hp = e.maxHp = 500;
    s.g.p.hp = s.g.p.maxHp;
    s.g.p.flow = 100;
    s.bus.emit("card:changed", s.g);
  });
  await page.waitForTimeout(2600);
  await page.screenshot({ path: resolve(OUT, "e2e-12-court-hero-zhao-min.png") });
  const courtAndChibiCheck = await page.evaluate(() => {
    const entries = performance.getEntriesByType("resource").map((r) => r.name);
    const c = document.getElementById("duel-stage-canvas");
    const ctx = c?.getContext("2d");
    let leftOpaque = 0, rightOpaque = 0;
    if (c && ctx) {
      const ld = ctx.getImageData(Math.round(c.width * 0.14), Math.round(c.height * 0.12), Math.round(c.width * 0.30), Math.round(c.height * 0.78)).data;
      const rd = ctx.getImageData(Math.round(c.width * 0.56), Math.round(c.height * 0.12), Math.round(c.width * 0.30), Math.round(c.height * 0.78)).data;
      for (let i = 3; i < ld.length; i += 4) if (ld[i] > 20) leftOpaque++;
      for (let i = 3; i < rd.length; i += 4) if (rd[i] > 20) rightOpaque++;
    }
    return {
      luBuChibiLoaded: entries.some((n) => n.includes("lu-bu-walk.jpg")),
      muGuiyingChibiLoaded: entries.some((n) => n.includes("mu-guiying-walk.jpg")),
      qinLiangyuChibiLoaded: entries.some((n) => n.includes("qin-liangyu-walk.jpg")),
      zhaoMinStripLoaded: entries.some((n) => n.includes("zhao-min-combat.jpg")),
      yangYuhuanStripLoaded: entries.some((n) => n.includes("yang-yuhuan-combat.jpg")),
      leftOpaquePx: leftOpaque,
      rightOpaquePx: rightOpaque,
    };
  });

  const postDuel = await page.evaluate(() => ({
    mode: window.__jadeSession?.mode,
    enemyHp: window.__jadeSession?.g?.enemies?.[0]?.hp,
    heroHp: window.__jadeSession?.g?.p?.hp,
    turns: window.__jadeSession?.g?.turns,
  }));

  // 7. Issue #191: Verify Main-Hero Multi-Action Motion Strips live in Card Mode
  //    (distinct poses across attack / signature / aerial / parry / awaken / ultimate + clean non-main fallback!)
  const startHeroDuel = async (heroId, enemyKind = "guan-yu") => {
    await page.evaluate(({ id, foe }) => {
      const s = window.__jadeSession;
      if (s.mode !== "menu") s.menu();
      const followers = ["zhao-yun", "lu-zhishen", "hu-sanniang", "lu-bu"].filter((x) => x !== id).slice(0, 2);
      s.start(id, "quickplay", "jade-gate", { lead: id, followers });
      s.beginDuel(0);
      const e = s.g.enemies[0];
      e.id = foe;
      e.heroId = foe;
      e.kind = foe;
      e.name = foe === "guan-yu" ? "Guan Yu" : "Night Heron";
      e.title = foe === "guan-yu" ? "Green Dragon" : "Blind Zitherist";
      e.art = `${foe}-sprite`;
      e.hp = e.maxHp = 800;
      s.g.p.hp = s.g.p.maxHp;
      s.g.p.flow = 100;
      s.bus.emit("card:changed", s.g);
    }, { id: heroId, foe: enemyKind });
    await page.waitForFunction(
      () => {
        const f = document.querySelector(".strike-film");
        const btn = document.querySelector('[data-action="attack"]');
        return (!f || f.hidden) && btn && !btn.disabled;
      },
      null,
      { timeout: 8000 },
    );
    // Ensure every preloaded strip for this hero is fully decoded into Canvas frames before triggering actions
    const preloadedCount = await page.waitForFunction(
      async (id) => {
        const m = await import("./src/platform/isekai-sprite.js");
        const paths = m.allActionStripPathsFor(id);
        const ready = paths.every((p) => m.getSpriteStripFramesSync(p, 5)?.length === 5);
        return ready ? paths.length : false;
      },
      heroId,
      { timeout: 10000 },
    ).then((h) => h.jsonValue());
    return preloadedCount;
  };

  const captureActionPanel = async (action, wantAngles, label) => {
    const allowedAngles = Array.isArray(wantAngles) ? wantAngles : [wantAngles];
    await page.evaluate(() => {
      const s = window.__jadeSession;
      const e = s.g.enemies[0];
      e.hp = e.maxHp = 800;
      e.pattern = ["strike"];
      e.step = 0;
      if (s.g.duel?.status?.hero) s.g.duel.status.hero.stunned = false;
      s.g.p.hp = s.g.p.maxHp;
      s.g.p.flow = 100;
      s.bus.emit("card:changed", s.g);
    });
    await page.waitForFunction(
      (act) => {
        const f = document.querySelector(".strike-film");
        const btn = document.querySelector(`[data-action="${act}"]`);
        return (!f || f.hidden) && btn && !btn.hidden && !btn.disabled;
      },
      action,
      { timeout: 6000 },
    );
    await page.click(`[data-action="${action}"]`);
    const snap = await page.waitForFunction(
      (angles) => {
        const film = document.querySelector(".strike-film");
        if (!film || film.hidden || !angles.includes(film.dataset.camAngle)) return false;
        const s = document.querySelector(".film-stage-canvas");
        const fx = document.querySelector(".film-fx-canvas");
        if (!s) return false;
        const out = document.createElement("canvas");
        out.width = s.width;
        out.height = s.height;
        const ctx = out.getContext("2d");
        ctx.fillStyle = "#080f14";
        ctx.fillRect(0, 0, out.width, out.height);
        ctx.drawImage(s, 0, 0);
        if (fx) ctx.drawImage(fx, 0, 0, out.width, out.height);
        return {
          dataUrl: out.toDataURL("image/png"),
          heroMotionStrip: film.dataset.heroMotionStrip || "",
          heroMotionGroup: film.dataset.heroMotionGroup || "",
          camAngle: film.dataset.camAngle || "",
        };
      },
      allowedAngles,
      { timeout: 9000, polling: "raf" },
    ).then((h) => h.jsonValue());

    const clickedSkip = await page.evaluate(() => {
      const btn = document.querySelector(".film-skip-btn:not([hidden])");
      if (btn && btn.offsetParent !== null) { btn.click(); return true; }
      return false;
    });
    if (!clickedSkip) await page.keyboard.press("Space");
    await page.waitForFunction(
      () => {
        const f = document.querySelector(".strike-film");
        return !f || f.hidden;
      },
      null,
      { timeout: 6000 },
    );
    await page.waitForTimeout(180);
    return { action, label, ...snap };
  };

  const renderCompositeGrid = async (panels, cols, outFileName, sheetTitle) => {
    const dataUrl = await page.evaluate(async ({ items, colCount, title }) => {
      const imgs = await Promise.all(
        items.map(
          (it) =>
            new Promise((res) => {
              const im = new Image();
              im.onload = () => res({ ...it, im });
              im.src = it.dataUrl;
            }),
        ),
      );
      const cellW = 640;
      const cellH = 360;
      const hdrH = 34;
      const topH = 44;
      const pad = 12;
      const rows = Math.ceil(imgs.length / colCount);
      const canvas = document.createElement("canvas");
      canvas.width = pad + colCount * (cellW + pad);
      canvas.height = topH + pad + rows * (cellH + hdrH + pad);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#0b1318";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#f4efe4";
      ctx.font = "bold 20px sans-serif";
      ctx.fillText(title, pad, 30);
      imgs.forEach((it, idx) => {
        const c = idx % colCount;
        const r = Math.floor(idx / colCount);
        const x = pad + c * (cellW + pad);
        const y = topH + pad + r * (cellH + hdrH + pad);
        ctx.fillStyle = "#16242c";
        ctx.fillRect(x, y, cellW, hdrH);
        ctx.fillStyle = "#7cf5e2";
        ctx.font = "bold 12px monospace";
        const stripBase = (it.heroMotionStrip || "").split("/").pop() || "none";
        ctx.fillText(`${it.label} | ${stripBase} | ${it.heroMotionGroup} | ${it.camAngle}`, x + 10, y + 21);
        ctx.drawImage(it.im, x, y + hdrH, cellW, cellH);
        ctx.strokeStyle = "#2c4654";
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, cellW, cellH + hdrH);
      });
      return canvas.toDataURL("image/png");
    }, { items: panels, colCount: cols, title: sheetTitle });
    writeFileSync(resolve(OUT, outFileName), Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ""), "base64"));
  };

  const zhaoPreloaded = await startHeroDuel("zhao-yun", "guan-yu");
  const zhaoPanels = [
    await captureActionPanel("attack", ["over-shoulder-dash", "dutch-impact"], "ZHAO YUN · ATTACK [1]"),
    await captureActionPanel("signature", ["low-hero-up", "over-shoulder-dash", "dutch-impact"], "ZHAO YUN · SIGNATURE [5]"),
    await captureActionPanel("aerial", ["sky-dive", "dutch-impact"], "ZHAO YUN · AERIAL [9]"),
    await captureActionPanel("parry", ["low-hero-up", "dutch-impact"], "ZHAO YUN · PARRY [7]"),
    await captureActionPanel("awaken", ["low-hero-up", "dutch-impact"], "ZHAO YUN · AWAKEN [0]"),
    await captureActionPanel("ultimate", ["low-hero-up", "sky-dive", "dutch-impact"], "ZHAO YUN · ULTIMATE [8]"),
  ];
  await renderCompositeGrid(
    zhaoPanels,
    3,
    "e2e-13-zhao-yun-motions.png",
    "Jade Gate — Live Chromium Card Mode: Zhao Yun 5-Strip Multi-Action Motions (Issue #191)",
  );

  // Measure real Chromium pixel differences between Attack vs Signature / Aerial / Parry / Ultimate
  const zhaoPanelDiffPct = await page.evaluate(async (urls) => {
    const load = (u) =>
      new Promise((res) => {
        const im = new Image();
        im.onload = () => {
          const c = document.createElement("canvas");
          c.width = 320; c.height = 180;
          const ctx = c.getContext("2d");
          ctx.drawImage(im, 0, 0, 320, 180);
          res(ctx.getImageData(0, 0, 320, 180).data);
        };
        im.src = u;
      });
    const imgs = await Promise.all(urls.map(load));
    const diff = (a, b) => {
      let ch = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 75) ch++;
      }
      return Number(((ch / (a.length / 4)) * 100).toFixed(2));
    };
    return {
      attackVsSignature: diff(imgs[0], imgs[1]),
      attackVsAerial: diff(imgs[0], imgs[2]),
      attackVsParry: diff(imgs[0], imgs[3]),
      attackVsUltimate: diff(imgs[0], imgs[5]),
    };
  }, zhaoPanels.map((p) => p.dataUrl));

  // Showcase all 4 main heroes executing bespoke special strips live in Card Mode!
  const luZhishenPreloaded = await startHeroDuel("lu-zhishen", "guan-yu");
  const luZhishenSig = await captureActionPanel("signature", ["low-hero-up", "over-shoulder-dash", "dutch-impact"], "LU ZHISHEN · SIGNATURE [5]");
  const huPreloaded = await startHeroDuel("hu-sanniang", "guan-yu");
  const huAerial = await captureActionPanel("aerial", ["sky-dive", "dutch-impact"], "HU SANNIANG · AERIAL [9]");
  const luBuPreloaded = await startHeroDuel("lu-bu", "guan-yu");
  const luBuSig = await captureActionPanel("signature", ["low-hero-up", "over-shoulder-dash", "dutch-impact"], "LU BU · SIGNATURE [5]");
  const luBuUlt = await captureActionPanel("ultimate", ["low-hero-up", "sky-dive", "dutch-impact"], "LU BU · ULTIMATE [8]");
  await renderCompositeGrid(
    [zhaoPanels[1], luZhishenSig, huAerial, luBuSig],
    2,
    "e2e-13b-main-heroes-specials.png",
    "Jade Gate — Live Chromium Card Mode: All 4 Main Heroes Bespoke Special Motions (Issue #191)",
  );

  // Verify non-main hero cleanly falls back to `<id>-combat.jpg` with ZERO 404s
  const guanYuPreloaded = await startHeroDuel("guan-yu", "night-heron");
  const guanYuFallback = await captureActionPanel("signature", ["low-hero-up", "over-shoulder-dash", "dutch-impact"], "GUAN YU · FALLBACK");

  const mainHeroMotionsCheck = {
    preloadedCounts: {
      "zhao-yun": zhaoPreloaded,
      "lu-zhishen": luZhishenPreloaded,
      "hu-sanniang": huPreloaded,
      "lu-bu": luBuPreloaded,
      "guan-yu-fallback": guanYuPreloaded,
    },
    zhaoStrips: Object.fromEntries(zhaoPanels.map((p) => [p.action, { strip: p.heroMotionStrip, group: p.heroMotionGroup }])),
    zhaoPanelDiffPct,
    rosterSpecials: {
      "lu-zhishen-signature": { strip: luZhishenSig.heroMotionStrip, group: luZhishenSig.heroMotionGroup },
      "hu-sanniang-aerial": { strip: huAerial.heroMotionStrip, group: huAerial.heroMotionGroup },
      "lu-bu-signature": { strip: luBuSig.heroMotionStrip, group: luBuSig.heroMotionGroup },
      "lu-bu-ultimate": { strip: luBuUlt.heroMotionStrip, group: luBuUlt.heroMotionGroup },
      "guan-yu-signature-fallback": { strip: guanYuFallback.heroMotionStrip, group: guanYuFallback.heroMotionGroup },
    },
  };

  const report = {
    ok:
      pageErrors.length === 0 &&
      consoleErrors.length === 0 &&
      httpErrors.length === 0 &&
      failedRequests.length === 0 &&
      newStripsCheck.qinLiangyuStripLoaded &&
      newStripsCheck.nightHeronStripLoaded &&
      cyberBossCheck.sovereignStripLoaded &&
      courtAndChibiCheck.luBuChibiLoaded &&
      courtAndChibiCheck.muGuiyingChibiLoaded &&
      courtAndChibiCheck.qinLiangyuChibiLoaded &&
      courtAndChibiCheck.zhaoMinStripLoaded &&
      courtAndChibiCheck.yangYuhuanStripLoaded &&
      courtAndChibiCheck.leftOpaquePx > 20000 &&
      courtAndChibiCheck.rightOpaquePx > 20000 &&
      zhaoPreloaded === 5 &&
      luZhishenPreloaded === 5 &&
      huPreloaded === 5 &&
      luBuPreloaded === 5 &&
      guanYuPreloaded === 1 &&
      zhaoPanels[0].heroMotionStrip === "assets/isekai-sprites/zhao-yun-combat.jpg" &&
      zhaoPanels[1].heroMotionStrip === "assets/isekai-sprites/zhao-yun-signature.jpg" &&
      zhaoPanels[2].heroMotionStrip === "assets/isekai-sprites/zhao-yun-aerial.jpg" &&
      zhaoPanels[3].heroMotionStrip === "assets/isekai-sprites/zhao-yun-defense.jpg" &&
      zhaoPanels[4].heroMotionStrip === "assets/isekai-sprites/zhao-yun-defense.jpg" &&
      zhaoPanels[5].heroMotionStrip === "assets/isekai-sprites/zhao-yun-ultimate.jpg" &&
      luZhishenSig.heroMotionStrip === "assets/isekai-sprites/lu-zhishen-signature.jpg" &&
      huAerial.heroMotionStrip === "assets/isekai-sprites/hu-sanniang-aerial.jpg" &&
      luBuSig.heroMotionStrip === "assets/isekai-sprites/lu-bu-signature.jpg" &&
      luBuUlt.heroMotionStrip === "assets/isekai-sprites/lu-bu-ultimate.jpg" &&
      guanYuFallback.heroMotionStrip === "assets/isekai-sprites/guan-yu-combat.jpg" &&
      guanYuFallback.heroMotionGroup === "combat" &&
      zhaoPanelDiffPct.attackVsSignature > 5 &&
      zhaoPanelDiffPct.attackVsAerial > 5 &&
      zhaoPanelDiffPct.attackVsParry > 5 &&
      zhaoPanelDiffPct.attackVsUltimate > 5,
    menuCheck,
    roamCheck,
    idleCanvasStats,
    newStripsCheck,
    cyberBossCheck,
    courtAndChibiCheck,
    mainHeroMotionsCheck,
    cutsCaptured: {
      cutinMeta,
      lowAngleMeta,
      splitClashMeta,
      skyVortexMeta,
      dutchImpactMeta,
      zanshinMeta,
      sakugaEyeShots: {
        zhaoYun: cutinMeta.sakugaEyeMode,
        huSanniang: huEyeMode,
        muGuiyingProcedural: proceduralEyeMode,
      },
    },
    postDuel,
    devtools: {
      pageErrors,
      consoleErrors,
      consoleWarningsCount: consoleWarnings.length,
      httpErrors,
      failedRequests,
    },
  };
  writeFileSync(resolve(OUT, "e2e-playwright-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
