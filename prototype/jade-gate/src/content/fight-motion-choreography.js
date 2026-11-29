/**
 * Fight-motion-kit MCP authored & validated choreography for all characters and fight actions.
 * Every camera preset, ease curve, cut transition, impact archetype, density profile,
 * micro-frame action, FX hook, and mood ID comes directly from `leejpjack-hue/fight-motion-kit`
 * (`hm-studio-mcp` `hm_catalog_list` / `hm_show_validate`).
 */

export const FIGHT_MOTION_CATALOG_SOURCE = "leejpjack-hue/fight-motion-kit (hm-studio-mcp)";

/** Default fight-motion-kit specs per duel action (overridable per hero & stance). */
export const ACTION_MOTION_SPECS = Object.freeze({
  attack: {
    id: "action:attack",
    camera: { preset: "eye_push", ease: "punch_in", intensity: 1.1 },
    cut: { preset: "whip_cut", dur_s: 0.1, dir: 1 },
    impact: { archetype: "light_jab", angle: -0.2, frames: 1, strength: 0.85, recoil: 10 },
    densityProfile: "subtle_1f",
    microFrames: [
      { at: "start", frames: 1, action: "anticipation", dir: 1, strength: 0.9 },
      { at: "mid", frames: 2, action: "smear_lunge", dir: 1, strength: 1.05 },
    ],
    fxHooks: ["hit_orange", "smear_trail", "sparks"],
    mood: "neutral",
  },
  guard: {
    id: "action:guard",
    camera: { preset: "low_dive_under", ease: "recoil_settle", intensity: 0.95 },
    cut: { preset: "freeze_hold", dur_s: 0.12, dir: 1 },
    impact: { archetype: "blade_parry", angle: -0.6, frames: 2, strength: 1.1, recoil: 12 },
    densityProfile: "subtle_1f",
    microFrames: [
      { at: "start", frames: 1, action: "weight_shift", dir: -1, strength: 0.9 },
      { at: "end", frames: 1, action: "recoil_snap", dir: -1, strength: 0.8 },
    ],
    fxHooks: ["impact_white", "bg_flash_blue"],
    mood: "cold_steel",
  },
  tea: {
    id: "action:tea",
    camera: { preset: "pull_aftermath", ease: "sine", intensity: 0.85 },
    cut: { preset: "iris_focus", dur_s: 0.16, dir: 1 },
    impact: { archetype: "light_jab", angle: 0, frames: 0, strength: 0.5, recoil: 4 },
    densityProfile: "subtle_1f",
    microFrames: [
      { at: "mid", frames: 2, action: "cloth_tremor", dir: 1, strength: 0.7 },
    ],
    fxHooks: ["bg_flash_teal"],
    mood: "night_neon",
  },
  burst: {
    id: "action:burst",
    camera: { preset: "whip_A_to_B", ease: "whip", intensity: 1.3 },
    cut: { preset: "slash_wipe", dur_s: 0.14, dir: 1 },
    impact: { archetype: "light_jab", angle: -0.45, frames: 2, strength: 1.2, recoil: 15 },
    densityProfile: "anime_2f",
    microFrames: [
      { at: "start", frames: 2, action: "smear_lunge", dir: 1, strength: 1.25 },
      { at: "mid", frames: 2, action: "squash_hit", dir: 1, strength: 1.15 },
      { at: "end", frames: 1, action: "recoil_snap", dir: 1, strength: 0.9 },
    ],
    fxHooks: ["hit_orange", "speed_lines", "smear_trail", "sparks"],
    mood: "sunset_clash",
  },
  parry: {
    id: "action:parry",
    camera: { preset: "dutch_snap", ease: "snap", intensity: 1.25, nudge: { r: -4 } },
    cut: { preset: "white_flash", dur_s: 0.08, dir: 1 },
    impact: { archetype: "blade_parry", angle: -0.6, frames: 2, strength: 1.35, recoil: 16 },
    densityProfile: "anime_2f",
    microFrames: [
      { at: "start", frames: 2, action: "anticipation", dir: -1, strength: 1.1 },
      { at: "mid", frames: 2, action: "recoil_snap", dir: 1, strength: 1.2 },
    ],
    fxHooks: ["impact_white", "sparks", "flash_orange"],
    mood: "cold_steel",
  },
  signature: {
    id: "action:signature",
    camera: { preset: "upward_inside", ease: "spring", intensity: 1.28 },
    cut: { preset: "slash_wipe", dur_s: 0.14, dir: 1 },
    impact: { archetype: "heavy_slam", angle: -1.15, frames: 3, strength: 1.45, recoil: 18 },
    densityProfile: "anime_2f",
    microFrames: [
      { at: "start", frames: 2, action: "anticipation", dir: 1, strength: 1.15 },
      { at: "mid", frames: 2, action: "smear_lunge", dir: 1, strength: 1.3 },
      { at: "end", frames: 1, action: "recoil_snap", dir: 1, strength: 1.0 },
    ],
    fxHooks: ["hit_orange", "speed_lines", "smear_trail", "flash_orange"],
    mood: "sunset_clash",
  },
  technique: {
    id: "action:technique",
    camera: { preset: "ecu_fist_lens", ease: "punch_in", intensity: 1.35 },
    cut: { preset: "zoom_smash", dur_s: 0.14, dir: 1 },
    impact: { archetype: "heavy_slam", angle: 1.25, frames: 3, strength: 1.55, recoil: 22 },
    densityProfile: "sakuga_dense",
    microFrames: [
      { at: "start", frames: 2, action: "anticipation", dir: 1, strength: 1.2 },
      { at: "mid", frames: 2, action: "smear_lunge", dir: 1, strength: 1.35 },
      { at: "end", frames: 2, action: "squash_hit", dir: 1, strength: 1.3 },
    ],
    fxHooks: ["hit_orange", "hitstop_2f", "speed_lines", "smear_trail", "sparks"],
    mood: "sunset_clash",
  },
  ultimate: {
    id: "action:ultimate",
    camera: { preset: "dutch_spiral", ease: "whip", intensity: 1.55, nudge: { r: -6 } },
    cut: { preset: "impact_invert_cut", dur_s: 0.12, dir: 1 },
    impact: { archetype: "ko_finisher", angle: 0.0, frames: 4, strength: 1.85, recoil: 28 },
    densityProfile: "sakuga_dense",
    microFrames: [
      { at: "start", frames: 2, action: "anticipation", dir: 1, strength: 1.35 },
      { at: "mid", frames: 2, action: "smear_lunge", dir: 1, strength: 1.5 },
      { at: "end", frames: 2, action: "squash_hit", dir: 1, strength: 1.45 },
    ],
    fxHooks: ["hit_pink", "impact_white", "exposure_warm_crush", "speed_lines", "smear_trail", "sparks"],
    mood: "crimson_fury",
  },
  aerial: {
    id: "action:aerial",
    camera: { preset: "upward_inside", ease: "spring", intensity: 1.38 },
    cut: { preset: "slash_wipe", dur_s: 0.14, dir: 1 },
    impact: { archetype: "heavy_slam", angle: -1.15, frames: 2, strength: 1.35, recoil: 18 },
    densityProfile: "anime_2f",
    microFrames: [
      { at: "start", frames: 2, action: "anticipation", dir: 1, strength: 1.15 },
      { at: "mid", frames: 2, action: "smear_lunge", dir: 1, strength: 1.35 },
      { at: "end", frames: 1, action: "recoil_snap", dir: 1, strength: 1.0 },
    ],
    fxHooks: ["hit_orange", "speed_lines", "smear_trail", "sparks"],
    mood: "cold_steel",
  },
  awaken: {
    id: "action:awaken",
    camera: { preset: "ecu_jitter", ease: "spring", intensity: 1.25 },
    cut: { preset: "iris_focus", dur_s: 0.16, dir: 1 },
    impact: { archetype: "blade_parry", angle: 0, frames: 1, strength: 0.9, recoil: 8 },
    densityProfile: "anime_2f",
    microFrames: [
      { at: "start", frames: 2, action: "weight_shift", dir: 1, strength: 1.0 },
      { at: "mid", frames: 2, action: "cloth_tremor", dir: 1, strength: 1.2 },
    ],
    fxHooks: ["bg_flash_teal", "sparks"],
    mood: "night_neon",
  },
  breaker: {
    id: "action:breaker",
    camera: { preset: "high_dive", ease: "punch_in", intensity: 1.45 },
    cut: { preset: "zoom_smash", dur_s: 0.14, dir: 1 },
    impact: { archetype: "heavy_slam", angle: 1.25, frames: 3, strength: 1.7, recoil: 24 },
    densityProfile: "sakuga_dense",
    microFrames: [
      { at: "start", frames: 2, action: "anticipation", dir: 1, strength: 1.25 },
      { at: "mid", frames: 2, action: "squash_hit", dir: 1, strength: 1.4 },
    ],
    fxHooks: ["hit_orange", "hitstop_2f", "shake", "sparks"],
    mood: "sunset_clash",
  },
  mirage: {
    id: "action:mirage",
    camera: { preset: "dutch_snap", ease: "whip", intensity: 1.4, nudge: { r: -5 } },
    cut: { preset: "whip_cut", dur_s: 0.12, dir: 1 },
    impact: { archetype: "blade_parry", angle: -0.45, frames: 2, strength: 1.3, recoil: 16 },
    densityProfile: "sakuga_dense",
    microFrames: [
      { at: "start", frames: 2, action: "smear_lunge", dir: 1, strength: 1.4 },
      { at: "mid", frames: 2, action: "recoil_snap", dir: -1, strength: 1.15 },
    ],
    fxHooks: ["impact_white", "speed_lines", "smear_trail", "flash_pink"],
    mood: "night_neon",
  },
  counter: {
    id: "action:counter",
    camera: { preset: "eye_orbit", ease: "whip", intensity: 1.15 },
    cut: { preset: "whip_cut", dur_s: 0.1, dir: -1 },
    impact: { archetype: "light_jab", angle: -0.2, frames: 1, strength: 0.95, recoil: 12 },
    densityProfile: "anime_2f",
    microFrames: [
      { at: "start", frames: 1, action: "anticipation", dir: -1, strength: 0.95 },
      { at: "mid", frames: 2, action: "smear_lunge", dir: -1, strength: 1.1 },
    ],
    fxHooks: ["hit_orange", "smear_trail"],
    mood: "neutral",
  },
  "counter-special": {
    id: "action:counter-special",
    camera: { preset: "ecu_jitter", ease: "punch_in", intensity: 1.4 },
    cut: { preset: "impact_invert_cut", dur_s: 0.1, dir: -1 },
    impact: { archetype: "ko_finisher", angle: 1.25, frames: 3, strength: 1.65, recoil: 24 },
    densityProfile: "sakuga_dense",
    microFrames: [
      { at: "start", frames: 2, action: "anticipation", dir: -1, strength: 1.2 },
      { at: "mid", frames: 2, action: "squash_hit", dir: -1, strength: 1.35 },
    ],
    fxHooks: ["hit_pink", "hitstop_2f", "speed_lines", "shake"],
    mood: "crimson_fury",
  },
});

/** Hero-specific fight-motion-kit signature camera/cut/mood overrides. */
export const HERO_MOTION_OVERRIDES = Object.freeze({
  "zhao-yun": {
    camera: { preset: "whip_A_to_B", ease: "whip", intensity: 1.35 },
    cut: { preset: "slash_wipe", dur_s: 0.14, dir: 1 },
    mood: "cold_steel",
    ultimateMood: "night_neon",
  },
  "lu-zhishen": {
    camera: { preset: "high_dive", ease: "punch_in", intensity: 1.4 },
    cut: { preset: "zoom_smash", dur_s: 0.14, dir: 1 },
    impact: { archetype: "heavy_slam", angle: 1.25, frames: 3, strength: 1.6, recoil: 24 },
    mood: "sunset_clash",
    ultimateMood: "sunset_clash",
  },
  "hu-sanniang": {
    camera: { preset: "eye_orbit", ease: "spring", intensity: 1.32 },
    cut: { preset: "slash_wipe", dur_s: 0.12, dir: 1 },
    mood: "crimson_fury",
    ultimateMood: "crimson_fury",
  },
  "lu-bu": {
    camera: { preset: "dutch_spiral", ease: "whip", intensity: 1.5, nudge: { r: -6 } },
    cut: { preset: "impact_invert_cut", dur_s: 0.12, dir: 1 },
    impact: { archetype: "ko_finisher", angle: 1.25, frames: 4, strength: 1.85, recoil: 28 },
    mood: "crimson_fury",
    ultimateMood: "crimson_fury",
  },
  "guan-yu": {
    camera: { preset: "low_rise", ease: "smooth", intensity: 1.35 },
    cut: { preset: "slash_wipe", dur_s: 0.14, dir: 1 },
    mood: "cold_steel",
  },
  "nie-yinniang": {
    camera: { preset: "dutch_snap", ease: "snap", intensity: 1.3 },
    cut: { preset: "iris_focus", dur_s: 0.14, dir: 1 },
    mood: "night_neon",
  },
});

/** Stance camera/mood flavor overrides for main-character selectable motion styles. */
export const STANCE_MOTION_OVERRIDES = Object.freeze({
  jade: null,
  gale: {
    camera: { preset: "whip_A_to_B", ease: "whip", intensity: 1.38 },
    mood: "sunset_clash",
  },
  mirror: {
    camera: { preset: "dutch_snap", ease: "recoil_settle", intensity: 1.22 },
    mood: "cold_steel",
  },
});

const specCache = new Map();

/** O(1) memoized fight-motion-kit choreography resolver for any hero + action + stance. */
export function motionSpecFor(heroId, action = "attack", stance = "jade") {
  const key = `${heroId || "default"}:${action}:${stance || "jade"}`;
  if (specCache.has(key)) return specCache.get(key);
  const base = ACTION_MOTION_SPECS[action] || ACTION_MOTION_SPECS.attack;
  const heroOv = HERO_MOTION_OVERRIDES[heroId];
  const stanceOv = STANCE_MOTION_OVERRIDES[stance];
  const isHeavyAction = action === "technique" || action === "signature" || action === "ultimate" || action === "burst";
  const spec = {
    ...base,
    id: key,
    camera: {
      ...base.camera,
      ...(heroOv && isHeavyAction ? heroOv.camera : null),
      ...(stanceOv && action !== "tea" ? stanceOv.camera : null),
    },
    cut: {
      ...base.cut,
      ...(heroOv && (action === "technique" || action === "signature") ? heroOv.cut : null),
    },
    impact: {
      ...base.impact,
      ...(heroOv?.impact && isHeavyAction ? heroOv.impact : null),
    },
    mood:
      action === "ultimate" && heroOv?.ultimateMood
        ? heroOv.ultimateMood
        : stanceOv?.mood && action !== "tea"
          ? stanceOv.mood
          : heroOv?.mood && isHeavyAction
            ? heroOv.mood
            : base.mood,
  };
  const frozen = Object.freeze(spec);
  specCache.set(key, frozen);
  return frozen;
}
