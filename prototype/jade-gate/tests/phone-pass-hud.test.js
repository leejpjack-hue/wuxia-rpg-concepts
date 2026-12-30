import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createCardCombat } from "../src/domain/card-combat.js";
import { GameSession } from "../src/domain/session.js";
import { SaveStore } from "../src/platform/save-store.js";
import { RoamView } from "../src/presentation/roam-view.js";
import { GameView } from "../src/presentation/view.js";
import { memoryStorage } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const roamCss = readFileSync(new URL("../roam.css", import.meta.url), "utf8");
const duelCss = readFileSync(new URL("../duel.css", import.meta.url), "utf8");

function mountView(storage = memoryStorage(), language = "ja") {
  const game = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  if (language !== game.profile.settings.language) game.setSetting("language", language);
  const nodes = new Map();
  const element = () => {
    const classes = new Set();
    return {
      children: [], textContent: "", hidden: false, disabled: false, inert: false, open: false, dataset: {}, className: "",
      width: 440, height: 160,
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
      closest() { return null; },
      getContext() { return null; },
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
    hidden: false,
  };
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(match[1], element());
  const view = new GameView(game, document);
  view.setReady(true);
  const roam = new RoamView(game, document);
  return { game, storage, view, roam, nodes: Object.fromEntries(nodes) };
}

function clearVanguard(game) {
  let safety = 0;
  while (game.mode === "exploring" && safety++ < 12) {
    const idx = game.g.roam.field.findIndex((r) => String(r.area).startsWith("vanguard") && !r.ranged);
    if (idx < 0) break;
    assert.equal(game.beginDuel(idx), true);
    game.g.enemies[0].hp = 1;
    assert.equal(game.combat.act("attack"), true);
    if (game.g.duel?.result?.pending) assert.equal(game.acknowledgeFirstDuelResult(), true);
  }
}

test("issue #252: phone roam HUD keeps the later encounter title beside stance loadout after Continue", () => {
  const heading = html.match(/<main id="roam"[\s\S]*?<div class="duel-heading">([\s\S]*?)<\/div>\s*<div class="roam-playfield">/);
  assert.ok(heading, "pass HUD heading is present");
  assert.match(heading[1], /id="roam-objective"/);
  assert.match(heading[1], /id="roam-loadout"/);
  assert.match(heading[1], /id="roam-pause"/);

  assert.match(duelCss, /@media \(max-width: 700px\)[\s\S]*\.duel-heading > div:first-child \{ min-width: 0; flex: 1; \}/);
  assert.match(
    roamCss,
    /@media \(max-width: 700px\) \{[\s\S]*#roam \.duel-heading \{[\s\S]*flex-wrap: wrap;[\s\S]*#roam \.duel-heading > div:first-child \{[\s\S]*flex: 1 1 100%;[\s\S]*#roam \.duel-meta \{[\s\S]*flex-wrap: wrap;[\s\S]*white-space: normal;/,
  );

  const storage = memoryStorage();
  const first = mountView(storage, "ja");
  first.game.start("zhao-yun", "campaign", "jade-gate");
  while (first.game.mode === "dialogue") first.game.advanceDialogue(true);
  clearVanguard(first.game);
  if (first.game.mode === "upgrade") first.game.chooseDiscipline("power");
  assert.equal(first.game.encounter.title, "Run the archers' gauntlet");
  first.game.pause();
  first.game.menu();

  const returned = mountView(storage, "ja");
  returned.nodes.continue.onclick();
  assert.equal(returned.game.continueLanding, true);
  returned.nodes["modal-actions"].children[0].onclick();
  assert.equal(returned.game.mode, "exploring");
  assert.equal(returned.nodes["roam-objective"].textContent, "弓兵の待ち伏せを突破せよ");
  assert.equal(returned.nodes["roam-loadout"].textContent, "構え比較 · 玉衡");
  assert.equal(returned.nodes["roam-pause"].hidden, false);

  const laterIdx = returned.game.g.roam.field.findIndex((r) => !r.ranged);
  assert.ok(laterIdx >= 0);
  assert.equal(returned.game.beginDuel(laterIdx), true);
  returned.game.g.p.hp = 1;
  assert.equal(returned.game.combat.act("attack"), true);
  assert.equal(returned.game.mode, "defeat");
  assert.equal(returned.game.retryEncounterBoundary(), true);
  assert.equal(returned.game.mode, "exploring");
  assert.equal(returned.nodes["roam-objective"].textContent, "弓兵の待ち伏せを突破せよ");
  assert.equal(returned.nodes["roam-loadout"].textContent, "構え比較 · 玉衡");
});
