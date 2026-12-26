import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { prefersReducedMotion, replayStepState } from "../src/domain/exchange-replay.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { session, quickParty } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const duelCss = readFileSync(new URL("../duel.css", import.meta.url), "utf8");

function makeNode(id = "", tagName = "DIV") {
  const attrs = new Map();
  const classes = new Set();
  return {
    id,
    tagName,
    children: [],
    textContent: "",
    hidden: false,
    disabled: false,
    open: true,
    dataset: {},
    className: "",
    style: { setProperty() {}, removeProperty() {} },
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      toggle(c, on) { if (on === undefined) classes.has(c) ? classes.delete(c) : classes.add(c); else on ? classes.add(c) : classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    addEventListener() {},
    removeEventListener() {},
    replaceChildren(...items) { this.children = items; },
    appendChild(child) { this.children.push(child); return child; },
    remove() {},
    querySelector() { return makeNode(); },
    querySelectorAll() { return []; },
    focus() {},
    scrollIntoView() {},
    set innerHTML(v) { this.children = []; },
  };
}

function mountDuel({ settingReduced = false, osReduced = false } = {}) {
  const game = session();
  game.setSetting("language", "en");
  game.setSetting("reducedMotion", settingReduced);
  game.setSetting("tutorSkipped", true);
  const nodes = new Map();
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) {
    nodes.set(match[1], makeNode(match[1]));
  }
  const body = makeNode("body", "BODY");
  const defaultView = {
    matchMedia: (query) => ({
      matches: query === "(prefers-reduced-motion: reduce)" ? osReduced : false,
    }),
  };
  const doc = {
    defaultView,
    body,
    getElementById: (id) => nodes.get(id) || null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    createElement: (tag) => makeNode("", tag.toUpperCase()),
    documentElement: {},
  };
  const duel = new DuelView(game, doc);
  return { game, duel, body, nodes: Object.fromEntries(nodes) };
}

test("issue #224: prefersReducedMotion honors both in-game setting and OS media query, and replayStepState emits still frames in order", () => {
  const osTrue = { matchMedia: (q) => ({ matches: q === "(prefers-reduced-motion: reduce)" }) };
  const osFalse = { matchMedia: () => ({ matches: false }) };

  assert.equal(prefersReducedMotion({ profile: { settings: { reducedMotion: true } } }, osFalse), true);
  assert.equal(prefersReducedMotion({ profile: { settings: { reducedMotion: false } } }, osTrue), true);
  assert.equal(prefersReducedMotion({ profile: { settings: { reducedMotion: false } } }, osFalse), false);
  assert.equal(prefersReducedMotion(null, osFalse), false);

  // Reduced motion: every step 0..3 renders as "still" immediately in order.
  assert.deepEqual([0, 1, 2, 3].map((i) => replayStepState(i, 3, true)), ["still", "still", "still", "still"]);
  // Full motion: step progression states.
  assert.deepEqual([0, 1, 2, 3].map((i) => replayStepState(i, 1, false)), ["done", "active", "upcoming", "upcoming"]);
});

test("issue #224: OS prefers-reduced-motion renders all 4 steps immediately as still frames in order with no timer, and toggles body.duel-replay-open cleanly", () => {
  const { game, duel, body, nodes } = mountDuel({ settingReduced: false, osReduced: true });
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);
  assert.equal(game.combat.act("attack"), true);

  assert.equal(body.classList.contains("duel-replay-open"), false);
  assert.equal(duel.startReplay(), true);
  assert.equal(body.classList.contains("duel-replay-open"), true);
  assert.equal(nodes["duel-replay-strip"].hidden, false);
  assert.equal(nodes["duel-replay-strip"].dataset.reducedMotion, "true");
  assert.equal(duel._replayTimer, 0, "reduced motion must not arm a step animation timer");

  const items = nodes["duel-replay-steps"].children;
  assert.equal(items.length, 4);
  assert.deepEqual(items.map((li) => li.dataset.state), ["still", "still", "still", "still"]);
  assert.deepEqual(items.map((li) => li.children[0].children[0].textContent), ["1", "2", "3", "4"]);

  // Changing an unrelated setting (like language) while OS-reduced replay is open keeps replay active.
  game.setSetting("language", "ja");
  assert.equal(nodes["duel-replay-strip"].hidden, false);
  assert.equal(body.classList.contains("duel-replay-open"), true);

  // Playing an action button while replay is open is never blocked and auto-dismisses the strip.
  const turnBefore = game.g.turns;
  duel.skipReplay();
  assert.equal(body.classList.contains("duel-replay-open"), false);
  assert.equal(nodes["duel-replay-strip"].hidden, true);

  assert.equal(duel.startReplay(), true);
  assert.equal(body.classList.contains("duel-replay-open"), true);
  duel.act("guard");
  assert.equal(body.classList.contains("duel-replay-open"), false);
  assert.equal(nodes["duel-replay-strip"].hidden, true);
  assert.ok(game.g.turns >= turnBefore);

  duel.cinematic.cancel();
  duel.busy = false;
  assert.equal(duel.startReplay(), true);
  assert.equal(body.classList.contains("duel-replay-open"), true);
  // Leaving duel / returning to menu while replay is open clears body class and timer cleanly.
  game.menu();
  assert.equal(body.classList.contains("duel-replay-open"), false);
  assert.equal(nodes["duel-replay-strip"].hidden, true);
  assert.equal(duel._replayTimer, 0);

  duel.dispose();
  assert.equal(body.classList.contains("duel-replay-open"), false);
});

test("issue #224: HTML places #duel-replay-strip cleanly between portraits and actions, and phone-only rules leave desktop layout untouched", () => {
  const tableIdx = html.indexOf('id="duel-table"');
  const stripIdx = html.indexOf('id="duel-replay-strip"');
  const actionsIdx = html.indexOf('id="duel-actions"');
  assert.ok(tableIdx > 0 && stripIdx > tableIdx && actionsIdx > stripIdx, "#duel-replay-strip must sit strictly between #duel-table and #duel-actions");

  // Phone-specific height reclamation is scoped strictly inside a max-width media query, leaving desktop unchanged.
  assert.match(duelCss, /@media\s*\(max-width:\s*420px\)[\s\S]*body\.duel-replay-open\s+\.duel-table\.duel-live-stage/);
  assert.match(duelCss, /\.replay-step\[data-state="still"\]/);
});
