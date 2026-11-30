/**
 * Gender-aware dialogue speech and portraits (Web Speech API).
 *
 * The browser's speechSynthesis reads each dialogue line with a voice and pitch
 * calibrated to the character's canonical gender & vocal profile (`voice-profiles.js`):
 *  - Female heroes/rivals pick female system voices in the active language (and lift
 *    pitch cleanly if the OS only offers neutral/male voices so a female character
 *    never reads in a deep male voice).
 *  - Male heroes/rivals pick male system voices (and lower pitch cleanly if only
 *    female voices exist).
 *  - Each speaker keeps a stable, distinct voice across scenes.
 */
import { resolveVoiceId, voiceProfileFor } from "../content/voice-profiles.js";

/** Common female voice names across macOS/iOS, Windows/Edge, Chrome, Android, and Linux. */
const FEMALE_HINTS = new RegExp(
  [
    "female", "woman", "girl",
    // Japanese (macOS / Windows / Edge / AWS / Google)
    "kyoko", "o-?ren", "haruka", "nanami", "ayumi", "sayaka", "mizuki", "kazuha",
    "tomoko", "mayu", "shiori", "aoi", "google 日本語",
    // Chinese / Cantonese (macOS / Windows / Edge / Google)
    "ting-?ting", "sin-?ji", "mei-?jia", "huihui", "yaoyao", "huiqiu", "hanhan",
    "xiaoxiao", "xiaoyi", "xiaochen", "xiaohan", "xiaomo", "xiaorui", "xiaoshuang",
    "xiaoyan", "xiaoyou", "shanshan", "lili", "yating", "zhiwei", "hsiaoyu", "hsiaochen",
    "tracy", "google 普通话", "google 國語", "google 粵語", "cmn-cn", "yue-cn",
    // English & International (macOS / Windows / Edge / Google)
    "samantha", "victoria", "karen", "moira", "tessa", "fiona", "allison", "ava",
    "susan", "zoe", "serena", "catherine", "kathy", "vicki", "princess", "shelley",
    "sandy", "flo", "grandma", "joana", "luciana", "paulina", "monica", "yuna",
    "milena", "laila", "carmit", "damayanti", "ellen", "ioana", "lekha", "sara",
    "nora", "satu", "melina", "mariska", "claire",
    "zira", "hana", "aria", "jenny", "amber", "ana", "emily", "michelle", "elsa",
    "sonia", "libby", "maisie", "natasha", "clara", "neerja",
    "google uk english female", "google us english", "google hindi",
  ].filter(Boolean).join("|"),
  "i",
);

/** Known male voice names across desktop, mobile, and browser rosters. */
const MALE_HINTS = new RegExp(
  [
    "\\bmale\\b", "\\bman\\b",
    // Japanese
    "otoya", "hattori", "ichiro", "keita", "daichi", "naoki", "takumi", "kenshi",
    "kyohei", "daisuke",
    // Chinese
    "kangkang", "yunxi", "yunyang", "yunjian", "yunze", "yunhao", "yunfeng", "yunjie",
    "liang", "danny", "wanlung",
    // English & International
    "daniel", "alex", "fred", "thomas", "rishi", "jorge", "diego", "juan", "yuri",
    "david", "mark", "james", "guy", "aaron", "arthur", "gordon", "oliver", "ryan",
    "george", "christopher", "eric", "brian", "andrew", "eddy", "reed", "rocko",
    "grandpa", "junior", "albert", "ralph", "bruce", "davis", "tony", "jason",
    "steffan", "roger", "liam", "william", "google uk english male",
  ].join("|"),
  "i",
);

/** Deterministic string hash (FNV-1a, 32-bit). */
export function hashVoice(seed) {
  let hash = 0x811c9dc5;
  for (const ch of String(seed)) {
    hash ^= ch.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Classify a SpeechSynthesisVoice name as `"female"`, `"male"`, or `"unknown"`. */
export function classifyVoiceGender(voice) {
  const name = String(voice?.name || "");
  if (!name) return "unknown";
  // Check explicit male hints before generic substring collisions (e.g. "Google UK English Male")
  if (/\bmale\b/i.test(name) && !/female/i.test(name)) return "male";
  if (FEMALE_HINTS.test(name)) return "female";
  if (MALE_HINTS.test(name)) return "male";
  return "unknown";
}

/**
 * Rank a voice for a target language and desired character gender (`"female"` | `"male"`).
 * Language match always ranks first; within the language, matching gender wins cleanly
 * while opposite gender is penalized so female characters never get assigned male voices
 * when female voices are present.
 */
export function scoreVoice(voice, lang, gender = "female") {
  if (!voice) return -100;
  const tag = String(voice.lang || "").toLowerCase().replace("_", "-");
  const want = String(lang || "").toLowerCase();
  let score = 0;
  // Language weight strictly dominates gender so Japanese lines never fall back to an English voice.
  if (want && tag === want) score += 24;
  else if (want && tag.startsWith(want)) score += 20;
  else if (want && want.startsWith(tag.split("-")[0])) score += 14; // zh for yue/cmn, en-GB for en

  const detected = classifyVoiceGender(voice);
  if (gender === "male") {
    if (detected === "male") score += 6;
    else if (detected === "female") score -= 6;
  } else {
    if (detected === "female") score += 6;
    else if (detected === "male") score -= 6;
  }

  if (voice.localService) score += 1;
  return score;
}

/**
 * Resolve desired gender for a speaker name/id.
 * Explicit `gender` wins; otherwise look up canonical character gender in `VOICE_PROFILES`;
 * unknown/generic narrator labels default to `"female"`.
 */
export function speakerGenderFor(speaker, gender = null, fallback = null) {
  if (gender === "female" || gender === "male") return gender;
  const id = resolveVoiceId(speaker);
  if (id) return voiceProfileFor(id).gender;
  if (fallback) {
    const fbId = resolveVoiceId(fallback);
    if (fbId) return voiceProfileFor(fbId).gender;
  }
  return "female";
}

/**
 * Every speaker keeps one stable voice matched to their language AND gender.
 * Female speakers spread across the top female voices; male speakers spread across
 * the top male voices (falling back gracefully when a platform has limited voices).
 */
export function pickVoice(speaker, voices, lang, gender = null) {
  if (!voices?.length) return null;
  const wantGender = speakerGenderFor(speaker, gender);
  const ranked = [...voices].sort((a, b) => scoreVoice(b, lang, wantGender) - scoreVoice(a, lang, wantGender));
  const best = scoreVoice(ranked[0], lang, wantGender);
  // Tight 3-point spread keeps wrong-gender voices out of the pool when matched voices exist.
  const pool = ranked.filter((voice) => scoreVoice(voice, lang, wantGender) >= best - 3);
  const spread = Math.min(pool.length, 8);
  return pool[hashVoice(speaker) % spread] || pool[0];
}

/**
 * Compute natural utterance pitch with an automatic gender safety net:
 * even if the browser/OS only provides a single male/neutral TTS voice,
 * a female character lifts cleanly into a bright feminine register instead of sounding male.
 */
export function computeSpeechPitch(speaker, voice, gender = "female", profile = null) {
  const jitter = ((hashVoice(String(speaker || "") + "#pitch") % 13) - 6) / 100; // -0.06 .. +0.06
  const detected = classifyVoiceGender(voice);
  const base = profile?.speechPitch ?? (gender === "female" ? 1.16 : 0.90);
  if (gender === "female") {
    if (detected === "female") return Number(Math.max(1.06, Math.min(1.42, base + jitter)).toFixed(2));
    if (detected === "male") return Number(Math.max(1.42, Math.min(1.68, 1.50 + jitter)).toFixed(2));
    return Number(Math.max(1.26, Math.min(1.52, base + 0.16 + jitter)).toFixed(2));
  }
  if (detected === "male") return Number(Math.max(0.76, Math.min(1.04, base + jitter)).toFixed(2));
  if (detected === "female") return Number(Math.max(0.70, Math.min(0.86, 0.78 + jitter)).toFixed(2));
  return Number(Math.max(0.78, Math.min(0.96, base - 0.04 + jitter)).toFixed(2));
}

/** Compare speaker names loosely: case and a leading article don't matter. */
const sameName = (a, b) =>
  String(a || "").toLowerCase().replace(/^the\s+/, "").trim() ===
  String(b || "").toLowerCase().replace(/^the\s+/, "").trim();

/** Resolve a dialogue speaker to their portrait art id.
 *  Speakers are display names: heroes, duel rivals, or narrator titles.
 *  Narrators fall back to the player hero — the story is theirs. */
export function portraitFor(speaker, { heroes = [], rivals = {}, fallback = null } = {}) {
  const hero = heroes.find((entry) => sameName(entry.name, speaker));
  if (hero) return hero.id;
  const rival = Object.values(rivals).find((entry) => sameName(entry?.name, speaker));
  if (rival) return rival.portrait || String(rival.art || "").replace(/-sprite$/, "");
  return fallback;
}

/** A cancellable, gender-aware line reader over a speechSynthesis instance. */
export function createSpeaker({
  synthesis = null,
  Utterance = globalThis.SpeechSynthesisUtterance || null,
  onVoices = () => {},
} = {}) {
  let voices = [];
  const refresh = () => {
    const next = synthesis?.getVoices?.() || [];
    if (next.length) {
      voices = next;
      onVoices(next);
    }
  };
  refresh();
  if (synthesis && typeof synthesis.addEventListener === "function")
    synthesis.addEventListener("voiceschanged", refresh);
  return {
    get voices() { return voices; },
    cancel() { synthesis?.cancel?.(); },
    /** Speak one line with gender-matched voice and calibrated pitch; returns the utterance or null. */
    speak(text, speaker, lang, options = {}) {
      if (!synthesis || !Utterance || !text) return null;
      // Re-query voices lazily if the browser populated them asynchronously after startup.
      if (!voices.length) refresh();
      synthesis.cancel();
      const utterance = new Utterance(String(text));
      const voiceId = options.voiceId || speaker;
      const profile = options.profile || voiceProfileFor(voiceId, options.fallback);
      const gender = speakerGenderFor(voiceId, options.gender, options.fallback);
      const voice = pickVoice(speaker, voices, lang, gender);
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang || lang || "ja";
      utterance.pitch = computeSpeechPitch(speaker, voice, gender, profile);
      utterance.rate = profile?.speechRate ?? 1;
      synthesis.speak(utterance);
      return utterance;
    },
  };
}
