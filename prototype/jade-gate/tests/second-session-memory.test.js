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

test("issue #169: codex of people met (including pass archers) persists identically across a return session and is reachable from Menu and Pause", () => {
  const storage = memoryStorage();
  const actsBefore = ACTS.map((act) => [act.id, act.available]);

  // Session 1: start Campaign, meet named rival in duel + defeat an archer on the pass + record a curio.
  const first = mountView(storage, "ja");
  first.game.start("zhao-yun", "campaign", "jade-gate");
  while (first.game.mode === "dialogue") first.game.advanceDialogue(true);
  assert.equal(first.game.mode, "exploring");
  assert.equal(first.game.profile.checkpoint.stage, "combat");

  const meleeIdx = first.game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.ok(meleeIdx >= 0);
  const metKind = first.game.g.roam.field[meleeIdx].kind;
  assert.equal(first.game.beginDuel(meleeIdx), true);
  // Simulate mid-duel damage (must NOT be saved as mid-turn checkpoint — #155).
  first.game.g.p.hp = 12;
  first.game.g.turns = 4;
  // Also simulate an archer defeated on the pass + a curio pickup.
  first.game.bus.emit("roam:rival-defeated", { id: "arch-1", kind: "archer" });
  first.game.unlockCodex("curios", "jade-pendant");

  // Capture end-of-Session-1 codex snapshot from menu.
  first.game.menu();
  const menuBadgeSession1 = first.nodes["open-codex"].textContent;
  first.nodes["open-codex"].onclick();
  const codexSession1Ja = readChoices(first.nodes);
  first.game.setSetting("language", "en");
  const codexSession1En = readChoices(first.nodes);
  first.game.setSetting("language", "ja");

  // Session 2: fresh reload from same storage.
  const second = mountView(storage, "ja");
  assert.equal(second.game.profile.codex.heroes["zhao-yun"], true);
  assert.equal(second.game.profile.codex.rivals[metKind], true);
  assert.equal(second.game.profile.codex.rivals.archer, true);
  assert.equal(second.game.profile.codex.curios["jade-pendant"], true);
  assert.equal(second.nodes["open-codex"].textContent, menuBadgeSession1);

  // Menu badge seen/total matches exact rendered codex headings.
  const counts = second.view.codexCounts(second.game.profile);
  assert.equal(second.nodes["open-codex"].textContent, `図鑑 ${counts.seen}/${counts.total}`);

  // Continue lands at encounter boundary (#155), NOT the mid-duel 12 HP snapshot.
  assert.equal(second.game.continueCheckpoint(), true);
  assert.equal(second.game.mode, "exploring");
  assert.equal(second.game.g.duel, null);
  assert.notEqual(second.game.g.p.hp, 12);
  second.nodes["modal-actions"].children[0].onclick();

  // Open Codex between encounters via Pause -> Codex.
  second.nodes["roam-pause"].onclick();
  assert.equal(second.game.mode, "paused");
  const codexBtn = second.nodes["modal-actions"].children.find((b) => b.textContent === "図鑑");
  assert.ok(codexBtn, "Pause menu between encounters exposes Codex");
  codexBtn.onclick();
  const codexSession2Ja = readChoices(second.nodes);
  assert.deepEqual(codexSession2Ja, codexSession1Ja);
  for (const line of codexSession2Ja) {
    assert.doesNotMatch(line, /[A-Za-z]{3,}/, `JA codex leaked English: ${line}`);
  }

  // Toggle EN while Codex is open -> exact match with Session 1 EN snapshot.
  second.game.setSetting("language", "en");
  assert.deepEqual(readChoices(second.nodes), codexSession1En);
  assert.ok(codexSession1En.some((t) => t.includes("Zhao Yun")));
  assert.ok(codexSession1En.some((t) => t.includes("Pass Watcher")));
  assert.ok(codexSession1En.some((t) => t.includes("Jade Pendant")));

  // Close Codex -> back to Pause -> Resume -> back to exploring cleanly.
  second.nodes["modal-actions"].children[0].onclick();
  assert.equal(second.game.mode, "paused");
  second.nodes["modal-actions"].children[0].onclick();
  assert.equal(second.game.mode, "exploring");

  // Guardrails: no Act unlock flips, no party assist added.
  assert.equal(campaignActUnlocked(second.game.profile, "bamboo-crossing"), false);
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), actsBefore);
  assert.equal(second.game.g.party?.followers?.length || 0, 0);
});

test("issue #169: tea-house meridian labels, struck points, gated perks, and codex access match across a return visit", () => {
  const storage = memoryStorage();

  // Session 1: reach Tea House, strike two meridian acupoints, capture exact labels in JA and EN.
  const first = mountView(storage, "ja");
  first.game.profile.wallet = 1000;
  first.game.start("zhao-yun", "campaign", "jade-gate");
  while (first.game.mode === "dialogue") first.game.advanceDialogue(true);
  first.game.unlockCodex("rivals", "warden");
  first.game.checkpoint("waystation");
  first.game.menu();
  assert.equal(first.game.continueCheckpoint(), true);
  assert.equal(first.game.mode, "waystation");
  first.nodes["modal-actions"].children[0].onclick();

  // Buy Sea of Qi (300) and Long Strong (250) -> unlocks Dantian Core prerequisite!
  assert.equal(first.game.buy("ren-1"), true);
  assert.equal(first.game.buy("du-1"), true);
  assert.equal(first.game.profile.wallet, 450);

  const teaCopy1Ja = first.nodes["modal-copy"].textContent;
  const teaLabels1Ja = readChoices(first.nodes);
  assert.ok(teaLabels1Ja.some((t) => t.includes("✓ 気海")));
  assert.ok(teaLabels1Ja.some((t) => t.includes("✓ 長強")));
  assert.ok(teaLabels1Ja.some((t) => t.includes("一点ごとに最大体力＋15")));
  assert.ok(teaLabels1Ja.some((t) => t.includes("一点ごとに初期気＋10")));
  assert.ok(teaLabels1Ja.some((t) => t.includes("一点ごとにダメージ＋5%")));
  assert.ok(teaLabels1Ja.some((t) => t.includes("丹田") && t.includes("奥義の気消費が5減る")));
  assert.ok(teaLabels1Ja.some((t) => t.includes("竜穴") && t.includes("二壺から始める")));
  for (const line of [teaCopy1Ja, ...teaLabels1Ja]) {
    assert.doesNotMatch(line, /[A-Za-z]{3,}/, `JA tea house leaked English: ${line}`);
  }

  first.game.setSetting("language", "en");
  const teaCopy1En = first.nodes["modal-copy"].textContent;
  const teaLabels1En = readChoices(first.nodes);
  assert.ok(teaLabels1En.some((t) => t.includes("✓ Sea of Qi 気海")));
  assert.ok(teaLabels1En.some((t) => t.includes("Dantian Core 丹田") && t.includes("Techniques cost 5 less Flow")));
  first.game.setSetting("language", "ja");

  // Session 2: reload from storage -> Continue -> lands directly at Tea House with identical labels.
  const second = mountView(storage, "ja");
  assert.equal(second.game.profile.checkpoint.stage, "waystation");
  assert.equal(second.game.continueCheckpoint(), true);
  assert.equal(second.game.mode, "waystation");
  second.nodes["modal-actions"].children[0].onclick();
  assert.equal(second.nodes["modal-copy"].textContent, teaCopy1Ja);
  assert.deepEqual(readChoices(second.nodes), teaLabels1Ja);

  second.game.setSetting("language", "en");
  assert.equal(second.nodes["modal-copy"].textContent, teaCopy1En);
  assert.deepEqual(readChoices(second.nodes), teaLabels1En);

  // Open Codex directly from the Tea House -> met people still present -> Close returns to Tea House.
  const teaCodexBtn = second.nodes["modal-actions"].children.find((b) => b.textContent === "Codex");
  assert.ok(teaCodexBtn, "Tea House exposes Codex");
  teaCodexBtn.onclick();
  assert.equal(second.view.codexOpen, true);
  const teaCodexEn = readChoices(second.nodes);
  assert.ok(teaCodexEn.some((t) => t.includes("Zhao Yun")));
  assert.ok(teaCodexEn.some((t) => t.includes("The Ashen Warden")));
  second.nodes["modal-actions"].children[0].onclick();
  assert.equal(second.view.codexOpen, false);
  assert.equal(second.game.mode, "waystation");
  assert.deepEqual(readChoices(second.nodes), teaLabels1En);
});

test("issue #169: sanitizeProfile strips bogus codex entries so menu badge and codex headings always agree", () => {
  const clean = sanitizeProfile({
    version: 2,
    codex: {
      heroes: { "zhao-yun": true, "invented-hero": true },
      rivals: { warden: true, "fake-boss": true },
      curios: { "jade-pendant": true, "ghost-curio": true },
      weapons: { "silver-dragon-jian": true, "mythic-fake": true },
    },
  });
  assert.deepEqual(clean.codex, {
    heroes: { "zhao-yun": true },
    rivals: { warden: true },
    curios: { "jade-pendant": true },
    weapons: { "silver-dragon-jian": true },
  });
});
