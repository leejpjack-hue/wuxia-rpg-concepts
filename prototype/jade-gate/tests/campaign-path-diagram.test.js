import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTS, actById } from "../src/content/campaign.js";
import { campaignPathDiagram, campaignPathSvg, campaignTrackerModel } from "../src/domain/campaign-tracker.js";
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
      querySelector: () => makeEl(),
      set innerHTML(v) { this._h = v; if (v === "") this.children = []; }, get innerHTML() { return this._h || ""; },
    };
  };
  const doc = { getElementById: (id) => nodes.get(id) || null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, createElement: makeEl, documentElement: {}, body: makeEl("body") };
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(m[1], makeEl());
  const view = new GameView(game, doc);
  view.setReady(true);
  return { game, view, nodes: Object.fromEntries(nodes) };
}

test("issue #232: campaignPathDiagram plots only existing campaign nodes in order with distinct current and locked markers", () => {
  assert.equal(campaignPathDiagram(null), null);
  assert.equal(campaignPathSvg(null), "");
  const actsBefore = ACTS.map((a) => [a.id, a.available]);

  const model = campaignTrackerModel({
    mode: "menu",
    profile: { completedActs: [], checkpoint: { actId: "jade-gate", stage: "combat", encounterIndex: 1, openField: ["vanguard"], map: null }, lastDuelRecap: null },
  });
  const diagram = campaignPathDiagram(model);
  const jadeGate = actById("jade-gate");

  // Exact campaign encounters in order — zero invented nodes or branches.
  assert.deepEqual(diagram.nodes.map((n) => n.id), jadeGate.encounters.map((e) => e.id));
  assert.equal(diagram.edges.length, jadeGate.encounters.length - 1);
  assert.ok(diagram.nodes.every((n, i) => i === 0 || n.x > diagram.nodes[i - 1].x));
  assert.equal(diagram.marker?.id, "archer-run");
  assert.equal(diagram.marker?.index, 1);
  assert.deepEqual(diagram.edges.map((e) => e.status), ["cleared", "next", "locked", "locked"]);

  const svg = campaignPathSvg(diagram, { label: "Pass path" });
  const nodeMatches = [...svg.matchAll(/data-node-id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(nodeMatches, jadeGate.encounters.map((e) => e.id));
  assert.match(svg, /class="path-marker" data-marker-index="1" data-marker-id="archer-run"/);
  assert.match(svg, /class="path-check"/);
  assert.match(svg, /class="path-lock"/);

  // When every encounter is cleared (waystation), marker is omitted and every edge is cleared.
  const allCleared = campaignPathDiagram(campaignTrackerModel({
    mode: "waystation", act: jadeGate, g: { runMode: "campaign", openField: { cleared: [] } },
    profile: { completedActs: [], checkpoint: null, lastDuelRecap: null },
  }));
  assert.equal(allCleared.marker, null);
  assert.ok(allCleared.edges.every((e) => e.status === "cleared"));
  assert.doesNotMatch(campaignPathSvg(allCleared), /class="path-marker"/);
  assert.deepEqual(ACTS.map((a) => [a.id, a.available]), actsBefore);
});

test("issue #232: GameView renders the inline SVG pass path in the Campaign tracker and Continue card bar (EN + JA)", () => {
  const storage = memoryStorage();
  const run = mountDom(storage, "en");
  run.game.start("zhao-yun", "campaign", "jade-gate");
  while (run.game.mode === "dialogue") run.game.advanceDialogue(true);
  run.game.menu();

  const en = mountDom(storage, "en");
  en.nodes["open-tracker"].onclick();
  const fig = en.nodes.choices.children.find((c) => c.className === "campaign-path-figure");
  assert.ok(fig, "Campaign tracker renders path diagram figure");
  assert.match(fig.innerHTML, /<svg class="campaign-path-svg"/);
  assert.equal([...fig.innerHTML.matchAll(/class="path-node"/g)].length, actById("jade-gate").encounters.length);
  assert.match(fig.innerHTML, /data-marker-id="vanguard"/);

  // Japanese tracker path aria-label has zero English leaks.
  const ja = mountDom(storage, "ja");
  ja.nodes["open-tracker"].onclick();
  const jaFig = ja.nodes.choices.children.find((c) => c.className === "campaign-path-figure");
  const aria = jaFig.innerHTML.match(/aria-label="([^"]+)"/)?.[1] || "";
  assert.ok(aria.length > 0);
  assert.doesNotMatch(aria, /[A-Za-z]{3,}/);
});
