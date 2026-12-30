import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createCardCombat } from "../src/domain/card-combat.js";
import { GameSession } from "../src/domain/session.js";
import { SaveStore } from "../src/platform/save-store.js";
import { RoamView } from "../src/presentation/roam-view.js";
import { GameView } from "../src/presentation/view.js";
import { memoryStorage } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const roamCss = readFileSync(new URL("../roam.css", import.meta.url), "utf8");
const duelCss = readFileSync(new URL("../duel.css", import.meta.url), "utf8");

function mountView(storage = memoryStorage(), language = "ja") {
  const game = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  if (language !== game.profile.settings.language) game.setSetting("language", language);
  const nodes = new Map();
  const element = () => {
    const classes = new Set();
    return {
      children: [], textContent: "", hidden: false, disabled: false, inert: false, open: false, dataset: {}, className: "",
      width: 440, height: 160,
      style: { setProperty() {} },
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        toggle(c, on) { if (on === undefined) classes.has(c) ? classes.delete(c) : classes.add(c); else on ? classes.add(c) : classes.delete(c); },
        contains(c) { return classes.has(c); },
      },
      setAttribute() {}, getAttribute() { return null; }, addEventListener() {}, removeEventListener() {},
      replaceChildren() {}, appendChild(child) { this.children.push(child); }, remove() {},
      querySelector() { return element(); }, querySelectorAll() { return []; },
      closest() { return null; },
      getContext() { return null; },
      focus() {}, scrollIntoView() {},
      set innerHTML(value) { this.children = []; },
    };
  };
  const document = {
    getElementById: (id) => nodes.get(id) || null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    createElement: element,
    documentElement: {},
    body: element(),
    hidden: false,
  };
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(match[1], element());
  const view = new GameView(game, document);
  view.setReady(true);
  const roam = new RoamView(game, document);
  return { game, storage, view, roam, nodes: Object.fromEntries(nodes) };
}

function clearVanguard(game) {
  let safety = 0;
  while (game.mode === "exploring" && safety++ < 12) {
    const idx = game.g.roam.field.findIndex((r) => String(r.area).startsWith("vanguard") && !r.ranged);
    if (idx < 0) break;
    assert.equal(game.beginDuel(idx), true);
    game.g.enemies[0].hp = 1;
    assert.equal(game.combat.act("attack"), true);
    if (game.g.duel?.result?.pending) assert.equal(game.acknowledgeFirstDuelResult(), true);
  }
}

test("issue #252: phone roam HUD keeps the later encounter title beside stance loadout after Continue", () => {
  const heading = html.match(/<main id="roam"[\s\S]*?<div class="duel-heading">([\s\S]*?)<\/div>\s*<div class="roam-playfield">/);
  assert.ok(heading, "pass HUD heading is present");
  assert.match(heading[1], /id="roam-objective"/);
  assert.match(heading[1], /id="roam-loadout"/);
  assert.match(heading[1], /id="roam-pause"/);

  assert.match(duelCss, /@media \(max-width: 700px\)[\s\S]*\.duel-heading > div:first-child \{ min-width: 0; flex: 1; \}/);
  assert.match(
    roamCss,
    /@media \(max-width: 700px\) \{[\s\S]*#roam \.duel-heading \{[\s\S]*flex-wrap: wrap;[\s\S]*#roam \.duel-heading > div:first-child \{[\s\S]*flex: 1 1 100%;[\s\S]*#roam \.duel-meta \{[\s\S]*flex-wrap: wrap;[\s\S]*white-space: normal;/,
  );

  const storage = memoryStorage();
  const first = mountView(storage, "ja");
  first.game.start("zhao-yun", "campaign", "jade-gate");
  while (first.game.mode === "dialogue") first.game.advanceDialogue(true);
  clearVanguard(first.game);
  if (first.game.mode === "upgrade") first.game.chooseDiscipline("power");
  assert.equal(first.game.encounter.title, "Run the archers' gauntlet");
  first.game.pause();
  first.game.menu();

  const returned = mountView(storage, "ja");
  returned.nodes.continue.onclick();
  assert.equal(returned.game.continueLanding, true);
  returned.nodes["modal-actions"].children[0].onclick();
  assert.equal(returned.game.mode, "exploring");
  assert.equal(returned.nodes["roam-objective"].textContent, "弓兵の待ち伏せを突破せよ");
  assert.equal(returned.nodes["roam-loadout"].textContent, "構え比較 · 玉衡");
  assert.equal(returned.nodes["roam-pause"].hidden, false);

  const laterIdx = returned.game.g.roam.field.findIndex((r) => !r.ranged);
  assert.ok(laterIdx >= 0);
  assert.equal(returned.game.beginDuel(laterIdx), true);
  returned.game.g.p.hp = 1;
  assert.equal(returned.game.combat.act("attack"), true);
  assert.equal(returned.game.mode, "defeat");
  assert.equal(returned.game.retryEncounterBoundary(), true);
  assert.equal(returned.game.mode, "exploring");
  assert.equal(returned.nodes["roam-objective"].textContent, "弓兵の待ち伏せを突破せよ");
  assert.equal(returned.nodes["roam-loadout"].textContent, "構え比較 · 玉衡");
});

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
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
const CHROME = ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((p) => existsSync(p));

function startStaticServer() {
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
  return new Promise((resolveListen) => server.listen(0, "127.0.0.1", () => resolveListen(server)));
}

async function withChrome(fn) {
  assert.ok(CHROME, "Chrome is required to measure the phone pass HUD layout");
  const userData = mkdtempSync(join(tmpdir(), "jade-hud-"));
  const port = 9200 + Math.floor(Math.random() * 500);
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
    `--user-data-dir=${userData}`, `--remote-debugging-port=${port}`, "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  const started = Date.now();
  let version;
  while (Date.now() - started < 10000) {
    try {
      version = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json());
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  assert.ok(version?.webSocketDebuggerUrl, "Chrome DevTools endpoint did not start");
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolveOpen, reject) => {
    ws.addEventListener("open", resolveOpen);
    ws.addEventListener("error", reject);
  });
  let nextId = 0;
  const pending = new Map();
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolveMsg, rejectMsg } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rejectMsg(new Error(msg.error.message));
      else resolveMsg(msg.result);
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((resolveMsg, rejectMsg) => {
    const id = ++nextId;
    pending.set(id, { resolveMsg, rejectMsg });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  try {
    await fn({ send });
  } finally {
    ws.close();
    chrome.kill("SIGKILL");
    rmSync(userData, { recursive: true, force: true });
  }
}

async function openPage(send, url, viewport) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, sessionId);
  await send("Runtime.enable", {}, sessionId);
  await send("Emulation.setDeviceMetricsOverride", {
    width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: viewport.width <= 700,
  }, sessionId);
  await send("Page.navigate", { url }, sessionId);
  const readyUntil = Date.now() + 15000;
  while (Date.now() < readyUntil) {
    const { result } = await send("Runtime.evaluate", { expression: "!!window.__jadeSession", returnByValue: true }, sessionId);
    if (result.value) return sessionId;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Jade Gate session did not boot");
}

async function evaluate(send, sessionId, expression) {
  const { result, exceptionDetails } = await send("Runtime.evaluate", {
    expression, awaitPromise: true, returnByValue: true,
  }, sessionId);
  if (exceptionDetails) throw new Error(exceptionDetails.text || "Runtime.evaluate failed");
  return result.value;
}

async function seedClearedVanguard(send, sessionId) {
  await evaluate(send, sessionId, `(() => {
    const s = window.__jadeSession;
    s.setSetting("language", "ja");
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
    return true;
  })()`);
}

async function continueAfterReload(send, sessionId, url) {
  await send("Page.navigate", { url }, sessionId);
  const readyUntil = Date.now() + 15000;
  while (Date.now() < readyUntil) {
    const ready = await evaluate(send, sessionId, "!!window.__jadeSession");
    if (ready) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  await evaluate(send, sessionId, `(() => {
    window.__jadeSession.setSetting("language", "ja");
    document.getElementById("continue").click();
    return true;
  })()`);
  await new Promise((r) => setTimeout(r, 200));
  await evaluate(send, sessionId, `document.querySelector("#modal-actions button.primary").click()`);
  await new Promise((r) => setTimeout(r, 250));
}

async function retryLaterEncounter(send, sessionId) {
  await evaluate(send, sessionId, `(() => {
    const s = window.__jadeSession;
    const laterIdx = s.g.roam.field.findIndex((r) => !r.ranged);
    s.beginDuel(laterIdx);
    s.g.p.hp = 1;
    s.combat.act("attack");
    return true;
  })()`);
  await new Promise((r) => setTimeout(r, 200));
  await evaluate(send, sessionId, `document.querySelector("#modal-actions button.primary").click()`);
  await new Promise((r) => setTimeout(r, 250));
}

async function readHud(send, sessionId) {
  return evaluate(send, sessionId, `(() => {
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
      title: h1.textContent,
      headingWidth: hr.width,
      h1Width: h1r.width,
      titleReadable: h1r.width >= 48 && h1r.height >= 12,
      loadoutText: loadout.textContent,
      loadoutVisible: inView(lr),
      pauseVisible: inView(pr),
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  })()`);
}

function assertHud(snap, label) {
  assert.equal(snap.mode, "exploring", `${label} stays exploring`);
  assert.equal(snap.title, "弓兵の待ち伏せを突破せよ", `${label} keeps the later encounter title`);
  assert.ok(snap.headingWidth > 0, `${label} title column is not width 0`);
  assert.equal(snap.titleReadable, true, `${label} title is readable`);
  assert.equal(snap.loadoutText, "構え比較 · 玉衡", `${label} keeps stance comparison`);
  assert.equal(snap.loadoutVisible, true, `${label} stance comparison stays reachable`);
  assert.equal(snap.pauseVisible, true, `${label} pause stays reachable`);
  assert.equal(snap.overflowX, false, `${label} does not widen past the viewport`);
}

test("issue #252: phone and desktop layouts keep the later encounter title visible after Continue and retry", async () => {
  const server = await startStaticServer();
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    await withChrome(async ({ send }) => {
      const phone = await openPage(send, url, { width: 390, height: 700 });
      await seedClearedVanguard(send, phone);
      await continueAfterReload(send, phone, url);
      assertHud(await readHud(send, phone), "phone Continue");
      await retryLaterEncounter(send, phone);
      assertHud(await readHud(send, phone), "phone retry");

      const desktop = await openPage(send, url, { width: 1280, height: 820 });
      await seedClearedVanguard(send, desktop);
      await continueAfterReload(send, desktop, url);
      assertHud(await readHud(send, desktop), "desktop Continue");
    });
  } finally {
    server.close();
  }
});
