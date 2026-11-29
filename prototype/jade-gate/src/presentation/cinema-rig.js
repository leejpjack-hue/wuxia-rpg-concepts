/**
 * 60fps Articulated Anime Fighter Puppet + 1.4s–4.8s Cinema Mode Storyboard Engine
 * + Live Face-to-Face Card Mode Battle Stage & Ambient Act Particle Renderer.
 *
 * Replaces static sliding PNGs with continuous 60fps articulated 4-band body deformation
 * (legs/stance, waist/coat, upper torso/arms, head/hair), motion-smear afterimage ghosts,
 * animated weapon arcs, shield-shatter debris, mirage decoys, aerial juggles, B&W sakuga
 * impact frames, and per-act ambient particles — all driven by `fight-motion-kit` curves.
 */
import { cameraEase } from "../platform/motion-kit-runtime.js";

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * clamp01(t);
const smooth = (t) => { const c = clamp01(t); return c * c * (3 - 2 * c); };
const seg = (t, a, b) => clamp01((t - a) / Math.max(0.0001, b - a));

/**
 * Exact 1.4s–4.8s Cinema Mode durations & metadata per Card Mode action (Issue #179 §2).
 * Every action has distinct pacing, cut-in choreography, and multi-beat impact structure.
 */
export const CINEMA_STORYBOARDS = Object.freeze({
  attack:    { durationMs: 1500, cutin: false, letterbox: 9,  slashes: 1, style: "strike" },
  guard:     { durationMs: 1400, cutin: false, letterbox: 8,  slashes: 0, style: "guard" },
  technique: { durationMs: 3000, cutin: true,  letterbox: 14, slashes: 2, style: "technique" },
  tea:       { durationMs: 1800, cutin: false, letterbox: 8,  slashes: 0, style: "tea" },
  signature: { durationMs: 3800, cutin: true,  letterbox: 15, slashes: 3, style: "signature" },
  burst:     { durationMs: 2200, cutin: false, letterbox: 11, slashes: 3, style: "burst" },
  parry:     { durationMs: 2600, cutin: false, letterbox: 12, slashes: 1, style: "parry" },
  ultimate:  { durationMs: 4800, cutin: true,  letterbox: 16, slashes: 5, style: "ultimate" },
  aerial:    { durationMs: 2800, cutin: false, letterbox: 12, slashes: 2, style: "aerial" },
  awaken:    { durationMs: 2000, cutin: false, letterbox: 11, slashes: 0, style: "awaken" },
  breaker:   { durationMs: 2700, cutin: false, letterbox: 13, slashes: 1, style: "breaker" },
  mirage:    { durationMs: 2400, cutin: false, letterbox: 11, slashes: 2, style: "mirage" },
  assist:    { durationMs: 1800, cutin: false, letterbox: 10, slashes: 1, style: "assist" },
  counter:   { durationMs: 1500, cutin: false, letterbox: 10, slashes: 1, style: "counter" },
  "counter-special": { durationMs: 3200, cutin: true, letterbox: 15, slashes: 2, style: "counter-special" },
});

export function storyboardFor(action) {
  return CINEMA_STORYBOARDS[action] || CINEMA_STORYBOARDS.attack;
}

function basePose(x) {
  return {
    x, y: 0, rotDeg: 0, crouch: 0, torsoTwist: 0, headTilt: 0,
    weaponSwing: 0, alpha: 1, hitFlash: 0, aura: 0, shield: 0,
    charged: 0, ghosts: [], decoyBurst: 0, shieldShatter: 0, vulnerableLock: 0,
  };
}

/**
 * Pure deterministic 60fps Cinema State Evaluator.
 * Given an action, elapsed milliseconds, and combat result, computes exact camera,
 * hero rig, enemy rig, and canvas FX state with zero side effects (fully property-testable!).
 */
export function evaluateCinemaState(action, elapsedMs, result = {}, { counterActive = false, counterElapsedMs = 0, counterSpecial = false, replyAtMs = null } = {}) {
  const sb = storyboardFor(action);
  const heroElapsed = counterActive && Number.isFinite(replyAtMs) ? Math.min(elapsedMs, replyAtMs) : elapsedMs;
  const t = clamp01(heroElapsed / Math.max(1, sb.durationMs));
  const cam = { x: 0, y: 0, scale: 1.04, rotDeg: 0, invert: false, flash: 0, shake: 0 };
  const hero = basePose(0.24);
  const enemy = basePose(0.76);
  const fx = {
    style: sb.style,
    letterbox: sb.letterbox,
    cutinAlpha: 0,
    cutinSide: 1,
    slashActive: 0,
    slashIndex: 0,
    slashAngle: -0.35,
    qiPillar: 0,
    teaMist: 0,
    parryStar: 0,
    shieldShatter: 0,
    decoyBurst: 0,
    vulnerableLock: 0,
    speedLines: 0,
    sakugaBw: false,
    impactBurst: 0,
    impactX: 0.72,
    impactY: 0.48,
  };

  const guardBroken = !!result?.guardBroken;
  const lethal = !!result?.lethal;
  const hitLanded = (result?.damage || 0) > 0;

  // ── 1. STRIKE (1.5s): windup -> whip dash -> slash + 3f hit-stop -> hop back ──
  if (action === "attack" || action === "assist") {
    if (t < 0.22) {
      const k = smooth(seg(t, 0, 0.22));
      hero.crouch = k * 0.24;
      hero.torsoTwist = -15 * k;
      hero.x = lerp(0.24, 0.19, k);
      cam.scale = lerp(1.04, 1.1, k);
      cam.x = -18 * k;
    } else if (t < 0.44) {
      const k = cameraEase("whip", seg(t, 0.22, 0.44));
      hero.x = lerp(0.19, 0.62, k);
      hero.torsoTwist = lerp(-15, 22, k);
      hero.weaponSwing = k;
      hero.ghosts = [{ x: hero.x - 0.1, alpha: 0.42 }, { x: hero.x - 0.18, alpha: 0.22 }];
      cam.x = lerp(-18, 42, k);
      cam.scale = lerp(1.1, 1.18, k);
      fx.speedLines = 0.7;
      fx.slashActive = k;
      fx.slashAngle = -0.3;
    } else if (t < 0.68) {
      const k = seg(t, 0.44, 0.68);
      hero.x = 0.62;
      hero.torsoTwist = lerp(24, 10, k);
      hero.weaponSwing = 1 - k * 0.5;
      enemy.x = lerp(0.76, 0.84, cameraEase("punch_in", k));
      enemy.rotDeg = lerp(0, 16, k);
      enemy.torsoTwist = -22 * (1 - k * 0.4);
      enemy.hitFlash = k < 0.35 ? 1 : 0;
      cam.scale = 1.24;
      cam.x = 52;
      cam.shake = (1 - k) * 14;
      cam.flash = k < 0.25 ? (1 - k * 4) * 0.7 : 0;
      fx.impactBurst = 1 - k;
      fx.slashActive = 1 - k;
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.68, 1));
      hero.x = lerp(0.62, 0.24, k);
      hero.y = -Math.sin(k * Math.PI) * 34;
      enemy.x = lethal ? lerp(0.84, 0.94, k) : lerp(0.84, 0.76, k);
      enemy.rotDeg = lethal ? lerp(16, 48, k) : lerp(16, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.85 : 1;
      cam.scale = lerp(1.24, 1.04, k);
      cam.x = lerp(52, 0, k);
    }
  }
  // ── 2. GUARD (1.4s): brace -> hexagonal Qi barrier -> rival bounce -> Flow absorb ──
  else if (action === "guard") {
    const kIn = smooth(seg(t, 0, 0.3));
    const kHold = seg(t, 0.3, 0.75);
    const kOut = smooth(seg(t, 0.75, 1));
    hero.crouch = 0.18 * kIn * (1 - kOut);
    hero.torsoTwist = -8 * kIn * (1 - kOut);
    hero.shield = t < 0.82 ? Math.sin(clamp01(t / 0.82) * Math.PI) : 0;
    hero.aura = 0.6 * hero.shield;
    cam.scale = lerp(1.04, 1.2, kIn * (1 - kOut));
    cam.x = -50 * kIn * (1 - kOut);
    if (t >= 0.3 && t < 0.72) {
      fx.parryStar = Math.sin(kHold * Math.PI) * 0.75;
      fx.impactX = 0.36;
    }
  }
  // ── 3. HEALING TEA (1.8s): warm golden-jade spotlight -> emerald mist & cleanse ──
  else if (action === "tea") {
    const kIn = smooth(seg(t, 0, 0.3));
    const kMid = seg(t, 0.25, 0.85);
    const kOut = smooth(seg(t, 0.8, 1));
    hero.crouch = 0.14 * Math.sin(t * Math.PI);
    hero.aura = Math.sin(t * Math.PI) * 0.95;
    fx.teaMist = Math.sin(kMid * Math.PI);
    cam.scale = lerp(1.04, 1.24, kIn * (1 - kOut));
    cam.x = -56 * kIn * (1 - kOut);
  }
  // ── 4. TECHNIQUE (3.0s): cut-in focus -> 3-ghost blink dash -> guard-pierce slash ──
  else if (action === "technique") {
    if (t < 0.36) {
      const k = smooth(seg(t, 0, 0.36));
      hero.crouch = 0.22 * k;
      hero.torsoTwist = -18 * k;
      hero.aura = k;
      cam.scale = lerp(1.04, 1.48, k);
      cam.x = -95 * k;
      cam.y = -24 * k;
      cam.rotDeg = -3 * k;
      fx.cutinAlpha = Math.sin(seg(t, 0.05, 0.35) * Math.PI);
      fx.speedLines = 0.65 * k;
    } else if (t < 0.54) {
      const k = cameraEase("whip", seg(t, 0.36, 0.54));
      hero.x = lerp(0.22, 0.66, k);
      hero.torsoTwist = lerp(-18, 28, k);
      hero.weaponSwing = k;
      hero.aura = 1;
      hero.ghosts = [
        { x: hero.x - 0.1, alpha: 0.55 },
        { x: hero.x - 0.2, alpha: 0.34 },
        { x: hero.x - 0.3, alpha: 0.18 },
      ];
      cam.x = lerp(-95, 65, k);
      cam.y = 0;
      cam.scale = lerp(1.48, 1.28, k);
      cam.rotDeg = lerp(-3, 4, k);
      fx.speedLines = 1;
      fx.slashActive = 1;
      fx.slashAngle = -0.45;
    } else if (t < 0.78) {
      const k = seg(t, 0.54, 0.78);
      hero.x = 0.66;
      hero.torsoTwist = 18 * (1 - k * 0.5);
      hero.aura = 0.7;
      enemy.x = lerp(0.76, 0.88, cameraEase("punch_in", k));
      enemy.rotDeg = lerp(0, 22, k);
      enemy.torsoTwist = -26;
      enemy.hitFlash = k < 0.4 ? 1 : 0;
      cam.scale = 1.36;
      cam.x = 70;
      cam.shake = (1 - k) * 24;
      cam.flash = k < 0.22 ? 0.9 : 0;
      fx.sakugaBw = k < 0.14;
      fx.impactBurst = 1 - k;
      fx.slashActive = 1 - k * 0.8;
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.78, 1));
      hero.x = lerp(0.66, 0.24, k);
      hero.y = -Math.sin(k * Math.PI) * 44;
      enemy.x = lethal ? lerp(0.88, 0.98, k) : lerp(0.88, 0.76, k);
      enemy.rotDeg = lethal ? lerp(22, 54, k) : lerp(22, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.9 : 1;
      cam.scale = lerp(1.36, 1.04, k);
      cam.x = lerp(70, 0, k);
      cam.rotDeg = lerp(4, 0, k);
    }
  }
  // ── 5. SIGNATURE (3.8s): full eye-bar cut-in -> crest charge -> 2-beat combo -> B&W sakuga ──
  else if (action === "signature") {
    if (t < 0.34) {
      const k = smooth(seg(t, 0, 0.34));
      hero.aura = k;
      hero.crouch = 0.2 * k;
      hero.torsoTwist = -16 * k;
      cam.scale = lerp(1.04, 1.54, k);
      cam.x = -110 * k;
      cam.rotDeg = -4.5 * k;
      fx.cutinAlpha = Math.sin(seg(t, 0.04, 0.34) * Math.PI);
      fx.speedLines = 0.8 * k;
    } else if (t < 0.56) {
      // Beat 1 slash
      const k = cameraEase("whip", seg(t, 0.34, 0.56));
      hero.x = lerp(0.22, 0.64, k);
      hero.torsoTwist = 26;
      hero.weaponSwing = k;
      hero.ghosts = [{ x: hero.x - 0.12, alpha: 0.5 }, { x: hero.x - 0.24, alpha: 0.28 }];
      enemy.hitFlash = k > 0.65 ? 1 : 0;
      enemy.x = lerp(0.76, 0.82, Math.max(0, (k - 0.6) * 2.5));
      cam.x = lerp(-110, 54, k);
      cam.scale = 1.28;
      fx.slashActive = 1;
      fx.slashIndex = 1;
      fx.slashAngle = -0.5;
      fx.speedLines = 1;
    } else if (t < 0.78) {
      // Beat 2 reverse heavy cleave + B&W sakuga impact frames
      const k = seg(t, 0.56, 0.78);
      hero.x = lerp(0.64, 0.7, k);
      hero.torsoTwist = lerp(-20, 30, Math.min(1, k * 2));
      hero.weaponSwing = 1;
      hero.aura = 1;
      enemy.x = lerp(0.82, 0.9, k);
      enemy.rotDeg = lerp(8, 26, k);
      enemy.hitFlash = k < 0.5 ? 1 : 0;
      cam.scale = 1.42;
      cam.x = 74;
      cam.rotDeg = 4;
      cam.shake = (1 - k) * 28;
      cam.invert = k >= 0.12 && k < 0.24;
      fx.sakugaBw = k >= 0.12 && k < 0.26;
      cam.flash = k < 0.16 ? 0.95 : 0;
      fx.impactBurst = 1 - k * 0.7;
      fx.slashActive = 1;
      fx.slashIndex = 2;
      fx.slashAngle = 0.42;
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.78, 1));
      hero.x = lerp(0.7, 0.24, k);
      hero.y = -Math.sin(k * Math.PI) * 52;
      enemy.x = lethal ? lerp(0.9, 1.0, k) : lerp(0.9, 0.76, k);
      enemy.rotDeg = lethal ? lerp(26, 60, k) : lerp(26, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.92 : 1;
      cam.scale = lerp(1.42, 1.04, k);
      cam.x = lerp(74, 0, k);
      cam.rotDeg = lerp(4, 0, k);
    }
  }
  // ── 6. QUICK BURST (2.2s): 3-hit rapid zigzag crisscross blitz ──
  else if (action === "burst") {
    if (t < 0.14) {
      const k = smooth(seg(t, 0, 0.14));
      hero.crouch = 0.28 * k;
      hero.torsoTwist = -16 * k;
      cam.scale = lerp(1.04, 1.15, k);
      cam.rotDeg = -3 * k;
    } else if (t < 0.72) {
      // 3 discrete slash pulses across t in [0.14, 0.72]
      const local = seg(t, 0.14, 0.72);
      const hitIdx = Math.min(2, Math.floor(local * 3));
      const beat = (local * 3) % 1;
      const positions = [0.56, 0.84, 0.62];
      hero.x = lerp(hitIdx === 0 ? 0.24 : positions[hitIdx - 1], positions[hitIdx], cameraEase("whip", Math.min(1, beat * 1.6)));
      hero.y = hitIdx === 1 ? -48 * Math.sin(beat * Math.PI) : -12 * Math.sin(beat * Math.PI);
      hero.torsoTwist = hitIdx % 2 === 0 ? 26 : -24;
      hero.weaponSwing = 1;
      hero.ghosts = [
        { x: hero.x - (hitIdx === 1 ? -0.14 : 0.14), alpha: 0.55 },
        { x: hero.x - (hitIdx === 1 ? -0.26 : 0.26), alpha: 0.3 },
      ];
      enemy.x = 0.76 + (hitIdx + 1) * 0.025;
      enemy.rotDeg = (hitIdx % 2 === 0 ? 12 : -10) * Math.sin(beat * Math.PI);
      enemy.hitFlash = beat > 0.35 && beat < 0.75 ? 1 : 0;
      cam.scale = 1.2 + hitIdx * 0.06;
      cam.x = hitIdx === 1 ? 62 : 42;
      cam.rotDeg = hitIdx === 1 ? 4 : -4;
      cam.shake = beat > 0.4 ? 14 : 4;
      fx.speedLines = 1;
      fx.slashActive = 1;
      fx.slashIndex = hitIdx + 1;
      fx.slashAngle = hitIdx === 0 ? -0.55 : hitIdx === 1 ? 0.55 : -0.12;
      fx.impactBurst = beat > 0.4 ? 1 - (beat - 0.4) * 1.6 : 0;
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.72, 1));
      hero.x = lerp(0.62, 0.24, k);
      hero.y = -Math.sin(k * Math.PI) * 64;
      hero.rotDeg = -360 * k; // Agile backflip!
      enemy.x = lethal ? lerp(0.84, 0.98, k) : lerp(0.84, 0.76, k);
      enemy.alpha = lethal ? 1 - k * 0.9 : 1;
      cam.scale = lerp(1.32, 1.04, k);
      cam.x = lerp(48, 0, k);
      cam.rotDeg = 0;
    }
  }
  // ── 7. ACTIVE PARRY-RIPOSTE (2.6s): calm stance -> enemy lunge -> JUST PARRY FREEZE -> lightning riposte ──
  else if (action === "parry") {
    if (t < 0.22) {
      const k = smooth(seg(t, 0, 0.22));
      hero.crouch = 0.14 * k;
      hero.aura = 0.5 * k;
      cam.scale = lerp(1.04, 1.16, k);
      cam.x = -25 * k;
    } else if (t < 0.42) {
      // Rival lunges aggressively from right toward hero
      const k = cameraEase("whip", seg(t, 0.22, 0.42));
      enemy.x = lerp(0.76, 0.42, k);
      enemy.torsoTwist = 22 * k;
      enemy.ghosts = [{ x: enemy.x + 0.12, alpha: 0.4 }];
      hero.shield = k;
      cam.scale = lerp(1.16, 1.32, k);
      cam.x = -38;
    } else if (t < 0.58) {
      // JUST PARRY FREEZE — dramatic white-gold star spark!
      const k = seg(t, 0.42, 0.58);
      hero.x = 0.26;
      hero.shield = 1;
      enemy.x = 0.43;
      enemy.rotDeg = -10 * k;
      cam.scale = 1.4;
      cam.x = -32;
      cam.flash = k < 0.35 ? 0.85 : 0;
      fx.parryStar = 1;
      fx.impactX = 0.35;
      fx.impactY = 0.44;
    } else if (t < 0.80) {
      // Lightning riposte cut through stumbling rival!
      const k = cameraEase("whip", seg(t, 0.58, 0.80));
      hero.x = lerp(0.26, 0.62, k);
      hero.torsoTwist = 26;
      hero.weaponSwing = 1;
      hero.ghosts = [{ x: hero.x - 0.14, alpha: 0.6 }, { x: hero.x - 0.26, alpha: 0.3 }];
      enemy.x = lerp(0.45, 0.86, k);
      enemy.rotDeg = lerp(-10, 24, k);
      enemy.hitFlash = k > 0.25 && k < 0.7 ? 1 : 0;
      cam.x = lerp(-32, 55, k);
      cam.scale = 1.28;
      cam.shake = (1 - k) * 18;
      fx.slashActive = 1;
      fx.slashAngle = -0.25;
      fx.speedLines = 1;
      fx.impactBurst = k > 0.2 ? 1 - k : 0;
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.80, 1));
      hero.x = lerp(0.62, 0.24, k);
      enemy.x = lethal ? lerp(0.86, 0.98, k) : lerp(0.86, 0.76, k);
      enemy.rotDeg = lethal ? lerp(24, 52, k) : lerp(24, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.9 : 1;
      cam.scale = lerp(1.28, 1.04, k);
      cam.x = lerp(55, 0, k);
    }
  }
  // ── 8. ISEKAI OVERDRIVE ULTIMATE (4.8s): Cut-in -> Sky Ascent -> 3 Blink-Slashes -> B&W Sakuga Cleave -> Landing ──
  else if (action === "ultimate") {
    if (t < 0.26) {
      // Full-width anime eye-bar cut-in!
      const k = smooth(seg(t, 0, 0.26));
      hero.aura = k;
      hero.crouch = 0.22 * k;
      cam.scale = lerp(1.04, 1.62, k);
      cam.x = -125 * k;
      cam.y = -32 * k;
      cam.rotDeg = -5.5 * k;
      fx.cutinAlpha = Math.sin(seg(t, 0.03, 0.26) * Math.PI);
      fx.speedLines = 0.9 * k;
    } else if (t < 0.42) {
      // Sky ascent & elemental qi vortex
      const k = smooth(seg(t, 0.26, 0.42));
      hero.y = lerp(0, -135, k);
      hero.x = lerp(0.24, 0.36, k);
      hero.aura = 1;
      fx.qiPillar = k;
      cam.scale = lerp(1.62, 1.24, k);
      cam.x = lerp(-125, 0, k);
      cam.y = lerp(-32, -55, k);
      cam.rotDeg = lerp(-5.5, 3, k);
    } else if (t < 0.66) {
      // 3 High-speed zigzag blink slashes!
      const local = seg(t, 0.42, 0.66);
      const hitIdx = Math.min(2, Math.floor(local * 3));
      const beat = (local * 3) % 1;
      const pts = [[0.62, -95], [0.84, -30], [0.58, -110]];
      hero.x = pts[hitIdx][0];
      hero.y = pts[hitIdx][1];
      hero.torsoTwist = hitIdx % 2 === 0 ? 30 : -28;
      hero.weaponSwing = 1;
      hero.aura = 1;
      hero.ghosts = [
        { x: hero.x - 0.16, y: hero.y + 30, alpha: 0.6 },
        { x: hero.x + 0.12, y: hero.y - 24, alpha: 0.38 },
      ];
      enemy.x = 0.76 + hitIdx * 0.02;
      enemy.y = -20 * Math.sin(beat * Math.PI);
      enemy.hitFlash = beat > 0.25 && beat < 0.7 ? 1 : 0;
      enemy.rotDeg = (hitIdx % 2 === 0 ? 15 : -14);
      cam.scale = 1.32;
      cam.x = 50;
      cam.rotDeg = hitIdx === 1 ? -6 : 6;
      cam.shake = 18;
      fx.speedLines = 1;
      fx.slashActive = 1;
      fx.slashIndex = hitIdx + 1;
      fx.slashAngle = [-0.65, 0.62, -0.22][hitIdx];
      fx.impactBurst = 0.8;
    } else if (t < 0.84) {
      // FINAL OVERDRIVE CLEAVE + 6f B&W Sakuga Invert Impact Frame!
      const k = seg(t, 0.66, 0.84);
      hero.x = lerp(0.58, 0.68, Math.min(1, k * 2.2));
      hero.y = lerp(-110, 0, cameraEase("punch_in", Math.min(1, k * 2.4)));
      hero.torsoTwist = 34;
      hero.weaponSwing = 1;
      hero.aura = 1;
      enemy.x = lerp(0.8, 0.92, k);
      enemy.rotDeg = lerp(15, 34, k);
      enemy.hitFlash = k < 0.65 ? 1 : 0;
      cam.scale = lerp(1.32, 1.5, Math.min(1, k * 2));
      cam.x = 85;
      cam.y = 10;
      cam.rotDeg = 5;
      cam.shake = (1 - k) * 34;
      cam.invert = k >= 0.08 && k < 0.24;
      fx.sakugaBw = k >= 0.08 && k < 0.28;
      cam.flash = k < 0.18 ? 1 : 0;
      fx.impactBurst = 1.4 * (1 - k * 0.6);
      fx.slashActive = 1;
      fx.slashAngle = -0.32;
    } else {
      // Heroic landing & dust settle
      const k = cameraEase("recoil_settle", seg(t, 0.84, 1));
      hero.x = lerp(0.68, 0.24, k);
      hero.y = -Math.sin(k * Math.PI) * 54;
      enemy.x = lethal ? lerp(0.92, 1.02, k) : lerp(0.92, 0.76, k);
      enemy.rotDeg = lethal ? lerp(34, 68, k) : lerp(34, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.95 : 1;
      cam.scale = lerp(1.5, 1.04, k);
      cam.x = lerp(85, 0, k);
      cam.y = lerp(10, 0, k);
      cam.rotDeg = lerp(5, 0, k);
    }
  }
  // ── 9. SKY-STEP AERIAL LAUNCHER (2.8s): Uppercut Launch -> Sky-Step Juggle -> Dive Slam -> Vulnerable Lock ──
  else if (action === "aerial") {
    if (t < 0.30) {
      // Rising uppercut launches rival airborne!
      const k = cameraEase("whip", seg(t, 0, 0.30));
      hero.x = lerp(0.24, 0.60, k);
      hero.y = lerp(0, -45, k);
      hero.torsoTwist = 24;
      hero.weaponSwing = 1;
      enemy.y = lerp(0, -165, Math.max(0, (k - 0.35) * 1.55));
      enemy.rotDeg = lerp(0, -28, Math.max(0, (k - 0.35) * 1.55));
      enemy.hitFlash = k > 0.45 ? 1 : 0;
      cam.y = -45 * k;
      cam.scale = lerp(1.04, 1.24, k);
      fx.slashActive = k > 0.35 ? 1 : 0;
      fx.slashAngle = -1.1;
    } else if (t < 0.56) {
      // Mid-air sky-step leap above rival with wind rings
      const k = smooth(seg(t, 0.30, 0.56));
      hero.x = lerp(0.60, 0.54, k);
      hero.y = lerp(-45, -185, k);
      hero.rotDeg = lerp(0, 18, k);
      hero.ghosts = [{ x: hero.x - 0.06, y: hero.y + 42, alpha: 0.48 }];
      enemy.y = -165 - Math.sin(k * Math.PI) * 28;
      enemy.rotDeg = lerp(-28, -52, k);
      cam.y = -85;
      cam.scale = 1.28;
      cam.x = 38;
      fx.speedLines = 0.85;
    } else if (t < 0.78) {
      // Diving meteor slash slams rival into ground!
      const k = cameraEase("punch_in", seg(t, 0.56, 0.78));
      hero.x = lerp(0.54, 0.66, k);
      hero.y = lerp(-185, -18, k);
      hero.torsoTwist = 30;
      hero.weaponSwing = 1;
      enemy.y = lerp(-165, 0, Math.min(1, k * 1.35));
      enemy.x = lerp(0.76, 0.84, k);
      enemy.rotDeg = lerp(-52, 22, k);
      enemy.hitFlash = k > 0.4 ? 1 : 0;
      cam.y = lerp(-85, 16, k);
      cam.scale = 1.34;
      cam.shake = k > 0.45 ? (1 - k) * 26 : 0;
      cam.flash = k > 0.45 && k < 0.62 ? 0.8 : 0;
      fx.slashActive = 1;
      fx.slashAngle = 0.75;
      fx.impactBurst = k > 0.4 ? 1 - (k - 0.4) * 1.5 : 0;
      fx.vulnerableLock = k > 0.55 ? 1 : 0;
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.78, 1));
      hero.x = lerp(0.66, 0.24, k);
      hero.y = -Math.sin(k * Math.PI) * 48;
      enemy.x = lethal ? lerp(0.84, 0.96, k) : lerp(0.84, 0.76, k);
      enemy.rotDeg = lethal ? lerp(22, 56, k) : lerp(22, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.9 : 1;
      fx.vulnerableLock = lethal ? 0 : 1 - k * 0.3;
      cam.scale = lerp(1.34, 1.04, k);
      cam.x = lerp(38, 0, k);
      cam.y = lerp(16, 0, k);
    }
  }
  // ── 10. SPIRIT AWAKEN (2.0s): Golden-Jade Qi Column Eruption + Weapon Ignition ──
  else if (action === "awaken") {
    const kIn = smooth(seg(t, 0, 0.32));
    const kPeak = Math.sin(seg(t, 0.22, 0.88) * Math.PI);
    const kOut = smooth(seg(t, 0.78, 1));
    hero.y = -24 * kPeak;
    hero.aura = Math.min(1, kIn + kPeak * 0.6) * (1 - kOut * 0.5);
    hero.charged = t > 0.35 ? 1 : 0;
    hero.crouch = 0.22 * (1 - kPeak) * kIn;
    enemy.x = 0.76 + 0.04 * kPeak;
    fx.qiPillar = kPeak;
    cam.scale = lerp(1.04, 1.36, kIn * (1 - kOut));
    cam.x = -76 * kIn * (1 - kOut);
    cam.shake = kPeak > 0.5 ? 6 : 0;
  }
  // ── 11. GUARD-BREAK CRUSHER (2.7s): Crimson Charge -> Overhead Slam -> 14-Shard Shield Shatter! ──
  else if (action === "breaker") {
    if (t < 0.30) {
      const k = smooth(seg(t, 0, 0.30));
      hero.crouch = 0.32 * k;
      hero.torsoTwist = -24 * k;
      hero.aura = k;
      cam.scale = lerp(1.04, 1.28, k);
      cam.x = -48 * k;
      cam.rotDeg = -5 * k;
    } else if (t < 0.54) {
      const k = cameraEase("whip", seg(t, 0.30, 0.54));
      hero.x = lerp(0.24, 0.62, k);
      hero.y = -Math.sin(k * Math.PI) * 110;
      hero.torsoTwist = lerp(-24, 32, k);
      hero.weaponSwing = 1;
      hero.ghosts = [{ x: hero.x - 0.12, y: hero.y + 18, alpha: 0.5 }];
      cam.x = lerp(-48, 60, k);
      cam.rotDeg = lerp(-5, 5, k);
      fx.speedLines = 1;
    } else if (t < 0.78) {
      const k = seg(t, 0.54, 0.78);
      hero.x = 0.64;
      hero.crouch = 0.22 * (1 - k);
      hero.torsoTwist = 26;
      enemy.x = lerp(0.76, 0.90, cameraEase("punch_in", k));
      enemy.rotDeg = lerp(0, 32, k);
      enemy.hitFlash = k < 0.55 ? 1 : 0;
      cam.scale = 1.42;
      cam.x = 76;
      cam.shake = (1 - k) * 32;
      cam.flash = k < 0.24 ? 0.95 : 0;
      fx.sakugaBw = guardBroken && k < 0.16;
      fx.shieldShatter = guardBroken ? k : k * 0.45;
      fx.impactBurst = 1.3 * (1 - k * 0.7);
      fx.slashActive = 1 - k * 0.6;
      fx.slashAngle = 1.25; // Vertical crushing cleave!
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.78, 1));
      hero.x = lerp(0.64, 0.24, k);
      enemy.x = lethal ? lerp(0.90, 1.0, k) : lerp(0.90, 0.76, k);
      enemy.rotDeg = lethal ? lerp(32, 62, k) : lerp(32, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.9 : 1;
      cam.scale = lerp(1.42, 1.04, k);
      cam.x = lerp(76, 0, k);
      cam.rotDeg = lerp(5, 0, k);
    }
  }
  // ── 12. PHANTOM MIRAGE STEP (2.4s): 3 Violet Decoys -> Rival Whiffs Decoy -> Back-Cut Bleed! ──
  else if (action === "mirage") {
    if (t < 0.26) {
      // Split into 3 translucent violet phantom clones
      const k = smooth(seg(t, 0, 0.26));
      hero.alpha = lerp(1, 0.35, k);
      hero.ghosts = [
        { x: 0.24 - 0.08 * k, alpha: 0.65 * k },
        { x: 0.24 + 0.09 * k, alpha: 0.65 * k },
        { x: 0.24 + 0.18 * k, alpha: 0.45 * k },
      ];
      cam.scale = lerp(1.04, 1.18, k);
    } else if (t < 0.54) {
      // Rival lunges through the front decoy -> POP! Petal/Smoke burst!
      const k = cameraEase("whip", seg(t, 0.26, 0.54));
      enemy.x = lerp(0.76, 0.36, k);
      enemy.torsoTwist = 24;
      hero.alpha = 0.15;
      hero.x = lerp(0.24, 0.84, k); // Real hero blinks behind rival!
      fx.decoyBurst = k > 0.45 ? (k - 0.45) * 1.8 : 0;
      fx.impactX = 0.30;
      cam.x = lerp(0, -30, k);
    } else if (t < 0.78) {
      // Real hero strikes rival from behind with razor crimson back-cut!
      const k = seg(t, 0.54, 0.78);
      hero.alpha = 1;
      hero.x = lerp(0.84, 0.58, Math.min(1, k * 2));
      hero.torsoTwist = 28;
      hero.weaponSwing = 1;
      hero.ghosts = [{ x: 0.82, alpha: 0.48 * (1 - k) }, { x: 0.72, alpha: 0.32 * (1 - k) }];
      enemy.x = lerp(0.38, 0.74, k);
      enemy.rotDeg = lerp(0, -18, k);
      enemy.hitFlash = k < 0.5 ? 1 : 0;
      cam.x = 34;
      cam.scale = 1.28;
      cam.shake = (1 - k) * 18;
      fx.slashActive = 1 - k * 0.6;
      fx.slashAngle = -0.3;
      fx.impactBurst = 1 - k;
      fx.impactX = 0.58;
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.78, 1));
      hero.x = lerp(0.58, 0.24, k);
      enemy.x = lethal ? lerp(0.74, 0.96, k) : lerp(0.74, 0.76, k);
      enemy.rotDeg = lethal ? lerp(-18, 54, k) : lerp(-18, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.9 : 1;
      cam.scale = lerp(1.28, 1.04, k);
      cam.x = lerp(34, 0, k);
    }
  }

  // ── RIVAL COUNTER / RIVAL SPECIAL OVERLAY PHASE (C⁰ continuous handoff from hero phase!) ──
  if (counterActive && counterElapsedMs >= 0) {
    const csb = storyboardFor(counterSpecial ? "counter-special" : "counter");
    const ct = clamp01(counterElapsedMs / Math.max(1, csb.durationMs));
    // Capture exact handoff pose at replyAtMs so Hero & Enemy ease smoothly back to base stance with ZERO teleport!
    const hx0 = hero.x, hy0 = hero.y, hRot0 = hero.rotDeg;
    const ex0 = enemy.x, ey0 = enemy.y, eRot0 = enemy.rotDeg;
    const resetK = smooth(seg(ct, 0, counterSpecial ? 0.10 : 0.16));

    hero.x = lerp(hx0, 0.24, resetK);
    hero.y = lerp(hy0, 0, resetK);
    hero.rotDeg = lerp(hRot0, 0, resetK);
    hero.alpha = 1;
    hero.ghosts = [];
    enemy.x = lerp(ex0, 0.76, resetK);
    enemy.y = lerp(ey0, 0, resetK);
    enemy.rotDeg = lerp(eRot0, 0, resetK);
    enemy.alpha = 1;
    enemy.ghosts = [];
    fx.cutinAlpha = 0; fx.slashActive = 0; fx.impactBurst = 0; fx.qiPillar = 0; fx.teaMist = 0;
    fx.sakugaBw = false; fx.shieldShatter = 0; fx.decoyBurst = 0;

    if (counterSpecial && ct < 0.38) {
      const k = smooth(seg(ct, 0.08, 0.38));
      enemy.aura = k;
      enemy.crouch = 0.22 * k;
      cam.scale = lerp(1.04, 1.5, k);
      cam.x = 105 * k;
      cam.rotDeg = 4.5 * k;
      fx.cutinAlpha = Math.sin(seg(ct, 0.08, 0.36) * Math.PI);
      fx.cutinSide = -1;
      fx.speedLines = 0.85 * k;
    } else if (ct >= (counterSpecial ? 0.38 : 0.16)) {
      const dashStart = counterSpecial ? 0.38 : 0.16;
      const impactStart = counterSpecial ? 0.56 : 0.44;
      const settleStart = counterSpecial ? 0.78 : 0.74;
      if (ct < impactStart) {
        const k = cameraEase("whip", seg(ct, dashStart, impactStart));
        enemy.x = lerp(0.76, 0.38, k);
        enemy.torsoTwist = 26 * k;
        enemy.weaponSwing = k;
        enemy.ghosts = [{ x: enemy.x + 0.12, alpha: 0.48 }, { x: enemy.x + 0.22, alpha: 0.25 }];
        cam.x = lerp(counterSpecial ? 105 : 20, -48, k);
        cam.scale = 1.24;
        fx.speedLines = 1;
        fx.slashActive = k;
        fx.slashAngle = 0.35;
      } else if (ct < settleStart) {
        const k = seg(ct, impactStart, settleStart);
        enemy.x = 0.38;
        const blocked = action === "guard" || action === "parry";
        hero.x = blocked ? 0.22 : lerp(0.24, 0.16, k);
        hero.rotDeg = blocked ? -4 : lerp(0, -18, k);
        hero.shield = blocked ? 1 : 0;
        hero.hitFlash = !blocked && k < 0.45 ? 1 : 0;
        cam.scale = counterSpecial ? 1.38 : 1.22;
        cam.x = -56;
        cam.shake = (1 - k) * (counterSpecial ? 24 : 14);
        cam.flash = k < 0.2 ? 0.7 : 0;
        fx.impactBurst = 1 - k;
        fx.impactX = 0.26;
        fx.impactY = 0.48;
        fx.slashActive = 1 - k;
        fx.slashAngle = 0.35;
      } else {
        const k = cameraEase("recoil_settle", seg(ct, settleStart, 1));
        enemy.x = lerp(0.38, 0.76, k);
        hero.x = lerp(0.18, 0.24, k);
        hero.rotDeg = lerp(-12, 0, k);
        cam.scale = lerp(1.24, 1.04, k);
        cam.x = lerp(-56, 0, k);
        cam.rotDeg = 0;
      }
    }
  }

  return { t, cam, hero, enemy, fx, hitLanded };
}

/**
 * Pure deterministic 10 FPS (5 frames per 0.5s) combat action frame selector.
 * Maps live combat pose & elapsed time onto the 5 horizontal strip poses:
 *   0 = Combat Guard, 1 = Windup Coil, 2 = Forward Lunge Stride,
 *   3 = Full Power Weapon Slash, 4 = Follow-Through Flourish.
 */
export function selectCombatStripFrame(pose = {}, timeS = 0, { frameCount = 5, fps = 10, active = false } = {}) {
  const count = Math.max(1, frameCount | 0);
  const swing = pose.weaponSwing || 0;
  const crouch = pose.crouch || 0;
  const twist = Math.abs(pose.torsoTwist || 0);
  const step = Math.floor(Math.max(0, timeS) * fps);

  // Active attack / combo / dash: full 10 FPS (5 frames per 0.5s) weapon + hand + leg cycle!
  if (active || swing > 0.08 || twist > 16 || (pose.ghosts && pose.ghosts.length > 0)) {
    if (swing > 0.85) return Math.min(count - 1, 3 + (step % 2)); // Rapid slash/flourish peak at 10 FPS
    return step % count;
  }
  // Windup crouch coil before lunge
  if (crouch > 0.14) {
    return step % 2 === 0 ? 1 : Math.min(count - 1, 2);
  }
  // Charged / heavy telegraph idle: dynamic martial ready bounce at 5 FPS
  if ((pose.charged || 0) > 0 || (pose.aura || 0) > 0.55) {
    const readySeq = [0, 1, 0, 2, 1];
    return readySeq[step % readySeq.length] % count;
  }
  // Calm combat guard stance (subtle 2-frame weapon poise breathe)
  return Math.floor(Math.max(0, timeS) * 2.5) % 2 === 0 ? 0 : Math.min(count - 1, 0);
}

/**
 * Draws a single articulated anime fighter onto a 2D Canvas context:
 *  - When a 5-frame combat action strip (`stripFrames`) is available, plays genuine
 *    multi-pose weapon/hand/leg frames at 10 FPS (5 sprites per 0.5s)!
 *  - For characters without a bespoke strip yet, drives 10 FPS stepped sakuga motion
 *    with animated swinging elemental weapon arc + dynamic footstep dust so EVERY
 *    character in the 53-character roster moves dynamically with ZERO seam tearing!
 */
export function drawArticulatedFighter(ctx, sprite, pose, {
  cx, footY, heightPx, faceSign = 1, color = "#7cf5e2",
  timeS = 0, stance = "jade", isGhost = false, intentAura = null,
  stripFrames = null, activeCombat = false,
} = {}) {
  const hasStrip = Array.isArray(stripFrames) && stripFrames.length >= 2;
  const frameIdx = hasStrip
    ? selectCombatStripFrame(pose, timeS, { frameCount: stripFrames.length, fps: 10, active: activeCombat })
    : (Math.floor(Math.max(0, timeS) * 10) % 5);
  const activeSprite = hasStrip ? (stripFrames[frameIdx] || sprite) : sprite;
  if (!ctx || !activeSprite) return;
  const sw = activeSprite.width || activeSprite.naturalWidth || 1;
  const sh = activeSprite.height || activeSprite.naturalHeight || 1;
  if (sw < 2 || sh < 2) return;
  const aspect = sw / sh;
  // Scale strip frames by `scaleBoost` so overhead weapons/slash arcs extend upward without shrinking the fighter's standing body!
  const boost = hasStrip ? (stripFrames.scaleBoost || 1) : 1;
  const dh = heightPx * boost;
  const dw = dh * aspect;

  const breath = Math.sin(timeS * 2.9 + (faceSign < 0 ? 1.4 : 0));
  const sway = Math.sin(timeS * 4.2 + (faceSign < 0 ? 0.7 : 0));
  const crouchPx = (pose.crouch || 0) * dh * 0.16;
  const torsoAngle = ((pose.torsoTwist || 0) * Math.PI) / 180 + breath * 0.018;
  const headAngle = ((pose.headTilt || 0) * Math.PI) / 180 - torsoAngle * 0.35 + sway * 0.02;
  const rootRot = ((pose.rotDeg || 0) * Math.PI) / 180;
  // 10 FPS stepped micro-kinetic cadence (5 poses / 0.5s) enhances hand/weapon/leg drive even without a strip!
  const stepPhases = [0, -0.55, 0.35, 1.0, 0.45];
  const stepPulse = (!hasStrip && (activeCombat || (pose.weaponSwing || 0) > 0.08)) ? stepPhases[frameIdx % 5] : 0;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, pose.alpha ?? 1));

  // 1. Dynamic contact shadow on arena floor (scales down when airborne)
  if (!isGhost) {
    const airFactor = Math.max(0.35, 1 + (pose.y || 0) / 260);
    ctx.save();
    ctx.fillStyle = "rgba(4, 12, 12, 0.56)";
    ctx.beginPath();
    ctx.ellipse(cx, footY + 4, dw * 0.34 * airFactor, dh * 0.05 * airFactor, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Stance / Action Qi Aura behind fighter
  if (!isGhost && (pose.aura > 0.05 || stance === "gale" || stance === "mirror" || intentAura)) {
    const auraColor = intentAura === "heavy" ? "#ff684a"
      : intentAura === "special" ? "#d675ff"
      : intentAura === "guard" ? "#6ec8ff"
      : stance === "gale" ? "#56f0ff"
      : stance === "mirror" ? "#c2dcff"
      : color;
    const strength = Math.max(pose.aura || 0, intentAura ? 0.55 : 0.25);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const grad = ctx.createRadialGradient(cx, footY - dh * 0.45 + (pose.y || 0), dh * 0.08, cx, footY - dh * 0.45 + (pose.y || 0), dh * 0.58);
    grad.addColorStop(0, `${auraColor}66`);
    grad.addColorStop(0.6, `${auraColor}22`);
    grad.addColorStop(1, "transparent");
    ctx.globalAlpha = strength * 0.8;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, footY - dh * 0.45 + (pose.y || 0), dh * 0.58, 0, Math.PI * 2);
    ctx.fill();

    // Ground Qi ring for Jade / Awaken / Heavy intent
    ctx.strokeStyle = auraColor;
    ctx.lineWidth = 2.5 + strength * 2;
    ctx.globalAlpha = strength * 0.72;
    ctx.beginPath();
    ctx.ellipse(cx, footY - 2, dw * (0.42 + Math.sin(timeS * 5) * 0.04), dh * 0.065, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Mirror stance orbiting shards / Gale wind rings
    if (stance === "mirror") {
      for (let i = 0; i < 4; i++) {
        const a = timeS * 2.4 + (i * Math.PI) / 2;
        const ox = cx + Math.cos(a) * dw * 0.46;
        const oy = footY - dh * 0.48 + Math.sin(a) * dh * 0.14;
        ctx.fillStyle = "#e8f6ff";
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.moveTo(ox, oy - 7); ctx.lineTo(ox + 5, oy); ctx.lineTo(ox, oy + 7); ctx.lineTo(ox - 5, oy);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
  }

  // 3. Draw whole-sprite (or 10 FPS 5-frame combat strip pose!) with continuous C¹ squash-stretch + shear (ZERO seam tearing!)
  const stepHop = Math.abs(stepPulse) * dh * 0.035;
  ctx.translate(cx, footY + (pose.y || 0) - stepHop);
  ctx.rotate(rootRot);
  ctx.scale(faceSign, 1);

  if (isGhost) {
    ctx.filter = `brightness(1.45) saturate(1.9) drop-shadow(0 0 12px ${color})`;
  } else if (pose.hitFlash > 0) {
    ctx.filter = `brightness(2.8) contrast(1.4) drop-shadow(6px 0 #ff4d6d) drop-shadow(-6px 0 #4dd8ff)`;
  } else if (pose.charged > 0 || pose.aura > 0.6) {
    ctx.filter = `brightness(1.22) drop-shadow(0 0 16px ${color})`;
  } else {
    ctx.filter = `drop-shadow(0 8px 12px rgba(0,0,0,0.65))`;
  }

  const crouch = pose.crouch || 0;
  const twist = (pose.torsoTwist || 0) + stepPulse * 14;
  // When playing genuine 5-frame combat strip, keep deformation subtle so hand-drawn limb poses shine cleanly!
  const deformMul = hasStrip ? 0.35 : 1.0;
  const breathSy = 1 + breath * 0.022 - crouch * 0.15 * deformMul;
  const breathSx = 1 - breath * 0.012 + crouch * 0.11 * deformMul;
  const tiltRad = ((twist * 0.42 * deformMul) * Math.PI) / 180 + sway * 0.014;
  const shearX = Math.max(-0.26, Math.min(0.26, -twist * 0.0065 * deformMul));

  ctx.save();
  ctx.rotate(tiltRad);
  ctx.transform(breathSx, 0, shearX, breathSy, 0, 0);
  ctx.drawImage(activeSprite, -dw * 0.5, -dh, dw, dh);
  ctx.restore();

  // 4. 10 FPS Active Weapon Glow Arc + Dynamic Footstep Dust during strike swings!
  if (!isGhost && (pose.weaponSwing || 0) > 0.05) {
    ctx.save();
    ctx.filter = "none";
    ctx.globalCompositeOperation = "lighter";
    const swingSweep = (frameIdx % 5) * 0.24 - 0.35;
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 22;
    ctx.lineWidth = (hasStrip ? 8 : 13) * pose.weaponSwing;
    ctx.globalAlpha = (hasStrip ? 0.65 : 0.9) * pose.weaponSwing;
    ctx.beginPath();
    ctx.arc(dw * 0.22, -dh * 0.52, dh * 0.48, -Math.PI * 0.72 + swingSweep, Math.PI * 0.28 + swingSweep);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4 * pose.weaponSwing;
    ctx.beginPath();
    ctx.arc(dw * 0.22, -dh * 0.52, dh * 0.48, -Math.PI * 0.65 + swingSweep, Math.PI * 0.22 + swingSweep);
    ctx.stroke();
    // Footstep kick-off burst dust synced to 10 FPS leg stride!
    ctx.fillStyle = "#fff4d6";
    ctx.globalAlpha = 0.42 * pose.weaponSwing;
    for (let d = 0; d < 3; d++) {
      const dx = -dw * (0.16 + d * 0.11) - (frameIdx % 5) * 6;
      const dy = -4 - d * 5;
      ctx.beginPath();
      ctx.arc(dx, dy, 6 + d * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 5. Hexagonal Guard/Parry Qi Shield in front of fighter
  if (!isGhost && (pose.shield || 0) > 0.05) {
    ctx.save();
    ctx.filter = "none";
    ctx.globalCompositeOperation = "lighter";
    const sx = dw * 0.42;
    const sy = -dh * 0.52;
    const sr = dh * 0.34;
    ctx.globalAlpha = 0.75 * pose.shield;
    ctx.strokeStyle = "#9ef5ff";
    ctx.fillStyle = "rgba(120, 235, 255, 0.18)";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const px = sx + Math.cos(a) * sr * 0.65;
      const py = sy + Math.sin(a) * sr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/** Draw per-act ambient anime particles (bamboo leaves, petals, imperial embers). */
export function drawAmbientActParticles(ctx, w, h, actId, timeS) {
  if (!ctx) return;
  const palette = actId === "bamboo-crossing" || actId === "jade-gate"
    ? { color: "#8ee6b4", alt: "#d7ffe6", count: 16, shape: "leaf" }
    : actId === "mount-canglan"
    ? { color: "#ffd7a0", alt: "#ffffff", count: 16, shape: "petal" }
    : actId === "meridian-citadel"
    ? { color: "#ff7252", alt: "#ffd178", count: 18, shape: "ember" }
    : { color: "#ffb8dc", alt: "#ffe596", count: 18, shape: "petal" };

  ctx.save();
  for (let i = 0; i < palette.count; i++) {
    const seed = i * 97.31;
    const speedX = palette.shape === "ember" ? 18 : -48 - (i % 4) * 14;
    const speedY = palette.shape === "ember" ? -34 - (i % 3) * 14 : 26 + (i % 4) * 10;
    const px = ((seed * 19 + timeS * speedX) % (w + 80) + (w + 80)) % (w + 80) - 40;
    const py = ((seed * 13 + timeS * speedY) % (h + 60) + (h + 60)) % (h + 60) - 30;
    const rot = timeS * (1.2 + (i % 3) * 0.5) + seed;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    ctx.globalAlpha = 0.42 + (i % 3) * 0.14;
    ctx.fillStyle = i % 2 === 0 ? palette.color : palette.alt;
    if (palette.shape === "ember") {
      ctx.beginPath(); ctx.arc(0, 0, 2.5 + (i % 3), 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath();
      ctx.ellipse(0, 0, 8 + (i % 4) * 2, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Paint special Cinema FX (slashes, starbursts, shield shatter, decoy petals, Qi pillar, Vulnerable reticle, B&W sakuga). */
export function drawCinemaFxLayer(ctx, w, h, state, color, rivalColor, timeS) {
  if (!ctx || !state) return;
  const { fx, cam, hero, enemy } = state;

  ctx.save();
  // B&W Sakuga Impact Frame flash for Ultimate / Signature / Guard-Break!
  if (fx.sakugaBw) {
    ctx.fillStyle = "rgba(10, 12, 16, 0.78)";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 6;
    const cx = w * fx.impactX, cy = h * fx.impactY;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60);
      ctx.lineTo(cx + Math.cos(a) * w * 0.85, cy + Math.sin(a) * w * 0.85);
      ctx.stroke();
    }
  }

  ctx.globalCompositeOperation = "lighter";

  // High-speed anime streaks
  if (fx.speedLines > 0.05) {
    ctx.strokeStyle = "#ffffff";
    ctx.globalAlpha = 0.34 * fx.speedLines;
    for (let i = 0; i < 12; i++) {
      const y = ((i * 67 + timeS * 120) % h);
      const x0 = ((i * 211 - timeS * 1400) % w + w) % w;
      ctx.lineWidth = i % 3 === 0 ? 3.5 : 1.8;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + 260, y); ctx.stroke();
    }
  }

  // Spirit Awaken / Ultimate rising Qi Pillar
  if (fx.qiPillar > 0.05) {
    const px = w * hero.x;
    const pw = 190 * fx.qiPillar;
    const grad = ctx.createLinearGradient(px - pw, 0, px + pw, 0);
    grad.addColorStop(0, "transparent");
    grad.addColorStop(0.3, `${color}66`);
    grad.addColorStop(0.5, "#fff8d6cc");
    grad.addColorStop(0.7, `${color}66`);
    grad.addColorStop(1, "transparent");
    ctx.globalAlpha = 0.85 * fx.qiPillar;
    ctx.fillStyle = grad;
    ctx.fillRect(px - pw, 0, pw * 2, h);
  }

  // Healing Tea emerald petals & warm mist
  if (fx.teaMist > 0.05) {
    const px = w * hero.x;
    const py = h * 0.56;
    ctx.globalAlpha = 0.7 * fx.teaMist;
    for (let i = 0; i < 14; i++) {
      const a = timeS * 2.5 + i * 0.45;
      const rx = px + Math.cos(a) * (70 + (i % 3) * 32);
      const ry = py + Math.sin(a) * 45 - ((timeS * 80 + i * 24) % 180);
      ctx.fillStyle = i % 2 === 0 ? "#8ef5c8" : "#fff2b2";
      ctx.beginPath(); ctx.ellipse(rx, ry, 7, 3.5, a, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Razor diagonal Slash Beams
  if (fx.slashActive > 0.05) {
    const cx = w * fx.impactX;
    const cy = h * fx.impactY;
    const len = w * 0.46;
    const dx = Math.cos(fx.slashAngle) * len;
    const dy = Math.sin(fx.slashAngle) * len;
    ctx.strokeStyle = fx.cutinSide < 0 ? rivalColor : color;
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 28;
    ctx.lineWidth = 22 * fx.slashActive;
    ctx.globalAlpha = 0.82 * fx.slashActive;
    ctx.beginPath(); ctx.moveTo(cx - dx, cy - dy); ctx.lineTo(cx + dx, cy + dy); ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 7 * fx.slashActive;
    ctx.globalAlpha = fx.slashActive;
    ctx.beginPath(); ctx.moveTo(cx - dx * 0.9, cy - dy * 0.9); ctx.lineTo(cx + dx * 0.9, cy + dy * 0.9); ctx.stroke();
  }

  // Just-Parry Star Spark!
  if (fx.parryStar > 0.05) {
    const cx = w * fx.impactX, cy = h * fx.impactY;
    ctx.globalAlpha = fx.parryStar;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + timeS * 3;
      const r = (i % 2 === 0 ? 150 : 72) * fx.parryStar;
      ctx.fillStyle = i % 2 === 0 ? "#ffffff" : "#8ef5ff";
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.lineTo(cx + Math.cos(a + 0.14) * 18, cy + Math.sin(a + 0.14) * 18);
      ctx.lineTo(cx + Math.cos(a - 0.14) * 18, cy + Math.sin(a - 0.14) * 18);
      ctx.closePath(); ctx.fill();
    }
  }

  // Guard-Break 14-Shard Shield Shatter Explosion!
  if (fx.shieldShatter > 0.05) {
    const cx = w * enemy.x - 45;
    const cy = h * 0.48;
    const p = fx.shieldShatter;
    ctx.globalAlpha = Math.max(0, 1 - p * 0.9);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.2;
      const dist = 35 + p * (220 + (i % 3) * 75);
      const sx = cx + Math.cos(a) * dist;
      const sy = cy + Math.sin(a) * dist + p * p * 85;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(a + p * 6);
      ctx.fillStyle = i % 2 === 0 ? "#ff8b66" : "#a8f0ff";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -16); ctx.lineTo(14, 4); ctx.lineTo(-10, 14);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  // Phantom Mirage Decoy Burst (violet smoke + sakura petals)
  if (fx.decoyBurst > 0.05) {
    const cx = w * 0.30, cy = h * 0.52;
    const p = Math.min(1, fx.decoyBurst);
    ctx.globalAlpha = Math.max(0, 1 - p);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const dist = 20 + p * 170;
      ctx.fillStyle = i % 2 === 0 ? "#d2a8ff" : "#ffd6ec";
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, 11, 5, a + p * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Directional Impact Starburst & Shockwave Ring
  if (fx.impactBurst > 0.05) {
    const cx = w * fx.impactX, cy = h * fx.impactY;
    const str = Math.min(1.5, fx.impactBurst);
    ctx.strokeStyle = fx.cutinSide < 0 ? rivalColor : color;
    ctx.lineWidth = 7 * str;
    ctx.globalAlpha = Math.min(1, str * 0.85);
    ctx.beginPath();
    ctx.ellipse(cx, cy, (1.4 - str * 0.4) * 140, (1.4 - str * 0.4) * 125, fx.slashAngle, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 12; i++) {
      const a = fx.slashAngle + (i / 12) * Math.PI * 2;
      const outer = (110 + (i % 2) * 85) * str;
      ctx.fillStyle = i % 2 === 0 ? "#ffffff" : color;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.lineTo(cx + Math.cos(a + 0.08) * 20, cy + Math.sin(a + 0.08) * 20);
      ctx.lineTo(cx + Math.cos(a - 0.08) * 20, cy + Math.sin(a - 0.08) * 20);
      ctx.closePath(); ctx.fill();
    }
  }

  // Aerial Vulnerable Target Reticle Lock on Rival!
  if (fx.vulnerableLock > 0.05) {
    const cx = w * enemy.x, cy = h * 0.48;
    ctx.globalAlpha = fx.vulnerableLock;
    ctx.strokeStyle = "#56e8ff";
    ctx.lineWidth = 4;
    const r = 68 + Math.sin(timeS * 12) * 6;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r - 18, cy); ctx.lineTo(cx - r + 14, cy);
    ctx.moveTo(cx + r - 14, cy); ctx.lineTo(cx + r + 18, cy);
    ctx.moveTo(cx, cy - r - 18); ctx.lineTo(cx, cy - r + 14);
    ctx.moveTo(cx, cy + r - 14); ctx.lineTo(cx, cy + r + 18);
    ctx.stroke();
  }

  // Screen impact white flash
  if (cam.flash > 0.02) {
    ctx.fillStyle = "#ffffff";
    ctx.globalAlpha = cam.flash * 0.65;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}
