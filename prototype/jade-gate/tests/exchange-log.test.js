import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTS } from "../src/content/campaign.js";
import { buildExchangeLog, formatExchangeLine, formatPlayerSide, formatRivalSide } from "../src/domain/exchange-log.js";
import { translate } from "../src/locales/i18n.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { session } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const duelCss = readFileSync(new URL("../duel.css", import.meta.url), "utf8");

function makeNode(id = "", tagName = "DIV") {
  const attrs = new Map();
  const classes = new Set();
  return {
    id,
    tagName,
    children: [],
    textContent: "",
    hidden: false,
    disabled: false,
    open: true,
    dataset: {},
    className: "",
    style: { setProperty() {}, removeProperty() {} },
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      toggle(c, on) { if (on === undefined) classes.has(c) ? classes.delete(c) : classes.add(c); else on ? classes.add(c) : classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    removeAttribute(k) { attrs.delete(k); },
    addEventListener() {},
    removeEventListener() {},
    replaceChildren(...items) { this.children = items; },
    appendChild(child) { this.children.push(child); return child; },
    remove() {},
    querySelector() { return makeNode(); },
    querySelectorAll() { return []; },
    focus() {},
    scrollIntoView() {},
    set innerHTML(v) { this._html = v; if (v === "") this.children = []; },
    get innerHTML() { return this._html || ""; },
  };
}

function mountDuel(language = "en") {
  const game = session();
  game.setSetting("language", language);
  game.setSetting("reducedMotion", true);
  game.setSetting("tutorSkipped", true);
  const nodes = new Map();
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) {
    nodes.set(match[1], makeNode(match[1]));
  }
  const doc = {
    getElementById: (id) => nodes.get(id) || null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
    createElement: (tag) => makeNode("", tag.toUpperCase()),
    documentElement: {},
    body: makeNode("body", "BODY"),
  };
  const duel = new DuelView(game, doc);
  return { game, duel, nodes: Object.fromEntries(nodes) };
}

function startFirstDuel(game) {
  game.start("zhao-yun", "campaign", "jade-gate");
  while (game.mode === "dialogue") game.advanceDialogue(true);
  const meleeIdx = game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(game.beginDuel(meleeIdx), true);
}

test("issue #217: formatExchangeLine uses the #173 why vocabulary and plain clash wording", () => {
  assert.equal(formatExchangeLine(null), "");
  assert.equal(
    formatExchangeLine({
      heroCard: "Guard",
      heroAction: "guard",
      rivalName: "Ashen Swordsman",
      rivalMove: "Weapon strike",
      rivalOutcome: "replied",
      heroHpAfter: 96,
      rivalHpAfter: 40,
      heroHpDelta: -4,
      heroFlowDelta: 20,
      replyDeltas: { heroHpDelta: -4 },
    }),
    "Your Guard blocked Ashen Swordsman's Weapon strike — took 4 HP, +20 Flow.",
  );
  assert.equal(
    formatExchangeLine({
      heroCard: "Strike",
      heroAction: "attack",
      rivalName: "Ashen Swordsman",
      rivalMove: "Weapon strike",
      rivalOutcome: "replied",
      heroHpAfter: 88,
      rivalHpAfter: 22,
      heroHpDelta: -12,
      rivalHpDelta: -18,
      heroFlowDelta: 12,
      replyDeltas: { heroHpDelta: -12 },
    }),
    "Your Strike hit Ashen Swordsman — they took 18 HP; you took 12 HP, +12 Flow.",
  );
  assert.equal(
    formatExchangeLine({
      heroCard: "Strike",
      heroAction: "attack",
      rivalName: "Ashen Swordsman",
      rivalMove: null,
      rivalOutcome: "defeated",
      heroHpAfter: 80,
      rivalHpAfter: 0,
    }, { won: true, reason: "You win: your Strike dropped Ashen Swordsman." }),
    "You win: your Strike dropped Ashen Swordsman.",
  );
  assert.equal(
    formatExchangeLine({
      heroCard: "Strike",
      heroAction: "attack",
      rivalName: "Ashen Swordsman",
      rivalMove: "Weapon strike",
      rivalOutcome: "replied",
      heroHpAfter: 0,
      rivalHpAfter: 20,
    }, { won: false, reason: "You lose: Ashen Swordsman's Weapon strike dropped you." }),
    "You lose: Ashen Swordsman's Weapon strike dropped you.",
  );
});

test("issue #217: last-exchange line updates every card resolution, expands to this duel, and resets on a new duel", () => {
  const actsBefore = ACTS.map((act) => [act.id, act.available]);
  const { game, duel, nodes } = mountDuel("en");
  startFirstDuel(game);

  assert.equal(game.g.duel.lastExchange, null);
  assert.deepEqual(game.g.duel.exchangeHistory, []);
  assert.equal(nodes["duel-exchange-log"].hidden, true);
  assert.equal(duel.toggleExchangeLog(), false);

  const firstMove = game.combat.intent().name;
  assert.equal(game.combat.act("guard"), true);
  const first = game.g.duel.lastExchange;
  assert.equal(game.g.duel.exchangeHistory.length, 1);
  assert.equal(nodes["duel-exchange-log"].hidden, false);
  const firstLine = nodes["duel-exchange-line"].textContent;
  const firstRival = nodes["duel-exchange-rival-line"].textContent;
  assert.equal(firstLine, formatPlayerSide(first));
  assert.equal(firstRival, formatRivalSide(first));
  assert.equal(nodes["duel-exchange-icon"].getAttribute("aria-label"), "Guard");
  assert.match(`${firstLine} ${firstRival}`, /HP/);
  assert.match(firstLine, /Flow/);
  if (first.rivalOutcome === "replied") {
    assert.match(firstLine, /Blocked/i);
    assert.match(firstRival, new RegExp(firstMove));
  }
  assert.equal(nodes["duel-exchange-toggle"].getAttribute("aria-expanded"), "false");
  assert.equal(nodes["duel-exchange-history"].hidden, true);

  assert.equal(game.combat.act("attack"), true);
  const second = game.g.duel.lastExchange;
  assert.equal(game.g.duel.exchangeHistory.length, 2);
  const secondLine = nodes["duel-exchange-line"].textContent;
  const secondRival = nodes["duel-exchange-rival-line"].textContent;
  assert.equal(secondLine, formatPlayerSide(second, game.g.duel.outcome));
  assert.equal(secondRival, formatRivalSide(second, game.g.duel.outcome));
  assert.notEqual(secondLine, firstLine);
  assert.equal(nodes["duel-exchange-icon"].getAttribute("aria-label"), "Strike");
  assert.match(secondLine, /Dealt|You win:/);

  nodes["duel-exchange-toggle"].onclick();
  assert.equal(nodes["duel-exchange-toggle"].getAttribute("aria-expanded"), "true");
  assert.equal(nodes["duel-exchange-history"].hidden, false);
  assert.equal(nodes["duel-exchange-history"].children.length, 2);
  assert.equal(nodes["duel-exchange-history"].children[0].children[1].children[1].textContent, firstLine);
  assert.equal(nodes["duel-exchange-history"].children[0].children[3].children[1].textContent, firstRival);
  assert.equal(nodes["duel-exchange-history"].children[1].children[1].children[1].textContent, secondLine);
  assert.equal(nodes["duel-exchange-history"].children[1].children[3].children[1].textContent, secondRival);
  assert.equal(game.g.p.hp !== undefined, true);
  assert.equal(game.mode, "playing");

  game.setSetting("language", "ja");
  const jaLine = nodes["duel-exchange-line"].textContent;
  const jaRival = nodes["duel-exchange-rival-line"].textContent;
  assert.equal(jaLine, translate(secondLine, "ja"));
  assert.equal(jaRival, translate(secondRival, "ja"));
  assert.doesNotMatch(`${jaLine} ${jaRival}`, /[A-Za-z]{3,}/, `JA last-exchange leaked English: ${jaLine} | ${jaRival}`);
  for (const li of nodes["duel-exchange-history"].children) {
    const text = `${li.children[1].children[1].textContent} ${li.children[3].children[1].textContent}`;
    assert.doesNotMatch(text, /[A-Za-z]{3,}/, `JA history leaked English: ${text}`);
  }
  game.setSetting("language", "en");

  // Finish or leave, then start a new duel: history and expand state reset.
  while (game.mode === "playing" && game.g.enemies[0]?.hp > 0 && game.g.p.hp > 0) {
    if (!game.combat.act(game.g.p.flow >= 25 ? "technique" : "attack")) game.combat.act("guard");
  }
  if (game.g.duel?.result?.pending) game.acknowledgeFirstDuelResult();
  assert.equal(game.mode, "exploring");
  const nextIdx = game.g.roam.field.findIndex((r) => !r.ranged && r.kind !== "warden");
  assert.equal(game.beginDuel(nextIdx), true);
  assert.equal(game.g.duel.lastExchange, null);
  assert.deepEqual(game.g.duel.exchangeHistory, []);
  assert.equal(nodes["duel-exchange-log"].hidden, true);
  assert.equal(nodes["duel-exchange-icon"].hidden, true);
  assert.equal(nodes["duel-exchange-icon"].dataset.actionIcon, undefined);
  assert.equal(nodes["duel-exchange-icon"].getAttribute("role"), null);
  assert.equal(nodes["duel-exchange-icon"].getAttribute("aria-label"), null);
  assert.equal(nodes["duel-exchange-icon"].innerHTML, "");
  assert.equal(nodes["duel-exchange-history"].hidden, true);
  assert.equal(duel._exchangeLogOpen, false);

  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), actsBefore);
});

test("issue #217: tea, technique, stun, and lethal lines stay readable and history matches recorded exchanges", () => {
  const { game, nodes } = mountDuel("en");
  startFirstDuel(game);
  game.g.p.hp = Math.max(1, game.g.p.maxHp - 40);
  assert.equal(game.combat.act("tea"), true);
  assert.equal(nodes["duel-exchange-icon"].getAttribute("aria-label"), "Healing tea");
  assert.match(nodes["duel-exchange-line"].textContent, /Restored/);
  assert.equal(game.g.duel.exchangeHistory.length, 1);

  game.g.p.flow = 100;
  assert.equal(game.combat.act("technique"), true);
  assert.equal(game.g.duel.exchangeHistory.length, 2);
  assert.equal(nodes["duel-exchange-icon"].getAttribute("aria-label"), "Technique");
  assert.equal(nodes["duel-exchange-line"].textContent, formatPlayerSide(game.g.duel.lastExchange, game.g.duel.outcome));

  const model = buildExchangeLog(game.g.duel);
  assert.equal(model.history.length, 2);
  assert.equal(model.lastRound.player.text, nodes["duel-exchange-line"].textContent);
  assert.equal(model.lastRound.rival.text, nodes["duel-exchange-rival-line"].textContent);

  game.g.duel.status.hero.stunned = true;
  if (game.mode === "playing" && game.g.enemies[0]?.hp > 0 && game.g.p.hp > 0) {
    assert.equal(game.combat.act("attack"), true);
    assert.equal(game.g.duel.lastExchange.heroCard, "Stunned");
    assert.match(nodes["duel-exchange-line"].textContent, /stunned|You lose:/);
  }
});

test("issue #217: HTML places the last-exchange line between portraits and actions, with no overlay positioning", () => {
  const tableIdx = html.indexOf('id="duel-table"');
  const logIdx = html.indexOf('id="duel-exchange-log"');
  const actionsIdx = html.indexOf('id="duel-actions"');
  assert.ok(tableIdx > 0 && logIdx > tableIdx && actionsIdx > logIdx, "#duel-exchange-log must sit between portraits and action buttons");
  assert.match(html, /id="duel-exchange-toggle"/);
  assert.match(html, /id="duel-exchange-line"/);
  assert.match(html, /id="duel-exchange-history"/);
  assert.match(duelCss, /\.duel-exchange-log\s*\{[^}]*position:\s*static/);
  assert.doesNotMatch(duelCss, /\.duel-exchange-log\s*\{[^}]*position:\s*(fixed|absolute)/);
  assert.match(duelCss, /\.duel-exchange-line\s*\{[^}]*text-overflow:\s*ellipsis/);
});
