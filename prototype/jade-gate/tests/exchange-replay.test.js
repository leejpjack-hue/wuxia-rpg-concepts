import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTS } from "../src/content/campaign.js";
import { campaignActUnlocked } from "../src/domain/unlocks.js";
import {
  buildExchangeReplay,
  formatSignedDelta,
  REPLAY_STEP_MS,
  REPLAY_MAX_DURATION_MS,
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

function mountDuel(language = "en", { reducedMotion = true } = {}) {
  const game = session();
  game.setSetting("language", language);
  game.setSetting("reducedMotion", reducedMotion);
  game.setSetting("tutorSkipped", true);
  const nodes = new Map();
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) {
    nodes.set(match[1], makeNode(match[1]));
  }
  const keyListeners = [];
  const doc = {
    getElementById: (id) => nodes.get(id) || null,
    querySelectorAll: () => [],
    addEventListener: (ev, fn) => { if (ev === "keydown") keyListeners.push(fn); },
    removeEventListener: (ev, fn) => {
      if (ev === "keydown") {
        const i = keyListeners.indexOf(fn);
        if (i >= 0) keyListeners.splice(i, 1);
      }
    },
    createElement: (tag) => makeNode("", tag.toUpperCase()),
    documentElement: {},
    body: makeNode("body", "BODY"),
    fireKey(key) {
      let prevented = false;
      const evt = { key, repeat: false, altKey: false, metaKey: false, ctrlKey: false, target: { tagName: "BODY" }, preventDefault() { prevented = true; } };
      for (const fn of [...keyListeners]) fn(evt);
      return prevented;
    },
  };
  const duel = new DuelView(game, doc);
  return { game, duel, doc, nodes: Object.fromEntries(nodes) };
}

function duelSnapshot(game) {
  const g = game.g;
  return {
    mode: game.mode,
    turns: g.turns,
    round: g.duel.round,
    heroHp: g.p.hp,
    heroFlow: g.p.flow,
    tea: g.duel.tea,
    enemyHp: g.enemies[0]?.hp ?? null,
    enemyFocus: g.enemies[0]?.focus ?? null,
    logLen: g.duel.log.length,
    completedActs: [...game.profile.completedActs],
  };
}

function readStepTexts(nodes) {
  return nodes["duel-replay-steps"].children.map((li) =>
    li.children.map((c) => c.textContent).join(" | "),
  );
}

test("issue #222: buildExchangeReplay builds a <3s frozen 4-step strip from exact recorded values", () => {
  assert.equal(buildExchangeReplay(null), null);
  assert.equal(buildExchangeReplay({}), null);
  assert.equal(formatSignedDelta(12), "+12");
  assert.equal(formatSignedDelta(-14), "-14");
  assert.equal(formatSignedDelta(0), "0");
  assert.ok(REPLAY_MAX_DURATION_MS < 3000, "replay must last under 3 seconds");
  assert.ok(REPLAY_STEP_MS * 4 < 3000);

  const model = buildExchangeReplay({
    turn: 2,
    round: 2,
    heroName: "Zhao Yun",
    rivalName: "Bandit",
    stance: "gale",
    heroCard: "Strike",
    rivalMove: "Heavy strike",
    rivalOutcome: "replied",
    heroHpBefore: 100,
    heroHpAfter: 84,
    heroHpDelta: -16,
    heroFlowBefore: 20,
    heroFlowAfter: 36,
    heroFlowDelta: 16,
    rivalHpBefore: 60,
    rivalHpAfter: 38,
    rivalHpDelta: -22,
    rivalFocusBefore: 1,
    rivalFocusAfter: 2,
    rivalFocusDelta: 1,
  });

  assert.equal(model.steps.length, 4);
  assert.ok(model.totalDurationMs < 3000);
  assert.equal(model.steps[0].label, "Strike");
  assert.equal(model.steps[0].stanceName, "Gale Rush");
  assert.equal(model.steps[1].label, "Heavy strike");
  assert.equal(model.steps[2].heroDelta, -16);
  assert.equal(model.steps[2].rivalDelta, -22);
  assert.equal(model.steps[3].heroFlowDelta, 16);
  assert.equal(model.steps[3].rivalFocusDelta, 1);

  // Special outcomes (stunned, ambushed, defeated, guarded, mended) map cleanly without inventing moves.
  assert.equal(buildExchangeReplay({ heroCard: "Strike", rivalOutcome: "defeated" }).steps[1].label, "Defeated");
  assert.equal(buildExchangeReplay({ heroCard: "Mountain Bell", rivalOutcome: "stunned" }).steps[1].label, "Stunned");
  assert.equal(buildExchangeReplay({ heroCard: "Strike", rivalOutcome: "ambushed" }).steps[1].label, "Reeling");
  assert.equal(buildExchangeReplay({ heroCard: "Strike", rivalOutcome: "guarded" }).steps[1].label, "Held guard");
  assert.equal(buildExchangeReplay({ heroCard: "Strike", rivalOutcome: "mended" }).steps[1].label, "Mended");
});

test("issue #222: Replay is available after each resolved turn, matches exact exchange values, skips in one tap, and never mutates state", () => {
  const actsBefore = ACTS.map((act) => [act.id, act.available]);
  const { game, duel, doc, nodes } = mountDuel("en", { reducedMotion: true });
  game.start("zhao-yun", "campaign", "jade-gate");
  while (game.mode === "dialogue") game.advanceDialogue(true);
  const meleeIdx = game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(game.beginDuel(meleeIdx), true);

  // Before Turn 1: no exchange resolved yet -> Replay hidden and startReplay() is a no-op.
  assert.equal(game.g.duel.lastExchange, null);
  assert.equal(nodes["duel-replay-open"].hidden, true);
  assert.equal(nodes["duel-replay-strip"].hidden, true);
  assert.equal(duel.startReplay(), false);

  // Resolve Turn 1 (Guard) so duel continues into Turn 2 with a real recorded exchange.
  const heroHpBefore = Math.ceil(game.g.p.hp);
  const heroFlowBefore = Math.floor(game.g.p.flow);
  const rivalHpBefore = Math.ceil(game.g.enemies[0].hp);
  const rivalMove = game.combat.intent().name;
  assert.equal(game.combat.act("guard"), true);
  const ex1 = game.g.duel.lastExchange;
  assert.ok(ex1, "exchange recorded immediately after resolved turn");
  assert.equal(Object.isFrozen(ex1), true);
  assert.equal(ex1.heroCard, "Guard");
  assert.equal(ex1.heroHpBefore, heroHpBefore);
  assert.equal(ex1.heroHpAfter, Math.ceil(game.g.p.hp));
  assert.equal(ex1.heroHpDelta, Math.ceil(game.g.p.hp) - heroHpBefore);
  assert.equal(ex1.heroFlowBefore, heroFlowBefore);
  assert.equal(ex1.heroFlowAfter, Math.floor(game.g.p.flow));
  assert.equal(ex1.rivalHpBefore, rivalHpBefore);
  assert.equal(ex1.rivalMove, rivalMove);

  // Replay control is now visible and enabled with accurate ARIA state.
  assert.equal(nodes["duel-replay-open"].hidden, false);
  assert.equal(nodes["duel-replay-open"].disabled, false);
  assert.equal(nodes["duel-replay-open"].textContent, "Replay last turn");
  assert.equal(nodes["duel-replay-open"].getAttribute("aria-expanded"), "false");

  // Snapshot before starting Replay -> playing & skipping must NOT mutate ANY duel state.
  const before = duelSnapshot(game);
  nodes["duel-replay-open"].onclick();
  assert.equal(nodes["duel-replay-strip"].hidden, false);
  assert.equal(nodes["duel-replay-open"].getAttribute("aria-expanded"), "true");
  assert.equal(nodes["duel-replay-strip"].dataset.reducedMotion, "true");
  const textsEn = readStepTexts(nodes);
  assert.equal(textsEn.length, 4);
  assert.match(textsEn[0], /Guard/);
  assert.ok(textsEn[1].includes(rivalMove));
  assert.ok(textsEn[2].includes(formatSignedDelta(ex1.heroHpDelta)));
  assert.ok(textsEn[3].includes(formatSignedDelta(ex1.heroFlowDelta)));
  assert.deepEqual(duelSnapshot(game), before);

  // Switching to Japanese keeps all replay labels & steps 100% leak-free.
  game.setSetting("language", "ja");
  const textsJa = readStepTexts(nodes);
  for (const line of [
    nodes["duel-replay-open"].textContent,
    nodes["duel-replay-title"].textContent,
    nodes["duel-replay-skip"].textContent,
    ...textsJa,
  ]) {
    assert.doesNotMatch(line, /[A-Za-z]{3,}/, `JA replay leaked English: ${line}`);
  }
  game.setSetting("language", "en");

  // One-tap Skip closes strip immediately without mutating game state.
  nodes["duel-replay-skip"].onclick();
  assert.equal(nodes["duel-replay-strip"].hidden, true);
  assert.equal(nodes["duel-replay-open"].getAttribute("aria-expanded"), "false");
  assert.deepEqual(duelSnapshot(game), before);

  // Clicking the strip itself also skips with one tap; Escape skips without pausing the duel.
  nodes["duel-replay-open"].onclick();
  assert.equal(nodes["duel-replay-strip"].hidden, false);
  nodes["duel-replay-strip"].onclick();
  assert.equal(nodes["duel-replay-strip"].hidden, true);

  nodes["duel-replay-open"].onclick();
  assert.equal(nodes["duel-replay-strip"].hidden, false);
  assert.equal(doc.fireKey("Escape"), true);
  assert.equal(nodes["duel-replay-strip"].hidden, true);
  assert.equal(game.mode, "playing", "Escape during replay skips replay without pausing");
  assert.deepEqual(duelSnapshot(game), before);

  // Resolving Turn 2 (Strike) updates lastExchange to Turn 2's values cleanly.
  assert.equal(game.combat.act("attack"), true);
  assert.equal(game.g.duel.lastExchange.heroCard, "Strike");
  assert.equal(game.g.duel.lastExchange.turn, 2);

  // Act unlocks & campaign state untouched.
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), actsBefore);
  assert.equal(campaignActUnlocked(game.profile, "bamboo-crossing"), false);
  duel.dispose();
});

test("issue #222: timed motion replay advances through all 4 steps and auto-completes strictly under 3 seconds", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { game, duel, nodes } = mountDuel("en", { reducedMotion: false });
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);
  assert.equal(game.combat.act("guard"), true);
  const before = duelSnapshot(game);

  assert.equal(duel.startReplay(), true);
  assert.equal(nodes["duel-replay-strip"].hidden, false);
  assert.equal(nodes["duel-replay-strip"].dataset.reducedMotion, "false");
  assert.equal(nodes["duel-replay-strip"].dataset.step, "1");
  assert.equal(nodes["duel-replay-progress"].textContent, "1/4");
  assert.equal(nodes["duel-replay-steps"].children[0].dataset.state, "active");
  assert.equal(nodes["duel-replay-steps"].children[1].dataset.state, "upcoming");

  // Step 1 -> Step 2 (650ms)
  t.mock.timers.tick(REPLAY_STEP_MS);
  assert.equal(nodes["duel-replay-strip"].dataset.step, "2");
  assert.equal(nodes["duel-replay-progress"].textContent, "2/4");
  assert.equal(nodes["duel-replay-steps"].children[0].dataset.state, "done");
  assert.equal(nodes["duel-replay-steps"].children[1].dataset.state, "active");

  // Step 2 -> Step 3 (1300ms)
  t.mock.timers.tick(REPLAY_STEP_MS);
  assert.equal(nodes["duel-replay-strip"].dataset.step, "3");
  assert.equal(nodes["duel-replay-progress"].textContent, "3/4");

  // Step 3 -> Step 4 (1950ms)
  t.mock.timers.tick(REPLAY_STEP_MS);
  assert.equal(nodes["duel-replay-strip"].dataset.step, "4");
  assert.equal(nodes["duel-replay-progress"].textContent, "4/4");
  assert.equal(nodes["duel-replay-strip"].hidden, false);

  // Auto-completes at 4 * 650ms = 2600ms (< 3000ms) with zero state mutation.
  t.mock.timers.tick(REPLAY_STEP_MS);
  assert.equal(nodes["duel-replay-strip"].hidden, true);
  assert.equal(nodes["duel-replay-open"].getAttribute("aria-expanded"), "false");
  assert.deepEqual(duelSnapshot(game), before);

  // Toggling reducedMotion while timed replay is active cleanly cancels the timer and hides strip.
  assert.equal(duel.startReplay(), true);
  assert.equal(nodes["duel-replay-strip"].hidden, false);
  game.setSetting("reducedMotion", true);
  assert.equal(nodes["duel-replay-strip"].hidden, true);
  assert.deepEqual(duelSnapshot(game), before);

  // Pausing while replay is active cancels replay cleanly.
  assert.equal(duel.startReplay(), true);
  assert.equal(nodes["duel-replay-strip"].hidden, false);
  game.pause();
  assert.equal(nodes["duel-replay-strip"].hidden, true);
  game.resume();
  assert.equal(nodes["duel-replay-strip"].hidden, true);
  duel.dispose();
});

test("issue #222: tea, technique-stun, hero-stunned, and rival-defeated turns record accurate exchanges before duel:won fires", () => {
  const { game, duel, nodes } = mountDuel("en", { reducedMotion: true });
  game.start("lu-zhishen", "quickplay", "jade-gate", quickParty("lu-zhishen"));
  assert.equal(game.beginDuel(0), true);

  // 1. Healing tea records exact positive HP recovery delta.
  game.g.p.hp = 50;
  game.g.enemies[0].pattern = ["guard"];
  game.g.enemies[0].move = 0;
  assert.equal(game.combat.act("tea"), true);
  assert.equal(game.g.duel.lastExchange.heroCard, "Healing tea");
  assert.equal(game.g.duel.lastExchange.heroHpDelta, 30);
  assert.equal(game.g.duel.lastExchange.rivalOutcome, "guarded");

  // 2. Lu Zhishen's Mountain Bell stuns the rival and records exact Flow spend + stunned outcome.
  game.g.p.flow = 80;
  assert.equal(game.combat.act("technique"), true);
  assert.equal(game.g.duel.lastExchange.heroCard, game.g.p.skill);
  assert.equal(game.g.duel.lastExchange.rivalOutcome, "stunned");
  assert.equal(game.g.duel.lastExchange.rivalMove, null);
  assert.ok(game.g.duel.lastExchange.heroFlowDelta < 0);

  // 3. Stunned hero turn records heroCard "Stunned".
  game.g.duel.status.hero.stunned = true;
  assert.equal(game.combat.act("attack"), true);
  assert.equal(game.g.duel.lastExchange.heroCard, "Stunned");

  // 4. Rival defeated records lastExchange BEFORE duel:won listeners fire, and new duel resets it to null.
  let seenOnWon = null;
  const off = game.bus.on("duel:won", () => { seenOnWon = game.g.duel.lastExchange; });
  game.g.enemies[0].hp = 1;
  assert.equal(game.combat.act("attack"), true);
  off();
  assert.ok(seenOnWon, "lastExchange must already be recorded when duel:won fires");
  assert.equal(seenOnWon.rivalOutcome, "defeated");
  assert.equal(seenOnWon.rivalHpAfter, 0);

  if (game.g.duel?.result?.pending) game.acknowledgeFirstDuelResult();
  assert.equal(game.beginDuel(0), true);
  assert.equal(game.g.duel.lastExchange, null);
  assert.equal(nodes["duel-replay-open"].hidden, true);

  // Guardrail: data-action verbs unchanged, no #74 assist control added.
  assert.deepEqual(
    [...html.matchAll(/data-action="([^"]+)"/g)].map((m) => m[1]),
    ["attack", "guard", "technique", "tea", "signature", "burst", "parry", "ultimate", "aerial", "awaken", "breaker", "mirage"],
  );
  duel.dispose();
});
