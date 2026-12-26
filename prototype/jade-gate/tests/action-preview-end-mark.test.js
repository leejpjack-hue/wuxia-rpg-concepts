import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { previewEndMark, simulateCardOutcome } from "../src/domain/action-preview.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { translate } from "../src/locales/i18n.js";
import { session, quickParty } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function makeNode(id = "", tagName = "DIV") {
  const attrs = new Map(), classes = new Set();
  return {
    id, tagName, type: "", title: "", children: [], textContent: "", hidden: false,
    disabled: false, open: true, dataset: {}, className: "", innerHTML: "",
    style: { setProperty() {}, removeProperty() {} },
    classList: {
      add(c) { classes.add(c); }, remove(c) { classes.delete(c); },
      toggle(c, on) { (on === undefined ? !classes.has(c) : on) ? classes.add(c) : classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    removeAttribute(k) { attrs.delete(k); },
    addEventListener() {}, removeEventListener() {},
    replaceChildren(...items) { this.children = [...items]; },
    appendChild(child) { this.children.push(child); return child; },
    remove() {}, querySelector() { return makeNode(); }, querySelectorAll: () => [],
    focus() {}, blur() {}, scrollIntoView() {},
  };
}

function mountDuel(language = "en") {
  const game = session();
  game.setSetting("language", language);
  game.setSetting("reducedMotion", true);
  game.setSetting("tutorSkipped", true);
  const nodes = new Map();
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(m[1], makeNode(m[1]));
  const actionButtons = [];
  for (const m of html.matchAll(/id="([^"]+)"[^>]*data-action="([^"]+)"/g)) {
    const btn = nodes.get(m[1]);
    if (btn) { btn.dataset.action = m[2]; actionButtons.push(btn); }
  }
  const doc = {
    defaultView: { matchMedia: () => ({ matches: false }) },
    body: makeNode("body", "BODY"), documentElement: {},
    getElementById: (id) => nodes.get(id) || null,
    querySelectorAll: (sel) => (sel === "[data-action]" ? actionButtons : []),
    addEventListener() {}, removeEventListener() {},
    createElement: (tag) => makeNode("", tag.toUpperCase()),
  };
  return { game, duel: new DuelView(game, doc), nodes: Object.fromEntries(nodes) };
}

test("issue #229: previewEndMark returns win/loss marks only for known lethal outcomes", () => {
  assert.deepEqual(previewEndMark({ known: true, outcome: "win" }), { kind: "win", icon: "★", label: "Wins duel" });
  assert.deepEqual(previewEndMark({ known: true, outcome: "loss" }), { kind: "loss", icon: "✕", label: "Loses duel" });
  assert.equal(previewEndMark({ known: true, outcome: "continue" }), null);
  assert.equal(previewEndMark({ known: false, outcome: "unknown" }), null);
  assert.equal(previewEndMark(null), null);
  assert.equal(translate("Wins duel", "ja"), "勝利");
  assert.equal(translate("Loses duel", "ja"), "敗北");
});

test("issue #229: DuelView marks win at 0 rival HP, loss at 0 hero HP, respects status tick priority, hides mark when non-lethal or hidden, and never auto-plays", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { game, duel, nodes } = mountDuel("en");
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.beginDuel(0), true);
  game.g.enemies[0].pattern = ["heavy"];
  game.g.enemies[0].move = 0;

  // 1. Non-lethal preview shows no end mark.
  nodes["card-attack"].onclick();
  assert.equal(nodes["duel-action-preview"].hidden, false);
  assert.equal(nodes["duel-action-preview"].dataset.endMark, "none");
  assert.equal(nodes["duel-preview-end"].hidden, true);
  nodes["duel-preview-cancel"].onclick();

  // 2. Preview reaching 0 rival HP shows win mark (without auto-playing!), and Confirm wins the duel identically.
  game.g.enemies[0].hp = 5;
  const turnsBefore = game.g.turns;
  nodes["card-attack"].onclick();
  assert.equal(game.g.turns, turnsBefore, "preview must never auto-play");
  assert.equal(nodes["duel-action-preview"].dataset.endMark, "win");
  assert.equal(nodes["duel-preview-end"].hidden, false);
  assert.equal(nodes["duel-preview-end"].dataset.endMark, "win");
  assert.equal(nodes["duel-preview-end"].textContent, "★ Wins duel");

  // Hidden rival intent suppresses guessed win mark even at 5 HP.
  game.g.enemies[0].intentHidden = true;
  duel.render();
  assert.equal(nodes["duel-preview-end"].hidden, true);
  game.g.enemies[0].intentHidden = false;
  duel.render();
  assert.equal(nodes["duel-preview-end"].dataset.endMark, "win");

  // Confirming executes the real winning turn.
  let wonFired = false;
  game.bus.on("duel:won", () => { wonFired = true; });
  nodes["duel-preview-confirm"].onclick();
  t.mock.timers.tick(600);
  assert.equal(wonFired, true);
  assert.equal(nodes["duel-preview-end"].hidden, true);
  duel.dispose();

  // 3. Preview reaching 0 hero HP shows loss mark (including hero-first bleed tick priority over enemy bleed!).
  const lossRun = mountDuel("ja");
  lossRun.game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(lossRun.game.beginDuel(0), true);
  lossRun.game.g.enemies[0].pattern = ["heavy"];
  lossRun.game.g.enemies[0].move = 0;
  lossRun.game.g.p.hp = 5;
  lossRun.nodes["card-attack"].onclick();
  assert.equal(lossRun.nodes["duel-action-preview"].dataset.endMark, "loss");
  assert.equal(lossRun.nodes["duel-preview-end"].hidden, false);
  assert.equal(lossRun.nodes["duel-preview-end"].dataset.endMark, "loss");
  assert.equal(lossRun.nodes["duel-preview-end"].textContent, "✕ 敗北");
  lossRun.nodes["duel-preview-cancel"].onclick();

  // Simultaneous bleed lethal: hero ticks before enemy in card-combat.js -> preview must mark LOSS!
  lossRun.game.g.enemies[0].pattern = ["guard"];
  lossRun.game.g.enemies[0].hp = 2;
  lossRun.game.g.p.hp = 2;
  lossRun.game.g.duel.status.hero.bleed = { turns: 1, amount: 3, fresh: false };
  lossRun.game.g.duel.status.enemy.bleed = { turns: 1, amount: 3, fresh: false };
  const simTie = simulateCardOutcome(lossRun.game.g, "guard", { intent: lossRun.game.combat.intent() });
  assert.equal(simTie.outcome, "loss", "hero bleed ticks first in card-combat.js so simultaneous bleed lethal is a loss");
  assert.equal(lossRun.game.combat.act("guard"), true);
  assert.equal(lossRun.game.mode, "defeat", "actual resolution matches loss mark");

  lossRun.duel.dispose();
});
