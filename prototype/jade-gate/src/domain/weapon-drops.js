/**
 * Key-Enemy Random Weapon Drop Engine (exact 10% drop rate + duplicate +1 Temper upgrades).
 *
 * Pure domain module with injectable `rng` so drop probability, pool diversity,
 * key-enemy gating, and Temper capping are 100% deterministically unit-testable.
 */
import { DUEL_ENEMIES, isNamedRivalKind } from "../content/duels.js";
import { heroById } from "../content/heroes.js";
import {
  MAX_WEAPON_TEMPER,
  DUPLICATE_MAX_TEMPER_RENOWN,
  weaponById,
  weaponsByType,
  weaponTypeForHero,
  clampWeaponTemper,
} from "../content/weapons.js";

/** Locked 10% drop chance on defeating any key enemy. */
export const WEAPON_DROP_RATE = 0.1;

/** Key enemy kinds -> distinct thematic weapon pools (multiple weapons per boss/key enemy). */
export const KEY_ENEMY_WEAPON_POOLS = Object.freeze({
  // Act I–V Bosses
  warden: Object.freeze(["ashen-banner-halberd", "silver-dragon-jian", "thunder-bell-spade"]),
  "night-heron": Object.freeze(["zither-wire-saber", "mist-jian", "moon-gate-glaive", "vortex-meridian-fan"]),
  "lu-bu-rival": Object.freeze(["sky-piercer", "meridian-pillar-staff", "moon-gate-glaive"]),
  sovereign: Object.freeze(["blood-moon-jian", "meridian-pillar-staff", "causeway-twin-saber", "cloud-jade-fan"]),
  "zhao-min-rival": Object.freeze(["causeway-twin-saber", "cloud-jade-fan", "sky-piercer"]),

  // Key Elites across the mountain pass & citadel
  "venom-adept": Object.freeze(["adder-venom-rings", "crimson-crescent-dao"]),
  "shadow-assassin": Object.freeze(["mist-jian", "crimson-crescent-dao"]),
  "canglan-monk": Object.freeze(["canglan-iron-staff", "thunder-bell-spade"]),
  "jade-sentinel": Object.freeze(["moon-gate-glaive", "ashen-banner-halberd"]),
  "meridian-acolyte": Object.freeze(["vortex-meridian-fan", "mist-jian"]),
});

/** Return the weapon ID pool for a key enemy, or an empty array for non-key grunts/escorts. */
export function weaponPoolForEnemy(enemyKind) {
  if (!enemyKind || typeof enemyKind !== "string") return [];
  if (KEY_ENEMY_WEAPON_POOLS[enemyKind]) return [...KEY_ENEMY_WEAPON_POOLS[enemyKind]];
  // Named legend story rivals (`hero-<id>`) drop from the weapon pool matching their own weapon type!
  if (isNamedRivalKind(enemyKind)) {
    const heroId = enemyKind.replace(/^hero-/, "");
    return weaponsByType(weaponTypeForHero(heroId)).map((w) => w.id);
  }
  return [];
}

/** Resolve the plain-language enemy name for a recorded drop source kind, or null if unknown. */
export function weaponSourceEnemyName(enemyKind) {
  if (!enemyKind || typeof enemyKind !== "string") return null;
  if (DUEL_ENEMIES[enemyKind]?.name) return DUEL_ENEMIES[enemyKind].name;
  if (isNamedRivalKind(enemyKind)) {
    return heroById(enemyKind.replace(/^hero-/, ""))?.name || null;
  }
  return null;
}

/** True iff defeating `enemyKind` qualifies for a 10% weapon drop roll. */
export function isKeyEnemy(enemyKind) {
  if (!enemyKind || typeof enemyKind !== "string") return false;
  if (DUEL_ENEMIES[enemyKind]?.escort) return false;
  return weaponPoolForEnemy(enemyKind).length > 0;
}

/**
 * Roll a 10% random weapon drop against `enemyKind`.
 * Uses two clean RNG reads when a drop hits (or derives index cleanly if a constant RNG is injected).
 *
 * Returns:
 *  - `{ dropped: false, keyEnemy, weapon: null, outcome: "none", temper: 0, renownBonus: 0 }`
 *  - `{ dropped: true, keyEnemy: true, weapon, outcome: "new" | "temper" | "max-renown", temper, renownBonus }`
 */
export function rollKeyEnemyWeaponDrop(enemyKind, profile = null, rng = Math.random) {
  const pool = weaponPoolForEnemy(enemyKind);
  if (!pool.length) {
    return { dropped: false, keyEnemy: false, weapon: null, droppedBy: null, outcome: "none", temper: 0, renownBonus: 0 };
  }
  const roll = rng();
  if (!(roll < WEAPON_DROP_RATE)) {
    return { dropped: false, keyEnemy: true, weapon: null, droppedBy: null, outcome: "none", temper: 0, renownBonus: 0 };
  }
  const pickRoll = rng();
  const clamped = Number.isFinite(pickRoll) ? Math.max(0, Math.min(0.9999999, pickRoll)) : 0;
  const weaponId = pool[Math.floor(clamped * pool.length)];
  const weapon = weaponById(weaponId);
  if (!weapon) {
    return { dropped: false, keyEnemy: true, weapon: null, droppedBy: null, outcome: "none", temper: 0, renownBonus: 0 };
  }
  const owned = Array.isArray(profile?.weapons) && profile.weapons.includes(weapon.id);
  if (!owned) {
    return {
      dropped: true,
      keyEnemy: true,
      weapon,
      droppedBy: enemyKind,
      outcome: "new",
      temper: 0,
      renownBonus: 0,
    };
  }
  const currentTemper = clampWeaponTemper(profile?.weaponTemper?.[weapon.id] || 0);
  if (currentTemper < MAX_WEAPON_TEMPER) {
    return {
      dropped: true,
      keyEnemy: true,
      weapon,
      droppedBy: enemyKind,
      outcome: "temper",
      temper: currentTemper + 1,
      renownBonus: 0,
    };
  }
  return {
    dropped: true,
    keyEnemy: true,
    weapon,
    droppedBy: enemyKind,
    outcome: "max-renown",
    temper: MAX_WEAPON_TEMPER,
    renownBonus: DUPLICATE_MAX_TEMPER_RENOWN,
  };
}

/** Mutate `profile` cleanly to record a successful drop result (`new`, `+1` temper, or max-temper Renown). */
export function applyWeaponDrop(profile, drop) {
  if (!profile || !drop?.dropped || !drop.weapon) return false;
  profile.weapons ||= [];
  profile.weaponTemper ||= {};
  profile.weaponSources ||= {};
  profile.codex ||= { heroes: {}, rivals: {}, curios: {}, weapons: {} };
  profile.codex.weapons ||= {};
  const id = drop.weapon.id;
  if (drop.outcome === "new") {
    if (!profile.weapons.includes(id)) profile.weapons.push(id);
    profile.weaponTemper[id] = clampWeaponTemper(profile.weaponTemper[id] || 0);
    if (drop.droppedBy) profile.weaponSources[id] = drop.droppedBy;
    profile.codex.weapons[id] = true;
    return true;
  }
  if (drop.outcome === "temper") {
    if (!profile.weapons.includes(id)) profile.weapons.push(id);
    profile.weaponTemper[id] = clampWeaponTemper(drop.temper);
    if (drop.droppedBy && !profile.weaponSources[id]) profile.weaponSources[id] = drop.droppedBy;
    profile.codex.weapons[id] = true;
    return true;
  }
  if (drop.outcome === "max-renown") {
    profile.wallet = (profile.wallet || 0) + (drop.renownBonus || DUPLICATE_MAX_TEMPER_RENOWN);
    return true;
  }
  return false;
}
