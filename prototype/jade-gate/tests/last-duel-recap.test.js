import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTS } from "../src/content/campaign.js";
import { campaignActUnlocked } from "../src/domain/unlocks.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { GameSession } from "../src/domain/session.js";
import { SaveStore, sanitizeProfile } from "../src/platform/save-store.js";
import { GameView } from "../src/presentation/view.js";
import { memoryStorage } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function mountView(storage = memoryStorage(), language = "ja") {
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

test("issue #170: plain recap of the last completed duel is available between encounters and after a return session, distinct from Codex", () => {
  const storage = memoryStorage();
  const actsBefore = ACTS.map((act) => [act.id, act.available]);

  const first = mountView(storage, "en");
  assert.equal(first.game.profile.lastDuelRecap, null);
  assert.equal(first.nodes["open-recap"].hidden, true);

  first.game.start("zhao-yun", "campaign", "jade-gate");
  while (first.game.mode === "dialogue") first.game.advanceDialogue(true);
  assert.equal(first.game.mode, "exploring");

  // Mid-duel pause/quit must NOT record a completed duel recap.
  const firstIdx = first.game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(first.game.beginDuel(firstIdx), true);
  assert.equal(first.game.combat.act("guard"), true);
  first.game.pause();
  first.game.menu();
  assert.equal(first.game.profile.lastDuelRecap, null);
  assert.equal(first.nodes["open-recap"].hidden, true);

  // Continue back to encounter boundary and complete the duel with a win.
  assert.equal(first.game.continueCheckpoint(), true);
  first.nodes["modal-actions"].children[0].onclick();
  const idx = first.game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(first.game.beginDuel(idx), true);
  const rivalName = first.game.g.enemies[0].name;
  first.game.g.enemies[0].hp = 1;
  assert.equal(first.game.combat.act("attack"), true);
  assert.equal(first.game.acknowledgeFirstDuelResult(), true);
  assert.equal(first.game.mode, "exploring");

  // Recap recorded on profile immediately after duel completion.
  assert.deepEqual(first.game.profile.lastDuelRecap, {
    opponent: rivalName,
    opponentKind: first.game.profile.lastDuelRecap.opponentKind,
    won: true,
    reason: `You win: your Strike dropped ${rivalName}.`,
    actId: "jade-gate",
    turns: 1,
  });

  // Between encounters: reopen recap from Pause -> Last duel (distinct from Codex).
  first.nodes["roam-pause"].onclick();
  assert.equal(first.game.mode, "paused");
  const pauseButtons = first.nodes["modal-actions"].children.map((b) => b.textContent);
  assert.ok(pauseButtons.includes("Codex"));
  assert.ok(pauseButtons.includes("Last duel"));
  first.nodes["modal-actions"].children.find((b) => b.textContent === "Last duel").onclick();
  assert.equal(first.nodes["modal-kicker"].textContent, "LAST DUEL · 前回の決闘");
  assert.equal(first.nodes["modal-title"].textContent, `Victory · ${rivalName}`);
  assert.equal(first.nodes["modal-copy"].textContent, `You win: your Strike dropped ${rivalName}.`);
  const rowsEn = readChoices(first.nodes);
  assert.ok(rowsEn.some((t) => t.includes(`Opponent: ${rivalName}`)));
  assert.ok(rowsEn.some((t) => t.includes("Outcome: Victory")));
  assert.ok(rowsEn.some((t) => t.includes(`Main reason: You win: your Strike dropped ${rivalName}.`)));
  // Close recap -> back to Pause -> Resume -> back to exploring cleanly.
  first.nodes["modal-actions"].children[0].onclick();
  assert.equal(first.game.mode, "paused");
  first.nodes["modal-actions"].children[0].onclick();
  assert.equal(first.game.mode, "exploring");

  // Return session: reload from storage, verify recap available on Menu and after Continue in JA & EN.
  const returned = mountView(storage, "ja");
  assert.equal(returned.nodes["open-recap"].hidden, false);
  assert.equal(returned.nodes["open-recap"].textContent, "前回の決闘");
  returned.nodes["open-recap"].onclick();
  assert.equal(returned.nodes["modal-kicker"].textContent, "前回の決闘");
  const rowsJa = readChoices(returned.nodes);
  for (const line of [returned.nodes["modal-title"].textContent, returned.nodes["modal-copy"].textContent, ...rowsJa]) {
    assert.doesNotMatch(line, /[A-Za-z]{3,}/, `JA recap leaked English: ${line}`);
  }
  assert.ok(rowsJa.some((t) => t.startsWith("対戦相手：")));
  assert.ok(rowsJa.some((t) => t === "結果：勝利"));
  assert.ok(rowsJa.some((t) => t.startsWith("決着の理由：") && t.includes("勝利した。")));
  returned.nodes["modal-actions"].children[0].onclick();
  assert.equal(returned.nodes.overlay.hidden, true);

  // Continue -> landing card -> Pause -> Last duel still matches after return visit; no Act unlocks changed.
  assert.equal(returned.game.continueCheckpoint(), true);
  assert.equal(returned.game.mode, "exploring");
  returned.nodes["modal-actions"].children[0].onclick();
  returned.nodes["roam-pause"].onclick();
  assert.ok(returned.nodes["modal-actions"].children.some((b) => b.textContent === "前回の決闘"));
  assert.equal(campaignActUnlocked(returned.game.profile, "bamboo-crossing"), false);
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), actsBefore);
  assert.equal(returned.game.g.party?.followers?.length || 0, 0);
});

test("issue #170: a later-duel loss updates the persisted recap cleanly without touching first-duel d.result", () => {
  const storage = memoryStorage();
  const run = mountView(storage, "en");
  run.game.start("zhao-yun", "campaign", "jade-gate");
  while (run.game.mode === "dialogue") run.game.advanceDialogue(true);

  // Win duel 1.
  const idx1 = run.game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(run.game.beginDuel(idx1), true);
  run.game.g.enemies[0].hp = 1;
  assert.equal(run.game.combat.act("attack"), true);
  run.game.acknowledgeFirstDuelResult();
  assert.equal(run.game.profile.lastDuelRecap.won, true);

  // Lose duel 2 (not firstDuel): d.result stays undefined, but lastDuelRecap updates to the loss!
  const idx2 = run.game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(run.game.beginDuel(idx2), true);
  assert.equal(run.game.g.duel.firstDuel, false);
  const secondRival = run.game.g.enemies[0].name;
  const move = run.game.combat.intent().name;
  run.game.g.p.hp = 1;
  assert.equal(run.game.combat.act("attack"), true);
  assert.equal(run.game.g.duel.result, undefined);
  assert.equal(run.game.mode, "defeat");
  assert.equal(run.game.profile.lastDuelRecap.won, false);
  assert.equal(run.game.profile.lastDuelRecap.opponent, secondRival);
  assert.equal(run.game.profile.lastDuelRecap.reason, `You lose: ${secondRival}'s ${move} dropped you.`);

  // Reload in a return session and inspect the loss recap.
  const reloaded = mountView(storage, "en");
  assert.equal(reloaded.nodes["open-recap"].hidden, false);
  reloaded.nodes["open-recap"].onclick();
  assert.equal(reloaded.nodes["modal-title"].textContent, `Defeat · ${secondRival}`);
  assert.ok(readChoices(reloaded.nodes).some((t) => t === "Outcome: Defeat"));
  assert.ok(readChoices(reloaded.nodes).some((t) => t.includes(`You lose: ${secondRival}'s ${move} dropped you.`)));
});

test("issue #170: sanitizeProfile handles legacy saves and rejects corrupt lastDuelRecap payloads", () => {
  const legacy = sanitizeProfile({ version: 2 });
  assert.equal(legacy.lastDuelRecap, null);

  const corrupt = sanitizeProfile({
    version: 2,
    lastDuelRecap: { opponent: "", won: "yes", reason: 123 },
  });
  assert.equal(corrupt.lastDuelRecap, null);

  const valid = sanitizeProfile({
    version: 2,
    lastDuelRecap: {
      opponent: "Guan Yu",
      opponentKind: "hero-guan-yu",
      won: true,
      reason: "You win: your Strike dropped Guan Yu.",
      actId: "jade-gate",
      turns: 3,
    },
  });
  assert.deepEqual(valid.lastDuelRecap, {
    opponent: "Guan Yu",
    opponentKind: "hero-guan-yu",
    won: true,
    reason: "You win: your Strike dropped Guan Yu.",
    actId: "jade-gate",
    turns: 3,
  });
});
