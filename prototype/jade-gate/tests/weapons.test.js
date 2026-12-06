import test from "node:test";
import assert from "node:assert/strict";
import { HEROES, heroById } from "../src/content/heroes.js";
import {
  WEAPONS,
  WEAPON_TYPES,
  MAX_WEAPON_TEMPER,
  DUPLICATE_MAX_TEMPER_RENOWN,
  weaponById,
  weaponTypeForHero,
  canHeroEquipWeapon,
  effectiveWeaponStats,
} from "../src/content/weapons.js";
import {
  WEAPON_DROP_RATE,
  KEY_ENEMY_WEAPON_POOLS,
  isKeyEnemy,
  weaponPoolForEnemy,
  rollKeyEnemyWeaponDrop,
  applyWeaponDrop,
} from "../src/domain/weapon-drops.js";
import {
  SaveStore,
  SAVE_KEY,
  defaultProfile,
  sanitizeProfile,
} from "../src/platform/save-store.js";
import { GameSession } from "../src/domain/session.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { translate } from "../src/locales/i18n.js";
import { memoryStorage, quickParty } from "./helpers.js";

test("weapon catalog: all 36 heroes map to a valid weapon type and all 15 weapons have JA translations", () => {
  for (const hero of HEROES) {
    const type = weaponTypeForHero(hero);
    assert.ok(WEAPON_TYPES.includes(type), `${hero.id} maps to valid weapon type: ${type}`);
  }
  assert.equal(weaponTypeForHero("zhao-yun"), "sword");
  assert.equal(weaponTypeForHero("lu-zhishen"), "staff");
  assert.equal(weaponTypeForHero("hu-sanniang"), "saber");
  assert.equal(weaponTypeForHero("lu-bu"), "polearm");
  assert.equal(weaponTypeForHero("venom-adept"), "exotic");

  assert.equal(WEAPONS.length, 15);
  for (const w of WEAPONS) {
    assert.ok(WEAPON_TYPES.includes(w.type), `weapon ${w.id} has valid type`);
    const ja = translate(w.name, "ja");
    assert.notEqual(ja, w.name, `weapon ${w.id} has Japanese translation`);
  }
});

test("Function 1: SaveStore persists weapons, +1..+3 Temper, type-checked equips, and Campaign checkpoints", () => {
  const storage = memoryStorage();
  const store = new SaveStore(storage);
  const p = defaultProfile();
  p.weapons = ["silver-dragon-jian", "sky-piercer"];
  p.weaponTemper = { "silver-dragon-jian": 2, "sky-piercer": 1 };
  p.equippedWeapons = {
    "zhao-yun": "silver-dragon-jian",
    "lu-bu": "sky-piercer",
  };
  assert.equal(store.save(p), true);

  const reloaded = new SaveStore(storage).load();
  assert.deepEqual(reloaded.weapons, ["silver-dragon-jian", "sky-piercer"]);
  assert.deepEqual(reloaded.weaponTemper, { "silver-dragon-jian": 2, "sky-piercer": 1 });
  assert.deepEqual(reloaded.equippedWeapons, {
    "zhao-yun": "silver-dragon-jian",
    "lu-bu": "sky-piercer",
  });
  assert.equal(reloaded.codex.weapons["silver-dragon-jian"], true);

  // Sanitization rejects unknown weapons, unowned equips, wrong-type equips, and out-of-range Temper!
  const dirty = sanitizeProfile({
    version: 2,
    weapons: ["silver-dragon-jian", "fake-sword", "silver-dragon-jian"],
    weaponTemper: { "silver-dragon-jian": 99, "sky-piercer": 2 },
    equippedWeapons: {
      "zhao-yun": "sky-piercer",       // wrong type AND unowned
      "lu-bu": "silver-dragon-jian",   // owned, but wrong weapon type (polearm != sword)
      "hu-sanniang": "fake-sword",
    },
  });
  assert.deepEqual(dirty.weapons, ["silver-dragon-jian"]);
  assert.deepEqual(dirty.weaponTemper, { "silver-dragon-jian": MAX_WEAPON_TEMPER });
  assert.deepEqual(dirty.equippedWeapons, {});

  // Backward compatibility: older v2 saves without weapon keys load cleanly
  const legacy = sanitizeProfile({ version: 2, wallet: 500 });
  assert.deepEqual(legacy.weapons, []);
  assert.deepEqual(legacy.weaponTemper, {});
  assert.deepEqual(legacy.equippedWeapons, {});
  assert.equal(legacy.wallet, 500);
});

test("Function 2: Weapon equipping enforces weapon-type restrictions, Campaign-only stats, and clean stat swaps", () => {
  const storage = memoryStorage();
  const game = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  game.profile.weapons = ["silver-dragon-jian", "blood-moon-jian", "sky-piercer", "thunder-bell-spade", "zither-wire-saber"];
  game.profile.weaponTemper = { "silver-dragon-jian": 2, "blood-moon-jian": 0, "sky-piercer": 1 };
  game.save();

  // Type restriction enforcement
  assert.equal(canHeroEquipWeapon("zhao-yun", "silver-dragon-jian"), true);
  assert.equal(canHeroEquipWeapon("zhao-yun", "sky-piercer"), false);
  assert.throws(() => game.equipWeapon("zhao-yun", "sky-piercer"), /can only equip Sword/);
  assert.throws(() => game.equipWeapon("lu-zhishen", "zither-wire-saber"), /can only equip Staff/);
  assert.throws(() => game.equipWeapon("hu-sanniang", "silver-dragon-jian"), /can only equip Saber/);
  assert.throws(() => game.equipWeapon("zhao-yun", "mist-jian"), /not obtained/);

  // Valid equip persists to SaveStore
  assert.equal(game.equipWeapon("zhao-yun", "silver-dragon-jian"), true);
  assert.equal(game.profile.equippedWeapons["zhao-yun"], "silver-dragon-jian");
  const saved = JSON.parse(storage.getItem(SAVE_KEY));
  assert.equal(saved.equippedWeapons["zhao-yun"], "silver-dragon-jian");

  // Campaign applies weapon stats (including +2 Temper!)
  const baseHero = heroById("zhao-yun");
  const expected = effectiveWeaponStats("silver-dragon-jian", 2);
  assert.equal(expected.power, 0.22); // 0.14 + 2*0.04
  assert.equal(expected.maxHp, 22);   // 10 + 2*6
  assert.equal(expected.flowBonus, 4); // 2 + 2*1

  game.start("zhao-yun", "campaign");
  assert.equal(game.g.p.equippedWeaponId, "silver-dragon-jian");
  assert.equal(game.g.p.equippedWeaponTemper, 2);
  assert.equal(game.g.p.maxHp, baseHero.hp + expected.maxHp);
  assert.ok(Math.abs(game.g.p.power - (1 + expected.power)) < 1e-6);
  assert.equal(game.g.p.flowBonus, expected.flowBonus);

  // Swap weapon between fights (while exploring): subtracts old stats and applies new stats cleanly with ZERO drift!
  while (game.mode === "dialogue") game.advanceDialogue(true);
  assert.equal(game.mode, "exploring");
  assert.equal(game.equipWeapon("zhao-yun", "blood-moon-jian"), true);
  const bm = effectiveWeaponStats("blood-moon-jian", 0);
  assert.equal(game.g.p.equippedWeaponId, "blood-moon-jian");
  assert.equal(game.g.p.maxHp, baseHero.hp + bm.maxHp);
  assert.ok(Math.abs(game.g.p.power - (1 + bm.power)) < 1e-6);
  assert.equal(game.g.p.cost, 40 + bm.costDelta);

  // Unequip returns cleanly to exact hero baseline
  assert.equal(game.equipWeapon("zhao-yun", null), true);
  assert.equal(game.g.p.equippedWeaponId, null);
  assert.equal(game.g.p.maxHp, baseHero.hp);
  assert.ok(Math.abs(game.g.p.power - 1) < 1e-6);
  assert.equal(game.g.p.flowBonus, 0);
  assert.equal(game.g.p.cost, 40);

  // Mid-duel equip is rejected
  const meleeIdx = game.g.roam.field.findIndex((f) => !f.ranged);
  assert.equal(game.beginDuel(meleeIdx), true);
  assert.equal(game.mode, "playing");
  assert.equal(game.equipWeapon("zhao-yun", "silver-dragon-jian"), false);

  // Campaign-only enforcement: Quick Play stays 100% normalized even with weapon equipped on profile!
  game.menu();
  assert.equal(game.equipWeapon("zhao-yun", "silver-dragon-jian"), true);
  game.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  assert.equal(game.g.p.equippedWeaponId, null);
  assert.equal(game.g.p.maxHp, baseHero.hp);
  assert.equal(game.g.p.power, 1);
  assert.equal(game.g.p.flowBonus, 0);
});

test("Function 3: Key enemies drop distinct random weapons at exact 10% rate, duplicates grant +1 Temper up to +3", () => {
  assert.equal(WEAPON_DROP_RATE, 0.1);

  // Non-key enemies & escorts never drop weapons (0% even if rng returns 0)
  for (const grunt of ["guard", "archer", "skiff-archer", "gate-shield", "halberdier", "banner-guard", "qi-warden", "bell-guard"]) {
    assert.equal(isKeyEnemy(grunt), false, `${grunt} is not a key enemy`);
    const res = rollKeyEnemyWeaponDrop(grunt, defaultProfile(), () => 0);
    assert.equal(res.dropped, false);
  }

  // All 5 Act Bosses, key elites, and named legend rivals are key enemies with multi-weapon pools
  for (const keyKind of ["warden", "night-heron", "lu-bu-rival", "sovereign", "zhao-min-rival", "venom-adept", "canglan-monk", "jade-sentinel", "meridian-acolyte", "shadow-assassin", "hero-guan-yu"]) {
    assert.equal(isKeyEnemy(keyKind), true, `${keyKind} is a key enemy`);
    assert.ok(weaponPoolForEnemy(keyKind).length >= 2, `${keyKind} drops from a multi-weapon pool`);
  }

  // Exact 10% boundary check: 0.0999 drops; 0.10 does not!
  const p = defaultProfile();
  let seq = [0.0999, 0.0];
  const hit = rollKeyEnemyWeaponDrop("warden", p, () => seq.shift() ?? 0);
  assert.equal(hit.dropped, true);
  assert.equal(hit.outcome, "new");
  assert.equal(hit.weapon.id, KEY_ENEMY_WEAPON_POOLS.warden[0]);

  const miss = rollKeyEnemyWeaponDrop("warden", p, () => 0.1);
  assert.equal(miss.dropped, false);
  assert.equal(miss.keyEnemy, true);

  // Duplicate drops grant +1 Temper up to +3, then +200 Renown on max temper
  applyWeaponDrop(p, hit);
  assert.deepEqual(p.weapons, [hit.weapon.id]);
  assert.equal(p.weaponTemper[hit.weapon.id], 0);

  for (let expectedTemper = 1; expectedTemper <= MAX_WEAPON_TEMPER; expectedTemper++) {
    let s = [0.01, 0.0];
    const dup = rollKeyEnemyWeaponDrop("warden", p, () => s.shift() ?? 0);
    assert.equal(dup.dropped, true);
    assert.equal(dup.outcome, "temper");
    assert.equal(dup.temper, expectedTemper);
    applyWeaponDrop(p, dup);
    assert.equal(p.weaponTemper[hit.weapon.id], expectedTemper);
  }

  // Next duplicate at +3 awards +200 Renown without exceeding MAX_WEAPON_TEMPER
  let sMax = [0.01, 0.0];
  const maxDup = rollKeyEnemyWeaponDrop("warden", p, () => sMax.shift() ?? 0);
  assert.equal(maxDup.dropped, true);
  assert.equal(maxDup.outcome, "max-renown");
  assert.equal(maxDup.renownBonus, DUPLICATE_MAX_TEMPER_RENOWN);
  const walletBefore = p.wallet;
  applyWeaponDrop(p, maxDup);
  assert.equal(p.weaponTemper[hit.weapon.id], MAX_WEAPON_TEMPER);
  assert.equal(p.wallet, walletBefore + DUPLICATE_MAX_TEMPER_RENOWN);

  // Statistical verification over 20,000 deterministic rolls: rate ~10% and all pool weapons appear
  let seed = 0x12345678;
  const prng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  let drops = 0;
  const seenWeapons = new Set();
  for (let i = 0; i < 20000; i++) {
    const r = rollKeyEnemyWeaponDrop("warden", defaultProfile(), prng);
    if (r.dropped) {
      drops++;
      seenWeapons.add(r.weapon.id);
    }
  }
  const rate = drops / 20000;
  assert.ok(rate >= 0.09 && rate <= 0.11, `observed drop rate ${rate.toFixed(4)} must be ~10%`);
  assert.equal(seenWeapons.size, KEY_ENEMY_WEAPON_POOLS.warden.length, "all distinct weapons in boss pool dropped");
});

test("End-to-end Campaign duel win against key enemy triggers 10% drop, saves immediately, and live-tempers equipped weapon", () => {
  const storage = memoryStorage();
  // Always hit 10% drop (0.02) and pick index 1 of warden pool ("silver-dragon-jian") -> 0.5
  let calls = [0.02, 0.5, 0.02, 0.5];
  const game = new GameSession(new SaveStore(storage), {
    combatFactory: createCardCombat,
    rng: () => calls.shift() ?? 0.5,
  });
  const droppedEvents = [];
  game.bus.on("weapon:dropped", (d) => droppedEvents.push(d));

  game.start("zhao-yun", "campaign");
  while (game.mode === "dialogue") game.advanceDialogue(true);
  // Find a key enemy (named rival or boss) on the field and defeat them in a duel
  const keyIdx = game.g.roam.field.findIndex((f) => isKeyEnemy(f.kind) && !f.ranged);
  assert.ok(keyIdx >= 0, "campaign pass contains a melee key enemy");
  const target = game.g.roam.field[keyIdx];
  // Force warden kind so index 1 picks silver-dragon-jian deterministically
  target.kind = "warden";
  game.g.openField.intros = { warden: true };
  assert.equal(game.beginDuel(keyIdx), true);
  game.g.enemies[0].hp = 1;
  assert.equal(game.combat.act("attack"), true);

  assert.equal(droppedEvents.length, 1);
  assert.equal(droppedEvents[0].outcome, "new");
  assert.equal(droppedEvents[0].weapon.id, "silver-dragon-jian");
  assert.ok(game.profile.weapons.includes("silver-dragon-jian"));

  // Persisted immediately to storage even before finishing another run!
  const reloaded = new SaveStore(storage).load();
  assert.ok(reloaded.weapons.includes("silver-dragon-jian"));
  assert.equal(reloaded.weaponTemper["silver-dragon-jian"], 0);

  // Equip on Zhao Yun, then checkpoint & reload into a fresh session -> checkpoint keeps equipped weapon!
  game.menu();
  assert.equal(game.equipWeapon("zhao-yun", "silver-dragon-jian"), true);
  game.start("zhao-yun", "campaign");
  while (game.mode === "dialogue") game.advanceDialogue(true);
  game.checkpoint("combat");
  const powerBefore = game.g.p.power;

  const game2 = new GameSession(new SaveStore(storage), { combatFactory: createCardCombat });
  assert.equal(game2.continueCheckpoint(), true);
  assert.equal(game2.g.p.equippedWeaponId, "silver-dragon-jian");
  assert.ok(Math.abs(game2.g.p.power - powerBefore) < 1e-6);
});
