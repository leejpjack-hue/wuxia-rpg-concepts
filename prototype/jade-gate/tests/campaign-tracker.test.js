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
    const attrs = new Map(), cls = new Set();
    return {
      tagName: String(tag).toUpperCase(), children: [], textContent: "", hidden: false, disabled: false, inert: false,
      dataset: {}, className: "", style: { setProperty() {} },
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), toggle: (c, on) => (on ?? !cls.has(c)) ? cls.add(c) : cls.delete(c), contains: (c) => cls.has(c) },
      setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: (k) => attrs.get(k) ?? null,
      addEventListener() {}, removeEventListener() {}, remove() {}, querySelectorAll: () => [], focus() {}, scrollIntoView() {},
      replaceChildren(...items) { this.children = [...items]; },
      appendChild(child) { this.children.push(child); return child; },
      querySelector: (s) => s === "button:not(:disabled)" ? (nodes.get("modal-actions")?.children.find((b) => !b.disabled) || makeEl("button")) : makeEl(),
      set innerHTML(v) { this._h = v; if (v === "") this.children = []; }, get innerHTML() { return this._h || ""; },
    };
  };
  const doc = { getElementById: (id) => nodes.get(id) || null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, createElement: makeEl, documentElement: {}, body: makeEl("body") };
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(m[1], makeEl());
  const view = new GameView(game, doc);
  view.setReady(true);
  return { game, view, nodes: Object.fromEntries(nodes) };
}

const textOf = (el, out = []) => { if (el?.textContent) out.push(el.textContent); for (const c of el?.children || []) textOf(c, out); return out; };
const byClass = (el, c, out = []) => { if (String(el?.className || "").split(/\s+/).includes(c)) out.push(el); for (const x of el?.children || []) byClass(x, c, out); return out; };

test("issue #218: fresh tracker shows ordered encounters, Pause access, and untouched Act gates", () => {
  const actsBefore = ACTS.map((a) => [a.id, a.available]);
  const fresh = mountDom(memoryStorage(), "en");
  const model = campaignTrackerModel(fresh.game);
  assert.equal(model.actId, "jade-gate");
  assert.equal(model.clearedCount, 0);
  assert.deepEqual(model.nodes.map((n) => n.id), actById("jade-gate").encounters.map((e) => e.id));
  assert.deepEqual(model.nodes.map((n) => n.status), ["current", "locked", "locked", "locked", "locked"]);
  assert.deepEqual(model.nodes.map((n) => n.isNext), [false, true, false, false, false]);
  assert.equal(fresh.nodes["open-tracker"].textContent, "Campaign tracker 0/5");

  fresh.nodes["open-tracker"].onclick();
  assert.equal(fresh.nodes.overlay.hidden, false);
  assert.equal(fresh.nodes.choices.children[0].children.length, 5);
  fresh.nodes["modal-actions"].children[0].onclick();
  assert.equal(fresh.nodes.overlay.hidden, true);

  fresh.game.start("zhao-yun", "campaign", "jade-gate");
  while (fresh.game.mode === "dialogue") fresh.game.advanceDialogue(true);
  fresh.game.pause();
  fresh.nodes["modal-actions"].children.find((b) => b.textContent === "Campaign tracker").onclick();
  assert.equal(fresh.nodes["modal-kicker"].textContent, "CAMPAIGN TRACKER");
  fresh.nodes["modal-actions"].children[0].onclick();
  assert.equal(fresh.nodes["modal-kicker"].textContent, "A MOMENT OF STILLNESS");
  assert.deepEqual(ACTS.map((a) => [a.id, a.available]), actsBefore);
});

test("issue #218: cleared encounters persist across #169 reload, link recap, and integrate with #172 Continue card", () => {
  const storage = memoryStorage();
  const run = mountDom(storage, "en");
  run.game.start("zhao-yun", "campaign", "jade-gate");
  while (run.game.mode === "dialogue") run.game.advanceDialogue(true);
  for (let n = 0; run.game.mode === "exploring" && !run.game.openAreaCleared("vanguard") && n < 10; n++) {
    const idx = run.game.g.roam.field.findIndex((r) => String(r.area).startsWith("vanguard") && !r.ranged);
    if (idx < 0) break;
    assert.equal(run.game.beginDuel(idx), true);
    run.game.g.enemies[0].hp = 1;
    assert.equal(run.game.combat.act("attack"), true);
    if (run.game.g.duel?.result?.pending) run.game.acknowledgeFirstDuelResult();
  }
  assert.equal(run.game.openAreaCleared("vanguard"), true);
  run.game.menu();

  const ret = mountDom(storage, "en");
  const saved = campaignTrackerModel(ret.game);
  assert.equal(saved.source, "checkpoint");
  assert.deepEqual(saved.nodes.map((x) => x.status), ["cleared", "current", "locked", "locked", "locked"]);
  assert.equal(saved.nodes[0].hasRecap, true);
  assert.equal(saved.nodes[2].isNext, true);
  assert.equal(ret.nodes["open-tracker"].textContent, "Campaign tracker 1/5");

  ret.nodes.continue.onclick();
  assert.equal(ret.nodes.choices.children.length, 3);
  assert.deepEqual(ret.nodes["modal-actions"].children.map((b) => b.textContent), ["Continue"]);
  assert.equal(ret.nodes["modal-extra"].hidden, false);

  byClass(ret.nodes["modal-extra"], "continue-tracker-open")[0].onclick();
  byClass(ret.nodes.choices.children[0].children[0], "tracker-recap-btn")[0].onclick();
  assert.match(ret.nodes["modal-kicker"].textContent, /LAST DUEL/);
  ret.nodes["modal-actions"].children[0].onclick();
  assert.equal(ret.nodes["modal-kicker"].textContent, "CAMPAIGN TRACKER");
  ret.nodes["modal-actions"].children[0].onclick();
  assert.equal(ret.nodes["modal-title"].textContent, "Here's where you are");
  assert.equal(ret.game.continueLanding, true);
  assert.equal(campaignActUnlocked(ret.game.profile, "bamboo-crossing"), false);
});

test("issue #218: defeat recap stays off Cleared nodes, legacy/waystation/Quick Play hold true, and JA leaks zero English", () => {
  const defeat = campaignTrackerModel({
    mode: "menu",
    profile: { completedActs: [], checkpoint: { actId: "jade-gate", stage: "combat", encounterIndex: 1, openField: ["vanguard"], map: null }, lastDuelRecap: { opponent: "Ashen Archer", opponentKind: "archer", won: false, reason: "Defeated", actId: "jade-gate", turns: 3 } },
  });
  assert.equal(defeat.nodes[0].hasRecap, false);
  assert.equal(defeat.nodes[1].hasRecap, true);

  const legacy = campaignTrackerModel({ mode: "menu", profile: { completedActs: [], checkpoint: { actId: "jade-gate", stage: "upgrade", encounterIndex: 1, openField: null, map: null }, lastDuelRecap: null } });
  assert.deepEqual(legacy.nodes.map((x) => x.status), ["cleared", "cleared", "current", "locked", "locked"]);
  assert.equal(legacy.nodes[3].isNext, true);

  const way = campaignTrackerModel({ mode: "waystation", act: actById("jade-gate"), g: { runMode: "campaign", openField: { cleared: [] } }, profile: { completedActs: [], checkpoint: null, lastDuelRecap: null } });
  assert.equal(way.clearedCount, 5);
  assert.equal(way.currentIndex, -1);

  const qp = campaignTrackerModel({ mode: "exploring", act: actById("bamboo-crossing"), g: { runMode: "quickplay", openField: { cleared: ["bamboo-ambush"] } }, profile: { completedActs: ["jade-gate"], checkpoint: null, lastDuelRecap: null } });
  assert.equal(qp.actId, "jade-gate");
  assert.equal(qp.clearedCount, 5);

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
  for (const t of textOf(retJa.nodes["modal-extra"])) assert.doesNotMatch(t, /[A-Za-z]{3,}/);
  byClass(retJa.nodes["modal-extra"], "continue-tracker-open")[0].onclick();
  for (const t of [retJa.nodes["modal-kicker"].textContent, retJa.nodes["modal-title"].textContent, retJa.nodes["modal-copy"].textContent, ...textOf(retJa.nodes.choices), ...textOf(retJa.nodes["modal-actions"])]) {
    assert.doesNotMatch(t, /[A-Za-z]{3,}/);
  }
  retJa.game.setSetting("language", "en");
  assert.equal(retJa.nodes["modal-kicker"].textContent, "CAMPAIGN TRACKER");
});
