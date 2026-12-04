import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DuelView,
  ACTION_TIERS,
  nextActionTier,
  summarizeTierStates,
} from "../src/presentation/duel-view.js";
import { translate } from "../src/locales/i18n.js";
import { session, quickParty } from "./helpers.js";

function makeNode(id = "", extra = {}) {
  const attrs = new Map();
  const listeners = new Map();
  const classSet = new Set();
  const node = {
    id,
    tagName: "DIV",
    hidden: false,
    disabled: false,
    open: true,
    tabIndex: 0,
    textContent: "",
    innerHTML: "",
    className: "",
    dataset: {},
    style: {
      setProperty() {},
      removeProperty() {},
    },
    classList: {
      add: (...c) => c.forEach((x) => classSet.add(x)),
      remove: (...c) => c.forEach((x) => classSet.delete(x)),
      toggle: (c, force) => (force === undefined ? (classSet.has(c) ? classSet.delete(c) : classSet.add(c)) : (force ? classSet.add(c) : classSet.delete(c))),
      contains: (c) => classSet.has(c),
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) ?? null,
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    removeEventListener: (ev, fn) => {
      const list = listeners.get(ev);
      if (!list) return;
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    dispatch: (ev, payload) => {
      for (const fn of listeners.get(ev) || []) fn(payload);
    },
    replaceChildren() {},
    appendChild(child) { return child; },
    remove() {},
    scrollIntoView() {},
    querySelector: () => makeNode(),
    querySelectorAll: () => [],
    ...extra,
  };
  return node;
}

function mountMobileDuel(game) {
  const nodes = {};
  const actionDefs = [
    ["card-attack", "attack", "core"],
    ["card-guard", "guard", "core"],
    ["card-technique", "technique", "core"],
    ["card-tea", "tea", "core"],
    ["card-signature", "signature", "special"],
    ["card-burst", "burst", "special"],
    ["card-parry", "parry", "special"],
    ["card-ultimate", "ultimate", "special"],
    ["card-aerial", "aerial", "tactical"],
    ["card-awaken", "awaken", "tactical"],
    ["card-breaker", "breaker", "tactical"],
    ["card-mirage", "mirage", "tactical"],
  ];
  const actionButtons = actionDefs.map(([id, action, tier]) => {
    const btn = makeNode(id, { tagName: "BUTTON", dataset: { action, tier } });
    nodes[id] = btn;
    return btn;
  });
  const assistBtn = makeNode("card-assist", { tagName: "BUTTON", dataset: { tier: "special" } });
  nodes["card-assist"] = assistBtn;

  const tierTabs = ACTION_TIERS.map((tier) => {
    const countEl = makeNode(`tier-count-${tier}`, { tagName: "EM" });
    nodes[`tier-count-${tier}`] = countEl;
    const tab = makeNode(`tier-tab-${tier}`, {
      tagName: "BUTTON",
      dataset: { tierTab: tier },
      querySelector: (sel) => (sel === ".tier-count" ? countEl : null),
    });
    nodes[`tier-tab-${tier}`] = tab;
    return tab;
  });

  const stanceButtons = ["jade", "gale", "mirror"].map((s) =>
    makeNode(`stance-${s}`, { tagName: "BUTTON", dataset: { stance: s } }),
  );
  const body = makeNode("body", { tagName: "BODY" });
  const getOrMake = (id) => {
    if (!nodes[id]) nodes[id] = makeNode(id);
    return nodes[id];
  };
  const doc = {
    body,
    hidden: false,
    getElementById: (id) => getOrMake(id),
    createElement: (tag) => makeNode("", { tagName: tag.toUpperCase() }),
    querySelectorAll: (sel) => {
      if (sel === "[data-action]") return actionButtons;
      if (sel === "[data-tier-tab]") return tierTabs;
      if (sel === "[data-stance]") return stanceButtons;
      return [];
    },
    addEventListener() {},
    removeEventListener() {},
  };
  const view = new DuelView(game, doc);
  return { view, nodes, tierTabs, actionButtons, doc };
}

test("mobile tier helpers: ACTION_TIERS order, edge-clamped swipe stepping, and state summary", () => {
  assert.deepEqual(ACTION_TIERS, ["core", "special", "tactical"]);
  assert.equal(nextActionTier("core", -1), "core");
  assert.equal(nextActionTier("core", 1), "special");
  assert.equal(nextActionTier("special", 1), "tactical");
  assert.equal(nextActionTier("tactical", 1), "tactical");
  assert.equal(nextActionTier("tactical", -1), "special");
  assert.equal(nextActionTier("unknown", 1), "special");

  const summary = summarizeTierStates([
    { dataset: { tier: "core", ready: "true", recommended: "false" }, hidden: false, disabled: false },
    { dataset: { tier: "core", ready: "false", recommended: "false" }, hidden: false, disabled: true },
    { dataset: { tier: "special", ready: "true", recommended: "false" }, hidden: false, disabled: false },
    { dataset: { tier: "special", ready: "true", recommended: "false" }, hidden: true, disabled: false },
    { dataset: { tier: "tactical", ready: "false", recommended: "true" }, hidden: false, disabled: false },
    { dataset: { tier: "tactical", ready: "false", recommended: "true" }, hidden: false, disabled: true },
  ]);
  assert.deepEqual(summary.core, { visible: 2, enabled: 1, ready: 1, recommended: 0 });
  assert.deepEqual(summary.special, { visible: 1, enabled: 1, ready: 1, recommended: 0 });
  assert.deepEqual(summary.tactical, { visible: 2, enabled: 1, ready: 0, recommended: 1 });
});

test("DuelView mobile tiered deck: tab click, horizontal swipe, ready/recommended badges, and intent expand", () => {
  const game = session();
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  const meleeIdx = game.g.roam.field.findIndex((f) => !f.ranged);
  assert.equal(game.beginDuel(meleeIdx), true);
  const { view, nodes, doc } = mountMobileDuel(game);

  // Active duel sets body class & starts on Core tier
  assert.equal(doc.body.classList.contains("duel-mobile-active"), true);
  assert.equal(view.activeTier, "core");
  assert.equal(nodes["duel-actions"].dataset.activeTier, "core");
  assert.equal(nodes["tier-tab-core"].getAttribute("aria-selected"), "true");
  assert.equal(nodes["tier-tab-special"].getAttribute("aria-selected"), "false");

  // Full Flow + enemy guard intent lights up Special (ready) and Tactical (recommended for Breaker!)
  game.g.p.flow = 100;
  game.g.enemies[0].pattern = ["guard"];
  game.g.enemies[0].step = 0;
  game.bus.emit("card:changed", game.g);
  assert.equal(nodes["tier-tab-special"].dataset.hasReady, "true");
  assert.equal(nodes["tier-tab-tactical"].dataset.hasRecommended, "true");
  assert.match(nodes["tier-count-core"].textContent, /^\d+\/4$/);
  assert.match(nodes["tier-count-special"].textContent, /^\d+\/5$/);
  assert.match(nodes["tier-count-tactical"].textContent, /^\d+\/4$/);

  // Clicking a tab switches active tier cleanly
  nodes["tier-tab-special"].onclick();
  assert.equal(view.activeTier, "special");
  assert.equal(nodes["duel-actions"].dataset.activeTier, "special");
  assert.equal(nodes["tier-tab-special"].getAttribute("aria-selected"), "true");
  assert.equal(nodes["tier-tab-core"].getAttribute("aria-selected"), "false");

  // Horizontal touch swipe left advances special -> tactical; vertical scroll is ignored
  nodes["duel-actions"].dispatch("touchstart", { changedTouches: [{ clientX: 260, clientY: 500 }] });
  nodes["duel-actions"].dispatch("touchend", { changedTouches: [{ clientX: 250, clientY: 400 }] });
  assert.equal(view.activeTier, "special", "vertical swipe must not switch tier tabs");

  nodes["duel-actions"].dispatch("touchstart", { changedTouches: [{ clientX: 280, clientY: 500 }] });
  nodes["duel-actions"].dispatch("touchend", { changedTouches: [{ clientX: 190, clientY: 508 }] });
  assert.equal(view.activeTier, "tactical", "left horizontal swipe advances to tactical");

  nodes["duel-actions"].dispatch("touchstart", { changedTouches: [{ clientX: 120, clientY: 500 }] });
  nodes["duel-actions"].dispatch("touchend", { changedTouches: [{ clientX: 210, clientY: 495 }] });
  assert.equal(view.activeTier, "special", "right horizontal swipe steps back to special");

  // Tapping intent-badge toggles mobile expanded detail state
  nodes["intent-badge"].onclick();
  assert.equal(nodes["intent-badge"].dataset.expanded, "true");
  nodes["intent-badge"].onclick();
  assert.equal(nodes["intent-badge"].dataset.expanded, "false");

  // Dispose removes body class cleanly
  view.dispose();
  assert.equal(doc.body.classList.contains("duel-mobile-active"), false);
});

test("mobile tier tab labels are localized cleanly in Japanese and wired in HTML/CSS", () => {
  assert.equal(translate("Action categories", "ja"), "行動カテゴリ");
  assert.equal(translate("Core", "ja"), "基本");
  assert.equal(translate("Special", "ja"), "奥義");
  assert.equal(translate("Tactical", "ja"), "戦術");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /id="duel-tier-tabs"/);
  assert.match(html, /data-tier-tab="core"/);
  assert.match(html, /data-tier-tab="special"/);
  assert.match(html, /data-tier-tab="tactical"/);
});
