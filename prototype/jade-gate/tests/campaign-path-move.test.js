import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PATH_MARKER_MOVE_MS,
  campaignPathDiagram,
  campaignPathMove,
  campaignPathSvg,
  campaignTrackerModel,
  nextPathAdvance,
} from "../src/domain/campaign-tracker.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { GameSession } from "../src/domain/session.js";
import { SaveStore } from "../src/platform/save-store.js";
import { GameView } from "../src/presentation/view.js";
import { memoryStorage } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function mountDom(storage = memoryStorage(), { language = "en", reducedMotion = false, osReduced = false } = {}) {
  const game = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  if (language !== game.profile.settings.language) game.setSetting("language", language);
  if (reducedMotion !== game.profile.settings.reducedMotion) game.setSetting("reducedMotion", reducedMotion);
  const nodes = new Map();
  const makeEl = (tag = "div") => {
    const attrs = new Map(), cls = new Set();
    return {
      tagName: String(tag).toUpperCase(), children: [], textContent: "", hidden: false, disabled: false, inert: false,
      dataset: {}, className: "", style: { setProperty() {} },
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), toggle: (c, on) => (on ?? !cls.has(c)) ? cls.add(c) : cls.delete(c), contains: (c) => cls.has(c) },
      setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: (k) => attrs.get(k) ?? null,
      addEventListener() {}, removeEventListener() {}, remove() {}, querySelectorAll: () => [], focus() {}, scrollIntoView() {},
      replaceChildren(...items) { this.children = [...items]; },
      appendChild(child) { this.children.push(child); return child; },
      querySelector: () => makeEl(),
      set innerHTML(v) { this._h = v; if (v === "") this.children = []; }, get innerHTML() { return this._h || ""; },
    };
  };
  const doc = {
    getElementById: (id) => nodes.get(id) || null, querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {}, createElement: makeEl,
    documentElement: {}, body: makeEl("body"),
    defaultView: { matchMedia: (q) => ({ matches: osReduced && /prefers-reduced-motion:\s*reduce/.test(q) }) },
  };
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(m[1], makeEl());
  const view = new GameView(game, doc);
  view.setReady(true);
  return { game, view, nodes: Object.fromEntries(nodes) };
}

function winVanguard(game) {
  game.start("zhao-yun", "campaign", "jade-gate");
  while (game.mode === "dialogue") game.advanceDialogue(true);
  for (let n = 0; game.mode === "exploring" && !game.openAreaCleared("vanguard") && n < 10; n++) {
    const idx = game.g.roam.field.findIndex((r) => String(r.area).startsWith("vanguard") && !r.ranged);
    if (idx < 0) break;
    assert.equal(game.beginDuel(idx), true);
    game.g.enemies[0].hp = 1;
    assert.equal(game.combat.act("attack"), true);
    if (game.g.duel?.result?.pending) game.acknowledgeFirstDuelResult();
  }
  assert.equal(game.openAreaCleared("vanguard"), true);
}

test("issue #233: campaignPathMove & nextPathAdvance compute +1 win moves, exact pathLength edge draw, and reduced-motion instant jumps", () => {
  const model0 = campaignTrackerModel({ mode: "menu", profile: { completedActs: [], checkpoint: null, lastDuelRecap: null } });
  const model1 = campaignTrackerModel({
    mode: "menu",
    profile: { completedActs: [], checkpoint: { actId: "jade-gate", stage: "combat", encounterIndex: 1, openField: ["vanguard"], map: null }, lastDuelRecap: { opponent: "Guard", won: true, reason: "Victory", actId: "jade-gate", turns: 2 } },
  });
  const diagram = campaignPathDiagram(model1);

  const animated = campaignPathMove(diagram, 0, { reducedMotion: false });
  assert.equal(animated.fromIndex, 0);
  assert.equal(animated.toIndex, 1);
  assert.equal(animated.fromId, "vanguard");
  assert.equal(animated.toId, "archer-run");
  assert.ok(animated.dx < 0 && animated.fromX < animated.toX);
  assert.equal(animated.animate, true);
  assert.equal(animated.durationMs, PATH_MARKER_MOVE_MS);

  const svgAnim = campaignPathSvg(diagram, { move: animated });
  assert.match(svgAnim, /data-path-move="animate" data-move-from="0" data-move-to="1"/);
  assert.match(svgAnim, /style="--marker-dx:-[0-9.]+px"/);
  assert.match(svgAnim, /pathLength="1" data-edge-animate="true"/);

  const instant = campaignPathMove(diagram, 0, { reducedMotion: true });
  assert.equal(instant.animate, false);
  assert.equal(instant.durationMs, 0);
  const svgInstant = campaignPathSvg(diagram, { move: instant });
  assert.match(svgInstant, /data-path-move="instant" data-move-from="0" data-move-to="1"/);
  assert.doesNotMatch(svgInstant, /--marker-dx/);
  assert.doesNotMatch(svgInstant, /data-edge-animate/);

  // Non-+1 jumps, uncleared source nodes, or null diagrams never animate.
  assert.equal(campaignPathMove(diagram, 1), null);
  assert.equal(campaignPathMove(diagram, 2), null);
  assert.equal(campaignPathMove(null, 0), null);
  assert.equal(campaignPathMove(campaignPathDiagram(model0), 0), null);

  // nextPathAdvance: live win sets pending, surface switch clears after consumption, cross-act recap is rejected.
  const step0 = nextPathAdvance(null, model0, { surface: "exploring", runKey: "r1" });
  assert.equal(step0.pending, null);
  const step1 = nextPathAdvance(step0.pos, model1, { surface: "upgrade", runKey: "r1" });
  assert.equal(step1.pending.fromIndex, 0);
  assert.equal(step1.pending.toIndex, 1);
  step1.pending.surface = "upgrade";
  assert.equal(nextPathAdvance(step1.pos, model1, { pending: step1.pending, surface: "exploring", runKey: "r1" }).pending, null);
  assert.equal(
    nextPathAdvance(null, model1, { surface: "tracker", runKey: "r2", lastDuelRecap: { won: true, actId: "night-heron" } }).pending,
    null,
  );
  assert.equal(
    nextPathAdvance(null, model1, { surface: "tracker", runKey: "r2", lastDuelRecap: { won: false, actId: "jade-gate" } }).pending,
    null,
  );
});

test("issue #233: live win animates marker one node on upgrade & tracker, jumps under reduced motion, and never blocks Continue", () => {
  const storage = memoryStorage();
  const run = mountDom(storage, { language: "en", reducedMotion: false });
  winVanguard(run.game);

  // 1. Live win lands on upgrade with animated 0 -> 1 path diagram and unblocked discipline choices.
  assert.equal(run.game.mode, "upgrade");
  assert.equal(run.nodes["modal-extra"].hidden, false);
  const upgFig = run.nodes["modal-extra"].children.find((c) => c.className.includes("campaign-path-advance"));
  assert.ok(upgFig, "post-win upgrade screen displays path move diagram");
  assert.match(upgFig.innerHTML, /data-path-move="animate" data-move-from="0" data-move-to="1"/);
  assert.match(upgFig.innerHTML, /pathLength="1" data-edge-animate="true"/);
  assert.ok(run.nodes.choices.children.every((b) => !b.disabled), "discipline choices stay unblocked");
  run.game.menu();

  // 2. Returning via Continue after a win: Continue is unblocked and steps directly into animated upgrade path move.
  const retContinue = mountDom(storage, { language: "en", reducedMotion: false });
  retContinue.nodes.continue.onclick();
  assert.equal(retContinue.nodes.choices.children.length, 3, "Continue card keeps its exact 3 items untouched");
  const continueBtn = retContinue.nodes["modal-actions"].children[0];
  assert.equal(continueBtn.textContent, "Continue");
  assert.equal(continueBtn.disabled, false);
  continueBtn.onclick();
  assert.equal(retContinue.game.continueLanding, false);
  assert.equal(retContinue.game.mode, "upgrade");
  const retUpgFig = retContinue.nodes["modal-extra"].children.find((c) => c.className.includes("campaign-path-advance"));
  assert.ok(retUpgFig);
  assert.match(retUpgFig.innerHTML, /data-path-move="animate" data-move-from="0" data-move-to="1"/);

  // 3. Opening Campaign tracker from Continue animates 0 -> 1, Close is unblocked, and Continue does not double-replay.
  const retTracker = mountDom(storage, { language: "en", reducedMotion: false });
  retTracker.nodes.continue.onclick();
  const trackerBtn = retTracker.nodes["modal-extra"].children[0].children[1];
  trackerBtn.onclick();
  const trackFig = retTracker.nodes.choices.children.find((c) => c.className.includes("campaign-path-figure"));
  assert.ok(trackFig);
  assert.match(trackFig.innerHTML, /data-path-move="animate" data-move-from="0" data-move-to="1"/);
  const closeBtn = retTracker.nodes["modal-actions"].children[0];
  assert.equal(closeBtn.disabled, false);
  closeBtn.onclick();
  retTracker.nodes["modal-actions"].children[0].onclick();
  assert.equal(retTracker.nodes["modal-extra"].children.length, 0, "does not double-replay after already seen in tracker");

  // 4. Reduced motion (in-game OR OS prefers-reduced-motion: reduce) jumps instantly, with clean JA localization.
  for (const opts of [{ language: "en", reducedMotion: true, osReduced: false }, { language: "ja", reducedMotion: false, osReduced: true }]) {
    const retRed = mountDom(storage, opts);
    retRed.nodes.continue.onclick();
    retRed.nodes["modal-actions"].children[0].onclick();
    const fig = retRed.nodes["modal-extra"].children.find((c) => c.className.includes("campaign-path-advance"));
    assert.ok(fig);
    assert.match(fig.innerHTML, /data-path-move="instant" data-move-from="0" data-move-to="1"/);
    assert.doesNotMatch(fig.innerHTML, /--marker-dx/);
    assert.doesNotMatch(fig.innerHTML, /data-edge-animate/);
    if (opts.language === "ja") {
      const aria = fig.innerHTML.match(/aria-label="([^"]+)"/)?.[1] || "";
      assert.doesNotMatch(aria, /[A-Za-z]{3,}/);
    }
  }
});
