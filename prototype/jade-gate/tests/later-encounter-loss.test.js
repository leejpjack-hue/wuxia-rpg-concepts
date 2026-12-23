import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTS } from "../src/content/campaign.js";
import { campaignActUnlocked } from "../src/domain/unlocks.js";
import { defeatSummaryModel, defeatReasonFor, FALLBACK_DEFEAT_REASON } from "../src/domain/defeat-summary.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { GameSession } from "../src/domain/session.js";
import { SaveStore } from "../src/platform/save-store.js";
import { GameView } from "../src/presentation/view.js";
import { translate } from "../src/locales/i18n.js";
import { memoryStorage, quickParty } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function mountView(storage = memoryStorage(), language = "en") {
  const game = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  if (language !== game.profile.settings.language) game.setSetting("language", language);
  const nodes = new Map();
  const element = () => {
    const classes = new Set();
    return {
      children: [], textContent: "", hidden: false, disabled: false, inert: false, open: false, dataset: {}, className: "",
      style: { setProperty() {} },
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        toggle(c, on) { if (on === undefined) classes.has(c) ? classes.delete(c) : classes.add(c); else on ? classes.add(c) : classes.delete(c); },
        contains(c) { return classes.has(c); },
      },
      setAttribute() {}, getAttribute() { return null; }, addEventListener() {}, removeEventListener() {},
      replaceChildren() {}, appendChild(child) { this.children.push(child); }, remove() {},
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
  return { game, storage, view, nodes: Object.fromEntries(nodes) };
}

function readChoices(nodes) {
  return nodes.choices.children.map((c) => c.textContent);
}

test("issue #173: defeatSummaryModel uses the exact first-duel one-sentence format and ignores stale wins", () => {
  assert.equal(defeatSummaryModel(null), null);
  assert.equal(defeatReasonFor({ g: {} }), FALLBACK_DEFEAT_REASON);

  // Stale win outcome from an earlier duel must NEVER leak onto a later pass-hazard defeat.
  const staleWinSession = {
    act: { name: "The Jade Gate" },
    encounter: { title: "The Outer Gate" },
    g: {
      duel: { outcome: { opponent: "Bandit", won: true, reason: "You win: your Strike dropped Bandit." } },
      defeatReason: "You lose: an ambush arrow dropped you on the pass.",
    },
    canRetryFirstDuel: () => false,
    canRetryEncounterBoundary: () => true,
  };
  const summary = defeatSummaryModel(staleWinSession);
  assert.equal(summary.reason, "You lose: an ambush arrow dropped you on the pass.");
  assert.equal(summary.opponent, null);
  assert.equal(summary.nextAction, "retry-encounter");
  assert.match(summary.nextStep, /start of this encounter/i);
  assert.match(summary.nextStep, /no new act is unlocked/i);
  assert.doesNotMatch(`${summary.reason} ${summary.nextStep}`, /\bAssist\b|tag-in/i);
});

test("issue #173: return-session Campaign later-encounter loss shows plain first-duel 'why' and retries at encounter boundary", () => {
  const storage = memoryStorage();
  const actsBefore = ACTS.map((act) => [act.id, act.available]);

  // Session 1: clear the first encounter area and choose a discipline so checkpoint lands on a later boundary.
  const first = mountView(storage, "en");
  first.game.start("zhao-yun", "campaign", "jade-gate");
  while (first.game.mode === "dialogue") first.game.advanceDialogue(true);
  assert.equal(first.game.mode, "exploring");

  const firstIdx = first.game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  const area = first.game.g.roam.field[firstIdx].area;
  assert.equal(first.game.beginDuel(firstIdx), true);
  first.game.g.enemies[0].hp = 1;
  assert.equal(first.game.combat.act("attack"), true);
  assert.equal(first.game.acknowledgeFirstDuelResult(), true);

  // Clear remaining rivals in that opening area so we advance past encounter 1.
  let safety = 0;
  while (first.game.mode === "exploring" && safety++ < 10) {
    const idx = first.game.g.roam.field.findIndex((r) => r.area === area && !r.ranged);
    if (idx < 0) break;
    assert.equal(first.game.beginDuel(idx), true);
    first.game.g.enemies[0].hp = 1;
    assert.equal(first.game.combat.act("attack"), true);
  }
  if (first.game.mode === "upgrade") {
    first.game.chooseDiscipline("power");
  }
  assert.equal(first.game.mode, "exploring");
  const savedCheckpoint = structuredClone(first.game.profile.checkpoint);
  assert.equal(savedCheckpoint.stage, "combat");

  // Session 2 (return visit): reload, Continue, dismiss landing card, enter a later duel, and lose.
  const returned = mountView(storage, "en");
  assert.equal(returned.game.continueCheckpoint(), true);
  assert.equal(returned.game.dismissContinueLanding(), true);
  assert.equal(returned.game.mode, "exploring");

  const laterIdx = returned.game.g.roam.field.findIndex((r) => !r.ranged);
  assert.ok(laterIdx >= 0);
  assert.equal(returned.game.beginDuel(laterIdx), true);
  assert.equal(returned.game.g.duel.firstDuel, false);
  const rivalName = returned.game.g.enemies[0].name;
  const moveName = returned.game.combat.intent().name;

  // Spend a turn and lose on the enemy reply.
  returned.game.g.p.hp = 1;
  assert.equal(returned.game.combat.act("attack"), true);
  assert.equal(returned.game.mode, "defeat");
  assert.equal(returned.game.canRetryFirstDuel(), false);
  assert.equal(returned.game.canRetryEncounterBoundary(), true);

  // Plain-language one-sentence reason in exact first-duel format + encounter-boundary next step.
  const expectedReason = `You lose: ${rivalName}'s ${moveName} dropped you.`;
  const summary = returned.game.defeatSummary();
  assert.equal(summary.reason, expectedReason);
  assert.equal(expectedReason.match(/\./g).length, 1);
  assert.equal(returned.nodes["modal-kicker"].textContent, "EVERY LEGEND BEGINS AGAIN");
  assert.equal(returned.nodes["modal-title"].textContent, "Rise, and try again.");
  assert.ok(
    returned.nodes["modal-copy"].textContent.startsWith(expectedReason),
    `defeat modal must lead with plain reason, got: ${returned.nodes["modal-copy"].textContent}`,
  );
  assert.match(returned.nodes["modal-copy"].textContent, /start of this encounter/i);
  assert.match(returned.nodes["modal-copy"].textContent, /no new act is unlocked/i);
  assert.doesNotMatch(returned.nodes["modal-copy"].textContent, /\bAssist\b|tag-in/i);

  // Japanese localization stays 100% leak-free on the later defeat screen.
  returned.game.setSetting("language", "ja");
  const jaCopy = returned.nodes["modal-copy"].textContent;
  const jaChoices = readChoices(returned.nodes);
  const jaActions = returned.nodes["modal-actions"].children.map((b) => b.textContent);
  for (const line of [returned.nodes["modal-kicker"].textContent, returned.nodes["modal-title"].textContent, jaCopy, ...jaChoices, ...jaActions]) {
    assert.doesNotMatch(line, /[A-Za-z]{3,}/, `JA later defeat leaked English: ${line}`);
  }
  assert.ok(jaCopy.startsWith(translate(expectedReason, "ja")));
  assert.equal(jaActions[0], "この戦場から再挑戦");
  returned.game.setSetting("language", "en");

  // Primary action is Retry this encounter (returns cleanly to encounter boundary, NOT mid-turn).
  const actions = returned.nodes["modal-actions"].children;
  assert.equal(actions[0].textContent, "Retry this encounter");
  assert.equal(actions[0].classList.contains("primary"), true);
  assert.equal(actions[1].textContent, "Walk the path again");
  assert.equal(actions[2].textContent, "Choose another hero");

  // Recap also saved the exact loss reason for return-visit review.
  assert.equal(returned.game.profile.lastDuelRecap.won, false);
  assert.equal(returned.game.profile.lastDuelRecap.reason, expectedReason);

  // Clicking Retry this encounter restores the saved encounter boundary (exploring, NOT mid-duel).
  actions[0].onclick();
  assert.equal(returned.game.mode, "exploring");
  assert.equal(returned.game.continueLanding, false);
  assert.equal(returned.game.g.p.hp, savedCheckpoint.player.hp);
  assert.equal(returned.game.g.turns, savedCheckpoint.turns);
  assert.equal(returned.game.g.actId, "jade-gate");
  assert.equal(campaignActUnlocked(returned.game.profile, "bamboo-crossing"), false);
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), actsBefore);

  // Reloading after a later defeat still preserves the same encounter-boundary checkpoint.
  const reloaded = mountView(storage, "en");
  assert.equal(reloaded.game.profile.checkpoint.stage, "combat");
  assert.equal(reloaded.game.continueCheckpoint(), true);
  assert.equal(reloaded.game.mode, "exploring");
  assert.equal(reloaded.game.g.turns, savedCheckpoint.turns);
});

test("issue #173: later-encounter bleed loss and pass-hazard loss both show honest one-sentence reasons", () => {
  // 1. Bleed loss on a later duel in Quick Play keeps Walk the path again at index 0.
  const qp = mountView(memoryStorage(), "en");
  const party = quickParty("zhao-yun", "hu-sanniang", "lu-zhishen");
  qp.game.start(party.lead, "quickplay", "jade-gate", party);
  assert.equal(qp.game.beginDuel(0), true);
  qp.game.g.enemies[0].hp = 1;
  assert.equal(qp.game.combat.act("attack"), true);
  assert.equal(qp.game.acknowledgeFirstDuelResult(), true);

  assert.equal(qp.game.beginDuel(0), true);
  assert.equal(qp.game.g.duel.firstDuel, false);
  qp.game.g.p.hp = 3;
  qp.game.g.duel.status.hero.bleed = { turns: 1, amount: 4, fresh: false };
  // Enemy holds guard while existing bleed ticks and finishes the hero cleanly.
  qp.game.g.enemies[0].pattern = ["guard"];
  qp.game.g.enemies[0].move = 0;
  assert.equal(qp.game.combat.act("guard"), true);
  assert.equal(qp.game.mode, "defeat");
  assert.equal(qp.game.canRetryEncounterBoundary(), false);
  assert.ok(qp.nodes["modal-copy"].textContent.startsWith("You lose: bleeding dropped you."));
  assert.match(qp.nodes["modal-copy"].textContent, /start of the pass/i);
  assert.equal(qp.nodes["modal-actions"].children[0].textContent, "Walk the path again");
  assert.equal(qp.nodes["modal-actions"].children[0].classList.contains("primary"), true);

  // 2. Pass ambush arrow defeat right after winning Duel 1 shows the arrow reason, NEVER the stale win.
  const pass = mountView(memoryStorage(), "en");
  pass.game.start("zhao-yun", "campaign", "jade-gate");
  while (pass.game.mode === "dialogue") pass.game.advanceDialogue(true);
  const meleeIdx = pass.game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(pass.game.beginDuel(meleeIdx), true);
  pass.game.g.enemies[0].hp = 1;
  assert.equal(pass.game.combat.act("attack"), true);
  assert.equal(pass.game.acknowledgeFirstDuelResult(), true);
  assert.equal(pass.game.mode, "exploring");

  pass.game.g.p.hp = 5;
  pass.game.g.roam.invulnerable = 0;
  pass.game.g.roam.shots.push({ x: pass.game.g.p.x, y: pass.game.g.p.y, vx: 0, vy: 0, damage: 12, life: 1 });
  pass.game.step(1 / 60, { dx: 0, dy: 0 });
  assert.equal(pass.game.mode, "defeat");
  assert.ok(
    pass.nodes["modal-copy"].textContent.startsWith("You lose: an ambush arrow dropped you on the pass."),
    `arrow defeat copy: ${pass.nodes["modal-copy"].textContent}`,
  );
  assert.doesNotMatch(pass.nodes["modal-copy"].textContent, /You win/i);
  // JA leak check for pass-hazard defeat.
  pass.game.setSetting("language", "ja");
  assert.doesNotMatch(pass.nodes["modal-copy"].textContent, /[A-Za-z]{3,}/);
});

test("issue #173: Act II later-encounter defeat retries at Act II boundary without unlocking Act III or adding Assist verbs", () => {
  const storage = memoryStorage();
  const run = mountView(storage, "en");
  run.game.profile.completedActs = ["jade-gate"];
  run.game.start("zhao-yun", "campaign", "bamboo-crossing");
  while (run.game.mode === "dialogue") run.game.advanceDialogue(true);
  assert.equal(run.game.mode, "exploring");
  assert.equal(run.game.g.actId, "bamboo-crossing");

  // Win Duel 1 of Act II, then lose Duel 2 of Act II.
  const idx1 = run.game.g.roam.field.findIndex((r) => !r.ranged);
  assert.equal(run.game.beginDuel(idx1), true);
  run.game.g.enemies[0].hp = 1;
  assert.equal(run.game.combat.act("attack"), true);
  if (run.game.g.duel?.result?.pending) run.game.acknowledgeFirstDuelResult();

  // If encounter 1 finished to upgrade/map, step into the next encounter; otherwise pick next rival.
  if (run.game.mode === "upgrade") run.game.chooseDiscipline("power");
  if (run.game.mode === "map") {
    const row = run.game.act.map.rows[run.game.g.map.row];
    const combatNode = row.find((n) => n.startsWith("combat:") || n.startsWith("elite:")) || row[0];
    run.game.chooseNode(combatNode);
  }
  while (run.game.mode === "dialogue") run.game.advanceDialogue(true);
  assert.equal(run.game.mode, "exploring");

  const idx2 = run.game.g.roam.field.findIndex((r) => !r.ranged);
  assert.ok(idx2 >= 0);
  assert.equal(run.game.beginDuel(idx2), true);
  const rivalName = run.game.g.enemies[0].name;
  const moveName = run.game.combat.intent().name;
  run.game.g.p.hp = 1;
  assert.equal(run.game.combat.act("attack"), true);
  assert.equal(run.game.mode, "defeat");
  assert.ok(run.nodes["modal-copy"].textContent.startsWith(`You lose: ${rivalName}'s ${moveName} dropped you.`));
  assert.equal(run.game.canRetryEncounterBoundary(), true);

  // Retry returns to Act II encounter boundary and NEVER unlocks Act III.
  assert.equal(run.game.retryEncounterBoundary(), true);
  assert.equal(run.game.mode, "exploring");
  assert.equal(run.game.g.actId, "bamboo-crossing");
  assert.equal(campaignActUnlocked(run.game.profile, "mount-canglan"), false);
  assert.deepEqual(run.game.profile.completedActs, ["jade-gate"]);

  // Guardrail: no Assist/tag-in duel action verbs in HTML.
  const duelActions = [...html.matchAll(/data-action="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(duelActions.some((a) => /assist|tag|follower/i.test(a)), false);
});
