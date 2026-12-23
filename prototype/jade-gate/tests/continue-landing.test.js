import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTS } from "../src/content/campaign.js";
import { campaignActUnlocked } from "../src/domain/unlocks.js";
import { continueLandingCard } from "../src/domain/continue-landing.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { GameSession } from "../src/domain/session.js";
import { SaveStore } from "../src/platform/save-store.js";
import { GameView } from "../src/presentation/view.js";
import { memoryStorage } from "./helpers.js";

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

function dismissLanding(run) {
  const dismiss = run.nodes["modal-actions"].children[0];
  assert.ok(dismiss, "continue landing card exposes a dismiss control");
  dismiss.onclick();
}

test("issue #172: Continue opens a readable landing card at the encounter boundary, then dismiss resumes play", () => {
  const storage = memoryStorage();
  const actsBefore = ACTS.map((act) => [act.id, act.available]);

  const first = mountView(storage, "en");
  first.game.start("zhao-yun", "campaign", "jade-gate");
  while (first.game.mode === "dialogue") first.game.advanceDialogue(true);
  assert.equal(first.game.mode, "exploring");
  assert.equal(first.game.continueLanding, false);
  assert.equal(first.nodes.overlay.hidden, true);

  const boundaryHp = first.game.g.p.hp;
  const firstIdx = first.game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(first.game.beginDuel(firstIdx), true);
  first.game.g.p.hp = 1;
  first.game.g.turns = (first.game.g.turns || 0) + 3;
  first.game.pause();
  first.game.menu();

  const returned = mountView(storage, "en");
  assert.equal(returned.nodes.continue.hidden, false);
  returned.nodes.continue.onclick();

  // Continue still restores the encounter boundary, not the mid-duel snapshot.
  assert.equal(returned.game.mode, "exploring");
  assert.equal(returned.game.g.duel, null);
  assert.equal(returned.game.g.p.hp, boundaryHp);
  assert.notEqual(returned.game.g.p.hp, 1);
  assert.equal(returned.game.continueLanding, true);

  const model = continueLandingCard(returned.game);
  assert.equal(model.heading, "Here's where you are");
  assert.equal(model.place, "The Jade Gate");
  assert.equal(model.lastCompleted, "None yet");
  assert.match(model.nextStep, /Walk the pass for Break the vanguard/);

  assert.equal(returned.nodes.overlay.hidden, false);
  assert.equal(returned.nodes["modal-kicker"].textContent, "HERE'S WHERE YOU ARE");
  assert.equal(returned.nodes["modal-title"].textContent, "Here's where you are");
  assert.match(returned.nodes["modal-copy"].textContent, /encounter boundary/);
  const rows = readChoices(returned.nodes);
  assert.ok(rows.some((t) => t === "Place: The Jade Gate"));
  assert.ok(rows.some((t) => t === "Last completed encounter: None yet"));
  assert.ok(rows.some((t) => t === "Next already-unlocked step: Walk the pass for Break the vanguard"));
  assert.deepEqual(returned.nodes["modal-actions"].children.map((b) => b.textContent), ["Continue"]);
  assert.equal(returned.nodes.roam.inert, true);

  dismissLanding(returned);
  assert.equal(returned.game.continueLanding, false);
  assert.equal(returned.game.mode, "exploring");
  assert.equal(returned.nodes.overlay.hidden, true);
  assert.equal(returned.nodes.roam.hidden, false);
  assert.equal(returned.nodes.roam.inert, false);

  assert.equal(campaignActUnlocked(returned.game.profile, "bamboo-crossing"), false);
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), actsBefore);
  assert.equal(returned.game.g.party?.followers?.length || 0, 0);
});

test("issue #172: after a completed encounter the landing card names place, last fight, and the next unlocked step", () => {
  const storage = memoryStorage();
  const actsBefore = ACTS.map((act) => [act.id, act.available]);
  const run = mountView(storage, "en");
  run.game.start("zhao-yun", "campaign", "jade-gate");
  while (run.game.mode === "dialogue") run.game.advanceDialogue(true);

  const idx = run.game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(run.game.beginDuel(idx), true);
  run.game.g.enemies[0].hp = 1;
  assert.equal(run.game.combat.act("attack"), true);
  run.game.acknowledgeFirstDuelResult();

  // Finish remaining vanguard rivals so the encounter can settle to a discipline.
  while (run.game.mode === "exploring" && run.game.g.roam.field.some((r) => String(r.area).startsWith("vanguard"))) {
    const next = run.game.g.roam.field.findIndex((r) => String(r.area).startsWith("vanguard") && !r.ranged);
    if (next < 0) break;
    assert.equal(run.game.beginDuel(next), true);
    run.game.g.enemies[0].hp = 1;
    assert.equal(run.game.combat.act("attack"), true);
    if (run.game.g.duel?.result?.pending) run.game.acknowledgeFirstDuelResult();
  }

  if (run.game.mode === "upgrade") {
    run.game.menu();
    const returned = mountView(storage, "en");
    returned.nodes.continue.onclick();
    assert.equal(returned.game.mode, "upgrade");
    assert.equal(returned.game.g.duel, null);
    const rows = readChoices(returned.nodes);
    assert.ok(rows.some((t) => t === "Place: The Jade Gate"));
    assert.ok(rows.some((t) => t === "Last completed encounter: Break the vanguard"));
    assert.ok(rows.some((t) => t === "Next already-unlocked step: Choose a discipline"));
    dismissLanding(returned);
    assert.equal(returned.game.mode, "upgrade");
    assert.equal(returned.nodes.overlay.hidden, false);
    assert.match(returned.nodes["modal-copy"].textContent, /discipline/i);
    assert.equal(campaignActUnlocked(returned.game.profile, "bamboo-crossing"), false);
    assert.deepEqual(ACTS.map((act) => [act.id, act.available]), actsBefore);
    assert.equal(returned.game.g.party?.followers?.length || 0, 0);
    return;
  }

  // If the open field stayed exploring, Continue still names the last cleared fight.
  run.game.menu();
  const returned = mountView(storage, "en");
  returned.nodes.continue.onclick();
  assert.equal(returned.game.mode, "exploring");
  const rows = readChoices(returned.nodes);
  assert.ok(rows.some((t) => t === "Place: The Jade Gate"));
  assert.ok(rows.some((t) => /Last completed encounter:/.test(t)));
  assert.ok(rows.some((t) => /Next already-unlocked step:/.test(t)));
  dismissLanding(returned);
  assert.equal(returned.game.mode, "exploring");
  assert.equal(campaignActUnlocked(returned.game.profile, "bamboo-crossing"), false);
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), actsBefore);
});

test("issue #172: Japanese continue landing card is readable, dismissible, and leaks no English", () => {
  const storage = memoryStorage();
  const first = mountView(storage, "ja");
  first.game.start("zhao-yun", "campaign", "jade-gate");
  while (first.game.mode === "dialogue") first.game.advanceDialogue(true);
  first.game.menu();

  const returned = mountView(storage, "ja");
  returned.nodes.continue.onclick();
  assert.equal(returned.game.mode, "exploring");
  assert.equal(returned.nodes.overlay.hidden, false);
  const lines = [
    returned.nodes["modal-kicker"].textContent,
    returned.nodes["modal-title"].textContent,
    returned.nodes["modal-copy"].textContent,
    ...readChoices(returned.nodes),
    ...returned.nodes["modal-actions"].children.map((b) => b.textContent),
  ];
  assert.equal(returned.nodes["modal-title"].textContent, "現在地");
  assert.ok(readChoices(returned.nodes).some((t) => t.startsWith("場所：")));
  assert.ok(readChoices(returned.nodes).some((t) => t.startsWith("直前に終えた戦い：")));
  assert.ok(readChoices(returned.nodes).some((t) => t.startsWith("次に進める段階：")));
  for (const line of lines) {
    assert.doesNotMatch(line, /[A-Za-z]{3,}/, `JA continue landing leaked English: ${line}`);
  }
  dismissLanding(returned);
  assert.equal(returned.game.mode, "exploring");
  assert.equal(returned.nodes.overlay.hidden, true);
  assert.equal(campaignActUnlocked(returned.game.profile, "bamboo-crossing"), false);
  assert.equal(returned.game.g.party?.followers?.length || 0, 0);
});
