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

test("issue #223: every replay step carries a numeric step number (1-4) and unambiguous HP/posture delta badges with zero sentences", () => {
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
  assert.deepEqual(model.steps[0].badges.map((b) => [b.metric, b.tag, b.value, b.sign]), [
    ["hp", "HP", "-22", "neg"],
    ["posture", "Flow", "+12", "pos"],
  ]);
  // Step 2 (Response): hero HP -18, rival Focus +1
  assert.deepEqual(model.steps[1].hpDelta, { hero: -18, rival: 0 });
  assert.deepEqual(model.steps[1].postureDelta, { heroFlow: 0, rivalFocus: 1 });
  assert.deepEqual(model.steps[1].badges.map((b) => [b.metric, b.tag, b.value, b.sign]), [
    ["hp", "HP", "-18", "neg"],
    ["posture", "Focus", "+1", "pos"],
  ]);
  // Steps 3 & 4 keep Flow and Focus cleanly separated when both change (no misleading combined tag).
  assert.deepEqual(model.steps[2].badges.map((b) => [b.metric, b.tag, b.value, b.sign]), [
    ["hp", "HP", "-18/-22", "neg"],
    ["posture", "Flow", "+12", "pos"],
    ["posture", "Focus", "+1", "pos"],
  ]);
  for (const step of model.steps) {
    assert.ok(step.badges.length >= 2);
    assert.equal(step.badges[0].metric, "hp");
    assert.equal(step.badges[1].metric, "posture");
    assert.deepEqual(stepNumericBadges(step), step.badges);
  }

  // Legacy snapshots without cardDeltas/replyDeltas still degrade cleanly with zero NaN.
  const legacy = buildExchangeReplay({
    heroCard: "Strike",
    rivalMove: "Weapon strike",
    heroHpDelta: -10,
    rivalHpDelta: -20,
    heroFlowDelta: 12,
    rivalFocusDelta: 1,
  });
  assert.equal(legacy.steps.length, 4);
  for (const step of legacy.steps) {
    for (const badge of step.badges) {
      assert.doesNotMatch(badge.value, /NaN|undefined/);
    }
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
    assert.ok(numsRow.children.length >= 2);
    assert.equal(numsRow.children[0].dataset.metric, "hp");
    assert.equal(numsRow.children[1].dataset.metric, "posture");
    assert.match(numsRow.children[0].textContent, /[+-]?\d+/);
    assert.match(numsRow.children[1].textContent, /[+-]?\d+/);
    const fullText = collectText(li);
    assert.doesNotMatch(fullText, /[.。!?]/, `step ${index + 1} must use numbers, not sentences: ${fullText}`);
  });

  // Verify exact numbers in Step 1 (Strike damage to rival + Flow gain).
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

test("issue #223: Technique focus-break, Healing tea, Qi siphon, rival Mend, and stunned hero record separate Flow/Focus deltas", () => {
  const { game, duel } = mountDuel("en");
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);

  // 1. Technique spends Flow AND breaks rival Focus from 2 -> 0 in Step 1 (two distinct posture badges).
  game.g.p.flow = 80;
  game.g.enemies[0].focus = 2;
  game.g.enemies[0].hp = 200;
  assert.equal(game.combat.act("technique"), true);
  const techEx = game.g.duel.lastExchange;
  assert.ok(techEx.cardDeltas.rivalHpDelta < 0);
  assert.ok(techEx.cardDeltas.heroFlowDelta < 0);
  assert.equal(techEx.cardDeltas.rivalFocusDelta, -2);
  const techStep1 = buildExchangeReplay(techEx).steps[0];
  assert.deepEqual(techStep1.badges.map((b) => [b.tag, b.value]), [
    ["HP", formatSignedDelta(techEx.cardDeltas.rivalHpDelta)],
    ["Flow", formatSignedDelta(techEx.cardDeltas.heroFlowDelta)],
    ["Focus", "-2"],
  ]);

  // 2. Healing tea records +30 HP in Step 1.
  game.g.p.hp = 50;
  game.g.enemies[0].pattern = ["guard"];
  game.g.enemies[0].move = 0;
  assert.equal(game.combat.act("tea"), true);
  const teaEx = game.g.duel.lastExchange;
  assert.equal(teaEx.cardDeltas.heroHpDelta, 30);
  assert.equal(teaEx.replyDeltas.heroHpDelta, 0);
  assert.deepEqual(buildExchangeReplay(teaEx).steps[0].badges[0], { metric: "hp", tag: "HP", value: "+30", sign: "pos" });

  // 3. Rival Qi siphon drains hero Flow in Step 2 -> separate Focus & Flow badges (no mislabeling).
  game.g.p.flow = 50;
  game.g.enemies[0].pattern = ["drain"];
  game.g.enemies[0].move = 0;
  assert.equal(game.combat.act("attack"), true);
  const drainEx = game.g.duel.lastExchange;
  assert.ok(drainEx.replyDeltas.heroFlowDelta < 0);
  assert.equal(drainEx.replyDeltas.rivalFocusDelta, 1);
  const drainStep2 = buildExchangeReplay(drainEx).steps[1];
  assert.deepEqual(drainStep2.badges.map((b) => [b.tag, b.value]), [
    ["HP", formatSignedDelta(drainEx.replyDeltas.heroHpDelta)],
    ["Focus", "+1"],
    ["Flow", formatSignedDelta(drainEx.replyDeltas.heroFlowDelta)],
  ]);

  // 4. Rival Mend records positive rival HP in Step 2.
  game.g.enemies[0].hp = 100;
  game.g.enemies[0].maxHp = 200;
  game.g.enemies[0].focus = 0;
  game.g.enemies[0].pattern = ["mend"];
  game.g.enemies[0].move = 0;
  assert.equal(game.combat.act("guard"), true);
  const mendEx = game.g.duel.lastExchange;
  assert.ok(mendEx.replyDeltas.rivalHpDelta > 0);
  assert.equal(mendEx.rivalOutcome, "mended");
  assert.equal(buildExchangeReplay(mendEx).steps[1].badges[0].sign, "pos");

  // 5. Stunned hero turn records zero cardDeltas in Step 1 and exact replyDeltas in Step 2.
  game.g.duel.status.hero.stunned = true;
  game.g.enemies[0].pattern = ["strike"];
  game.g.enemies[0].move = 0;
  assert.equal(game.combat.act("attack"), true);
  const stunEx = game.g.duel.lastExchange;
  assert.deepEqual(stunEx.cardDeltas, { heroHpDelta: 0, rivalHpDelta: 0, heroFlowDelta: 0, rivalFocusDelta: 0 });
  assert.ok(stunEx.replyDeltas.heroHpDelta < 0);
  duel.dispose();
});

test("issue #223: bleed/poison finishes record exact post-status deltas BEFORE duel:won / combat:defeat listeners fire", () => {
  // 1. Bleed finishes rival cleanly: duel:won sees rivalHpAfter === 0, rivalOutcome === "defeated", NO post-victory +12 heal leak.
  const winRun = mountDuel("en");
  winRun.game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(winRun.game.beginDuel(0), true);
  winRun.game.g.p.hp = 80;
  winRun.game.g.enemies[0].hp = 4;
  winRun.game.g.enemies[0].pattern = ["guard"];
  winRun.game.g.enemies[0].move = 0;
  winRun.game.g.duel.status.enemy.bleed = { turns: 1, amount: 4, fresh: false };
  let seenOnWon = null;
  const offWon = winRun.game.bus.on("duel:won", () => { seenOnWon = winRun.game.g.duel.lastExchange; });
  assert.equal(winRun.game.combat.act("guard"), true);
  offWon();
  assert.ok(seenOnWon);
  assert.equal(seenOnWon.rivalHpAfter, 0);
  assert.equal(seenOnWon.rivalHpDelta, -4);
  assert.equal(seenOnWon.rivalOutcome, "defeated");
  assert.equal(seenOnWon.heroHpAfter, 80, "must not pollute heroHpAfter with post-victory +12 heal");
  winRun.duel.dispose();

  // 2. Bleed finishes hero cleanly: combat:defeat sees heroHpAfter === 0 before listeners run.
  const lossRun = mountDuel("en");
  lossRun.game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(lossRun.game.beginDuel(0), true);
  lossRun.game.g.p.hp = 3;
  lossRun.game.g.enemies[0].pattern = ["guard"];
  lossRun.game.g.enemies[0].move = 0;
  lossRun.game.g.duel.status.hero.bleed = { turns: 1, amount: 4, fresh: false };
  let seenOnDefeat = null;
  const offDefeat = lossRun.game.bus.on("combat:defeat", () => { seenOnDefeat = lossRun.game.g.duel.lastExchange; });
  assert.equal(lossRun.game.combat.act("guard"), true);
  offDefeat();
  assert.ok(seenOnDefeat);
  assert.equal(seenOnDefeat.heroHpAfter, 0);
  assert.equal(seenOnDefeat.heroHpDelta, -3);
  lossRun.duel.dispose();
});
