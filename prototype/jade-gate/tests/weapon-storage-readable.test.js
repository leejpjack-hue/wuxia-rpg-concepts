import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ACTS } from "../src/content/campaign.js";
import { WEAPON_DROP_RATE, weaponSourceEnemyName } from "../src/domain/weapon-drops.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { GameSession } from "../src/domain/session.js";
import { SaveStore, sanitizeProfile } from "../src/platform/save-store.js";
import { GameView } from "../src/presentation/view.js";
import { memoryStorage } from "./helpers.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function mountView(storage = memoryStorage(), { language = "en", rng = Math.random } = {}) {
  const game = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat, rng });
  game.setSetting("language", language);
  const nodes = new Map();
  const element = () => {
    const classes = new Set();
    return {
      children: [], textContent: "", hidden: false, disabled: false, open: true, dataset: {}, className: "",
      style: { setProperty() {} },
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        toggle(c, on) { if (on === undefined) classes.has(c) ? classes.delete(c) : classes.add(c); else on ? classes.add(c) : classes.delete(c); },
        contains(c) { return classes.has(c); },
      },
      setAttribute() {}, getAttribute() { return null; }, addEventListener() {},
      replaceChildren() {}, appendChild(child) { this.children.push(child); },
      querySelector() { return element(); }, querySelectorAll() { return []; },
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
  };
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) nodes.set(match[1], element());
  const view = new GameView(game, document);
  view.setReady(true);
  return { game, storage, view, nodes: Object.fromEntries(nodes) };
}

test("issue #205: weapon drop source persists across SaveStore reload and sanitizes unknown sources", () => {
  assert.equal(WEAPON_DROP_RATE, 0.1);
  assert.equal(weaponSourceEnemyName("warden"), "The Ashen Warden");
  assert.equal(weaponSourceEnemyName("hero-guan-yu"), "Guan Yu");
  assert.equal(weaponSourceEnemyName("unknown-foe"), null);

  const dirty = sanitizeProfile({
    version: 2,
    weapons: ["silver-dragon-jian", "blood-moon-jian", "azure-wave-jian"],
    weaponSources: {
      "silver-dragon-jian": "warden",
      "blood-moon-jian": "bogus-enemy",
      "azure-wave-jian": "hero-bogus",
      "sky-piercer": "lu-bu-rival", // unowned weapon source must be stripped
    },
  });
  assert.deepEqual(dirty.weaponSources, { "silver-dragon-jian": "warden" });

  // Legacy saves without weaponSources load cleanly with {}.
  const legacy = sanitizeProfile({ version: 2, weapons: ["silver-dragon-jian"] });
  assert.deepEqual(legacy.weaponSources, {});
});

test("issue #205: weapon storage is reachable between encounters and after Continue, showing stored, equipped, type, and drop source", () => {
  const storage = memoryStorage();
  // Deterministic drop on key-enemy kill: 0.02 < 0.10, index 1 of warden pool -> silver-dragon-jian.
  let rolls = [0.02, 0.5];
  const first = mountView(storage, { language: "en", rng: () => rolls.shift() ?? 0.5 });
  const actsBefore = ACTS.map((act) => [act.id, act.available]);

  first.game.start("zhao-yun", "campaign", "jade-gate");
  while (first.game.mode === "dialogue") first.game.advanceDialogue(true);
  assert.equal(first.game.mode, "exploring");

  // Defeat a key enemy (warden) so silver-dragon-jian drops with recorded source "warden".
  const idx = first.game.g.roam.field.findIndex((f) => !f.ranged);
  first.game.g.roam.field[idx].kind = "warden";
  first.game.g.openField.intros = { warden: true };
  assert.equal(first.game.beginDuel(idx), true);
  first.game.g.enemies[0].hp = 1;
  assert.equal(first.game.combat.act("attack"), true);
  if (first.game.g.duel?.result?.pending) first.game.acknowledgeFirstDuelResult();
  assert.equal(first.game.profile.weaponSources["silver-dragon-jian"], "warden");

  // Add a legacy stored weapon without recorded source and an incompatible polearm dropped by Lü Bu.
  first.game.profile.weapons.push("blood-moon-jian", "sky-piercer");
  first.game.profile.weaponTemper["blood-moon-jian"] = 0;
  first.game.profile.weaponTemper["sky-piercer"] = 1;
  first.game.profile.weaponSources["sky-piercer"] = "lu-bu-rival";
  first.game.equipWeapon("zhao-yun", "silver-dragon-jian");
  first.game.checkpoint("combat");

  // Simulate return session: load fresh session + Continue -> land at encounter boundary ("exploring").
  const ret = mountView(storage, { language: "en" });
  assert.equal(ret.game.profile.checkpoint.stage, "combat");
  assert.equal(ret.game.continueCheckpoint(), true);
  assert.equal(ret.game.mode, "exploring");
  ret.nodes["modal-actions"].children[0].onclick();

  // Open weapon storage between encounters via Pause -> Armory (exact visible UI path after Continue).
  ret.nodes["roam-pause"].onclick();
  assert.equal(ret.game.mode, "paused");
  const pauseArmoryBtn = ret.nodes["modal-actions"].children.find((b) => b.textContent === "Armory");
  assert.ok(pauseArmoryBtn, "Pause menu between encounters exposes Armory");
  pauseArmoryBtn.onclick();
  assert.equal(ret.nodes.overlay.hidden, false);
  assert.match(ret.nodes["modal-copy"].textContent, /Stored: 3/);
  assert.match(ret.nodes["modal-copy"].textContent, /Zhao Yun can only equip Sword weapons\./);

  const choiceTexts = ret.nodes.choices.children.map((c) => c.textContent);
  // Equipped weapon with recorded enemy drop source
  assert.ok(
    choiceTexts.some((t) => t.includes("Silver Dragon Jian") && t.includes("Sword") && t.includes("Equipped") && t.includes("Dropped by The Ashen Warden")),
    `expected equipped weapon with recorded source in: ${choiceTexts.join(" | ")}`,
  );
  // Stored weapon with unrecorded source
  assert.ok(
    choiceTexts.some((t) => t.includes("Blood-Moon Imperial Jian") && t.includes("Sword") && t.includes("Stored") && t.includes("Source not recorded")),
    `expected stored weapon with unrecorded source in: ${choiceTexts.join(" | ")}`,
  );
  // Incompatible stored weapon with type restriction & drop source
  assert.ok(
    choiceTexts.some((t) => t.includes("Sky Piercer") && t.includes("Polearm") && t.includes("Stored") && t.includes("Requires Polearm") && t.includes("Dropped by Lü Bu")),
    `expected type-restricted stored weapon with drop source in: ${choiceTexts.join(" | ")}`,
  );

  // Switch to Japanese: zero English leaks and plain-language labels.
  ret.game.setSetting("language", "ja");
  const jaTexts = ret.nodes.choices.children.map((c) => c.textContent);
  assert.ok(jaTexts.some((t) => t.includes("銀龍剣") && t.includes("剣") && t.includes("装備中") && t.includes("入手元：灰旗の守将")));
  assert.ok(jaTexts.some((t) => t.includes("血月天子剣") && t.includes("保管中") && t.includes("入手元：記録なし")));
  assert.ok(jaTexts.some((t) => t.includes("方天画戟") && t.includes("戟・槍") && t.includes("保管中") && t.includes("必要武器種：戟・槍") && t.includes("入手元：呂布")));

  // Closing Armory returns to Pause, and Resume returns cleanly to exploring at the encounter boundary.
  ret.nodes["modal-actions"].children[0].onclick();
  assert.equal(ret.game.mode, "paused");
  ret.nodes["modal-actions"].children[0].onclick();
  assert.equal(ret.game.mode, "exploring");
  assert.equal(ret.game.profile.checkpoint.stage, "combat");
  assert.deepEqual(ACTS.map((act) => [act.id, act.available]), actsBefore);
});
