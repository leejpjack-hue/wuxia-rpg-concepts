import test from "node:test";
import assert from "node:assert/strict";
import {
  MUSIC_MODES,
  musicStepCount,
  musicStepsPerBar,
  musicTempoFor,
  scoreStep,
} from "../src/content/music-score.js";
import {
  ENEMY_MUSIC_MODES,
  ROAM_MUSIC_MODES,
  resolveMusicMode,
} from "../src/platform/audio-director.js";

test("all 24 adaptive modes (select/upgrade + 5 roam + 5 act battle + 7 key enemies + 5 bosses) have unique 32-bar arrangements", () => {
  assert.equal(MUSIC_MODES.length, 24);
  const melodyFingerprints = new Set();

  for (const mode of MUSIC_MODES) {
    const bpm = musicTempoFor(mode);
    const stepsPerBar = musicStepsPerBar(mode);
    assert.equal(musicStepCount(mode), stepsPerBar * 32, `${mode} step count`);
    const seconds = (32 * 4 * 60) / bpm;
    assert(seconds >= 45, `${mode} loop is too short (${seconds.toFixed(1)}s)`);

    const bars = Array.from({ length: 32 }, (_, bar) =>
      Array.from({ length: stepsPerBar }, (_, step) =>
        scoreStep(mode, bar * stepsPerBar + step),
      ).flat(),
    );
    const allEvents = bars.flat();

    // Every bar carries harmonic bass and varied chords (>= 4 roots)
    assert(bars.every((events) => events.some((event) => event.instrument === "bass")), `${mode} bass`);
    assert(new Set(bars.map((events) => events.find((event) => event.instrument === "chord")?.pitch)).size >= 4, `${mode} harmonic variety`);

    // Non-repetitive section & phrase structure
    assert.notDeepEqual(bars.slice(0, 4), bars.slice(4, 8), `${mode} repeats after four bars`);
    assert.notDeepEqual(bars.slice(0, 8), bars.slice(8, 16), `${mode} repeats after eight bars`);
    assert.notDeepEqual(bars.slice(8, 16), bars.slice(16, 24), `${mode} Section C bridge must contrast Section B`);
    assert.deepEqual(scoreStep(mode, 0), scoreStep(mode, musicStepCount(mode)), `${mode} loops cleanly`);

    // Rich wuxia instrumentation (>= 5 distinct instruments per track!)
    const instruments = new Set(allEvents.map((e) => e.instrument));
    assert.ok(instruments.size >= 5, `${mode} only uses ${instruments.size} instruments: ${[...instruments]}`);

    // Flowing multi-note melodies (NOT sparse 1-note-per-bar!)
    const leadEvents = allEvents.filter((e) => ["erhu", "flute", "lead", "guzheng"].includes(e.instrument));
    assert.ok(leadEvents.length >= 48, `${mode} melody too sparse (${leadEvents.length} notes across 32 bars)`);

    // Distinct melodic identity per mode (primary phrase pitches across bars 0..3!)
    const primaryLeadEvents = allEvents.filter((e) => ["erhu", "flute", "lead"].includes(e.instrument));
    const fp = primaryLeadEvents.slice(0, 16).map((e) => Math.round(e.pitch)).join(",");
    melodyFingerprints.add(fp);
  }

  assert.equal(
    melodyFingerprints.size,
    MUSIC_MODES.length,
    "every music mode must have its own distinct melodic contour",
  );
});

test("music events have bounded levels, serene acoustic menu/upgrade, and Act IV/V routing", () => {
  for (const mode of MUSIC_MODES) {
    for (let step = 0; step < musicStepCount(mode); step++) {
      for (const event of scoreStep(mode, step)) {
        assert(event.duration > 0);
        assert(event.velocity > 0 && event.velocity <= 1);
        assert(Number.isFinite(event.pitch));
      }
    }
  }
  const menu = Array.from({ length: musicStepCount("select") }, (_, i) => scoreStep("select", i)).flat();
  const upgrade = Array.from({ length: musicStepCount("upgrade") }, (_, i) => scoreStep("upgrade", i)).flat();
  const battle = Array.from({ length: musicStepCount("battle") }, (_, i) => scoreStep("battle", i)).flat();

  // Serene acoustic wuxia on menu/upgrade: Guzheng, Flute, Erhu/Pad, Temple Bell, zero rock snare!
  assert(menu.some((e) => e.instrument === "guzheng"));
  assert(menu.some((e) => e.instrument === "flute"));
  assert(menu.some((e) => e.instrument === "erhu"));
  assert(menu.some((e) => e.instrument === "pad"));
  assert(!menu.some((e) => e.instrument === "snare"), "menu ballad must not hammer rock snare");
  assert(upgrade.some((e) => e.instrument === "flute"));
  assert(upgrade.some((e) => e.instrument === "bell"));

  // Battle features authentic Erhu + Pipa + Tanggu war drums + rock guitar
  assert(battle.some((e) => e.instrument === "erhu"));
  assert(battle.some((e) => e.instrument === "pipa"));
  assert(battle.some((e) => e.instrument === "tanggu"));

  // Act IV & V routing
  assert.equal(resolveMusicMode({ current: "playing", actId: "meridian-citadel", boss: false }), "battle-citadel");
  assert.equal(resolveMusicMode({ current: "playing", actId: "meridian-citadel", boss: true }), "boss-sovereign");
  assert.equal(resolveMusicMode({ current: "playing", actId: "otherworld", boss: false }), "battle-otherworld");
  assert.equal(resolveMusicMode({ current: "playing", actId: "otherworld", boss: true }), "boss-zhaomin");

  // Roam vs Card Mode BGM separation across all 5 Acts
  for (const [actId, roamMode] of Object.entries(ROAM_MUSIC_MODES)) {
    const roamResolved = resolveMusicMode({ current: "exploring", actId, boss: false });
    const duelResolved = resolveMusicMode({ current: "playing", actId, boss: false });
    assert.equal(roamResolved, roamMode);
    assert.notEqual(roamResolved, duelResolved, `${actId}: Card Mode must switch away from Roam BGM`);
    const roamEvents = Array.from({ length: musicStepCount(roamMode) }, (_, i) => scoreStep(roamMode, i)).flat();
    assert(!roamEvents.some((e) => e.instrument === "snare"), `${roamMode} must stay calm without rock snare`);
  }

  // Every key enemy & boss resolves to its own unique signature BGM mode
  const keyEnemies = [
    "warden", "ashen-priest", "pugilist", "shadow-assassin", "skiff-archer",
    "night-heron", "canglan-monk", "lu-bu-rival", "jade-sentinel",
    "meridian-acolyte", "sovereign", "zhao-min-rival",
  ];
  const resolvedSet = new Set();
  for (const kind of keyEnemies) {
    const mode = resolveMusicMode({ current: "playing", enemyKind: kind, actId: "jade-gate", boss: false });
    assert.equal(mode, ENEMY_MUSIC_MODES[kind], `${kind} must map to its signature mode`);
    assert(MUSIC_MODES.includes(mode), `${mode} must exist in MUSIC_MODES`);
    resolvedSet.add(mode);
  }
  assert.equal(resolvedSet.size, keyEnemies.length, "all 12 key enemies/bosses must have distinct signature modes");

  assert.deepEqual(scoreStep("paused", 0), []);
});
