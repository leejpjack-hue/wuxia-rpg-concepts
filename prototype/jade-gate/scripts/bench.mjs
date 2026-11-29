/**
 * Micro-benchmark for prototype/jade-gate hot paths.
 * Run before & after optimization to prove real speedup.
 */
import { performance } from "node:perf_hooks";
import manifest from "../docs/asset-manifest.json" with { type: "json" };
import { HEROES } from "../src/content/heroes.js";
import { loadDuelPoses } from "../src/platform/duel-poses.js";
import { loadRoamSheetManifest, loadSheetManifest } from "../src/platform/sheet-anim.js";
import { GameSession } from "../src/domain/session.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { SaveStore } from "../src/platform/save-store.js";
import { setQuickplayHorde } from "../src/content/duels.js";

function bench(label, fn) {
  fn(); // warm-up
  const t0 = performance.now();
  const count = fn();
  const ms = performance.now() - t0;
  console.log(`${label.padEnd(42)} ${ms.toFixed(2).padStart(8)} ms  (${count} ops)`);
  return ms;
}

const heroIds = HEROES.map((h) => h.id);
const mem = (() => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
})();

bench("loadDuelPoses (manifest lookup)", () => {
  let hits = 0;
  for (let i = 0; i < 4000; i++) {
    if (loadDuelPoses(manifest, heroIds[i % heroIds.length])) hits++;
  }
  return hits;
});

bench("loadRoamSheetManifest + loadSheetManifest", () => {
  let hits = 0;
  for (let i = 0; i < 8000; i++) {
    const id = heroIds[i % heroIds.length];
    if (loadRoamSheetManifest(manifest, id)) hits++;
    if (loadSheetManifest(manifest, id)) hits++;
  }
  return hits;
});

bench("roam 60Hz ticks (40-rival Quick Play)", () => {
  setQuickplayHorde(20);
  const s = new GameSession(new SaveStore(mem), { combatFactory: createCardCombat });
  s.start("zhao-yun", "quickplay", "jade-gate", { lead: "zhao-yun", followers: ["hu-sanniang", "lu-zhishen"] });
  let steps = 0;
  for (let i = 0; i < 180; i++) {
    if (s.mode !== "exploring") break;
    s.step(1 / 60, { dx: i % 60 < 30 ? 1 : -1, dy: 0, actions: [] });
    steps++;
  }
  return steps;
});

bench("card-combat turns (500 duels)", () => {
  setQuickplayHorde(1);
  let turns = 0;
  for (let d = 0; d < 250; d++) {
    const s = new GameSession(new SaveStore(mem), { combatFactory: createCardCombat });
    s.start("zhao-yun", "quickplay", "jade-gate", { lead: "zhao-yun", followers: ["hu-sanniang", "lu-zhishen"] });
    s.beginDuel(0);
    for (let t = 0; t < 6 && s.mode === "playing"; t++) {
      s.combat.act(t % 2 === 0 ? "attack" : "guard", { silent: true });
      turns++;
    }
  }
  return turns;
});
