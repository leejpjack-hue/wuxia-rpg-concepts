import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTS } from "../src/content/campaign.js";
import { campaignActUnlocked } from "../src/domain/unlocks.js";
import { followerCatalogModel } from "../src/domain/follower-catalog.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { GameSession } from "../src/domain/session.js";
import { SaveStore } from "../src/platform/save-store.js";
import { GameView } from "../src/presentation/view.js";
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

test("issue #171: followerCatalogModel exposes catalog identities only with zero invented duel HP or assist fields", () => {
  const storage = memoryStorage();
  const run = mountView(storage, "en");
  const party = quickParty("zhao-yun", "hu-sanniang", "lu-zhishen");
  run.game.start(party.lead, "quickplay", "jade-gate", party);

  const model = followerCatalogModel(run.game);
  assert.equal(model.scope, "active-party");
  assert.equal(model.lead.id, "zhao-yun");
  assert.deepEqual(model.followers.map((f) => f.id), ["hu-sanniang", "lu-zhishen"]);
  assert.match(model.summary, /Catalog only/i);
  assert.match(model.summary, /no separate duel HP/i);

  const forbidden = ["hp", "maxHp", "duelHp", "flow", "assistDamage", "assistReady", "assistUses", "tagIn"];
  for (const entry of [model.lead, ...model.followers]) {
    for (const key of forbidden) {
      assert.equal(Object.hasOwn(entry, key), false, `catalog entry must not invent field "${key}"`);
    }
  }

  // Reload on return visit -> Menu remembers the saved party as catalog only.
  const returned = mountView(storage, "en");
  const savedModel = followerCatalogModel(returned.game);
  assert.equal(savedModel.scope, "saved-party");
  assert.deepEqual(savedModel.followers.map((f) => f.id), ["hu-sanniang", "lu-zhishen"]);
});

test("issue #171: follower catalog is readable between encounters in Quick Play without adding Assist or duel HP", () => {
  const storage = memoryStorage();
  const actsBefore = ACTS.map((act) => [act.id, act.available]);
  const run = mountView(storage, "en");
  const party = quickParty("zhao-yun", "hu-sanniang", "lu-zhishen");
  run.game.start(party.lead, "quickplay", "jade-gate", party);
  assert.equal(run.game.mode, "exploring");

  // Open Pause between encounters -> Followers.
  run.nodes["roam-pause"].onclick();
  assert.equal(run.game.mode, "paused");
  // Quick Play index 1 remains Return to roster (existing contract).
  assert.equal(run.nodes["modal-actions"].children[1].textContent, "Return to roster");
  const followersBtn = run.nodes["modal-actions"].children.find((b) => b.textContent === "Followers");
  assert.ok(followersBtn, "Pause between encounters exposes Followers");
  followersBtn.onclick();

  assert.equal(run.nodes["modal-title"].textContent, "Follower catalog");
  assert.match(run.nodes["modal-copy"].textContent, /no separate duel HP/i);
  const rowsEn = readChoices(run.nodes);
  assert.ok(rowsEn.some((t) => t.includes("Hu Sanniang") && t.includes("Catalog only")));
  assert.ok(rowsEn.some((t) => t.includes("Lu Zhishen") && t.includes("Catalog only")));
  // No invented duel HP numbers and no Assist / tag-in button in the catalog modal.
  for (const line of [run.nodes["modal-copy"].textContent, ...rowsEn]) {
    assert.doesNotMatch(line, /\d+\s*\/\s*\d+/, `catalog must not invent duel HP vitals: ${line}`);
    assert.doesNotMatch(line, /\bAssist\b|tag-in/i, `catalog must not advertise Assist/tag-in: ${line}`);
  }
  assert.deepEqual(run.nodes["modal-actions"].children.map((b) => b.textContent), ["Close"]);

  // Japanese localization stays 100% leak-free.
  run.game.setSetting("language", "ja");
  const rowsJa = readChoices(run.nodes);
  for (const line of [run.nodes["modal-title"].textContent, run.nodes["modal-copy"].textContent, ...rowsJa]) {
    assert.doesNotMatch(line, /[A-Za-z]{3,}/, `JA follower catalog leaked English: ${line}`);
  }
  assert.ok(rowsJa.some((t) => t.includes("扈三娘") && t.includes("名簿のみ")));
  assert.ok(rowsJa.some((t) => t.includes("魯智深") && t.includes("名簿のみ")));
  assert.deepEqual(run.nodes["modal-actions"].children.map((b) => b.textContent), ["閉じる"]);

  // Close -> Pause -> Resume returns cleanly to exploring without altering unlocks.
  run.nodes["modal-actions"].children[0].onclick();
  assert.equal(run.game.mode, "paused");
  run.nodes["modal-actions"].children[0].onclick();
  assert.equal(run.game.mode, "exploring");
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), actsBefore);
  assert.equal(campaignActUnlocked(run.game.profile, "bamboo-crossing"), false);
});

test("issue #171: Campaign between encounters and Tea House show honest catalog-only followers without unlocking acts", () => {
  const storage = memoryStorage();
  const run = mountView(storage, "en");
  run.game.profile.earnedHeroes = ["mu-guiying"];
  run.game.start("zhao-yun", "campaign", "jade-gate");
  while (run.game.mode === "dialogue") run.game.advanceDialogue(true);
  assert.equal(run.game.mode, "exploring");

  // Between encounters: Pause -> Followers.
  run.nodes["roam-pause"].onclick();
  const pauseFollowers = run.nodes["modal-actions"].children.find((b) => b.textContent === "Followers");
  assert.ok(pauseFollowers);
  pauseFollowers.onclick();
  assert.match(run.nodes["modal-copy"].textContent, /solo.*catalog entries only/i);
  const rows = readChoices(run.nodes);
  assert.ok(rows.some((t) => t.includes("Mu Guiying") && t.includes("no separate duel HP")));
  assert.deepEqual(run.nodes["modal-actions"].children.map((b) => b.textContent), ["Close"]);
  run.nodes["modal-actions"].children[0].onclick();
  run.nodes["modal-actions"].children[0].onclick();
  assert.equal(run.game.mode, "exploring");

  // Tea House also exposes Followers and returns cleanly to Tea House.
  run.game.menu();
  run.game.transition("waystation");
  const teaFollowers = run.nodes["modal-actions"].children.find((b) => b.textContent === "Followers");
  assert.ok(teaFollowers, "Tea House exposes Followers");
  teaFollowers.onclick();
  assert.equal(run.nodes["modal-title"].textContent, "Follower catalog");
  run.nodes["modal-actions"].children[0].onclick();
  assert.equal(run.game.mode, "waystation");
  assert.equal(campaignActUnlocked(run.game.profile, "bamboo-crossing"), false);
});
