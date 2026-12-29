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

function clearVanguard(game) {
  while (game.mode === "exploring" && game.g.roam.field.some((r) => String(r.area).startsWith("vanguard"))) {
    const idx = game.g.roam.field.findIndex((r) => String(r.area).startsWith("vanguard") && !r.ranged);
    if (idx < 0) break;
    assert.equal(game.beginDuel(idx), true);
    game.g.enemies[0].hp = 1;
    assert.equal(game.combat.act("attack"), true);
    if (game.g.duel?.result?.pending) game.acknowledgeFirstDuelResult();
  }
}

function remainingAreas(game) {
  return [...new Set((game.g.roam?.field || []).map((rival) => rival.area))];
}

test("issue #221: Continue after a cleared vanguard names last fight and the later pass HUD", () => {
  const storage = memoryStorage();
  const actsBefore = ACTS.map((act) => [act.id, act.available]);

  const first = mountView(storage, "en");
  first.game.start("zhao-yun", "campaign", "jade-gate");
  while (first.game.mode === "dialogue") first.game.advanceDialogue(true);
  clearVanguard(first.game);
  assert.equal(first.game.mode, "upgrade");
  first.game.chooseDiscipline("power");
  assert.equal(first.game.mode, "exploring");
  assert.equal(first.game.encounter.title, "Run the archers' gauntlet");
  assert.equal(first.game.profile.checkpoint.encounterIndex, 1);
  assert.deepEqual(first.game.profile.checkpoint.openField, ["vanguard#0"]);
  first.game.pause();
  first.game.menu();

  const returned = mountView(storage, "en");
  assert.equal(returned.nodes.continue.hidden, false);
  returned.nodes.continue.onclick();

  assert.equal(returned.game.mode, "exploring");
  assert.equal(returned.game.g.duel, null);
  assert.equal(returned.game.continueLanding, true);
  assert.equal(returned.game.g.encounterIndex, 1);
  assert.equal(returned.game.openAreaCleared("vanguard"), true);
  assert.equal(returned.game.encounter.title, "Run the archers' gauntlet");
  assert.equal(remainingAreas(returned.game).some((area) => String(area).startsWith("vanguard")), false);
  assert.ok(remainingAreas(returned.game).includes("archer-run"));

  const model = continueLandingCard(returned.game);
  assert.equal(model.lastCompleted, "Break the vanguard");
  assert.equal(model.nextStep, "Walk the pass for Run the archers' gauntlet");
  const rows = readChoices(returned.nodes);
  assert.ok(rows.some((t) => t === "Place: The Jade Gate"));
  assert.ok(rows.some((t) => t === "Last completed encounter: Break the vanguard"));
  assert.ok(rows.some((t) => t === "Next already-unlocked step: Walk the pass for Run the archers' gauntlet"));

  dismissLanding(returned);
  assert.equal(returned.game.continueLanding, false);
  assert.equal(returned.game.mode, "exploring");
  assert.equal(returned.game.encounter.title, "Run the archers' gauntlet");
  assert.equal(campaignActUnlocked(returned.game.profile, "bamboo-crossing"), false);
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), actsBefore);
});

test("issue #221: later-encounter retry keeps the saved later pass HUD after a cleared vanguard", () => {
  const storage = memoryStorage();
  const first = mountView(storage, "en");
  first.game.start("zhao-yun", "campaign", "jade-gate");
  while (first.game.mode === "dialogue") first.game.advanceDialogue(true);
  clearVanguard(first.game);
  first.game.chooseDiscipline("power");
  assert.equal(first.game.encounter.title, "Run the archers' gauntlet");

  const returned = mountView(storage, "en");
  assert.equal(returned.game.continueCheckpoint(), true);
  assert.equal(returned.game.dismissContinueLanding(), true);
  assert.equal(returned.game.encounter.title, "Run the archers' gauntlet");

  const laterIdx = returned.game.g.roam.field.findIndex((r) => !r.ranged);
  assert.ok(laterIdx >= 0);
  assert.equal(returned.game.beginDuel(laterIdx), true);
  returned.game.g.p.hp = 1;
  assert.equal(returned.game.combat.act("attack"), true);
  assert.equal(returned.game.mode, "defeat");
  assert.equal(returned.game.canRetryEncounterBoundary(), true);
  assert.equal(returned.game.retryEncounterBoundary(), true);
  assert.equal(returned.game.mode, "exploring");
  assert.equal(returned.game.g.duel, null);
  assert.equal(returned.game.g.encounterIndex, 1);
  assert.equal(returned.game.openAreaCleared("vanguard"), true);
  assert.equal(returned.game.encounter.title, "Run the archers' gauntlet");
  assert.equal(remainingAreas(returned.game).some((area) => String(area).startsWith("vanguard")), false);
});

test("issue #221: first-session Continue and upgrade-checkpoint Continue stay honest", () => {
  const storage = memoryStorage();
  const first = mountView(storage, "en");
  first.game.start("zhao-yun", "campaign", "jade-gate");
  while (first.game.mode === "dialogue") first.game.advanceDialogue(true);
  first.game.menu();

  const fresh = mountView(storage, "en");
  fresh.nodes.continue.onclick();
  const freshRows = readChoices(fresh.nodes);
  assert.ok(freshRows.some((t) => t === "Last completed encounter: None yet"));
  assert.ok(freshRows.some((t) => t === "Next already-unlocked step: Walk the pass for Break the vanguard"));
  dismissLanding(fresh);
  assert.equal(fresh.game.encounter.title, "Break the vanguard");

  clearVanguard(fresh.game);
  assert.equal(fresh.game.mode, "upgrade");
  fresh.game.menu();

  const upgrade = mountView(storage, "en");
  upgrade.nodes.continue.onclick();
  const upgradeRows = readChoices(upgrade.nodes);
  assert.ok(upgradeRows.some((t) => t === "Last completed encounter: Break the vanguard"));
  assert.ok(upgradeRows.some((t) => t === "Next already-unlocked step: Choose a discipline"));
  dismissLanding(upgrade);
  assert.equal(upgrade.game.mode, "upgrade");
});
