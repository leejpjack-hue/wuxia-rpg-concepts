import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STATUS_GLYPHS, combatantStatusGlyphs, statusDurationBadge } from "../src/domain/status-glyphs.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { session, quickParty } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function makeNode(id = "", tagName = "DIV") {
  const attrs = new Map(), listeners = new Map(), classes = new Set();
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
    addEventListener(type, fn) { (listeners.get(type) || listeners.set(type, []).get(type)).push(fn); },
    removeEventListener(type, fn) { if (listeners.has(type)) listeners.set(type, listeners.get(type).filter((f) => f !== fn)); },
    replaceChildren(...items) { this.children = [...items]; },
    appendChild(child) { this.children.push(child); return child; },
    remove() {}, querySelector() { return makeNode(); }, querySelectorAll: () => [],
    focus() {}, blur() {}, scrollIntoView() {},
  };
  return node;
}

function mountDuel() {
  const game = session();
  game.setSetting("language", "en");
  game.setSetting("reducedMotion", true);
  game.setSetting("tutorSkipped", true);
  const nodes = new Map();
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(m[1], makeNode(m[1]));
  const doc = {
    defaultView: { matchMedia: () => ({ matches: false }) },
    body: makeNode("body", "BODY"), documentElement: {},
    getElementById: (id) => nodes.get(id) || null, querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    createElement: (tag) => makeNode("", tag.toUpperCase()),
  };
  return { game, duel: new DuelView(game, doc), nodes: Object.fromEntries(nodes) };
}

test("issue #226: statusDurationBadge returns remaining turns for duration statuses and null for non-duration statuses", () => {
  assert.equal(statusDurationBadge({ ...STATUS_GLYPHS.bleed, turns: 2 }), "2");
  assert.equal(statusDurationBadge({ ...STATUS_GLYPHS.poison, turns: 3 }), "3");
  assert.equal(statusDurationBadge({ ...STATUS_GLYPHS.vulnerable, turns: 1 }), "1");
  assert.equal(statusDurationBadge({ ...STATUS_GLYPHS.bleed, turns: 0 }), null);
  assert.equal(statusDurationBadge({ ...STATUS_GLYPHS.bleed, turns: null }), null);
  for (const id of ["stun", "siphon", "twin", "mend", "charged"]) {
    assert.equal(statusDurationBadge({ ...STATUS_GLYPHS[id], turns: 2 }), null, `${id} has no duration so must emit no number`);
  }
  const enemyGlyphs = combatantStatusGlyphs({
    side: "enemy",
    status: { bleed: { turns: 2, amount: 3 }, vulnerable: { turns: 2, bonus: 0.35 } },
    intent: { kind: "drain", description: "12 damage and siphons 10 of your Flow." },
  });
  assert.deepEqual(enemyGlyphs.map((g) => [g.id, statusDurationBadge(g)]), [
    ["bleed", "2"], ["vulnerable", "2"], ["siphon", null],
  ]);
});

test("issue #226: DuelView duration badges track live turn-by-turn CardCombat state without changing durations or showing numbers on non-duration statuses", () => {
  const { game, duel, nodes } = mountDuel();
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);

  // Give hero bleed (2 turns), poison (3 turns), charged (no duration); give enemy vulnerable (2 turns) & siphon intent (no duration).
  game.g.duel.status.hero.bleed = { turns: 2, amount: 3 };
  game.g.duel.status.hero.poison = { turns: 3, amount: 3 };
  game.g.duel.charged = 1.45;
  game.g.duel.status.enemy.vulnerable = { turns: 2, bonus: 0.35 };
  game.g.enemies[0].hp = 300;
  game.g.enemies[0].maxHp = 300;
  game.g.enemies[0].pattern = ["guard", "drain", "double", "mend"];
  game.g.enemies[0].move = 1;
  duel.render();

  const badgeOf = (btn) => btn.children.find((c) => c.className === "status-glyph-turns")?.textContent ?? null;
  const heroBtns0 = nodes["hero-status"].children;
  assert.deepEqual(heroBtns0.map((b) => [b.dataset.status, badgeOf(b)]), [
    ["bleed", "2"], ["poison", "3"], ["charged", null],
  ]);
  assert.deepEqual(nodes["enemy-status"].children.map((b) => [b.dataset.status, badgeOf(b)]), [
    ["vulnerable", "2"], ["siphon", null],
  ]);

  // Turn 1: Guard -> bleed ticks 2->1, poison ticks 3->2, vulnerable ticks 2->1; enemy next intent advances to double (twin, no number).
  const bleedBtnRef = heroBtns0[0];
  assert.equal(game.combat.act("guard"), true);
  duel.render();
  assert.equal(game.g.duel.status.hero.bleed.turns, 1, "bleed duration must remain unchanged (2->1)");
  assert.equal(game.g.duel.status.hero.poison.turns, 2, "poison duration must remain unchanged (3->2)");
  assert.equal(game.g.duel.status.enemy.vulnerable.turns, 1, "vulnerable duration must remain unchanged (2->1)");
  assert.equal(nodes["hero-status"].children[0], bleedBtnRef, "in-place duration update preserves focused button node");
  assert.deepEqual(nodes["hero-status"].children.map((b) => [b.dataset.status, badgeOf(b)]), [
    ["bleed", "1"], ["poison", "2"], ["charged", null],
  ]);
  assert.deepEqual(nodes["enemy-status"].children.map((b) => [b.dataset.status, badgeOf(b)]), [
    ["vulnerable", "1"], ["twin", null],
  ]);

  // Turn 2: Guard -> bleed expires, poison ticks 2->1, vulnerable expires; enemy next intent advances to mend (no number).
  assert.equal(game.combat.act("guard"), true);
  duel.render();
  assert.equal(game.g.duel.status.hero.bleed, null);
  assert.equal(game.g.duel.status.hero.poison.turns, 1);
  assert.equal(game.g.duel.status.enemy.vulnerable, null);
  assert.deepEqual(nodes["hero-status"].children.map((b) => [b.dataset.status, badgeOf(b)]), [
    ["poison", "1"], ["charged", null],
  ]);
  assert.deepEqual(nodes["enemy-status"].children.map((b) => [b.dataset.status, badgeOf(b)]), [
    ["mend", null],
  ]);

  // Stun on hero has no duration number.
  game.g.duel.status.hero.stunned = true;
  duel.render();
  assert.deepEqual(nodes["hero-status"].children.map((b) => [b.dataset.status, badgeOf(b)]), [
    ["poison", "1"], ["stun", null], ["charged", null],
  ]);

  duel.dispose();
});
