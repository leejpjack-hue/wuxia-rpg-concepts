/**
 * Deterministic runtime adapter for `leejpjack-hue/fight-motion-kit`
 * (hm-studio-mcp camera curves, 24fps 1–2f sakuga micro-frames, impact studio,
 * and cut transitions). Zero network calls, zero external dependencies.
 */

export const CAMERA_PRESET_CURVES = Object.freeze({
  low_rise: { y: { type: "lerp", a: 110, b: 0 }, s: { type: "lerp", a: 1.32, b: 1.12 } },
  eye_orbit: { x: { type: "lerp", a: -64, b: 64 }, r: { type: "lerp", a: -3, b: 3 }, s: { type: "const", v: 1.14 } },
  eye_push: { y: { type: "lerp", a: 0, b: 36 }, s: { type: "lerp", a: 1.12, b: 1.28 } },
  ecu_jitter: { s: { type: "saw", a: 1.04, b: 1.14, period_s: 0.4 }, x: { type: "saw", a: -10, b: 10, period_s: 0.4 } },
  low_dive_under: { s: { type: "const", v: 1.22 }, y: { type: "lerp", a: -42, b: -12 } },
  upward_inside: { s: { type: "lerp", a: 1.3, b: 1.18 }, y: { type: "lerp", a: 48, b: 18 }, r: { type: "lerp", a: 4, b: 1 } },
  whip_A_to_B: { x: { type: "lerp", a: -96, b: 96 }, s: { type: "lerp", a: 1.18, b: 1.26 }, r: { type: "lerp", a: -4, b: 3 } },
  dutch_snap: { r: { type: "lerp", a: -7, b: 2 }, s: { type: "lerp", a: 1.16, b: 1.32 } },
  ecu_fist_lens: { s: { type: "lerp", a: 1.2, b: 1.44 }, x: { type: "lerp", a: -24, b: 34 } },
  high_dive: { y: { type: "lerp", a: -60, b: 28 }, s: { type: "lerp", a: 1.28, b: 1.14 }, r: { type: "lerp", a: 3, b: -2 } },
  pull_aftermath: { s: { type: "lerp", a: 1.24, b: 1.02 }, y: { type: "lerp", a: 16, b: 0 } },
  dutch_spiral: { r: { type: "lerp", a: -8, b: 6 }, s: { type: "lerp", a: 1.16, b: 1.36 }, x: { type: "lerp", a: -40, b: 40 } },
  static_hold: { x: { type: "const", v: 0 }, y: { type: "const", v: 0 }, s: { type: "const", v: 1.04 }, r: { type: "const", v: 0 } },
});

export const VALID_EASES = Object.freeze([
  "linear", "smooth", "sine", "ease_in", "ease_out",
  "snap", "spring", "whip", "punch_in", "recoil_settle",
]);

export const VALID_CUTS = Object.freeze([
  "freeze_hold", "white_flash", "whip_cut",
  "slash_wipe", "impact_invert_cut", "zoom_smash", "iris_focus",
]);

export const VALID_MOODS = Object.freeze([
  "neutral", "sunset_clash", "night_neon", "crimson_fury", "cold_steel",
]);

export const IMPACT_ARCHETYPES = Object.freeze({
  light_jab: { id: "light_jab", type: "hit_orange", strength: 0.75, frames: 1, recoil: 7, dur: 0.16, angle: -0.2 },
  heavy_slam: { id: "heavy_slam", type: "hit_orange", strength: 1.5, frames: 3, recoil: 20, dur: 0.28, angle: 1.25 },
  blade_parry: { id: "blade_parry", type: "impact_white", strength: 1.25, frames: 2, recoil: 14, dur: 0.22, angle: -0.6 },
  ko_finisher: { id: "ko_finisher", type: "hit_pink", strength: 1.85, frames: 4, recoil: 26, dur: 0.34, angle: 0.0 },
});

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const round4 = (v) => Math.round((Number.isFinite(v) ? v : 0) * 10000) / 10000;

/** Direct port of fight-motion-kit `cameraEase(kind, u)`. */
export function cameraEase(kind, u) {
  const t = clamp01(Number.isFinite(+u) ? +u : 0);
  if (kind === "linear") return t;
  if (kind === "sine") return 0.5 - 0.5 * Math.cos(Math.PI * t);
  if (kind === "ease_in") return t * t * t;
  if (kind === "ease_out") return 1 - Math.pow(1 - t, 3);
  if (kind === "snap") {
    const hold = 0.7;
    if (t <= hold) return 0;
    const k = (t - hold) / (1 - hold);
    return k * k * (3 - 2 * k);
  }
  if (kind === "spring") {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return 1 - Math.exp(-6.2 * t) * Math.cos(Math.PI * 2.5 * t);
  }
  if (kind === "whip" || kind === "expo_in_out") {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return t < 0.5 ? Math.pow(2, 16 * t - 8) / 2 : 1 - Math.pow(2, -16 * t + 8) / 2;
  }
  if (kind === "punch_in") {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    const fast = 1 - Math.pow(1 - Math.min(1, t * 1.65), 3);
    const kick = Math.sin(Math.min(1, t * 1.45) * Math.PI) * 0.12 * (1 - t);
    return fast + kick;
  }
  if (kind === "recoil_settle") {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    const settle = 1 - Math.pow(1 - t, 2.5);
    const dip = -0.18 * Math.sin(t * Math.PI * 1.8) * Math.exp(-3.4 * t);
    return settle + dip;
  }
  return t * t * (3 - 2 * t);
}

function evalChannel(ch, u, tl) {
  if (!ch) return 0;
  if (ch.type === "const") return ch.v;
  if (ch.type === "lerp") return ch.a + (ch.b - ch.a) * u;
  if (ch.type === "saw") return ch.a + (ch.b - ch.a) * ((Math.max(0, tl) % ch.period_s) / ch.period_s);
  return 0;
}

/** Evaluates a fight-motion-kit camera pose { x, y, s, r } at normalized progress u in [0, 1]. */
export function evaluateCameraPose(cameraSpec, u = 1, durationS = 0.6, sideSign = 1) {
  const cam = cameraSpec || {};
  const curves = CAMERA_PRESET_CURVES[cam.preset] || CAMERA_PRESET_CURVES.static_hold;
  const ease = cam.ease || "smooth";
  const intensity = Number.isFinite(+cam.intensity) ? Math.max(0.2, Math.min(2.2, +cam.intensity)) : 1;
  const shaped = cameraEase(ease, u);
  const tl = clamp01(Number.isFinite(+u) ? +u : 0) * Math.max(0.05, +durationS || 0.6);
  const rawX = evalChannel(curves.x, shaped, tl) * intensity * sideSign;
  const rawY = evalChannel(curves.y, shaped, tl) * intensity;
  const rawR = evalChannel(curves.r, shaped, tl) * intensity * sideSign;
  const baseS = curves.s ? evalChannel(curves.s, shaped, tl) : 1.06;
  const nudge = cam.nudge || {};
  const x = rawX + (Number.isFinite(+nudge.x) ? +nudge.x * sideSign : 0);
  const y = rawY + (Number.isFinite(+nudge.y) ? +nudge.y : 0);
  const r = rawR + (Number.isFinite(+nudge.r) ? +nudge.r * sideSign : 0);
  const s = Math.max(
    1,
    1 + (baseS - 1) * intensity + (Number.isFinite(+nudge.s) ? +nudge.s : 0),
    1 + Math.abs(Math.sin((r * Math.PI) / 180)) * 0.45,
  );
  return { x: round4(x), y: round4(y), s: round4(s), r: round4(r) };
}

/** Direct port of fight-motion-kit 24fps 1–2f stepped micro-frame resolver. */
export function resolveMicroFrameAt(microFrames, localT, atomDur, fps = 24) {
  if (!Array.isArray(microFrames) || !microFrames.length) return null;
  const dur = +atomDur || 0;
  const lt = +localT;
  if (!(dur > 0) || !Number.isFinite(lt) || lt < -1e-6 || lt >= dur + 1e-6) return null;
  const rate = Number.isFinite(+fps) && +fps > 0 ? +fps : 24;
  const frameDur = 1 / rate;
  for (let i = 0; i < microFrames.length; i++) {
    const mf = microFrames[i];
    if (!mf || typeof mf !== "object") continue;
    const frames = Math.min(3, Math.max(1, Math.round(+mf.frames || 2)));
    const span = Math.min(frames * frameDur, dur * 0.45);
    const maxW0 = Math.max(0, dur - span);
    let w0 = 0;
    if (mf.at === "end") w0 = maxW0;
    else if (mf.at === "mid") w0 = Math.min(maxW0, Math.max(0, dur * 0.42 - span / 2));
    else if (typeof mf.at === "number" && Number.isFinite(mf.at)) w0 = Math.min(maxW0, Math.max(0, mf.at * dur));
    const w1 = Math.min(dur, w0 + span);
    if (lt < w0 - 1e-6 || lt >= w1 - 1e-6) continue;
    const fIdx = Math.min(frames - 1, Math.max(0, Math.floor((lt - w0) / Math.max(1e-4, span / frames))));
    const dir = +mf.dir < 0 ? -1 : 1;
    const str = Math.min(2, Math.max(0.25, Number.isFinite(+mf.strength) ? +mf.strength : 1));
    const stepW = fIdx === 0 ? 1 : fIdx === 1 ? 0.62 : 0.32;
    let dx = 0, dy = 0, sx = 1, sy = 1, skewX = 0, rotDeg = 0;
    const act = mf.action || "anticipation";
    if (act === "anticipation") {
      dx = -14 * dir * str * stepW; dy = 9 * str * stepW;
      sx = 1 + 0.055 * str * stepW; sy = 1 - 0.06 * str * stepW;
      skewX = -0.055 * dir * str * stepW;
    } else if (act === "smear_lunge") {
      dx = 22 * dir * str * stepW; dy = -4 * str * stepW;
      sx = 1 + 0.1 * str * stepW; sy = 1 - 0.075 * str * stepW;
      skewX = 0.105 * dir * str * stepW;
    } else if (act === "squash_hit") {
      if (fIdx === 0) {
        dx = 6 * dir * str; dy = 14 * str; sx = 1 + 0.11 * str; sy = 1 - 0.12 * str; skewX = 0.03 * dir * str;
      } else {
        dx = -4 * dir * str; dy = -6 * str; sx = 1 - 0.05 * str; sy = 1 + 0.065 * str; skewX = -0.02 * dir * str;
      }
    } else if (act === "recoil_snap") {
      dx = -12 * dir * str * stepW; dy = 4 * str * stepW;
      sx = 1 - 0.03 * str * stepW; sy = 1 + 0.04 * str * stepW;
      rotDeg = -2.2 * dir * str * stepW;
    } else if (act === "weight_shift") {
      dx = 9 * dir * str * stepW; dy = 6 * str * stepW;
      sx = 1 + 0.03 * str * stepW; sy = 1 - 0.03 * str * stepW;
      skewX = 0.035 * dir * str * stepW;
    } else if (act === "cloth_tremor") {
      const alt = fIdx % 2 === 0 ? 1 : -1;
      dx = 5 * alt * dir * str; dy = -3 * alt * str;
      sx = 1 + 0.02 * str; sy = 1 - 0.015 * str;
      skewX = 0.025 * alt * dir * str;
    }
    return {
      active: true,
      action: act,
      frameIndex: fIdx,
      frameCount: frames,
      dx: round4(dx), dy: round4(dy),
      sx: round4(sx), sy: round4(sy),
      skewX: round4(skewX), rotDeg: round4(rotDeg),
    };
  }
  return null;
}

/** Resolve cut transition state from fight-motion-kit cut-transitions.js. */
export function resolveCutTransition(cutSpec, u = 0.5) {
  if (!cutSpec || !VALID_CUTS.includes(cutSpec.preset)) return null;
  const t = clamp01(Number.isFinite(+u) ? +u : 0.5);
  const peak = round4(1 - Math.abs(t * 2 - 1));
  const dir = cutSpec.dir < 0 ? -1 : 1;
  return {
    preset: cutSpec.preset,
    dur_s: Number.isFinite(+cutSpec.dur_s) ? Math.max(0.04, Math.min(0.5, +cutSpec.dur_s)) : 0.14,
    dir,
    u: round4(t),
    peak,
  };
}

/** Compute deterministic CSS variables for a DuelCinematic phase from a MotionKitSpec. */
export function motionKitPhaseVars(spec, phase, sideSign = 1) {
  if (!spec) return null;
  const phaseProgress = {
    prepare: 0.12, focus: 0.45, strike: 0.78, impact: 1.0,
    reply: 0.35, "counter-focus": 0.5, counter: 0.82, "counter-impact": 1.0,
    flash: 0.8,
  }[phase] ?? 0.5;
  const cam = evaluateCameraPose(spec.camera, phaseProgress, 0.65, sideSign);
  const mfTime = phase === "prepare" || phase === "focus" ? 0.02
    : phase === "strike" || phase === "counter" ? 0.28
    : phase === "impact" || phase === "counter-impact" ? 0.56
    : 0.62;
  const mf = resolveMicroFrameAt(spec.microFrames, mfTime, 0.65, 24);
  const impact = IMPACT_ARCHETYPES[spec.impact?.archetype] || IMPACT_ARCHETYPES.light_jab;
  const hitstopMs = Math.round(((spec.impact?.frames ?? impact.frames) / 24) * 1000);
  const angleDeg = round4(((spec.impact?.angle ?? impact.angle) * 180) / Math.PI);
  return {
    cam,
    microFrame: mf,
    cut: resolveCutTransition(spec.cut, phase === "impact" || phase === "counter-impact" ? 0.5 : 0.25),
    mood: VALID_MOODS.includes(spec.mood) ? spec.mood : "neutral",
    impactId: impact.id,
    hitstopMs,
    angleDeg,
    recoilPx: round4((spec.impact?.recoil ?? impact.recoil) * sideSign),
  };
}
