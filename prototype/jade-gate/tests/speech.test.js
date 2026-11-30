import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyVoiceGender,
  computeSpeechPitch,
  createSpeaker,
  hashVoice,
  pickVoice,
  portraitFor,
  scoreVoice,
  speakerGenderFor,
} from "../src/platform/speech.js";
import {
  FEMALE_CHARACTER_IDS,
  MALE_CHARACTER_IDS,
  characterGenderFor,
  voiceProfileFor,
} from "../src/content/voice-profiles.js";
import { HEROES } from "../src/content/heroes.js";
import { DUEL_ENEMIES } from "../src/content/duels.js";
import { translate } from "../src/locales/i18n.js";

const voice = (name, lang, extra = {}) => ({ name, lang, ...extra });

test("voices rank language first, then match desired character gender cleanly", () => {
  const female = voice("Kyoko", "ja-JP");
  const winFemale = voice("Microsoft Nanami Online (Natural) - Japanese (Japan)", "ja-JP");
  const male = voice("Otoya", "ja-JP");
  const winMale = voice("Microsoft Keita Online (Natural) - Japanese (Japan)", "ja-JP");
  const otherLangFemale = voice("Samantha", "en-US");

  assert.equal(classifyVoiceGender(winFemale), "female");
  assert.equal(classifyVoiceGender(winMale), "male");

  // Default / female character: female voices beat male voices strongly
  assert.ok(scoreVoice(female, "ja", "female") > scoreVoice(male, "ja", "female"));
  assert.ok(scoreVoice(winFemale, "ja", "female") > scoreVoice(winMale, "ja", "female"));
  assert.ok(scoreVoice(male, "ja", "female") > scoreVoice(otherLangFemale, "ja", "female"));
  assert.ok(scoreVoice(voice("Google UK English Female", "en-GB"), "en", "female") >
    scoreVoice(voice("Daniel", "en-GB"), "en", "female"));

  // Male character: male voices beat female voices in the same language
  assert.ok(scoreVoice(male, "ja", "male") > scoreVoice(female, "ja", "male"));
  assert.ok(scoreVoice(winMale, "ja", "male") > scoreVoice(winFemale, "ja", "male"));
  assert.ok(scoreVoice(voice("Daniel", "en-GB"), "en", "male") >
    scoreVoice(voice("Google UK English Female", "en-GB"), "en", "male"));

  // Sibling languages still rank: Mandarin voices serve a zh scene.
  assert.ok(scoreVoice(voice("Ting-Ting", "zh-CN"), "zh", "female") >
    scoreVoice(voice("Karen", "en-AU"), "zh", "female"));
});

test("female characters strictly pick female voices and male characters pick male voices", () => {
  const pool = [
    voice("Kyoko", "ja-JP"),
    voice("Microsoft Nanami", "ja-JP"),
    voice("Microsoft Haruka", "ja-JP"),
    voice("Otoya", "ja-JP"),
    voice("Microsoft Keita", "ja-JP"),
    voice("Hattori", "ja-JP"),
    voice("Samantha", "en-US"),
  ];

  const femaleSpeakers = [
    "Hu Sanniang", "Mu Guiying", "Qin Liangyu", "Gu Dasao", "Lin Daiyu", "Diaochan", "Zhao Min", "The Venom Adept",
  ];
  const maleSpeakers = [
    "Zhao Yun", "Guan Yu", "Lu Zhishen", "Lü Bu", "Wu Song", "Ashen Warden", "The Night Heron",
  ];

  const pickedFemale = femaleSpeakers.map((s) => pickVoice(s, pool, "ja"));
  const pickedMale = maleSpeakers.map((s) => pickVoice(s, pool, "ja"));

  // Every female speaker picks a female ja-JP voice (NEVER male!)
  for (const [i, v] of pickedFemale.entries()) {
    assert.equal(classifyVoiceGender(v), "female", `${femaleSpeakers[i]} got male voice ${v?.name}`);
    assert.equal(pickVoice(femaleSpeakers[i], pool, "ja"), v, "stable per speaker");
  }
  assert.ok(new Set(pickedFemale).size >= 2, "female cast spreads across distinct female voices");

  // Every male speaker picks a male ja-JP voice
  for (const [i, v] of pickedMale.entries()) {
    assert.equal(classifyVoiceGender(v), "male", `${maleSpeakers[i]} got non-male voice ${v?.name}`);
    assert.equal(pickVoice(maleSpeakers[i], pool, "ja"), v, "stable per speaker");
  }
  assert.ok(new Set(pickedMale).size >= 2, "male cast spreads across distinct male voices");

  // An empty roster is safe.
  assert.equal(pickVoice("Hu Sanniang", [], "ja"), null);
});

test("all 36 heroes and duel rivals have explicit acoustic gender profiles with separated vocal tracts", () => {
  assert.ok(FEMALE_CHARACTER_IDS.length >= 20, "all female heroes & rivals mapped");
  assert.ok(MALE_CHARACTER_IDS.length >= 30, "all male heroes & rivals mapped");

  for (const hero of HEROES) {
    assert.ok(hero.gender === "female" || hero.gender === "male", `${hero.id} missing gender`);
    const p = voiceProfileFor(hero.id);
    assert.equal(p.gender, hero.gender);
    if (p.gender === "female") {
      assert.ok(p.f0 >= 260 && p.f0 <= 410, `${hero.id} female F0 out of band: ${p.f0}`);
      assert.ok(p.formants[0] >= 780 && p.formants[1] >= 1500, `${hero.id} female formants too low`);
    } else {
      assert.ok(p.f0 >= 95 && p.f0 <= 180, `${hero.id} male F0 out of band: ${p.f0}`);
      assert.ok(p.formants[0] <= 740 && p.formants[1] <= 1300, `${hero.id} male formants too high`);
    }
  }

  // Spot-check key female & male heroes and enemies (including Chinese/Japanese display names!)
  for (const f of ["hu-sanniang", "mu-guiying", "qin-liangyu", "venom-adept", "skiff-archer", "lin-daiyu", "diaochan", "zhao-min", "扈三娘", "秦良玉"]) {
    assert.equal(characterGenderFor(f), "female", `${f} must be female`);
  }
  for (const m of ["zhao-yun", "guan-yu", "lu-zhishen", "lu-bu", "warden", "night-heron", "sovereign", "趙雲", "關羽"]) {
    assert.equal(characterGenderFor(m), "male", `${m} must be male`);
  }
});

test("single-voice fallback lifts pitch for female characters so they never sound male", () => {
  const maleOnly = voice("Otoya", "ja-JP");
  const femalePitchOnMaleVoice = computeSpeechPitch("Hu Sanniang", maleOnly, "female", voiceProfileFor("hu-sanniang"));
  const malePitchOnMaleVoice = computeSpeechPitch("Zhao Yun", maleOnly, "male", voiceProfileFor("zhao-yun"));
  assert.ok(femalePitchOnMaleVoice >= 1.42, `expected female pitch lift >= 1.42, got ${femalePitchOnMaleVoice}`);
  assert.ok(malePitchOnMaleVoice <= 1.04, `expected male pitch <= 1.04, got ${malePitchOnMaleVoice}`);
  assert.ok(femalePitchOnMaleVoice - malePitchOnMaleVoice >= 0.4);
});

test("hashVoice is deterministic and spreads", () => {
  assert.equal(hashVoice("Zhao Yun"), hashVoice("Zhao Yun"));
  assert.notEqual(hashVoice("Zhao Yun"), hashVoice("Lü Bu"));
  const buckets = new Set(Array.from({ length: 24 }, (_, i) => hashVoice(`speaker-${i}`) % 8));
  assert.ok(buckets.size >= 5, "hashes spread across buckets");
});

test("speakers resolve to their portrait card; narrators borrow the hero", () => {
  assert.equal(portraitFor("Zhao Yun", { heroes: HEROES, fallback: "lu-zhishen" }), "zhao-yun");
  assert.equal(portraitFor("Lü Bu", { heroes: HEROES, rivals: DUEL_ENEMIES, fallback: null }), "lu-bu");
  assert.equal(portraitFor("Ashen Warden", { heroes: HEROES, rivals: DUEL_ENEMIES, fallback: null }), "warden");
  assert.equal(
    portraitFor("The road ahead", { heroes: HEROES, rivals: DUEL_ENEMIES, fallback: "hu-sanniang" }),
    "hu-sanniang",
    "narrator lines fall back to the player hero's card",
  );
  assert.equal(speakerGenderFor("The road ahead", null, "hu-sanniang"), "female");
  assert.equal(speakerGenderFor("The road ahead", null, "zhao-yun"), "male");
});

test("the speaker controller refreshes voices lazily and speaks with gender-matched voice & pitch", () => {
  const spoken = [];
  let loaded = false;
  const synthesis = {
    cancel() { spoken.push("cancel"); },
    speak(utterance) { spoken.push(utterance); },
    getVoices: () => (loaded ? [voice("Kyoko", "ja-JP"), voice("Otoya", "ja-JP")] : []),
    addEventListener() {},
  };
  // Voices start empty on init, then populate before speak() — simulates real Chrome async voices!
  const speaker = createSpeaker({ synthesis, Utterance: class { constructor(text) { this.text = text; } } });
  loaded = true;

  const femaleUtt = speaker.speak(translate("Then this gate will open."), "Hu Sanniang", "ja", { voiceId: "hu-sanniang" });
  assert.ok(femaleUtt);
  assert.equal(femaleUtt.voice.name, "Kyoko");
  assert.ok(femaleUtt.pitch >= 1.06);

  const maleUtt = speaker.speak(translate("Then this gate will open."), "Zhao Yun", "ja", { voiceId: "zhao-yun" });
  assert.ok(maleUtt);
  assert.equal(maleUtt.voice.name, "Otoya");
  assert.ok(maleUtt.pitch <= 1.04);

  // Without a synthesis instance everything is a safe no-op.
  const none = createSpeaker({ synthesis: null });
  assert.equal(none.speak("hi", "Hu Sanniang", "ja"), null);
  assert.doesNotThrow(() => none.cancel());
});
