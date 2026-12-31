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
const noop = () => {};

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

test("issue #219: stanceProfile & compareStanceLoadouts match COMBAT_STANCES across all stance pairs", () => {
  for (const id of STANCE_IDS) {
    const raw = COMBAT_STANCES[id], p = stanceProfile(id, "zhao-yun");
    assert.equal(p.guardPct, Math.round((0.8 + raw.guardBonus) * 100));
    assert.equal(p.offensePct, Math.round(raw.damageMult * 100));
    assert.equal(p.flowPerStrike, 12 + raw.flowBonus);
    assert.equal(p.counterPct, Math.round(raw.counterMult * 100));
    assert.equal(p.burstName, "Silver Flash Thrust");
    assert.equal(p.parryName, "Gale Deflect");
    assert.deepEqual(p.rows.map((r) => r.key), ["guard", "burst", "counter"]);
    assert.equal(p.rows.find((r) => r.key === "burst").score, p.flowPerStrike);
  }
  for (const a of STANCE_IDS) for (const b of STANCE_IDS) {
    const cmp = compareStanceLoadouts(a, b, "zhao-yun");
    assert.equal(cmp.same, a === b);
    if (a !== b) assert.ok(cmp.gains.length > 0 && cmp.tradeoffs.length > 0);
    const burst = cmp.rows.find((r) => r.key === "burst");
    const flowDir = cmp.candidate.flowPerStrike > cmp.current.flowPerStrike ? "higher"
      : cmp.candidate.flowPerStrike < cmp.current.flowPerStrike ? "lower" : "same";
    assert.equal(burst.direction, flowDir);
    if (cmp.candidate.flowPerStrike > cmp.current.flowPerStrike) {
      assert.ok(cmp.gains.some((g) => /Flow/.test(g) && /burst cards sooner/.test(g)));
    }
  }
  assert.deepEqual(compareStanceLoadouts("jade", "gale", "zhao-yun").rows.map((r) => r.direction), ["lower", "higher", "same"]);
  assert.deepEqual(compareStanceLoadouts("jade", "mirror", "zhao-yun").rows.map((r) => r.direction), ["higher", "higher", "higher"]);
  const jadeToMirror = compareStanceLoadouts("jade", "mirror", "zhao-yun");
  assert.ok(jadeToMirror.gains.includes("Faster Flow opens burst cards sooner."));
  assert.ok(jadeToMirror.tradeoffs.includes("Regular strikes hit slightly softer."));
  assert.equal(stanceProfile("jade", "lu-zhishen").burstName, "Lotus Breaker Ram");
  assert.equal(defaultCandidateStanceId("jade"), "gale");
});

test("issue #219: selected stance applies live turn-1 combat math, survives swapLead, and persists across reload", () => {
  const storage = memoryStorage(), s1 = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  assert.equal(activeStanceId(s1), DEFAULT_STANCE_ID);
  assert.equal(s1.setPreferredStance("bogus"), false);
  assert.equal(s1.setPreferredStance("gale"), true);
  assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).preferredStance, "gale");

  const s2 = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  s2.start("zhao-yun", "campaign", "jade-gate");
  while (s2.mode === "dialogue") s2.advanceDialogue(true);
  assert.equal(s2.g.p.stance, "gale");
  assert.equal(s2.beginDuel(s2.g.roam.field.findIndex((r) => !r.ranged)), true);
  assert.equal(s2.g.duel.stance, "gale");
  const flowBefore = s2.g.p.flow;
  assert.equal(s2.combat.act("attack"), true);
  assert.equal(s2.g.p.flow - flowBefore, 12 + s2.g.p.flowBonus + COMBAT_STANCES.gale.flowBonus);
  s2.menu();

  assert.equal(s2.setPreferredStance("mirror"), true);
  const s3 = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  assert.equal(s3.continueCheckpoint({ showLanding: false }), true);
  assert.equal(s3.g.p.stance, "mirror");
  assert.equal(s3.beginDuel(s3.g.roam.field.findIndex((r) => !r.ranged)), true);
  assert.equal(s3.g.duel.stance, "mirror");

  const qp = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  qp.start("zhao-yun", "quickplay", "jade-gate", { lead: "zhao-yun", followers: ["lu-zhishen", "hu-sanniang"] });
  assert.equal(qp.swapLead("lu-zhishen"), true);
  assert.equal(qp.g.p.stance, "mirror");
  assert.equal(sanitizeProfile({ preferredStance: "invalid" }).preferredStance, "jade");
});

test("issue #219: GameView pre-duel comparison works on Menu, Pass, and Pause, cancels cleanly, and leaks zero English in JA", () => {
  const storage = memoryStorage(), en = mountDom(storage, "en");
  assert.equal(en.nodes["open-loadout"].textContent, "Stance loadout · Jade Balance");
  en.nodes["open-loadout"].onclick();
  const [picker, table, , tradeoffs] = en.nodes.choices.children;
  const cols = table.children[0].children[0].children.slice(1);
  assert.equal(cols.length, 2);
  assert.equal(cols[0].dataset.stanceId, "jade");
  assert.equal(cols[1].dataset.stanceId, "gale");
  assert.ok(textOf(tradeoffs).some((t) => /Gain:/.test(t) && /burst|Flow/i.test(t)));

  picker.children.find((b) => b.dataset.loadoutCandidate === "mirror").onclick();
  const updatedTable = en.nodes.choices.children[1];
  const updatedCols = updatedTable.children[0].children[0].children.slice(1);
  const burstRow = updatedTable.children[1].children.find((r) => r.dataset.metricKey === "burst");
  assert.equal(updatedCols[1].dataset.stanceId, "mirror");
  assert.equal(burstRow.children[2].dataset.diff, "higher");
  assert.ok(textOf(en.nodes.choices.children[3]).some((t) => /Gain:/.test(t) && /Faster Flow/.test(t)));
  assert.equal(en.nodes["modal-actions"].children[0].textContent, "Use Mirror Ward");
  en.nodes["modal-actions"].children[0].onclick();
  assert.equal(en.game.profile.preferredStance, "mirror");
  assert.equal(en.nodes.overlay.hidden, true);

  en.nodes["open-loadout"].onclick();
  en.nodes.choices.children[0].children.find((b) => b.dataset.loadoutCandidate === "jade").onclick();
  en.nodes["modal-actions"].children[1].onclick();
  assert.equal(en.game.profile.preferredStance, "mirror");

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
