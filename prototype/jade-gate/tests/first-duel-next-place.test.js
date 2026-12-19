import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTS } from "../src/content/campaign.js";
import { UPGRADES } from "../src/content/disciplines.js";
import { firstDuelWinNextStep } from "../src/domain/first-win-next.js";
import { campaignActUnlocked } from "../src/domain/unlocks.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { GameSession } from "../src/domain/session.js";
import { SaveStore } from "../src/platform/save-store.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { RoamView } from "../src/presentation/roam-view.js";
import { FirstRunTutor } from "../src/presentation/first-run-tutor.js";
import { GameView } from "../src/presentation/view.js";
import { memoryStorage, quickParty } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function mountAll(storage = memoryStorage(), language = "en") {
  const game = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  game.setSetting("language", language);
  const nodes = new Map();
  const element = () => {
    const classes = new Set();
    return {
      children: [], textContent: "", hidden: false, disabled: false, open: false, dataset: {}, className: "",
      width: 440, height: 160,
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
      closest() { return null; },
      getContext() { return null; },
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
    hidden: false,
  };
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(match[1], element());
  const view = new GameView(game, document);
  view.setReady(true);
  const roam = new RoamView(game, document);
  const duel = new DuelView(game, document);
  const tutor = new FirstRunTutor(game, document);
  return { game, storage, nodes: Object.fromEntries(nodes), view, roam, duel, tutor };
}

test("issue #168: after winning the first duel in Campaign, the win card and pass signpost point clearly to the next place without unlocking Act II", () => {
  const { game, nodes } = mountAll(memoryStorage(), "en");
  const actsBefore = ACTS.map((act) => [act.id, act.available]);
  // Works even when the player skipped the first-run tutor.
  game.setSetting("tutorSkipped", true);
  game.start("zhao-yun", "campaign", "jade-gate");
  while (game.mode === "dialogue") game.advanceDialogue(true);
  assert.equal(game.mode, "exploring");
  assert.equal(nodes["first-win-next"].hidden, true);
  assert.equal(campaignActUnlocked(game.profile, "bamboo-crossing"), false);

  const meleeIdx = game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.ok(meleeIdx >= 0);
  assert.equal(game.beginDuel(meleeIdx), true);
  assert.equal(game.g.duel.firstDuel, true);
  const defeatedName = game.g.enemies[0].name;

  // Win the first duel.
  game.g.enemies[0].hp = 1;
  assert.equal(game.combat.act("attack"), true);
  assert.equal(game.mode, "playing");

  // #165 one-sentence win line stays intact.
  assert.equal(nodes["duel-result-line"].textContent, `You win: your Strike dropped ${defeatedName}.`);
  // #168 plain-language next-place pointer and destination-labelled primary CTA.
  const winStep = firstDuelWinNextStep(game);
  assert.equal(nodes["duel-result-next"].hidden, false);
  assert.match(nodes["duel-result-next"].textContent, /Next: return to The Jade Gate/);
  assert.match(nodes["duel-result-next"].textContent, /Break the vanguard/);
  assert.equal(nodes["duel-result-continue"].textContent, "Return to the pass");
  assert.equal(nodes["duel-result-continue"].classList.contains("primary"), true);
  assert.equal(nodes["duel-result-retry"].hidden, true);

  // Switch to Japanese on the win card: zero English leaks.
  game.setSetting("language", "ja");
  assert.doesNotMatch(nodes["duel-result-next"].textContent, /[A-Za-z]{3,}/);
  assert.equal(nodes["duel-result-continue"].textContent, "峠へ戻る");
  game.setSetting("language", "en");

  // Click through to the pass: the signpost stays visible & actionable on #roam.
  nodes["duel-result-continue"].onclick();
  assert.equal(game.mode, "exploring");
  if (winStep?.targetName) {
    assert.ok(
      game.g.roam.field.some((r) => r.name === winStep.targetName),
      `predicted target "${winStep.targetName}" must still be alive on the pass after Continue`,
    );
  }
  assert.equal(nodes["duel-result"].hidden, true);
  assert.equal(nodes["first-win-next"].hidden, false);
  assert.equal(nodes["tutor-move"].hidden, true);
  assert.equal(nodes["first-win-next-heading"].textContent, "Break the vanguard");
  assert.match(nodes["first-win-next-copy"].textContent, /The Jade Gate/);
  assert.match(nodes["first-win-next-copy"].textContent, /route map/i);
  assert.equal(nodes["first-win-next-goal"].hidden, false);
  assert.match(nodes["first-win-next-goal"].textContent, /The Ashen Warden.*Tea House/);
  assert.equal(nodes["first-win-open-map"].hidden, false);

  // Japanese pass signpost also stays 100% leak-free.
  game.setSetting("language", "ja");
  for (const id of ["first-win-next-heading", "first-win-next-copy", "first-win-next-goal", "first-win-open-map", "first-win-next-done"]) {
    assert.ok(nodes[id].textContent.length > 0, `${id} should be populated in ja`);
    assert.doesNotMatch(nodes[id].textContent, /[A-Za-z]{3,}/, `${id} leaked English: ${nodes[id].textContent}`);
  }
  game.setSetting("language", "en");

  // Clicking "Open route map" opens the already-shipped route map disclosure and updates location text.
  assert.equal(nodes["roam-menu"].open, false);
  assert.equal(nodes["roam-route-details"].open, false);
  nodes["first-win-open-map"].onclick();
  assert.equal(nodes["roam-menu"].open, true);
  assert.equal(nodes["roam-route-details"].open, true);
  assert.ok(nodes["roam-map-location"].textContent.length > 0);

  // Clicking "Got it" dismisses the signpost cleanly.
  nodes["first-win-next-done"].onclick();
  assert.equal(nodes["first-win-next"].hidden, true);

  // No new Act unlocked and no party mechanics added.
  assert.deepEqual(game.profile.completedActs, []);
  assert.equal(campaignActUnlocked(game.profile, "bamboo-crossing"), false);
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), actsBefore);
  assert.equal(game.g.party?.followers?.length || 0, 0);
});

test("issue #168: entering the second duel automatically clears the first-win pass signpost", () => {
  const { game, nodes } = mountAll(memoryStorage(), "en");
  game.start("zhao-yun", "campaign", "jade-gate");
  while (game.mode === "dialogue") game.advanceDialogue(true);

  const firstIdx = game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(game.beginDuel(firstIdx), true);
  game.g.enemies[0].hp = 1;
  assert.equal(game.combat.act("attack"), true);
  nodes["duel-result-continue"].onclick();
  assert.equal(nodes["first-win-next"].hidden, false);
  // First-run move tutor does not stack on top of the post-first-win signpost.
  assert.equal(nodes["tutor-move"].hidden, true);

  const secondIdx = game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(game.beginDuel(secondIdx), true);
  assert.equal(game.g.firstWinGuide, false);
  game.g.enemies[0].hp = 1;
  assert.equal(game.combat.act("attack"), true);
  if (game.mode === "upgrade") game.chooseDiscipline(UPGRADES[0].id);
  assert.equal(game.mode, "exploring");
  assert.equal(nodes["first-win-next"].hidden, true);
});

test("issue #168: first-duel win predicts discipline choice and Tea House accurately when those are the immediate next screen", () => {
  // 1) Clearing a single-rival encounter points to Choose a discipline.
  const disc = mountAll(memoryStorage(), "en");
  disc.game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  disc.game.g.roam.field.splice(1);
  assert.equal(disc.game.beginDuel(0), true);
  disc.game.g.enemies[0].hp = 1;
  assert.equal(disc.game.combat.act("attack"), true);
  assert.equal(disc.nodes["duel-result-next"].hidden, false);
  assert.match(disc.nodes["duel-result-next"].textContent, /pick a discipline/i);
  assert.equal(disc.nodes["duel-result-continue"].textContent, "Choose a discipline");
  disc.nodes["duel-result-continue"].onclick();
  assert.equal(disc.game.mode, "upgrade");

  // 2) Predicting the Tea House when the opening duel fells the Act boss (domain + JA translation).
  const boss = mountAll(memoryStorage(), "en");
  boss.game.start("zhao-yun", "campaign", "jade-gate");
  while (boss.game.mode === "dialogue") boss.game.advanceDialogue(true);
  const bossIdx = boss.game.g.roam.field.findIndex((r) => r.kind === "warden");
  assert.ok(bossIdx >= 0);
  boss.game.g.openField.intros = { warden: true };
  assert.equal(boss.game.beginDuel(bossIdx), true);
  boss.game.g.duel.firstDuel = true;
  boss.game.g.enemies[0].hp = 1;
  assert.equal(boss.game.combat.act("attack"), true);
  assert.equal(firstDuelWinNextStep(boss.game).kind, "tea-house");
  assert.match(boss.nodes["duel-result-next"].textContent, /Tea House/);
  assert.equal(boss.nodes["duel-result-continue"].textContent, "Continue to the Tea House");
  boss.game.setSetting("language", "ja");
  assert.equal(boss.nodes["duel-result-continue"].textContent, "草庵茶肆へ進む");
  assert.doesNotMatch(boss.nodes["duel-result-next"].textContent, /[A-Za-z]{3,}/);
  boss.game.setSetting("language", "en");
  boss.nodes["duel-result-continue"].onclick();
  while (boss.game.mode === "dialogue") boss.game.advanceDialogue(true);
  assert.equal(boss.game.mode, "waystation");
});

test("issue #168: first-duel loss keeps next-place guidance hidden and Quick Play stays honest about Tea House", () => {
  const loss = mountAll(memoryStorage(), "en");
  loss.game.start("zhao-yun", "campaign", "jade-gate");
  while (loss.game.mode === "dialogue") loss.game.advanceDialogue(true);
  const idx = loss.game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(loss.game.beginDuel(idx), true);
  loss.game.g.p.hp = 1;
  assert.equal(loss.game.combat.act("attack"), true);
  assert.equal(loss.nodes["duel-result-next"].hidden, true);
  assert.equal(loss.nodes["duel-result-retry"].hidden, false);
  assert.equal(loss.nodes["duel-result-continue"].textContent, "Continue");
  assert.equal(loss.nodes["duel-result-continue"].classList.contains("primary"), false);

  const qp = mountAll(memoryStorage(), "en");
  qp.game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(qp.game.beginDuel(0), true);
  qp.game.g.enemies[0].hp = 1;
  assert.equal(qp.game.combat.act("attack"), true);
  qp.nodes["duel-result-continue"].onclick();
  assert.equal(qp.game.mode, "exploring");
  assert.equal(qp.nodes["first-win-next"].hidden, false);
  assert.equal(qp.nodes["first-win-next-goal"].hidden, true);
});
