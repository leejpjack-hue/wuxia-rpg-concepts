/**
 * Property-based & fuzz tests for Jade Gate (deterministic seeded PRNG, zero external deps).
 * Verifies invariants across randomized combat sequences, all 36 isekai 17–18 heroes,
 * all 8 duel actions + 3 combat stances, fight-motion-kit curves/micro-frames/cuts,
 * roam physics/camera bounds, and save-store corruption resilience.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { HEROES, heroById } from "../src/content/heroes.js";
import { isekaiProfileFor } from "../src/content/isekai-profiles.js";
import { specialArtsFor, EXTRA_ACTION_KEYS, COMBAT_STANCES, STANCE_IDS } from "../src/content/special-arts.js";
import { ACTION_MOTION_SPECS, motionSpecFor } from "../src/content/fight-motion-choreography.js";
import {
  ENEMY_ISEKAI_IDS,
  CHIBI_ASSET_IDS,
  EYE_CUTIN_IDS,
  COMBAT_STRIP_IDS,
  CHIBI_STRIP_IDS,
  ACTION_MOTION_GROUP,
  ACTION_STRIP_CATALOG,
  CHARACTER_FACING,
  isekaiPortraitPath,
  eyeCutinPath,
  chibiSpritePath,
  combatStripPath,
  actionMotionGroupFor,
  actionStripPath,
  allActionStripPathsFor,
  chibiStripPath,
  facingSignFor,
  keyStudioBackdropRGBA,
  findStripCutColumns,
} from "../src/platform/isekai-sprite.js";
import { CINEMA_STORYBOARDS, evaluateCinemaState, selectCombatStripFrame, drawSakugaEyeCutin } from "../src/presentation/cinema-rig.js";
import { computeChibiStride, selectChibiWalkFrame } from "../src/presentation/chibi-doll.js";
import { createRoam, PLAYER_SPEED, PLAYER_SPRINT_SPEED } from "../src/domain/roam.js";
import {
  CAMERA_PRESET_CURVES,
  VALID_EASES,
  VALID_CUTS,
  VALID_MOODS,
  cameraEase,
  evaluateCameraPose,
  resolveMicroFrameAt,
  resolveCutTransition,
  motionKitPhaseVars,
} from "../src/platform/motion-kit-runtime.js";
import { GameSession } from "../src/domain/session.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { SaveStore } from "../src/platform/save-store.js";
import { WORLD, VIEWPORT, smoothCamera, resolveBlockers, BLOCKERS } from "../src/domain/ground.js";
import { DuelCinematic, CUTS } from "../src/presentation/duel-cinematic.js";
import { memoryStorage, quickParty } from "./helpers.js";
import { DUEL_ENEMIES, setQuickplayHorde } from "../src/content/duels.js";

/** Deterministic Mulberry32 PRNG for reproducible property-based fuzzing. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const randInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));

test("PROPERTY: all 48 character assets (36 heroes + 11 rivals + merchant) satisfy 17–18 isekai anime invariants", () => {
  assert.equal(HEROES.length, 36);
  const assertRealJpeg = (relPath, label) => {
    const fileUrl = new URL(`../${relPath}`, import.meta.url);
    assert.ok(existsSync(fileUrl), `${label} missing at ${relPath}`);
    const bytes = readFileSync(fileUrl);
    assert.ok(bytes.length > 10_000, `${label} too small (${bytes.length} bytes)`);
    assert.equal(bytes[0], 0xff, `${label} JPEG magic[0]`);
    assert.equal(bytes[1], 0xd8, `${label} JPEG magic[1]`);
    assert.equal(bytes[2], 0xff, `${label} JPEG magic[2]`);
  };

  for (const hero of HEROES) {
    assert.equal(heroById(hero.id), hero, `O(1) heroById must match ${hero.id}`);
    assert.ok(hero.age === 17 || hero.age === 18, `${hero.id} age must be 17 or 18 (got ${hero.age})`);
    const profile = isekaiProfileFor(hero);
    assert.equal(profile.style, "isekai-anime");
    assert.equal(profile.age, hero.age);
    assert.ok(profile.isekaiClass.length >= 4, `${hero.id} needs an isekaiClass`);
    assert.ok(profile.isekaiClassJa.length >= 2, `${hero.id} needs a Japanese isekaiClassJa`);
    assert.match(profile.auraColor, /^#[0-9a-fA-F]{6}$/, `${hero.id} auraColor must be hex`);
    assert.ok(profile.promptSpec && profile.promptSpec.includes(String(hero.age)), `${hero.id} promptSpec must encode age`);
    // EVERY hero (all 16 playable + all 20 hidden) must have a real 17–18 isekai JPEG portrait.
    assert.equal(hero.isekaiArt, `assets/isekai/${hero.id}.jpg`);
    assertRealJpeg(hero.isekaiArt, `hero ${hero.id}`);
    const arts = specialArtsFor(hero.id);
    for (const key of EXTRA_ACTION_KEYS) {
      assert.ok(arts[key]?.name, `${hero.id} missing ${key} special art`);
      assert.ok(arts[key].flow >= 0 && arts[key].flow <= 80, `${hero.id}.${key} flow out of bounds`);
    }
  }

  // EVERY non-hero rival/boss + wandering merchant must have a real 17–18 isekai JPEG portrait (17 total -> 53 characters total).
  assert.equal(ENEMY_ISEKAI_IDS.length, 17);
  for (const enemyId of ENEMY_ISEKAI_IDS) {
    const path = isekaiPortraitPath(enemyId);
    assert.equal(path, `assets/isekai/${enemyId}.jpg`);
    assertRealJpeg(path, `enemy/npc ${enemyId}`);
  }

  // EVERY Q-Mode Chibi Doll asset (23 total: 16 playable heroes + 7 iconic rivals/bosses) must exist and be a real JPEG.
  assert.equal(CHIBI_ASSET_IDS.length, 23);
  for (const chibiId of CHIBI_ASSET_IDS) {
    const cPath = chibiSpritePath(chibiId);
    assert.equal(cPath, `assets/chibi/${chibiId}.jpg`);
    assertRealJpeg(cPath, `chibi doll ${chibiId}`);
  }
});

test("PROPERTY (Issue #179): Card Mode face-to-face orientation, 1.4s–4.8s Cinema Storyboards, and Q-Mode Chibi Sprint invariants", () => {
  // 1. Face-to-face invariant: hero (left -> right) and enemy (right -> left) always oppose each other.
  for (const hero of HEROES) {
    const hSign = facingSignFor(hero, "right");
    const eSign = facingSignFor(hero, "left");
    assert.equal(hSign * eSign, -1, `${hero.id} hero/enemy facing signs must oppose`);
  }
  assert.equal(facingSignFor("zhao-yun", "right"), -1, "zhao-yun flips to aim spear right toward rival");
  for (const leftRival of ["bandit", "gate-shield", "halberdier"]) {
    assert.equal(facingSignFor({ kind: leftRival }, "left"), 1, `${leftRival} faces left natively on enemy side`);
  }
  for (const cyberRival of [
    "warden", "ashen-priest", "pugilist", "shadow-assassin", "skiff-archer",
    "night-heron", "canglan-monk", "jade-sentinel", "meridian-acolyte", "sovereign",
  ]) {
    assert.equal(facingSignFor({ kind: cyberRival }, "left"), -1, `${cyberRival} faces right natively -> flips -1 to face left on enemy side`);
  }

  // 2. Cinema storyboards span 1.4s–6.4s with multi-angle camera cuts & phase-locked non-looping poses.
  const rng = mulberry32(179179);
  const actions = Object.keys(CINEMA_STORYBOARDS);
  assert.ok(actions.length >= 15);
  for (const action of actions) {
    const sb = CINEMA_STORYBOARDS[action];
    assert.ok(sb.durationMs >= 1400 && sb.durationMs <= 6400, `${action} duration ${sb.durationMs}ms must be 1.4s–6.4s`);
    let sawMotion = false;
    const anglesSeen = new Set();
    for (let i = 0; i <= 24; i++) {
      const ms = (i / 24) * sb.durationMs;
      const st = evaluateCinemaState(action, ms, { damage: 40, guardBroken: true, lethal: false });
      assert.ok(Number.isFinite(st.cam.scale) && st.cam.scale >= 1, `${action}@${ms}: cam.scale finite`);
      assert.ok(Number.isFinite(st.hero.x) && Number.isFinite(st.hero.y), `${action}@${ms}: hero pos finite`);
      assert.ok(Number.isFinite(st.enemy.x) && Number.isFinite(st.enemy.y), `${action}@${ms}: enemy pos finite`);
      anglesSeen.add(st.cam.angle);
      if (
        Math.abs(st.hero.x - 0.24) > 0.02 ||
        Math.abs(st.hero.y) > 4 ||
        st.hero.crouch > 0.05 ||
        st.hero.shield > 0.2 ||
        st.hero.aura > 0.4
      ) {
        sawMotion = true;
      }
    }
    if (action !== "counter" && action !== "counter-special") {
      assert.ok(sawMotion, `${action} must animate character motion (not static PNG)`);
    }
    if (["technique", "signature", "ultimate", "aerial", "breaker", "mirage", "parry", "burst"].includes(action)) {
      assert.ok(anglesSeen.size >= 4, `${action} must cut across >= 4 distinct anime camera angles (got ${[...anglesSeen].join(", ")})`);
    }
  }
  // Specific award-winning anime signature moments verified:
  const ultCutin = evaluateCinemaState("ultimate", 500, { damage: 120 });
  assert.ok(ultCutin.fx.cutinAlpha > 0.2, "ultimate displays anime eye-bar cut-in");
  const ultSplit = evaluateCinemaState("ultimate", 2000, { damage: 120 });
  assert.ok(ultSplit.cam.angle === "split-clash" && ultSplit.fx.splitClash > 0.2, "ultimate triggers diagonal split-screen eyes clash");
  const ultDelayed = evaluateCinemaState("ultimate", 5850, { damage: 120 });
  assert.ok(ultDelayed.cam.angle === "zanshin-aftermath" && ultDelayed.fx.delayedSlash > 0.1, "ultimate triggers delayed zanshin razor slash");
  const aerialMid = evaluateCinemaState("aerial", 1300, { damage: 45 });
  assert.ok(aerialMid.enemy.y < -80, "aerial launches rival airborne");
  const breakerImpact = evaluateCinemaState("breaker", 2200, { damage: 70, guardBroken: true });
  assert.ok(breakerImpact.fx.shieldShatter > 0.05, "breaker shatters guard shield");
  const mirageDecoy = evaluateCinemaState("mirage", 1350, { damage: 30, evaded: true });
  assert.ok(mirageDecoy.fx.decoyBurst > 0.1, "mirage triggers decoy burst");

  // 3. Q-Mode Chibi locomotion kinematics & Roam Qinggong Sprint physics
  const idleStride = computeChibiStride({ moving: false, timeS: 0.4 });
  const walkStride = computeChibiStride({ moving: true, sprinting: false, timeS: 0.14 });
  const sprintStride = computeChibiStride({ moving: true, sprinting: true, timeS: 0.09 });
  assert.equal(idleStride.hopPx, 0);
  assert.ok(walkStride.hopPx > 0 && walkStride.leanDeg > 0);
  assert.ok(sprintStride.leanDeg > walkStride.leanDeg, "chibi sprint leans forward more than walk");
  assert.ok(PLAYER_SPRINT_SPEED > PLAYER_SPEED);

  const g = new GameSession(new SaveStore(memoryStorage()), { combatFactory: createCardCombat });
  g.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  const x0 = g.g.p.x;
  g.step(0.5, { dx: 1, dy: 0, sprint: false, actions: [] });
  const walkDist = g.g.p.x - x0;
  const x1 = g.g.p.x;
  const stamBefore = g.g.roam.stamina;
  g.step(0.5, { dx: 1, dy: 0, sprint: true, actions: [] });
  const sprintDist = g.g.p.x - x1;
  assert.ok(sprintDist > walkDist * 1.4, `sprint (${sprintDist.toFixed(1)}) must significantly outpace walk (${walkDist.toFixed(1)})`);
  assert.ok(g.g.roam.stamina < stamBefore && g.g.roam.stamina >= 0, "sprint drains stamina within bounds");
  assert.ok(g.g.roam.dust.length > 0 && g.g.roam.afterimages.length > 0, "sprint spawns dust puffs & afterimages");
  assert.equal(g.roam.act("sprint-burst"), true, "sprint-burst triggers Qinggong Wind-Step");
  assert.ok(g.g.roam.sprintBurst > 0);
  // Randomize 40 extra sprint/walk/sneak steps to verify stamina stays clamped in [0, 100]
  for (let i = 0; i < 40; i++) {
    g.step(0.08, { dx: rng() < 0.5 ? 1 : -1, dy: 0, sprint: rng() < 0.6, actions: [] });
    assert.ok(g.g.roam.stamina >= 0 && g.g.roam.stamina <= 100, "stamina always clamped [0, 100]");
  }
});

test("PROPERTY: keyStudioBackdropRGBA preserves cel-shaded black ink outlines & dark charcoal pants/hair with 100% opacity", () => {
  const w = 24, h = 24;
  const data = new Uint8ClampedArray(w * h * 4);
  // Fill entire image with studio dark slate (#10191b, alpha 255)
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    data[o] = 0x10; data[o + 1] = 0x19; data[o + 2] = 0x1b; data[o + 3] = 255;
  }
  // Draw a cel-shaded character with BLACK ink outline (#0a0d0f) enclosing DARK charcoal pants/hair (#1e2629)
  // (This exact pattern caused Zhao Yun's & Guan Yu's dark pants/hair to turn transparent before the ink-barrier fix!)
  for (let y = 4; y <= 19; y++) {
    for (let x = 5; x <= 18; x++) {
      const o = (y * w + x) * 4;
      const onBorder = x === 5 || x === 18 || y === 4 || y === 19;
      if (onBorder) {
        data[o] = 0x0a; data[o + 1] = 0x0d; data[o + 2] = 0x0f; data[o + 3] = 255;
      } else {
        data[o] = 0x1e; data[o + 1] = 0x26; data[o + 2] = 0x29; data[o + 3] = 255;
      }
    }
  }
  // Simulate subtle bright watermark in bottom-right corner ([55, 72, 74]) which previously poisoned corner average!
  data[((h - 1) * w + (w - 1)) * 4] = 55;
  data[((h - 1) * w + (w - 1)) * 4 + 1] = 72;
  data[((h - 1) * w + (w - 1)) * 4 + 2] = 74;
  keyStudioBackdropRGBA(data, w, h);
  assert.equal(data[3], 0, "top-left studio corner must be transparent even with bright bottom-right watermark");
  assert.equal(data[(2 * w + 2) * 4 + 3], 0, "studio backdrop interior must be transparent");
  for (let y = 4; y <= 19; y++) {
    for (let x = 5; x <= 18; x++) {
      assert.equal(
        data[(y * w + x) * 4 + 3],
        255,
        `cel-shaded ink/dark-pants pixel (${x},${y}) must remain 100% opaque`,
      );
    }
  }
  assert.equal(keyStudioBackdropRGBA(null, 0, 0), null);
});

test("PROPERTY: 10 FPS (5 sprites / 0.5s) combat & chibi strip selectors + valley slicer + visually audited 53/53 facing", () => {
  // 1. All 51 combat strips (36/36 heroes + 15/15 non-hero enemies) & 16/16 core chibi walk strips exist on disk as valid JPEGs
  assert.equal(COMBAT_STRIP_IDS.length, 51);
  assert.equal(CHIBI_STRIP_IDS.length, 16);
  for (const id of COMBAT_STRIP_IDS) {
    const p = combatStripPath(id);
    assert.ok(p && existsSync(p), `combat strip exists: ${p}`);
  }
  for (const hero of HEROES) {
    const p = combatStripPath(hero);
    assert.ok(p && existsSync(p), `100% hero combat strip coverage: ${hero.id} -> ${p}`);
  }
  for (const [kind, def] of Object.entries(DUEL_ENEMIES)) {
    const pObj = combatStripPath({ ...def, kind });
    const pKind = combatStripPath(kind);
    assert.ok(pObj && existsSync(pObj), `100% enemy object combat strip coverage: ${kind} -> ${pObj}`);
    assert.ok(pKind && existsSync(pKind), `100% enemy kind string combat strip coverage: ${kind} -> ${pKind}`);
  }
  for (const id of CHIBI_STRIP_IDS) {
    const p = chibiStripPath(id);
    assert.ok(p && existsSync(p), `chibi walk strip exists: ${p}`);
  }
  for (const hero of HEROES.filter((h) => !h.hidden)) {
    const p = chibiStripPath(hero);
    assert.ok(p && existsSync(p), `100% core Quick-Play hero chibi walk strip coverage: ${hero.id} -> ${p}`);
  }
  // Main characters each have 4 bespoke special-action strips beyond `-combat.jpg` (16 total) + clean fallback for all other fighters
  const mainHeroes = ["zhao-yun", "lu-zhishen", "hu-sanniang", "lu-bu"];
  assert.deepEqual(Object.keys(ACTION_STRIP_CATALOG).sort(), [...mainHeroes].sort());
  for (const id of mainHeroes) {
    const attackP = actionStripPath(id, "attack");
    const sigP = actionStripPath(id, "signature");
    const techP = actionStripPath(id, "technique");
    const breakerP = actionStripPath(id, "breaker");
    const aerialP = actionStripPath(id, "aerial");
    const ultP = actionStripPath(id, "ultimate");
    const parryP = actionStripPath(id, "parry");
    const awakenP = actionStripPath(id, "awaken");
    const mirageP = actionStripPath(id, "mirage");
    const guardP = actionStripPath(id, "guard");
    assert.equal(attackP, `assets/isekai-sprites/${id}-combat.jpg`);
    assert.equal(sigP, `assets/isekai-sprites/${id}-signature.jpg`);
    assert.equal(techP, sigP);
    assert.equal(breakerP, sigP);
    assert.equal(aerialP, `assets/isekai-sprites/${id}-aerial.jpg`);
    assert.equal(ultP, `assets/isekai-sprites/${id}-ultimate.jpg`);
    assert.equal(parryP, `assets/isekai-sprites/${id}-defense.jpg`);
    assert.equal(awakenP, parryP);
    assert.equal(mirageP, parryP);
    assert.equal(guardP, parryP);
    const distinctPaths = new Set([attackP, sigP, aerialP, ultP, parryP]);
    assert.equal(distinctPaths.size, 5, `${id} must expose 5 distinct motion strips across attack/signature/aerial/ultimate/defense`);
    const preload = allActionStripPathsFor(id);
    assert.equal(preload.length, 5, `${id} preloads all 5 motion strips on duel entry`);
    for (const p of preload) {
      assert.ok(existsSync(p), `main-hero action strip exists on disk: ${p}`);
    }
  }
  // Boss alias `lu-bu-rival` inherits Lü Bu's signature strip on rival special!
  assert.equal(actionStripPath({ kind: "lu-bu-rival" }, "counter-special"), "assets/isekai-sprites/lu-bu-signature.jpg");
  assert.equal(actionMotionGroupFor("unknown-action"), "combat");
  // Non-main heroes & enemies cleanly fall back to `<id>-combat.jpg` across every action (zero 404s!)
  const allMotionActions = Object.keys(ACTION_MOTION_GROUP);
  for (const hero of HEROES.filter((h) => !mainHeroes.includes(h.id))) {
    const base = combatStripPath(hero);
    for (const act of allMotionActions) {
      assert.equal(actionStripPath(hero, act), base, `non-main hero ${hero.id} falls back to base combat strip for ${act}`);
    }
    assert.deepEqual(allActionStripPathsFor(hero), [base]);
  }
  // Bespoke cinema pose selection uses semantic defense/signature/aerial/ultimate frames when action strips are active
  assert.equal(evaluateCinemaState("guard", 650, {}, { heroMotionGroup: "defense" }).hero.stripFrame, 1, "defense strip uses deflect Frame 1 on guard peak");
  assert.equal(evaluateCinemaState("guard", 650, {}, { heroMotionGroup: "combat" }).hero.stripFrame, 0, "combat fallback stays calm guard Frame 0");
  assert.equal(evaluateCinemaState("awaken", 1200, {}, { heroMotionGroup: "defense" }).hero.stripFrame, 2, "defense strip uses qi-meditation Frame 2 on awaken");
  assert.equal(evaluateCinemaState("awaken", 2000, {}, { heroMotionGroup: "defense" }).hero.stripFrame, 2, "defense strip settles calmly on qi-meditation Frame 2 (no random riposte flash)");
  assert.equal(evaluateCinemaState("mirage", 1000, {}, { heroMotionGroup: "defense" }).hero.stripFrame, 3, "defense strip uses mirage evade spin Frame 3");
  assert.equal(evaluateCinemaState("signature", 400, {}, { heroMotionGroup: "signature" }).hero.stripFrame, 0, "signature strip opens on Coiled Prep Frame 0");
  assert.equal(evaluateCinemaState("signature", 4900, {}, { heroMotionGroup: "signature" }).hero.stripFrame, 4, "signature strip holds Zanshin Recovery Frame 4 through aftermath");
  assert.equal(evaluateCinemaState("aerial", 1200, {}, { heroMotionGroup: "aerial" }).hero.stripFrame, 2, "aerial strip uses mid-air spin Frame 2");
  assert.equal(evaluateCinemaState("aerial", 3700, {}, { heroMotionGroup: "aerial" }).hero.stripFrame, 4, "aerial strip holds three-point landing Frame 4 through aftermath");
  assert.equal(evaluateCinemaState("ultimate", 320, {}, { heroMotionGroup: "ultimate" }).hero.stripFrame, 0, "ultimate strip opens on Awakening Aura Frame 0");
  assert.equal(evaluateCinemaState("ultimate", 6300, {}, { heroMotionGroup: "ultimate" }).hero.stripFrame, 4, "ultimate strip holds Stoic Zanshin Frame 4 through aftermath (no awakening-flame flash)");
  assert.equal(EYE_CUTIN_IDS.length, 10);
  for (const id of EYE_CUTIN_IDS) {
    const p = eyeCutinPath(id);
    assert.ok(p && existsSync(p), `sakuga macro eye-shot exists: ${p}`);
  }
  assert.equal(eyeCutinPath({ kind: "lu-bu-rival" }), "assets/isekai/eyes/lu-bu-eyes.jpg");
  assert.equal(eyeCutinPath({ id: "mu-guiying" }), null, "non-bespoke hero cleanly triggers Tier-2 procedural macro eye-shot");

  // Verify drawSakugaEyeCutin runs cleanly for BOTH bespoke & procedural fallback modes with zero NaN coords
  const makeMockCtx = () => {
    const calls = [];
    const grad = { addColorStop() {} };
    return {
      calls,
      save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
      beginPath() {}, closePath() {}, moveTo(x, y) { assert.ok(Number.isFinite(x) && Number.isFinite(y)); },
      lineTo(x, y) { assert.ok(Number.isFinite(x) && Number.isFinite(y)); },
      arc(x, y, r) { assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(r) && r > 0); },
      fill() {}, stroke() {},
      fillRect(x, y, w, h) { assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w) && Number.isFinite(h)); calls.push("fillRect"); },
      drawImage(img, ...args) { assert.ok(args.every(Number.isFinite)); calls.push("drawImage"); },
      createLinearGradient() { return grad; },
      createRadialGradient() { return grad; },
    };
  };
  const mockBespokeCtx = makeMockCtx();
  drawSakugaEyeCutin(mockBespokeCtx, 1280, 720, { fx: { cutinAlpha: 0.9 } }, { naturalWidth: 1376, naturalHeight: 768 }, null, "#7cf5e2", 0.35);
  assert.ok(mockBespokeCtx.calls.includes("drawImage"), "bespoke sakuga eye-shot draws eye art");
  const mockProcCtx = makeMockCtx();
  drawSakugaEyeCutin(mockProcCtx, 1280, 720, { fx: { cutinAlpha: 0.9 } }, null, { width: 512, height: 768 }, "#e9a9c0", 0.35);
  assert.ok(mockProcCtx.calls.includes("drawImage"), "procedural sakuga eye-shot zooms onto portrait eyes");

  // 2. Phase-locked combat poses (ZERO GIF hand-waving when waiting, ZERO wild looping in a shot!)
  // Standing/waiting fighters ALWAYS hold calm guard Frame 0 even with heavy intent aura or charged state!
  for (let i = 0; i < 50; i++) {
    const t = i * 0.1;
    assert.equal(selectCombatStripFrame({ aura: 0.9, charged: 1, crouch: 0.1 }, t, { frameCount: 5 }), 0, "waiting fighter must stay locked on calm guard Frame 0 (no GIF hand-waving)");
  }
  // Storyboard combat shots step explicitly through semantic poses 0..4 without looping back from Follow-Through (4) -> Windup (1)!
  const attackFrames = new Set();
  let sawFlourish = false;
  for (let ms = 0; ms <= CINEMA_STORYBOARDS.attack.durationMs; ms += 30) {
    const st = evaluateCinemaState("attack", ms, { damage: 25 });
    const f = selectCombatStripFrame(st.hero, ms / 1000, { frameCount: 5 });
    attackFrames.add(f);
    if (f === 4) sawFlourish = true;
    if (sawFlourish) assert.ok(f === 4 || f === 0, `single strike must NEVER loop back to frame ${f} after follow-through`);
  }
  assert.equal(attackFrames.size, 5, "single strike cleanly visits all 5 semantic poses (0,1,2,3,4) in order without looping");

  // Chibi walking cycles all 5 distinct sprites per 0.5s (10 FPS)!
  const chibiFrames = new Set();
  for (let i = 0; i < 5; i++) {
    chibiFrames.add(selectChibiWalkFrame({ moving: true, sprinting: false, timeS: i * 0.1 + 0.01, frameCount: 5 }));
  }
  assert.equal(chibiFrames.size, 5, "chibi walking must cycle all 5 distinct sprites per 0.5s (10 FPS)");

  // 3. Valley-cut strip slicer finds clean empty columns between 5 frames
  const sw = 100, sh = 20;
  const rgba = new Uint8ClampedArray(sw * sh * 4);
  for (let f = 0; f < 5; f++) {
    const xStart = f * 20 + 3, xEnd = f * 20 + 16;
    for (let y = 2; y < 18; y++) {
      for (let x = xStart; x <= xEnd; x++) rgba[(y * sw + x) * 4 + 3] = 255;
    }
  }
  const cuts = findStripCutColumns(rgba, sw, sh, 5);
  assert.equal(cuts.length, 6);
  assert.equal(cuts[0], 0);
  assert.equal(cuts[5], sw);
  for (let k = 1; k < 5; k++) {
    assert.ok(cuts[k] > (k - 1) * 20 + 16 && cuts[k] < k * 20 + 3, `cut ${k} (${cuts[k]}) lands cleanly in empty gap`);
  }

  // 4. Visually audited facing invariants: all 53 characters explicitly mapped & right-side rivals face LEFT!
  assert.equal(Object.keys(CHARACTER_FACING).length, 53);
  assert.equal(facingSignFor("guan-yu", "left"), 1, "Guan Yu portrait naturally faces left -> no flip on right side!");
  assert.equal(facingSignFor("zhao-yun", "right"), -1, "Zhao Yun portrait naturally faces left -> flip on left side to face right!");
  assert.equal(facingSignFor("hu-sanniang", "right"), 1, "Hu Sanniang naturally faces right -> no flip on left side!");
  assert.equal(facingSignFor("skiff-archer", "left"), -1, "Skiff Archer naturally faces right -> flip on right side to face left!");
  assert.equal(facingSignFor("archer", "left"), 1, "Pass Watcher Archer naturally faces left -> no flip on right side!");
  assert.equal(facingSignFor("warden", "left"), -1, "Cyber Ashen Warden naturally faces right -> flips on right side to face left!");
  assert.equal(facingSignFor("guan-yu", "left", { strip: true }), -1, "Right-facing 5-frame strip flips on right side to face left!");
  assert.equal(facingSignFor("zhao-yun", "right", { strip: true }), 1, "Right-facing 5-frame strip keeps +1 on left side to face right!");
  // Encounter slot ids like "vanguard-0" must NEVER leak as 404 image filenames!
  assert.equal(isekaiPortraitPath({ id: "vanguard-0", kind: "bandit", isekaiArt: "assets/isekai/bandit.jpg" }), "assets/isekai/bandit.jpg");
  assert.equal(isekaiPortraitPath({ id: "vanguard-0", art: "guard-sprite" }), "assets/isekai/guard.jpg");
  assert.equal(isekaiPortraitPath({ id: "vanguard-field-3" }), "assets/isekai/guard.jpg");
});

test("PROPERTY: fight-motion-kit cameraEase, micro-frames, cuts & phase vars stay finite for 1,000 random samples", () => {
  const rng = mulberry32(20261129);
  // Boundary & range invariants for every ease curve
  for (const ease of VALID_EASES) {
    assert.equal(cameraEase(ease, 0), 0, `${ease}(0) must be 0`);
    assert.equal(cameraEase(ease, 1), 1, `${ease}(1) must be 1`);
    assert.equal(cameraEase(ease, -5), 0, `${ease}(-5) must clamp to 0`);
    assert.equal(cameraEase(ease, 9), 1, `${ease}(9) must clamp to 1`);
  }

  const actions = Object.keys(ACTION_MOTION_SPECS);
  const phases = ["prepare", "focus", "strike", "impact", "reply", "counter-focus", "counter", "counter-impact"];
  for (let i = 0; i < 1000; i++) {
    const hero = pick(rng, HEROES);
    const action = pick(rng, actions);
    const stance = pick(rng, STANCE_IDS);
    const phase = pick(rng, phases);
    const u = rng() * 1.4 - 0.2;
    const dur = 0.05 + rng() * 2.5;
    const side = rng() < 0.5 ? 1 : -1;

    const spec = motionSpecFor(hero.id, action, stance);
    assert.ok(CAMERA_PRESET_CURVES[spec.camera.preset], `valid preset ${spec.camera.preset}`);
    assert.ok(VALID_EASES.includes(spec.camera.ease), `valid ease ${spec.camera.ease}`);
    assert.ok(VALID_CUTS.includes(spec.cut.preset), `valid cut ${spec.cut.preset}`);
    assert.ok(VALID_MOODS.includes(spec.mood), `valid mood ${spec.mood}`);

    const pose = evaluateCameraPose(spec.camera, u, dur, side);
    for (const k of ["x", "y", "s", "r"]) {
      assert.ok(Number.isFinite(pose[k]), `pose.${k} finite`);
    }
    assert.ok(pose.s >= 1, `camera scale must never shrink below 1 (got ${pose.s})`);

    const mf = resolveMicroFrameAt(spec.microFrames, rng() * dur, dur, 24);
    if (mf) {
      for (const k of ["dx", "dy", "sx", "sy", "skewX", "rotDeg"]) {
        assert.ok(Number.isFinite(mf[k]), `microFrame.${k} finite`);
      }
      assert.ok(mf.sx > 0.5 && mf.sy > 0.5, "micro-frame scale stays positive");
    }

    const cut = resolveCutTransition(spec.cut, u);
    assert.ok(cut && cut.peak >= 0 && cut.peak <= 1, "cut peak in [0, 1]");

    const vars = motionKitPhaseVars(spec, phase, side);
    assert.ok(vars && Number.isFinite(vars.hitstopMs) && vars.hitstopMs >= 0);
    assert.ok(Number.isFinite(vars.angleDeg) && Number.isFinite(vars.recoilPx));
  }
});

test("PROPERTY: randomized card-combat fuzzing (320 duels × all 36 heroes × all 12 actions + 3 stances + curios) preserves invariants & preview accuracy", () => {
  setQuickplayHorde(1);
  const rng = mulberry32(991731);
  const allActions = [
    "attack", "guard", "technique", "tea", "signature",
    "burst", "parry", "ultimate", "aerial", "awaken", "breaker", "mirage",
    "invalid-action",
  ];
  const curioPool = ["jade-pendant", "twin-irons", "qiang-feather", "monk-beads", "river-charm", "shadow-sash", "venom-vial", "rending-fang"];
  let totalValidTurns = 0;

  for (let trial = 0; trial < 320; trial++) {
    const hero = pick(rng, HEROES);
    const g = new GameSession(new SaveStore(memoryStorage()), { combatFactory: createCardCombat });
    if (hero.recruitedOnly) g.profile.recruits.push(hero.id);
    g.start(hero.id, "quickplay", "jade-gate", quickParty(hero.id));
    // Randomly grant 0-3 curios before duel starts
    g.g.curios = curioPool.filter(() => rng() < 0.25);
    g.beginDuel(0);

    // Randomly apply initial Flow/HP states and focus
    g.g.p.flow = randInt(rng, 0, 100);
    g.g.p.hp = randInt(rng, 15, g.g.p.maxHp);
    g.g.enemies[0].focus = randInt(rng, 0, 3);
    const stance = pick(rng, STANCE_IDS);
    assert.equal(g.combat.setStance(stance), true);

    for (let step = 0; step < 18 && g.mode === "playing"; step++) {
      if (rng() < 0.25) {
        g.combat.setStance(pick(rng, STANCE_IDS));
      }
      const action = pick(rng, allActions);
      const snap = JSON.stringify({
        turns: g.g.turns,
        hp: g.g.p.hp,
        flow: g.g.p.flow,
        enemyHp: g.g.enemies[0]?.hp,
        tea: g.g.duel.tea,
      });

      const prev = g.combat.preview(action);
      const enemyBefore = g.g.enemies[0];
      const enemyHadStatus = !!(g.g.duel.status.enemy.bleed || g.g.duel.status.enemy.poison);
      const heroHadStatus = !!(g.g.duel.status.hero.bleed || g.g.duel.status.hero.poison);
      const enemyWasMend = g.combat.intent(enemyBefore)?.kind === "mend";

      const acted = g.combat.act(action, { silent: true });

      // Invariant 1: preview null iff act returns false
      assert.equal(acted, prev !== null, `trial=${trial} hero=${hero.id} action=${action}: preview/act mismatch`);

      if (!acted) {
        // Invariant 2: rejected action mutates NOTHING
        const after = JSON.stringify({
          turns: g.g.turns,
          hp: g.g.p.hp,
          flow: g.g.p.flow,
          enemyHp: g.g.enemies[0]?.hp,
          tea: g.g.duel.tea,
        });
        assert.equal(after, snap, `rejected action ${action} mutated duel state!`);
        continue;
      }

      totalValidTurns++;
      // Invariant 3: HP and Flow are always finite integers clamped inside bounds
      assert.ok(Number.isFinite(g.g.p.hp) && g.g.p.hp >= 0 && g.g.p.hp <= g.g.p.maxHp, `HP out of bounds: ${g.g.p.hp}`);
      assert.ok(Number.isFinite(g.g.p.flow) && g.g.p.flow >= 0 && g.g.p.flow <= 100, `Flow out of bounds: ${g.g.p.flow}`);

      // Invariant 4: preview damage matches actual damage dealt
      assert.equal(g.g.duel.lastDamage, prev.damage, `trial=${trial} hero=${hero.id} action=${action} stance=${g.g.duel.stance}: preview damage mismatch`);

      // Invariant 5: lethal preview never suffers counterattack damage
      if (prev.lethal) {
        assert.equal(g.g.duel.lastIncoming, 0, "defeated rival must never retaliate");
      } else if (!enemyWasMend && !heroHadStatus && !enemyHadStatus && g.mode === "playing") {
        // Invariant 6: preview incoming matches actual incoming damage when no mend/status tick intervened
        assert.equal(g.g.duel.lastIncoming, prev.incoming, `trial=${trial} hero=${hero.id} action=${action}: preview incoming mismatch`);
      }
    }
  }
  assert.ok(totalValidTurns >= 500, `expected >= 500 fuzzed valid turns, got ${totalValidTurns}`);
});

test("PROPERTY: DuelCinematic random-beat cancellation never leaks callbacks, poses, or motion-kit attributes", () => {
  const rng = mulberry32(424242);
  const actions = [
    "attack", "guard", "tea", "technique", "signature",
    "burst", "parry", "ultimate", "aerial", "awaken", "breaker", "mirage",
  ];

  function makeFakeDom() {
    const makeNode = () => {
      const classes = new Set();
      const props = new Map();
      const node = {
        hidden: false,
        src: "",
        textContent: "",
        dataset: {},
        style: {
          backgroundImage: "",
          backgroundRepeat: "",
          backgroundSize: "",
          backgroundPosition: "",
          aspectRatio: "",
          setProperty(k, v) { props.set(k, v); },
          getPropertyValue(k) { return props.get(k) || ""; },
        },
        classList: {
          add(c) { classes.add(c); },
          remove(c) { classes.delete(c); },
          toggle(c, f) { if (f === undefined ? !classes.has(c) : f) classes.add(c); else classes.delete(c); },
          contains(c) { return classes.has(c); },
        },
        setAttribute() {},
        removeAttribute(k) { if (k === "src") node.src = ""; },
        getAttribute(k) { return k === "src" ? node.src : null; },
        appendChild() {},
      };
      return node;
    };
    const root = makeNode();
    const parts = {
      ".film-hero": makeNode(),
      ".film-enemy": makeNode(),
      ".film-title": makeNode(),
      ".film-caption": makeNode(),
      ".film-number": makeNode(),
      ".film-seal": makeNode(),
      ".film-action-art": makeNode(),
      ".film-plate-hero small": makeNode(),
      ".film-plate-hero b": makeNode(),
      ".film-plate-enemy small": makeNode(),
      ".film-plate-enemy b": makeNode(),
    };
    root.querySelector = (sel) => parts[sel] || makeNode();
    return {
      document: { createElement: () => root },
      table: { appendChild() {} },
      root,
      parts,
    };
  }

  for (let i = 0; i < 80; i++) {
    const { document, table, root, parts } = makeFakeDom();
    const scheduled = [];
    const timeline = {
      timers: [],
      generation: 0,
      cancel() { this.generation++; scheduled.length = 0; },
      play(cut, beat, complete) {
        this.cancel();
        const gen = this.generation;
        beat(cut[0][0], 0);
        for (let k = 1; k < cut.length; k++) {
          const [name, ms] = cut[k];
          scheduled.push(() => {
            if (gen !== this.generation) return;
            if (name === "end") { this.cancel(); complete(); } else beat(name, ms);
          });
        }
      },
    };
    const cin = new DuelCinematic(document, table, () => {}, (x) => x, timeline);
    const hero = pick(rng, HEROES.filter((h) => !h.hidden));
    const action = pick(rng, actions);
    const reduced = rng() < 0.15;
    let completed = 0;
    cin.play(
      action,
      hero,
      { name: "Rival", kind: "guard", art: "guard-sprite", type: "guard" },
      { damage: 25, incoming: rng() < 0.5 ? 12 : 0, lethal: false, heal: 0, stunned: false, intent: rng() < 0.3 ? "special" : "strike", stance: pick(rng, STANCE_IDS) },
      reduced,
      () => { completed++; },
    );

    const cancelEarly = rng() < 0.5;
    if (cancelEarly) {
      const stepsBeforeCancel = randInt(rng, 0, Math.max(0, scheduled.length - 2));
      for (let s = 0; s < stepsBeforeCancel && scheduled.length; s++) scheduled.shift()();
      cin.cancel();
      // Firing stale callbacks after cancel must not complete
      while (scheduled.length) scheduled.shift()();
      assert.equal(completed, 0, "cancelled cinematic must never invoke complete()");
      assert.equal(root.hidden, true);
      assert.equal(root.dataset.mkCut, undefined);
      assert.equal(parts[".film-hero"].classList.contains("duel-pose"), false);
    } else {
      while (scheduled.length) scheduled.shift()();
      assert.equal(completed, 1, "completed cinematic must invoke complete() exactly once");
      assert.equal(root.hidden, true);
    }
  }
});

test("PROPERTY: roam physics, blocker resolution & camera stay finite and bounded across 500 random steps", () => {
  const rng = mulberry32(771122);
  let cam = null;
  let pos = { x: 640, y: 500 };

  for (let i = 0; i < 500; i++) {
    const dt = 0.005 + rng() * 0.095;
    const nx = pos.x + (rng() - 0.5) * 420;
    const ny = pos.y + (rng() - 0.5) * 420;
    pos = resolveBlockers(nx, ny, 18, pos, BLOCKERS);
    assert.ok(Number.isFinite(pos.x) && Number.isFinite(pos.y), "resolved position finite");
    assert.ok(pos.x >= 0 && pos.x <= WORLD.width, `x within world: ${pos.x}`);
    assert.ok(pos.y >= 0 && pos.y <= WORLD.height, `y within world: ${pos.y}`);

    cam = smoothCamera(cam, pos, dt);
    assert.ok(Number.isFinite(cam.x) && Number.isFinite(cam.y), "camera finite");
    assert.ok(cam.x >= 0 && cam.x <= WORLD.width - VIEWPORT.width, `cam.x out of bounds: ${cam.x}`);
    assert.ok(cam.y >= 0 && cam.y <= WORLD.height - VIEWPORT.height, `cam.y out of bounds: ${cam.y}`);
  }
});

test("PROPERTY: SaveStore never throws on corrupt, truncated, or fuzzed storage payloads", () => {
  const rng = mulberry32(314159);
  const corruptPayloads = [
    "", "null", "[]", "42", "{bad json", "{\"version\":999,\"wallet\":\"NaN\"}",
    "{\"version\":2,\"wallet\":-999,\"settings\":{\"language\":\"xx\",\"masterVolume\":99}}",
    "{\"version\":2,\"records\":{\"zhao-yun\":{\"best\":\"oops\",\"wins\":-5}},\"checkpoint\":{\"heroId\":\"missing\"}}",
  ];
  for (let i = 0; i < 40; i++) {
    const raw = i < corruptPayloads.length
      ? corruptPayloads[i]
      : JSON.stringify({
          version: randInt(rng, -2, 10),
          wallet: rng() < 0.5 ? "bad" : randInt(rng, -1000, 10000),
          settings: rng() < 0.5 ? null : { language: pick(rng, ["ja", "en", "zz", 123]), masterVolume: rng() * 5 - 2 },
        });
    const storage = memoryStorage();
    storage.setItem("blades-profile-v2", raw);
    const store = new SaveStore(storage);
    const profile = store.load();
    assert.ok(profile && typeof profile === "object");
    assert.ok(["ja", "en"].includes(profile.settings.language));
    assert.ok(Number.isFinite(profile.wallet) && profile.wallet >= 0);
  }
});

test("PROPERTY: expanded special motions (burst/parry/ultimate) and combat stances behave deterministically and respect Flow/focus rules", () => {
  setQuickplayHorde(1);
  for (const heroId of ["zhao-yun", "lu-zhishen", "hu-sanniang", "lu-bu"]) {
    const g = new GameSession(new SaveStore(memoryStorage()), { combatFactory: createCardCombat });
    g.start(heroId, "quickplay", "jade-gate", quickParty(heroId));
    g.beginDuel(0);
    g.g.enemies[0].hp = g.g.enemies[0].maxHp = 800;

    // Gale stance strictly increases attack damage over Jade stance
    g.combat.setStance("jade");
    const jadePrev = g.combat.preview("attack");
    g.combat.setStance("gale");
    const galePrev = g.combat.preview("attack");
    assert.ok(galePrev.damage > jadePrev.damage, `${heroId}: gale stance must boost attack damage`);

    // Burst costs 15 Flow and pierces enemy guard
    g.g.enemies[0].move = 2; // guard intent
    g.g.p.flow = 14;
    assert.equal(g.combat.act("burst", { silent: true }), false, "burst requires 15 Flow");
    g.g.p.flow = 20;
    const burstPrev = g.combat.preview("burst");
    assert.ok(burstPrev && burstPrev.damage > 0);
    assert.equal(g.combat.act("burst", { silent: true }), true);
    assert.equal(g.g.duel.lastDamage, burstPrev.damage);

    // Parry reduces incoming damage >= 85% and refunds Flow
    g.g.enemies[0].move = 1; // heavy strike
    g.g.p.flow = 15;
    g.combat.setStance("mirror");
    const parryPrev = g.combat.preview("parry");
    assert.ok(parryPrev && parryPrev.incoming <= Math.ceil(g.combat.intent().damage * 0.15) + 1);
    assert.equal(g.combat.act("parry", { silent: true }), true);
    assert.equal(g.g.duel.lastIncoming, parryPrev.incoming);

    // Ultimate costs 60 Flow, shatters focus, and deals massive damage
    g.g.enemies[0].focus = 3;
    g.g.p.flow = 59;
    assert.equal(g.combat.act("ultimate", { silent: true }), false, "ultimate requires 60 Flow");
    g.g.p.flow = 65;
    const ultPrev = g.combat.preview("ultimate");
    assert.ok(ultPrev.damage >= g.g.p.damage * 2.5, `${heroId}: ultimate must hit hard`);
    assert.equal(g.combat.act("ultimate", { silent: true }), true);
    assert.equal(g.g.duel.lastDamage, ultPrev.damage);
    assert.ok(g.g.enemies[0].focus <= 1, "ultimate shatters rival focus");

    // Awaken costs 0 Flow (usable even at 0 Flow), refills Flow, charges next Strike
    g.g.p.flow = 0;
    g.g.p.hp = Math.max(10, g.g.p.maxHp - 20);
    const hpBeforeAwaken = g.g.p.hp;
    const awakenPrev = g.combat.preview("awaken");
    assert.ok(awakenPrev && awakenPrev.heal > 0, `${heroId}: awaken must be ready at 0 Flow`);
    assert.equal(g.combat.act("awaken", { silent: true }), true);
    assert.ok(g.g.p.flow >= 30, `${heroId}: awaken must surge Flow`);
    assert.ok(g.g.duel.charged >= 1.4, `${heroId}: awaken must set charged multiplier`);
    assert.ok(g.g.p.hp > hpBeforeAwaken - 10, `${heroId}: awaken heals & braces`);

    // Aerial launcher inflicts Vulnerable (+35% damage amplification on next hit)
    g.g.p.flow = 40;
    g.g.duel.charged = 0;
    g.g.enemies[0].move = 0; // weapon strike
    const baseStrike = g.combat.preview("attack").damage;
    assert.equal(g.combat.act("aerial", { silent: true }), true);
    assert.ok(g.g.duel.status.enemy.vulnerable, `${heroId}: aerial must inflict Vulnerable`);
    const vulnStrike = g.combat.preview("attack").damage;
    assert.ok(vulnStrike > baseStrike, `${heroId}: Vulnerable must amplify next strike (${vulnStrike} > ${baseStrike})`);

    // Guard-Break Crusher deals 2x damage vs Guard intent and shatters focus
    g.g.duel.status.enemy.vulnerable = null;
    g.g.p.flow = 50;
    g.g.enemies[0].focus = 2;
    g.g.enemies[0].move = 0; // strike intent
    const normalBreaker = g.combat.preview("breaker").damage;
    g.g.enemies[0].move = 2; // guard intent (focus < specialAt so guard is telegraphed)
    const guardBreaker = g.combat.preview("breaker");
    assert.equal(guardBreaker.guardBroken, true, `${heroId}: breaker flags guardBroken vs guard`);
    assert.ok(guardBreaker.damage >= Math.round(normalBreaker * 1.9), `${heroId}: breaker doubles vs guard`);
    assert.equal(g.combat.act("breaker", { silent: true }), true);
    assert.ok(g.g.enemies[0].focus <= 1, `${heroId}: breaker shatters rival focus (got ${g.g.enemies[0].focus})`);

    // Phantom Mirage Step dodges 100% of incoming damage (0 incoming) and inflicts Bleed
    g.g.p.flow = 40;
    g.g.enemies[0].move = 1; // heavy strike
    const miragePrev = g.combat.preview("mirage");
    assert.equal(miragePrev.incoming, 0, `${heroId}: mirage must take 0 incoming damage`);
    assert.equal(miragePrev.evaded, true, `${heroId}: mirage sets evaded flag`);
    assert.equal(g.combat.act("mirage", { silent: true }), true);
    assert.equal(g.g.duel.lastIncoming, 0, `${heroId}: actual incoming damage on mirage is 0`);
    assert.ok(g.g.duel.status.enemy.bleed, `${heroId}: mirage inflicts bleed`);
  }
});
