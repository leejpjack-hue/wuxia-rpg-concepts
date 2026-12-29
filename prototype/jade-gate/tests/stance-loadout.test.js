import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COMBAT_STANCES, STANCE_IDS } from "../src/content/special-arts.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { GameSession } from "../src/domain/session.js";
import { DEFAULT_STANCE_ID, activeStanceId, compareStanceLoadouts, defaultCandidateStanceId, stanceLoadoutModel, stanceProfile } from "../src/domain/stance-loadout.js";
import { SAVE_KEY, SaveStore, sanitizeProfile } from "../src/platform/save-store.js";
import { GameView } from "../src/presentation/view.js";
import { memoryStorage } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const textOf = (n, out = []) => { if (n?.textContent) out.push(n.textContent); for (const c of n?.children || []) textOf(c, out); return out; };

function mountDom(storage = memoryStorage(), language = "en") {
  const game = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  if (language !== game.profile.settings.language) game.setSetting("language", language);
  const nodes = new Map();
  const el = (tag = "div") => {
    const attrs = new Map(), cls = new Set();
    return {
      tagName: String(tag).toUpperCase(), children: [], textContent: "", hidden: false, disabled: false, inert: false, dataset: {}, className: "", style: { setProperty() {} },
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), toggle: (c, on) => (on ?? !cls.has(c)) ? cls.add(c) : cls.delete(c), contains: (c) => cls.has(c) },
      setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: (k) => attrs.get(k) ?? null,
      addEventListener() {}, removeEventListener() {}, remove() {}, querySelectorAll: () => [], focus() {}, scrollIntoView() {},
      replaceChildren(...items) { this.children = [...items]; }, appendChild(c) { this.children.push(c); return c; }, querySelector: () => el(),
      set innerHTML(v) { this._h = v; if (v === "") this.children = []; }, get innerHTML() { return this._h || ""; },
    };
  };
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(m[1], el());
  const view = new GameView(game, { getElementById: (id) => nodes.get(id) || null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, createElement: el, documentElement: {}, body: el("body") });
  view.setReady(true);
  return { game, view, nodes: Object.fromEntries(nodes) };
}

test("issue #219: stanceProfile & compareStanceLoadouts match COMBAT_STANCES and highlight trade-offs", () => {
  for (const id of STANCE_IDS) {
    const raw = COMBAT_STANCES[id], p = stanceProfile(id, "zhao-yun");
    assert.equal(p.guardPct, Math.round((0.8 + raw.guardBonus) * 100));
    assert.equal(p.offensePct, Math.round(raw.damageMult * 100));
    assert.equal(p.flowPerStrike, 12 + raw.flowBonus);
    assert.equal(p.counterPct, Math.round(raw.counterMult * 100));
    assert.equal(p.burstName, "Silver Flash Thrust");
    assert.equal(p.parryName, "Gale Deflect");
    assert.deepEqual(p.rows.map((r) => r.key), ["guard", "burst", "counter"]);
  }
  const jg = compareStanceLoadouts("jade", "gale", "zhao-yun");
  assert.deepEqual(jg.rows.map((r) => r.direction), ["lower", "higher", "same"]);
  assert.ok(jg.gains.length > 0 && jg.tradeoffs.length > 0);
  const jm = compareStanceLoadouts("jade", "mirror", "zhao-yun");
  assert.deepEqual(jm.rows.map((r) => r.direction), ["higher", "lower", "higher"]);
  assert.equal(compareStanceLoadouts("gale", "gale", "zhao-yun").same, true);
  assert.equal(defaultCandidateStanceId("jade"), "gale");
});

test("issue #219: selected stance applies immediately to upcoming duel and persists across reload", () => {
  const storage = memoryStorage(), s1 = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  assert.equal(activeStanceId(s1), DEFAULT_STANCE_ID);
  assert.equal(s1.setPreferredStance("bogus"), false);
  assert.equal(s1.setPreferredStance("gale"), true);
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).preferredStance, "gale");

  const s2 = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  s2.start("zhao-yun", "campaign", "jade-gate");
  while (s2.mode === "dialogue") s2.advanceDialogue(true);
  assert.equal(s2.g.p.stance, "gale");

  assert.equal(s2.setPreferredStance("mirror"), true);
  assert.equal(s2.beginDuel(s2.g.roam.field.findIndex((r) => !r.ranged)), true);
  assert.equal(s2.g.duel.stance, "mirror");
  s2.menu();

  const s3 = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  assert.equal(s3.continueCheckpoint({ showLanding: false }), true);
  assert.equal(s3.g.p.stance, "mirror");
  assert.equal(sanitizeProfile({ preferredStance: "invalid" }).preferredStance, "jade");
});

test("issue #219: GameView pre-duel comparison works on Menu, Pass, and Pause, and leaks zero English in JA", () => {
  const storage = memoryStorage(), en = mountDom(storage, "en");
  assert.equal(en.nodes["open-loadout"].textContent, "Stance loadout · Jade Balance");
  en.nodes["open-loadout"].onclick();
  const [picker, grid, tradeoffs] = en.nodes.choices.children;
  assert.equal(grid.children.length, 2);
  assert.equal(grid.children[0].dataset.stanceId, "jade");
  assert.equal(grid.children[1].dataset.stanceId, "gale");
  assert.ok(textOf(tradeoffs).some((t) => /Gain:/.test(t) && /burst|Flow/i.test(t)));

  picker.children.find((b) => b.dataset.loadoutCandidate === "mirror").onclick();
  assert.equal(en.nodes["modal-actions"].children[0].textContent, "Use Mirror Ward");
  en.nodes["modal-actions"].children[0].onclick();
  assert.equal(en.game.profile.preferredStance, "mirror");
  assert.equal(en.nodes.overlay.hidden, true);

  en.game.start("zhao-yun", "campaign", "jade-gate");
  while (en.game.mode === "dialogue") en.game.advanceDialogue(true);
  en.nodes["roam-loadout"].onclick();
  assert.equal(en.game.mode, "paused");
  en.nodes.choices.children[0].children.find((b) => b.dataset.loadoutCandidate === "gale").onclick();
  en.nodes["modal-actions"].children[0].onclick();
  assert.equal(en.game.mode, "exploring");
  assert.equal(en.game.g.p.stance, "gale");

  const qp = mountDom(memoryStorage(), "en");
  qp.game.start("zhao-yun", "quickplay", "jade-gate", { lead: "zhao-yun", followers: ["lu-zhishen", "hu-sanniang"] });
  qp.game.pause();
  assert.equal(qp.nodes["modal-actions"].children[1].textContent, "Return to roster");
  assert.ok(qp.nodes["modal-actions"].children.some((b) => b.textContent === "Stance loadout"));

  const ja = mountDom(storage, "ja");
  ja.nodes["open-loadout"].onclick();
  for (const t of [ja.nodes["modal-kicker"].textContent, ja.nodes["modal-title"].textContent, ja.nodes["modal-copy"].textContent, ...textOf(ja.nodes.choices), ...textOf(ja.nodes["modal-actions"])]) {
    assert.doesNotMatch(t, /[A-Za-z]{3,}/, `Unexpected English in JA loadout: "${t}"`);
  }
  assert.equal(stanceLoadoutModel(ja.game).currentId, "gale");
});
