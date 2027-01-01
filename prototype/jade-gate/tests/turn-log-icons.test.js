import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EXCHANGE_ACTION_ICONS,
  EXCHANGE_ACTION_LABELS,
  buildExchangeLog,
  exchangeActionIconKey,
  formatExchangeLine,
  formatShortExchangeLine,
} from "../src/domain/exchange-log.js";
import { translate } from "../src/locales/i18n.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { session } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const noop = () => {};

function mountDuel(language = "en") {
  const game = session();
  game.setSetting("language", language);
  game.setSetting("reducedMotion", true);
  game.setSetting("tutorSkipped", true);
  const nodes = new Map(), mk = (id = "", tag = "DIV") => {
    const a = new Map(), c = new Set();
    return {
      id, tagName: tag, children: [], textContent: "", hidden: false, disabled: false, open: true, dataset: {}, className: "",
      style: { setProperty: noop, removeProperty: noop },
      classList: { add: (k) => c.add(k), remove: (k) => c.delete(k), toggle: (k, on) => (on ?? !c.has(k)) ? c.add(k) : c.delete(k), contains: (k) => c.has(k) },
      setAttribute: (k, v) => a.set(k, String(v)), getAttribute: (k) => a.get(k) ?? null, removeAttribute: (k) => a.delete(k),
      addEventListener: noop, removeEventListener: noop, replaceChildren(...xs) { this.children = xs; }, appendChild(x) { this.children.push(x); return x; },
      remove: noop, querySelector: () => mk(), querySelectorAll: () => [], focus: noop, scrollIntoView: noop,
      set innerHTML(v) { this._h = v; if (v === "") this.children = []; }, get innerHTML() { return this._h || ""; },
    };
  };
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(m[1], mk(m[1]));
  const duel = new DuelView(game, { getElementById: (id) => nodes.get(id) || null, querySelectorAll: () => [], addEventListener: noop, removeEventListener: noop, createElement: (t) => mk("", t.toUpperCase()), documentElement: {}, body: mk("body", "BODY") });
  return { game, duel, nodes: Object.fromEntries(nodes) };
}

test("issue #230: action icons map strike, guard, technique, tea, and stunned, and shorten text only by removing repeated action names", () => {
  assert.equal(exchangeActionIconKey(null), null);
  assert.equal(exchangeActionIconKey({}), null);
  assert.equal(exchangeActionIconKey({ heroAction: "stunned" }), "stunned");
  for (const act of ["attack", "guard", "tea", "technique"]) {
    assert.equal(exchangeActionIconKey({ heroCard: "Stunned", heroAction: act }), "stunned");
  }
  for (const k of ["strike", "guard", "technique", "tea", "stunned"]) {
    assert.match(EXCHANGE_ACTION_ICONS[k], /^<svg[\s\S]*<\/svg>$/);
    assert.ok(EXCHANGE_ACTION_LABELS[k]);
    assert.doesNotMatch(translate(EXCHANGE_ACTION_LABELS[k], "ja"), /[A-Za-z]{3,}/, `JA label missing for ${k}`);
  }

  const samples = [
    { key: "strike", ex: { heroCard: "Strike", heroAction: "attack", rivalName: "Ashen Swordsman", rivalMove: "Weapon strike", rivalOutcome: "replied", heroHpAfter: 88, rivalHpAfter: 22, heroHpDelta: -12, rivalHpDelta: -18, heroFlowDelta: 12, replyDeltas: { heroHpDelta: -12 } }, expectShort: "Hit Ashen Swordsman — they took 18 HP; you took 12 HP, +12 Flow." },
    { key: "guard", ex: { heroCard: "Guard", heroAction: "guard", rivalName: "Ashen Swordsman", rivalMove: "Weapon strike", rivalOutcome: "replied", heroHpAfter: 96, rivalHpAfter: 40, heroHpDelta: -4, heroFlowDelta: 20, replyDeltas: { heroHpDelta: -4 } }, expectShort: "Blocked Ashen Swordsman's Weapon strike — took 4 HP, +20 Flow." },
    { key: "guard", ex: { heroCard: "Guard", heroAction: "guard", rivalName: "Ashen Swordsman", rivalMove: "Iron guard", rivalOutcome: "guarded", heroHpAfter: 100, rivalHpAfter: 40, heroHpDelta: 0, heroFlowDelta: 20 }, expectShort: "Met Ashen Swordsman's Iron guard — took 0 HP, +20 Flow." },
    { key: "guard", ex: { heroCard: "Guard", heroAction: "guard", rivalName: "Ashen Priest", rivalMove: "Ashen resolve", rivalOutcome: "mended", heroHpAfter: 100, rivalHpAfter: 40, heroHpDelta: 0, heroFlowDelta: 20 }, expectShort: "Held — Ashen Priest mended, took 0 HP, +20 Flow." },
    { key: "technique", ex: { heroCard: "Technique", heroAction: "technique", rivalName: "Ashen Swordsman", rivalMove: "Iron guard", rivalOutcome: "guarded", heroHpAfter: 96, rivalHpAfter: 10, rivalHpDelta: -30, heroFlowDelta: -40 }, expectShort: "Hit Ashen Swordsman's Iron guard — they took 30 HP, -40 Flow." },
    { key: "technique", ex: { heroCard: "Dragon Rush", heroAction: "technique", rivalName: "Ashen Swordsman", rivalMove: "Weapon strike", rivalOutcome: "replied", heroHpAfter: 84, rivalHpAfter: 10, heroHpDelta: -12, rivalHpDelta: -30, heroFlowDelta: -40, replyDeltas: { heroHpDelta: -12 } }, expectShort: "Dragon Rush hit Ashen Swordsman — they took 30 HP; you took 12 HP, -40 Flow." },
    { key: "technique", ex: { heroCard: "Guard Breaker", heroAction: "breaker", rivalName: "Ashen Swordsman", rivalMove: "Iron guard", rivalOutcome: "guarded", heroHpAfter: 96, rivalHpAfter: 10, rivalHpDelta: -30, heroFlowDelta: -20 }, expectShort: "Guard Breaker hit Ashen Swordsman's Iron guard — they took 30 HP, -20 Flow." },
    { key: "technique", ex: { heroCard: "Strike Wave", heroAction: "burst", rivalName: "Ashen Swordsman", rivalMove: null, rivalOutcome: "stunned", heroHpAfter: 96, rivalHpAfter: 10, rivalHpDelta: -22, heroFlowDelta: -15 }, expectShort: "Strike Wave hit Ashen Swordsman — they took 22 HP and could not reply, -15 Flow." },
    { key: "tea", ex: { heroCard: "Healing tea", heroAction: "tea", rivalName: "Ashen Swordsman", rivalMove: "Weapon strike", rivalOutcome: "replied", heroHpAfter: 90, rivalHpAfter: 40, heroHpDelta: 18, cardDeltas: { heroHpDelta: 30 }, replyDeltas: { heroHpDelta: -12 } }, expectShort: "Restored 30 HP — Ashen Swordsman's Weapon strike hit you for 12 HP." },
    { key: "tea", ex: { heroCard: "Healing tea", heroAction: "tea", rivalName: "Ashen Swordsman", rivalMove: "Iron guard", rivalOutcome: "guarded", heroHpAfter: 100, rivalHpAfter: 40, heroHpDelta: 30, cardDeltas: { heroHpDelta: 30 } }, expectShort: "Restored 30 HP — Ashen Swordsman held guard." },
    { key: "stunned", ex: { heroCard: "Stunned", heroAction: "attack", rivalName: "Ashen Swordsman", rivalMove: "Weapon strike", rivalOutcome: "replied", heroHpAfter: 70, rivalHpAfter: 40, heroHpDelta: -12, heroFlowDelta: 0, replyDeltas: { heroHpDelta: -12 } }, expectShort: "You were stunned — Ashen Swordsman's Weapon strike hit you for 12 HP, 0 Flow." },
  ];

  for (const { key, ex, expectShort } of samples) {
    assert.equal(exchangeActionIconKey(ex), key);
    const shortLine = formatShortExchangeLine(ex);
    assert.equal(shortLine, expectShort);
    assert.ok(shortLine.length <= formatExchangeLine(ex).length);
    if (ex.heroCard !== "Guard Breaker" && ex.heroCard !== "Strike Wave") {
      assert.doesNotMatch(translate(shortLine, "ja"), /[A-Za-z]{3,}/, `JA leak in shortened line: ${shortLine}`);
    }
  }

  // Lethal #173 why sentences stay untouched (out of scope: rewriting why vocabulary).
  const lethalWin = { heroCard: "Strike", heroAction: "attack", rivalName: "Ashen Swordsman", rivalOutcome: "defeated", heroHpAfter: 80, rivalHpAfter: 0 };
  assert.equal(formatShortExchangeLine(lethalWin, { won: true, reason: "You win: your Strike dropped Ashen Swordsman." }), "You win: your Strike dropped Ashen Swordsman.");
  const lethalLoss = { heroCard: "Guard", heroAction: "guard", rivalName: "Ashen Swordsman", rivalMove: "Heavy strike", rivalOutcome: "replied", heroHpAfter: 0, rivalHpAfter: 20 };
  assert.equal(formatShortExchangeLine(lethalLoss, { won: false, reason: "You lose: Ashen Swordsman's Heavy strike dropped you." }), "You lose: Ashen Swordsman's Heavy strike dropped you.");
  assert.doesNotMatch(html, /id="duel-exchange-icon"[^>]*role="img"/, "Static hidden icon placeholder must not declare empty role=img");
});

test("issue #230: DuelView renders one accessible SVG icon per log entry across Strike, Guard, Tea, and Technique in EN & JA", () => {
  const { game, nodes } = mountDuel("en");
  game.start("zhao-yun", "campaign", "jade-gate");
  while (game.mode === "dialogue") game.advanceDialogue(true);
  const idx = game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(game.beginDuel(idx), true);
  game.g.enemies[0].hp = game.g.enemies[0].maxHp = 500;

  assert.equal(game.combat.act("guard"), true);
  assert.equal(game.combat.act("attack"), true);
  game.g.p.hp = Math.max(1, game.g.p.maxHp - 30);
  assert.equal(game.combat.act("tea"), true);
  game.g.p.flow = 100;
  assert.equal(game.combat.act("technique"), true);

  // Header shows one accessible SVG icon for the latest action (Technique).
  assert.equal(nodes["duel-exchange-icon"].hidden, false);
  assert.equal(nodes["duel-exchange-icon"].dataset.actionIcon, "technique");
  assert.equal(nodes["duel-exchange-icon"].getAttribute("role"), "img");
  assert.equal(nodes["duel-exchange-icon"].getAttribute("aria-label"), "Technique");
  assert.equal(nodes["duel-exchange-icon"].getAttribute("title"), "Technique");
  assert.match(nodes["duel-exchange-icon"].innerHTML, /^<svg[\s\S]*<\/svg>$/);

  // Expanded history shows exactly one accessible SVG icon per entry in order: guard, strike, tea, technique.
  nodes["duel-exchange-toggle"].onclick();
  const rows = nodes["duel-exchange-history"].children;
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((li) => li.children[1].dataset.actionIcon), ["guard", "strike", "tea", "technique"]);
  assert.deepEqual(rows.map((li) => li.children[1].getAttribute("aria-label")), ["Guard", "Strike", "Healing tea", "Technique"]);
  assert.deepEqual(rows.map((li) => li.children[1].getAttribute("title")), ["Guard", "Strike", "Healing tea", "Technique"]);
  for (const li of rows) {
    assert.equal(li.children.filter((c) => c.className === "duel-exchange-icon").length, 1);
    assert.equal(li.children[1].getAttribute("role"), "img");
    assert.match(li.children[1].innerHTML, /^<svg[\s\S]*<\/svg>$/);
  }
  assert.doesNotMatch(rows[0].children[2].textContent, /^Your Guard\b/);
  assert.doesNotMatch(rows[1].children[2].textContent, /^Your Strike\b/);
  assert.doesNotMatch(rows[2].children[2].textContent, /^Healing tea\b/);

  // Japanese localization: icon aria-labels, tooltips, AND shortened lines leak zero English.
  game.setSetting("language", "ja");
  assert.equal(nodes["duel-exchange-icon"].getAttribute("aria-label"), "奥義");
  assert.equal(nodes["duel-exchange-icon"].getAttribute("title"), "奥義");
  assert.doesNotMatch(nodes["duel-exchange-line"].textContent, /[A-Za-z]{3,}/);
  const jaRows = nodes["duel-exchange-history"].children;
  assert.deepEqual(jaRows.map((li) => li.children[1].getAttribute("aria-label")), ["防御", "攻撃", "回復の茶", "奥義"]);
  assert.deepEqual(jaRows.map((li) => li.children[1].getAttribute("title")), ["防御", "攻撃", "回復の茶", "奥義"]);
  for (const li of jaRows) {
    assert.doesNotMatch(li.children[1].getAttribute("aria-label"), /[A-Za-z]{3,}/);
    assert.doesNotMatch(li.children[2].textContent, /[A-Za-z]{3,}/);
  }
  assert.equal(buildExchangeLog(game.g.duel).history.length, 4);

  // Finish the duel and enter a fresh duel: icon attributes, dataset, and SVG reset cleanly.
  game.g.enemies[0].hp = 1;
  assert.equal(game.combat.act("attack"), true);
  if (game.g.duel?.result?.pending) game.acknowledgeFirstDuelResult();
  assert.equal(game.mode, "exploring");
  const nextIdx = game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(game.beginDuel(nextIdx), true);
  assert.equal(nodes["duel-exchange-icon"].hidden, true);
  assert.equal(nodes["duel-exchange-icon"].dataset.actionIcon, undefined);
  assert.equal(nodes["duel-exchange-icon"].getAttribute("role"), null);
  assert.equal(nodes["duel-exchange-icon"].getAttribute("aria-label"), null);
  assert.equal(nodes["duel-exchange-icon"].getAttribute("title"), null);
  assert.equal(nodes["duel-exchange-icon"].innerHTML, "");
});
