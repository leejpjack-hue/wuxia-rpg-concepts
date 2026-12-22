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

  // Lead taking pass damage never mutates follower catalog entries or invents HP fields.
  const beforeSnapshot = JSON.stringify(model);
  run.game.g.p.hp = Math.max(1, run.game.g.p.hp - 25);
  assert.equal(JSON.stringify(followerCatalogModel(run.game)), beforeSnapshot);

  // Promoting a follower between encounters updates lead/followers cleanly as catalog only.
  assert.equal(run.game.swapLead("hu-sanniang"), true);
  const swapped = followerCatalogModel(run.game);
  assert.equal(swapped.scope, "active-party");
  assert.equal(swapped.lead.id, "hu-sanniang");
  assert.deepEqual(swapped.followers.map((f) => f.id), ["zhao-yun", "lu-zhishen"]);
  for (const entry of [swapped.lead, ...swapped.followers]) {
    for (const key of forbidden) {
      assert.equal(Object.hasOwn(entry, key), false);
    }
  }

  // Reload on return visit -> Menu remembers the saved party as catalog only.
  const returned = mountView(storage, "en");
  const savedModel = followerCatalogModel(returned.game);
  assert.equal(savedModel.scope, "saved-party");
  assert.deepEqual(savedModel.followers.map((f) => f.id), ["hu-sanniang", "lu-zhishen"]);

  // Malformed/unknown saved follower IDs fall through cleanly without throwing or inventing entries.
  returned.game.profile.lastQuickParty = { lead: "zhao-yun", followers: ["unknown-hero", "zhao-yun"] };
  const fallback = followerCatalogModel(returned.game);
  assert.equal(fallback.scope, "campaign-solo");
  assert.deepEqual(fallback.followers, []);
});

test("issue #171: return-visit Menu button opens readable follower catalog for saved party and empty Campaign", () => {
  const storage = memoryStorage();
  const first = mountView(storage, "en");
  const party = quickParty("zhao-yun", "hu-sanniang", "lu-zhishen");
  first.game.start(party.lead, "quickplay", "jade-gate", party);

  // Simulate return session on Menu after reload.
  const returned = mountView(storage, "en");
  assert.equal(returned.game.mode, "menu");
  assert.equal(returned.nodes["open-followers"].textContent, "Followers 2");
  returned.nodes["open-followers"].onclick();

  assert.equal(returned.nodes.overlay.hidden, false);
  assert.equal(returned.nodes["modal-title"].textContent, "Follower catalog");
  assert.match(returned.nodes["modal-copy"].textContent, /remembered Quick Play companions.*no separate duel HP/i);
  const savedRows = readChoices(returned.nodes);
  assert.ok(savedRows.some((t) => t.includes("FOLLOWERS · CATALOG ONLY · 2")));
  assert.ok(savedRows.some((t) => t.includes("Hu Sanniang") && t.includes("Catalog only · no duel HP")));
  assert.ok(savedRows.some((t) => t.includes("Lu Zhishen") && t.includes("Catalog only · no duel HP")));
  assert.deepEqual(returned.nodes["modal-actions"].children.map((b) => b.textContent), ["Close"]);
  returned.nodes["modal-actions"].children[0].onclick();
  assert.equal(returned.nodes.overlay.hidden, true);
  assert.equal(returned.game.mode, "menu");

  // Fresh empty Campaign profile shows honest empty state in EN & JA without English leaks.
  const fresh = mountView(memoryStorage(), "en");
  assert.equal(fresh.nodes["open-followers"].textContent, "Followers");
  fresh.nodes["open-followers"].onclick();
  assert.match(fresh.nodes["modal-copy"].textContent, /No followers travel with you in Campaign/i);
  assert.ok(readChoices(fresh.nodes).some((t) => t.includes("No followers travel with you on this journey.")));
  fresh.game.setSetting("language", "ja");
  for (const line of [fresh.nodes["modal-title"].textContent, fresh.nodes["modal-copy"].textContent, ...readChoices(fresh.nodes)]) {
    assert.doesNotMatch(line, /[A-Za-z]{3,}/, `JA empty follower catalog leaked English: ${line}`);
  }
  fresh.nodes["modal-actions"].children[0].onclick();
  assert.equal(fresh.nodes.overlay.hidden, true);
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
  assert.ok(rowsEn.some((t) => t.includes("FOLLOWERS · CATALOG ONLY · 2")));
  assert.ok(rowsEn.some((t) => t.includes("Zhao Yun") && t.includes("Fights duels one-on-one.")));
  assert.ok(rowsEn.some((t) => t.includes("Hu Sanniang") && t.includes("Catalog only · no duel HP")));
  assert.ok(rowsEn.some((t) => t.includes("Lu Zhishen") && t.includes("Catalog only · no duel HP")));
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
  assert.ok(rowsJa.some((t) => t.includes("従者（名簿のみ） · 2")));
  assert.ok(rowsJa.some((t) => t.includes("扈三娘") && t.includes("名簿のみ")));
  assert.ok(rowsJa.some((t) => t.includes("魯智深") && t.includes("名簿のみ")));
  assert.deepEqual(run.nodes["modal-actions"].children.map((b) => b.textContent), ["閉じる"]);

  // Close -> Pause -> Resume returns cleanly to exploring without altering unlocks.
  run.nodes["modal-actions"].children[0].onclick();
  assert.equal(run.game.mode, "paused");
  run.nodes["modal-actions"].children[0].onclick();
  assert.equal(run.game.mode, "exploring");

  // Direct #open-followers from exploring pauses the pass and Close resumes exploring cleanly.
  run.nodes["open-followers"].onclick();
  assert.equal(run.game.mode, "paused");
  assert.equal(run.view.followersOpen, true);
  assert.equal(run.view.followersPausedFromPass, true);
  run.nodes["modal-actions"].children[0].onclick();
  assert.equal(run.game.mode, "exploring");
  assert.equal(run.view.followersOpen, false);
  assert.equal(run.view.followersPausedFromPass, false);

  // Mode jump while followersOpen is true clears modal state cleanly.
  run.nodes["open-followers"].onclick();
  assert.equal(run.view.followersOpen, true);
  run.game.menu();
  assert.equal(run.game.mode, "menu");
  assert.equal(run.view.followersOpen, false);
  assert.equal(run.view.followersPausedFromPass, false);

  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), actsBefore);
  assert.equal(campaignActUnlocked(run.game.profile, "bamboo-crossing"), false);
});

test("issue #171: Campaign between encounters, mid-duel pause exclusion, and no Assist duel verbs", () => {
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
  assert.ok(rows.some((t) => t.includes("Mu Guiying") && t.includes("Catalog companion · no duel HP")));
  assert.deepEqual(run.nodes["modal-actions"].children.map((b) => b.textContent), ["Close"]);
  run.nodes["modal-actions"].children[0].onclick();
  run.nodes["modal-actions"].children[0].onclick();
  assert.equal(run.game.mode, "exploring");

  // Mid-duel pause must NOT show Followers and must keep Return to roster at index 1.
  run.game.beginDuel(0);
  assert.equal(run.game.mode, "playing");
  run.game.pause();
  assert.equal(run.game.mode, "paused");
  assert.equal(run.game.pausedFrom, "playing");
  assert.equal(run.nodes["modal-actions"].children[1].textContent, "Return to roster");
  assert.equal(
    run.nodes["modal-actions"].children.some((b) => b.textContent === "Followers"),
    false,
    "Mid-duel pause must not expose Followers",
  );

  // Static HTML contract: no Assist or tag-in duel action verb added.
  const duelActions = [...html.matchAll(/data-action="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(
    duelActions.some((a) => /assist|tag|follower/i.test(a)),
    false,
    `duel actions must not add Assist/tag-in controls: ${duelActions.join(", ")}`,
  );
  assert.equal(campaignActUnlocked(run.game.profile, "bamboo-crossing"), false);
});
