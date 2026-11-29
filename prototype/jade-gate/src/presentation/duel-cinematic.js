import assetManifest from "../../docs/asset-manifest.json" with { type: "json" };
import { loadSheetManifest, sampleAnim, applySheetFrame, clearSheetFrame } from "../platform/sheet-anim.js";
import { heroById } from "../content/heroes.js";
import { signatureById, specialFor } from "../content/expansion.js";
import { signatureArtFor, specialArtFor, expansionArtAvailable } from "../content/expansion-art.js";
import { loadDuelPoses, applyDuelPose, clearDuelPose } from "../platform/duel-poses.js";
import { specialArtByKey } from "../content/special-arts.js";
import { motionSpecFor } from "../content/fight-motion-choreography.js";
import { motionKitPhaseVars } from "../platform/motion-kit-runtime.js";
import { isekaiPortraitPath, applyIsekaiCutoutToImg } from "../platform/isekai-sprite.js";

const isBrowserRuntime = () => typeof Image !== "undefined" && typeof document !== "undefined";

const stillSrc = (fighterOrId) => {
  const hero = typeof fighterOrId === "string" ? heroById(fighterOrId) : fighterOrId;
  if (hero?.cinematicArt) return hero.cinematicArt;
  if (hero?.keyArt) return hero.keyArt;
  const id = hero?.id || fighterOrId;
  return `assets/${id}-sprite.png`;
};

/** Film cuts: ordered [beat, atMs] pairs. Only the closing `end` beat completes the film. */
export const CUTS = {
  still: [["prepare", 0], ["strike", 0], ["impact", 60], ["reply", 120], ["end", 220]],
  strike: [["prepare", 0], ["strike", 180], ["impact", 480], ["reply", 930], ["end", 1450]],
  burst: [["prepare", 0], ["strike", 130], ["impact", 390], ["reply", 820], ["end", 1280]],
  parry: [["prepare", 0], ["focus", 140], ["strike", 460], ["impact", 720], ["reply", 1080], ["end", 1560]],
  aerial: [["prepare", 0], ["focus", 140], ["strike", 420], ["impact", 760], ["reply", 1280], ["end", 1780]],
  awaken: [["prepare", 0], ["focus", 160], ["strike", 640], ["impact", 920], ["reply", 1360], ["end", 1820]],
  breaker: [["prepare", 0], ["focus", 180], ["strike", 560], ["impact", 880], ["reply", 1440], ["end", 1960]],
  mirage: [["prepare", 0], ["strike", 140], ["impact", 460], ["reply", 960], ["end", 1480]],
  special: [["prepare", 0], ["focus", 280], ["strike", 1180], ["impact", 1480], ["reply", 2300], ["end", 2950]],
  ultimate: [["prepare", 0], ["focus", 240], ["strike", 1240], ["impact", 1560], ["reply", 2480], ["end", 3150]],
  assist: [["prepare", 0], ["flash", 80], ["impact", 380], ["end", 900]],
  intro: [["open", 0], ["clash", 620], ["out", 1600], ["end", 1900]],
};

// Relative to the reply beat; the special uses the same charge/strike spacing as the hero.
export const COUNTER_CUTS = {
  strike: [["counter", 180], ["counter-impact", 480], ["end", 1100]],
  special: [["counter-focus", 280], ["counter", 1180], ["counter-impact", 1480], ["end", 2130]],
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
    : action === "burst" ? CUTS.burst
    : action === "parry" ? CUTS.parry
    : action === "aerial" ? CUTS.aerial
    : action === "awaken" ? CUTS.awaken
    : action === "breaker" ? CUTS.breaker
    : action === "mirage" ? CUTS.mirage
    : (action === "technique" || action === "signature") ? CUTS.special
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
  if (!artId || !expansionArtAvailable(artId)) {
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
  const canvas = node.querySelector?.(".film-fx-canvas");
  const ctx = canvas?.getContext?.("2d");
  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
}

/**
 * Live procedural fight-motion-kit Canvas FX renderer for Card Mode cinematics.
 * Draws sakuga speed beams, curved anime blade arcs, impact starbursts, shockwave rings,
 * and directional sparks driven by the authored fight-motion-kit spec.
 */
function paintMotionKitCanvasFx(canvas, spec, phase, color = "#8ce1c3", sideSign = 1) {
  if (!canvas || typeof canvas.getContext !== "function") return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width || 1280;
  const h = canvas.height || 720;
  ctx.clearRect(0, 0, w, h);
  if (!spec || phase === "prepare" || phase === "reply" || phase === "open" || phase === "out") return;

  const strength = Number.isFinite(+spec.impact?.strength) ? Math.max(0.6, Math.min(2.2, +spec.impact.strength)) : 1.0;
  const angle = Number.isFinite(+spec.impact?.angle) ? +spec.impact.angle : -0.25;
  const atkX = sideSign > 0 ? w * 0.27 : w * 0.73;
  const tgtX = sideSign > 0 ? w * 0.69 : w * 0.31;
  const midY = h * 0.47;

  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  if (phase === "focus" || phase === "counter-focus") {
    // Anime charge focus rays + rising energy halo around the attacker.
    const rays = 18;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + 0.14;
      const r0 = 95 + (i % 3) * 28;
      const r1 = Math.max(w, h) * 0.85;
      ctx.strokeStyle = i % 2 === 0 ? color : "#ffffffaa";
      ctx.lineWidth = i % 3 === 0 ? 4 : 2;
      ctx.globalAlpha = 0.28 + (i % 3) * 0.08;
      ctx.beginPath();
      ctx.moveTo(atkX + Math.cos(a) * r0, midY + Math.sin(a) * r0);
      ctx.lineTo(atkX + Math.cos(a) * r1, midY + Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = color;
    ctx.lineWidth = 6 * strength;
    ctx.beginPath();
    ctx.ellipse(atkX, h * 0.68, 130 * strength, 34, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (phase === "strike" || phase === "counter" || phase === "flash") {
    // Curved whip slash arc + horizontal sakuga smear lines.
    ctx.save();
    ctx.translate((atkX + tgtX) * 0.5, midY);
    ctx.rotate(sideSign > 0 ? angle * 0.35 : -angle * 0.35);
    const arcR = 230 * (0.85 + strength * 0.18);
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 24;
    ctx.lineWidth = 22 * strength;
    ctx.globalAlpha = 0.82;
    ctx.beginPath();
    ctx.arc(0, 60, arcR, sideSign > 0 ? -Math.PI * 0.82 : -Math.PI * 0.45, sideSign > 0 ? -Math.PI * 0.16 : -Math.PI * 0.18, false);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 8 * strength;
    ctx.globalAlpha = 0.96;
    ctx.beginPath();
    ctx.arc(0, 60, arcR - 4, sideSign > 0 ? -Math.PI * 0.78 : -Math.PI * 0.42, sideSign > 0 ? -Math.PI * 0.2 : -Math.PI * 0.2, false);
    ctx.stroke();
    ctx.restore();

    // High-speed motion streaks
    for (let i = 0; i < 9; i++) {
      const y = h * (0.18 + i * 0.08);
      const len = 180 + (i % 3) * 140;
      const x0 = sideSign > 0 ? w * 0.12 + (i % 4) * 110 : w * 0.88 - (i % 4) * 110;
      ctx.strokeStyle = i % 2 === 0 ? "#ffffff" : color;
      ctx.lineWidth = i % 3 === 0 ? 4 : 2;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x0 + len * sideSign, y - 14);
      ctx.stroke();
    }
  } else if (phase === "impact" || phase === "counter-impact" || phase === "clash") {
    const cx = phase === "clash" ? w * 0.5 : tgtX;
    const cy = midY;
    // Concentric shockwave rings
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 28;
    ctx.lineWidth = 8 * strength;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 130 * strength, 118 * strength, angle, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 86 * strength, 78 * strength, -angle, 0, Math.PI * 2);
    ctx.stroke();

    // Directional anime impact starburst spikes
    const spikes = Math.round(10 + strength * 4);
    for (let i = 0; i < spikes; i++) {
      const a = angle + (i / spikes) * Math.PI * 2;
      const outer = (135 + (i % 2) * 95) * strength;
      const spread = 0.075;
      ctx.fillStyle = i % 2 === 0 ? "#ffffff" : color;
      ctx.globalAlpha = i % 2 === 0 ? 0.92 : 0.72;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
      ctx.lineTo(cx + Math.cos(a + spread) * 26, cy + Math.sin(a + spread) * 26);
      ctx.lineTo(cx + Math.cos(a - spread) * 26, cy + Math.sin(a - spread) * 26);
      ctx.closePath();
      ctx.fill();
    }

    // Full-frame razor diagonal cut through impact center
    const cutLen = w * 0.56;
    const dx = Math.cos(angle) * cutLen;
    const dy = Math.sin(angle) * cutLen;
    ctx.strokeStyle = color;
    ctx.lineWidth = 14 * strength;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.moveTo(cx - dx, cy - dy);
    ctx.lineTo(cx + dx, cy + dy);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5 * strength;
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(cx - dx * 0.9, cy - dy * 0.9);
    ctx.lineTo(cx + dx * 0.9, cy + dy * 0.9);
    ctx.stroke();

    // Deterministic flying sparks
    for (let i = 0; i < 16; i++) {
      const sa = angle + (i * 2.39996);
      const dist = (65 + ((i * 37) % 165)) * strength;
      const sx = cx + Math.cos(sa) * dist;
      const sy = cy + Math.sin(sa) * dist;
      ctx.fillStyle = i % 3 === 0 ? "#ffffff" : color;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(sx, sy, 3 + (i % 4) * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export class DuelCinematic {
  constructor(document, table, cue, translate = (text) => text, timeline = new StrikeTimeline(), manifest = assetManifest) {
    this.manifest = manifest; this.document = document; this.cue = cue; this.t = translate; this.timeline = timeline;
    this.node = document.createElement("div"); this.node.className = "strike-film"; this.node.hidden = true;
    this.node.setAttribute("aria-hidden", "true");
    this.node.innerHTML = `<div class="film-camera"><div class="film-backdrop"></div><div class="film-mood"></div><div class="film-aura"></div><div class="film-floor"></div><img class="film-actor film-hero-ghost" alt="" aria-hidden="true"><img class="film-actor film-hero" alt=""><img class="film-actor film-enemy-ghost" alt="" aria-hidden="true"><img class="film-actor film-enemy" alt=""><div class="film-trail"></div><div class="film-ring"></div><div class="film-sparks">✦</div></div><canvas class="film-fx-canvas" width="1280" height="720" aria-hidden="true"></canvas><div class="film-lines">${STREAKS}</div><div class="film-cut-fx"></div><div class="film-seal"></div><img class="film-action-art" alt="" hidden><div class="film-slash"></div><div class="film-flash"></div><div class="film-plate film-plate-hero"><small></small><b></b></div><div class="film-plate film-plate-enemy"><small></small><b></b></div><div class="film-bars"></div><div class="film-title"></div><div class="film-combo" hidden></div><div class="film-number"></div><div class="film-caption"></div>`;
    table.appendChild(this.node);
  }
  cancel() {
    this.timeline.cancel();
    clearDuelPose(this.node.querySelector(".film-hero"));
    clearDuelPose(this.node.querySelector(".film-enemy"));
    clearActionArt(this.node);
    clearMotionKit(this.node);
    const comboEl = this.node.querySelector?.(".film-combo");
    if (comboEl) { comboEl.hidden = true; comboEl.textContent = ""; }
    this.node.hidden = true;
  }
  cast(className, hero, enemy) {
    const node = this.node;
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
    filmHero.src = filmHero.dataset.stillSrc = stillSrc(hero);
    this.sheet = loadSheetManifest(this.manifest, hero.id);
    this.heroPoses = loadDuelPoses(this.manifest, hero.id);
    // Use art identity, so a boss costume is never replaced by a different hero costume.
    this.enemyPoses = loadDuelPoses(this.manifest, enemy.art?.replace(/-sprite$/, ""));
    // Resolve reviewed cinematic stills by art identity, including story boss variants.
    filmEnemy.src = filmEnemy.dataset.stillSrc = stillSrc(enemy.art?.replace(/-sprite$/, "") || enemy.heroId || enemy);

    // In browser runtimes, upgrade both actors + afterimage ghost clones to transparent 17–18 isekai anime cutouts.
    if (isBrowserRuntime()) {
      const heroIsekai = isekaiPortraitPath(hero);
      const enemyIsekai = isekaiPortraitPath(enemy);
      if (heroIsekai) {
        applyIsekaiCutoutToImg(filmHero, heroIsekai);
        const heroGhost = node.querySelector?.(".film-hero-ghost");
        if (heroGhost) applyIsekaiCutoutToImg(heroGhost, heroIsekai);
      }
      if (enemyIsekai) {
        applyIsekaiCutoutToImg(filmEnemy, enemyIsekai);
        const enemyGhost = node.querySelector?.(".film-enemy-ghost");
        if (enemyGhost) applyIsekaiCutoutToImg(enemyGhost, enemyIsekai);
      }
    }

    node.querySelector(".film-seal").textContent = hero.cn || "";
    node.querySelector(".film-number").textContent = "";
    const comboEl = node.querySelector?.(".film-combo");
    if (comboEl) { comboEl.hidden = true; comboEl.textContent = ""; }
    return node;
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
    const fxCanvas = node.querySelector?.(".film-fx-canvas");
    const introSpec = motionSpecFor(hero.id, "attack", "jade");
    this.timeline.play(CUTS.intro, (beat) => {
      node.dataset.phase = beat;
      if (fxCanvas) paintMotionKitCanvasFx(fxCanvas, introSpec, beat, hero.isekai?.auraColor || hero.color, 1);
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
    const fxCanvas = node.querySelector?.(".film-fx-canvas");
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
    const sigArt = (action === "signature" || action === "ultimate") && !reduced ? signatureArtFor(hero.id) : null;
    if (sigArt) setActionArt(node, sigArt);

    // Fight-motion-kit MCP authored specs for both hero action and rival counter.
    const heroMotion = !reduced ? motionSpecFor(hero.id, action, result?.stance || hero.stance || "jade") : null;
    const counter = !reduced && result.incoming > 0;
    const counterSpecial = counter && result.intent === "special";
    const rivalMotion = counter
      ? motionSpecFor(this.rivalIdentity.style, counterSpecial ? "counter-special" : "counter", "jade")
      : null;
    const specialArt = counterSpecial ? specialArtFor(enemy) : null;

    if (counter) {
      node.classList.add(`counter-${result.intent || "strike"}`);
      const replyAt = cut.find(([phase]) => phase === "reply")[1];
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
        // Nudge exact frame boundaries past floating-point subtraction error.
        applySheetFrame(filmHero, sheet, sampleAnim(attack, (atMs - strikeAt) / 1000 + 1e-9));
      }
      if (!poses && ["attack-end", "impact", "reply"].includes(phase)) clearSheetFrame(filmHero);
      if (phase === "attack-frame" || phase === "attack-end") return;
      node.dataset.phase = phase;
      if (!reduced) {
        const isCounterPhase = phase === "counter-focus" || phase === "counter" || phase === "counter-impact";
        if (isCounterPhase && rivalMotion) {
          applyMotionKitPhase(node, rivalMotion, phase, -1);
          paintMotionKitCanvasFx(fxCanvas, rivalMotion, phase, this.rivalIdentity.color, -1);
        } else if (heroMotion) {
          applyMotionKitPhase(node, heroMotion, phase, 1);
          paintMotionKitCanvasFx(fxCanvas, heroMotion, phase, hero.isekai?.auraColor || hero.color, 1);
        }
      }
      if (phase === "focus") {
        this.cue({ type: "charge" });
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
        if (result.damage) this.cue({ type: result.lethal ? "finisher" : "hit", param: enemy.type });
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
        if (result.incoming && !counter) this.cue({ type: "hurt" });
        if (counter) {
          node.dataset.attacker = "enemy";
          node.style.setProperty("--strike-color", this.rivalIdentity.color);
          this.cue({ type: "enemy_windup" });
        }
        if (counterSpecial) {
          node.querySelector(".film-title").textContent = this.t(this.rivalIdentity.special);
          node.querySelector(".film-seal").textContent = this.rivalIdentity.seal;
          caption.textContent = this.t(enemy.name);
        }
        if (specialArt) setActionArt(node, specialArt);
      }
      if (phase === "counter-focus") {
        this.cue({ type: "charge" });
        if (specialArt) setActionArt(node, specialArt);
      }
      if (phase === "counter") {
        this.cue({ type: counterSpecial ? "special" : "strike", param: enemy.heroId || enemy.kind });
        if (specialArt) setActionArt(node, specialArt);
      }
      if (phase === "counter-impact") {
        number.textContent = `−${result.incoming}`;
        this.cue({ type: "hurt" });
        if (specialArt) clearActionArt(node);
      }
    }, () => { this.cancel(); complete(); });
  }
  /**
   * WU-PARTY-09I assist flash: short film with follower sprite + oath emblem when available.
   * Domain commit stays in the caller (assistStrike after complete).
   */
  assistFlash({ follower, oath, damage }, hero, enemy, reduced, complete) {
    if (reduced) { this.cancel(); complete(); return; }
    const node = this.cast(`strike-film film-assist style-${hero.id} action-assist`, hero, enemy);
    const filmHero = node.querySelector(".film-hero");
    if (follower?.id) {
      filmHero.src = filmHero.dataset.stillSrc = stillSrc(follower.keyArt ? follower : follower.id);
      if (isBrowserRuntime()) {
        const followerIsekai = isekaiPortraitPath(follower);
        if (followerIsekai) {
          applyIsekaiCutoutToImg(filmHero, followerIsekai);
          const heroGhost = node.querySelector?.(".film-hero-ghost");
          if (heroGhost) applyIsekaiCutoutToImg(heroGhost, followerIsekai);
        }
      }
    }
    const useLegacyPoses = !isBrowserRuntime();
    const poses = useLegacyPoses ? loadDuelPoses(this.manifest, follower?.id || hero.id) : null;
    const oathArt = oath?.id ? `oath-${oath.id}` : null;
    if (oathArt) setActionArt(node, oathArt);
    node.querySelector(".film-title").textContent = this.t(oath?.name || "Assist");
    node.querySelector(".film-caption").textContent = this.t(follower?.name || hero.name);
    const number = node.querySelector(".film-number");
    number.textContent = "";
    const fxCanvas = node.querySelector?.(".film-fx-canvas");
    const cut = [...CUTS.assist];
    const assistSpec = motionSpecFor(follower?.id || hero.id, "burst", "gale");
    this.timeline.play(cut, (phase) => {
      node.dataset.phase = phase;
      applyMotionKitPhase(node, assistSpec, phase, 1);
      paintMotionKitCanvasFx(fxCanvas, assistSpec, phase, follower?.color || hero.color, 1);
      if (poses && phase === "prepare") applyDuelPose(filmHero, poses, "windup");
      if (poses && (phase === "flash" || phase === "impact")) applyDuelPose(filmHero, poses, "strike");
      if (phase === "flash") {
        this.cue({ type: "strike" });
        if (oathArt) setActionArt(node, oathArt);
      }
      if (phase === "impact") {
        number.textContent = damage ? `−${damage}` : "";
        node.querySelector(".film-caption").textContent = this.t(
          oath ? `${follower?.name || "Ally"} · ${oath.name}` : `${follower?.name || "Ally"} assists`,
        );
        this.cue({ type: "hit" });
      }
    }, () => { this.cancel(); complete(); });
  }
}
