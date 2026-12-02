/**
 * Award-Winning Fight-Anime Multi-Angle Cinema Director + Phase-Locked Sprite Engine
 * + Live Face-to-Face Card Mode Battle Stage & Ambient Act Particle Renderer.
 *
 * Key guarantees:
 *  1. ZERO GIF-looping: every standing/waiting fighter holds calm martial guard (`stripFrame = 0`)
 *     with natural subtle breathing; every combat shot drives explicit semantic keyframes
 *     (`0 Guard -> 1 Windup Coil -> 2 Lunge Stride -> 3 Full Slash + Hit-Stop -> 4 Flourish -> 0`).
 *  2. True Multi-Angle Anime Editing: special attacks span 3.2s–6.4s packed with 5–8 tight camera cuts
 *     (`wide-establish`, `close-hero-eyes`, `low-hero-up`, `split-clash`, `over-shoulder-dash`,
 *     `sky-dive`, `dutch-impact`, `zanshin-aftermath`) with foreground/background perspective scaling,
 *     diagonal split-screen eyes clash, Sumi-e B&W impact frames, hit-stop freezes & delayed zanshin cuts!
 */
import { cameraEase } from "../platform/motion-kit-runtime.js";

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * clamp01(t);
const smooth = (t) => { const c = clamp01(t); return c * c * (3 - 2 * c); };
const seg = (t, a, b) => clamp01((t - a) / Math.max(0.0001, b - a));
/** Brief crisp anime editorial flash right at a hard camera cut boundary `edge`. */
const cutPulse = (t, edges, width = 0.016) => {
  let peak = 0;
  for (const e of edges) {
    const d = t - e;
    if (d >= 0 && d < width) {
      const p = 1 - d / width;
      if (p > peak) peak = p;
    }
  }
  return peak * 0.45;
};

/**
 * Compact, high-density multi-cut Cinema Storyboard timings (1.4s–6.4s).
 * Normal strikes stay snappy (1.65s); special attacks pack 5–8 crisp camera angle cuts (3.2s–6.4s).
 */
export const CINEMA_STORYBOARDS = Object.freeze({
  guard:             { durationMs: 1400, cutin: false, letterbox: 9,  slashes: 0, cuts: 2, style: "guard" },
  attack:            { durationMs: 1650, cutin: false, letterbox: 10, slashes: 1, cuts: 4, style: "strike" },
  tea:               { durationMs: 1800, cutin: false, letterbox: 9,  slashes: 0, cuts: 2, style: "tea" },
  assist:            { durationMs: 2000, cutin: true,  letterbox: 12, slashes: 1, cuts: 4, style: "assist" },
  awaken:            { durationMs: 2600, cutin: true,  letterbox: 13, slashes: 0, cuts: 4, style: "awaken" },
  burst:             { durationMs: 3200, cutin: false, letterbox: 13, slashes: 3, cuts: 5, style: "burst" },
  parry:             { durationMs: 3400, cutin: false, letterbox: 14, slashes: 1, cuts: 5, style: "parry" },
  mirage:            { durationMs: 3400, cutin: false, letterbox: 14, slashes: 2, cuts: 5, style: "mirage" },
  breaker:           { durationMs: 3600, cutin: true,  letterbox: 15, slashes: 1, cuts: 5, style: "breaker" },
  aerial:            { durationMs: 3800, cutin: false, letterbox: 15, slashes: 3, cuts: 6, style: "aerial" },
  technique:         { durationMs: 4000, cutin: true,  letterbox: 15, slashes: 2, cuts: 6, style: "technique" },
  signature:         { durationMs: 5000, cutin: true,  letterbox: 16, slashes: 3, cuts: 7, style: "signature" },
  ultimate:          { durationMs: 6400, cutin: true,  letterbox: 17, slashes: 5, cuts: 8, style: "ultimate" },
  counter:           { durationMs: 1650, cutin: false, letterbox: 10, slashes: 1, cuts: 3, style: "counter" },
  "counter-special": { durationMs: 4000, cutin: true,  letterbox: 15, slashes: 2, cuts: 6, style: "counter-special" },
});

export function storyboardFor(action) {
  return CINEMA_STORYBOARDS[action] || CINEMA_STORYBOARDS.attack;
}

function basePose(x) {
  return {
    x, y: 0, rotDeg: 0, crouch: 0, torsoTwist: 0, headTilt: 0,
    weaponSwing: 0, alpha: 1, hitFlash: 0, aura: 0, shield: 0,
    charged: 0, ghosts: [], stripFrame: 0, scaleMul: 1,
  };
}

/**
 * Pure deterministic 60fps Multi-Angle Fight-Anime Cinema State Evaluator.
 * Every beat locks BOTH fighters onto exact semantic poses (`stripFrame` 0..4, NEVER GIF-looping!)
 * and shifts camera lens angle (`cam.angle`), horizon, perspective depth (`heroScale`/`enemyScale`),
 * split-screen eyes clash, Sumi-e B&W impact frames, hit-stop freeze, and delayed zanshin cuts.
 */
export function evaluateCinemaState(action, elapsedMs, result = {}, { counterActive = false, counterElapsedMs = 0, counterSpecial = false, replyAtMs = null, heroMotionGroup = "combat" } = {}) {
  const sb = storyboardFor(action);
  const heroElapsed = counterActive && Number.isFinite(replyAtMs) ? Math.min(elapsedMs, replyAtMs) : elapsedMs;
  const t = clamp01(heroElapsed / Math.max(1, sb.durationMs));
  const hasDefenseStrip = heroMotionGroup === "defense";
  const hasSignatureStrip = heroMotionGroup === "signature";
  const hasAerialStrip = heroMotionGroup === "aerial";
  const hasUltimateStrip = heroMotionGroup === "ultimate";
  const cam = {
    x: 0, y: 0, scale: 1.04, rotDeg: 0,
    invert: false, flash: 0, shake: 0,
    angle: "wide-establish",
    bgMood: "normal",
    heroScale: 1,
    enemyScale: 1,
    cutFlash: 0,
    footYRatio: 0.83,
  };
  const hero = basePose(0.24);
  const enemy = basePose(0.76);
  const fx = {
    style: sb.style,
    letterbox: sb.letterbox,
    cutinAlpha: 0,
    cutinSide: 1,
    splitClash: 0,
    delayedSlash: 0,
    craterRing: 0,
    windRings: 0,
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

  // ── 1. STRIKE / ASSIST (1.65s / 2.0s): Coil -> Over-Shoulder Dash -> Dutch Impact Hit-Stop -> Flourish Settle ──
  if (action === "attack" || action === "assist") {
    const isAssist = action === "assist";
    cam.cutFlash = cutPulse(t, isAssist ? [0.22, 0.44, 0.72] : [0.20, 0.44, 0.72]);
    if (t < 0.20) {
      const k = smooth(seg(t, 0, 0.20));
      cam.angle = isAssist ? "close-hero-eyes" : "wide-establish";
      cam.bgMood = isAssist ? "dramatic-dark" : "normal";
      hero.stripFrame = 1; // Coiled windup held cleanly (no loop!)
      hero.crouch = k * 0.20;
      hero.torsoTwist = -14 * k;
      hero.x = lerp(0.24, 0.19, k);
      cam.scale = lerp(1.04, 1.16, k);
      cam.x = -28 * k;
      cam.rotDeg = -2 * k;
      if (isAssist) fx.cutinAlpha = Math.sin(k * Math.PI);
    } else if (t < 0.44) {
      const k = cameraEase("whip", seg(t, 0.20, 0.44));
      cam.angle = "over-shoulder-dash";
      cam.bgMood = "dramatic-dark";
      cam.heroScale = lerp(1.16, 1.04, k);
      cam.enemyScale = 0.94;
      hero.stripFrame = 2; // Lunge stride
      hero.x = lerp(0.19, 0.62, k);
      hero.torsoTwist = lerp(-14, 20, k);
      hero.weaponSwing = k * 0.65;
      hero.ghosts = [{ x: hero.x - 0.1, alpha: 0.42 }, { x: hero.x - 0.18, alpha: 0.22 }];
      cam.x = lerp(-24, 48, k);
      cam.scale = lerp(1.14, 1.24, k);
      cam.rotDeg = lerp(-2, 3.5, k);
      fx.speedLines = 0.85;
      fx.slashActive = k * 0.7;
      fx.slashAngle = -0.3;
    } else if (t < 0.72) {
      const k = seg(t, 0.44, 0.72);
      cam.angle = "dutch-impact";
      cam.bgMood = k < 0.22 ? "sumi-bw" : "dramatic-dark";
      hero.stripFrame = 3; // Held cleanly on Full Slash during anime hit-stop!
      hero.x = 0.62;
      hero.torsoTwist = lerp(22, 12, k);
      hero.weaponSwing = 1 - k * 0.4;
      enemy.stripFrame = 0;
      enemy.x = lerp(0.76, 0.84, cameraEase("punch_in", k));
      enemy.rotDeg = lerp(0, 16, k);
      enemy.torsoTwist = -22 * (1 - k * 0.4);
      enemy.hitFlash = k < 0.35 ? 1 : 0;
      cam.scale = 1.32;
      cam.x = 58;
      cam.rotDeg = 6.5;
      cam.shake = (1 - k) * 16;
      cam.flash = k < 0.22 ? (1 - k * 4.5) * 0.75 : 0;
      fx.sakugaBw = isAssist && k < 0.15;
      fx.impactBurst = 1 - k;
      fx.slashActive = 1 - k * 0.7;
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.72, 1));
      cam.angle = "wide-establish";
      cam.bgMood = "normal";
      hero.stripFrame = k < 0.62 ? 4 : 0; // Follow-through flourish -> poised guard!
      hero.x = lerp(0.62, 0.24, k);
      hero.y = -Math.sin(k * Math.PI) * 32;
      enemy.x = lethal ? lerp(0.84, 0.94, k) : lerp(0.84, 0.76, k);
      enemy.rotDeg = lethal ? lerp(16, 48, k) : lerp(16, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.85 : 1;
      cam.scale = lerp(1.26, 1.04, k);
      cam.x = lerp(52, 0, k);
      cam.rotDeg = lerp(4, 0, k);
    }
  }
  // ── 2. GUARD (1.4s): Low-Angle Heroic Barrier Brace -> Deflect Spark -> Calm Guard ──
  else if (action === "guard") {
    cam.cutFlash = cutPulse(t, [0.26, 0.78]);
    const kIn = smooth(seg(t, 0, 0.28));
    const kHold = seg(t, 0.28, 0.76);
    const kOut = smooth(seg(t, 0.76, 1));
    cam.angle = (t >= 0.26 && t < 0.78) ? "low-hero-up" : "wide-establish";
    cam.bgMood = (t >= 0.26 && t < 0.78) ? "dramatic-dark" : "normal";
    cam.heroScale = (t >= 0.26 && t < 0.78) ? 1.18 : 1;
    cam.enemyScale = (t >= 0.26 && t < 0.78) ? 0.88 : 1;
    hero.stripFrame = (hasDefenseStrip && t >= 0.28 && t < 0.76) ? 1 : 0; // Iron Guard Wall -> Active Deflect Spark on defense strip!
    hero.crouch = 0.16 * kIn * (1 - kOut);
    hero.torsoTwist = -8 * kIn * (1 - kOut);
    hero.shield = t < 0.84 ? Math.sin(clamp01(t / 0.84) * Math.PI) : 0;
    hero.aura = 0.65 * hero.shield;
    cam.scale = lerp(1.04, 1.24, kIn * (1 - kOut));
    cam.x = -54 * kIn * (1 - kOut);
    cam.rotDeg = -3.5 * kIn * (1 - kOut);
    if (t >= 0.28 && t < 0.76) {
      fx.parryStar = Math.sin(kHold * Math.PI) * 0.8;
      fx.impactX = 0.38;
    }
  }
  // ── 3. HEALING TEA (1.8s): Warm Golden-Jade Low-Angle Respite Spotlight ──
  else if (action === "tea") {
    cam.cutFlash = cutPulse(t, [0.22, 0.80]);
    const kIn = smooth(seg(t, 0, 0.26));
    const kMid = seg(t, 0.22, 0.84);
    const kOut = smooth(seg(t, 0.80, 1));
    cam.angle = (t >= 0.22 && t < 0.80) ? "low-hero-up" : "wide-establish";
    cam.heroScale = (t >= 0.22 && t < 0.80) ? 1.16 : 1;
    cam.enemyScale = (t >= 0.22 && t < 0.80) ? 0.86 : 1;
    hero.stripFrame = (hasDefenseStrip && t >= 0.22 && t < 0.80) ? 2 : 0;
    hero.crouch = 0.12 * Math.sin(t * Math.PI);
    hero.aura = Math.sin(t * Math.PI) * 0.95;
    fx.teaMist = Math.sin(kMid * Math.PI);
    cam.scale = lerp(1.04, 1.26, kIn * (1 - kOut));
    cam.x = -62 * kIn * (1 - kOut);
  }
  // ── 4. SPIRIT AWAKEN (2.6s): 4-Cut Anime Power-Up Sequence ──
  else if (action === "awaken") {
    cam.cutFlash = cutPulse(t, [0.28, 0.68, 0.84]);
    if (t < 0.28) {
      const k = smooth(seg(t, 0, 0.28));
      cam.angle = "close-hero-eyes";
      cam.bgMood = "dramatic-dark";
      hero.stripFrame = hasDefenseStrip ? 0 : 1;
      hero.aura = k * 0.7;
      hero.crouch = 0.22 * k;
      cam.scale = lerp(1.06, 1.44, k);
      cam.x = -95 * k;
      cam.rotDeg = -4 * k;
      fx.cutinAlpha = Math.sin(seg(t, 0.03, 0.27) * Math.PI);
      fx.speedLines = 0.7 * k;
    } else if (t < 0.68) {
      const k = seg(t, 0.28, 0.68);
      cam.angle = "low-hero-up";
      cam.bgMood = "dramatic-dark";
      cam.footYRatio = 0.87;
      cam.heroScale = 1.15;
      cam.enemyScale = 0.78;
      hero.stripFrame = hasDefenseStrip ? 2 : (k < 0.5 ? 1 : 4);
      hero.y = -18 * Math.sin(k * Math.PI);
      hero.aura = 1;
      hero.charged = 1;
      enemy.x = lerp(0.76, 0.82, Math.sin(k * Math.PI));
      fx.qiPillar = Math.sin(k * Math.PI);
      fx.windRings = Math.sin(k * Math.PI);
      cam.scale = lerp(1.12, 1.20, Math.sin(k * Math.PI));
      cam.x = -68;
      cam.y = -48;
      cam.rotDeg = -5.5;
      cam.shake = 7 * Math.sin(k * Math.PI);
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.68, 1));
      cam.angle = t < 0.84 ? "dutch-impact" : "wide-establish";
      cam.bgMood = t < 0.84 ? "dramatic-dark" : "normal";
      hero.stripFrame = hasDefenseStrip ? (k < 0.55 ? 2 : 0) : (k < 0.55 ? 4 : 0);
      hero.aura = 1 - k * 0.4;
      hero.charged = 1;
      fx.craterRing = t < 0.84 ? 1 - seg(t, 0.68, 0.84) : 0;
      cam.scale = lerp(1.28, 1.04, k);
      cam.x = lerp(-54, 0, k);
      cam.rotDeg = lerp(3.5, 0, k);
    }
  }
  // ── 5. TECHNIQUE (4.0s — 6 Award-Winning Anime Camera Cuts!) ──
  // Cut 1: Eye-Bar Cut-In -> Cut 2: Worm's-Eye Charge -> Cut 3: Split-Screen Eyes Clash
  // -> Cut 4: Over-Shoulder Blink Dash -> Cut 5: Dutch Sumi-e Impact + Hit-Stop -> Cut 6: Zanshin Delayed Slash
  else if (action === "technique") {
    cam.cutFlash = cutPulse(t, [0.20, 0.34, 0.46, 0.58, 0.78]);
    if (t < 0.20) {
      const k = smooth(seg(t, 0, 0.20));
      cam.angle = "close-hero-eyes";
      cam.bgMood = "dramatic-dark";
      hero.stripFrame = hasSignatureStrip ? 0 : 1;
      hero.crouch = 0.18 * k;
      hero.torsoTwist = -14 * k;
      hero.aura = k * 0.85;
      cam.scale = lerp(1.06, 1.46, k);
      cam.x = -105 * k;
      cam.y = -24 * k;
      cam.rotDeg = -4 * k;
      fx.cutinAlpha = Math.sin(seg(t, 0.02, 0.19) * Math.PI);
      fx.speedLines = 0.75 * k;
    } else if (t < 0.34) {
      const k = smooth(seg(t, 0.20, 0.34));
      cam.angle = "low-hero-up";
      cam.bgMood = "dramatic-dark";
      cam.footYRatio = 0.87;
      cam.heroScale = 1.15;
      cam.enemyScale = 0.78;
      hero.stripFrame = 1; // Coiled weapon ignition!
      hero.x = lerp(0.24, 0.20, k);
      hero.crouch = 0.20;
      hero.torsoTwist = -20;
      hero.aura = 1;
      fx.qiPillar = 0.65 * Math.sin(k * Math.PI);
      fx.speedLines = 0.85;
      cam.scale = lerp(1.12, 1.20, k);
      cam.x = -74;
      cam.y = -46;
      cam.rotDeg = -6;
    } else if (t < 0.46) {
      const k = seg(t, 0.34, 0.46);
      cam.angle = "split-clash";
      cam.bgMood = "dramatic-dark";
      hero.stripFrame = 2;
      hero.x = 0.20;
      hero.aura = 1;
      fx.splitClash = Math.sin(k * Math.PI);
      fx.speedLines = 0.9;
      cam.scale = 1.18 + k * 0.08;
      cam.rotDeg = 0;
    } else if (t < 0.58) {
      const k = cameraEase("whip", seg(t, 0.46, 0.58));
      cam.angle = "over-shoulder-dash";
      cam.bgMood = "dramatic-dark";
      cam.heroScale = lerp(1.22, 1.04, k);
      cam.enemyScale = 0.96;
      hero.stripFrame = 2; // Explosive forward lunge!
      hero.x = lerp(0.20, 0.65, k);
      hero.torsoTwist = lerp(-18, 28, k);
      hero.weaponSwing = k * 0.8;
      hero.aura = 1;
      hero.ghosts = [
        { x: hero.x - 0.11, alpha: 0.56 },
        { x: hero.x - 0.21, alpha: 0.34 },
        { x: hero.x - 0.31, alpha: 0.18 },
      ];
      cam.x = lerp(-60, 68, k);
      cam.scale = lerp(1.22, 1.34, k);
      cam.rotDeg = lerp(-4, 5, k);
      fx.speedLines = 1;
      fx.slashActive = k;
      fx.slashAngle = -0.45;
    } else if (t < 0.78) {
      const k = seg(t, 0.58, 0.78);
      cam.angle = "dutch-impact";
      cam.bgMood = k < 0.24 ? "sumi-bw" : "dramatic-dark";
      hero.stripFrame = 3; // Crisp Hit-Stop Freeze on Full Slash!
      hero.x = 0.65;
      hero.torsoTwist = 22 * (1 - k * 0.4);
      hero.weaponSwing = 1;
      hero.aura = 0.85;
      enemy.stripFrame = 0;
      enemy.x = lerp(0.76, 0.89, cameraEase("punch_in", k));
      enemy.rotDeg = lerp(0, 24, k);
      enemy.torsoTwist = -26;
      enemy.hitFlash = k < 0.42 ? 1 : 0;
      cam.scale = lerp(1.48, 1.36, k);
      cam.x = 76;
      cam.rotDeg = 8.5;
      cam.shake = (1 - k) * 26;
      cam.flash = k < 0.18 ? 0.92 : 0;
      cam.invert = k >= 0.08 && k < 0.16;
      fx.sakugaBw = k < 0.20;
      fx.craterRing = Math.min(1, k * 2);
      fx.impactBurst = 1.2 * (1 - k * 0.7);
      fx.slashActive = 1 - k * 0.6;
      fx.slashAngle = -0.45;
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.78, 1));
      cam.angle = "zanshin-aftermath";
      cam.bgMood = "sunset-zanshin";
      hero.stripFrame = hasSignatureStrip ? 4 : (k < 0.68 ? 4 : 0); // Heroic zanshin flourish -> calm guard!
      hero.x = lerp(0.65, 0.24, smooth(Math.min(1, k * 1.4)));
      hero.y = -Math.sin(Math.min(1, k * 1.4) * Math.PI) * 38;
      enemy.x = lethal ? lerp(0.89, 0.98, k) : lerp(0.89, 0.76, k);
      enemy.rotDeg = lethal ? lerp(24, 58, k) : lerp(24, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.92 : 1;
      // Delayed razor-finisher shimmer at linear aftermath progress in [0.22..0.70]!
      const rawK = seg(t, 0.78, 1);
      fx.delayedSlash = rawK > 0.22 && rawK < 0.70 ? Math.sin(seg(rawK, 0.22, 0.70) * Math.PI) : 0;
      cam.scale = lerp(1.26, 1.04, k);
      cam.x = lerp(52, 0, k);
      cam.rotDeg = lerp(3, 0, k);
    }
  }
  // ── 6. SIGNATURE (5.0s — 7 Award-Winning Sakuga Cuts!) ──
  // Eye-Bar Cut-In -> Low-Angle Crest Charge -> Split-Screen Eyes Clash -> Beat 1 Dash Cleave
  // -> Sky-Vault Pivot -> Beat 2 Dutch Sumi-e Cross-Cleave + Hit-Stop -> Zanshin Delayed Burst
  else if (action === "signature") {
    cam.cutFlash = cutPulse(t, [0.18, 0.30, 0.40, 0.54, 0.64, 0.80]);
    if (t < 0.18) {
      const k = smooth(seg(t, 0, 0.18));
      cam.angle = "close-hero-eyes";
      cam.bgMood = "dramatic-dark";
      hero.stripFrame = hasSignatureStrip ? 0 : 1;
      hero.aura = k;
      hero.crouch = 0.2 * k;
      hero.torsoTwist = -16 * k;
      cam.scale = lerp(1.06, 1.52, k);
      cam.x = -115 * k;
      cam.rotDeg = -4.5 * k;
      fx.cutinAlpha = Math.sin(seg(t, 0.02, 0.17) * Math.PI);
      fx.speedLines = 0.85 * k;
    } else if (t < 0.30) {
      const k = smooth(seg(t, 0.18, 0.30));
      cam.angle = "low-hero-up";
      cam.bgMood = "dramatic-dark";
      cam.footYRatio = 0.87;
      cam.heroScale = 1.16;
      cam.enemyScale = 0.76;
      hero.stripFrame = 1;
      hero.x = lerp(0.24, 0.20, k);
      hero.aura = 1;
      hero.crouch = 0.20;
      fx.qiPillar = Math.sin(k * Math.PI);
      fx.windRings = k;
      cam.scale = lerp(1.12, 1.20, k);
      cam.x = -76;
      cam.y = -48;
      cam.rotDeg = -6;
    } else if (t < 0.40) {
      const k = seg(t, 0.30, 0.40);
      cam.angle = "split-clash";
      cam.bgMood = "dramatic-dark";
      hero.stripFrame = 2;
      hero.x = 0.20;
      hero.aura = 1;
      fx.splitClash = Math.sin(k * Math.PI);
      fx.speedLines = 1;
      cam.scale = 1.2 + k * 0.08;
    } else if (t < 0.54) {
      // Beat 1: Over-the-shoulder whip slash!
      const k = cameraEase("whip", seg(t, 0.40, 0.54));
      cam.angle = "over-shoulder-dash";
      cam.bgMood = "dramatic-dark";
      cam.heroScale = lerp(1.2, 1.05, k);
      hero.stripFrame = k < 0.55 ? 2 : 3;
      hero.x = lerp(0.20, 0.64, k);
      hero.torsoTwist = 26;
      hero.weaponSwing = k;
      hero.aura = 1;
      hero.ghosts = [{ x: hero.x - 0.12, alpha: 0.52 }, { x: hero.x - 0.24, alpha: 0.28 }];
      enemy.hitFlash = k > 0.6 ? 1 : 0;
      enemy.x = lerp(0.76, 0.83, Math.max(0, (k - 0.55) * 2.2));
      cam.x = lerp(-70, 58, k);
      cam.scale = 1.32;
      cam.rotDeg = lerp(-4, 5, k);
      fx.slashActive = k > 0.35 ? 1 : 0;
      fx.slashIndex = 1;
      fx.slashAngle = -0.52;
      fx.speedLines = 1;
    } else if (t < 0.64) {
      // Beat 2 Setup: High-speed aerial pivot!
      const k = smooth(seg(t, 0.54, 0.64));
      cam.angle = "sky-dive";
      cam.bgMood = "sky-vortex";
      hero.stripFrame = 1; // Coiling mid-air for descending cross-cleave
      hero.x = lerp(0.64, 0.56, k);
      hero.y = -Math.sin(k * Math.PI * 0.85) * 76;
      hero.torsoTwist = -22 * k;
      hero.aura = 1;
      enemy.x = 0.83;
      cam.scale = 1.15;
      cam.x = 38;
      cam.y = -72 * k;
      cam.rotDeg = -5.5;
      fx.windRings = 1;
      fx.speedLines = 0.9;
    } else if (t < 0.80) {
      // Beat 2 Finisher: Dutch Impact + Sumi-e B&W Sakuga + Chromatic Flash + Hit-Stop!
      const k = seg(t, 0.64, 0.80);
      cam.angle = "dutch-impact";
      cam.bgMood = k < 0.28 ? "sumi-bw" : "dramatic-dark";
      hero.stripFrame = 3; // Crisp Hit-Stop on full crescent cleave!
      hero.x = lerp(0.56, 0.68, Math.min(1, k * 2.5));
      hero.y = lerp(-54, 0, Math.min(1, k * 3));
      hero.torsoTwist = 30;
      hero.weaponSwing = 1;
      hero.aura = 1;
      enemy.x = lerp(0.83, 0.92, k);
      enemy.rotDeg = lerp(8, 28, k);
      enemy.hitFlash = k < 0.55 ? 1 : 0;
      cam.scale = lerp(1.54, 1.4, k);
      cam.x = 80;
      cam.rotDeg = 9.5;
      cam.shake = (1 - k) * 30;
      cam.invert = k >= 0.10 && k < 0.22;
      fx.sakugaBw = k >= 0.04 && k < 0.26;
      cam.flash = k < 0.14 ? 0.96 : 0;
      fx.craterRing = Math.min(1, k * 2);
      fx.impactBurst = 1.4 * (1 - k * 0.65);
      fx.slashActive = 1;
      fx.slashIndex = 2;
      fx.slashAngle = 0.44;
    } else {
      // Zanshin Aftermath: Heroic landing -> stillness -> delayed razor burst!
      const k = cameraEase("recoil_settle", seg(t, 0.80, 1));
      cam.angle = "zanshin-aftermath";
      cam.bgMood = "sunset-zanshin";
      hero.stripFrame = hasSignatureStrip ? 4 : (k < 0.72 ? 4 : 0);
      hero.x = lerp(0.68, 0.24, smooth(Math.min(1, k * 1.35)));
      hero.y = -Math.sin(Math.min(1, k * 1.35) * Math.PI) * 46;
      enemy.x = lethal ? lerp(0.92, 1.0, k) : lerp(0.92, 0.76, k);
      enemy.rotDeg = lethal ? lerp(28, 62, k) : lerp(28, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.92 : 1;
      const rawK = seg(t, 0.80, 1);
      fx.delayedSlash = rawK > 0.24 && rawK < 0.72 ? Math.sin(seg(rawK, 0.24, 0.72) * Math.PI) : 0;
      cam.scale = lerp(1.34, 1.04, k);
      cam.x = lerp(64, 0, k);
      cam.rotDeg = lerp(4, 0, k);
    }
  }
  // ── 7. QUICK BURST (3.2s — 5 Compact Rapid-Cut Blitz Shots!) ──
  else if (action === "burst") {
    cam.cutFlash = cutPulse(t, [0.16, 0.36, 0.56, 0.76]);
    if (t < 0.16) {
      const k = smooth(seg(t, 0, 0.16));
      cam.angle = "low-hero-up";
      cam.bgMood = "dramatic-dark";
      cam.heroScale = 1.14;
      cam.enemyScale = 0.8;
      hero.stripFrame = 1;
      hero.crouch = 0.24 * k;
      hero.torsoTwist = -18 * k;
      cam.scale = lerp(1.06, 1.18, k);
      cam.y = -42 * k;
      cam.rotDeg = -4.5 * k;
    } else if (t < 0.76) {
      // 3 distinct camera cuts, each cleanly progressing Lunge (2) -> Slash (3) ONCE!
      const local = seg(t, 0.16, 0.76);
      const hitIdx = Math.min(2, Math.floor(local * 3));
      const beat = (local * 3) % 1;
      const angles = ["over-shoulder-dash", "sky-dive", "dutch-impact"];
      cam.angle = angles[hitIdx];
      cam.bgMood = hitIdx === 1 ? "sky-vortex" : (hitIdx === 2 && beat > 0.45 && beat < 0.68) ? "sumi-bw" : "dramatic-dark";
      const positions = [0.56, 0.84, 0.64];
      hero.stripFrame = beat < 0.42 ? 2 : 3; // Clean Lunge -> Slash per cut (no wild looping!)
      hero.x = lerp(hitIdx === 0 ? 0.24 : positions[hitIdx - 1], positions[hitIdx], cameraEase("whip", Math.min(1, beat * 1.7)));
      hero.y = hitIdx === 1 ? -64 * Math.sin(beat * Math.PI) : -14 * Math.sin(beat * Math.PI);
      hero.torsoTwist = hitIdx % 2 === 0 ? 26 : -24;
      hero.weaponSwing = beat >= 0.35 ? 1 : beat * 2;
      hero.ghosts = [
        { x: hero.x - (hitIdx === 1 ? -0.14 : 0.14), alpha: 0.55 },
        { x: hero.x - (hitIdx === 1 ? -0.26 : 0.26), alpha: 0.3 },
      ];
      enemy.x = 0.76 + (hitIdx + 1) * 0.028;
      enemy.rotDeg = (hitIdx % 2 === 0 ? 14 : -12) * Math.sin(beat * Math.PI);
      enemy.hitFlash = beat > 0.38 && beat < 0.76 ? 1 : 0;
      cam.scale = 1.22 + hitIdx * 0.08;
      cam.x = hitIdx === 1 ? 66 : 46;
      cam.rotDeg = [-5, 6, -8.5][hitIdx];
      cam.shake = beat > 0.4 ? 18 : 4;
      fx.sakugaBw = hitIdx === 2 && beat > 0.42 && beat < 0.65;
      fx.speedLines = 1;
      fx.slashActive = beat > 0.3 ? 1 : 0.4;
      fx.slashIndex = hitIdx + 1;
      fx.slashAngle = [-0.55, 0.58, -0.18][hitIdx];
      fx.impactBurst = beat > 0.4 ? 1.15 * (1 - (beat - 0.4) * 1.5) : 0;
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.76, 1));
      cam.angle = "zanshin-aftermath";
      cam.bgMood = "sunset-zanshin";
      hero.stripFrame = k < 0.65 ? 4 : 0;
      hero.x = lerp(0.64, 0.24, k);
      hero.y = -Math.sin(k * Math.PI) * 58;
      hero.rotDeg = -360 * k;
      enemy.x = lethal ? lerp(0.85, 0.98, k) : lerp(0.85, 0.76, k);
      enemy.alpha = lethal ? 1 - k * 0.9 : 1;
      const rawK = seg(t, 0.76, 1);
      fx.delayedSlash = rawK > 0.20 && rawK < 0.65 ? Math.sin(seg(rawK, 0.20, 0.65) * Math.PI) * 0.8 : 0;
      cam.scale = lerp(1.34, 1.04, k);
      cam.x = lerp(48, 0, k);
      cam.rotDeg = 0;
    }
  }
  // ── 8. ACTIVE PARRY-RIPOSTE (3.4s — 5 Dramatic Cuts: Standoff -> Rival Lunge -> Split-Clash -> Just-Parry Freeze -> Dutch Riposte!) ──
  else if (action === "parry") {
    cam.cutFlash = cutPulse(t, [0.18, 0.34, 0.46, 0.62, 0.82]);
    if (t < 0.18) {
      const k = smooth(seg(t, 0, 0.18));
      cam.angle = "wide-establish";
      hero.stripFrame = 0; // Calm poised guard
      hero.crouch = 0.12 * k;
      hero.aura = 0.5 * k;
      cam.scale = lerp(1.04, 1.16, k);
      cam.x = -24 * k;
    } else if (t < 0.34) {
      const k = cameraEase("whip", seg(t, 0.18, 0.34));
      cam.angle = "over-shoulder-dash";
      cam.bgMood = "dramatic-dark";
      enemy.stripFrame = 2; // Rival lunges in clean Frame 2!
      enemy.x = lerp(0.76, 0.44, k);
      enemy.torsoTwist = 22 * k;
      enemy.ghosts = [{ x: enemy.x + 0.12, alpha: 0.42 }];
      hero.stripFrame = 0;
      hero.shield = k;
      cam.scale = lerp(1.16, 1.32, k);
      cam.x = -38;
      cam.rotDeg = -4;
    } else if (t < 0.46) {
      // Split-screen eyes lock right before clash!
      const k = seg(t, 0.34, 0.46);
      cam.angle = "split-clash";
      cam.bgMood = "dramatic-dark";
      hero.stripFrame = hasDefenseStrip ? 1 : 0;
      enemy.stripFrame = 3;
      enemy.x = 0.43;
      hero.shield = 1;
      fx.splitClash = Math.sin(k * Math.PI);
      cam.scale = 1.34;
    } else if (t < 0.62) {
      // JUST PARRY FREEZE — dramatic white-gold star spark!
      const k = seg(t, 0.46, 0.62);
      cam.angle = "low-hero-up";
      cam.bgMood = "dramatic-dark";
      cam.heroScale = 1.15;
      hero.stripFrame = 1; // Active Blade-Deflect Parry spark (defense strip) or coiling riposte!
      hero.x = 0.26;
      hero.shield = 1 - k * 0.4;
      enemy.stripFrame = 0;
      enemy.x = lerp(0.43, 0.50, k);
      enemy.rotDeg = -14 * k;
      cam.scale = 1.20;
      cam.x = -36;
      cam.y = -44;
      cam.rotDeg = -5.5;
      cam.flash = k < 0.3 ? 0.9 : 0;
      fx.parryStar = 1;
      fx.impactX = 0.36;
      fx.impactY = 0.44;
    } else if (t < 0.82) {
      const k = cameraEase("whip", seg(t, 0.62, 0.82));
      cam.angle = "dutch-impact";
      cam.bgMood = k > 0.28 && k < 0.50 ? "sumi-bw" : "dramatic-dark";
      hero.stripFrame = hasDefenseStrip ? 4 : (k < 0.35 ? 2 : 3);
      hero.x = lerp(0.26, 0.64, k);
      hero.torsoTwist = 28;
      hero.weaponSwing = 1;
      hero.ghosts = [{ x: hero.x - 0.14, alpha: 0.6 }, { x: hero.x - 0.26, alpha: 0.3 }];
      enemy.x = lerp(0.50, 0.88, k);
      enemy.rotDeg = lerp(-14, 24, k);
      enemy.hitFlash = k > 0.25 && k < 0.72 ? 1 : 0;
      cam.x = lerp(-32, 64, k);
      cam.scale = 1.36;
      cam.rotDeg = 8;
      cam.shake = (1 - k) * 22;
      fx.sakugaBw = k > 0.28 && k < 0.48;
      fx.slashActive = 1;
      fx.slashAngle = -0.25;
      fx.speedLines = 1;
      fx.impactBurst = k > 0.22 ? 1.2 * (1 - k * 0.8) : 0;
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.82, 1));
      cam.angle = "zanshin-aftermath";
      cam.bgMood = "sunset-zanshin";
      hero.stripFrame = k < 0.68 ? 4 : 0;
      hero.x = lerp(0.64, 0.24, k);
      enemy.x = lethal ? lerp(0.88, 0.98, k) : lerp(0.88, 0.76, k);
      enemy.rotDeg = lethal ? lerp(24, 54, k) : lerp(24, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.9 : 1;
      cam.scale = lerp(1.3, 1.04, k);
      cam.x = lerp(55, 0, k);
      cam.rotDeg = 0;
    }
  }
  // ── 9. ISEKAI OVERDRIVE ULTIMATE (6.4s — 8-CUT AWARD-WINNING ANIME CLIMAX!!) ──
  else if (action === "ultimate") {
    cam.cutFlash = cutPulse(t, [0.16, 0.27, 0.36, 0.44, 0.51, 0.58, 0.66, 0.83]);
    if (t < 0.16) {
      // Cut 1: Full-width Anime Eye-Bar Cut-In + Seal Slam!
      const k = smooth(seg(t, 0, 0.16));
      cam.angle = "close-hero-eyes";
      cam.bgMood = "dramatic-dark";
      hero.stripFrame = hasUltimateStrip ? 0 : 1;
      hero.aura = k;
      hero.crouch = 0.22 * k;
      cam.scale = lerp(1.06, 1.62, k);
      cam.x = -128 * k;
      cam.y = -32 * k;
      cam.rotDeg = -5.5 * k;
      fx.cutinAlpha = Math.sin(seg(t, 0.02, 0.15) * Math.PI);
      fx.speedLines = 0.92 * k;
    } else if (t < 0.27) {
      // Cut 2: Worm's-Eye Low Angle Sky-Splitting Pillar Eruption!
      const k = smooth(seg(t, 0.16, 0.27));
      cam.angle = "low-hero-up";
      cam.bgMood = "dramatic-dark";
      cam.footYRatio = 0.87;
      cam.heroScale = 1.15;
      cam.enemyScale = 0.78;
      hero.stripFrame = 1;
      hero.y = lerp(0, -34, k);
      hero.x = lerp(0.24, 0.31, k);
      hero.aura = 1;
      fx.qiPillar = Math.min(1, k * 1.4);
      fx.windRings = k;
      cam.scale = lerp(1.10, 1.18, k);
      cam.x = -76;
      cam.y = lerp(-44, -76, k);
      cam.rotDeg = -6;
      cam.shake = 10 * k;
    } else if (t < 0.36) {
      // Cut 3: Dramatic Diagonal Split-Screen Eyes Clash!
      const k = seg(t, 0.27, 0.36);
      cam.angle = "split-clash";
      cam.bgMood = "dramatic-dark";
      hero.stripFrame = hasUltimateStrip ? 1 : 2;
      hero.x = 0.32;
      hero.y = -48;
      hero.aura = 1;
      fx.splitClash = Math.sin(k * Math.PI);
      fx.speedLines = 1;
      cam.scale = 1.18 + k * 0.08;
    } else if (t < 0.58) {
      // Cuts 4, 5, 6: 3-Angle Aerial Omnislash inside Sky Vortex (each cut clean Lunge 2 -> Slash 3!)
      const local = seg(t, 0.36, 0.58);
      const hitIdx = Math.min(2, Math.floor(local * 3));
      const beat = (local * 3) % 1;
      cam.angle = "sky-dive";
      cam.bgMood = "sky-vortex";
      const pts = [[0.56, -68], [0.82, -32], [0.54, -76]];
      hero.stripFrame = beat < 0.38 ? 2 : 3;
      hero.x = pts[hitIdx][0];
      hero.y = pts[hitIdx][1];
      hero.torsoTwist = hitIdx % 2 === 0 ? 30 : -28;
      hero.weaponSwing = 1;
      hero.aura = 1;
      hero.ghosts = [
        { x: hero.x - 0.16, y: hero.y + 24, alpha: 0.58 },
        { x: hero.x + 0.12, y: hero.y - 18, alpha: 0.36 },
      ];
      enemy.x = 0.76 + hitIdx * 0.025;
      enemy.y = -20 * Math.sin(beat * Math.PI);
      enemy.hitFlash = beat > 0.3 && beat < 0.75 ? 1 : 0;
      enemy.rotDeg = hitIdx % 2 === 0 ? 16 : -15;
      cam.scale = 1.14 + hitIdx * 0.02;
      cam.x = hitIdx === 1 ? 56 : 36;
      cam.y = hitIdx === 1 ? -46 : -76;
      cam.rotDeg = [-6, 7, -5.5][hitIdx];
      cam.shake = 18;
      fx.windRings = 1;
      fx.speedLines = 1;
      fx.slashActive = 1;
      fx.slashIndex = hitIdx + 1;
      fx.slashAngle = [-0.68, 0.62, -0.22][hitIdx];
      fx.impactBurst = 0.9;
    } else if (t < 0.66) {
      // Cut 7: Sky Apex Overdrive Coil (tense 0.5s calm-before-the-storm!)
      const k = smooth(seg(t, 0.58, 0.66));
      cam.angle = "low-hero-up";
      cam.bgMood = "sky-vortex";
      cam.footYRatio = 0.85;
      cam.heroScale = 1.12;
      hero.stripFrame = 1; // Coiling final meteor strike!
      hero.x = lerp(0.54, 0.50, k);
      hero.y = lerp(-62, -78, k);
      hero.torsoTwist = -24;
      hero.aura = 1;
      enemy.x = 0.81;
      fx.qiPillar = k;
      fx.windRings = 1;
      cam.scale = lerp(1.10, 1.16, k);
      cam.x = 24;
      cam.y = lerp(-96, -118, k);
      cam.rotDeg = -5.5;
    } else if (t < 0.83) {
      // Cut 8: CLIMACTIC DUTCH METEOR CLEAVE + Sumi-e B&W Sakuga + Chromatic Invert + Hit-Stop!
      const k = seg(t, 0.66, 0.83);
      cam.angle = "dutch-impact";
      cam.bgMood = k < 0.30 ? "sumi-bw" : "dramatic-dark";
      hero.stripFrame = 3; // Crisp anime hit-stop freeze on Full Power Slash!
      hero.x = lerp(0.50, 0.68, Math.min(1, k * 2.4));
      hero.y = lerp(-78, 0, cameraEase("punch_in", Math.min(1, k * 2.6)));
      hero.torsoTwist = 34;
      hero.weaponSwing = 1;
      hero.aura = 1;
      enemy.x = lerp(0.81, 0.93, k);
      enemy.rotDeg = lerp(16, 38, k);
      enemy.hitFlash = k < 0.65 ? 1 : 0;
      cam.scale = lerp(1.42, 1.58, Math.min(1, k * 2.2));
      cam.x = 92;
      cam.y = 12;
      cam.rotDeg = 10.5;
      cam.shake = (1 - k) * 38;
      cam.invert = k >= 0.08 && k < 0.24;
      fx.sakugaBw = k >= 0.04 && k < 0.30;
      cam.flash = k < 0.16 ? 1 : 0;
      fx.craterRing = Math.min(1, k * 2.2);
      fx.impactBurst = 1.5 * (1 - k * 0.55);
      fx.slashActive = 1;
      fx.slashAngle = -0.34;
    } else {
      // Zanshin Aftermath: Heroic landing -> 0.35s quiet stillness -> delayed twin-crescent finisher burst!
      const k = cameraEase("recoil_settle", seg(t, 0.83, 1));
      cam.angle = "zanshin-aftermath";
      cam.bgMood = "sunset-zanshin";
      hero.stripFrame = hasUltimateStrip ? 4 : (k < 0.74 ? 4 : 0);
      hero.x = lerp(0.68, 0.24, smooth(Math.min(1, k * 1.3)));
      hero.y = -Math.sin(Math.min(1, k * 1.3) * Math.PI) * 52;
      enemy.x = lethal ? lerp(0.93, 1.02, k) : lerp(0.93, 0.76, k);
      enemy.rotDeg = lethal ? lerp(38, 72, k) : lerp(38, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.95 : 1;
      const rawK = seg(t, 0.83, 1);
      fx.delayedSlash = rawK > 0.24 && rawK < 0.78 ? Math.sin(seg(rawK, 0.24, 0.78) * Math.PI) * 1.25 : 0;
      cam.scale = lerp(1.42, 1.04, k);
      cam.x = lerp(82, 0, k);
      cam.y = lerp(10, 0, k);
      cam.rotDeg = lerp(5, 0, k);
    }
  }
  // ── 10. SKY-STEP AERIAL LAUNCHER (3.8s — 6 Cuts: Low-Angle Uppercut -> Sky Vortex Juggle -> Split Lock-On -> Meteor Crater Slam!) ──
  else if (action === "aerial") {
    cam.cutFlash = cutPulse(t, [0.22, 0.44, 0.56, 0.78]);
    if (t < 0.22) {
      const k = cameraEase("whip", seg(t, 0, 0.22));
      cam.angle = "low-hero-up";
      cam.bgMood = "dramatic-dark";
      cam.heroScale = 1.2;
      hero.stripFrame = hasAerialStrip ? (k < 0.40 ? 0 : 1) : (k < 0.45 ? 1 : 3);
      hero.x = lerp(0.24, 0.60, k);
      hero.y = lerp(0, -52, k);
      hero.torsoTwist = 24;
      hero.weaponSwing = k > 0.35 ? 1 : 0.3;
      enemy.y = lerp(0, -170, Math.max(0, (k - 0.3) * 1.45));
      enemy.rotDeg = lerp(0, -30, Math.max(0, (k - 0.3) * 1.45));
      enemy.hitFlash = k > 0.42 ? 1 : 0;
      cam.y = -48 * k;
      cam.scale = lerp(1.06, 1.28, k);
      cam.rotDeg = -5.5 * k;
      fx.slashActive = k > 0.35 ? 1 : 0;
      fx.slashAngle = -1.1;
    } else if (t < 0.44) {
      const k = smooth(seg(t, 0.22, 0.44));
      cam.angle = "sky-dive";
      cam.bgMood = "sky-vortex";
      hero.stripFrame = hasAerialStrip ? 2 : (k < 0.5 ? 2 : 3);
      hero.x = lerp(0.60, 0.54, k);
      hero.y = lerp(-42, -96, k);
      hero.rotDeg = lerp(0, 12, k);
      hero.ghosts = [{ x: hero.x - 0.06, y: hero.y + 32, alpha: 0.48 }];
      enemy.y = -90 - Math.sin(k * Math.PI) * 24;
      enemy.rotDeg = lerp(-30, -52, k);
      cam.y = -102;
      cam.scale = 1.14;
      cam.x = 36;
      cam.rotDeg = 5.5;
      fx.windRings = 1;
      fx.speedLines = 0.9;
    } else if (t < 0.56) {
      const k = seg(t, 0.44, 0.56);
      cam.angle = "split-clash";
      cam.bgMood = "sky-vortex";
      hero.stripFrame = hasAerialStrip ? 2 : 1;
      hero.x = 0.54; hero.y = -96;
      enemy.y = -90;
      fx.splitClash = Math.sin(k * Math.PI);
      cam.scale = 1.18;
    } else if (t < 0.78) {
      const k = cameraEase("punch_in", seg(t, 0.56, 0.78));
      cam.angle = "dutch-impact";
      cam.bgMood = k > 0.4 && k < 0.62 ? "sumi-bw" : "dramatic-dark";
      hero.stripFrame = hasAerialStrip ? 3 : (k < 0.35 ? 2 : 3);
      hero.x = lerp(0.54, 0.66, k);
      hero.y = lerp(-96, -14, k);
      hero.torsoTwist = 30;
      hero.weaponSwing = 1;
      enemy.y = lerp(-90, 0, Math.min(1, k * 1.35));
      enemy.x = lerp(0.76, 0.86, k);
      enemy.rotDeg = lerp(-56, 24, k);
      enemy.hitFlash = k > 0.38 ? 1 : 0;
      cam.y = lerp(-85, 16, k);
      cam.scale = 1.4;
      cam.rotDeg = 8.5;
      cam.shake = k > 0.42 ? (1 - k) * 30 : 0;
      cam.flash = k > 0.42 && k < 0.58 ? 0.85 : 0;
      fx.sakugaBw = k > 0.42 && k < 0.56;
      fx.craterRing = k > 0.42 ? Math.min(1, (k - 0.42) * 3) : 0;
      fx.slashActive = 1;
      fx.slashAngle = 0.78;
      fx.impactBurst = k > 0.38 ? 1.25 * (1 - (k - 0.38) * 1.4) : 0;
      fx.vulnerableLock = k > 0.52 ? 1 : 0;
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.78, 1));
      cam.angle = "zanshin-aftermath";
      cam.bgMood = "sunset-zanshin";
      hero.stripFrame = hasAerialStrip ? 4 : (k < 0.68 ? 4 : 0);
      hero.x = lerp(0.66, 0.24, k);
      hero.y = -Math.sin(k * Math.PI) * 48;
      enemy.x = lethal ? lerp(0.86, 0.98, k) : lerp(0.86, 0.76, k);
      enemy.rotDeg = lethal ? lerp(24, 58, k) : lerp(24, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.9 : 1;
      fx.vulnerableLock = lethal ? 0 : 1 - k * 0.3;
      cam.scale = lerp(1.34, 1.04, k);
      cam.x = lerp(42, 0, k);
      cam.y = lerp(14, 0, k);
      cam.rotDeg = 0;
    }
  }
  // ── 11. GUARD-BREAK CRUSHER (3.6s — 5 Cuts: Eye-Bar -> Worm's-Eye Heavy Coil -> Sky Vault -> 14-Shard Shatter Impact -> Zanshin) ──
  else if (action === "breaker") {
    cam.cutFlash = cutPulse(t, [0.18, 0.34, 0.54, 0.78]);
    if (t < 0.18) {
      const k = smooth(seg(t, 0, 0.18));
      cam.angle = "close-hero-eyes";
      cam.bgMood = "dramatic-dark";
      hero.stripFrame = hasSignatureStrip ? 0 : 1;
      hero.aura = k;
      cam.scale = lerp(1.06, 1.42, k);
      cam.x = -95 * k;
      cam.rotDeg = -4 * k;
      fx.cutinAlpha = Math.sin(seg(t, 0.02, 0.17) * Math.PI);
    } else if (t < 0.34) {
      const k = smooth(seg(t, 0.18, 0.34));
      cam.angle = "low-hero-up";
      cam.bgMood = "dramatic-dark";
      cam.footYRatio = 0.87;
      cam.heroScale = 1.16;
      cam.enemyScale = 0.78;
      hero.stripFrame = 1;
      hero.crouch = 0.24 * k;
      hero.torsoTwist = -24 * k;
      hero.aura = 1;
      cam.scale = lerp(1.12, 1.20, k);
      cam.x = -70;
      cam.y = -48;
      cam.rotDeg = -6;
    } else if (t < 0.54) {
      const k = cameraEase("whip", seg(t, 0.34, 0.54));
      cam.angle = "sky-dive";
      cam.bgMood = "sky-vortex";
      hero.stripFrame = 2;
      hero.x = lerp(0.24, 0.64, k);
      hero.y = -Math.sin(k * Math.PI) * 78;
      hero.torsoTwist = lerp(-24, 32, k);
      hero.weaponSwing = k;
      hero.ghosts = [{ x: hero.x - 0.12, y: hero.y + 18, alpha: 0.5 }];
      cam.scale = 1.14;
      cam.x = lerp(-44, 54, k);
      cam.y = -72 * Math.sin(k * Math.PI);
      cam.rotDeg = lerp(-5, 6, k);
      fx.windRings = 1;
      fx.speedLines = 1;
    } else if (t < 0.78) {
      const k = seg(t, 0.54, 0.78);
      cam.angle = "dutch-impact";
      cam.bgMood = k < 0.24 ? "sumi-bw" : "dramatic-dark";
      hero.stripFrame = 3;
      hero.x = 0.64;
      hero.crouch = 0.22 * (1 - k);
      hero.torsoTwist = 26;
      hero.weaponSwing = 1;
      enemy.x = lerp(0.76, 0.91, cameraEase("punch_in", k));
      enemy.rotDeg = lerp(0, 34, k);
      enemy.hitFlash = k < 0.55 ? 1 : 0;
      cam.scale = 1.48;
      cam.x = 80;
      cam.rotDeg = 9.5;
      cam.shake = (1 - k) * 34;
      cam.flash = k < 0.2 ? 0.95 : 0;
      cam.invert = guardBroken && k < 0.16;
      fx.sakugaBw = k < 0.20;
      fx.craterRing = Math.min(1, k * 2.2);
      fx.shieldShatter = guardBroken ? k : k * 0.55;
      fx.impactBurst = 1.4 * (1 - k * 0.65);
      fx.slashActive = 1 - k * 0.5;
      fx.slashAngle = 1.25;
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.78, 1));
      cam.angle = "zanshin-aftermath";
      cam.bgMood = "sunset-zanshin";
      hero.stripFrame = hasSignatureStrip ? 4 : (k < 0.7 ? 4 : 0);
      hero.x = lerp(0.64, 0.24, k);
      enemy.x = lethal ? lerp(0.91, 1.0, k) : lerp(0.91, 0.76, k);
      enemy.rotDeg = lethal ? lerp(34, 64, k) : lerp(34, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.9 : 1;
      cam.scale = lerp(1.4, 1.04, k);
      cam.x = lerp(74, 0, k);
      cam.rotDeg = lerp(5, 0, k);
    }
  }
  // ── 12. PHANTOM MIRAGE STEP (3.4s — 5 Cuts: Low-Angle Split -> Rival Whiff POP -> Split Surprise -> Reverse Back-Cut -> Zanshin!) ──
  else if (action === "mirage") {
    cam.cutFlash = cutPulse(t, [0.22, 0.46, 0.58, 0.80]);
    if (t < 0.22) {
      const k = smooth(seg(t, 0, 0.22));
      cam.angle = "low-hero-up";
      cam.bgMood = "dramatic-dark";
      cam.heroScale = 1.18;
      hero.stripFrame = hasDefenseStrip ? 3 : 1;
      hero.alpha = lerp(1, 0.35, k);
      hero.ghosts = [
        { x: 0.24 - 0.08 * k, alpha: 0.65 * k },
        { x: 0.24 + 0.09 * k, alpha: 0.65 * k },
        { x: 0.24 + 0.18 * k, alpha: 0.45 * k },
      ];
      cam.scale = lerp(1.06, 1.24, k);
      cam.rotDeg = -4 * k;
    } else if (t < 0.46) {
      const k = cameraEase("whip", seg(t, 0.22, 0.46));
      cam.angle = "over-shoulder-dash";
      cam.bgMood = "dramatic-dark";
      enemy.stripFrame = 2;
      enemy.x = lerp(0.76, 0.36, k);
      enemy.torsoTwist = 24;
      hero.stripFrame = hasDefenseStrip ? 3 : 2;
      hero.alpha = 0.15;
      hero.x = lerp(0.24, 0.84, k);
      fx.decoyBurst = k > 0.42 ? (k - 0.42) * 1.75 : 0;
      fx.impactX = 0.30;
      cam.x = lerp(0, -34, k);
      cam.rotDeg = 4;
    } else if (t < 0.58) {
      const k = seg(t, 0.46, 0.58);
      cam.angle = "split-clash";
      cam.bgMood = "dramatic-dark";
      hero.stripFrame = hasDefenseStrip ? 3 : 2;
      hero.alpha = 1;
      hero.x = 0.84;
      enemy.x = 0.36;
      fx.splitClash = Math.sin(k * Math.PI);
      cam.scale = 1.24;
    } else if (t < 0.80) {
      const k = seg(t, 0.58, 0.80);
      cam.angle = "dutch-impact";
      cam.bgMood = k < 0.22 ? "sumi-bw" : "dramatic-dark";
      hero.stripFrame = hasDefenseStrip ? 4 : 3;
      hero.alpha = 1;
      hero.x = lerp(0.84, 0.58, Math.min(1, k * 2));
      hero.torsoTwist = 28;
      hero.weaponSwing = 1;
      hero.ghosts = [{ x: 0.82, alpha: 0.48 * (1 - k) }, { x: 0.72, alpha: 0.32 * (1 - k) }];
      enemy.stripFrame = 0;
      enemy.x = lerp(0.38, 0.74, k);
      enemy.rotDeg = lerp(0, -20, k);
      enemy.hitFlash = k < 0.5 ? 1 : 0;
      cam.x = 38;
      cam.scale = 1.38;
      cam.rotDeg = -8.5;
      cam.shake = (1 - k) * 22;
      fx.sakugaBw = k < 0.18;
      fx.slashActive = 1 - k * 0.55;
      fx.slashAngle = -0.3;
      fx.impactBurst = 1.2 * (1 - k * 0.7);
      fx.impactX = 0.58;
    } else {
      const k = cameraEase("recoil_settle", seg(t, 0.80, 1));
      cam.angle = "zanshin-aftermath";
      cam.bgMood = "sunset-zanshin";
      hero.stripFrame = k < 0.68 ? 4 : 0;
      hero.x = lerp(0.58, 0.24, k);
      enemy.x = lethal ? lerp(0.74, 0.96, k) : lerp(0.74, 0.76, k);
      enemy.rotDeg = lethal ? lerp(-20, 56, k) : lerp(-20, 0, k);
      enemy.alpha = lethal ? 1 - k * 0.9 : 1;
      const rawK = seg(t, 0.80, 1);
      fx.delayedSlash = rawK > 0.22 && rawK < 0.68 ? Math.sin(seg(rawK, 0.22, 0.68) * Math.PI) : 0;
      cam.scale = lerp(1.3, 1.04, k);
      cam.x = lerp(34, 0, k);
      cam.rotDeg = 0;
    }
  }

  // ── RIVAL COUNTER / RIVAL SPECIAL OVERLAY PHASE (C⁰ continuous handoff + Multi-Angle Rival Special!) ──
  if (counterActive && counterElapsedMs >= 0) {
    const csb = storyboardFor(counterSpecial ? "counter-special" : "counter");
    const ct = clamp01(counterElapsedMs / Math.max(1, csb.durationMs));
    const hx0 = hero.x, hy0 = hero.y, hRot0 = hero.rotDeg;
    const ex0 = enemy.x, ey0 = enemy.y, eRot0 = enemy.rotDeg;
    const resetK = smooth(seg(ct, 0, counterSpecial ? 0.08 : 0.14));

    hero.x = lerp(hx0, 0.24, resetK);
    hero.y = lerp(hy0, 0, resetK);
    hero.rotDeg = lerp(hRot0, 0, resetK);
    hero.alpha = 1;
    hero.ghosts = [];
    hero.stripFrame = 0; // Defender stands calm & poised (NEVER waving hands!)
    enemy.x = lerp(ex0, 0.76, resetK);
    enemy.y = lerp(ey0, 0, resetK);
    enemy.rotDeg = lerp(eRot0, 0, resetK);
    enemy.alpha = 1;
    enemy.ghosts = [];
    enemy.stripFrame = 0;
    cam.angle = "wide-establish";
    cam.bgMood = "normal";
    cam.heroScale = 1;
    cam.enemyScale = 1;
    cam.footYRatio = 0.83;
    fx.cutinAlpha = 0; fx.splitClash = 0; fx.delayedSlash = 0; fx.craterRing = 0; fx.windRings = 0;
    fx.slashActive = 0; fx.impactBurst = 0; fx.qiPillar = 0; fx.teaMist = 0;
    fx.sakugaBw = false; fx.shieldShatter = 0; fx.decoyBurst = 0;

    if (counterSpecial) {
      cam.cutFlash = cutPulse(ct, [0.22, 0.36, 0.46, 0.60, 0.80]);
      if (ct < 0.22) {
        const k = smooth(seg(ct, 0.04, 0.22));
        cam.angle = "close-hero-eyes";
        cam.bgMood = "dramatic-dark";
        enemy.stripFrame = 1;
        enemy.aura = k;
        enemy.crouch = 0.22 * k;
        cam.scale = lerp(1.06, 1.5, k);
        cam.x = 108 * k;
        cam.rotDeg = 4.5 * k;
        fx.cutinAlpha = Math.sin(seg(ct, 0.04, 0.21) * Math.PI);
        fx.cutinSide = -1;
        fx.speedLines = 0.85 * k;
      } else if (ct < 0.36) {
        const k = smooth(seg(ct, 0.22, 0.36));
        cam.angle = "low-hero-up";
        cam.bgMood = "dramatic-dark";
        cam.footYRatio = 0.87;
        cam.enemyScale = 1.15;
        cam.heroScale = 0.78;
        enemy.stripFrame = 1;
        enemy.aura = 1;
        cam.scale = lerp(1.12, 1.20, k);
        cam.x = 76;
        cam.y = -48;
        cam.rotDeg = 6;
        fx.speedLines = 0.85;
      } else if (ct < 0.46) {
        const k = seg(ct, 0.36, 0.46);
        cam.angle = "split-clash";
        cam.bgMood = "dramatic-dark";
        enemy.stripFrame = 2;
        fx.splitClash = Math.sin(k * Math.PI);
        fx.cutinSide = -1;
      } else if (ct < 0.60) {
        const k = cameraEase("whip", seg(ct, 0.46, 0.60));
        cam.angle = "over-shoulder-dash";
        cam.bgMood = "dramatic-dark";
        enemy.stripFrame = 2;
        enemy.x = lerp(0.76, 0.38, k);
        enemy.torsoTwist = 26 * k;
        enemy.weaponSwing = k;
        enemy.ghosts = [{ x: enemy.x + 0.12, alpha: 0.48 }, { x: enemy.x + 0.22, alpha: 0.25 }];
        cam.x = lerp(64, -56, k);
        cam.scale = 1.28;
        cam.rotDeg = lerp(4, -5, k);
        fx.speedLines = 1;
        fx.cutinSide = -1;
        fx.slashActive = k;
        fx.slashAngle = 0.35;
      } else if (ct < 0.80) {
        const k = seg(ct, 0.60, 0.80);
        cam.angle = "dutch-impact";
        cam.bgMood = k < 0.24 ? "sumi-bw" : "dramatic-dark";
        enemy.stripFrame = 3;
        enemy.x = 0.38;
        const blocked = action === "guard" || action === "parry";
        hero.x = blocked ? 0.22 : lerp(0.24, 0.14, k);
        hero.rotDeg = blocked ? -4 : lerp(0, -20, k);
        hero.shield = blocked ? 1 : 0;
        hero.hitFlash = !blocked && k < 0.48 ? 1 : 0;
        cam.scale = 1.44;
        cam.x = -68;
        cam.rotDeg = -8.5;
        cam.shake = (1 - k) * 26;
        cam.flash = k < 0.18 ? 0.85 : 0;
        fx.sakugaBw = k < 0.18;
        fx.cutinSide = -1;
        fx.impactBurst = 1.25 * (1 - k * 0.7);
        fx.impactX = 0.26;
        fx.impactY = 0.48;
        fx.slashActive = 1 - k * 0.6;
        fx.slashAngle = 0.35;
      } else {
        const k = cameraEase("recoil_settle", seg(ct, 0.80, 1));
        cam.angle = "zanshin-aftermath";
        cam.bgMood = "sunset-zanshin";
        enemy.stripFrame = k < 0.65 ? 4 : 0;
        enemy.x = lerp(0.38, 0.76, k);
        hero.x = lerp(0.16, 0.24, k);
        hero.rotDeg = lerp(-14, 0, k);
        cam.scale = lerp(1.3, 1.04, k);
        cam.x = lerp(-56, 0, k);
        cam.rotDeg = 0;
      }
    } else {
      // Crisp 3-cut standard rival counter (ZERO GIF looping!)
      cam.cutFlash = cutPulse(ct, [0.16, 0.44, 0.74]);
      if (ct < 0.16) {
        enemy.stripFrame = 1;
        enemy.crouch = 0.16 * smooth(seg(ct, 0, 0.16));
      } else if (ct < 0.44) {
        const k = cameraEase("whip", seg(ct, 0.16, 0.44));
        cam.angle = "over-shoulder-dash";
        cam.bgMood = "dramatic-dark";
        enemy.stripFrame = 2;
        enemy.x = lerp(0.76, 0.38, k);
        enemy.torsoTwist = 24 * k;
        enemy.weaponSwing = k * 0.7;
        enemy.ghosts = [{ x: enemy.x + 0.12, alpha: 0.44 }];
        cam.x = lerp(20, -48, k);
        cam.scale = 1.24;
        cam.rotDeg = -4;
        fx.speedLines = 0.9;
        fx.cutinSide = -1;
        fx.slashActive = k * 0.7;
        fx.slashAngle = 0.35;
      } else if (ct < 0.74) {
        const k = seg(ct, 0.44, 0.74);
        cam.angle = "dutch-impact";
        cam.bgMood = "dramatic-dark";
        enemy.stripFrame = 3;
        enemy.x = 0.38;
        const blocked = action === "guard" || action === "parry";
        hero.x = blocked ? 0.22 : lerp(0.24, 0.16, k);
        hero.rotDeg = blocked ? -4 : lerp(0, -18, k);
        hero.shield = blocked ? 1 : 0;
        hero.hitFlash = !blocked && k < 0.45 ? 1 : 0;
        cam.scale = 1.28;
        cam.x = -56;
        cam.rotDeg = -6.5;
        cam.shake = (1 - k) * 16;
        cam.flash = k < 0.2 ? 0.7 : 0;
        fx.cutinSide = -1;
        fx.impactBurst = 1 - k;
        fx.impactX = 0.26;
        fx.impactY = 0.48;
        fx.slashActive = 1 - k;
        fx.slashAngle = 0.35;
      } else {
        const k = cameraEase("recoil_settle", seg(ct, 0.74, 1));
        cam.angle = "wide-establish";
        enemy.stripFrame = k < 0.62 ? 4 : 0;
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
 * Pure deterministic Semantic Pose Frame Selector — ZERO GIF looping!
 *
 * Standing/waiting fighters ALWAYS hold calm martial guard (`frame 0`) — enemies never twitch
 * or wave their hands while waiting for a fight. During combat cinema, `evaluateCinemaState`
 * explicitly assigns `pose.stripFrame` (0..4) per storyboard beat so every swing progresses
 * purposefully (`0 -> 1 -> 2 -> 3 [hit-stop] -> 4 -> 0`) instead of looping wildly like a GIF!
 */
export function selectCombatStripFrame(pose = {}, _timeS = 0, { frameCount = 5 } = {}) {
  const count = Math.max(1, frameCount | 0);
  if (Number.isInteger(pose?.stripFrame)) {
    return Math.max(0, Math.min(count - 1, pose.stripFrame));
  }
  return 0;
}

/**
 * Draws the camera-angle-specific anime backdrop layer on `.film-stage-canvas` BEFORE fighters!
 * Physically transforms the shot composition when the camera cuts to `low-hero-up` (worm's-eye rays),
 * `sky-dive` (high-altitude rushing cloud vortex), `over-shoulder-dash` (perspective racing ground),
 * `dramatic-dark` (spotlight vignette), or `sunset-zanshin` (golden dust aftermath).
 */
export function drawCinemaAngleBackdrop(ctx, w, h, state, color, rivalColor, timeS) {
  if (!ctx || !state?.cam) return;
  const { cam, fx } = state;
  const activeColor = fx.cutinSide < 0 ? rivalColor : color;

  ctx.save();
  if (cam.bgMood === "dramatic-dark") {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.12, w * 0.5, h * 0.5, w * 0.72);
    grad.addColorStop(0, "rgba(8, 16, 22, 0.28)");
    grad.addColorStop(0.7, "rgba(4, 9, 14, 0.72)");
    grad.addColorStop(1, "rgba(2, 5, 8, 0.90)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (cam.bgMood === "sky-vortex") {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "rgba(10, 24, 48, 0.92)");
    grad.addColorStop(0.55, "rgba(22, 54, 86, 0.85)");
    grad.addColorStop(1, "rgba(12, 26, 38, 0.92)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // Rushing diagonal anime sky cloud streaks
    ctx.strokeStyle = "rgba(225, 248, 255, 0.26)";
    for (let i = 0; i < 16; i++) {
      const y = ((i * 53 + timeS * 420) % (h + 120)) - 60;
      const x = ((i * 197 - timeS * 950) % (w + 300) + (w + 300)) % (w + 300) - 150;
      ctx.lineWidth = 4 + (i % 3) * 5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 280, y - 55);
      ctx.stroke();
    }
  } else if (cam.bgMood === "sunset-zanshin") {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "rgba(18, 14, 24, 0.42)");
    grad.addColorStop(0.7, "rgba(46, 28, 18, 0.24)");
    grad.addColorStop(1, "rgba(8, 10, 14, 0.62)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // Low worm's-eye angle: converging diagonal light beams rising behind the charging fighter!
  if (cam.angle === "low-hero-up") {
    const originX = fx.cutinSide < 0 ? w * 0.72 : w * 0.28;
    const originY = h * 0.96;
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI * 0.88 + (i / 9) * Math.PI * 0.76 + Math.sin(timeS * 3 + i) * 0.02;
      ctx.fillStyle = i % 2 === 0 ? `${activeColor}26` : "rgba(255, 248, 214, 0.12)";
      ctx.beginPath();
      ctx.moveTo(originX, originY);
      ctx.lineTo(originX + Math.cos(a - 0.03) * w * 1.1, originY + Math.sin(a - 0.03) * w * 1.1);
      ctx.lineTo(originX + Math.cos(a + 0.03) * w * 1.1, originY + Math.sin(a + 0.03) * w * 1.1);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Over-the-shoulder dash: perspective speed floor streaks rushing across the courtyard!
  if (cam.angle === "over-shoulder-dash") {
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `${activeColor}55`;
    for (let i = 0; i < 10; i++) {
      const y = h * (0.64 + i * 0.038);
      const x0 = ((i * 223 - timeS * 1850) % (w + 360) + (w + 360)) % (w + 360) - 180;
      ctx.lineWidth = 2 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x0 + 320, y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

const HEAD_ANCHOR_CACHE = new WeakMap();

/**
 * Finds the exact (cx, cy) face center inside a trimmed cutout canvas using a dense upper-body
 * column window (immune to wide protruding spears/glaives that shift the bounding-box midpoint!).
 */
function getPortraitHeadAnchor(portrait) {
  if (!portrait) return { cx: 0.5, cy: 0.18 };
  const cached = HEAD_ANCHOR_CACHE.get(portrait);
  if (cached) return cached;
  const pw = portrait.width || portrait.naturalWidth || 0;
  const ph = portrait.height || portrait.naturalHeight || 0;
  let res = { cx: 0.5, cy: 0.18 };
  if (pw >= 16 && ph >= 16 && typeof portrait.getContext === "function") {
    try {
      const pctx = portrait.getContext("2d", { willReadFrequently: true });
      const y0 = Math.floor(ph * 0.02);
      const y1 = Math.max(y0 + 1, Math.floor(ph * 0.30));
      const rows = y1 - y0;
      const img = pctx.getImageData(0, y0, pw, rows).data;
      const colMass = new Float32Array(pw);
      const stepY = Math.max(1, Math.floor(rows / 48));
      for (let y = 0; y < rows; y += stepY) {
        const row = y * pw;
        for (let x = 0; x < pw; x++) {
          if (img[((row + x) << 2) + 3] > 60) colMass[x] += 1;
        }
      }
      const win = Math.max(8, Math.round(pw * 0.22));
      let sum = 0;
      for (let x = 0; x < win && x < pw; x++) sum += colMass[x];
      let bestSum = sum;
      let bestX = Math.floor(win * 0.5);
      for (let x = win; x < pw; x++) {
        sum += colMass[x] - colMass[x - win];
        if (sum > bestSum) {
          bestSum = sum;
          bestX = x - Math.floor(win * 0.5);
        }
      }
      if (bestSum > 0) {
        let topY = rows;
        const xStart = Math.max(0, bestX - Math.floor(win * 0.4));
        const xEnd = Math.min(pw - 1, bestX + Math.floor(win * 0.4));
        for (let y = 0; y < rows; y += stepY) {
          const row = y * pw;
          let rowHits = 0;
          for (let x = xStart; x <= xEnd; x++) if (img[((row + x) << 2) + 3] > 60) rowHits++;
          if (rowHits >= 4) { topY = y; break; }
        }
        // Eyes sit ~8.5% of full body height below the crown of the head inside the dense head column!
        const eyeY = topY < rows ? (y0 + topY) / ph + 0.085 : 0.145;
        res = {
          cx: Math.max(0.18, Math.min(0.82, bestX / pw)),
          cy: Math.max(0.10, Math.min(0.18, eyeY)),
        };
      }
    } catch { /* fallback to neutral upper center */ }
  }
  HEAD_ANCHOR_CACHE.set(portrait, res);
  return res;
}

/**
 * Dramatic Anime Diagonal Split-Screen Face-Off Overlay (`cam.angle === "split-clash"`).
 * Draws BOTH fighters' zoomed eyes/faces centered squarely inside opposite diagonal halves,
 * staring face-to-face across a blazing white-gold lightning crack!
 */
export function drawSplitClashOverlay(ctx, w, h, state, heroPortrait, enemyPortrait, color, rivalColor, timeS, heroFace = 1, enemyFace = 1) {
  const alpha = state?.fx?.splitClash || 0;
  if (!ctx || alpha <= 0.04) return;
  const bandTop = h * 0.14;
  const bandBot = h * 0.84;
  const bandH = bandBot - bandTop;
  const midTop = w * 0.56;
  const midBot = w * 0.44;
  const push = Math.min(1, alpha * 1.4) * 14;

  const drawHalf = (portrait, clipPts, isRight, accent, faceSign) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(clipPts[0][0], clipPts[0][1]);
    for (let i = 1; i < clipPts.length; i++) ctx.lineTo(clipPts[i][0], clipPts[i][1]);
    ctx.closePath();
    ctx.clip();

    const grad = ctx.createLinearGradient(0, bandTop, w, bandBot);
    grad.addColorStop(0, "#071016");
    grad.addColorStop(0.5, `${accent}44`);
    grad.addColorStop(1, "#071016");
    ctx.fillStyle = grad;
    ctx.fillRect(0, bandTop, w, bandH);

    if (portrait) {
      const pw = portrait.width || portrait.naturalWidth || 1;
      const ph = portrait.height || portrait.naturalHeight || 1;
      const anchor = getPortraitHeadAnchor(portrait);
      // Uniform aspect-preserving face & upper-bust zoom locked dead-center onto each fighter's eye line!
      const scale = (bandH * 1.04) / Math.max(1, ph * 0.50);
      const drawW = pw * scale;
      const drawH = ph * scale;
      const targetX = isRight ? w * 0.745 - push : w * 0.255 + push;
      const targetY = bandTop + bandH * 0.38;
      ctx.save();
      ctx.translate(targetX, targetY);
      if (faceSign < 0) ctx.scale(-1, 1);
      ctx.drawImage(portrait, -anchor.cx * drawW, -anchor.cy * drawH, drawW, drawH);
      ctx.restore();
    }

    // Diagonal speed lines inside each split panel
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const y = bandTop + ((i * 71 + timeS * 120) % bandH);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y - 34); ctx.stroke();
    }
    ctx.restore();
  };

  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha * 1.35);
  // Dark cinema backing behind split panels
  ctx.fillStyle = "rgba(4, 8, 12, 0.88)";
  ctx.fillRect(0, bandTop - 8, w, bandH + 16);

  drawHalf(heroPortrait, [[0, bandTop], [midTop - 6, bandTop], [midBot - 6, bandBot], [0, bandBot]], false, color, heroFace);
  drawHalf(enemyPortrait, [[midTop + 6, bandTop], [w, bandTop], [w, bandBot], [midBot + 6, bandBot]], true, rivalColor, enemyFace);

  // Blazing white-gold diagonal lightning seam dividing Hero & Rival!
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = "#fff6cc";
  ctx.shadowColor = color;
  ctx.shadowBlur = 24;
  ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(midTop, bandTop); ctx.lineTo(midBot, bandBot); ctx.stroke();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(midTop, bandTop); ctx.lineTo(midBot, bandBot); ctx.stroke();
  // Top & bottom glowing border rails
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(0, bandTop); ctx.lineTo(w, bandTop); ctx.stroke();
  ctx.strokeStyle = rivalColor;
  ctx.beginPath(); ctx.moveTo(0, bandBot); ctx.lineTo(w, bandBot); ctx.stroke();
  ctx.restore();
}

/**
 * Full-Bleed Sakuga Macro Eye-Shot Overlay (`cam.angle === "close-hero-eyes"` / `fx.cutinAlpha > 0.04`).
 *
 * Matches modern award-winning anime sakuga eye-cut-ins:
 *  - Tier 1 (Bespoke 16:9 macro eye art in `assets/isekai/eyes/<id>-eyes.jpg`): renders full-bleed
 *    with slow hypnotic zoom-in, chromatic micro-pulse, piercing horizontal anamorphic eye flare,
 *    animated jagged sumi-e ink slash framing bars, and drifting painterly white-hot sparks.
 *  - Tier 2 (Universal procedural fallback for the remaining 43 characters): auto-zooms 4.4× onto
 *    `getPortraitHeadAnchor()`'s eye line with Dutch tilt, midnight-indigo vs warm amber chiaroscuro
 *    split lighting, twin glowing concentric neon irises + crimson/cyan chromatic lower-lash glow,
 *    piercing horizontal anamorphic pupil flare, and double brushed black sumi-e ink slash bars!
 */
export function drawSakugaEyeCutin(ctx, w, h, state, eyeImg, portrait, color = "#7cf5e2", timeS = 0, {
  faceSign = 1,
  isEnemy = false,
} = {}) {
  const rawAlpha = state?.fx?.cutinAlpha || 0;
  if (!ctx || rawAlpha <= 0.04) return;
  const alpha = Math.min(1, rawAlpha * 1.48);
  const pulse = 0.86 + 0.14 * Math.sin(timeS * 28);
  const hasBespoke = !!(eyeImg && (eyeImg.naturalWidth || eyeImg.width) >= 64);

  // Helper: draw one rough hand-brushed jagged black sumi-e ink slash band across the stage
  const drawInkSlashBar = (yL, yR, thickness, jitterSeed) => {
    ctx.save();
    ctx.fillStyle = "#020205";
    ctx.beginPath();
    ctx.moveTo(-40, yL - thickness * 0.52);
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const x = -40 + (w + 80) * u;
      const jag = Math.sin(u * 19 + jitterSeed) * 3.8 + Math.cos(u * 37 + jitterSeed * 2) * 2.2;
      ctx.lineTo(x, lerp(yL, yR, u) - thickness * 0.5 + jag);
    }
    for (let i = steps; i >= 0; i--) {
      const u = i / steps;
      const x = -40 + (w + 80) * u;
      const jag = Math.sin(u * 23 + jitterSeed + 1.4) * 4.2 + Math.cos(u * 41 + jitterSeed) * 2.1;
      ctx.lineTo(x, lerp(yL, yR, u) + thickness * 0.5 + jag);
    }
    ctx.closePath();
    ctx.fill();
    // Crisp dry-brush hairline ink streaks alongside the torn edge
    ctx.strokeStyle = "#020205";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-20, yL - thickness * 0.62);
    ctx.lineTo(w + 20, yR - thickness * 0.58);
    ctx.moveTo(-20, yL + thickness * 0.64);
    ctx.lineTo(w + 20, yR + thickness * 0.60);
    ctx.stroke();
    ctx.restore();
  };

  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha * 1.15);

  // 1. Pitch-black obsidian stage blackout so the eyes command 100% of attention
  ctx.fillStyle = "#020205";
  ctx.fillRect(0, 0, w, h);

  // 2. Macro Eye Artwork Layer (Tier 1 bespoke 16:9 art OR Tier 2 universal 4.4× procedural eye-zoom)
  const zoom = 1.03 + Math.min(1, rawAlpha) * 0.085;
  const microX = Math.sin(timeS * 17) * 2.2;
  const microY = Math.cos(timeS * 13) * 1.4;
  const tiltRad = ((isEnemy ? 6.5 : -6.5) * Math.PI) / 180;

  ctx.save();
  if (hasBespoke) {
    const iw = eyeImg.naturalWidth || eyeImg.width;
    const ih = eyeImg.naturalHeight || eyeImg.height;
    const cover = Math.max(w / iw, h / ih) * zoom;
    const dw = iw * cover;
    const dh = ih * cover;
    ctx.translate(w * 0.5 + microX, h * 0.48 + microY);
    if (isEnemy) ctx.scale(-1, 1);
    ctx.drawImage(eyeImg, -dw * 0.5, -dh * 0.5, dw, dh);
    // Subtle chromatic RGB cel-vibration flash at peak intensity
    if (rawAlpha > 0.62) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = (rawAlpha - 0.62) * 0.36 * pulse;
      ctx.drawImage(eyeImg, -dw * 0.5 + 5, -dh * 0.5, dw, dh);
      ctx.restore();
    }
  } else if (portrait) {
    // Universal Tier-2 Sakuga Macro Eye-Shot for all remaining characters without a dedicated eye JPEG:
    // Lock 4.6× tight onto the character's REAL painted anime eyes (`anchor.cy + 0.048`),
    // apply dramatic Dutch tilt, midnight-indigo vs warm amber chiaroscuro split lighting,
    // and let the live horizontal anamorphic neon glint pierce right across their real pupils!
    const pw = portrait.width || portrait.naturalWidth || 1;
    const ph = portrait.height || portrait.naturalHeight || 1;
    const anchor = getPortraitHeadAnchor(portrait);
    const eyeCy = Math.min(0.26, anchor.cy + 0.048);
    const scale = (h * 4.65 * zoom) / Math.max(1, ph);
    const dw = pw * scale;
    const dh = ph * scale;

    ctx.translate(w * 0.5 + microX, h * 0.48 + microY);
    ctx.rotate(tiltRad);
    if (faceSign < 0) ctx.scale(-1, 1);
    ctx.filter = "contrast(1.26) saturate(1.32)";
    ctx.drawImage(portrait, -anchor.cx * dw, -eyeCy * dh, dw, dh);
    ctx.filter = "none";
    ctx.restore();

    // High-contrast chiaroscuro split lighting (midnight-indigo left shadow vs blazing warm amber-peach right shaft)
    ctx.save();
    const shadowGrad = ctx.createLinearGradient(0, 0, w * 0.66, h * 0.35);
    shadowGrad.addColorStop(0, "rgba(4, 10, 28, 0.86)");
    shadowGrad.addColorStop(0.54, "rgba(8, 16, 46, 0.58)");
    shadowGrad.addColorStop(0.72, "rgba(8, 16, 46, 0.0)");
    ctx.fillStyle = shadowGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = "screen";
    const warmGrad = ctx.createLinearGradient(w * 0.44, h * 0.12, w * 0.92, h * 0.85);
    warmGrad.addColorStop(0, "rgba(255, 166, 76, 0)");
    warmGrad.addColorStop(0.38, "rgba(255, 152, 68, 0.34)");
    warmGrad.addColorStop(0.68, "rgba(255, 224, 164, 0.28)");
    warmGrad.addColorStop(1, "rgba(255, 120, 64, 0)");
    ctx.fillStyle = warmGrad;
    ctx.fillRect(0, 0, w, h);

    // Soft horizontal neon aura sheen & crimson/cyan chromatic eye-band bloom (no guessed dot offsets!)
    const bandGlow = ctx.createLinearGradient(0, h * 0.34, 0, h * 0.62);
    bandGlow.addColorStop(0, "rgba(0,0,0,0)");
    bandGlow.addColorStop(0.45, `${color}44`);
    bandGlow.addColorStop(0.55, "rgba(255, 52, 92, 0.24)");
    bandGlow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = bandGlow;
    ctx.fillRect(0, h * 0.34, w, h * 0.28);
    ctx.restore();
    ctx.save();
  }
  ctx.restore();

  // 3. Live 60fps Piercing Horizontal Anamorphic Neon Eye-Glint Flare across both pupils!
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const flareTilt = isEnemy ? 0.06 : -0.05;
  const flareY = h * 0.47;
  ctx.translate(w * 0.5, flareY);
  ctx.rotate(flareTilt);
  const flareSpan = w * (0.72 + 0.32 * alpha);
  const outerFlare = ctx.createLinearGradient(-flareSpan * 0.5, 0, flareSpan * 0.5, 0);
  outerFlare.addColorStop(0, "rgba(0,0,0,0)");
  outerFlare.addColorStop(0.22, `${color}55`);
  outerFlare.addColorStop(0.5, `${color}cc`);
  outerFlare.addColorStop(0.78, `${color}55`);
  outerFlare.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = outerFlare;
  ctx.fillRect(-flareSpan * 0.5, -9 * pulse, flareSpan, 18 * pulse);
  // Crisp chromatic crimson/magenta micro-streak offset +3px vertically
  ctx.fillStyle = `rgba(255, 62, 118, ${0.28 * pulse})`;
  ctx.fillRect(-flareSpan * 0.42, 3, flareSpan * 0.84, 2.2);
  // Blazing white-hot razor core across the pupil axis
  const coreFlare = ctx.createLinearGradient(-flareSpan * 0.46, 0, flareSpan * 0.46, 0);
  coreFlare.addColorStop(0, "rgba(255,255,255,0)");
  coreFlare.addColorStop(0.3, "rgba(255,255,255,0.65)");
  coreFlare.addColorStop(0.5, "rgba(255,255,255,0.96)");
  coreFlare.addColorStop(0.7, "rgba(255,255,255,0.65)");
  coreFlare.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = coreFlare;
  ctx.fillRect(-flareSpan * 0.46, -1.6 * pulse, flareSpan * 0.92, 3.2 * pulse);
  ctx.restore();

  // 4. Drifting painterly white-hot ink highlight flecks & subtle embers on the lit side
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 7; i++) {
    const u = ((i * 0.173 + timeS * 0.45) % 1);
    const sx = w * (0.14 + ((i * 0.137 + u * 0.08) % 0.78));
    const sy = h * (0.24 + ((i * 0.191 - u * 0.14 + 1) % 0.48));
    const len = 10 + (i % 3) * 9;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(255, 250, 232, 0.72)" : `${color}cc`;
    ctx.lineWidth = i % 3 === 0 ? 2.4 : 1.5;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + len, sy - len * 0.55);
    ctx.stroke();
  }
  ctx.restore();

  // 5. Dynamic Pitch-Black Obsidian Framing & Jagged Sumi-e Ink Slash Bars (top forehead & lower jaw/HUD)
  const squeeze = (1 - Math.min(1, alpha)) * 28;
  const topDepth = hasBespoke ? h * 0.085 : h * 0.19;
  const botTop = hasBespoke ? h * 0.815 : h * 0.74;
  ctx.fillStyle = "#020205";
  // Top obsidian cap + diagonal cut
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, topDepth - 14 + squeeze);
  ctx.lineTo(0, topDepth + 24 + squeeze);
  ctx.closePath();
  ctx.fill();
  // Bottom obsidian cap (clean dark bed for skill kanji calligraphy without ever touching the eyes!)
  ctx.beginPath();
  ctx.moveTo(0, botTop + 18 - squeeze);
  ctx.lineTo(w, botTop - 22 - squeeze);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Signature jagged rough brushed black ink slash bars (like Reference #1's iconic double ink bars!)
  drawInkSlashBar(topDepth + 24 + squeeze, topDepth - 14 + squeeze, hasBespoke ? 18 : 28, 1.3);
  drawInkSlashBar(botTop + 16 - squeeze, botTop - 24 - squeeze, hasBespoke ? 20 : 30, 4.7);
  if (!hasBespoke) {
    drawInkSlashBar(botTop - 20 - squeeze, botTop - 52 - squeeze, 14, 8.2);
  }
  // Razor white painterly edge glint catching the bottom slash
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = "rgba(255, 252, 240, 0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.56, botTop - 8 - squeeze);
  ctx.lineTo(w * 0.82, botTop - 19 - squeeze);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/**
 * Draws a single anime fighter onto a 2D Canvas context:
 *  - Uses exact phase-locked `pose.stripFrame` when a 5-frame combat strip is available (ZERO GIF looping!).
 *  - Supports foreground/background perspective depth (`scaleMul`) for low-angle & over-the-shoulder cuts.
 *  - Standing/waiting fighters breathe subtly and hold steady martial guard with ZERO hand twitching!
 */
export function drawArticulatedFighter(ctx, sprite, pose, {
  cx, footY, heightPx, faceSign = 1, color = "#7cf5e2",
  timeS = 0, stance = "jade", isGhost = false, intentAura = null,
  stripFrames = null, scaleMul = 1,
} = {}) {
  const hasStrip = Array.isArray(stripFrames) && stripFrames.length >= 2;
  const frameIdx = hasStrip
    ? selectCombatStripFrame(pose, timeS, { frameCount: stripFrames.length })
    : (Number.isInteger(pose?.stripFrame) ? pose.stripFrame : 0);
  const activeSprite = hasStrip ? (stripFrames[frameIdx] || sprite) : sprite;
  if (!ctx || !activeSprite) return;
  const sw = activeSprite.width || activeSprite.naturalWidth || 1;
  const sh = activeSprite.height || activeSprite.naturalHeight || 1;
  if (sw < 2 || sh < 2) return;
  const aspect = sw / sh;
  // Scale strip frames by `scaleBoost` so overhead weapons/slash arcs extend upward without shrinking the fighter's standing body!
  const boost = hasStrip ? (stripFrames.scaleBoost || 1) : 1;
  const depthScale = Math.max(0.5, Math.min(1.65, scaleMul * (pose.scaleMul || 1)));
  const dh = heightPx * boost * depthScale;
  const dw = dh * aspect;

  // Gentle, natural martial-arts breathing when standing still (NO frantic twitching or looping!)
  const breath = Math.sin(timeS * 2.1 + (faceSign < 0 ? 1.4 : 0));
  const sway = Math.sin(timeS * 1.6 + (faceSign < 0 ? 0.7 : 0));
  const rootRot = ((pose.rotDeg || 0) * Math.PI) / 180;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, pose.alpha ?? 1));

  // 1. Dynamic contact shadow on arena floor (scales down when airborne)
  if (!isGhost) {
    const airFactor = Math.max(0.35, 1 + (pose.y || 0) / 260);
    ctx.save();
    ctx.fillStyle = "rgba(4, 12, 12, 0.56)";
    ctx.beginPath();
    ctx.ellipse(cx, footY + 4, (heightPx * 0.24 * depthScale) * airFactor, (heightPx * 0.048 * depthScale) * airFactor, 0, 0, Math.PI * 2);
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
    const bodyH = heightPx * depthScale;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const grad = ctx.createRadialGradient(cx, footY - bodyH * 0.45 + (pose.y || 0), bodyH * 0.08, cx, footY - bodyH * 0.45 + (pose.y || 0), bodyH * 0.58);
    grad.addColorStop(0, `${auraColor}66`);
    grad.addColorStop(0.6, `${auraColor}22`);
    grad.addColorStop(1, "transparent");
    ctx.globalAlpha = strength * 0.8;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, footY - bodyH * 0.45 + (pose.y || 0), bodyH * 0.58, 0, Math.PI * 2);
    ctx.fill();

    // Ground Qi ring for Jade / Awaken / Heavy intent
    ctx.strokeStyle = auraColor;
    ctx.lineWidth = 2.5 + strength * 2;
    ctx.globalAlpha = strength * 0.72;
    ctx.beginPath();
    ctx.ellipse(cx, footY - 2, bodyH * (0.31 + Math.sin(timeS * 4) * 0.025), bodyH * 0.06, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Mirror stance orbiting shards
    if (stance === "mirror") {
      for (let i = 0; i < 4; i++) {
        const a = timeS * 2.1 + (i * Math.PI) / 2;
        const ox = cx + Math.cos(a) * bodyH * 0.34;
        const oy = footY - bodyH * 0.48 + Math.sin(a) * bodyH * 0.14;
        ctx.fillStyle = "#e8f6ff";
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.moveTo(ox, oy - 7); ctx.lineTo(ox + 5, oy); ctx.lineTo(ox, oy + 7); ctx.lineTo(ox - 5, oy);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
  }

  // 3. Draw fighter cleanly with phase-locked semantic pose & continuous C¹ deformation (ZERO seam tearing, ZERO GIF jitter!)
  ctx.translate(cx, footY + (pose.y || 0));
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
  // For non-strip portraits, derive subtle semantic pose lean from `frameIdx` (1=coil back, 2=lunge, 3=slash, 4=flourish)
  const semanticTwist = hasStrip ? 0 : ([0, -10, 12, 16, 6][frameIdx % 5] || 0);
  const twist = (pose.torsoTwist || 0) + semanticTwist;
  const deformMul = hasStrip ? 0.30 : 0.92;
  const breathSy = 1 + breath * 0.013 - crouch * 0.14 * deformMul;
  const breathSx = 1 - breath * 0.008 + crouch * 0.10 * deformMul;
  const tiltRad = ((twist * 0.40 * deformMul) * Math.PI) / 180 + sway * 0.008;
  const shearX = Math.max(-0.24, Math.min(0.24, -twist * 0.006 * deformMul));

  ctx.save();
  ctx.rotate(tiltRad);
  ctx.transform(breathSx, 0, shearX, breathSy, 0, 0);
  ctx.drawImage(activeSprite, -dw * 0.5, -dh, dw, dh);
  ctx.restore();

  // 4. Clean Weapon Glow Arc ONLY during genuine strike swing (`weaponSwing > 0.05`)
  if (!isGhost && (pose.weaponSwing || 0) > 0.05) {
    ctx.save();
    ctx.filter = "none";
    ctx.globalCompositeOperation = "lighter";
    const bodyH = heightPx * depthScale;
    const sweepOffset = frameIdx === 3 ? 0.15 : frameIdx === 2 ? -0.25 : 0;
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 24;
    ctx.lineWidth = (hasStrip ? 9 : 14) * pose.weaponSwing;
    ctx.globalAlpha = (hasStrip ? 0.62 : 0.92) * pose.weaponSwing;
    ctx.beginPath();
    ctx.arc(bodyH * 0.18, -bodyH * 0.52, bodyH * 0.50, -Math.PI * 0.72 + sweepOffset, Math.PI * 0.28 + sweepOffset);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4 * pose.weaponSwing;
    ctx.beginPath();
    ctx.arc(bodyH * 0.18, -bodyH * 0.52, bodyH * 0.50, -Math.PI * 0.65 + sweepOffset, Math.PI * 0.22 + sweepOffset);
    ctx.stroke();
    ctx.restore();
  }

  // 5. Hexagonal Guard/Parry Qi Shield in front of fighter
  if (!isGhost && (pose.shield || 0) > 0.05) {
    ctx.save();
    ctx.filter = "none";
    ctx.globalCompositeOperation = "lighter";
    const bodyH = heightPx * depthScale;
    const sx = bodyH * 0.30;
    const sy = -bodyH * 0.52;
    const sr = bodyH * 0.34;
    ctx.globalAlpha = 0.78 * pose.shield;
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

/** Paint special Fight-Anime Cinema FX (Sumi-e impact frames, crater shockwaves, wind rings, delayed zanshin cuts, slashes, editorial cut flashes). */
export function drawCinemaFxLayer(ctx, w, h, state, color, rivalColor, timeS) {
  if (!ctx || !state) return;
  const { fx, cam, hero, enemy } = state;
  const activeColor = fx.cutinSide < 0 ? rivalColor : color;

  ctx.save();
  // 1. Award-Winning Ufotable / MAPPA Sumi-e B&W Sakuga Impact Frame!
  if (fx.sakugaBw) {
    ctx.fillStyle = "rgba(6, 8, 12, 0.84)";
    ctx.fillRect(0, 0, w, h);
    const cx = w * fx.impactX, cy = h * fx.impactY;
    // Jagged stark-white radial impact spikes
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const spread = i % 3 === 0 ? 0.055 : 0.022;
      const inner = 55 + (i % 2) * 35;
      const outer = w * 0.92;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a - spread) * outer, cy + Math.sin(a - spread) * outer);
      ctx.lineTo(cx + Math.cos(a + spread) * outer, cy + Math.sin(a + spread) * outer);
      ctx.closePath();
      ctx.fill();
    }
    // Stark curved calligraphy arc across clash center
    ctx.strokeStyle = activeColor;
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(cx - 40, cy + 20, h * 0.42, fx.slashAngle - 1.0, fx.slashAngle + 0.9);
    ctx.stroke();
  }

  ctx.globalCompositeOperation = "lighter";

  // 2. High-speed anime focus lines
  if (fx.speedLines > 0.05) {
    ctx.strokeStyle = "#ffffff";
    ctx.globalAlpha = 0.34 * fx.speedLines;
    for (let i = 0; i < 14; i++) {
      const y = ((i * 61 + timeS * 140) % h);
      const x0 = ((i * 211 - timeS * 1550) % w + w) % w;
      ctx.lineWidth = i % 3 === 0 ? 3.5 : 1.8;
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + 290, y); ctx.stroke();
    }
  }

  // 3. Concentric Aerial Wind Pressure Rings (Sky-Dive / Awaken / Breaker Vault)
  if (fx.windRings > 0.05) {
    const px = w * hero.x;
    const py = h * 0.62 + (hero.y || 0);
    ctx.strokeStyle = "#d4f8ff";
    ctx.globalAlpha = 0.55 * fx.windRings;
    for (let r = 0; r < 3; r++) {
      const rad = 60 + ((timeS * 340 + r * 85) % 210);
      ctx.lineWidth = 4 - r;
      ctx.beginPath();
      ctx.ellipse(px, py, rad, rad * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 4. Spirit Awaken / Ultimate rising Qi Pillar
  if (fx.qiPillar > 0.05) {
    const px = w * hero.x;
    const pw = 210 * fx.qiPillar;
    const grad = ctx.createLinearGradient(px - pw, 0, px + pw, 0);
    grad.addColorStop(0, "transparent");
    grad.addColorStop(0.28, `${activeColor}77`);
    grad.addColorStop(0.5, "#fff8d6dd");
    grad.addColorStop(0.72, `${activeColor}77`);
    grad.addColorStop(1, "transparent");
    ctx.globalAlpha = 0.88 * fx.qiPillar;
    ctx.fillStyle = grad;
    ctx.fillRect(px - pw, 0, pw * 2, h);
  }

  // 5. Healing Tea emerald petals & warm mist
  if (fx.teaMist > 0.05) {
    const px = w * hero.x;
    const py = h * 0.56;
    ctx.globalAlpha = 0.72 * fx.teaMist;
    for (let i = 0; i < 14; i++) {
      const a = timeS * 2.5 + i * 0.45;
      const rx = px + Math.cos(a) * (70 + (i % 3) * 32);
      const ry = py + Math.sin(a) * 45 - ((timeS * 80 + i * 24) % 180);
      ctx.fillStyle = i % 2 === 0 ? "#8ef5c8" : "#fff2b2";
      ctx.beginPath(); ctx.ellipse(rx, ry, 7, 3.5, a, 0, Math.PI * 2); ctx.fill();
    }
  }

  // 6. Ground-Shattering Impact Crater Ring!
  if (fx.craterRing > 0.05) {
    const cx = w * fx.impactX;
    const cy = h * 0.82;
    const p = Math.min(1, fx.craterRing);
    ctx.strokeStyle = activeColor;
    ctx.lineWidth = 10 * (1 - p * 0.5);
    ctx.globalAlpha = 0.82 * (1 - p * 0.65);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 70 + p * 340, 20 + p * 75, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 40 + p * 260, 12 + p * 52, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 7. Sweeping Anime Crescent & Razor Diagonal Slash Beams
  if (fx.slashActive > 0.05) {
    const cx = w * fx.impactX;
    const cy = h * fx.impactY;
    const len = w * 0.50;
    const dx = Math.cos(fx.slashAngle) * len;
    const dy = Math.sin(fx.slashAngle) * len;
    ctx.strokeStyle = activeColor;
    ctx.shadowColor = activeColor;
    ctx.shadowBlur = 30;
    ctx.lineWidth = 24 * fx.slashActive;
    ctx.globalAlpha = 0.84 * fx.slashActive;
    ctx.beginPath(); ctx.moveTo(cx - dx, cy - dy); ctx.lineTo(cx + dx, cy + dy); ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 8 * fx.slashActive;
    ctx.globalAlpha = fx.slashActive;
    ctx.beginPath(); ctx.moveTo(cx - dx * 0.92, cy - dy * 0.92); ctx.lineTo(cx + dx * 0.92, cy + dy * 0.92); ctx.stroke();
  }

  // 8. Delayed Zanshin Razor-Cut Finisher (classic Demon Slayer / samurai delayed slash burst!)
  if (fx.delayedSlash > 0.05) {
    const cx = w * enemy.x;
    const cy = h * 0.48;
    const str = Math.min(1.3, fx.delayedSlash);
    const len = w * 0.34 * str;
    ctx.strokeStyle = activeColor;
    ctx.shadowColor = activeColor;
    ctx.shadowBlur = 28;
    ctx.lineWidth = 10 * str;
    ctx.globalAlpha = Math.min(1, str);
    ctx.beginPath(); ctx.moveTo(cx - len, cy - len * 0.42); ctx.lineTo(cx + len, cy + len * 0.42); ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(cx - len * 1.05, cy - len * 0.44); ctx.lineTo(cx + len * 1.05, cy + len * 0.44); ctx.stroke();
    // Cross-flash bloom at the center of the delayed cut!
    if (str > 0.55) {
      ctx.beginPath(); ctx.moveTo(cx - len * 0.45, cy + len * 0.55); ctx.lineTo(cx + len * 0.45, cy - len * 0.55); ctx.stroke();
    }
  }

  // 9. Just-Parry Star Spark!
  if (fx.parryStar > 0.05) {
    const cx = w * fx.impactX, cy = h * fx.impactY;
    ctx.globalAlpha = fx.parryStar;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + timeS * 3;
      const r = (i % 2 === 0 ? 165 : 78) * fx.parryStar;
      ctx.fillStyle = i % 2 === 0 ? "#ffffff" : "#8ef5ff";
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.lineTo(cx + Math.cos(a + 0.14) * 18, cy + Math.sin(a + 0.14) * 18);
      ctx.lineTo(cx + Math.cos(a - 0.14) * 18, cy + Math.sin(a - 0.14) * 18);
      ctx.closePath(); ctx.fill();
    }
  }

  // 10. Guard-Break 14-Shard Shield Shatter Explosion!
  if (fx.shieldShatter > 0.05) {
    const cx = w * enemy.x - 45;
    const cy = h * 0.48;
    const p = fx.shieldShatter;
    ctx.globalAlpha = Math.max(0, 1 - p * 0.9);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.2;
      const dist = 35 + p * (230 + (i % 3) * 80);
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

  // 11. Phantom Mirage Decoy Burst
  if (fx.decoyBurst > 0.05) {
    const cx = w * 0.30, cy = h * 0.52;
    const p = Math.min(1, fx.decoyBurst);
    ctx.globalAlpha = Math.max(0, 1 - p);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const dist = 20 + p * 175;
      ctx.fillStyle = i % 2 === 0 ? "#d2a8ff" : "#ffd6ec";
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, 11, 5, a + p * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 12. Directional Impact Starburst & Shockwave Ring
  if (fx.impactBurst > 0.05) {
    const cx = w * fx.impactX, cy = h * fx.impactY;
    const str = Math.min(1.5, fx.impactBurst);
    ctx.strokeStyle = activeColor;
    ctx.lineWidth = 7 * str;
    ctx.globalAlpha = Math.min(1, str * 0.85);
    ctx.beginPath();
    ctx.ellipse(cx, cy, (1.4 - str * 0.4) * 145, (1.4 - str * 0.4) * 128, fx.slashAngle, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 12; i++) {
      const a = fx.slashAngle + (i / 12) * Math.PI * 2;
      const outer = (115 + (i % 2) * 90) * str;
      ctx.fillStyle = i % 2 === 0 ? "#ffffff" : activeColor;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.lineTo(cx + Math.cos(a + 0.08) * 20, cy + Math.sin(a + 0.08) * 20);
      ctx.lineTo(cx + Math.cos(a - 0.08) * 20, cy + Math.sin(a - 0.08) * 20);
      ctx.closePath(); ctx.fill();
    }
  }

  // 13. Aerial Vulnerable Target Reticle Lock on Rival!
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

  // 14. Crisp Screen Impact Flash + Editorial Camera-Cut Flash!
  const screenFlash = Math.max((cam.flash || 0) * 0.65, (cam.cutFlash || 0) * 0.48);
  if (screenFlash > 0.02) {
    ctx.fillStyle = "#ffffff";
    ctx.globalAlpha = Math.min(0.82, screenFlash);
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}
