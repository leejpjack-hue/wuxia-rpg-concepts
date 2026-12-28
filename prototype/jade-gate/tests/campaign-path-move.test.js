import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actById } from "../src/content/campaign.js";
import {
  PATH_MARKER_MOVE_MS,
  campaignPathDiagram,
  campaignPathMove,
  campaignPathSvg,
  campaignTrackerModel,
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

test("issue #233: campaignPathMove computes +1 node travel after a win and jumps instantly under reduced motion", () => {
  const model = campaignTrackerModel({
    mode: "menu",
    profile: { completedActs: [], checkpoint: { actId: "jade-gate", stage: "combat", encounterIndex: 1, openField: ["vanguard"], map: null }, lastDuelRecap: { opponent: "Guard", won: true, reason: "Victory", actId: "jade-gate", turns: 2 } },
  });
  const diagram = campaignPathDiagram(model);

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
  assert.match(svgAnim, /data-edge-animate="true"/);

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
  const fresh = campaignPathDiagram(campaignTrackerModel({ mode: "menu", profile: { completedActs: [], checkpoint: null, lastDuelRecap: null } }));
  assert.equal(campaignPathMove(fresh, 0), null);
});

test("issue #233: after winning an encounter, marker moves one node, respects in-game and OS reduced motion, and never blocks Continue", () => {
  const storage = memoryStorage();
  const run = mountDom(storage, { language: "en", reducedMotion: false });
  run.game.start("zhao-yun", "campaign", "jade-gate");
  while (run.game.mode === "dialogue") run.game.advanceDialogue(true);

  for (let n = 0; run.game.mode === "exploring" && !run.game.openAreaCleared("vanguard") && n < 10; n++) {
    const idx = run.game.g.roam.field.findIndex((r) => String(r.area).startsWith("vanguard") && !r.ranged);
    if (idx < 0) break;
    assert.equal(run.game.beginDuel(idx), true);
    run.game.g.enemies[0].hp = 1;
    assert.equal(run.game.combat.act("attack"), true);
    if (run.game.g.duel?.result?.pending) run.game.acknowledgeFirstDuelResult();
  }
  assert.equal(run.game.openAreaCleared("vanguard"), true);

  // Immediately after winning into upgrade, the pass diagram animates 0 -> 1 without blocking discipline choices.
  assert.equal(run.game.mode, "upgrade");
  assert.equal(run.nodes["modal-extra"].hidden, false);
  const upgFig = run.nodes["modal-extra"].children.find((c) => c.className.includes("campaign-path-advance"));
  assert.ok(upgFig, "post-win upgrade screen displays path move diagram");
  assert.match(upgFig.innerHTML, /data-path-move="animate" data-move-from="0" data-move-to="1"/);
  assert.ok(run.nodes.choices.children.every((b) => !b.disabled), "discipline choices stay unblocked");
  run.game.menu();

  // Returning via Continue after a win shows animated path move AND Continue button is immediately clickable (unblocked).
  const retAnim = mountDom(storage, { language: "en", reducedMotion: false });
  retAnim.nodes.continue.onclick();
  const contFig = retAnim.nodes["modal-extra"].children.find((c) => c.className.includes("campaign-path-continue"));
  assert.ok(contFig, "Continue card after win displays path advance");
  assert.match(contFig.innerHTML, /data-path-move="animate" data-move-from="0" data-move-to="1"/);
  const continueBtn = retAnim.nodes["modal-actions"].children[0];
  assert.equal(continueBtn.textContent, "Continue");
  assert.equal(continueBtn.disabled, false);
  continueBtn.onclick();
  assert.equal(retAnim.game.continueLanding, false);

  // Reduced motion (in-game OR OS prefers-reduced-motion: reduce) jumps instantly with zero travel offset.
  for (const opts of [{ language: "en", reducedMotion: true, osReduced: false }, { language: "ja", reducedMotion: false, osReduced: true }]) {
    const retRed = mountDom(storage, opts);
    retRed.nodes.continue.onclick();
    const fig = retRed.nodes["modal-extra"].children.find((c) => c.className.includes("campaign-path-continue"));
    assert.ok(fig);
    assert.match(fig.innerHTML, /data-path-move="instant" data-move-from="0" data-move-to="1"/);
    assert.doesNotMatch(fig.innerHTML, /--marker-dx/);
    if (opts.language === "ja") {
      const aria = fig.innerHTML.match(/aria-label="([^"]+)"/)?.[1] || "";
      assert.doesNotMatch(aria, /[A-Za-z]{3,}/);
    }
  }
});
