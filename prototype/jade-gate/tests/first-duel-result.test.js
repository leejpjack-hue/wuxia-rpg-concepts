import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTS } from "../src/content/campaign.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { FirstRunTutor } from "../src/presentation/first-run-tutor.js";
import { GameView } from "../src/presentation/view.js";
import { translate } from "../src/locales/i18n.js";
import { session, quickParty } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("a first-duel win states the finishing blow in one sentence, then returns to the pass", () => {
  const { game, nodes } = playFirstDuel();
  const rival = game.g.enemies[0].name;
  const acts = ACTS.map((act) => [act.id, act.available]);
  const party = structuredClone(game.g.party);
  const completed = game.profile.completedActs.slice();
  game.g.enemies[0].hp = 1;

  assert.equal(game.combat.act("attack"), true);

  const sentence = shownSentence(nodes);
  assert.equal(sentence, `You win: your Strike dropped ${rival}.`);
  assert.equal(sentence.match(/\./g).length, 1);
  assert.notEqual(sentence, game.g.duel.log[0]);
  assert.ok(game.g.duel.log.length > 1);
  assert.equal(game.mode, "playing");
  assert.equal(nodes.play.hidden, false);
  assert.equal(nodes.roam.hidden, true);
  assert.equal(nodes.overlay.hidden, true);
  assert.equal(nodes["duel-result"].hidden, false);
  assert.equal(nodes["duel-actions"].hidden, true);
  assert.equal(nodes["tutor-duel"].hidden, true);
  assert.equal(nodes["battle-journal"].open, false);
  assert.deepEqual(game.g.party, party);
  assert.deepEqual(game.profile.completedActs, completed);
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), acts);

  game.setSetting("language", "ja");
  const ja = nodes["duel-result-line"].textContent;
  assert.equal(ja, translate(sentence, "ja"));
  assert.match(ja, /勝利した。/);
  assert.equal(ja.match(/。/g).length, 1);
  assert.doesNotMatch(ja, /You win|Strike|dropped/);
  game.setSetting("language", "en");

  nodes["duel-result-continue"].onclick();
  assert.equal(game.mode, "exploring");
  assert.equal(nodes.play.hidden, true);
  assert.equal(nodes.roam.hidden, false);
  assert.equal(nodes.overlay.hidden, true);
  assert.equal(nodes["duel-result"].hidden, true);
  assert.deepEqual(game.g.party, party);
  assert.deepEqual(game.profile.completedActs, completed);

  assert.equal(game.beginDuel(0), true);
  game.g.enemies[0].hp = 1;
  assert.equal(game.g.duel.firstDuel, false);
  assert.equal(game.combat.act("attack"), true);
  assert.notEqual(game.mode, "playing");
  assert.equal(game.g.duel.result, undefined);
  assert.equal(nodes.play.hidden, true);
  assert.equal(nodes["duel-result"].hidden, true);
});

test("a first-duel loss states the killing reply in one sentence, before the defeat screen", () => {
  const { game, nodes } = playFirstDuel();
  const rival = game.g.enemies[0].name;
  const move = game.combat.intent().name;
  const acts = ACTS.map((act) => [act.id, act.available]);
  const completed = game.profile.completedActs.slice();
  game.g.p.hp = 1;

  assert.equal(game.combat.act("attack"), true);

  const sentence = shownSentence(nodes);
  assert.equal(sentence, `You lose: ${rival}'s ${move} dropped you.`);
  assert.equal(sentence.match(/\./g).length, 1);
  assert.notEqual(sentence, game.g.duel.log[0]);
  assert.equal(game.mode, "playing");
  assert.equal(nodes.play.hidden, false);
  assert.equal(nodes.overlay.hidden, true);
  assert.equal(nodes["duel-result"].hidden, false);
  assert.equal(nodes["modal-title"].textContent, "");

  game.setSetting("language", "ja");
  const ja = nodes["duel-result-line"].textContent;
  assert.equal(ja, translate(sentence, "ja"));
  assert.match(ja, /敗れた。/);
  assert.doesNotMatch(ja, /You lose|dropped/);
  game.setSetting("language", "en");

  nodes["duel-result-continue"].onclick();
  assert.equal(game.mode, "defeat");
  assert.equal(nodes.play.hidden, true);
  assert.equal(nodes.overlay.hidden, false);
  assert.equal(nodes["modal-kicker"].textContent, "EVERY LEGEND BEGINS AGAIN");
  assert.equal(nodes["modal-title"].textContent, "Rise, and try again.");
  assert.deepEqual(game.profile.completedActs, completed);
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), acts);
});

test("a lingering wound is the reason when it, not the strike, ends the first duel", () => {
  const game = session();
  game.setSetting("language", "en");
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);
  const rival = game.g.enemies[0].name;
  game.g.enemies[0].hp = 4;
  game.g.duel.status.enemy.bleed = { turns: 1, amount: 4, fresh: false };
  assert.equal(game.combat.act("guard"), true);
  assert.equal(game.g.duel.result.sentence, `You win: bleeding dropped ${rival}.`);
  assert.equal(game.g.duel.result.pending, false);
  assert.equal(game.mode, "exploring");
});

function shownSentence(nodes) {
  assert.equal(nodes["duel-result-line"].textContent, nodes["turn-status"].textContent);
  return nodes["duel-result-line"].textContent;
}

function playFirstDuel() {
  const game = session();
  game.setSetting("language", "en");
  const nodes = new Map();
  const element = () => ({
    children: [], textContent: "", hidden: false, disabled: false, open: true, dataset: {},
    style: { setProperty() {} },
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {}, getAttribute() { return null; }, addEventListener() {},
    replaceChildren() {}, appendChild(child) { this.children.push(child); },
    querySelector() { return element(); }, querySelectorAll() { return []; },
    focus() {}, scrollIntoView() {},
    set innerHTML(value) { this.children = []; },
  });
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
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);
  // Attach after the duel opens so the table is already the current screen.
  const duel = new DuelView(game, document);
  const tutor = new FirstRunTutor(game, document);
  assert.equal(game.g.duel.firstDuel, true);
  assert.equal(game.mode, "playing");
  assert.equal(nodes.get("play").hidden, false);
  assert.equal(nodes.get("roam").hidden, true);
  return { game, nodes: Object.fromEntries(nodes), view, duel, tutor };
}
