/**
 * Expanded Main Character Special Motions & Selectable Combat Stances for Card Mode.
 * Gives every hero 7 rich special arts on top of core Strike/Guard/Technique/Tea/Signature:
 *  - Key 6: Quick Burst Art (15 Flow)
 *  - Key 7: Active Parry-Riposte Motion (10 Flow)
 *  - Key 8: Isekai Overdrive Ultimate (60 Flow)
 *  - Key 9: Aerial Sky-Step Launcher (20 Flow — 50% aerial evade + Vulnerable mark)
 *  - Key 0: Spirit Awaken / Qi Charge (0 Flow — +35 Flow, +10 HP, +45% next strike, 40% brace)
 *  - Key Q: Guard-Break Crusher (20 Flow — 2x vs Guarding rival + focus shatter)
 *  - Key R: Phantom Mirage Step (25 Flow — 100% dodge + afterimage strike + Bleed)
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
    aerial: {
      name: "Dragon Sky-Step", cn: "龍騰昇空", flow: 20,
      multiplier: 1.65, protect: 0.5, pierceGuard: true, vulnerable: { turns: 2, bonus: 0.35 },
      description: "Leaping lance arc: 165% damage, evade 50%, mark rival Vulnerable (+35% next hits).",
    },
    awaken: {
      name: "White-Dragon Breath", cn: "白龍息吹", flow: 0,
      protect: 0.4, heal: 10, flowGain: 35, charged: 1.45,
      description: "0 Flow surge: +35 Flow, +10 health, +45% next Strike, brace 40%.",
    },
    breaker: {
      name: "Gate-Piercing Lance", cn: "破門貫槍", flow: 20,
      multiplier: 1.5, guardBonusMult: 2, pierceGuard: true, breakFocus: 99,
      description: "Guard crusher: 150% damage (300% vs Guard!), shatters rival focus.",
    },
    mirage: {
      name: "Silver Afterimage", cn: "銀影分身", flow: 25,
      multiplier: 0.95, vanish: true, pierceGuard: true, bleed: { turns: 2, amount: 4 },
      description: "100% mirage evade (0 damage taken), counter-cut 95%, Bleed (4×2).",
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
    aerial: {
      name: "Cloud-Vault Slam", cn: "飛雲落槌", flow: 20,
      multiplier: 1.6, protect: 0.5, pierceGuard: true, vulnerable: { turns: 2, bonus: 0.35 },
      description: "Vaulting staff drop: 160% damage, evade 50%, mark rival Vulnerable (+35%).",
    },
    awaken: {
      name: "Golden-Lotus Mantra", cn: "金蓮真言", flow: 0,
      protect: 0.45, heal: 14, flowGain: 35, charged: 1.45,
      description: "0 Flow chant: +35 Flow, +14 health, +45% next Strike, brace 45%.",
    },
    breaker: {
      name: "Mountain-Shatter Swing", cn: "砕山鉄禅", flow: 20,
      multiplier: 1.55, guardBonusMult: 2, pierceGuard: true, breakFocus: 99,
      description: "Armor breaker: 155% damage (310% vs Guard!), shatters rival focus.",
    },
    mirage: {
      name: "Phantom Bell Step", cn: "幻鐘歩法", flow: 25,
      multiplier: 0.9, vanish: true, pierceGuard: true, bleed: { turns: 2, amount: 4 },
      description: "100% mirage evade (0 damage taken), counter-slam 90%, Bleed (4×2).",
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
    aerial: {
      name: "Crescent Moon Rise", cn: "昇月双斬", flow: 20,
      multiplier: 1.7, protect: 0.55, pierceGuard: true, vulnerable: { turns: 2, bonus: 0.35 },
      description: "Twin-saber rising spin: 170% damage, evade 55%, mark Vulnerable (+35%).",
    },
    awaken: {
      name: "Crimson Spirit Surge", cn: "紅月覚醒", flow: 0,
      protect: 0.4, heal: 10, flowGain: 35, charged: 1.5,
      description: "0 Flow surge: +35 Flow, +10 health, +50% next Strike, brace 40%.",
    },
    breaker: {
      name: "Mirror-Split Cross", cn: "破鏡双閃", flow: 20,
      multiplier: 1.5, guardBonusMult: 2, pierceGuard: true, breakFocus: 99,
      description: "Cross-blade shatter: 150% damage (300% vs Guard!), shatters rival focus.",
    },
    mirage: {
      name: "Scarlet Mirage Waltz", cn: "紅幻残像", flow: 25,
      multiplier: 1.05, vanish: true, pierceGuard: true, bleed: { turns: 2, amount: 5 },
      description: "100% mirage evade (0 damage taken), twin-echo cut 105%, Bleed (5×2).",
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
    aerial: {
      name: "Heaven-Piercing Vault", cn: "昇天破軍", flow: 20,
      multiplier: 1.75, protect: 0.45, pierceGuard: true, vulnerable: { turns: 2, bonus: 0.35 },
      description: "Skyward halberd arc: 175% damage, evade 45%, mark Vulnerable (+35%).",
    },
    awaken: {
      name: "War-God Resonance", cn: "戦神共鳴", flow: 0,
      protect: 0.35, heal: 10, flowGain: 35, charged: 1.55,
      description: "0 Flow resonance: +35 Flow, +10 health, +55% next Strike, brace 35%.",
    },
    breaker: {
      name: "Fortress-Cleaver", cn: "破城一閃", flow: 20,
      multiplier: 1.65, guardBonusMult: 2, pierceGuard: true, breakFocus: 99,
      description: "Guard annihilator: 165% damage (330% vs Guard!), shatters rival focus.",
    },
    mirage: {
      name: "Lightning Flicker", cn: "雷影瞬歩", flow: 25,
      multiplier: 1.0, vanish: true, pierceGuard: true, bleed: { turns: 2, amount: 4 },
      description: "100% lightning blink (0 damage taken), counter-cut 100%, Bleed (4×2).",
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
  aerial: {
    name: "Sky-Step Launcher", cn: "天翔連斬", flow: 20,
    multiplier: 1.6, protect: 0.5, pierceGuard: true, vulnerable: { turns: 2, bonus: 0.35 },
    description: "Leaping isekai slash: 160% damage, evade 50%, mark Vulnerable (+35%).",
  },
  awaken: {
    name: "Spirit Qi Surge", cn: "霊気覚醒", flow: 0,
    protect: 0.4, heal: 10, flowGain: 35, charged: 1.45,
    description: "0 Flow surge: +35 Flow, +10 health, +45% next Strike, brace 40%.",
  },
  breaker: {
    name: "Guard-Break Smash", cn: "破盾強撃", flow: 20,
    multiplier: 1.5, guardBonusMult: 2, pierceGuard: true, breakFocus: 99,
    description: "Crushing slam: 150% damage (300% vs Guard!), shatters rival focus.",
  },
  mirage: {
    name: "Phantom Mirage Step", cn: "幻影瞬歩", flow: 25,
    multiplier: 0.95, vanish: true, pierceGuard: true, bleed: { turns: 2, amount: 4 },
    description: "100% mirage evade (0 damage taken), counter-cut 95%, Bleed (4×2).",
  },
});

const artsCache = new Map();

export const EXTRA_ACTION_KEYS = Object.freeze([
  "burst", "parry", "ultimate", "aerial", "awaken", "breaker", "mirage",
]);

/** O(1) lookup of extra special arts for any hero. */
export function specialArtsFor(heroId) {
  if (!heroId) return DEFAULT_ARTS;
  if (artsCache.has(heroId)) return artsCache.get(heroId);
  const custom = HERO_SPECIAL_ARTS[heroId];
  const merged = custom
    ? Object.freeze(
        Object.fromEntries(
          EXTRA_ACTION_KEYS.map((k) => [k, Object.freeze(custom[k] || DEFAULT_ARTS[k])]),
        ),
      )
    : DEFAULT_ARTS;
  artsCache.set(heroId, merged);
  return merged;
}

export function specialArtByKey(heroId, action) {
  const arts = specialArtsFor(heroId);
  return arts[action] || null;
}
