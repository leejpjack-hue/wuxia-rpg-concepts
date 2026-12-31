import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COMBAT_STANCES, STANCE_IDS, specialArtsFor } from "../src/content/special-arts.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { GameSession } from "../src/domain/session.js";
import { LOADOUT_DIFF_ICONS, LOADOUT_METRIC_ICONS, compareStanceLoadouts } from "../src/domain/stance-loadout.js";
import { SaveStore } from "../src/platform/save-store.js";
import { GameView } from "../src/presentation/view.js";
import { memoryStorage } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const noop = () => {};
const walk = (n, out = []) => { if (!n) return out; out.push(n); for (const c of n.children || []) walk(c, out); return out; };

function mountDom(storage = memoryStorage(), lang = "en") {
  const game = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  if (lang !== game.profile.settings.language) game.setSetting("language", lang);
  const nodes = new Map(), mk = (tag = "div") => {
    const a = new Map(), c = new Set();
    return { tagName: tag.toUpperCase(), children: [], textContent: "", hidden: false, disabled: false, inert: false, dataset: {}, className: "", style: { setProperty: noop }, classList: { add: (k) => c.add(k), remove: (k) => c.delete(k), toggle: (k, on) => (on ?? !c.has(k)) ? c.add(k) : c.delete(k), contains: (k) => c.has(k) }, setAttribute: (k, v) => a.set(k, String(v)), getAttribute: (k) => a.get(k) ?? null, addEventListener: noop, removeEventListener: noop, remove: noop, querySelectorAll: () => [], focus: noop, scrollIntoView: noop, replaceChildren(...xs) { this.children = [...xs]; }, appendChild(x) { this.children.push(x); return x; }, querySelector: () => mk(), set innerHTML(v) { this._h = v; if (v === "") this.children = []; }, get innerHTML() { return this._h || ""; } };
  };
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(m[1], mk());
  const view = new GameView(game, { getElementById: (id) => nodes.get(id) || null, querySelectorAll: () => [], addEventListener: noop, removeEventListener: noop, createElement: mk, documentElement: {}, body: mk("body") });
  view.setReady(true);
  return { game, view, nodes: Object.fromEntries(nodes) };
}

test("issue #236: compareStanceLoadouts marks differing rows with icon keys, collapses identical values, and matches COMBAT_STANCES card data", () => {
  for (const key of ["higher", "lower", "changed", "same"]) assert.match(LOADOUT_DIFF_ICONS[key], /^<svg[\s\S]*<\/svg>$/);
  for (const key of ["guard", "burst", "counter"]) assert.match(LOADOUT_METRIC_ICONS[key], /^<svg[\s\S]*<\/svg>$/);

  const arts = specialArtsFor("zhao-yun");
  for (const a of STANCE_IDS) for (const b of STANCE_IDS) {
    const cmp = compareStanceLoadouts(a, b, "zhao-yun");
    assert.equal(cmp.sharedKeyCards.burstName, arts.burst.name);
    assert.equal(cmp.sharedKeyCards.parryName, arts.parry.name);
    assert.equal(cmp.current.guardPct, Math.round((0.8 + COMBAT_STANCES[a].guardBonus) * 100));
    assert.equal(cmp.candidate.guardPct, Math.round((0.8 + COMBAT_STANCES[b].guardBonus) * 100));
    assert.equal(cmp.candidate.flowPerStrike, 12 + COMBAT_STANCES[b].flowBonus);
    assert.equal(cmp.candidate.counterPct, Math.round(COMBAT_STANCES[b].counterMult * 100));
    for (const row of cmp.rows) {
      if (row.differs) {
        assert.equal(row.sharedValue, null);
        assert.ok(["higher", "lower", "changed"].includes(row.iconKey));
      } else {
        assert.equal(row.sharedValue, row.currentValue);
        assert.equal(row.iconKey, "same");
      }
    }
  }
});

test("issue #236: GameView marks differing values with SVG icons, renders shared labels & identical values once, and translates cleanly in JA", () => {
  const storage = memoryStorage(), en = mountDom(storage, "en");
  en.nodes["open-loadout"].onclick();

  // Jade Balance vs Gale Rush: Guard (lower) & Burst (higher) differ; Counter ("Standard riposte") is identical.
  const allNodes = walk(en.nodes.choices);
  const texts = allNodes.map((n) => n.textContent).filter(Boolean);

  // Must #2: each metric label and shared key-card line appears EXACTLY ONCE (never repeated per column).
  for (const label of ["Guard strength", "Burst window", "Counter focus"]) {
    assert.equal(texts.filter((t) => t === label).length, 1, `Label "${label}" must appear exactly once`);
  }
  assert.equal(texts.filter((t) => t.startsWith("Key cards:")).length, 1, "Key cards line appears once");
  assert.equal(texts.filter((t) => t === "Standard riposte").length, 1, "Identical counter value shown once");

  // Must #1: differing values carry inline SVG diff icons matching direction; identical row spans 2 columns with same icon.
  const diffIcons = allNodes.filter((n) => n.className === "loadout-diff-icon");
  assert.deepEqual(diffIcons.map((n) => n.dataset.diffIcon), ["lower", "higher", "same"]);
  for (const icon of diffIcons) assert.match(icon.innerHTML, /<svg/);
  const sameCell = allNodes.find((n) => n.className.includes("loadout-cell-same"));
  assert.equal(sameCell.getAttribute("colspan"), "2");

  // Accessibility & underlying card-data match: corner cell is hidden <td> (no empty <th>), rendered DOM values match COMBAT_STANCES.
  const cornerCell = allNodes.find((n) => n.className === "loadout-corner");
  assert.equal(cornerCell.tagName, "TD");
  assert.equal(cornerCell.getAttribute("aria-hidden"), "true");
  assert.ok(texts.includes(`Steady · ${Math.round((0.8 + COMBAT_STANCES.jade.guardBonus) * 100)}% block`));
  assert.ok(texts.includes(`Lighter · ${Math.round((0.8 + COMBAT_STANCES.gale.guardBonus) * 100)}% block`));
  assert.ok(texts.includes(`Fast burst · +${COMBAT_STANCES.gale.flowBonus} Flow, +${Math.round(COMBAT_STANCES.gale.damageMult * 100) - 100}% hit`));

  // Switching candidate to Mirror Ward: all 3 rows differ and display SVG icons + exact COMBAT_STANCES values, with zero repeated labels.
  en.nodes.choices.children[0].children.find((b) => b.dataset.loadoutCandidate === "mirror").onclick();
  const mirrorNodes = walk(en.nodes.choices);
  const mirrorTexts = mirrorNodes.map((n) => n.textContent).filter(Boolean);
  assert.deepEqual(mirrorNodes.filter((n) => n.className === "loadout-diff-icon").map((n) => n.dataset.diffIcon), ["higher", "higher", "higher"]);
  assert.equal(mirrorNodes.filter((n) => n.className.includes("loadout-cell-same")).length, 0);
  assert.ok(mirrorTexts.includes(`Ironclad · ${Math.round((0.8 + COMBAT_STANCES.mirror.guardBonus) * 100)}% block`));
  assert.ok(mirrorTexts.includes(`Sharp riposte · +${Math.round(COMBAT_STANCES.mirror.counterMult * 100) - 100}% counter`));
  for (const label of ["Guard strength", "Burst window", "Counter focus"]) {
    assert.equal(mirrorTexts.filter((t) => t === label).length, 1);
  }

  // Selecting the same stance collapses ALL 3 rows to single shared values (no repeated values).
  en.nodes.choices.children[0].children.find((b) => b.dataset.loadoutCandidate === "jade").onclick();
  const sameNodes = walk(en.nodes.choices);
  assert.equal(sameNodes.filter((n) => n.className.includes("loadout-cell-same")).length, 3);
  assert.equal(sameNodes.filter((n) => n.textContent === "Steady · 80% block").length, 1);

  // Japanese localization: zero English leaks across all visible text and icon aria-labels.
  const ja = mountDom(storage, "ja");
  ja.nodes["open-loadout"].onclick();
  const jaNodes = walk(ja.nodes.choices);
  for (const n of jaNodes) {
    for (const s of [n.textContent, n.getAttribute("aria-label")].filter(Boolean)) {
      assert.doesNotMatch(s, /[A-Za-z]{3,}/, `Unexpected English in JA loadout diff: "${s}"`);
    }
  }
  assert.equal(jaNodes.filter((n) => n.textContent === "防御力").length, 1);
  assert.equal(jaNodes.filter((n) => n.textContent === "標準の反撃").length, 1);
});
