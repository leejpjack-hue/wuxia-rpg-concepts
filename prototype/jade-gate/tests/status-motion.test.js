import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STATUS_MOTION_MS, diffStatusGlyphs } from "../src/domain/status-glyphs.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { session, quickParty } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const duelCss = readFileSync(new URL("../duel.css", import.meta.url), "utf8");

function makeNode(id = "", tagName = "DIV") {
  const attrs = new Map(), classes = new Set();
  const node = {
    id, tagName, type: "", title: "", children: [], textContent: "", hidden: false,
    disabled: false, open: true, dataset: {}, className: "", innerHTML: "",
    style: { setProperty() {}, removeProperty() {} },
    classList: {
      add(c) { classes.add(c); }, remove(c) { classes.delete(c); },
      toggle(c, on) { (on === undefined ? !classes.has(c) : on) ? classes.add(c) : classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    removeAttribute(k) { attrs.delete(k); },
    addEventListener() {}, removeEventListener() {},
    replaceChildren(...items) { this.children = [...items]; },
    appendChild(child) { this.children.push(child); return child; },
    remove() {}, querySelector() { return makeNode(); }, querySelectorAll: () => [],
    focus() {}, blur() {}, scrollIntoView() {},
  };
  return node;
}

function mountDuel({ settingReduced = false, osReduced = false } = {}) {
  const game = session();
  game.setSetting("language", "en");
  game.setSetting("reducedMotion", settingReduced);
  game.setSetting("tutorSkipped", true);
  const nodes = new Map();
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(m[1], makeNode(m[1]));
  const doc = {
    defaultView: {
      matchMedia: (q) => ({ matches: q === "(prefers-reduced-motion: reduce)" ? osReduced : false }),
    },
    body: makeNode("body", "BODY"), documentElement: {},
    getElementById: (id) => nodes.get(id) || null, querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    createElement: (tag) => makeNode("", tag.toUpperCase()),
  };
  return { game, duel: new DuelView(game, doc), nodes: Object.fromEntries(nodes) };
}

test("issue #227: diffStatusGlyphs classifies entered, exited, and persisted statuses without mutation", () => {
  const prev = [{ id: "bleed", label: "Bleed" }, { id: "poison", label: "Poison" }];
  const next = [{ id: "bleed", label: "Bleed" }, { id: "stun", label: "Stun" }];
  const diff = diffStatusGlyphs(prev, next);
  assert.deepEqual([...diff.entered], ["stun"]);
  assert.deepEqual(diff.exited.map((g) => g.id), ["poison"]);
  assert.deepEqual([...diff.persisted], ["bleed"]);
  assert.equal(prev.length, 2);
  assert.equal(next.length, 2);
});

test("issue #227: applying a status animates in, cleansing by tea animates out without delaying turn resolution", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { game, duel, nodes } = mountDuel({ settingReduced: false, osReduced: false });
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);
  duel.render();
  assert.equal(nodes["hero-status"].children.length, 0);

  // 1. Applying bleed & poison marks newly entered glyphs with data-motion="enter" and never sets duel.busy.
  game.g.duel.status.hero.bleed = { turns: 2, amount: 3 };
  game.g.duel.status.hero.poison = { turns: 3, amount: 3 };
  duel.render();
  assert.equal(duel.busy, false, "status motion must never block/delay turns");
  assert.deepEqual(
    nodes["hero-status"].children.map((c) => [c.dataset.status, c.dataset.motion]),
    [["bleed", "enter"], ["poison", "enter"]],
  );

  // 2. Cleansing by Healing tea resolves the turn synchronously and plays short exit ghosts for cleansed statuses.
  const turnsBefore = game.g.turns;
  game.g.p.hp = game.g.p.maxHp - 30;
  game.g.enemies[0].pattern = ["guard"];
  game.g.enemies[0].move = 0;
  assert.equal(game.combat.act("tea"), true);
  assert.equal(game.g.turns, turnsBefore + 1, "turn resolves synchronously without waiting for status motion");
  assert.equal(game.g.duel.status.hero.bleed, null);
  assert.equal(game.g.duel.status.hero.poison, null);
  assert.equal(duel.busy, false);

  const ghosts = nodes["hero-status"].children;
  assert.deepEqual(
    ghosts.map((g) => [g.tagName, g.dataset.status, g.dataset.motion, g.getAttribute("aria-hidden")]),
    [
      ["SPAN", "bleed", "exit", "true"],
      ["SPAN", "poison", "exit", "true"],
    ],
  );
  assert.notEqual(duel._statusExitTimers.hero, 0);

  // After STATUS_MOTION_MS, exiting ghosts clear cleanly and next action can resolve immediately at any time.
  t.mock.timers.tick(STATUS_MOTION_MS);
  assert.equal(nodes["hero-status"].children.length, 0);
  assert.equal(duel._statusExitTimers.hero, 0);

  // 3. Partial removal: keeping bleed while cleansing/expiring poison animates ONLY poison out, not bleed in.
  game.g.duel.status.hero.bleed = { turns: 2, amount: 3 };
  game.g.duel.status.hero.poison = { turns: 1, amount: 3 };
  duel.render();
  game.g.duel.status.hero.poison = null;
  duel.render();
  assert.deepEqual(
    nodes["hero-status"].children.map((c) => [c.tagName, c.dataset.status, c.dataset.motion || "steady"]),
    [
      ["BUTTON", "bleed", "steady"],
      ["SPAN", "poison", "exit"],
    ],
  );
  t.mock.timers.tick(STATUS_MOTION_MS);
  assert.deepEqual(
    nodes["hero-status"].children.map((c) => [c.tagName, c.dataset.status]),
    [["BUTTON", "bleed"]],
  );

  duel.dispose();
  assert.equal(duel._statusExitTimers.hero, 0);
});

test("issue #227: reduced motion (in-game setting OR OS prefers-reduced-motion) swaps instantly with zero timers or motion attributes", () => {
  for (const opts of [{ settingReduced: true, osReduced: false }, { settingReduced: false, osReduced: true }]) {
    const { game, duel, nodes } = mountDuel(opts);
    game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
    assert.equal(game.beginDuel(0), true);

    game.g.duel.status.hero.bleed = { turns: 2, amount: 3 };
    duel.render();
    assert.equal(nodes["hero-status"].children.length, 1);
    assert.equal(nodes["hero-status"].children[0].dataset.motion, undefined, "reduced motion must swap in instantly");

    game.g.p.hp = game.g.p.maxHp - 30;
    game.g.enemies[0].pattern = ["guard"];
    game.g.enemies[0].move = 0;
    assert.equal(game.combat.act("tea"), true);
    duel.render();
    assert.equal(nodes["hero-status"].children.length, 0, "reduced motion must remove cleansed icons immediately");
    assert.equal(duel._statusExitTimers.hero, 0, "reduced motion must not arm exit timers");
    duel.dispose();
  }
  assert.match(duelCss, /@media\s*\(prefers-reduced-motion:\s*no-preference\)[\s\S]*status-glyph-in/);
  assert.match(duelCss, /status-glyph-out/);
});
