import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simulateCardOutcome } from "../src/domain/action-preview.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { translate } from "../src/locales/i18n.js";
import { session, quickParty } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function makeNode(id = "", tagName = "DIV") {
  const attrs = new Map(), classes = new Set();
  return {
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
}

function mountDuel(language = "en") {
  const game = session();
  game.setSetting("language", language);
  game.setSetting("reducedMotion", true);
  game.setSetting("tutorSkipped", true);
  const nodes = new Map();
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(m[1], makeNode(m[1]));
  const actionButtons = [];
  for (const m of html.matchAll(/id="([^"]+)"[^>]*data-action="([^"]+)"/g)) {
    const btn = nodes.get(m[1]);
    if (btn) { btn.dataset.action = m[2]; actionButtons.push(btn); }
  }
  const docListeners = new Map();
  const doc = {
    defaultView: { matchMedia: () => ({ matches: false }) },
    body: makeNode("body", "BODY"), documentElement: {},
    getElementById: (id) => nodes.get(id) || null,
    querySelectorAll: (sel) => (sel === "[data-action]" ? actionButtons : []),
    addEventListener(t, fn) { (docListeners.get(t) || docListeners.set(t, []).get(t)).push(fn); },
    removeEventListener(t, fn) { if (docListeners.has(t)) docListeners.set(t, docListeners.get(t).filter((f) => f !== fn)); },
    dispatchDoc(t, ev = {}) { for (const fn of docListeners.get(t) || []) fn({ target: { tagName: "BODY" }, preventDefault() {}, ...ev }); },
    createElement: (tag) => makeNode("", tag.toUpperCase()),
  };
  return { game, duel: new DuelView(game, doc), doc, nodes: Object.fromEntries(nodes) };
}

test("issue #228: simulateCardOutcome matches real turn resolution identically across Strike, Guard, Technique, and Healing tea without mutating state", () => {
  for (const action of ["attack", "guard", "technique", "tea"]) {
    const game = session();
    game.setSetting("reducedMotion", true);
    game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
    assert.equal(game.beginDuel(0), true);
    game.g.p.hp = 70;
    game.g.p.flow = 50;
    game.g.duel.status.hero.bleed = { turns: 2, amount: 3 };
    game.g.enemies[0].pattern = ["heavy"];
    game.g.enemies[0].move = 0;

    const beforeHp = game.g.p.hp;
    const beforeFlow = game.g.p.flow;
    const beforeEnemyHp = game.g.enemies[0].hp;
    const beforeTurns = game.g.turns;

    const preview = simulateCardOutcome(game.g, action, { intent: game.combat.intent() });
    assert.ok(preview && preview.known === true, `${action}: preview must resolve`);
    // Live state untouched by preview.
    assert.equal(game.g.p.hp, beforeHp);
    assert.equal(game.g.p.flow, beforeFlow);
    assert.equal(game.g.enemies[0].hp, beforeEnemyHp);
    assert.equal(game.g.turns, beforeTurns);

    // Execute the real turn and assert 100% numeric identity with the preview.
    assert.equal(game.combat.act(action), true);
    const actual = game.g.duel.lastExchange;
    assert.equal(preview.heroHpDelta, actual.heroHpDelta, `${action}: heroHpDelta`);
    assert.equal(preview.heroHpAfter, actual.heroHpAfter, `${action}: heroHpAfter`);
    assert.equal(preview.rivalHpDelta, actual.rivalHpDelta, `${action}: rivalHpDelta`);
    assert.equal(preview.rivalHpAfter, actual.rivalHpAfter, `${action}: rivalHpAfter`);
    assert.equal(preview.heroFlowDelta, actual.heroFlowDelta, `${action}: heroFlowDelta`);
    assert.equal(preview.heroFlowAfter, actual.heroFlowAfter, `${action}: heroFlowAfter`);
    assert.equal(preview.rivalFocusDelta, actual.rivalFocusDelta, `${action}: rivalFocusDelta`);
    assert.equal(preview.rivalFocusAfter, actual.rivalFocusAfter, `${action}: rivalFocusAfter`);
  }

  // Lethal strike & stunned hero also match real resolution 1:1.
  const lethalGame = session();
  lethalGame.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  lethalGame.beginDuel(0);
  lethalGame.g.enemies[0].hp = 5;
  const lethalPreview = simulateCardOutcome(lethalGame.g, "attack", { intent: lethalGame.combat.intent() });
  assert.equal(lethalPreview.outcome, "win");
  assert.equal(lethalPreview.rivalHpAfter, 0);
  assert.equal(lethalGame.combat.act("attack"), true);
  assert.equal(lethalPreview.rivalHpDelta, lethalGame.g.duel.lastExchange.rivalHpDelta);
  assert.equal(lethalPreview.heroHpDelta, lethalGame.g.duel.lastExchange.heroHpDelta);

  const stunGame = session();
  stunGame.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  stunGame.beginDuel(0);
  stunGame.g.duel.status.hero.stunned = true;
  const stunPreview = simulateCardOutcome(stunGame.g, "attack", { intent: stunGame.combat.intent() });
  assert.equal(stunGame.combat.act("attack"), true);
  assert.equal(stunPreview.heroHpDelta, stunGame.g.duel.lastExchange.heroHpDelta);
  assert.equal(stunPreview.rivalHpDelta, stunGame.g.duel.lastExchange.rivalHpDelta);
});

test("issue #228: hidden rival action reports Unknown instead of guessing", () => {
  const game = session();
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);
  game.g.enemies[0].intentHidden = true;

  const p1 = simulateCardOutcome(game.g, "attack");
  assert.equal(p1.known, false);
  assert.equal(p1.status, "unknown");
  assert.equal(p1.heroHpDelta, null);
  assert.equal(p1.rivalHpDelta, null);
  assert.equal(p1.heroFlowDelta, null);
  assert.equal(p1.rivalFocusDelta, null);

  game.g.enemies[0].intentHidden = false;
  const p2 = simulateCardOutcome(game.g, "guard", { intent: { kind: "strike", hidden: true } });
  assert.equal(p2.known, false);
  assert.equal(p2.status, "unknown");

  // Unaffordable / invalid actions still return null even when rival intent is hidden.
  game.g.p.hp = game.g.p.maxHp;
  assert.equal(simulateCardOutcome(game.g, "tea", { rivalActionHidden: true }), null);
  assert.equal(simulateCardOutcome(game.g, "invalid", { rivalActionHidden: true }), null);
});

test("issue #228: DuelView opens preview on select, updates live on stance/action switch, disappears on cancel/Escape, confirms on Confirm, and shows Unknown when hidden", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { game, duel, doc, nodes } = mountDuel("en");
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);
  game.g.enemies[0].pattern = ["heavy"];
  game.g.enemies[0].move = 0;
  duel.render();

  assert.equal(nodes["duel-action-preview"].hidden, true);
  const turns0 = game.g.turns;

  // 1. Selecting Strike shows preview without spending a turn.
  nodes["card-attack"].onclick();
  assert.equal(game.g.turns, turns0);
  assert.equal(nodes["duel-action-preview"].hidden, false);
  assert.equal(nodes["duel-action-preview"].dataset.action, "attack");
  assert.equal(nodes["duel-action-preview"].dataset.known, "true");
  assert.equal(nodes["card-attack"].dataset.selected, "true");
  assert.equal(nodes["duel-preview-metrics"].children.length, 4);
  const strikeRivalText = nodes["duel-preview-metrics"].children[1].textContent;

  // Switching stance live-recomputes the preview before confirming.
  game.combat.setStance("gale");
  assert.notEqual(nodes["duel-preview-metrics"].children[1].textContent, strikeRivalText);

  // 2. Cancel button hides preview without mutating duel state.
  nodes["duel-preview-cancel"].onclick();
  assert.equal(nodes["duel-action-preview"].hidden, true);
  assert.equal(nodes["card-attack"].dataset.selected, "false");
  assert.equal(game.g.turns, turns0);

  // 3. Escape cancels preview without pausing; Enter on a focused button (e.g. Cancel) must NOT accidentally confirm.
  nodes["card-guard"].onclick();
  assert.equal(nodes["duel-action-preview"].hidden, false);
  doc.dispatchDoc("keydown", { key: "Enter", target: { tagName: "BUTTON" } });
  assert.equal(game.g.turns, turns0, "Enter on a focused button must not be hijacked to confirm preview");
  assert.equal(nodes["duel-action-preview"].hidden, false);
  doc.dispatchDoc("keydown", { key: "Escape" });
  assert.equal(nodes["duel-action-preview"].hidden, true);
  assert.equal(game.mode, "playing");

  // Switching action while preview is open updates preview without spending a turn; re-selecting same card confirms.
  nodes["card-attack"].onclick();
  assert.equal(nodes["duel-action-preview"].dataset.action, "attack");
  nodes["card-guard"].onclick();
  assert.equal(nodes["duel-action-preview"].dataset.action, "guard");
  assert.equal(game.g.turns, turns0);
  nodes["duel-preview-cancel"].onclick();

  // 4. Hidden rival intent shows explicit Unknown message in EN and JA without English leaks.
  game.g.enemies[0].intentHidden = true;
  nodes["card-attack"].onclick();
  assert.equal(nodes["duel-action-preview"].dataset.known, "false");
  assert.match(nodes["duel-preview-metrics"].children[0].textContent, /Unknown/i);
  game.setSetting("language", "ja");
  assert.match(nodes["duel-preview-metrics"].children[0].textContent, /不明/);
  assert.doesNotMatch(nodes["duel-preview-metrics"].children[0].textContent, /[A-Za-z]{3,}/);
  game.g.enemies[0].intentHidden = false;
  nodes["duel-preview-cancel"].onclick();

  // 5. Confirm executes the exact previewed turn.
  nodes["card-guard"].onclick();
  const expected = simulateCardOutcome(game.g, "guard", { intent: game.combat.intent() });
  nodes["duel-preview-confirm"].onclick();
  t.mock.timers.tick(600);
  assert.equal(nodes["duel-action-preview"].hidden, true);
  assert.equal(game.g.turns, turns0 + 1);
  assert.equal(game.g.duel.lastExchange.heroHpDelta, expected.heroHpDelta);
  assert.equal(game.g.duel.lastExchange.heroFlowDelta, expected.heroFlowDelta);

  for (const key of ["EXPECTED OUTCOME", "Confirm", "Cancel", "You HP", "Rival HP", "Unknown", "Rival action hidden — outcome unknown."]) {
    assert.doesNotMatch(translate(key, "ja"), /[A-Za-z]{3,}/);
  }
  duel.dispose();
});
