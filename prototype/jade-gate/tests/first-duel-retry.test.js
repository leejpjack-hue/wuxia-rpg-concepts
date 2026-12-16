import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTS } from "../src/content/campaign.js";
import { campaignActUnlocked } from "../src/domain/unlocks.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { GameSession } from "../src/domain/session.js";
import { SaveStore } from "../src/platform/save-store.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { FirstRunTutor } from "../src/presentation/first-run-tutor.js";
import { GameView } from "../src/presentation/view.js";
import { memoryStorage, quickParty } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function mountUi(storage = memoryStorage(), language = "en") {
  const game = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  game.setSetting("language", language);
  const nodes = new Map();
  const element = () => {
    const classes = new Set();
    return {
      children: [], textContent: "", hidden: false, disabled: false, open: true, dataset: {}, className: "",
      style: { setProperty() {} },
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        toggle(c, on) { if (on === undefined) classes.has(c) ? classes.delete(c) : classes.add(c); else on ? classes.add(c) : classes.delete(c); },
        contains(c) { return classes.has(c); },
      },
      setAttribute() {}, getAttribute() { return null; }, addEventListener() {},
      replaceChildren() {}, appendChild(child) { this.children.push(child); },
      querySelector() { return element(); }, querySelectorAll() { return []; },
      focus() {}, scrollIntoView() {},
      set innerHTML(value) { this.children = []; },
    };
  };
  const document = {
    getElementById: (id) => nodes.get(id) || null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    createElement: element,
    documentElement: {},
    body: element(),
  };
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(match[1], element());
  const view = new GameView(game, document);
  view.setReady(true);
  const duel = new DuelView(game, document);
  const tutor = new FirstRunTutor(game, document);
  return { game, storage, nodes: Object.fromEntries(nodes), view, duel, tutor };
}

test("issue #166: first-duel loss in Campaign offers an obvious retry that restarts that duel without unlocking a new act", () => {
  const { game, storage, nodes } = mountUi(memoryStorage(), "en");
  const actsBefore = ACTS.map((act) => [act.id, act.available]);
  const completedBefore = [...game.profile.completedActs];
  const heroesBefore = [...game.profile.unlockedHeroes];

  game.start("zhao-yun", "campaign", "jade-gate");
  while (game.mode === "dialogue") game.advanceDialogue(true);
  assert.equal(game.mode, "exploring");
  assert.equal(game.profile.checkpoint.stage, "combat");

  const meleeIdx = game.g.roam.field.findIndex((rival) => !rival.ranged);
  assert.ok(meleeIdx >= 0);
  const firstKind = game.g.roam.field[meleeIdx].kind;
  assert.equal(game.beginDuel(meleeIdx), true);
  assert.equal(game.g.duel.firstDuel, true);
  assert.equal(campaignActUnlocked(game.profile, "bamboo-crossing"), false);

  // Force defeat on the opening duel.
  game.g.p.hp = 1;
  assert.equal(game.combat.act("attack"), true);
  assert.equal(game.mode, "playing");
  assert.equal(nodes["duel-result"].hidden, false);
  assert.equal(nodes["duel-result-retry"].hidden, false);
  assert.equal(nodes["duel-result-retry"].disabled, false);
  assert.equal(nodes["duel-result-retry"].textContent, "Retry this duel");

  // Japanese localization stays leak-free.
  game.setSetting("language", "ja");
  assert.equal(nodes["duel-result-retry"].textContent, "この決闘にもう一度挑む");
  assert.doesNotMatch(nodes["duel-result-retry"].textContent, /[A-Za-z]/);
  game.setSetting("language", "en");

  // Taking the direct Retry button restarts that exact first duel cleanly at Round 1.
  nodes["duel-result-retry"].onclick();
  assert.equal(game.mode, "playing");
  assert.equal(nodes["duel-result"].hidden, true);
  assert.equal(nodes["duel-result-retry"].hidden, true);
  assert.equal(nodes["duel-actions"].hidden, false);
  assert.equal(game.g.actId, "jade-gate");
  assert.equal(game.g.encounterIndex, 0);
  assert.equal(game.g.turns, 0);
  assert.equal(game.g.p.hp, game.g.p.maxHp);
  assert.equal(game.g.enemies[0].kind, firstKind);
  assert.equal(game.g.enemies[0].hp, game.g.enemies[0].maxHp);
  assert.equal(game.g.duel.round, 1);
  assert.equal(game.g.duel.tea, 1);
  assert.equal(game.g.duel.firstDuel, true);

  // Act unlocks & progression remain completely unchanged.
  assert.deepEqual(game.profile.completedActs, completedBefore);
  assert.deepEqual(game.profile.unlockedHeroes, heroesBefore);
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), actsBefore);
  assert.equal(campaignActUnlocked(game.profile, "bamboo-crossing"), false);
  assert.equal(game.profile.wallet, 0);

  // Continue/save honesty (#155): after taking a turn inside the retried duel, reload restores
  // the encounter boundary ("exploring"), NOT a mid-turn snapshot.
  assert.equal(game.combat.act("attack"), true);
  assert.ok(game.g.turns >= 1);
  const reloaded = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  assert.equal(reloaded.profile.checkpoint.stage, "combat");
  assert.equal(reloaded.continueCheckpoint(), true);
  assert.equal(reloaded.mode, "exploring");
  assert.equal(reloaded.g.actId, "jade-gate");
  assert.equal(reloaded.g.p.hp, reloaded.g.p.maxHp);
  assert.equal(reloaded.g.turns, 0);
  assert.equal(campaignActUnlocked(reloaded.profile, "bamboo-crossing"), false);
});

test("issue #166: continuing to the defeat screen after a first-duel loss also highlights Retry this duel and preserves Quick Play party", () => {
  const { game, nodes } = mountUi(memoryStorage(), "en");
  const party = quickParty("zhao-yun", "hu-sanniang", "lu-zhishen");
  const completedBefore = [...game.profile.completedActs];

  game.start("zhao-yun", "quickplay", "jade-gate", party);
  assert.equal(game.beginDuel(0), true);
  const firstKind = game.g.enemies[0].kind;

  game.g.p.hp = 1;
  assert.equal(game.combat.act("attack"), true);
  nodes["duel-result-continue"].onclick();
  assert.equal(game.mode, "defeat");
  assert.equal(nodes.overlay.hidden, false);
  assert.equal(nodes["modal-kicker"].textContent, "EVERY LEGEND BEGINS AGAIN");
  assert.equal(nodes["modal-title"].textContent, "Rise, and try again.");
  assert.match(nodes["modal-copy"].textContent, /no new act is unlocked/i);

  const actions = nodes["modal-actions"].children;
  assert.equal(actions[0].textContent, "Retry this duel");
  assert.equal(actions[0].classList.contains("primary"), true);
  assert.equal(actions[1].textContent, "Walk the path again");
  assert.equal(actions[1].classList.contains("primary"), false);
  assert.equal(actions[2].textContent, "Choose another hero");

  // Trigger Retry from the defeat screen.
  actions[0].onclick();
  assert.equal(game.mode, "playing");
  assert.equal(nodes.overlay.hidden, true);
  assert.equal(nodes.play.hidden, false);
  assert.equal(game.g.p.hp, game.g.p.maxHp);
  assert.equal(game.g.enemies[0].kind, firstKind);
  assert.equal(game.g.enemies[0].hp, game.g.enemies[0].maxHp);
  assert.deepEqual(game.g.party, party);
  assert.deepEqual(game.profile.completedActs, completedBefore);
  assert.equal(game.profile.checkpoint, null);
  assert.equal(game.profile.wallet, 0);
});

test("issue #166: first-duel win hides retry and later-encounter loss does not show first-duel retry", () => {
  const { game, nodes } = mountUi(memoryStorage(), "en");
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);

  // Winning the first duel hides the retry button.
  game.g.enemies[0].hp = 1;
  assert.equal(game.combat.act("attack"), true);
  assert.equal(nodes["duel-result"].hidden, false);
  assert.equal(nodes["duel-result-retry"].hidden, true);
  assert.equal(game.canRetryFirstDuel(), false);
  assert.equal(game.retryFirstDuel(), false);

  nodes["duel-result-continue"].onclick();
  assert.equal(game.mode, "exploring");

  // Losing the second duel goes straight to standard defeat (no first-duel retry hijack).
  assert.equal(game.beginDuel(0), true);
  assert.equal(game.g.duel.firstDuel, false);
  game.g.p.hp = 1;
  assert.equal(game.combat.act("attack"), true);
  assert.equal(game.mode, "defeat");
  assert.equal(game.canRetryFirstDuel(), false);
  assert.equal(game.retryFirstDuel(), false);
  assert.equal(nodes["modal-actions"].children[0].textContent, "Walk the path again");
});
