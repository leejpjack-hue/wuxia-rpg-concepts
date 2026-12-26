import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTS, actById } from "../src/content/campaign.js";
import { campaignTrackerModel } from "../src/domain/campaign-tracker.js";
import { campaignActUnlocked } from "../src/domain/unlocks.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { GameSession } from "../src/domain/session.js";
import { SaveStore } from "../src/platform/save-store.js";
import { GameView } from "../src/presentation/view.js";
import { memoryStorage } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function mountDom(storage = memoryStorage(), language = "en") {
  const game = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  if (language !== game.profile.settings.language) game.setSetting("language", language);
  const nodes = new Map();
  const makeEl = (tag = "div") => {
    const attrs = new Map(), classes = new Set();
    return {
      tagName: String(tag).toUpperCase(),
      children: [], textContent: "", hidden: false, disabled: false, inert: false, open: false,
      dataset: {}, className: "", innerHTML: "",
      style: { setProperty() {} },
      classList: {
        add(c) { classes.add(c); }, remove(c) { classes.delete(c); },
        toggle(c, on) { (on === undefined ? !classes.has(c) : on) ? classes.add(c) : classes.delete(c); },
        contains(c) { return classes.has(c); },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      addEventListener() {}, removeEventListener() {},
      replaceChildren(...items) { this.children = [...items]; },
      appendChild(child) { this.children.push(child); return child; },
      remove() {},
      querySelector(sel) {
        if (sel === "button:not(:disabled)") return nodes.get("modal-actions")?.children.find((b) => !b.disabled) || makeEl("button");
        return makeEl();
      },
      querySelectorAll: () => [],
      focus() {}, scrollIntoView() {},
      set innerHTML(v) { this._html = v; if (v === "") this.children = []; },
      get innerHTML() { return this._html || ""; },
    };
  };
  const doc = {
    getElementById: (id) => nodes.get(id) || null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    createElement: makeEl,
    documentElement: {}, body: makeEl("body"),
  };
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(m[1], makeEl());
  const view = new GameView(game, doc);
  view.setReady(true);
  return { game, view, nodes: Object.fromEntries(nodes) };
}

function collectText(el, out = []) {
  if (!el) return out;
  if (el.textContent) out.push(el.textContent);
  for (const c of el.children || []) collectText(c, out);
  return out;
}

function findByClass(el, cls, out = []) {
  if (!el) return out;
  if (String(el.className || "").split(/\s+/).includes(cls)) out.push(el);
  for (const c of el.children || []) findByClass(c, cls, out);
  return out;
}

test("issue #218: fresh Jade Gate campaign tracker lists exact ordered encounters with Current, Next, and Locked states", () => {
  const actsBefore = ACTS.map((a) => [a.id, a.available]);
  const fresh = mountDom(memoryStorage(), "en");
  const model = campaignTrackerModel(fresh.game);
  const jadeGate = actById("jade-gate");

  assert.equal(model.actId, "jade-gate");
  assert.equal(model.clearedCount, 0);
  assert.equal(model.totalCount, jadeGate.encounters.length);
  assert.deepEqual(model.nodes.map((n) => n.id), jadeGate.encounters.map((e) => e.id));
  assert.deepEqual(model.nodes.map((n) => n.status), ["current", "locked", "locked", "locked", "locked"]);
  assert.deepEqual(model.nodes.map((n) => n.isNext), [false, true, false, false, false]);
  assert.equal(model.hasRecap, false);
  assert.equal(fresh.nodes["open-tracker"].textContent, "Campaign tracker 0/5");

  fresh.nodes["open-tracker"].onclick();
  assert.equal(fresh.nodes.overlay.hidden, false);
  assert.equal(fresh.nodes["modal-title"].textContent, "The Jade Gate");
  const list = fresh.nodes.choices.children[0];
  assert.equal(list.children.length, 5);
  assert.equal(list.children[0].dataset.trackerStatus, "current");
  assert.equal(list.children[1].dataset.trackerStatus, "locked");
  assert.equal(list.children[1].dataset.trackerNext, "true");
  fresh.nodes["modal-actions"].children[0].onclick();
  assert.equal(fresh.nodes.overlay.hidden, true);
  assert.deepEqual(ACTS.map((a) => [a.id, a.available]), actsBefore);
});

test("issue #218: cleared encounters persist across #169 reload, link last-duel recap, and integrate with #172 Continue card", () => {
  const storage = memoryStorage();
  const run = mountDom(storage, "en");
  run.game.start("zhao-yun", "campaign", "jade-gate");
  while (run.game.mode === "dialogue") run.game.advanceDialogue(true);

  // Clear every vanguard rival so encounter 1 completes and records lastDuelRecap.
  let safety = 0;
  while (run.game.mode === "exploring" && !run.game.openAreaCleared("vanguard") && safety++ < 10) {
    const idx = run.game.g.roam.field.findIndex((r) => String(r.area).startsWith("vanguard") && !r.ranged);
    if (idx < 0) break;
    assert.equal(run.game.beginDuel(idx), true);
    run.game.g.enemies[0].hp = 1;
    assert.equal(run.game.combat.act("attack"), true);
    if (run.game.g.duel?.result?.pending) run.game.acknowledgeFirstDuelResult();
  }
  assert.equal(run.game.openAreaCleared("vanguard"), true);
  assert.ok(run.game.profile.lastDuelRecap, "last duel recap recorded");
  run.game.menu();

  // Second session from persisted SaveStore (#169).
  const returned = mountDom(storage, "en");
  const savedModel = campaignTrackerModel(returned.game);
  assert.equal(savedModel.source, "checkpoint");
  assert.equal(savedModel.clearedCount, 1);
  assert.deepEqual(savedModel.nodes.map((n) => n.status), ["cleared", "current", "locked", "locked", "locked"]);
  assert.equal(savedModel.nodes[0].hasRecap, true);
  assert.equal(savedModel.nodes[2].isNext, true);
  assert.equal(returned.nodes["open-tracker"].textContent, "Campaign tracker 1/5");

  // Continue landing card (#172/#237) keeps 3 icon items + Continue button and embeds the tracker bar in #modal-extra.
  returned.nodes.continue.onclick();
  assert.equal(returned.nodes.choices.children.length, 3);
  assert.deepEqual(returned.nodes["modal-actions"].children.map((b) => b.textContent), ["Continue"]);
  assert.equal(returned.nodes["modal-extra"].hidden, false);
  const openFromContinue = findByClass(returned.nodes["modal-extra"], "continue-tracker-open")[0];
  assert.ok(openFromContinue, "Continue landing card exposes Open tracker button");

  // Open tracker from Continue card -> Cleared node exposes View last duel -> opens recap -> Close returns to tracker -> Close returns to Continue card.
  openFromContinue.onclick();
  const trackerList = returned.nodes.choices.children[0];
  assert.equal(trackerList.children[0].dataset.trackerStatus, "cleared");
  const recapBtn = findByClass(trackerList.children[0], "tracker-recap-btn")[0];
  assert.ok(recapBtn, "Cleared encounter exposes View last duel link");
  recapBtn.onclick();
  assert.match(returned.nodes["modal-kicker"].textContent, /LAST DUEL/);

  // Close recap -> returns directly to Campaign tracker.
  returned.nodes["modal-actions"].children[0].onclick();
  assert.equal(returned.nodes["modal-kicker"].textContent, "CAMPAIGN TRACKER");
  // Close tracker -> returns cleanly to Continue landing card.
  returned.nodes["modal-actions"].children[0].onclick();
  assert.equal(returned.nodes["modal-title"].textContent, "Here's where you are");
  assert.equal(returned.game.continueLanding, true);
  assert.equal(campaignActUnlocked(returned.game.profile, "bamboo-crossing"), false);
});

test("issue #218: waystation and reclaimed acts mark all encounters cleared, and Japanese tracker leaks zero English", () => {
  const jadeGate = actById("jade-gate");
  const waystationModel = campaignTrackerModel({
    mode: "waystation",
    act: jadeGate,
    g: { runMode: "campaign", openField: { cleared: [] } },
    profile: { completedActs: [], checkpoint: null, lastDuelRecap: null },
  });
  assert.equal(waystationModel.clearedCount, jadeGate.encounters.length);
  assert.equal(waystationModel.currentIndex, -1);
  assert.ok(waystationModel.nodes.every((n) => n.status === "cleared"));

  // Japanese UI: Continue card tracker strip + full Campaign tracker modal leak zero English.
  const storage = memoryStorage();
  const ja = mountDom(storage, "ja");
  ja.game.start("zhao-yun", "campaign", "jade-gate");
  while (ja.game.mode === "dialogue") ja.game.advanceDialogue(true);
  const idx = ja.game.g.roam.field.findIndex((r) => String(r.area).startsWith("vanguard") && !r.ranged);
  ja.game.beginDuel(idx);
  ja.game.g.enemies[0].hp = 1;
  ja.game.combat.act("attack");
  if (ja.game.g.duel?.result?.pending) ja.game.acknowledgeFirstDuelResult();
  ja.game.menu();

  const retJa = mountDom(storage, "ja");
  retJa.nodes.continue.onclick();
  const extraTexts = collectText(retJa.nodes["modal-extra"]);
  assert.ok(extraTexts.length > 0);
  for (const t of extraTexts) assert.doesNotMatch(t, /[A-Za-z]{3,}/, `JA continue tracker leaked: ${t}`);

  findByClass(retJa.nodes["modal-extra"], "continue-tracker-open")[0].onclick();
  const modalTexts = [
    retJa.nodes["modal-kicker"].textContent,
    retJa.nodes["modal-title"].textContent,
    retJa.nodes["modal-copy"].textContent,
    ...collectText(retJa.nodes.choices),
    ...collectText(retJa.nodes["modal-actions"]),
  ];
  for (const t of modalTexts) assert.doesNotMatch(t, /[A-Za-z]{3,}/, `JA tracker modal leaked: ${t}`);
});
