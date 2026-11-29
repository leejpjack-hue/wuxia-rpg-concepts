/**
 * Isekai-anime 17–18 character redesign profiles for all 36 roster heroes.
 * Data-first SoT: every character has an explicit youth age (17 or 18),
 * isekai fantasy class, luminous palette, visual motif, and reproducible
 * anime art prompt specification.
 */

const CORE_PROFILES = {
  "zhao-yun": {
    age: 17,
    isekaiClass: "Silver-Dragon Lancer",
    isekaiClassJa: "白龍の槍騎士",
    motif: "Celadon Gale · Starlight Spear",
    auraColor: "#7cf5e2",
    accentColor: "#dffef8",
    hairStyle: "windswept jet-black high ponytail with glowing celadon ribbons",
    outfit: "ivory-and-silver isekai knight coat, dragon pauldrons, emerald waist sash",
    weaponGlow: "pale-jade spirit spear-lance",
  },
  "lu-zhishen": {
    age: 18,
    isekaiClass: "Golden-Lotus Brawler",
    isekaiClassJa: "金蓮の闘僧",
    motif: "Saffron Bell · Radiant Qi",
    auraColor: "#ffd26a",
    accentColor: "#fff1c2",
    hairStyle: "spiky dark hair with golden lotus headband",
    outfit: "sleeveless charcoal-saffron warrior-monk vest with luminous golden prayer beads",
    weaponGlow: "gilded iron crescent staff radiating solar shockwaves",
  },
  "hu-sanniang": {
    age: 17,
    isekaiClass: "Crimson-Petal Duelist",
    isekaiClassJa: "紅月の双剣姫",
    motif: "Scarlet Ribbon · Twin Sakura",
    auraColor: "#ff7e97",
    accentColor: "#ffd6df",
    hairStyle: "long flowing black ponytail with twin fluttering scarlet silk ribbons",
    outfit: "crimson-and-obsidian isekai battle jacket with gold filigree and pleated combat skirt",
    weaponGlow: "twin curved sabers trailing rose-gold petals",
  },
  "lu-bu": {
    age: 18,
    isekaiClass: "Abyssal Sky-Halberdier",
    isekaiClassJa: "天裂の紫電槍王",
    motif: "Amethyst Lightning · Pheasant Plumes",
    auraColor: "#c88cff",
    accentColor: "#f0dcff",
    hairStyle: "sharp flowing black hair crowned by twin luminous crimson-gold plumes",
    outfit: "violet-obsidian dragon-scale fantasy coat with billowing royal cape",
    weaponGlow: "giant crescent sky-halberd crackling with violet lightning",
  },
  "guan-yu": {
    age: 18,
    isekaiClass: "Emerald-Vow Blade Saint",
    isekaiClassJa: "青龍の誓剣士",
    motif: "Jade Crescent · Spring-Autumn Aura",
    auraColor: "#6ee89d",
    accentColor: "#d5ffe4",
    hairStyle: "sleek dark hair tied back with an emerald war cord",
    outfit: "forest-jade and gold isekai general coat over dark combat vest",
    weaponGlow: "luminous jade-edge crescent glaive",
  },
  "wu-song": {
    age: 18,
    isekaiClass: "Tiger-Fang Striker",
    isekaiClassJa: "伏虎の拳棍士",
    motif: "Amber Roar · Ridge Flame",
    auraColor: "#ffb04f",
    accentColor: "#ffe4b8",
    hairStyle: "wild tousled black hair with amber band",
    outfit: "open-collar obsidian-and-amber martial hoodie-coat with wrapped gauntlets",
    weaponGlow: "flame-etched iron hunting staff",
  },
  "mu-guiying": {
    age: 17,
    isekaiClass: "Pear-Blossom Valkyrie",
    isekaiClassJa: "梨花の戦乙女",
    motif: "Blossom Banner · Starlight Thrust",
    auraColor: "#ff9ec7",
    accentColor: "#ffe0ee",
    hairStyle: "high braided ponytail with silver-pink blossom hairpins",
    outfit: "rose-silver isekai commander mantle with pleated armor skirt",
    weaponGlow: "pear-blossom crystal spear",
  },
  "liang-hongyu": {
    age: 18,
    isekaiClass: "Tempest-Drum Tactician",
    isekaiClassJa: "戦鼓の蒼刃姫",
    motif: "Azure Beat · Wave Saber",
    auraColor: "#7ab4ff",
    accentColor: "#d6e8ff",
    hairStyle: "shoulder-length navy-black hair with gold drum-cord ribbon",
    outfit: "cobalt-and-white naval isekai officer coat with shoulder capelet",
    weaponGlow: "paired azure resonance dao",
  },
  "nie-yinniang": {
    age: 17,
    isekaiClass: "Phantom-Mist Assassin",
    isekaiClassJa: "霧影の暗殺姫",
    motif: "Moonlit Veil · Shadow Blink",
    auraColor: "#b59eff",
    accentColor: "#e8e0ff",
    hairStyle: "silky silver-violet tinted black bob with fluttering mist veil",
    outfit: "midnight-lavender hooded isekai shinobi cloak with silver clasps",
    weaponGlow: "concealed moonlight crystal short-sword",
  },
  "sun-shangxiang": {
    age: 17,
    isekaiClass: "Vermilion-Arc Princess",
    isekaiClassJa: "紅弓の双剣姫",
    motif: "Sunburst Ribbon · Cross-Jian",
    auraColor: "#ffba52",
    accentColor: "#fff0c4",
    hairStyle: "energetic high ponytail with crimson-gold ring ribbons",
    outfit: "vermilion-and-gold agile isekai archer-princess jacket",
    weaponGlow: "paired golden-edged straight jian",
  },
  "gu-dasao": {
    age: 18,
    isekaiClass: "Scarlet-Cleaver Vanguard",
    isekaiClassJa: "紅帯の双斬士",
    motif: "Ember Slash · Crossroads Fury",
    auraColor: "#ff6b57",
    accentColor: "#ffd2cb",
    hairStyle: "bold dark ponytail wrapped in a crimson bandana",
    outfit: "charcoal-and-scarlet cropped isekai brawler jacket with glowing waist sash",
    weaponGlow: "twin crimson-honed battle cleavers",
  },
  "qin-liangyu": {
    age: 18,
    isekaiClass: "White-Lance Paladin",
    isekaiClassJa: "白杆の聖槍騎士",
    motif: "Ivory Shaft · Frontier Crest",
    auraColor: "#ff8c7a",
    accentColor: "#ffe1db",
    hairStyle: "neat dark ponytail with crimson-gold crest clasp",
    outfit: "ivory-and-crimson lamellar isekai knight armor with flowing red mantle",
    weaponGlow: "radiant white-shaft spirit spear",
  },
  "bao-sanniang": {
    age: 17,
    isekaiClass: "Emerald-Wind Lancer",
    isekaiClassJa: "翠風の槍乙女",
    motif: "Jade Zephyr · Twin-Moon Sweep",
    auraColor: "#6be6a8",
    accentColor: "#d3ffea",
    hairStyle: "lively twin-ribboned dark ponytail",
    outfit: "jade-green and charcoal wrap-armor tunic with scarlet wind sash",
    weaponGlow: "emerald gale long spear",
  },
  "dian-wei": {
    age: 18,
    isekaiClass: "Iron-Bastion Berserker",
    isekaiClassJa: "双鉄の守護闘士",
    motif: "Bronze Shockwave · Twin Halberds",
    auraColor: "#e6a76c",
    accentColor: "#ffe4c8",
    hairStyle: "short spiked dark hair with bronze battle circlet",
    outfit: "charcoal-bronze layered isekai vanguard vest with armored gauntlets",
    weaponGlow: "matched heavy twin iron halberds",
  },
  "yang-zhi": {
    age: 17,
    isekaiClass: "Azure-Crest Blademaster",
    isekaiClassJa: "青紋の抜刀士",
    motif: "Cobalt Flash · Garrison Cut",
    auraColor: "#6ec4ff",
    accentColor: "#d6f0ff",
    hairStyle: "sleek windswept black hair with subtle glowing azure cheek mark",
    outfit: "indigo-and-silver isekai duelist trench coat with brass fastenings",
    weaponGlow: "azure-aura heirloom sabre",
  },
  "venom-adept": {
    age: 17,
    isekaiClass: "Jade-Venom Alchemist",
    isekaiClassJa: "翠毒の錬術姫",
    motif: "Emerald Mist · Ring Chakrams",
    auraColor: "#8ef07a",
    accentColor: "#dcffd4",
    hairStyle: "long dark hair with neon-jade ribbon braids",
    outfit: "emerald-and-obsidian hooded isekai alchemist mantle",
    weaponGlow: "luminous jade-venom ring blades",
  },
  "zhao-min": {
    age: 17,
    isekaiClass: "Star-Steppe Sovereign",
    isekaiClassJa: "白銀の草原姫",
    motif: "Golden Fan · Twin Star-Jian",
    auraColor: "#ffd966",
    accentColor: "#fff4cc",
    hairStyle: "flowing dark hair with ornate golden steppe hairpin",
    outfit: "ivory-and-gold royal isekai princess riding coat with fur trim",
    weaponGlow: "twin gold-inlaid starlight jian",
  },
  "lin-daiyu": {
    age: 17,
    isekaiClass: "Sakura-Verse Swordmage",
    isekaiClassJa: "絳珠の花剣姫",
    motif: "Falling Petals · Ribbon Sword",
    auraColor: "#ff9ec4",
    accentColor: "#ffe3ef",
    hairStyle: "long silky midnight hair with pink blossom ornaments",
    outfit: "celadon-and-blossom flowing isekai shrine-duelist kimono coat",
    weaponGlow: "flexible rose-quartz spirit sword",
  },
  "wang-xifeng": {
    age: 18,
    isekaiClass: "Crimson-Phoenix Tactician",
    isekaiClassJa: "鳳凰の双刃令嬢",
    motif: "Phoenix Gold · Twin Blades",
    auraColor: "#ff667a",
    accentColor: "#ffd6dc",
    hairStyle: "regal swept-up dark hair with golden phoenix hairpin",
    outfit: "scarlet-and-gold embroidered isekai noble battle jacket",
    weaponGlow: "paired phoenix-crest curved sabers",
  },
  "diaochan": {
    age: 17,
    isekaiClass: "Moon-Dance Phantom",
    isekaiClassJa: "月舞の幻剣姫",
    motif: "Silver Crescent · Ribbon Mirage",
    auraColor: "#ffb8dc",
    accentColor: "#ffe8f4",
    hairStyle: "flowing raven hair with luminous moon-petal ornaments",
    outfit: "rose-lavender translucent ribbon-draped isekai dancer attire",
    weaponGlow: "concealed silver crescent short blade",
  },
};

const ARCHETYPE_BY_STYLE = {
  "Precision · Protection": { en: "Aegis Sword-Mage", ja: "守護の魔剣士", age: 17 },
  "Precision · Cut": { en: "Flash-Blade Prodigy", ja: "閃刃の天才剣士", age: 17 },
  "Might · Honor": { en: "Radiant Vanguard", ja: "光輝の先陣騎士", age: 18 },
  "Reach · Hold": { en: "Astral Halberdier", ja: "星槍の守護者", age: 18 },
  "Technique · Recovery": { en: "Spirit-Petal Duelist", ja: "霊花の決闘士", age: 17 },
  "Command · Versatility": { en: "Starlight Tactician", ja: "星導の軍師", age: 18 },
  "Stealth · Evasion": { en: "Moonshadow Strider", ja: "月影の密偵", age: 17 },
  "Power · Guard": { en: "Iron-Crest Paladin", ja: "鉄紋の聖騎士", age: 18 },
  "Ferocity · Stun": { en: "Crimson-Storm Striker", ja: "紅嵐の撃破士", age: 18 },
  "Agility · Thrust": { en: "Gale-Piercer", ja: "疾風の穿槍士", age: 17 },
};

function buildPromptSpec(hero, profile) {
  return [
    "High-budget Japanese isekai fantasy anime light-novel character illustration, crisp cel-shaded lineart, vibrant luminous rim lighting.",
    `Subject: ${hero.name} (${hero.cn}), redesigned as a ${profile.age}-year-old anime ${profile.isekaiClass}.`,
    `Youthful ${profile.age}-year-old expressive anime face and eyes, sleek heroic teen silhouette, ${profile.hairStyle}.`,
    `Costume: ${profile.outfit}. Weapon: ${profile.weaponGlow} (${hero.weapon}).`,
    `Motif: ${profile.motif}. Clean dark slate (#10191b) backdrop with subtle ${profile.auraColor} rim glow. Full body 2:3 portrait, zero text or watermark.`,
  ].join(" ");
}

/** O(1) cache populated lazily per hero object/id. */
const profileCache = new Map();

export function isekaiProfileFor(heroOrId, allHeroes = null) {
  const id = typeof heroOrId === "string" ? heroOrId : heroOrId?.id;
  if (!id) return null;
  if (profileCache.has(id)) return profileCache.get(id);
  const hero = typeof heroOrId === "object" && heroOrId ? heroOrId
    : (Array.isArray(allHeroes) ? allHeroes.find((h) => h.id === id) : null);
  const core = CORE_PROFILES[id];
  const fallback = ARCHETYPE_BY_STYLE[hero?.style] || { en: "Isekai Blademaster", ja: "異世界の剣士", age: 17 };
  const baseColor = hero?.color || "#8ce1c3";
  const profile = core
    ? {
        style: "isekai-anime",
        ...core,
        badge: `${core.age} · ${core.isekaiClass}`,
        badgeJa: `${core.age}歳 · ${core.isekaiClassJa}`,
      }
    : {
        age: fallback.age,
        style: "isekai-anime",
        isekaiClass: fallback.en,
        isekaiClassJa: fallback.ja,
        motif: `${hero?.skill || "Astral Art"} · ${hero?.weapon || "Blade"}`,
        auraColor: baseColor,
        accentColor: "#eefaff",
        hairStyle: "sleek windswept anime hair with luminous ribbon ornament",
        outfit: `stylish youthful isekai fantasy coat accented in ${baseColor} with gold trim`,
        weaponGlow: `glowing isekai-forged ${hero?.weapon || "blade"}`,
        badge: `${fallback.age} · ${fallback.en}`,
        badgeJa: `${fallback.age}歳 · ${fallback.ja}`,
      };
  if (hero) profile.promptSpec = buildPromptSpec(hero, profile);
  const frozen = Object.freeze(profile);
  profileCache.set(id, frozen);
  return frozen;
}

export function buildAllIsekaiPrompts(heroes) {
  return (heroes || []).map((hero) => {
    const p = isekaiProfileFor(hero, heroes);
    return {
      id: hero.id,
      name: hero.name,
      cn: hero.cn,
      age: p.age,
      style: p.style,
      isekaiClass: p.isekaiClass,
      auraColor: p.auraColor,
      prompt: p.promptSpec || buildPromptSpec(hero, p),
    };
  });
}
