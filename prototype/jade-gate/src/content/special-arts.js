/**
 * Expanded Main Character Special Motions & Selectable Combat Stances.
 * Solves the 2-3 repetitive-action bottleneck by giving every hero:
 *  - Key 6: Quick Burst Art (15 Flow) — accessible after a single Strike/Guard
 *  - Key 7: Active Parry-Riposte Motion (10 Flow) — high-mitigation blade deflect + Flow refund
 *  - Key 8: Isekai Overdrive Ultimate (60 Flow) — multi-beat sakuga finisher
 *  - Selectable Combat Stance (`jade` Balanced / `gale` Speed / `mirror` Counter)
 */

export const COMBAT_STANCES = Object.freeze({
  jade: {
    id: "jade",
    name: "Jade Balance",
    cn: "玉衡",
    damageMult: 1,
    flowBonus: 0,
    guardBonus: 0,
    counterMult: 1,
    description: "Balanced discipline. Standard strike, guard, and Flow pacing.",
  },
  gale: {
    id: "gale",
    name: "Gale Rush",
    cn: "疾風",
    damageMult: 1.15,
    flowBonus: 4,
    guardBonus: -0.1,
    counterMult: 1,
    description: "+15% offensive damage and +4 Flow on Strike; guard softens by 10%.",
  },
  mirror: {
    id: "mirror",
    name: "Mirror Ward",
    cn: "鏡守",
    damageMult: 0.95,
    flowBonus: 2,
    guardBonus: 0.1,
    counterMult: 1.25,
    description: "+10% guard/parry mitigation and +25% counter-riposte damage.",
  },
});

export const STANCE_IDS = Object.freeze(Object.keys(COMBAT_STANCES));
export const stanceById = (id) => COMBAT_STANCES[id] || COMBAT_STANCES.jade;

const HERO_SPECIAL_ARTS = {
  "zhao-yun": {
    burst: {
      name: "Silver Flash Thrust", cn: "銀閃連突", flow: 15,
      multiplier: 1.45, hits: 2, pierceGuard: true, flowGain: 6,
      description: "2-hit silver lance blitz: 145% guard-piercing damage, +6 Flow.",
    },
    parry: {
      name: "Gale Deflect", cn: "旋風受流", flow: 10,
      protect: 0.9, multiplier: 0.75, flowGain: 12, breakFocus: 1,
      description: "Deflect 90% of the reply, riposte for 75% damage, +12 Flow.",
    },
    ultimate: {
      name: "Nine-Heavens White Dragon", cn: "九天白龍閃", flow: 60,
      multiplier: 3.4, protect: 0.5, heal: 12, pierceGuard: true, breakFocus: 99,
      description: "Overdrive lance storm: 340% guard-piercing damage, halve reply, +12 health, shatter focus.",
    },
  },
  "lu-zhishen": {
    burst: {
      name: "Lotus Breaker Ram", cn: "蓮華衝撞", flow: 15,
      multiplier: 1.35, protect: 0.35, pierceGuard: true, flowGain: 4,
      description: "Crashing shoulder charge: 135% damage, block 35% of the reply.",
    },
    parry: {
      name: "Iron Bell Counter", cn: "鉄鐘反撃", flow: 10,
      protect: 0.9, multiplier: 0.7, heal: 5, flowGain: 10, breakFocus: 1,
      description: "Bell-guard 90% of the reply, counter for 70%, +5 health, +10 Flow.",
    },
    ultimate: {
      name: "Heaven-Shaking Golden Bell", cn: "震天金剛鐘", flow: 60,
      multiplier: 2.9, stun: true, heal: 24, pierceGuard: true, breakFocus: 99,
      description: "Golden lotus shockwave: 290% damage, STUN rival, +24 health, shatter focus.",
    },
  },
  "hu-sanniang": {
    burst: {
      name: "Twin-Moon Flurry", cn: "双月乱舞", flow: 15,
      multiplier: 1.4, hits: 3, bleed: { turns: 2, amount: 3 }, pierceGuard: true,
      description: "3-hit crimson dance: 140% damage and Bleed (3×2 turns).",
    },
    parry: {
      name: "Sakura Feint Riposte", cn: "紅桜見切", flow: 10,
      protect: 0.88, multiplier: 0.85, flowGain: 12, breakFocus: 1,
      description: "Evade-parry 88% of the reply, slash back for 85%, +12 Flow.",
    },
    ultimate: {
      name: "Crimson Eclipse Waltz", cn: "紅蝕円舞曲", flow: 60,
      multiplier: 3.6, heal: 18, bleed: { turns: 3, amount: 6 }, pierceGuard: true, breakFocus: 99,
      description: "Isekai twin-blade overdrive: 360% damage, heavy Bleed (6×3), +18 health.",
    },
  },
  "lu-bu": {
    burst: {
      name: "Violet Fang Dash", cn: "紫電突貫", flow: 15,
      multiplier: 1.55, pierceGuard: true, flowGain: 4,
      description: "Lightning halberd lunge: 155% guard-piercing damage.",
    },
    parry: {
      name: "Sky-Haft Deflect", cn: "覇王弾き", flow: 10,
      protect: 0.85, multiplier: 0.95, flowGain: 10, breakFocus: 1,
      description: "Smash aside 85% of the reply and counter for 95% damage, +10 Flow.",
    },
    ultimate: {
      name: "Demon-God Sky Shatter", cn: "魔神裂天戟", flow: 60,
      multiplier: 4.0, pierceGuard: true, breakFocus: 99,
      description: "Catastrophic amethyst halberd: 400% guard-piercing damage, shatter focus.",
    },
  },
};

const DEFAULT_ARTS = Object.freeze({
  burst: {
    name: "Astral Combo Flash", cn: "星閃連撃", flow: 15,
    multiplier: 1.4, hits: 2, pierceGuard: true, flowGain: 5,
    description: "2-hit swift isekai combo: 140% guard-piercing damage, +5 Flow.",
  },
  parry: {
    name: "Blade-Mirror Parry", cn: "鏡刃受流", flow: 10,
    protect: 0.88, multiplier: 0.75, flowGain: 12, breakFocus: 1,
    description: "Parry 88% of the reply, riposte for 75% damage, +12 Flow.",
  },
  ultimate: {
    name: "Starlight Overdrive", cn: "星光覚醒斬", flow: 60,
    multiplier: 3.3, protect: 0.4, heal: 14, pierceGuard: true, breakFocus: 99,
    description: "Isekai overdrive finisher: 330% guard-piercing damage, 40% guard, +14 health.",
  },
});

const artsCache = new Map();

/** O(1) lookup of extra special arts (`burst`, `parry`, `ultimate`) for any hero. */
export function specialArtsFor(heroId) {
  if (!heroId) return DEFAULT_ARTS;
  if (artsCache.has(heroId)) return artsCache.get(heroId);
  const custom = HERO_SPECIAL_ARTS[heroId];
  const merged = custom
    ? Object.freeze({
        burst: Object.freeze(custom.burst),
        parry: Object.freeze(custom.parry),
        ultimate: Object.freeze(custom.ultimate),
      })
    : DEFAULT_ARTS;
  artsCache.set(heroId, merged);
  return merged;
}

export function specialArtByKey(heroId, action) {
  const arts = specialArtsFor(heroId);
  return arts[action] || null;
}

export const EXTRA_ACTION_KEYS = Object.freeze(["burst", "parry", "ultimate"]);
