import { translate } from "./src/locales/i18n.js";
// Card RPG composition root: turns advance only through explicit player commands.
import * as synth from "./audio.js";
import { GameSession } from "./src/domain/session.js";
import { createCardCombat } from "./src/domain/card-combat.js";
import { SaveStore } from "./src/platform/save-store.js";
import { AssetStore } from "./src/platform/assets.js";
import { AudioDirector } from "./src/platform/audio-director.js";
import { GameView } from "./src/presentation/view.js";
import { DuelView } from "./src/presentation/duel-view.js";
import { RoamView } from "./src/presentation/roam-view.js";
import { FirstRunTutor } from "./src/presentation/first-run-tutor.js";
import { HEROES } from "./src/content/heroes.js";
import { roamScene } from "./src/content/roam-scenes.js";
import assetManifest from "./docs/asset-manifest.json" with { type: "json" };

let storage = null;
try { storage = window.localStorage; } catch {}
const store = new SaveStore(storage);
const session = new GameSession(store, { combatFactory: createCardCombat });
window.__jadeSession = session;
if (!store.hadSettings)
  session.profile.settings.reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const t = (text) => translate(text, session.profile.settings.language);
const audio = new AudioDirector(session.bus, synth, session.profile.settings);
function gesture() {
  try { audio.unlock(); } catch {
    document.getElementById("app-status").textContent = t("Audio is unavailable in this browser. You can still play the full game.");
  }
}
const view = new GameView(session, document, gesture);
const duel = new DuelView(session, document, gesture);
const roam = new RoamView(session, document, gesture);
const tutor = new FirstRunTutor(session, document);
const assets = new AssetStore();

// O(1) manifest lookup map replaces repeated O(N) scans.
const manifestById = new Map(assetManifest.map((row) => [row.id, row.file]));

// Boot fast: preload only the lightweight isekai hero portraits and opening arena.
// Act-specific backdrops, rival sprites, and duel poses warm lazily on scene transition.
const bootArt = [
  ...HEROES.filter((hero) => !hero.hidden && hero.isekaiArt).map((hero) => [hero.id, hero.isekaiArt]),
  ["arena", manifestById.get("arena") || "assets/arena.png"],
  ["zhao-yun-sprite", manifestById.get("zhao-yun-sprite") || "assets/zhao-yun-sprite.png"],
  ["hu-sanniang-sprite", manifestById.get("hu-sanniang-sprite") || "assets/hu-sanniang-sprite.png"],
  ["lu-zhishen-sprite", manifestById.get("lu-zhishen-sprite") || "assets/lu-zhishen-sprite.png"],
];

function warmSceneAssets() {
  const g = session.g;
  if (!g) return;
  const ids = new Set();
  if (g.p?.id) {
    ids.add(`${g.p.id}-sprite`);
    ids.add(`${g.p.id}-duel-poses`);
  }
  const scene = roamScene(g.actId);
  if (scene?.art) ids.add(scene.art);
  if (scene?.blocker) ids.add(scene.blocker);
  if (session.act?.arena) ids.add(session.act.arena);
  for (const enemy of g.enemies || []) {
    if (enemy?.art) ids.add(enemy.art);
  }
  for (const id of ids) {
    const file = manifestById.get(id);
    if (file) assets.load(id, file).catch(() => {});
  }
}

const warmOff = session.bus.on("state:changed", ({ current }) => {
  if (current === "exploring" || current === "playing") warmSceneAssets();
});

view.setReady(true);
let statusLanguageOff;
async function prepare() {
  const status = document.getElementById("load-status"), retry = document.getElementById("retry-assets");
  retry.hidden = true;
  const results = await Promise.allSettled(bootArt.map(([id, src]) => assets.load(id, src)));
  const missing = results.filter((r) => r.status === "rejected").length;
  const renderStatus = () => { status.textContent = missing ? t(`${missing} illustrations could not load. The card duel is still playable.`) : ""; };
  renderStatus();
  statusLanguageOff?.();
  statusLanguageOff = session.bus.on("settings:changed", renderStatus);
  retry.hidden = !missing;
}
document.getElementById("retry-assets").onclick = prepare;
function hidden() {
  if (document.hidden) {
    if (["playing", "exploring"].includes(session.mode)) session.pause();
    audio.hidden();
  }
}
function pagehide(event) {
  if (event.persisted) { hidden(); return; }
  statusLanguageOff?.();
  warmOff?.();
  view.dispose();
  duel.dispose();
  roam.dispose();
  tutor.dispose();
  audio.dispose();
  session.dispose();
  document.removeEventListener("visibilitychange", hidden);
}
document.addEventListener("visibilitychange", hidden);
window.addEventListener("pagehide", pagehide);
await prepare();
