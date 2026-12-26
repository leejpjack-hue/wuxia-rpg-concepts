import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STATUS_GLYPHS, STATUS_GLYPH_IDS, STATUS_ICON_SVG, combatantStatusGlyphs } from "../src/domain/status-glyphs.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { translate } from "../src/locales/i18n.js";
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
    dispatch(type, ev = {}) { for (const fn of listeners.get(type) || []) fn({ target: node, preventDefault() {}, stopPropagation() {}, ...ev }); },
    replaceChildren(...items) { this.children = [...items]; },
    appendChild(child) { this.children.push(child); return child; },
    remove() {}, querySelector() { return makeNode(); }, querySelectorAll: () => [],
    focus() { this.dispatch("focus"); }, blur() { this.dispatch("blur"); }, scrollIntoView() {},
  };
  return node;
}

function mountDuel(language = "en") {
  const game = session();
  game.setSetting("language", language);
  game.setSetting("reducedMotion", true);
  game.setSetting("tutorSkipped", true);
  const nodes = new Map();
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(m[1], makeNode(m[1]));
  const docListeners = new Map();
  const doc = {
    defaultView: { matchMedia: () => ({ matches: false }) },
    body: makeNode("body", "BODY"), documentElement: {},
    getElementById: (id) => nodes.get(id) || null, querySelectorAll: () => [],
    addEventListener(t, fn) { (docListeners.get(t) || docListeners.set(t, []).get(t)).push(fn); },
    removeEventListener(t, fn) { if (docListeners.has(t)) docListeners.set(t, docListeners.get(t).filter((f) => f !== fn)); },
    dispatchDoc(t, ev = {}) { for (const fn of docListeners.get(t) || []) fn({ target: { tagName: "BODY" }, preventDefault() {}, ...ev }); },
    createElement: (tag) => makeNode("", tag.toUpperCase()),
  };
  return { game, duel: new DuelView(game, doc), doc, nodes: Object.fromEntries(nodes) };
}

test("issue #225: every existing status has one unique SVG icon, one-word EN/JA label, and full translated description", () => {
  const required = ["bleed", "poison", "stun", "siphon", "twin", "mend", "vulnerable", "charged"];
  assert.deepEqual([...STATUS_GLYPH_IDS], required);
  const svgs = new Set();
  for (const id of required) {
    const spec = STATUS_GLYPHS[id];
    assert.ok(spec.label && !/\s/.test(spec.label));
    const jaLabel = translate(spec.label, "ja");
    assert.notEqual(jaLabel, spec.label);
    assert.ok(!/\s/.test(jaLabel) && !/[A-Za-z]{2,}/.test(jaLabel));
    const svg = STATUS_ICON_SVG[spec.iconId];
    assert.match(svg, /^<svg\b[^>]*aria-hidden="true"/);
    svgs.add(svg);
    const jaDesc = translate(spec.description, "ja");
    assert.notEqual(jaDesc, spec.description);
    assert.doesNotMatch(jaDesc, /[A-Za-z]{3,}/);
  }
  assert.equal(svgs.size, required.length);
});

test("issue #225: combatantStatusGlyphs projects hero/rival/special statuses without mutation", () => {
  const heroStatus = { bleed: { turns: 2, amount: 3 }, poison: { turns: 1, amount: 3 }, stunned: true };
  const hg = combatantStatusGlyphs({ side: "hero", status: heroStatus, charged: 1.45 });
  assert.deepEqual(hg.map((g) => g.id), ["bleed", "poison", "stun", "charged"]);
  assert.match(hg[0].description, /3 damage over 2 turns/);
  assert.match(hg[1].description, /3 damage over 1 turn/);
  assert.equal(heroStatus.bleed.turns, 2);

  assert.deepEqual(
    combatantStatusGlyphs({ side: "enemy", status: { bleed: { turns: 2, amount: 4 }, vulnerable: { turns: 1, bonus: 0.35 } }, intent: { kind: "drain", description: "12 damage and siphons 10 of your Flow." } }).map((g) => g.id),
    ["bleed", "vulnerable", "siphon"],
  );
  assert.deepEqual(combatantStatusGlyphs({ side: "enemy", intent: { kind: "double", hits: 2, description: "Two rapid hits, 20 total. Guard blunts each one." } }).map((g) => g.id), ["twin"]);
  assert.deepEqual(combatantStatusGlyphs({ side: "enemy", intent: { kind: "mend", description: "The rival chants and mends 12 health, washing away bleed and poison." } }).map((g) => g.id), ["mend"]);
  assert.deepEqual(combatantStatusGlyphs({ side: "enemy", intent: { kind: "special", special: true, hits: 1 }, enemy: { kind: "night-heron" } }).map((g) => g.id), ["siphon"]);
  assert.deepEqual(combatantStatusGlyphs({ side: "enemy", intent: { kind: "special", special: true, hits: 1 }, enemy: { kind: "ashen-priest" } }).map((g) => g.id), ["mend"]);
  assert.deepEqual(combatantStatusGlyphs({ side: "enemy", intent: { kind: "special", special: true, hits: 2 }, enemy: { kind: "skiff-archer" } }).map((g) => g.id), ["twin"]);
});

test("issue #225: DuelView renders icon+word glyphs, opens full description on tap/focus, preserves focus, switches language, and preserves status combat rules", () => {
  const { game, duel, doc, nodes } = mountDuel("en");
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);

  game.g.duel.status.hero.bleed = { turns: 2, amount: 3 };
  game.g.duel.status.hero.poison = { turns: 3, amount: 3 };
  game.g.enemies[0].pattern = ["drain"];
  game.g.enemies[0].move = 0;
  duel.render();

  const heroBtns = nodes["hero-status"].children;
  assert.deepEqual(heroBtns.map((b) => b.children[1].textContent), ["Bleed", "Poison"]);
  assert.match(heroBtns[0].children[0].innerHTML, /<svg\b/);
  assert.equal(nodes["hero-status-detail"].hidden, true);

  // Focus opens full description; turn updates preserve button node; blur closes.
  heroBtns[0].focus();
  assert.equal(nodes["hero-status-detail"].hidden, false);
  assert.equal(nodes["hero-status-detail"].textContent, "Bleed: 3 damage over 2 turns. Bleed ignores guard.");
  assert.equal(heroBtns[0].getAttribute("aria-expanded"), "true");
  game.g.duel.status.hero.bleed.turns = 1;
  duel.render();
  assert.equal(nodes["hero-status"].children[0], heroBtns[0]);
  assert.equal(nodes["hero-status-detail"].textContent, "Bleed: 3 damage over 1 turn. Bleed ignores guard.");
  heroBtns[0].blur();
  assert.equal(nodes["hero-status-detail"].hidden, true);

  // Tap toggles open, Escape dismisses without pausing, outside click dismisses, language switch re-translates cleanly.
  heroBtns[1].dispatch("pointerdown"); heroBtns[1].dispatch("focus"); heroBtns[1].dispatch("click");
  assert.equal(nodes["hero-status-detail"].hidden, false);
  assert.equal(nodes["hero-status-detail"].textContent, "Poison: 3 damage over 3 turns. Tea clears it.");
  game.setSetting("language", "ja");
  assert.equal(nodes["hero-status-detail"].hidden, false);
  assert.match(nodes["hero-status-detail"].textContent, /中毒：3ターン/);
  assert.doesNotMatch(nodes["hero-status-detail"].textContent, /[A-Za-z]{3,}/);
  doc.dispatchDoc("keydown", { key: "Escape" });
  assert.equal(nodes["hero-status-detail"].hidden, true);
  assert.equal(game.mode, "playing");

  // Re-open rival siphon by tap and dismiss via outside document click.
  nodes["enemy-status"].children[0].dispatch("click");
  assert.equal(nodes["enemy-status-detail"].hidden, false);
  doc.dispatchDoc("click", { target: { closest: () => null } });
  assert.equal(nodes["enemy-status-detail"].hidden, true);

  // Combat rules unchanged: Qi siphon drains 10 Flow; Tea cleanses bleed & poison and closes open hero detail.
  game.g.p.flow = 30;
  game.g.p.hp = game.g.p.maxHp - 30;
  nodes["hero-status"].children[0].dispatch("click");
  assert.equal(nodes["hero-status-detail"].hidden, false);
  game.combat.act("tea");
  duel.render();
  assert.equal(game.g.duel.status.hero.bleed, null);
  assert.equal(game.g.duel.status.hero.poison, null);
  assert.equal(game.g.p.flow, 20, "Qi siphon still drains 10 Flow unchanged");
  assert.equal(nodes["hero-status"].children.length, 0);
  assert.equal(nodes["hero-status-detail"].hidden, true);

  duel.dispose();
});
