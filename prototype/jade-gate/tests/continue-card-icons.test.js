import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CONTINUE_CARD_ICONS, continueLandingCard, continueLandingItems } from "../src/domain/continue-landing.js";
import { campaignActUnlocked } from "../src/domain/unlocks.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { GameSession } from "../src/domain/session.js";
import { SaveStore } from "../src/platform/save-store.js";
import { GameView } from "../src/presentation/view.js";
import { translate } from "../src/locales/i18n.js";
import { memoryStorage } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function mountRealChildrenDom(storage = memoryStorage(), language = "en") {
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
      remove() {}, querySelector() { return makeEl(); }, querySelectorAll: () => [],
      focus() {}, scrollIntoView() {},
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

test("issue #237: continueLandingCard exposes 3 icon-led items matching existing Continue card text verbatim", () => {
  const svgs = new Set(Object.values(CONTINUE_CARD_ICONS));
  assert.equal(svgs.size, 3);
  for (const svg of svgs) assert.match(svg, /^<svg\b[^>]*aria-hidden="true"/);
  assert.deepEqual(continueLandingItems(null), []);

  const storage = memoryStorage();
  const run = mountRealChildrenDom(storage, "en");
  run.game.start("zhao-yun", "campaign", "jade-gate");
  while (run.game.mode === "dialogue") run.game.advanceDialogue(true);
  const boundaryHp = run.game.g.p.hp;
  const idx = run.game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(run.game.beginDuel(idx), true);
  run.game.g.p.hp = 1;
  run.game.pause();
  run.game.menu();

  const ret = mountRealChildrenDom(storage, "en");
  ret.nodes.continue.onclick();
  // Continue restore semantics stay untouched (boundary HP restored, mid-duel HP discarded, Act II stays locked).
  assert.equal(ret.game.g.p.hp, boundaryHp);
  assert.equal(ret.game.g.duel, null);
  assert.equal(campaignActUnlocked(ret.game.profile, "bamboo-crossing"), false);

  const card = continueLandingCard(ret.game);
  assert.equal(card.items.length, 3);
  assert.deepEqual(card.items.map((i) => i.id), ["location", "result", "next"]);
  assert.deepEqual(card.items.map((i) => i.label), ["Location", "Last result", "Next step"]);
  assert.equal(card.items[0].value, card.place);
  assert.equal(card.items[1].value, card.lastCompleted);
  assert.equal(card.items[2].value, card.nextStep);

  const rows = ret.nodes.choices.children;
  assert.equal(rows.length, 3);
  for (let i = 0; i < 3; i++) {
    assert.equal(rows[i].tagName, "DIV");
    assert.equal(rows[i].getAttribute("role"), "group");
    assert.equal(rows[i].dataset.continueItem, card.items[i].id);
    assert.match(rows[i].children[0].innerHTML, /<svg\b/);
    assert.equal(rows[i].children[1].children[0].textContent, card.items[i].label);
    assert.equal(rows[i].children[1].children[1].textContent, card.items[i].value);
    assert.equal(rows[i].getAttribute("aria-label"), card.items[i].line);
  }
  ret.nodes["modal-actions"].children[0].onclick();
  assert.equal(ret.game.continueLanding, false);
  assert.equal(ret.game.mode, "exploring");
});

test("issue #237: post-encounter, waystation, dialogue, and map states keep exact Continue card values in all 3 items", () => {
  const act = { name: "The Jade Gate", encounters: [{ id: "e1", title: "Break the vanguard" }, { id: "e2", title: "Hold the arch" }] };
  const cases = [
    {
      session: { mode: "upgrade", act, encounter: act.encounters[0], g: { encounterIndex: 0 } },
      expected: ["The Jade Gate", "Break the vanguard", "Choose a discipline"],
    },
    {
      session: { mode: "waystation", act, encounter: act.encounters[1], g: { encounterIndex: 1 } },
      expected: ["The Tea House", "Hold the arch", "Rest at the Tea House"],
    },
    {
      session: { mode: "dialogue", act, encounter: act.encounters[0], g: { encounterIndex: 0 } },
      expected: ["The Jade Gate", "None yet", "Continue the story"],
    },
    {
      session: { mode: "map", act, encounter: act.encounters[0], g: { encounterIndex: 0, map: { pendingCurios: ["c1"] } } },
      expected: ["The Jade Gate", "Break the vanguard", "Finish the wayside offer"],
    },
    {
      session: { mode: "map", act, encounter: act.encounters[0], g: { encounterIndex: 0, map: {} } },
      expected: ["The Jade Gate", "Break the vanguard", "Choose the next path"],
    },
  ];
  for (const { session, expected } of cases) {
    const card = continueLandingCard(session);
    assert.deepEqual(card.items.map((i) => i.value), expected);
    assert.deepEqual([card.place, card.lastCompleted, card.nextStep], expected);
  }
  assert.equal(continueLandingCard({ mode: "exploring", act, g: { runMode: "quickplay" } }), null);
  assert.equal(continueLandingCard({ mode: "menu", act, g: {} }), null);
});

test("issue #237: Japanese Continue card renders three localized icon-led items with zero English leaks", () => {
  const storage = memoryStorage();
  const first = mountRealChildrenDom(storage, "ja");
  first.game.start("zhao-yun", "campaign", "jade-gate");
  while (first.game.mode === "dialogue") first.game.advanceDialogue(true);
  first.game.menu();

  const ret = mountRealChildrenDom(storage, "ja");
  ret.nodes.continue.onclick();
  const rows = ret.nodes.choices.children;
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => r.children[1].children[0].textContent), ["場所", "直前の結果", "次の行動"]);
  for (const r of rows) {
    assert.match(r.children[0].innerHTML, /<svg\b/);
    const val = r.children[1].children[1].textContent;
    assert.ok(val.length > 0);
    assert.doesNotMatch(val, /[A-Za-z]{3,}/);
  }
  for (const k of ["Location", "Last result", "Next step"]) {
    assert.doesNotMatch(translate(k, "ja"), /[A-Za-z]{3,}/);
  }
});
