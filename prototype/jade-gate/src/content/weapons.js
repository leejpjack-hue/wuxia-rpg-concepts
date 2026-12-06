/**
 * Campaign weapon catalog, hero weapon-type classification, and Temper (+1..+3) stat scaling.
 *
 * Design locks:
 *  - Every hero maps to one of 5 canonical weapon types (`sword`, `polearm`, `staff`, `saber`, `exotic`).
 *  - Heroes may only equip weapons matching their weapon type (`canHeroEquipWeapon`).
 *  - Duplicate drops upgrade Temper by +1 up to `MAX_WEAPON_TEMPER` (+3); duplicates at +3 award Renown.
 *  - Weapon bonuses apply in Campaign mode only (Quick Play stays normalized).
 */
import { heroById } from "./heroes.js";

export const WEAPON_TYPES = Object.freeze(["sword", "polearm", "staff", "saber", "exotic"]);

export const WEAPON_TYPE_LABELS = Object.freeze({
  sword: { name: "Sword", cn: "剣" },
  polearm: { name: "Polearm", cn: "戟・槍" },
  staff: { name: "Staff", cn: "禅杖・棍" },
  saber: { name: "Saber", cn: "刀" },
  exotic: { name: "Exotic", cn: "奇門" },
});

export const MAX_WEAPON_TEMPER = 3;
export const DUPLICATE_MAX_TEMPER_RENOWN = 200;

/** Explicit heroId -> weaponType map covering all 36 heroes cleanly. */
export const HERO_WEAPON_TYPES = Object.freeze({
  // Swords (剣 / Jian / Soft sword / Short sword)
  "zhao-yun": "sword",
  "nie-yinniang": "sword",
  "sun-shangxiang": "sword",
  "lin-daiyu": "sword",
  diaochan: "sword",
  "zhen-huan": "sword",
  "zhao-min": "sword",

  // Polearms (戟・槍 / Halberd / Spear / Glaive)
  "lu-bu": "polearm",
  "guan-yu": "polearm",
  "mu-guiying": "polearm",
  "qin-liangyu": "polearm",
  "bao-sanniang": "polearm",
  "dian-wei": "polearm",
  "lu-su": "polearm",

  // Staves & Monk Spades (禅杖・棍)
  "lu-zhishen": "staff",
  "wu-song": "staff",

  // Sabers & Dao (刀 / Sabers / Cleavers)
  "hu-sanniang": "saber",
  "liang-hongyu": "saber",
  "gu-dasao": "saber",
  "yang-zhi": "saber",
  "bao-zheng": "saber",
  "song-jiang": "saber",
  "wang-xifeng": "saber",
  "hua-fei": "saber",

  // Exotic (奇門 / Fans / Court tablets / Rings)
  "venom-adept": "exotic",
  "di-renjie": "exotic",
  "fan-jin": "exotic",
  "xun-yu": "exotic",
  "wu-yong": "exotic",
  "jia-yuanchun": "exotic",
  "yang-yuhuan": "exotic",
  "empress-yixiu": "exotic",
  "jia-zheng": "exotic",
  "jia-yucun": "exotic",
  "kuang-zhong": "exotic",
  "xue-baochai": "exotic",
});

/** Return the canonical weapon type (`sword`, `polearm`, `staff`, `saber`, or `exotic`) for any hero id or object. */
export function weaponTypeForHero(heroOrId) {
  const id = typeof heroOrId === "string" ? heroOrId : heroOrId?.id;
  if (id && HERO_WEAPON_TYPES[id]) return HERO_WEAPON_TYPES[id];
  const hero = typeof heroOrId === "object" && heroOrId ? heroOrId : heroById(id);
  const w = String(hero?.weapon || "").toLowerCase();
  if (/halberd|spear|crescent blade|glaive/.test(w)) return "polearm";
  if (/spade|staff/.test(w)) return "staff";
  if (/saber|sabre|dao|cleaver|judge/.test(w)) return "saber";
  if (/jian|sword/.test(w)) return "sword";
  return "exotic";
}

/**
 * 15 distinct key-enemy drop weapons (3 per weapon type: Rare, Epic, Legendary).
 * Base stats scale cleanly with Temper (+1..+3) via `effectiveWeaponStats()`.
 */
export const WEAPONS = Object.freeze([
  // ── Swords (剣) ──
  Object.freeze({
    id: "mist-jian",
    name: "Mist-Edge Jian",
    cn: "霧刃剣",
    type: "sword",
    rarity: "rare",
    sourceEnemy: "shadow-assassin",
    stats: Object.freeze({ power: 0.08, maxHp: 0, flowBonus: 2, costDelta: 0 }),
    description: "Forged in bamboo river fog; swift thrusts gather extra Flow.",
  }),
  Object.freeze({
    id: "silver-dragon-jian",
    name: "Silver Dragon Jian",
    cn: "銀龍剣",
    type: "sword",
    rarity: "epic",
    sourceEnemy: "warden",
    stats: Object.freeze({ power: 0.14, maxHp: 10, flowBonus: 2, costDelta: 0 }),
    description: "Tempered steel chased with dragon scales; balanced power and poise.",
  }),
  Object.freeze({
    id: "blood-moon-jian",
    name: "Blood-Moon Imperial Jian",
    cn: "血月天子剣",
    type: "sword",
    rarity: "legendary",
    sourceEnemy: "sovereign",
    stats: Object.freeze({ power: 0.2, maxHp: 18, flowBonus: 0, costDelta: -5 }),
    description: "The Sovereign's crimson-jade sovereign blade; cuts technique Flow cost.",
  }),

  // ── Staves & Monk Spades (禅杖・棍) ──
  Object.freeze({
    id: "canglan-iron-staff",
    name: "Canglan Iron Staff",
    cn: "滄嵐鉄杖",
    type: "staff",
    rarity: "rare",
    sourceEnemy: "canglan-monk",
    stats: Object.freeze({ power: 0.08, maxHp: 14, flowBonus: 0, costDelta: 0 }),
    description: "Heavy cloud-temple iron rod that fortifies stance and vitality.",
  }),
  Object.freeze({
    id: "thunder-bell-spade",
    name: "Thunder-Bell Spade",
    cn: "雷鐘禅杖",
    type: "staff",
    rarity: "epic",
    sourceEnemy: "warden",
    stats: Object.freeze({ power: 0.12, maxHp: 18, flowBonus: 2, costDelta: 0 }),
    description: "Ringing bronze crescent spade that steadies the body and draws Flow.",
  }),
  Object.freeze({
    id: "meridian-pillar-staff",
    name: "Meridian Pillar Staff",
    cn: "天脈鎮杖",
    type: "staff",
    rarity: "legendary",
    sourceEnemy: "sovereign",
    stats: Object.freeze({ power: 0.18, maxHp: 26, flowBonus: 0, costDelta: -5 }),
    description: "Gilded citadel pillar rod; bolsters vitality and eases Flow techniques.",
  }),

  // ── Sabers & Dao (刀) ──
  Object.freeze({
    id: "crimson-crescent-dao",
    name: "Crimson Crescent Dao",
    cn: "紅月双刀",
    type: "saber",
    rarity: "rare",
    sourceEnemy: "venom-adept",
    stats: Object.freeze({ power: 0.1, maxHp: 0, flowBonus: 2, costDelta: 0 }),
    description: "Curved twin-edge brigand dao prized for relentless momentum.",
  }),
  Object.freeze({
    id: "zither-wire-saber",
    name: "Zither-Wire Saber",
    cn: "鳴弦斬刀",
    type: "saber",
    rarity: "epic",
    sourceEnemy: "night-heron",
    stats: Object.freeze({ power: 0.15, maxHp: 0, flowBonus: 0, costDelta: -5 }),
    description: "Whisper-thin singing blade tuned to channel techniques cheaply.",
  }),
  Object.freeze({
    id: "causeway-twin-saber",
    name: "Cloud-Causeway Sabers",
    cn: "雲橋双刀",
    type: "saber",
    rarity: "legendary",
    sourceEnemy: "zhao-min-rival",
    stats: Object.freeze({ power: 0.2, maxHp: 10, flowBonus: 4, costDelta: 0 }),
    description: "Matched causeway blades gleaming with unstoppable Flow cadence.",
  }),

  // ── Polearms (戟・槍) ──
  Object.freeze({
    id: "ashen-banner-halberd",
    name: "Ashen Banner Halberd",
    cn: "灰旗長戟",
    type: "polearm",
    rarity: "rare",
    sourceEnemy: "warden",
    stats: Object.freeze({ power: 0.1, maxHp: 10, flowBonus: 0, costDelta: 0 }),
    description: "Warden-forged iron halberd built to shatter mountain-pass shields.",
  }),
  Object.freeze({
    id: "moon-gate-glaive",
    name: "Moon-Gate Glaive",
    cn: "月門偃月刀",
    type: "polearm",
    rarity: "epic",
    sourceEnemy: "jade-sentinel",
    stats: Object.freeze({ power: 0.15, maxHp: 12, flowBonus: 2, costDelta: 0 }),
    description: "Citadel watchman's crescent glaive with wide sweeping reach.",
  }),
  Object.freeze({
    id: "sky-piercer",
    name: "Sky Piercer",
    cn: "方天画戟",
    type: "polearm",
    rarity: "legendary",
    sourceEnemy: "lu-bu-rival",
    stats: Object.freeze({ power: 0.22, maxHp: 14, flowBonus: 3, costDelta: 0 }),
    description: "The Flying General's peerless twin-crescent thunder halberd.",
  }),

  // ── Exotic (奇門) ──
  Object.freeze({
    id: "adder-venom-rings",
    name: "Adder Venom Rings",
    cn: "毒蛇環",
    type: "exotic",
    rarity: "rare",
    sourceEnemy: "venom-adept",
    stats: Object.freeze({ power: 0.09, maxHp: 0, flowBonus: 3, costDelta: 0 }),
    description: "Chained brass striker rings steeped in mountain nightshade.",
  }),
  Object.freeze({
    id: "vortex-meridian-fan",
    name: "Vortex Meridian Fan",
    cn: "気渦鉄扇",
    type: "exotic",
    rarity: "epic",
    sourceEnemy: "meridian-acolyte",
    stats: Object.freeze({ power: 0.14, maxHp: 0, flowBonus: 0, costDelta: -5 }),
    description: "Iron-ribbed war fan that funnels stray Qi back into techniques.",
  }),
  Object.freeze({
    id: "cloud-jade-fan",
    name: "Cloud-Step Jade Fan",
    cn: "雲歩玉扇",
    type: "exotic",
    rarity: "legendary",
    sourceEnemy: "zhao-min-rival",
    stats: Object.freeze({ power: 0.18, maxHp: 14, flowBonus: 4, costDelta: 0 }),
    description: "Celestial white-jade fan carried across the Cloud Causeway.",
  }),
]);

export const WEAPON_IDS = Object.freeze(WEAPONS.map((w) => w.id));
const WEAPON_BY_ID = new Map(WEAPONS.map((w) => [w.id, w]));

export function weaponById(id) {
  return id ? WEAPON_BY_ID.get(id) || null : null;
}

export function weaponsByType(type) {
  return WEAPONS.filter((w) => w.type === type);
}

/** Check whether `heroOrId` is allowed to equip `weaponOrId` (strict weapon-type match). */
export function canHeroEquipWeapon(heroOrId, weaponOrId) {
  const weapon = typeof weaponOrId === "string" ? weaponById(weaponOrId) : weaponOrId;
  if (!weapon) return false;
  return weaponTypeForHero(heroOrId) === weapon.type;
}

export function clampWeaponTemper(temper) {
  return Number.isFinite(temper)
    ? Math.max(0, Math.min(MAX_WEAPON_TEMPER, Math.floor(temper)))
    : 0;
}

/**
 * Compute effective weapon bonuses after `+1..+3` Temper upgrades.
 * Each Temper level adds +4% power, +6 maxHp (when weapon grants HP), and +1 flowBonus (when weapon grants Flow).
 */
export function effectiveWeaponStats(weaponOrId, temper = 0) {
  const weapon = typeof weaponOrId === "string" ? weaponById(weaponOrId) : weaponOrId;
  if (!weapon) return { power: 0, maxHp: 0, flowBonus: 0, costDelta: 0 };
  const t = clampWeaponTemper(temper);
  const s = weapon.stats;
  return {
    power: Number((s.power + t * 0.04).toFixed(4)),
    maxHp: s.maxHp + (s.maxHp > 0 ? t * 6 : 0),
    flowBonus: s.flowBonus + (s.flowBonus > 0 ? t : 0),
    costDelta: s.costDelta || 0,
  };
}

/** Format a compact stat summary string for UI badges & Armory rows (translatable pieces). */
export function formatWeaponStatSummary(weaponOrId, temper = 0, t = (s) => s) {
  const s = effectiveWeaponStats(weaponOrId, temper);
  const parts = [];
  if (s.power) parts.push(t(`+${Math.round(s.power * 100)}% power`));
  if (s.maxHp) parts.push(t(`+${s.maxHp} max health`));
  if (s.flowBonus) parts.push(t(`+${s.flowBonus} Flow/strike`));
  if (s.costDelta < 0) parts.push(t(`${s.costDelta} technique Flow`));
  return parts.join(" · ");
}
