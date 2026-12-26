import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildExchangeReplay,
  deltaSign,
  formatSignedDelta,
  stepNumericBadges,
} from "../src/domain/exchange-replay.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { session, quickParty } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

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

function mountDuel(language = "en") {
  const game = session();
  game.setSetting("language", language);
  game.setSetting("reducedMotion", true);
  game.setSetting("tutorSkipped", true);
  const nodes = new Map();
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) {
    nodes.set(match[1], makeNode(match[1]));
  }
  const doc = {
    getElementById: (id) => nodes.get(id) || null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    createElement: (tag) => makeNode("", tag.toUpperCase()),
    documentElement: {},
    body: makeNode("body", "BODY"),
  };
  const duel = new DuelView(game, doc);
  return { game, duel, nodes: Object.fromEntries(nodes) };
}

function collectText(node) {
  if (!node) return "";
  if (!node.children?.length) return node.textContent || "";
  return node.children.map(collectText).join(" ").trim();
}

test("issue #223: every replay step carries a numeric step number (1-4) and numeric HP/posture delta badges with zero sentences", () => {
  assert.equal(deltaSign(12), "pos");
  assert.equal(deltaSign(-6), "neg");
  assert.equal(deltaSign(0), "zero");

  const model = buildExchangeReplay({
    turn: 1,
    round: 1,
    heroName: "Zhao Yun",
    rivalName: "Guan Yu",
    stance: "jade",
    heroCard: "Strike",
    rivalMove: "Heavy strike",
    rivalOutcome: "replied",
    heroHpBefore: 120,
    heroHpAfter: 102,
    heroHpDelta: -18,
    heroFlowBefore: 40,
    heroFlowAfter: 52,
    heroFlowDelta: 12,
    rivalHpBefore: 128,
    rivalHpAfter: 106,
    rivalHpDelta: -22,
    rivalFocusBefore: 0,
    rivalFocusAfter: 1,
    rivalFocusDelta: 1,
    cardDeltas: { heroHpDelta: 0, rivalHpDelta: -22, heroFlowDelta: 12, rivalFocusDelta: 0 },
    replyDeltas: { heroHpDelta: -18, rivalHpDelta: 0, heroFlowDelta: 0, rivalFocusDelta: 1 },
  });

  assert.deepEqual(model.steps.map((s) => s.stepNumber), [1, 2, 3, 4]);
  // Step 1 (Card): rival HP -22, hero Flow +12
  assert.deepEqual(model.steps[0].hpDelta, { hero: 0, rival: -22 });
  assert.deepEqual(model.steps[0].postureDelta, { heroFlow: 12, rivalFocus: 0 });
  assert.deepEqual(model.steps[0].badges.map((b) => [b.metric, b.value, b.sign]), [
    ["hp", "-22", "neg"],
    ["posture", "+12", "pos"],
  ]);
  // Step 2 (Response): hero HP -18, rival Focus +1
  assert.deepEqual(model.steps[1].hpDelta, { hero: -18, rival: 0 });
  assert.deepEqual(model.steps[1].postureDelta, { heroFlow: 0, rivalFocus: 1 });
  assert.deepEqual(model.steps[1].badges.map((b) => [b.metric, b.value, b.sign]), [
    ["hp", "-18", "neg"],
    ["posture", "+1", "pos"],
  ]);
  // Steps 3 & 4 also expose both numeric HP and posture delta badges matching the net duel result.
  for (const step of model.steps) {
    assert.equal(step.badges.length, 2);
    assert.equal(step.badges[0].metric, "hp");
    assert.equal(step.badges[1].metric, "posture");
    assert.deepEqual(stepNumericBadges(step), step.badges);
  }
});

test("issue #223: live Card Mode turn records exact phase deltas that sum to the duel result and renders numbered steps without sentences", () => {
  const { game, duel, nodes } = mountDuel("en");
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);

  const heroHp0 = Math.ceil(game.g.p.hp);
  const heroFlow0 = Math.floor(game.g.p.flow);
  const rivalHp0 = Math.ceil(game.g.enemies[0].hp);
  const rivalFocus0 = game.g.enemies[0].focus || 0;

  assert.equal(game.combat.act("attack"), true);
  const ex = game.g.duel.lastExchange;
  assert.ok(ex.cardDeltas && ex.replyDeltas);

  // Conservation invariant: phase deltas match the exact duel result with zero combat math changes.
  assert.equal(ex.cardDeltas.heroHpDelta + ex.replyDeltas.heroHpDelta, ex.heroHpDelta);
  assert.equal(ex.cardDeltas.rivalHpDelta + ex.replyDeltas.rivalHpDelta, ex.rivalHpDelta);
  assert.equal(ex.cardDeltas.heroFlowDelta + ex.replyDeltas.heroFlowDelta, ex.heroFlowDelta);
  assert.equal(ex.cardDeltas.rivalFocusDelta + ex.replyDeltas.rivalFocusDelta, ex.rivalFocusDelta);
  assert.equal(Math.ceil(game.g.p.hp) - heroHp0, ex.heroHpDelta);
  assert.equal(Math.floor(game.g.p.flow) - heroFlow0, ex.heroFlowDelta);
  assert.equal(Math.ceil(game.g.enemies[0].hp) - rivalHp0, ex.rivalHpDelta);
  assert.equal((game.g.enemies[0].focus || 0) - rivalFocus0, ex.rivalFocusDelta);

  // Open replay and verify every step DOM node has a numeric step badge (1-4), HP+posture numeric chips, and NO sentences.
  nodes["duel-replay-open"].onclick();
  const items = nodes["duel-replay-steps"].children;
  assert.equal(items.length, 4);
  items.forEach((li, index) => {
    const head = li.children[0];
    const numBadge = head.children[0];
    const numsRow = li.children[2];
    assert.equal(numBadge.textContent, String(index + 1));
    assert.equal(numsRow.children.length, 2);
    assert.equal(numsRow.children[0].dataset.metric, "hp");
    assert.equal(numsRow.children[1].dataset.metric, "posture");
    assert.match(numsRow.children[0].textContent, /[+-]?\d+/);
    assert.match(numsRow.children[1].textContent, /[+-]?\d+/);
    const fullText = collectText(li);
    assert.doesNotMatch(fullText, /[.。!?]/, `step ${index + 1} must use numbers, not sentences: ${fullText}`);
  });

  // Verify exact numbers in Step 1 (Strike damage to rival + Flow gain) and Step 2 (Rival reply).
  assert.ok(items[0].children[2].children[0].textContent.includes(formatSignedDelta(ex.cardDeltas.rivalHpDelta)));
  assert.ok(items[0].children[2].children[1].textContent.includes(formatSignedDelta(ex.cardDeltas.heroFlowDelta)));

  // Japanese localization stays 100% leak-free with zero sentences.
  game.setSetting("language", "ja");
  for (const li of nodes["duel-replay-steps"].children) {
    const jaText = collectText(li);
    assert.doesNotMatch(jaText, /[A-Za-z]{3,}/, `JA numeric replay leaked English: ${jaText}`);
    assert.doesNotMatch(jaText, /[.。!?]/, `JA numeric replay must not add sentences: ${jaText}`);
  }
  duel.dispose();
});

test("issue #223: Technique focus-break and Healing tea record exact dual HP & posture phase deltas", () => {
  const { game, duel } = mountDuel("en");
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);

  // Technique spends Flow AND breaks rival Focus from 2 -> 0 in Step 1.
  game.g.p.flow = 80;
  game.g.enemies[0].focus = 2;
  game.g.enemies[0].hp = 200;
  assert.equal(game.combat.act("technique"), true);
  const techEx = game.g.duel.lastExchange;
  assert.ok(techEx.cardDeltas.rivalHpDelta < 0);
  assert.ok(techEx.cardDeltas.heroFlowDelta < 0);
  assert.equal(techEx.cardDeltas.rivalFocusDelta, -2);
  const techModel = buildExchangeReplay(techEx);
  assert.equal(techModel.steps[0].badges[1].value, `${formatSignedDelta(techEx.cardDeltas.heroFlowDelta)}/-2`);

  // Healing tea records +30 HP in Step 1 without mutating combat math.
  game.g.p.hp = 50;
  game.g.enemies[0].pattern = ["guard"];
  game.g.enemies[0].move = 0;
  assert.equal(game.combat.act("tea"), true);
  const teaEx = game.g.duel.lastExchange;
  assert.equal(teaEx.cardDeltas.heroHpDelta, 30);
  assert.equal(teaEx.replyDeltas.heroHpDelta, 0);
  const teaModel = buildExchangeReplay(teaEx);
  assert.deepEqual(teaModel.steps[0].badges[0], { metric: "hp", tag: "HP", value: "+30", sign: "pos" });
  duel.dispose();
});
