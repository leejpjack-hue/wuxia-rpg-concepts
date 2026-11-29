import assetManifest from "../../docs/asset-manifest.json" with { type: "json" };
import { loadSheetManifest, sampleAnim, applySheetFrame, clearSheetFrame } from "../platform/sheet-anim.js";
import { heroById } from "../content/heroes.js";
import { signatureById, specialFor } from "../content/expansion.js";
import { signatureArtFor, specialArtFor, expansionArtAvailable } from "../content/expansion-art.js";
import { loadDuelPoses, applyDuelPose, clearDuelPose } from "../platform/duel-poses.js";
import { specialArtByKey } from "../content/special-arts.js";
import { motionSpecFor } from "../content/fight-motion-choreography.js";
import { motionKitPhaseVars } from "../platform/motion-kit-runtime.js";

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
}

export class DuelCinematic {
  constructor(document, table, cue, translate = (text) => text, timeline = new StrikeTimeline(), manifest = assetManifest) {
    this.manifest = manifest; this.document = document; this.cue = cue; this.t = translate; this.timeline = timeline;
    this.node = document.createElement("div"); this.node.className = "strike-film"; this.node.hidden = true;
    this.node.setAttribute("aria-hidden", "true");
    this.node.innerHTML = `<div class="film-camera"><div class="film-backdrop"></div><div class="film-mood"></div><div class="film-aura"></div><div class="film-floor"></div><img class="film-actor film-hero" alt=""><img class="film-actor film-enemy" alt=""><div class="film-trail"></div><div class="film-ring"></div><div class="film-sparks">✦</div></div><div class="film-lines">${STREAKS}</div><div class="film-cut-fx"></div><div class="film-seal"></div><img class="film-action-art" alt="" hidden><div class="film-slash"></div><div class="film-flash"></div><div class="film-plate film-plate-hero"><small></small><b></b></div><div class="film-plate film-plate-enemy"><small></small><b></b></div><div class="film-bars"></div><div class="film-title"></div><div class="film-number"></div><div class="film-caption"></div>`;
    table.appendChild(this.node);
  }
  cancel() {
    this.timeline.cancel();
    clearDuelPose(this.node.querySelector(".film-hero"));
    clearDuelPose(this.node.querySelector(".film-enemy"));
    clearActionArt(this.node);
    clearMotionKit(this.node);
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
    node.querySelector(".film-seal").textContent = hero.cn || "";
    node.querySelector(".film-number").textContent = "";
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
    caption.textContent = this.t(hero.name);
    const filmHero = node.querySelector(".film-hero"), sheet = this.sheet;
    const offensive = ["attack", "technique", "signature", "burst", "parry", "ultimate"].includes(action);
    const special = ["technique", "signature", "ultimate", "burst"].includes(action);
    const poses = !reduced && offensive ? this.heroPoses : null;
    const attack = !reduced && offensive && !poses ? sheet?.anims.attack : null;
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
      if (counter && this.enemyPoses) {
        if (phase === "reply") applyDuelPose(filmEnemy, this.enemyPoses, "windup");
        if (phase === "counter-focus") applyDuelPose(filmEnemy, this.enemyPoses, "focus");
        if (phase === "counter" || phase === "counter-impact")
          applyDuelPose(filmEnemy, this.enemyPoses, result.intent === "special" ? "special" : "strike");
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
        if (isCounterPhase && rivalMotion) applyMotionKitPhase(node, rivalMotion, phase, -1);
        else if (heroMotion) applyMotionKitPhase(node, heroMotion, phase, 1);
      }
      if (phase === "focus") {
        this.cue({ type: "charge" });
        if (sigArt) setActionArt(node, sigArt);
      }
      if (phase === "strike") {
        this.cue({
          type: {
            attack: "strike", technique: "special", signature: "special",
            burst: "strike", parry: "dodge", ultimate: "special", guard: "dodge", tea: "heal",
          }[action] || "strike",
          param: hero.id,
        });
        if (sigArt && (action === "signature" || action === "ultimate")) setActionArt(node, sigArt);
      }
      if (phase === "impact") {
        if (result.damage) this.cue({ type: result.lethal ? "finisher" : "hit", param: enemy.type });
        number.textContent = result.damage ? `−${result.damage}` : result.heal ? `+${result.heal}` : this.t("Guard");
        caption.textContent = this.t(
          result.lethal ? "FINISHING BLOW"
            : result.stunned ? "STAGGERED"
            : action === "ultimate" ? "OVERDRIVE IMPACT"
            : action === "parry" ? "BLADE DEFLECTED"
            : action === "burst" ? "COMBO BREAK"
            : (action === "technique" || action === "signature") ? "GUARD PIERCED"
            : "IMPACT",
        );
        node.classList.toggle("finisher", result.lethal === true);
        if (sigArt) clearActionArt(node);
      }
      if (phase === "reply") {
        node.classList.toggle("counter", result.incoming > 0);
        number.textContent = counter ? "" : result.incoming ? `−${result.incoming}` : "";
        caption.textContent = this.t(result.lethal ? "RIVAL DEFEATED" : result.stunned ? "ENEMY STUNNED · NO REPLY" : result.incoming ? `${enemy.name} · COUNTERSTRIKE` : "THE ENEMY HOLDS GUARD");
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
    if (follower?.id) filmHero.src = filmHero.dataset.stillSrc = stillSrc(follower.keyArt ? follower : follower.id);
    const poses = loadDuelPoses(this.manifest, follower?.id || hero.id);
    const oathArt = oath?.id ? `oath-${oath.id}` : null;
    if (oathArt) setActionArt(node, oathArt);
    node.querySelector(".film-title").textContent = this.t(oath?.name || "Assist");
    node.querySelector(".film-caption").textContent = this.t(follower?.name || hero.name);
    const number = node.querySelector(".film-number");
    number.textContent = "";
    const cut = [...CUTS.assist];
    const assistSpec = motionSpecFor(follower?.id || hero.id, "burst", "gale");
    this.timeline.play(cut, (phase) => {
      node.dataset.phase = phase;
      applyMotionKitPhase(node, assistSpec, phase, 1);
      if (phase === "prepare") applyDuelPose(filmHero, poses, "windup");
      if (phase === "flash" || phase === "impact") applyDuelPose(filmHero, poses, "strike");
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
