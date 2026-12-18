import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTS } from "../src/content/campaign.js";
import { campaignActUnlocked } from "../src/domain/unlocks.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { duelReferenceAvailable, FirstRunTutor } from "../src/presentation/first-run-tutor.js";
import { GameView } from "../src/presentation/view.js";
import { translate } from "../src/locales/i18n.js";
import { memoryStorage, quickParty, session } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const PASS = "Move with WASD or the arrow keys, or the on-screen pad. Walk into a swordsman to start a card duel.";
const TURN = "Only your action advances the duel.";
const INTENT = "The rival's next move is shown before you choose, with its damage.";

test("the first-duel reference reuses the turn panel and adds no verb", () => {
  const sheet = html.slice(html.indexOf('id="duel-reference-open"'), html.indexOf('id="intent-badge"'));
  const actions = html.slice(html.indexOf('id="duel-actions"'), html.indexOf('id="technique-help"'));
  assert.match(sheet, /id="duel-reference"/);
  assert.match(sheet, /class="first-run-tutor"/);
  assert.match(sheet, /id="duel-reference-pass"/);
  assert.match(sheet, /id="duel-reference-turn"/);
  assert.match(sheet, /id="duel-reference-intent"/);
  assert.match(sheet, /id="duel-reference-close"/);
  assert.equal(sheet.includes(PASS), true);
  assert.equal(sheet.includes("Your turn. Take your time."), true);
  assert.equal(sheet.includes(TURN), true);
  assert.equal(sheet.includes(INTENT), true);
  assert.equal(/data-action|Assist|tag-in|party/i.test(sheet), false);
  assert.match(actions, /id="card-assist"/);
  assert.deepEqual(
    [...html.matchAll(/data-action="([^"]+)"/g)].map((match) => match[1]),
    ["attack", "guard", "technique", "tea", "signature", "burst", "parry", "ultimate", "aerial", "awaken", "breaker", "mirage"],
  );
  assert.equal(translate("How this duel works"), "この決闘の仕組み");
  assert.equal(translate("REFERENCE"), "参照");
  assert.equal(translate(TURN), "行動を選ぶまで決闘は進みません。");
  assert.equal(translate(INTENT), "一手を選ぶ前に、敵の次の行動とダメージが表示される。");
  assert.equal(translate("How this duel works", "en"), "How this duel works");
  for (const line of [translate("How this duel works"), translate(TURN), translate(INTENT)])
    assert.doesNotMatch(line, /[A-Za-z]/);
});

test("issue #167: after the tutor is skipped, the first duel opens and closes a reference without changing HP, turn, or unlocks", () => {
  const { game, nodes } = mount();
  const acts = ACTS.map((act) => [act.id, act.available]);
  game.start("zhao-yun", "campaign", "jade-gate");
  while (game.mode === "dialogue") game.advanceDialogue(true);
  assert.equal(game.mode, "exploring");
  assert.equal(nodes["duel-reference-open"].hidden, true);
  assert.equal(duelReferenceAvailable(game), false);

  nodes["tutor-skip-move"].onclick();
  assert.equal(game.profile.settings.tutorSkipped, true);
  assert.equal(nodes["tutor-move"].hidden, true);
  assert.equal(nodes["duel-reference-open"].hidden, true);

  const melee = game.g.roam.field.findIndex((rival) => !rival.ranged);
  assert.equal(game.beginDuel(melee), true);
  assert.equal(game.g.duel.firstDuel, true);
  assert.equal(duelReferenceAvailable(game), true);
  assert.equal(nodes["tutor-duel"].hidden, true);
  assert.equal(nodes["duel-reference-open"].hidden, false);
  assert.equal(nodes["duel-reference"].hidden, true);

  const before = snapshot(game);
  nodes["duel-reference-open"].onclick();
  assert.equal(nodes["duel-reference"].hidden, false);
  assert.equal(nodes["duel-reference-open"].hidden, true);
  assert.equal(nodes["duel-reference-pass"].hidden, false);
  assert.equal(nodes["duel-reference-turn"].hidden, false);
  assert.equal(nodes["duel-reference-intent"].hidden, false);
  assert.deepEqual(snapshot(game), before);

  nodes["duel-reference-close"].onclick();
  assert.equal(nodes["duel-reference"].hidden, true);
  assert.equal(nodes["duel-reference-open"].hidden, false);
  assert.deepEqual(snapshot(game), before);
  assert.equal(game.g.turns, 0);
  assert.equal(game.g.duel.round, 1);
  assert.equal(game.profile.completedActs.length, 0);
  assert.equal(campaignActUnlocked(game.profile, "bamboo-crossing"), false);
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), acts);
  assert.equal(game.mode, "playing");
});

test("issue #167: skipping from the duel lesson reveals the same reference, and Got it does not", () => {
  const skipped = mount();
  skipped.game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  skipped.nodes["tutor-move-done"].onclick();
  assert.equal(skipped.game.beginDuel(meleeIndex(skipped.game)), true);
  assert.equal(skipped.nodes["tutor-duel"].hidden, false);
  assert.equal(skipped.nodes["duel-reference-open"].hidden, true);
  skipped.nodes["tutor-skip-duel"].onclick();
  assert.equal(skipped.game.profile.settings.tutorSkipped, true);
  assert.equal(skipped.nodes["tutor-duel"].hidden, true);
  assert.equal(skipped.nodes["duel-reference-open"].hidden, false);

  const taught = mount();
  taught.game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  taught.nodes["tutor-move-done"].onclick();
  assert.equal(taught.game.beginDuel(meleeIndex(taught.game)), true);
  taught.nodes["tutor-duel-done"].onclick();
  assert.equal(taught.game.profile.settings.tutorSeenDuel, true);
  assert.equal(taught.game.profile.settings.tutorSkipped, false);
  assert.equal(taught.nodes["duel-reference-open"].hidden, true);
  assert.equal(duelReferenceAvailable(taught.game), false);
});

test("issue #167: a first-duel loss still states the killing reply and retries that duel", () => {
  const { game, nodes } = mount();
  const acts = ACTS.map((act) => [act.id, act.available]);
  game.setSetting("tutorSkipped", true);
  game.start("zhao-yun", "campaign", "jade-gate");
  while (game.mode === "dialogue") game.advanceDialogue(true);
  assert.equal(game.beginDuel(meleeIndex(game)), true);
  nodes["duel-reference-open"].onclick();
  assert.equal(nodes["duel-reference"].hidden, false);

  const rival = game.g.enemies[0].name;
  const move = game.combat.intent().name;
  game.g.p.hp = 1;
  assert.equal(game.combat.act("attack"), true);
  assert.equal(game.mode, "playing");
  assert.equal(nodes["duel-result"].hidden, false);
  assert.equal(nodes["duel-result-line"].textContent, `You lose: ${rival}'s ${move} dropped you.`);
  assert.equal(nodes["duel-result-retry"].hidden, false);
  assert.equal(nodes["duel-reference"].hidden, true);
  assert.equal(nodes["duel-reference-open"].hidden, true);
  nodes["duel-reference-open"].onclick();
  assert.equal(nodes["duel-reference"].hidden, true);

  nodes["duel-result-continue"].onclick();
  assert.equal(game.mode, "defeat");
  assert.equal(nodes["modal-actions"].children[0].textContent, "Retry this duel");
  assert.equal(campaignActUnlocked(game.profile, "bamboo-crossing"), false);
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), acts);

  nodes["modal-actions"].children[0].onclick();
  assert.equal(game.mode, "playing");
  assert.equal(game.g.duel.firstDuel, true);
  assert.equal(game.g.p.hp, game.g.p.maxHp);
  assert.equal(game.g.turns, 0);
  assert.equal(game.g.duel.round, 1);
  assert.equal(nodes["duel-reference"].hidden, true);
  assert.equal(nodes["duel-reference-open"].hidden, false);
  assert.equal(campaignActUnlocked(game.profile, "bamboo-crossing"), false);
});

test("issue #167: the reference stays off once the opening duel is over", () => {
  const { game, nodes } = mount();
  game.setSetting("tutorSkipped", true);
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);
  assert.equal(nodes["duel-reference-open"].hidden, false);
  game.g.enemies[0].hp = 1;
  assert.equal(game.combat.act("attack"), true);
  nodes["duel-result-continue"].onclick();
  assert.equal(game.mode, "exploring");
  assert.equal(game.beginDuel(0), true);
  assert.equal(game.g.duel.firstDuel, false);
  assert.equal(nodes["duel-reference-open"].hidden, true);
  assert.equal(nodes["duel-reference"].hidden, true);
  assert.equal(duelReferenceAvailable(game), false);
});

function meleeIndex(game) {
  const index = game.g.roam.field.findIndex((rival) => !rival.ranged);
  assert.ok(index >= 0);
  return index;
}

function snapshot(game) {
  const duel = game.g.duel;
  const enemy = game.g.enemies[0];
  return {
    mode: game.mode,
    hp: game.g.p.hp,
    maxHp: game.g.p.maxHp,
    flow: game.g.p.flow,
    enemyHp: enemy.hp,
    enemyMove: enemy.move,
    turns: game.g.turns,
    round: duel.round,
    tea: duel.tea,
    log: duel.log.slice(),
    completedActs: game.profile.completedActs.slice(),
    unlockedHeroes: [...(game.profile.unlockedHeroes || [])],
    wallet: game.profile.wallet,
    checkpoint: game.profile.checkpoint?.stage ?? null,
    tutorSkipped: game.profile.settings.tutorSkipped,
    acts: ACTS.map((act) => [act.id, act.available]),
    bamboo: campaignActUnlocked(game.profile, "bamboo-crossing"),
  };
}

function mount() {
  const game = session(memoryStorage());
  game.setSetting("language", "en");
  const nodes = new Map();
  const element = () => ({
    children: [], textContent: "", hidden: false, disabled: false, open: true, dataset: {},
    style: { setProperty() {} },
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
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
  const duel = new DuelView(game, document);
  const tutor = new FirstRunTutor(game, document);
  return { game, nodes: Object.fromEntries(nodes), view, duel, tutor };
}
