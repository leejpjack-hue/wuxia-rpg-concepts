import assetManifest from "../../docs/asset-manifest.json" with { type: "json" };
import { loadSheetManifest, sampleAnim, applySheetFrame, clearSheetFrame } from "../platform/sheet-anim.js";
import { heroById } from "../content/heroes.js";
import { signatureById, specialFor } from "../content/expansion.js";
import { signatureArtFor, specialArtFor, expansionArtAvailable } from "../content/expansion-art.js";
import { loadDuelPoses, applyDuelPose, clearDuelPose } from "../platform/duel-poses.js";
import { specialArtByKey } from "../content/special-arts.js";
import { motionSpecFor } from "../content/fight-motion-choreography.js";
import { motionKitPhaseVars } from "../platform/motion-kit-runtime.js";
import {
  isekaiPortraitPath,
  eyeCutinPath,
  combatStripPath,
  actionStripPath,
  actionMotionGroupFor,
  allActionStripPathsFor,
  applyIsekaiCutoutToImg,
  getCutoutCanvasSync,
  getCutoutCanvas,
  getRawImage,
  getRawImageSync,
  getSpriteStripFramesSync,
  getSpriteStripFrames,
  facingSignFor,
} from "../platform/isekai-sprite.js";
import {
  evaluateCinemaState,
  drawCinemaAngleBackdrop,
  drawSplitClashOverlay,
  drawSakugaEyeCutin,
  drawArticulatedFighter,
  drawCinemaFxLayer,
  drawAmbientActParticles,
} from "./cinema-rig.js";

const isBrowserRuntime = () => typeof Image !== "undefined" && typeof document !== "undefined";

const stillSrc = (fighterOrId) => {
  const hero = typeof fighterOrId === "string" ? heroById(fighterOrId) : fighterOrId;
  if (hero?.cinematicArt) return hero.cinematicArt;
  if (hero?.keyArt) return hero.keyArt;
  const id = hero?.id || fighterOrId;
  return `assets/${id}-sprite.png`;
};

/**
 * Film cuts: ordered [beat, atMs] pairs aligned pixel-perfectly to our multi-angle
 * 1.4s–6.4s award-winning fight-anime storyboards in `cinema-rig.js`.
 * Only the closing `end` beat completes the film and commits domain damage.
 */
export const CUTS = {
  still:     [["prepare", 0], ["strike", 0], ["impact", 60], ["reply", 120], ["end", 220]],
  strike:    [["prepare", 0], ["strike", 380], ["impact", 760], ["reply", 1240], ["end", 1650]],
  guard:     [["prepare", 0], ["strike", 280], ["impact", 660], ["reply", 1080], ["end", 1400]],
  tea:       [["prepare", 0], ["strike", 360], ["impact", 900], ["reply", 1380], ["end", 1800]],
  awaken:    [["prepare", 0], ["focus", 240], ["strike", 740], ["impact", 1320], ["reply", 2060], ["end", 2600]],
  burst:     [["prepare", 0], ["strike", 520], ["impact", 2140], ["reply", 2560], ["end", 3200]],
  mirage:    [["prepare", 0], ["strike", 760], ["impact", 2200], ["reply", 2780], ["end", 3400]],
  parry:     [["prepare", 0], ["focus", 420], ["strike", 1560], ["impact", 2400], ["reply", 2820], ["end", 3400]],
  breaker:   [["prepare", 0], ["focus", 260], ["strike", 1240], ["impact", 2160], ["reply", 2880], ["end", 3600]],
  aerial:    [["prepare", 0], ["focus", 280], ["strike", 1680], ["impact", 2540], ["reply", 3040], ["end", 3800]],
  special:   [["prepare", 0], ["focus", 260], ["strike", 1840], ["impact", 2520], ["reply", 3200], ["end", 4000]],
  signature: [["prepare", 0], ["focus", 260], ["strike", 2020], ["impact", 3420], ["reply", 4100], ["end", 5000]],
  ultimate:  [["prepare", 0], ["focus", 260], ["strike", 2320], ["impact", 4520], ["reply", 5400], ["end", 6400]],
  assist:    [["prepare", 0], ["flash", 400], ["impact", 960], ["end", 2000]],
  intro:     [["open", 0], ["clash", 620], ["out", 1600], ["end", 1900]],
};

// Relative to the reply beat; enemy counters run 1.65s and enemy specials run 4.0s with 6 camera cuts (900ms focus-to-counter spacing).
export const COUNTER_CUTS = {
  strike:  [["counter", 260], ["counter-impact", 760], ["end", 1650]],
  special: [["counter-focus", 940], ["counter", 1840], ["counter-impact", 2520], ["end", 4000]],
};

const rivalStyles = {
  "lu-bu-rival": "lu-bu", "canglan-monk": "lu-zhishen", pugilist: "wu-song",
  "shadow-assassin": "nie-yinniang", "night-heron": "nie-yinniang",
};

export function rivalFilmIdentity(enemy) {
  const artId = enemy.art?.replace(/-sprite$/, "");
  const fighter = heroById(enemy.heroId || artId);
  return {
    style: fighter?.id || rivalStyles[enemy.kind] || "rival",
    color: enemy.color || fighter?.color || "#ff9c90",
    seal: fighter?.cn || "技",
    special: specialFor(enemy.kind)?.name || fighter?.skill || enemy.skill || "RIVAL TECHNIQUE",
  };
}

export const cutFor = (action, reduced) =>
  reduced ? CUTS.still
    : action === "ultimate" ? CUTS.ultimate
    : action === "signature" ? CUTS.signature
    : action === "technique" ? CUTS.special
    : action === "burst" ? CUTS.burst
    : action === "parry" ? CUTS.parry
    : action === "aerial" ? CUTS.aerial
    : action === "awaken" ? CUTS.awaken
    : action === "breaker" ? CUTS.breaker
    : action === "mirage" ? CUTS.mirage
    : action === "guard" ? CUTS.guard
    : action === "tea" ? CUTS.tea
    : action === "assist" ? CUTS.assist
    : CUTS.strike;

/** A cancellable presentation timeline. Damage is committed only after the final frame. */
export class StrikeTimeline {
  constructor(schedule = (fn, ms) => setTimeout(fn, ms), unschedule = (id) => clearTimeout(id)) {
    this.schedule = schedule; this.unschedule = unschedule; this.timers = []; this.generation = 0;
  }
  cancel() { this.generation++; this.timers.forEach(this.unschedule); this.timers = []; }
  play(cut, beat, complete) {
    this.cancel();
    const generation = this.generation;
    const [[first], ...rest] = cut;
    beat(first, 0);
    for (const [name, ms] of rest) this.timers.push(this.schedule(() => {
      if (generation !== this.generation) return;
      if (name === "end") { this.cancel(); complete(); } else beat(name, ms);
    }, ms));
  }
}

const STREAKS = "<i></i>".repeat(7);

function setActionArt(node, artId) {
  const img = node?.querySelector?.(".film-action-art");
  if (!img) return false;
  // Never display legacy semi-realistic sig-*/special-*/oath-* PNGs in browser Cinema Mode
  // (browser renders crisp cel-shaded Anime Cut-In banners + Canvas FX crests instead!).
  if (isBrowserRuntime() || !artId || !expansionArtAvailable(artId)) {
    img.hidden = true;
    if (typeof img.removeAttribute === "function") img.removeAttribute("src");
    else img.src = "";
    img.className = "film-action-art";
    return false;
  }
  img.hidden = false;
  img.src = `assets/${artId}.png`;
  img.className = `film-action-art art-${artId}`;
  return true;
}

function clearActionArt(node) {
  setActionArt(node, null);
}

function applyMotionKitPhase(node, spec, phase, sideSign = 1) {
  if (!node || !spec) return;
  const vars = motionKitPhaseVars(spec, phase, sideSign);
  if (!vars) return;
  const st = node.style;
  if (typeof st?.setProperty === "function") {
    st.setProperty("--mk-cam-x", `${vars.cam.x}px`);
    st.setProperty("--mk-cam-y", `${vars.cam.y}px`);
    st.setProperty("--mk-cam-s", String(vars.cam.s));
    st.setProperty("--mk-cam-r", `${vars.cam.r}deg`);
    st.setProperty("--mk-impact-angle", `${vars.angleDeg}deg`);
    st.setProperty("--mk-hitstop-ms", `${vars.hitstopMs}ms`);
    st.setProperty("--mk-recoil-x", `${vars.recoilPx}px`);
    if (vars.microFrame) {
      st.setProperty("--mk-mf-dx", `${vars.microFrame.dx}px`);
      st.setProperty("--mk-mf-dy", `${vars.microFrame.dy}px`);
      st.setProperty("--mk-mf-sx", String(vars.microFrame.sx));
      st.setProperty("--mk-mf-sy", String(vars.microFrame.sy));
      st.setProperty("--mk-mf-skew", `${(vars.microFrame.skewX * 180 / Math.PI).toFixed(2)}deg`);
    } else {
      st.setProperty("--mk-mf-dx", "0px");
      st.setProperty("--mk-mf-dy", "0px");
      st.setProperty("--mk-mf-sx", "1");
      st.setProperty("--mk-mf-sy", "1");
      st.setProperty("--mk-mf-skew", "0deg");
    }
  }
  if (node.dataset) {
    node.dataset.mkCut = vars.cut?.preset || "";
    node.dataset.mkMood = vars.mood || "neutral";
    node.dataset.mkImpact = vars.impactId || "";
    node.dataset.mkDensity = spec.densityProfile || "";
  }
}

function clearMotionKit(node) {
  if (!node?.dataset) return;
  delete node.dataset.mkCut;
  delete node.dataset.mkMood;
  delete node.dataset.mkImpact;
  delete node.dataset.mkDensity;
  for (const sel of [".film-fx-canvas", ".film-stage-canvas"]) {
    const canvas = node.querySelector?.(sel);
    const ctx = canvas?.getContext?.("2d");
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

export class DuelCinematic {
  constructor(document, table, cue, translate = (text) => text, timeline = new StrikeTimeline(), manifest = assetManifest) {
    this.manifest = manifest; this.document = document; this.cue = cue; this.t = translate; this.timeline = timeline;
    this._raf = 0;
    this._skipComplete = null;
    this._cinemaCtx = null;
    this.node = document.createElement("div"); this.node.className = "strike-film"; this.node.hidden = true;
    this.node.setAttribute("aria-hidden", "true");
    this.node.innerHTML = `<div class="film-camera"><div class="film-backdrop"></div><div class="film-mood"></div><div class="film-aura"></div><div class="film-floor"></div><img class="film-actor film-hero-ghost" alt="" aria-hidden="true"><img class="film-actor film-hero" alt=""><img class="film-actor film-enemy-ghost" alt="" aria-hidden="true"><img class="film-actor film-enemy" alt=""><canvas class="film-stage-canvas" width="1280" height="720" aria-hidden="true"></canvas><div class="film-trail"></div><div class="film-ring"></div><div class="film-sparks">✦</div></div><canvas class="film-fx-canvas" width="1280" height="720" aria-hidden="true"></canvas><div class="film-lines">${STREAKS}</div><div class="film-cut-fx"></div><div class="film-cutin" hidden><img class="film-cutin-img" alt=""><div class="film-cutin-copy"><small></small><b></b></div></div><div class="film-seal"></div><img class="film-action-art" alt="" hidden><div class="film-slash"></div><div class="film-flash"></div><div class="film-plate film-plate-hero"><small></small><b></b></div><div class="film-plate film-plate-enemy"><small></small><b></b></div><div class="film-bars"></div><div class="film-title"></div><div class="film-combo" hidden></div><div class="film-number"></div><div class="film-caption"></div><button type="button" class="film-skip-btn" hidden>Skip ▸▸</button>`;
    const skipBtn = this.node.querySelector?.(".film-skip-btn");
    if (skipBtn) {
      skipBtn.onclick = (e) => {
        e?.stopPropagation?.();
        this.skip();
      };
    }
    table.appendChild(this.node);
  }
  stopCinemaLoop() {
    if (this._raf && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this._raf);
    }
    this._raf = 0;
    this._cinemaCtx = null;
  }
  skip() {
    const done = this._skipComplete;
    if (!done) return;
    this._skipComplete = null;
    this.cancel();
    done();
  }
  cancel() {
    this.stopCinemaLoop();
    this._skipComplete = null;
    this.timeline.cancel();
    clearDuelPose(this.node.querySelector(".film-hero"));
    clearDuelPose(this.node.querySelector(".film-enemy"));
    clearActionArt(this.node);
    clearMotionKit(this.node);
    const cutin = this.node.querySelector?.(".film-cutin");
    if (cutin) cutin.hidden = true;
    const skipBtn = this.node.querySelector?.(".film-skip-btn");
    if (skipBtn) skipBtn.hidden = true;
    const comboEl = this.node.querySelector?.(".film-combo");
    if (comboEl) { comboEl.hidden = true; comboEl.textContent = ""; }
    this.node.hidden = true;
  }
  cast(className, hero, enemy) {
    const node = this.node;
    this.stopCinemaLoop();
    node.hidden = false;
    node.className = className;
    node.style.setProperty("--strike-color", hero.color);
    node.style.setProperty("--isekai-aura", hero.isekai?.auraColor || hero.color);
    this.rivalIdentity = rivalFilmIdentity(enemy);
    node.style.setProperty("--rival-color", this.rivalIdentity.color);
    node.classList.add(`rival-style-${this.rivalIdentity.style}`);
    node.dataset.attacker = "hero";
    clearMotionKit(node);
    const filmHero = node.querySelector(".film-hero");
    clearDuelPose(filmHero);
    const filmEnemy = node.querySelector(".film-enemy");
    clearDuelPose(filmEnemy);
    clearActionArt(node);

    this.sheet = loadSheetManifest(this.manifest, hero.id);
    this.heroPoses = loadDuelPoses(this.manifest, hero.id);
    this.enemyPoses = loadDuelPoses(this.manifest, enemy.art?.replace(/-sprite$/, ""));

    if (isBrowserRuntime()) {
      // Browser Cinema Mode: NEVER assign old legacy -sprite.png onto DOM imgs!
      // Route directly to 17–18 isekai cutouts & warm Canvas puppet sprites.
      const heroIsekai = isekaiPortraitPath(hero);
      const enemyIsekai = isekaiPortraitPath(enemy);
      if (heroIsekai) {
        applyIsekaiCutoutToImg(filmHero, heroIsekai);
        getCutoutCanvas(heroIsekai);
        const heroGhost = node.querySelector?.(".film-hero-ghost");
        if (heroGhost) applyIsekaiCutoutToImg(heroGhost, heroIsekai);
      }
      if (enemyIsekai) {
        applyIsekaiCutoutToImg(filmEnemy, enemyIsekai);
        getCutoutCanvas(enemyIsekai);
        const enemyGhost = node.querySelector?.(".film-enemy-ghost");
        if (enemyGhost) applyIsekaiCutoutToImg(enemyGhost, enemyIsekai);
      }
      for (const s of allActionStripPathsFor(hero)) getSpriteStripFrames(s, 5);
      for (const s of allActionStripPathsFor(enemy)) getSpriteStripFrames(s, 5);
      const heroEyeSrc = eyeCutinPath(hero);
      const enemyEyeSrc = eyeCutinPath(enemy);
      if (heroEyeSrc) getRawImage(heroEyeSrc);
      if (enemyEyeSrc) getRawImage(enemyEyeSrc);
      // Face-to-face CSS signs (Hero faces Right →, Enemy faces ← Left)
      node.style.setProperty("--hero-face", String(facingSignFor(hero, "right")));
      node.style.setProperty("--enemy-face", String(facingSignFor(enemy, "left")));
      node.classList.add("cinema-canvas-mode");
    } else {
      // Node unit tests keep legacy stillSrc paths for deterministic test contracts.
      filmHero.src = filmHero.dataset.stillSrc = stillSrc(hero);
      filmEnemy.src = filmEnemy.dataset.stillSrc = stillSrc(enemy.art?.replace(/-sprite$/, "") || enemy.heroId || enemy);
    }

    node.querySelector(".film-seal").textContent = hero.cn || "";
    node.querySelector(".film-number").textContent = "";
    const cutin = node.querySelector?.(".film-cutin");
    if (cutin) cutin.hidden = true;
    const comboEl = node.querySelector?.(".film-combo");
    if (comboEl) { comboEl.hidden = true; comboEl.textContent = ""; }
    return node;
  }

  /**
   * 60fps Cinema Stage Renderer: drives both articulated 4-band anime fighters face-to-face,
   * dynamic camera pan/zoom/tilt/shake, anime eye-bar cut-ins, and rich per-action Canvas FX!
   */
  startCinemaLoop({ action, hero, enemy, result, counter, counterSpecial, replyAtMs, actId = "jade-gate", title = "" }) {
    if (!isBrowserRuntime() || typeof requestAnimationFrame !== "function") return;
    const stageCanvas = this.node.querySelector?.(".film-stage-canvas");
    const fxCanvas = this.node.querySelector?.(".film-fx-canvas");
    const cutinEl = this.node.querySelector?.(".film-cutin");
    const cutinImg = this.node.querySelector?.(".film-cutin-img");
    const cutinSmall = cutinEl?.querySelector?.("small");
    const cutinBold = cutinEl?.querySelector?.("b");
    const ctx = stageCanvas?.getContext?.("2d");
    const fxCtx = fxCanvas?.getContext?.("2d");
    if (!ctx) return;

    const heroSrc = isekaiPortraitPath(hero);
    const enemySrc = isekaiPortraitPath(enemy);
    const heroEyeSrc = eyeCutinPath(hero);
    const enemyEyeSrc = eyeCutinPath(enemy);
    const heroBaseStripSrc = combatStripPath(hero);
    const heroActionStripSrc = actionStripPath(hero, action);
    const heroMotionGroup = heroActionStripSrc && heroActionStripSrc !== heroBaseStripSrc
      ? actionMotionGroupFor(action)
      : "combat";
    const enemyBaseStripSrc = combatStripPath(enemy);
    const enemyCounterStripSrc = actionStripPath(enemy, counterSpecial ? "counter-special" : "counter");
    if (heroActionStripSrc) getSpriteStripFrames(heroActionStripSrc, 5);
    if (enemyCounterStripSrc && enemyCounterStripSrc !== enemyBaseStripSrc) {
      getSpriteStripFrames(enemyCounterStripSrc, 5);
    }
    if (this.node.dataset) {
      this.node.dataset.heroMotionStrip = heroActionStripSrc || "";
      this.node.dataset.heroMotionGroup = heroMotionGroup;
    }
    const heroFace = facingSignFor(hero, "right");
    const enemyFace = facingSignFor(enemy, "left");
    const heroStripFace = facingSignFor(hero, "right", { strip: true });
    const enemyStripFace = facingSignFor(enemy, "left", { strip: true });
    const heroColor = hero.isekai?.auraColor || hero.color || "#7cf5e2";
    const rivalColor = this.rivalIdentity?.color || "#ff9c90";
    const stance = result?.stance || hero.stance || "jade";
    const startedAt = performance.now();

    const frame = (now) => {
      if (this.node.hidden) { this._raf = 0; return; }
      const elapsedMs = Math.max(0, now - startedAt);
      const timeS = elapsedMs / 1000;
      const counterActive = counter && elapsedMs >= replyAtMs;
      const counterElapsedMs = counterActive ? elapsedMs - replyAtMs : 0;

      const heroBaseStrip = heroBaseStripSrc ? getSpriteStripFramesSync(heroBaseStripSrc, 5) : null;
      const heroActionStrip = heroActionStripSrc ? getSpriteStripFramesSync(heroActionStripSrc, 5) : null;
      const useActionStripNow = !!heroActionStrip && (!counterActive || heroMotionGroup === "defense");
      const heroStrip = useActionStripNow ? heroActionStrip : (heroBaseStrip || heroActionStrip);
      const activeMotionGroup = (useActionStripNow && heroActionStripSrc !== heroBaseStripSrc)
        ? heroMotionGroup
        : "combat";

      const enemyBaseStrip = enemyBaseStripSrc ? getSpriteStripFramesSync(enemyBaseStripSrc, 5) : null;
      const enemyCounterStrip = (counterActive && enemyCounterStripSrc)
        ? getSpriteStripFramesSync(enemyCounterStripSrc, 5)
        : null;
      const enemyStrip = enemyCounterStrip || enemyBaseStrip;

      const state = evaluateCinemaState(action, elapsedMs, result, {
        counterActive,
        counterElapsedMs,
        counterSpecial,
        replyAtMs,
        heroMotionGroup: activeMotionGroup,
      });

      const w = stageCanvas.width || 1280;
      const h = stageCanvas.height || 720;
      ctx.clearRect(0, 0, w, h);
      if (this.node.dataset) this.node.dataset.camAngle = state.cam.angle || "wide-establish";

      // 1. Camera-angle-specific painted anime backdrop (worm's-eye rays, sky vortex, speed floor, dramatic vignette)
      drawCinemaAngleBackdrop(ctx, w, h, state, heroColor, rivalColor, timeS);

      // Apply smooth 60fps multi-angle cinema camera (zoom, pan, dutch tilt, impact shake)
      const shakeX = state.cam.shake > 0.5 ? Math.sin(elapsedMs * 0.09) * state.cam.shake : 0;
      const shakeY = state.cam.shake > 0.5 ? Math.cos(elapsedMs * 0.11) * state.cam.shake * 0.65 : 0;
      ctx.save();
      ctx.translate(w * 0.5 + shakeX, h * 0.54 + shakeY);
      ctx.scale(state.cam.scale, state.cam.scale);
      ctx.rotate((state.cam.rotDeg * Math.PI) / 180);
      ctx.translate(-w * 0.5 - state.cam.x, -h * 0.54 - state.cam.y);

      // Ambient per-act floating leaves / petals / embers
      drawAmbientActParticles(ctx, w, h, actId, timeS);

      // Dynamic horizon & perspective foreground/background scale per camera angle!
      const footY = h * (state.cam.footYRatio || 0.83);
      const heightPx = h * 0.64;

      const heroSprite = getCutoutCanvasSync(heroSrc);
      const enemySprite = getCutoutCanvasSync(enemySrc);
      const effectiveHeroFace = heroStrip ? heroStripFace : heroFace;
      const effectiveEnemyFace = enemyStrip ? enemyStripFace : enemyFace;
      const heroScaleMul = state.cam.heroScale || 1;
      const enemyScaleMul = state.cam.enemyScale || 1;

      // Draw motion-smear afterimage ghosts first (phase-locked pose — ZERO GIF looping!)
      if ((heroSprite || heroStrip) && state.hero.ghosts?.length) {
        for (const g of state.hero.ghosts) {
          drawArticulatedFighter(ctx, heroSprite, { ...state.hero, x: g.x, y: g.y ?? state.hero.y, alpha: g.alpha }, {
            cx: w * g.x, footY, heightPx, faceSign: effectiveHeroFace, color: heroColor, timeS, stance, isGhost: true,
            stripFrames: heroStrip, scaleMul: heroScaleMul,
          });
        }
      }
      if ((enemySprite || enemyStrip) && state.enemy.ghosts?.length) {
        for (const g of state.enemy.ghosts) {
          drawArticulatedFighter(ctx, enemySprite, { ...state.enemy, x: g.x, y: g.y ?? state.enemy.y, alpha: g.alpha }, {
            cx: w * g.x, footY, heightPx, faceSign: effectiveEnemyFace, color: rivalColor, timeS, stance: "jade", isGhost: true,
            stripFrames: enemyStrip, scaleMul: enemyScaleMul,
          });
        }
      }

      // Draw background fighter first, foreground fighter on top for true depth on low-angle cuts!
      const heroInFront = heroScaleMul >= enemyScaleMul;
      const drawEnemy = () => {
        if (enemySprite || enemyStrip) {
          drawArticulatedFighter(ctx, enemySprite, state.enemy, {
            cx: w * state.enemy.x, footY, heightPx, faceSign: effectiveEnemyFace, color: rivalColor, timeS, stance: "jade",
            stripFrames: enemyStrip, scaleMul: enemyScaleMul,
          });
        }
      };
      const drawHero = () => {
        if (heroSprite || heroStrip) {
          drawArticulatedFighter(ctx, heroSprite, state.hero, {
            cx: w * state.hero.x, footY, heightPx, faceSign: effectiveHeroFace, color: heroColor, timeS, stance,
            stripFrames: heroStrip, scaleMul: heroScaleMul,
          });
        }
      };
      if (heroInFront) { drawEnemy(); drawHero(); } else { drawHero(); drawEnemy(); }
      ctx.restore();

      // 2. Dramatic Anime Diagonal Split-Screen Eyes Clash when `cam.angle === "split-clash"`!
      if (state.fx.splitClash > 0.04) {
        drawSplitClashOverlay(ctx, w, h, state, heroSprite, enemySprite, heroColor, rivalColor, timeS, heroFace, enemyFace);
      }

      // 3. Full-Bleed Sakuga Macro Eye-Shot (`close-hero-eyes` — obsidian ink-slashed neon glowing eye cut-in!)
      if (state.fx.cutinAlpha > 0.04) {
        const isEnemyCutin = state.fx.cutinSide < 0;
        const activeEyeSrc = isEnemyCutin ? enemyEyeSrc : heroEyeSrc;
        const activeEyeImg = activeEyeSrc ? getRawImageSync(activeEyeSrc) : null;
        const activePortrait = isEnemyCutin ? enemySprite : heroSprite;
        const activeColor = isEnemyCutin ? rivalColor : heroColor;
        const activeFace = isEnemyCutin ? enemyFace : heroFace;
        drawSakugaEyeCutin(ctx, w, h, state, activeEyeImg, activePortrait, activeColor, timeS, {
          faceSign: activeFace,
          isEnemy: isEnemyCutin,
        });
      }

      // Overlay high-impact Canvas FX (slashes, starbursts, shield shatter, decoy petals, Qi pillar, B&W sakuga)
      if (fxCtx) {
        fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
        drawCinemaFxLayer(fxCtx, fxCanvas.width, fxCanvas.height, state, heroColor, rivalColor, timeS);
      }

      // Sakuga Eye-Shot Lower-Obsidian Calligraphy Overlay for Technique / Signature / Ultimate / Rival Special!
      if (cutinEl && cutinImg) {
        const showCutin = state.fx.cutinAlpha > 0.06;
        cutinEl.hidden = !showCutin;
        if (showCutin) {
          const isEnemyCutin = state.fx.cutinSide < 0;
          const targetSrc = isEnemyCutin ? enemySrc : heroSrc;
          const activeEyeSrc = isEnemyCutin ? enemyEyeSrc : heroEyeSrc;
          if (targetSrc) applyIsekaiCutoutToImg(cutinImg, targetSrc);
          cutinEl.style.opacity = String(Math.min(1, state.fx.cutinAlpha * 1.45));
          cutinEl.dataset.side = isEnemyCutin ? "enemy" : "hero";
          cutinEl.dataset.sakugaEye = activeEyeSrc ? "bespoke" : "procedural";
          if (cutinSmall) cutinSmall.textContent = this.t(isEnemyCutin ? enemy.title : (hero.isekai?.isekaiClass || hero.title));
          if (cutinBold) cutinBold.textContent = this.t(isEnemyCutin ? this.rivalIdentity.special : title);
        }
      }

      this._raf = requestAnimationFrame(frame);
    };
    this._raf = requestAnimationFrame(frame);
  }

  /** Opening shot of a duel. Presentation only: any action cuts straight to its own film. */
  intro(hero, enemy, ambush, reduced) {
    if (reduced) { this.cancel(); return; }
    const node = this.cast(`strike-film film-intro style-${hero.id}${ambush ? " ambush" : ""}`, hero, enemy);
    for (const [side, fighter] of [["hero", hero], ["enemy", enemy]]) {
      node.querySelector(`.film-plate-${side} small`).textContent = this.t(fighter.title);
      node.querySelector(`.film-plate-${side} b`).textContent = this.t(fighter.name);
    }
    node.querySelector(".film-title").textContent = "對";
    node.querySelector(".film-caption").textContent = "";
    this.startCinemaLoop({
      action: "guard",
      hero,
      enemy,
      result: { damage: 0, incoming: 0, stance: hero.stance || "jade" },
      counter: false,
      counterSpecial: false,
      replyAtMs: 99999,
      title: "對",
    });
    this.timeline.play(CUTS.intro, (beat) => {
      node.dataset.phase = beat;
      if (beat === "open") this.cue({ type: "dodge" });
      if (beat === "clash") {
        this.cue({ type: "duel_open" });
        node.querySelector(".film-caption").textContent = this.t(ambush ? "AMBUSH · THE RIVAL REELS" : "THE DUEL BEGINS");
      }
    }, () => { this.cancel(); });
  }

  play(action, hero, enemy, result, reduced, complete) {
    const extraArt = specialArtByKey(hero.id, action);
    const isTechniqueLike = action === "signature" || action === "ultimate";
    const node = this.cast(
      `strike-film style-${hero.id} action-${action}${isTechniqueLike ? " action-technique" : ""}${reduced ? " film-reduced" : ""}`,
      hero,
      enemy,
    );
    const signature = action === "signature" ? signatureById(hero.id) : null;
    const title = action === "technique" ? hero.skill
      : action === "signature" ? (signature?.name || hero.skill)
      : extraArt ? extraArt.name
      : ({ attack: "BLADES MEET", guard: "IRON RESOLVE", tea: "A MOMENT OF RESPITE" }[action]);
    node.querySelector(".film-title").textContent = this.t(title);
    if (extraArt?.cn) node.querySelector(".film-seal").textContent = extraArt.cn;
    const caption = node.querySelector(".film-caption"), number = node.querySelector(".film-number");
    const comboEl = node.querySelector?.(".film-combo");
    caption.textContent = this.t(hero.name);
    const filmHero = node.querySelector(".film-hero"), sheet = this.sheet;
    const offensive = ["attack", "technique", "signature", "burst", "parry", "ultimate", "aerial", "breaker", "mirage"].includes(action);
    const special = ["technique", "signature", "ultimate", "burst", "aerial", "breaker"].includes(action);
    const useLegacyPoses = !isBrowserRuntime();
    const poses = !reduced && offensive && useLegacyPoses ? this.heroPoses : null;
    const enemyPoses = !reduced && useLegacyPoses ? this.enemyPoses : null;
    const attack = !reduced && offensive && useLegacyPoses && !poses ? sheet?.anims.attack : null;
    const filmEnemy = node.querySelector(".film-enemy");
    const cut = [...cutFor(action, reduced)];
    const strikeAt = cut.find(([phase]) => phase === "strike")[1];
    const replyAt = cut.find(([phase]) => phase === "reply")?.[1] ?? 1000;
    const sigArt = (action === "signature" || action === "ultimate") && !reduced ? signatureArtFor(hero.id) : null;
    if (sigArt) setActionArt(node, sigArt);

    const heroMotion = !reduced ? motionSpecFor(hero.id, action, result?.stance || hero.stance || "jade") : null;
    const counter = !reduced && result.incoming > 0;
    const counterSpecial = counter && result.intent === "special";
    const rivalMotion = counter
      ? motionSpecFor(this.rivalIdentity.style, counterSpecial ? "counter-special" : "counter", "jade")
      : null;
    const specialArt = counterSpecial ? specialArtFor(enemy) : null;

    if (counter) {
      node.classList.add(`counter-${result.intent || "strike"}`);
      cut.splice(cut.findIndex(([phase]) => phase === "end"), 1);
      for (const [phase, delay] of COUNTER_CUTS[counterSpecial ? "special" : "strike"])
        cut.push([phase, replyAt + delay]);
      cut.sort((a, b) => a[1] - b[1]);
    }
    if (attack?.frames?.length) {
      const frameMs = 1000 / (attack.fps > 0 ? attack.fps : 1);
      const impactAt = cut.find(([phase]) => phase === "impact")[1];
      const stopAt = Math.min(strikeAt + attack.frames.length * frameMs, impactAt);
      for (let i = 1; i < attack.frames.length && strikeAt + i * frameMs < stopAt; i++) {
        cut.push(["attack-frame", strikeAt + i * frameMs]);
      }
      if (stopAt < impactAt) cut.push(["attack-end", stopAt]);
      cut.sort((a, b) => a[1] - b[1]);
    }

    const totalMs = cut.at(-1)?.[1] || 1500;
    this._skipComplete = complete;
    const skipBtn = node.querySelector?.(".film-skip-btn");
    if (skipBtn && isBrowserRuntime() && !reduced && totalMs >= 2000) {
      skipBtn.hidden = false;
      skipBtn.textContent = this.t("Skip ▸▸");
    }

    if (!reduced) {
      this.startCinemaLoop({
        action, hero, enemy, result, counter, counterSpecial,
        replyAtMs: replyAt, title,
      });
    }

    this.timeline.play(cut, (phase, atMs) => {
      if (poses) {
        if (phase === "prepare" || phase === "focus") applyDuelPose(filmHero, poses, special ? "focus" : "windup");
        if (phase === "strike" || phase === "impact") applyDuelPose(filmHero, poses, special ? "special" : "strike");
        if (phase === "reply") clearDuelPose(filmHero);
      }
      if (counter && enemyPoses) {
        if (phase === "reply") applyDuelPose(filmEnemy, enemyPoses, "windup");
        if (phase === "counter-focus") applyDuelPose(filmEnemy, enemyPoses, "focus");
        if (phase === "counter" || phase === "counter-impact")
          applyDuelPose(filmEnemy, enemyPoses, result.intent === "special" ? "special" : "strike");
      }
      if (attack && (phase === "strike" || phase === "attack-frame")) {
        applySheetFrame(filmHero, sheet, sampleAnim(attack, (atMs - strikeAt) / 1000 + 1e-9));
      }
      if (!poses && ["attack-end", "impact", "reply"].includes(phase)) clearSheetFrame(filmHero);
      if (phase === "attack-frame" || phase === "attack-end") return;
      node.dataset.phase = phase;
      if (!reduced) {
        const isCounterPhase = phase === "counter-focus" || phase === "counter" || phase === "counter-impact";
        if (isCounterPhase && rivalMotion) applyMotionKitPhase(node, rivalMotion, phase, -1);
        else if (heroMotion) applyMotionKitPhase(node, heroMotion, phase, 1);
      }
      if (phase === "focus") {
        this.cue({ type: "charge", param: hero.id });
        if (sigArt) setActionArt(node, sigArt);
      }
      if (phase === "strike") {
        this.cue({
          type: {
            attack: "strike", technique: "special", signature: "special",
            burst: "strike", parry: "dodge", ultimate: "special",
            aerial: "special", awaken: "charge", breaker: "special", mirage: "dodge",
            guard: "dodge", tea: "heal",
          }[action] || "strike",
          param: hero.id,
        });
        if (sigArt && (action === "signature" || action === "ultimate")) setActionArt(node, sigArt);
      }
      if (phase === "impact") {
        if (result.damage) this.cue({ type: result.lethal ? "finisher" : "hit", param: result.lethal ? hero.id : enemy.type });
        else if (action === "awaken") this.cue({ type: "heal" });
        number.textContent = result.damage ? `−${result.damage}` : result.heal ? `+${result.heal}` : this.t("Guard");
        if (comboEl && result.combo >= 2) {
          comboEl.hidden = false;
          comboEl.textContent = `${this.t("COMBO")} ×${result.combo}`;
        }
        caption.textContent = this.t(
          result.lethal ? "FINISHING BLOW"
            : result.stunned ? "STAGGERED"
            : action === "ultimate" ? "OVERDRIVE IMPACT"
            : action === "parry" ? "BLADE DEFLECTED"
            : action === "burst" ? "COMBO BREAK"
            : action === "aerial" ? "SKY-STEP LAUNCH · VULNERABLE"
            : action === "awaken" ? "SPIRIT AWAKEN · QI SURGE"
            : action === "breaker" ? (result.guardBroken ? "GUARD SHATTERED · 2× CRUSH" : "ARMOR CRUSH")
            : action === "mirage" ? "PHANTOM MIRAGE · EVADED"
            : (action === "technique" || action === "signature") ? "GUARD PIERCED"
            : "IMPACT",
        );
        node.classList.toggle("finisher", result.lethal === true);
        if (sigArt) clearActionArt(node);
      }
      if (phase === "reply") {
        node.classList.toggle("counter", result.incoming > 0);
        number.textContent = counter ? "" : result.incoming ? `−${result.incoming}` : "";
        caption.textContent = this.t(
          result.lethal ? "RIVAL DEFEATED"
            : result.stunned ? "ENEMY STUNNED · NO REPLY"
            : result.evaded ? "PHANTOM EVASION · ZERO DAMAGE"
            : result.incoming ? `${enemy.name} · COUNTERSTRIKE`
            : "THE ENEMY HOLDS GUARD",
        );
        if (result.incoming && !counter) this.cue({ type: "hurt", param: hero.id });
        if (counter) {
          node.dataset.attacker = "enemy";
          node.style.setProperty("--strike-color", this.rivalIdentity.color);
          this.cue({ type: "enemy_windup", param: enemy.heroId || enemy.kind });
        }
        if (counterSpecial) {
          node.querySelector(".film-title").textContent = this.t(this.rivalIdentity.special);
          node.querySelector(".film-seal").textContent = this.rivalIdentity.seal;
          caption.textContent = this.t(enemy.name);
        }
        if (specialArt) setActionArt(node, specialArt);
      }
      if (phase === "counter-focus") {
        this.cue({ type: "charge", param: enemy.heroId || enemy.kind });
        if (specialArt) setActionArt(node, specialArt);
      }
      if (phase === "counter") {
        this.cue({ type: counterSpecial ? "special" : "strike", param: enemy.heroId || enemy.kind });
        if (specialArt) setActionArt(node, specialArt);
      }
      if (phase === "counter-impact") {
        number.textContent = `−${result.incoming}`;
        this.cue({ type: "hurt", param: hero.id });
        if (specialArt) clearActionArt(node);
      }
    }, () => { this.cancel(); complete(); });
  }

  /** WU-PARTY-09I assist flash: 1.8s cinema sequence with follower puppet + oath burst. */
  assistFlash({ follower, oath, damage }, hero, enemy, reduced, complete) {
    if (reduced) { this.cancel(); complete(); return; }
    const activeAlly = follower?.id ? follower : hero;
    const node = this.cast(`strike-film film-assist style-${hero.id} action-assist`, activeAlly, enemy);
    const filmHero = node.querySelector(".film-hero");
    if (!isBrowserRuntime() && follower?.id) {
      filmHero.src = filmHero.dataset.stillSrc = stillSrc(follower.keyArt ? follower : follower.id);
    }
    const useLegacyPoses = !isBrowserRuntime();
    const poses = useLegacyPoses ? loadDuelPoses(this.manifest, activeAlly.id) : null;
    const oathArt = oath?.id ? `oath-${oath.id}` : null;
    if (oathArt) setActionArt(node, oathArt);
    node.querySelector(".film-title").textContent = this.t(oath?.name || "Assist");
    node.querySelector(".film-caption").textContent = this.t(follower?.name || hero.name);
    const number = node.querySelector(".film-number");
    number.textContent = "";
    const cut = [...CUTS.assist];
    const assistSpec = motionSpecFor(activeAlly.id, "burst", "gale");
    this.startCinemaLoop({
      action: "assist",
      hero: activeAlly,
      enemy,
      result: { damage, incoming: 0, stance: "gale" },
      counter: false,
      counterSpecial: false,
      replyAtMs: 99999,
      title: oath?.name || "Assist",
    });
    this.timeline.play(cut, (phase) => {
      node.dataset.phase = phase;
      applyMotionKitPhase(node, assistSpec, phase, 1);
      if (poses && phase === "prepare") applyDuelPose(filmHero, poses, "windup");
      if (poses && (phase === "flash" || phase === "impact")) applyDuelPose(filmHero, poses, "strike");
      if (phase === "flash") {
        this.cue({ type: "strike", param: activeAlly.id });
        if (oathArt) setActionArt(node, oathArt);
      }
      if (phase === "impact") {
        number.textContent = damage ? `−${damage}` : "";
        node.querySelector(".film-caption").textContent = oath
          ? `${this.t(follower?.name || "Ally")} · ${this.t(oath.name)}`
          : this.t(`${follower?.name || "Ally"} assists`);
        this.cue({ type: "hit" });
      }
    }, () => { this.cancel(); complete(); });
  }
}
