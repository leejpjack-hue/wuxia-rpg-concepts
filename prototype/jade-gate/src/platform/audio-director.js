/**
 * Maps story and gameplay state transitions to procedural audio modes:
 * - select: menu, tea house waystation, arrival story dialogue
 * - roam*: calm atmospheric wuxia exploration tracks while walking the pass
 * - battle*: energetic Card Mode duel tracks per Act
 * - enemy-*: dedicated 32-bar signature battle themes for each key round enemy
 * - boss*: Act boss themes and pre-boss confrontation dialogue
 * - upgrade: between-encounter discipline/boon choices
 * - victory: quick-play victory or campaign boss resolution dialogue
 * - defeat: combat loss
 * - paused: combat pause
 */
export const ROAM_MUSIC_MODES = Object.freeze({
  "jade-gate": "roam",
  "bamboo-crossing": "roam-bamboo",
  "mount-canglan": "roam-canglan",
  "meridian-citadel": "roam-citadel",
  otherworld: "roam-otherworld",
});

export const ENEMY_MUSIC_MODES = Object.freeze({
  // 5 Act Bosses
  warden: "boss",
  "night-heron": "boss-heron",
  "lu-bu-rival": "boss-lubu",
  sovereign: "boss-sovereign",
  "zhao-min-rival": "boss-zhaomin",
  // 7 Key Round Enemies
  "ashen-priest": "enemy-ashen-priest",
  pugilist: "enemy-pugilist",
  "shadow-assassin": "enemy-shadow-assassin",
  "skiff-archer": "enemy-skiff-archer",
  "canglan-monk": "enemy-canglan-monk",
  "jade-sentinel": "enemy-jade-sentinel",
  "meridian-acolyte": "enemy-meridian-acolyte",
});

export function resolveMusicMode(event) {
  if (!event) return "select";
  const { current, boss, dialogueKey, stage, actId, enemyKind, enemyId } = event;
  const bossMode =
    actId === "bamboo-crossing" ? "boss-heron"
    : actId === "mount-canglan" ? "boss-lubu"
    : actId === "meridian-citadel" ? "boss-sovereign"
    : actId === "otherworld" ? "boss-zhaomin"
    : "boss";
  const battleMode =
    actId === "bamboo-crossing" ? "battle-bamboo"
    : actId === "mount-canglan" ? "battle-canglan"
    : actId === "meridian-citadel" ? "battle-citadel"
    : actId === "otherworld" ? "battle-otherworld"
    : "battle";

  if (current === "exploring") {
    return ROAM_MUSIC_MODES[actId] || "roam";
  }

  if (current === "playing") {
    const enemyTheme =
      (enemyKind && ENEMY_MUSIC_MODES[enemyKind]) ||
      (enemyId && ENEMY_MUSIC_MODES[enemyId]) ||
      null;
    if (enemyTheme) return enemyTheme;
    return boss ? bossMode : battleMode;
  }

  if (current === "dialogue") {
    const key = dialogueKey || stage;
    if (key === "warden-fall" || key === "heron-fall" || key?.endsWith("-fall")) return "victory";
    if (key === "warden-intro" || key === "heron-intro" || key?.endsWith("-intro")) return bossMode;
    if (key === "arrival" || key === "bamboo-arrival" || key?.endsWith("-arrival")) return "select";
    return "select";
  }

  if (current === "menu" || current === "waystation" || current === "map") {
    return "select";
  }

  if (current === "upgrade") {
    return "upgrade";
  }

  if (current === "paused") {
    return "paused";
  }

  if (current === "victory") {
    return "victory";
  }

  if (current === "defeat") {
    return "defeat";
  }

  return current || "select";
}

/** Maps domain events to an injected synth backend; no combat code imports Web Audio. */
export class AudioDirector {
  constructor(bus, backend, settings) {
    this.backend = backend;
    this.settings = settings;
    this.lastWarning = -Infinity;
    this.now = () => Date.now();
    backend.setAudioSettings(settings);
    this.off = [
      bus.on("audio:sfx", ({ type, param }) => {
        if (type === "enemy_windup") {
          const now = this.now();
          if (now - this.lastWarning < 120) return;
          this.lastWarning = now;
        }
        backend.playSfx(type, param);
      }),
      bus.on("state:changed", (event) => {
        backend.setMusicMode(resolveMusicMode(event));
      }),
      bus.on("settings:changed", (settings) => {
        this.settings = settings;
        backend.setAudioSettings(settings);
      }),
      bus.on("boss:phase", () => backend.playSfx("finisher")),
      bus.on("combat:evade", () => backend.playSfx("dodge")),
    ];
  }
  static resolveMusicMode(event) {
    return resolveMusicMode(event);
  }
  resolveMusicMode(event) {
    return resolveMusicMode(event);
  }
  unlock() {
    if (this.backend.audioStatus().state !== "running") {
      this.backend.resumeAudio();
      this.backend.setAudioSettings(this.settings);
    }
  }
  hidden() {
    this.backend.suspendAudio();
  }
  dispose() {
    this.off.forEach((off) => off());
    return this.backend.disposeAudio();
  }
}
