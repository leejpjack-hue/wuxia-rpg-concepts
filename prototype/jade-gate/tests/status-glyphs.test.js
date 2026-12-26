import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STATUS_GLYPHS, STATUS_GLYPH_IDS, STATUS_ICON_SVG, combatantStatusGlyphs } from "../src/domain/status-glyphs.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { translate } from "../src/locales/i18n.js";
import { session, quickParty } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function makeNode(id = "", tagName = "DIV") {
  const attrs = new Map();
  const listeners = new Map();
  const classes = new Set();
  const node = {
    id,
    tagName,
    type: "",
    title: "",
    children: [],
    textContent: "",
    hidden: false,
    disabled: false,
    open: true,
    dataset: {},
    className: "",
    innerHTML: "",
    style: { setProperty() {}, removeProperty() {} },
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      toggle(c, on) { if (on === undefined) classes.has(c) ? classes.delete(c) : classes.add(c); else on ? classes.add(c) : classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    removeAttribute(k) { attrs.delete(k); },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (list) listeners.set(type, list.filter((f) => f !== fn));
    },
    dispatch(type, event = {}) {
      for (const fn of listeners.get(type) || []) fn({ target: node, preventDefault() {}, stopPropagation() {}, ...event });
    },
    replaceChildren(...items) { this.children = [...items]; },
    appendChild(child) { this.children.push(child); return child; },
    remove() {},
    querySelector() { return makeNode(); },
    querySelectorAll() { return []; },
    focus() { this.dispatch("focus"); },
    blur() { this.dispatch("blur"); },
    scrollIntoView() {},
  };
  return node;
}

function mountDuel(language = "en") {
  const game = session();
  game.setSetting("language", language);
  game.setSetting("reducedMotion", true);
  game.setSetting("tutorSkipped", true);
  const nodes = new Map();
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) {
    nodes.set(match[1], makeNode(match[1]));
  }
  const docListeners = new Map();
  const doc = {
    defaultView: { matchMedia: () => ({ matches: false }) },
    body: makeNode("body", "BODY"),
    documentElement: {},
    getElementById: (id) => nodes.get(id) || null,
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type);
      if (list) docListeners.set(type, list.filter((f) => f !== fn));
    },
    dispatchDoc(type, event = {}) {
      for (const fn of docListeners.get(type) || []) fn({ target: { tagName: "BODY" }, preventDefault() {}, ...event });
    },
    createElement: (tag) => makeNode("", tag.toUpperCase()),
  };
  const duel = new DuelView(game, doc);
  return { game, duel, doc, nodes: Object.fromEntries(nodes) };
}

test("issue #225: every existing status has one unique SVG icon, a strictly one-word EN/JA label, and a full translated description", () => {
  const required = ["bleed", "poison", "stun", "siphon", "twin", "mend", "vulnerable", "charged"];
  assert.deepEqual([...STATUS_GLYPH_IDS], required);

  const svgs = new Set();
  for (const id of required) {
    const spec = STATUS_GLYPHS[id];
    assert.ok(spec, `missing STATUS_GLYPHS entry: ${id}`);
    assert.ok(spec.label && !/\s/.test(spec.label), `${id} EN label must be one word: ${spec.label}`);
    const jaLabel = translate(spec.label, "ja");
    assert.notEqual(jaLabel, spec.label, `${id} JA label must be translated`);
    assert.ok(!/\s/.test(jaLabel), `${id} JA label must be one word: ${jaLabel}`);
    assert.doesNotMatch(jaLabel, /[A-Za-z]{2,}/, `${id} JA label leaked English: ${jaLabel}`);

    const svg = STATUS_ICON_SVG[spec.iconId];
    assert.match(svg, /^<svg\b[^>]*aria-hidden="true"/, `${id} must have an inline decorative SVG icon`);
    svgs.add(svg);

    const jaDesc = translate(spec.description, "ja");
    assert.notEqual(jaDesc, spec.description, `${id} JA description must be translated: ${spec.description}`);
    assert.doesNotMatch(jaDesc, /[A-Za-z]{3,}/, `${id} JA description leaked English: ${jaDesc}`);
  }
  assert.equal(svgs.size, required.length, "every status must have its own distinct icon");
});

test("issue #225: combatantStatusGlyphs derives hero and rival statuses (including siphon, twin, mend, and specials) without mutation", () => {
  const heroStatus = { bleed: { turns: 2, amount: 3 }, poison: { turns: 1, amount: 3 }, stunned: true };
  const heroGlyphs = combatantStatusGlyphs({ side: "hero", status: heroStatus, charged: 1.45 });
  assert.deepEqual(heroGlyphs.map((g) => g.id), ["bleed", "poison", "stun", "charged"]);
  assert.equal(heroGlyphs[0].label, "Bleed");
  assert.match(heroGlyphs[0].description, /3 damage over 2 turns/);
  assert.match(heroGlyphs[1].description, /3 damage over 1 turn/);
  assert.match(heroGlyphs[2].description, /lose your next turn/);
  assert.match(heroGlyphs[3].description, /\+45%/);
  assert.equal(heroStatus.bleed.turns, 2);

  // Rival active statuses + telegraphed siphon / twin / mend intents
  const siphonGlyphs = combatantStatusGlyphs({
    side: "enemy",
    status: { bleed: { turns: 2, amount: 4 }, vulnerable: { turns: 1, bonus: 0.35 } },
    intent: { kind: "drain", description: "12 damage and siphons 10 of your Flow." },
  });
  assert.deepEqual(siphonGlyphs.map((g) => g.id), ["bleed", "vulnerable", "siphon"]);
  assert.equal(siphonGlyphs[2].label, "Siphon");
  assert.equal(siphonGlyphs[2].description, "12 damage and siphons 10 of your Flow.");

  const twinGlyphs = combatantStatusGlyphs({
    side: "enemy",
    status: {},
    intent: { kind: "double", hits: 2, description: "Two rapid hits, 20 total. Guard blunts each one." },
  });
  assert.deepEqual(twinGlyphs.map((g) => g.id), ["twin"]);
  assert.equal(twinGlyphs[0].label, "Twin");
  assert.match(twinGlyphs[0].description, /Two rapid hits/);

  const mendGlyphs = combatantStatusGlyphs({
    side: "enemy",
    status: {},
    intent: { kind: "mend", description: "The rival chants and mends 12 health, washing away bleed and poison." },
  });
  assert.deepEqual(mendGlyphs.map((g) => g.id), ["mend"]);
  assert.equal(mendGlyphs[0].label, "Mend");
  assert.match(mendGlyphs[0].description, /mends 12 health/);

  // Rival special attacks carrying drain / hits>1 / mend emit matching glyphs too
  const heronSpecial = combatantStatusGlyphs({
    side: "enemy",
    status: {},
    intent: { kind: "special", special: true, hits: 1, description: "SPECIAL — 41 damage, poison, siphons 15 Flow. A technique or Guard-Break shatters the gathering." },
    enemy: { kind: "night-heron" },
  });
  assert.deepEqual(heronSpecial.map((g) => g.id), ["siphon"]);

  const priestSpecial = combatantStatusGlyphs({
    side: "enemy",
    status: {},
    intent: { kind: "special", special: true, hits: 1, description: "SPECIAL — 26 damage, mends 15. A technique or Guard-Break shatters the gathering." },
    enemy: { kind: "ashen-priest" },
  });
  assert.deepEqual(priestSpecial.map((g) => g.id), ["mend"]);

  const skiffSpecial = combatantStatusGlyphs({
    side: "enemy",
    status: {},
    intent: { kind: "special", special: true, hits: 2, description: "SPECIAL — 28 damage, 2 hits. A technique or Guard-Break shatters the gathering." },
    enemy: { kind: "skiff-archer" },
  });
  assert.deepEqual(skiffSpecial.map((g) => g.id), ["twin"]);
});

test("issue #225: DuelView renders icon + one-word glyph buttons, reveals full description on tap or focus, preserves focus on updates, and clears on cleanse or Escape", () => {
  const { game, duel, doc, nodes } = mountDuel("en");
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);

  game.g.duel.status.hero.bleed = { turns: 2, amount: 3 };
  game.g.duel.status.hero.poison = { turns: 3, amount: 3 };
  game.g.enemies[0].pattern = ["drain"];
  game.g.enemies[0].move = 0;
  duel.render();

  const heroBtns = nodes["hero-status"].children;
  assert.equal(heroBtns.length, 2);
  assert.equal(heroBtns[0].dataset.status, "bleed");
  assert.match(heroBtns[0].children[0].innerHTML, /<svg\b/);
  assert.equal(heroBtns[0].children[1].textContent, "Bleed");
  assert.equal(heroBtns[1].dataset.status, "poison");
  assert.equal(heroBtns[1].children[1].textContent, "Poison");
  assert.equal(nodes["hero-status-detail"].hidden, true);

  // 1. Keyboard focus reveals full existing description; blur closes it.
  heroBtns[0].focus();
  assert.equal(nodes["hero-status-detail"].hidden, false);
  assert.equal(nodes["hero-status-detail"].textContent, "Bleed: 3 damage over 2 turns. Bleed ignores guard.");
  assert.equal(heroBtns[0].getAttribute("aria-expanded"), "true");
  assert.equal(heroBtns[0].getAttribute("aria-describedby"), "hero-status-detail");

  // Re-rendering when turns change updates description WITHOUT rebuilding focused button nodes.
  game.g.duel.status.hero.bleed.turns = 1;
  duel.render();
  assert.equal(nodes["hero-status"].children[0], heroBtns[0], "button DOM node must be preserved so focus is not lost");
  assert.equal(nodes["hero-status-detail"].textContent, "Bleed: 3 damage over 1 turn. Bleed ignores guard.");

  heroBtns[0].blur();
  assert.equal(nodes["hero-status-detail"].hidden, true);
  assert.equal(heroBtns[0].getAttribute("aria-expanded"), "false");

  // 2. Tap/click (pointerdown -> focus -> click) opens on first tap and closes on second tap.
  heroBtns[1].dispatch("pointerdown");
  heroBtns[1].dispatch("focus");
  heroBtns[1].dispatch("click");
  assert.equal(nodes["hero-status-detail"].hidden, false);
  assert.equal(nodes["hero-status-detail"].textContent, "Poison: 3 damage over 3 turns. Tea clears it.");
  assert.equal(heroBtns[1].getAttribute("aria-expanded"), "true");

  // Escape dismisses open status detail without pausing the duel.
  doc.dispatchDoc("keydown", { key: "Escape" });
  assert.equal(nodes["hero-status-detail"].hidden, true);
  assert.equal(game.mode, "playing");

  // Second tap toggles cleanly.
  heroBtns[1].dispatch("pointerdown");
  heroBtns[1].dispatch("focus");
  heroBtns[1].dispatch("click");
  assert.equal(nodes["hero-status-detail"].hidden, false);
  heroBtns[1].dispatch("pointerdown");
  heroBtns[1].dispatch("focus");
  heroBtns[1].dispatch("click");
  assert.equal(nodes["hero-status-detail"].hidden, true);

  // 3. Rival siphon glyph renders with full existing description on tap.
  const enemyBtns = nodes["enemy-status"].children;
  assert.equal(enemyBtns.length, 1);
  assert.equal(enemyBtns[0].dataset.status, "siphon");
  assert.equal(enemyBtns[0].children[1].textContent, "Siphon");
  enemyBtns[0].dispatch("click");
  assert.equal(nodes["enemy-status-detail"].hidden, false);
  assert.match(nodes["enemy-status-detail"].textContent, /siphons 10 of your Flow/);

  // 4. Cleansing bleed & poison with Healing tea removes glyphs & closes open hero detail without altering tea rules.
  heroBtns[0].dispatch("click");
  assert.equal(nodes["hero-status-detail"].hidden, false);
  game.g.p.hp = game.g.p.maxHp - 30;
  game.g.enemies[0].pattern = ["guard"];
  game.combat.act("tea");
  duel.render();
  assert.equal(game.g.duel.status.hero.bleed, null);
  assert.equal(game.g.duel.status.hero.poison, null);
  assert.equal(nodes["hero-status"].children.length, 0);
  assert.equal(nodes["hero-status-detail"].hidden, true);

  duel.dispose();
});
