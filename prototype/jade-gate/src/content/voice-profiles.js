/**
 * Canonical gender & vocal timbre profiles for all 36 playable heroes and all duel rivals/bosses.
 *
 * Data-first SoT shared by:
 *  - `src/platform/speech.js` (Web Speech API voice selection & pitch calibration)
 *  - `audio.js` (procedural 3-formant martial vocal efforts & signature special timbres)
 *  - `src/content/heroes.js` (`hero.gender` and `hero.voiceProfile`)
 *
 * Acoustic basis:
 *  - Female vocal tract: F0 270–388 Hz, formants F1 790–930 Hz, F2 1520–2180 Hz, F3 2940–3260 Hz
 *  - Male vocal tract:   F0 104–168 Hz, formants F1 560–720 Hz, F2 1020–1260 Hz, F3 2300–2540 Hz
 */

const ARCHETYPES = Object.freeze({
  // Female vocal archetypes (distinct higher formants & bright breathy sheen)
  soprano:    { gender: "female", f0: 368, formants: [900, 2080, 3200], speechPitch: 1.24, speechRate: 1.02, breath: 0.34 },
  bright:     { gender: "female", f0: 336, formants: [860, 1860, 3100], speechPitch: 1.18, speechRate: 1.05, breath: 0.28 },
  commanding: { gender: "female", f0: 306, formants: [830, 1720, 3020], speechPitch: 1.13, speechRate: 1.00, breath: 0.24 },
  fierce:     { gender: "female", f0: 282, formants: [810, 1620, 2960], speechPitch: 1.10, speechRate: 1.04, breath: 0.26 },
  alto:       { gender: "female", f0: 296, formants: [800, 1580, 2940], speechPitch: 1.12, speechRate: 0.96, breath: 0.30 },
  // Male vocal archetypes (grounded chest resonance & lower vowel formants)
  youth:      { gender: "male",   f0: 158, formants: [700, 1220, 2500], speechPitch: 0.98, speechRate: 1.02, breath: 0.18 },
  heroic:     { gender: "male",   f0: 138, formants: [670, 1160, 2440], speechPitch: 0.93, speechRate: 0.99, breath: 0.18 },
  baritone:   { gender: "male",   f0: 120, formants: [620, 1100, 2380], speechPitch: 0.88, speechRate: 0.96, breath: 0.16 },
  deep:       { gender: "male",   f0: 108, formants: [580, 1040, 2320], speechPitch: 0.83, speechRate: 0.93, breath: 0.15 },
});

const makeProfile = (archetype, specialTimbre, overrides = {}) => {
  const base = ARCHETYPES[archetype] || ARCHETYPES.heroic;
  return Object.freeze({
    archetype,
    gender: base.gender,
    f0: overrides.f0 ?? base.f0,
    formants: Object.freeze(overrides.formants ?? base.formants),
    speechPitch: overrides.speechPitch ?? base.speechPitch,
    speechRate: overrides.speechRate ?? base.speechRate,
    breath: overrides.breath ?? base.breath,
    specialTimbre,
  });
};

export const VOICE_PROFILES = Object.freeze({
  // --- 36 Playable Heroes ---
  "zhao-yun":       makeProfile("youth",      "spear-gale",    { f0: 158 }),
  "lu-zhishen":     makeProfile("deep",       "bell-thunder",  { f0: 106 }),
  "hu-sanniang":    makeProfile("bright",     "blade-chime",   { f0: 334 }),
  "lu-bu":          makeProfile("deep",       "halberd-storm", { f0: 112 }),
  "guan-yu":        makeProfile("baritone",   "halberd-storm", { f0: 118 }),
  "wu-song":        makeProfile("heroic",     "drum-tide",     { f0: 134 }),
  "mu-guiying":     makeProfile("commanding", "spear-gale",    { f0: 318 }),
  "liang-hongyu":   makeProfile("commanding", "drum-tide",     { f0: 304 }),
  "nie-yinniang":   makeProfile("alto",       "blade-chime",   { f0: 308 }),
  "sun-shangxiang": makeProfile("bright",     "blade-chime",   { f0: 350 }),
  "gu-dasao":       makeProfile("fierce",     "drum-tide",     { f0: 276 }),
  "qin-liangyu":    makeProfile("commanding", "spear-gale",    { f0: 302 }),
  "bao-sanniang":   makeProfile("bright",     "spear-gale",    { f0: 344 }),
  "dian-wei":       makeProfile("deep",       "halberd-storm", { f0: 108 }),
  "yang-zhi":       makeProfile("heroic",     "spear-gale",    { f0: 142 }),
  "jia-zheng":      makeProfile("baritone",   "fan-wind",      { f0: 124 }),
  "jia-yucun":      makeProfile("heroic",     "fan-wind",      { f0: 146 }),
  "bao-zheng":      makeProfile("baritone",   "bell-thunder",  { f0: 116 }),
  "di-renjie":      makeProfile("heroic",     "fan-wind",      { f0: 136 }),
  "kuang-zhong":    makeProfile("baritone",   "bell-thunder",  { f0: 126 }),
  "fan-jin":        makeProfile("youth",      "fan-wind",      { f0: 164 }),
  "lu-su":          makeProfile("heroic",     "spear-gale",    { f0: 140 }),
  "xun-yu":         makeProfile("youth",      "fan-wind",      { f0: 152 }),
  "song-jiang":     makeProfile("baritone",   "drum-tide",     { f0: 128 }),
  "wu-yong":        makeProfile("heroic",     "fan-wind",      { f0: 148 }),
  "jia-yuanchun":   makeProfile("alto",       "flute-silk",    { f0: 314 }),
  "xue-baochai":    makeProfile("alto",       "flute-silk",    { f0: 326 }),
  "lin-daiyu":      makeProfile("soprano",    "flute-silk",    { f0: 382 }),
  "wang-xifeng":    makeProfile("fierce",     "blade-chime",   { f0: 292 }),
  "diaochan":       makeProfile("soprano",    "flute-silk",    { f0: 366 }),
  "yang-yuhuan":    makeProfile("soprano",    "flute-silk",    { f0: 356 }),
  "zhen-huan":      makeProfile("alto",       "flute-silk",    { f0: 316 }),
  "empress-yixiu":  makeProfile("commanding", "flute-silk",    { f0: 294 }),
  "hua-fei":        makeProfile("fierce",     "blade-chime",   { f0: 288 }),
  "zhao-min":       makeProfile("bright",     "blade-chime",   { f0: 342 }),
  "venom-adept":    makeProfile("alto",       "venom-mist",    { f0: 310 }),

  // --- Story Rivals, Bosses & Generic Enemies ---
  "zhao-min-rival":   makeProfile("bright",     "blade-chime",   { f0: 342 }),
  "skiff-archer":     makeProfile("bright",     "flute-silk",    { f0: 336 }),
  "lu-bu-rival":      makeProfile("deep",       "halberd-storm", { f0: 112 }),
  guard:              makeProfile("heroic",     "spear-gale",    { f0: 140 }),
  archer:             makeProfile("youth",      "fan-wind",      { f0: 154 }),
  bandit:             makeProfile("baritone",   "drum-tide",     { f0: 126 }),
  pugilist:           makeProfile("baritone",   "drum-tide",     { f0: 122 }),
  "ashen-priest":     makeProfile("baritone",   "bell-thunder",  { f0: 128 }),
  warden:             makeProfile("deep",       "bell-thunder",  { f0: 114 }),
  "shadow-assassin":  makeProfile("youth",      "venom-mist",    { f0: 156 }),
  "night-heron":      makeProfile("youth",      "zither-wave",   { f0: 146 }),
  "canglan-monk":     makeProfile("deep",       "bell-thunder",  { f0: 110 }),
  "jade-sentinel":    makeProfile("heroic",     "spear-gale",    { f0: 138 }),
  "meridian-acolyte": makeProfile("youth",      "zither-wave",   { f0: 160 }),
  sovereign:          makeProfile("deep",       "bell-thunder",  { f0: 104 }),
  "gate-shield":      makeProfile("baritone",   "drum-tide",     { f0: 120 }),
  halberdier:         makeProfile("heroic",     "halberd-storm", { f0: 132 }),
  "banner-guard":     makeProfile("baritone",   "spear-gale",    { f0: 124 }),
  "qi-warden":        makeProfile("youth",      "zither-wave",   { f0: 152 }),
  "bell-guard":       makeProfile("deep",       "bell-thunder",  { f0: 112 }),
});

// Display-name aliases (English, Traditional Chinese & Japanese kanji) so dialogue speakers
// always resolve to the exact character gender regardless of active UI language.
const DISPLAY_NAME_TO_ID = Object.freeze({
  "zhao yun": "zhao-yun", "趙雲": "zhao-yun",
  "lu zhishen": "lu-zhishen", "魯智深": "lu-zhishen",
  "hu sanniang": "hu-sanniang", "扈三娘": "hu-sanniang",
  "lü bu": "lu-bu", "lu bu": "lu-bu", "呂布": "lu-bu",
  "guan yu": "guan-yu", "關羽": "guan-yu", "関羽": "guan-yu",
  "wu song": "wu-song", "武松": "wu-song",
  "mu guiying": "mu-guiying", "穆桂英": "mu-guiying",
  "liang hongyu": "liang-hongyu", "梁紅玉": "liang-hongyu", "梁红玉": "liang-hongyu",
  "nie yinniang": "nie-yinniang", "聶隱娘": "nie-yinniang", "聶隠娘": "nie-yinniang",
  "sun shangxiang": "sun-shangxiang", "孫尚香": "sun-shangxiang",
  "gu dasao": "gu-dasao", "顧大嫂": "gu-dasao",
  "qin liangyu": "qin-liangyu", "秦良玉": "qin-liangyu",
  "bao sanniang": "bao-sanniang", "鮑三娘": "bao-sanniang",
  "dian wei": "dian-wei", "典韋": "dian-wei",
  "yang zhi": "yang-zhi", "楊志": "yang-zhi",
  "jia zheng": "jia-zheng", "賈政": "jia-zheng",
  "jia yucun": "jia-yucun", "賈雨村": "jia-yucun",
  "bao zheng": "bao-zheng", "包拯": "bao-zheng",
  "di renjie": "di-renjie", "狄仁傑": "di-renjie",
  "kuang zhong": "kuang-zhong", "況鍾": "kuang-zhong",
  "fan jin": "fan-jin", "范進": "fan-jin",
  "lu su": "lu-su", "魯肅": "lu-su", "魯粛": "lu-su",
  "xun yu": "xun-yu", "荀彧": "xun-yu",
  "song jiang": "song-jiang", "宋江": "song-jiang",
  "wu yong": "wu-yong", "吳用": "wu-yong", "呉用": "wu-yong",
  "jia yuanchun": "jia-yuanchun", "賈元春": "jia-yuanchun",
  "xue baochai": "xue-baochai", "薛寶釵": "xue-baochai", "薛宝釵": "xue-baochai",
  "lin daiyu": "lin-daiyu", "林黛玉": "lin-daiyu",
  "wang xifeng": "wang-xifeng", "王熙鳳": "wang-xifeng",
  "diaochan": "diaochan", "貂蟬": "diaochan", "貂蝉": "diaochan",
  "yang yuhuan": "yang-yuhuan", "楊玉環": "yang-yuhuan", "楊貴妃": "yang-yuhuan",
  "zhen huan": "zhen-huan", "甄嬛": "zhen-huan",
  "empress yixiu": "empress-yixiu", "宜修皇后": "empress-yixiu",
  "hua fei": "hua-fei", "華妃": "hua-fei",
  "zhao min": "zhao-min", "趙敏": "zhao-min",
  "venom adept": "venom-adept", "毒使い": "venom-adept", "毒手": "venom-adept",
  "ashen warden": "warden", "灰旗の守将": "warden",
  "night heron": "night-heron", "夜鷺": "night-heron",
  "ashen sovereign": "sovereign", "灰の君主": "sovereign",
  "skiff archer": "skiff-archer", "小舟の弓手": "skiff-archer",
  "shadow assassin": "shadow-assassin", "影の刺客": "shadow-assassin",
  "canglan iron monk": "canglan-monk", "蒼嵐の鉄僧": "canglan-monk",
  "jade sentinel": "jade-sentinel", "翡翠の衛士": "jade-sentinel",
  "meridian acolyte": "meridian-acolyte", "経脈の信徒": "meridian-acolyte",
  "ashen swordsman": "guard",
  "pass watcher": "archer",
  "scarred bandit": "bandit",
  "iron pugilist": "pugilist",
  "ashen priest": "ashen-priest",
  "gate shieldbearer": "gate-shield",
  "ashen halberdier": "halberdier",
});

/** Normalize any character ID, display name, or fighter object into a canonical VOICE_PROFILES key. */
export function resolveVoiceId(ref) {
  if (!ref) return null;
  if (typeof ref === "object") {
    for (const candidate of [ref.voiceId, ref.heroId, ref.kind, ref.id, ref.art, ref.name]) {
      const hit = resolveVoiceId(candidate);
      if (hit) return hit;
    }
    return null;
  }
  const raw = String(ref).trim();
  if (!raw) return null;
  const cleaned = raw
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/^hero-/, "")
    .replace(/-sprite$/, "")
    .trim();
  if (VOICE_PROFILES[cleaned]) return cleaned;
  if (DISPLAY_NAME_TO_ID[cleaned]) return DISPLAY_NAME_TO_ID[cleaned];
  if (DISPLAY_NAME_TO_ID[raw]) return DISPLAY_NAME_TO_ID[raw];
  return null;
}

/** Return the vocal & gender profile for any hero, enemy, or speaker name. */
export function voiceProfileFor(ref, fallback = null) {
  const id = resolveVoiceId(ref);
  if (id && VOICE_PROFILES[id]) return VOICE_PROFILES[id];
  if (fallback) {
    const fbId = resolveVoiceId(fallback);
    if (fbId && VOICE_PROFILES[fbId]) return VOICE_PROFILES[fbId];
  }
  return ARCHETYPES.heroic;
}

/** Return `"female"` or `"male"` for any character ID, speaker name, or fighter object. */
export function characterGenderFor(ref, fallback = null) {
  return voiceProfileFor(ref, fallback).gender;
}

export const FEMALE_CHARACTER_IDS = Object.freeze(
  Object.entries(VOICE_PROFILES)
    .filter(([, p]) => p.gender === "female")
    .map(([id]) => id),
);

export const MALE_CHARACTER_IDS = Object.freeze(
  Object.entries(VOICE_PROFILES)
    .filter(([, p]) => p.gender === "male")
    .map(([id]) => id),
);
