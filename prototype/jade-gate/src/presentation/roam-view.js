import { heroById } from "../content/heroes.js";
import { translate } from "../locales/i18n.js";
import { curioById, techniqueCost } from "../content/curios.js";
import { WEATHERS, oathFor } from "../content/expansion.js";
import { SPAWN_MARKERS, VIEWPORT, WORLD, smoothCamera, worldToScreen } from "../domain/ground.js";
import { roamScene } from "../content/roam-scenes.js";
import { mazeRoadPattern, paintMazeWalls } from "./maze-wall-art.js";
import { BLOCKER_ART } from "./blocker-art.js";
import { routeMapModel, paintRouteMap, routeMapLocation } from "./route-map.js";
import { isCollisionDebugOn, paintCollisionDebug } from "./collision-debug.js";
import { expansionArtAvailable } from "../content/expansion-art.js";
import assetManifest from "../../docs/asset-manifest.json" with { type: "json" };
// FRAME-02 stub — Codex replaces via #19; see src/platform/sheet-anim.js header.
import {
  loadRoamSheetManifest,
  sampleAnim,
  applySheetFrame,
  clearSheetFrame,
} from "../platform/sheet-anim.js";
import {
  isekaiPortraitPath,
  chibiSpritePath,
  chibiStripPath,
  applyIsekaiCutoutToImg,
  getCutoutCanvas,
  getSpriteStripFrames,
} from "../platform/isekai-sprite.js";
import { drawChibiDoll, drawRoamDustAndStreaks } from "./chibi-doll.js";
import { drawAmbientActParticles } from "./cinema-rig.js";

const isBrowserRuntime = () => typeof Image !== "undefined" && typeof document !== "undefined";
const KEYS = {
  KeyW: "up",
  ArrowUp: "up",
  KeyS: "down",
  ArrowDown: "down",
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
};


/** Arena roaming scene: d-pad/keyboard movement drives the domain roam step. */
export class RoamView {
  constructor(session, document, onGesture = () => {}) {
    this.session = session;
    this.t = text => translate(text, session.profile.settings.language);
    this.document = document;
    this._domCache = new Map();
    this.$ = (id) => {
      if (this._domCache.has(id)) return this._domCache.get(id);
      const el = document.getElementById(id);
      if (el) this._domCache.set(id, el);
      return el;
    };
    this._lastCamKey = "";
    this._lastWeatherKey = "";
    this.onGesture = onGesture;
    this.keys = new Set();
    this.actions = [];
    this.sprintHeld = false;
    this.sprintToggle = false;
    this.qMode = true;
    this._lastMoveTap = { dir: null, at: 0 };
    this.terrain = this.$("roam-terrain")?.getContext("2d");
    this.actorsCtx = this.$("roam-actors")?.getContext("2d");
    this.context = this.$("roam-effects")?.getContext("2d");
    this.followerMoving = new Map();
    this.sprites = new Map();
    this.followers = new Map();
    this.roamImages = new Map();
    this.roadPatterns = new Map();
    this.blockerArt = BLOCKER_ART.map(prop => {
      const node = document.createElement("div");
      node.className = "roam-thicket";
      node.style.setProperty("--flip", prop.flip);
      node.style.setProperty("--tilt", `${prop.tilt}deg`);
      node.setAttribute("aria-hidden", "true");
      this.$("roam-arena").appendChild(node);
      return node;
    });
    this.spawnMarkers = SPAWN_MARKERS.map(() => {
      const node = document.createElement("div");
      node.className = "roam-spawn-marker";
      node.setAttribute("aria-hidden", "true");
      this.$("roam-arena").appendChild(node);
      return node;
    });
    this.frame = 0;
    this.last = 0;
    this.animTime = 0;
    this.sheetByHero = new Map();
    this.followerPrev = new Map();
    /** Soft camera top-left; reset when explore/hero changes in sync(). */
    this.cam = null;
    this.camHeroId = null;
    this.camRoam = null;
    this.dt = 0;
    this.manifest = assetManifest;
    const view = document.defaultView;
    this.debugCollision = isCollisionDebugOn(view?.location?.search ?? "");
    this.request = view?.requestAnimationFrame?.bind(view) || null;
    this.cancel = view?.cancelAnimationFrame?.bind(view) || null;
    this.keydown = (event) => {
      if (event.repeat || event.altKey || event.metaKey || event.ctrlKey || ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)) return;
      if (event.target.tagName === "SUMMARY" && ["Space", "Enter"].includes(event.code)) return;
      if (event.target?.closest?.("[data-tutor-root]") && ["Space", "Enter"].includes(event.code)) return;
      const action = {KeyJ:"strike", Digit1:"strike", Space:"dodge", KeyK:"dodge", KeyE:"technique", Digit3:"technique", KeyC:"sneak"}[event.code];
      if (action && session.mode === "exploring") { event.preventDefault(); this.onGesture(); this.actions.push(action); }
      if (event.code === "Escape" && session.mode === "exploring") {
        event.preventDefault();
        session.pause();
        return;
      }
      if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
        if (session.mode === "exploring") {
          this.onGesture();
          this.sprintHeld = true;
        }
        return;
      }
      const move = KEYS[event.code];
      if (move && session.mode === "exploring") {
        event.preventDefault();
        this.onGesture();
        const now = performance.now ? performance.now() : Date.now();
        if (this._lastMoveTap.dir === move && now - this._lastMoveTap.at < 260) {
          this.actions.push("sprint-burst");
          this._lastMoveTap = { dir: null, at: 0 };
        } else {
          this._lastMoveTap = { dir: move, at: now };
        }
        this.keys.add(move);
      }
    };
    this.keyup = (event) => {
      if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
        this.sprintHeld = false;
        return;
      }
      const move = KEYS[event.code];
      if (move) this.keys.delete(move);
    };
    document.addEventListener("keydown", this.keydown);
    document.addEventListener("keyup", this.keyup);
    this.$("roam-pause").onclick = () => {
      this.onGesture();
      session.pause();
    };
    this.$("roam-hero").onerror = () => {
      this.$("roam-hero").hidden = true;
    };
    this.moveButtons = [];
    for (const button of document.querySelectorAll("[data-move]")) {
      const move = button.dataset.move;
      const press = (event) => {
        event.preventDefault();
        this.onGesture();
        this.keys.add(move);
        button.setPointerCapture?.(event.pointerId);
      };
      const release = () => this.keys.delete(move);
      button.addEventListener("pointerdown", press);
      for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
        button.addEventListener(name, release);
      button.addEventListener("contextmenu", (event) => event.preventDefault());
      this.moveButtons.push(button);
    }
    this.clearKeys = () => { this.keys.clear(); this.actions = []; this.sprintHeld = false; };
    view?.addEventListener("blur", this.clearKeys);
    document.addEventListener("visibilitychange", this.clearKeys);
    const sprintBtn = this.$("roam-sprint");
    if (sprintBtn) {
      sprintBtn.onclick = () => {
        this.onGesture();
        this.sprintToggle = !this.sprintToggle;
        sprintBtn.setAttribute("aria-pressed", String(this.sprintToggle));
        if (this.sprintToggle && session.mode === "exploring") this.actions.push("sprint-burst");
      };
    }
    const qmodeBtn = this.$("roam-qmode");
    if (qmodeBtn) {
      qmodeBtn.onclick = () => {
        this.onGesture();
        this.qMode = !this.qMode;
        qmodeBtn.setAttribute("aria-pressed", String(this.qMode));
        qmodeBtn.textContent = this.t(this.qMode ? "Q-Doll: ON" : "Q-Doll: OFF");
        this.draw();
      };
    }
    this.roamActionButtons = [...document.querySelectorAll("[data-roam-action]")];
    for (const button of this.roamActionButtons) button.onclick = () => {
      this.onGesture(); this.actions.push(button.dataset.roamAction);
    };
    const firstWinDone = this.$("first-win-next-done");
    if (firstWinDone) {
      firstWinDone.onclick = () => {
        this.onGesture();
        session.dismissFirstWinGuide();
      };
    }
    const firstWinMap = this.$("first-win-open-map");
    if (firstWinMap) {
      firstWinMap.onclick = () => {
        this.onGesture();
        const menu = this.$("roam-menu");
        if (menu) menu.open = true;
        const routeDetails = this.$("roam-route-details") || this.$("roam-route-map")?.closest?.("details");
        if (routeDetails) routeDetails.open = true;
        this.draw();
        routeDetails?.scrollIntoView?.({ block: "nearest" });
      };
    }
    this._lastFirstWinKey = "";
    this.off = [
      session.bus.on("settings:changed", () => this.sync()),
      session.bus.on("state:changed", () => { this.clearKeys(); this.sync(); }),
      session.bus.on("roam:rival-defeated", () => this.sync()),
      session.bus.on("first-win-guide:changed", () => this.renderFirstWinGuide()),
    ];
    // Bind once: requestAnimationFrame must not receive an unbound method.
    this.tick = (now) => this.loop(now);
    this.sync();
  }
  startLoop() {
    if (!this.frame && this.request) {
      this.last = 0;
      this.frame = this.request(this.tick);
    }
  }
  stopLoop() {
    if (this.frame && this.cancel) {
      this.cancel(this.frame);
    }
    this.frame = 0;
  }
  axes() {
    return {
      actions: this.actions.splice(0),
      dx: (this.keys.has("right") ? 1 : 0) - (this.keys.has("left") ? 1 : 0),
      dy: (this.keys.has("down") ? 1 : 0) - (this.keys.has("up") ? 1 : 0),
      sprint: this.sprintHeld || this.sprintToggle,
    };
  }
  loop(now) {
    if (this.session.mode !== "exploring") {
      this.frame = 0;
      return;
    }
    this.frame = this.request(this.tick);
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    this.dt = dt;
    this.animTime += dt;
    if (this.document.hidden) return;
    this.session.step(dt, this.axes());
    if (this.session.mode === "exploring") this.draw();
  }
  place(node, x, y, cam = { x: 0, y: 0 }) {
    const screen = worldToScreen(x, y, cam);
    node.style.zIndex = Math.round(y);
    node.style.left = `${(screen.x / VIEWPORT.width) * 100}%`;
    node.style.top = `${(screen.y / VIEWPORT.height) * 100}%`;
  }
  /** The scene owns crop/scale; camera movement never stretches art to WORLD. */
  applyCamera(cam) {
    const arena = this.$("roam-arena");
    if (!arena) return;
    const scene = roamScene(this.session?.act?.id);
    const file = `assets/${scene.art}.png`;
    if (arena.dataset.stage !== file) {
      arena.dataset.stage = file;
      arena.dataset.scene = this.session?.act?.id || "jade-gate";
      arena.style.backgroundImage = `url("${file}")`;
      arena.style.setProperty?.("--blocker-art", `url("assets/${scene.blocker}.png")`);
      arena.style.setProperty?.("--blocker-filter", scene.blockerFilter || "none");
      arena.style.setProperty?.("--blocker-size", scene.blockerCrop ? `${100 / scene.blockerCrop[2]}% ${100 / scene.blockerCrop[3]}%` : "contain");
      arena.style.setProperty?.("--blocker-position", scene.blockerCrop ? "0% 0%" : "center");
      arena.style.setProperty?.("--blocker-clip", scene.blockerCrop ? "polygon(8% 32%,19% 12%,43% 4%,68% 10%,90% 29%,96% 63%,82% 89%,51% 97%,18% 84%,3% 60%)" : "none");
    }
    const px = cam.x / (scene.tileWidth - VIEWPORT.width) * 100;
    const py = (cam.y + scene.topCrop) / (scene.artHeight - VIEWPORT.height) * 100;
    // The taller maze world scrolls past one plate's height: tile both axes.
    arena.style.backgroundRepeat = "repeat";
    arena.style.backgroundSize = `${scene.tileWidth / VIEWPORT.width * 100}% ${scene.artHeight / VIEWPORT.height * 100}%`;
    arena.style.backgroundPosition = `${px}% ${py}%`;
  }
  sync() {
    const { session } = this;
    const active = session.mode === "exploring";
    this.$("roam").hidden = !active;
    // Renown lands the moment a duel is won — even while a modal (upgrade,
    // map, waystation) holds the screen. Keep the roam HUD in step there, or
    // it lags one fight behind the duel HUD and reads like a renown drop.
    if (session.g?.roam) this.$("roam-score").textContent = this.t(session.g.score);
    if (!active || !session.g?.roam) {
      this.renderFirstWinGuide?.();
      this.stopLoop?.();
      return;
    }
    this.startLoop?.();
    this._lastCamKey = "";
    const g = session.g;
    // New explore (createRoam) or hero swap → snap soft cam next draw.
    if (this.camRoam !== g.roam || this.camHeroId !== g.p?.id) {
      this.cam = null;
      this.camRoam = g.roam;
      this.camHeroId = g.p?.id ?? null;
    }
    this.$("roam-chapter").textContent = this.t(`ACT ${session.act.number} · ${session.act.name.toUpperCase()}`);
    this.$("roam-objective").textContent = this.t(session.encounter.title);
    this.$("roam-score").textContent = this.t(g.score);
    const left = g.roam.field.length;
    this.$("roam-remaining").textContent = this.t(`${left} ${left === 1 ? "RIVAL" : "RIVALS"} ON THE PASS`);
    const lang = session.profile.settings.language;
    const qmodeBtn = this.$("roam-qmode");
    if (qmodeBtn) qmodeBtn.textContent = this.t(this.qMode ? "Q-Doll: ON" : "Q-Doll: OFF");
    const carried = g.curios || [];
    const chips = this.$("roam-curios");
    const curioKey = `${lang}:${carried.join(",")}`;
    if (chips && chips.dataset.curios !== curioKey) {
      chips.dataset.curios = curioKey;
      chips.innerHTML = carried.map((id) => {
        const curio = curioById(id);
        if (!curio) return "";
        const tip = `${this.t(curio.name)}: ${this.t(curio.description)}`.replace(/"/g, "&quot;");
        return `<span class="curio-chip" title="${tip}">${curio.icon}</span>`;
      }).join("");
    }
    const hero = this.$("roam-hero"),
      src = `assets/${g.p.id}-sprite.png`;
    // Keep a visible fallback if a future sprite fails to load.
    this.heroToken?.remove();
    this.heroToken = null;
    hero.hidden = false;
    if (hero.dataset) hero.dataset.stillSrc = src;
    hero.onerror = () => {
      const shown = hero.getAttribute("src");
      if (shown !== src && shown !== hero.dataset?.stillSrc) return;
      clearSheetFrame(hero);
      hero.hidden = true;
      const token = this.document.createElement("div");
      token.className = "roam-token";
      token.style.borderColor = g.p.color;
      token.style.backgroundImage = `url("${isekaiPortraitPath(g.p) || `assets/${g.p.id}.png`}")`;
      token.style.backgroundPosition = g.p.artFocus || "50% 18%";
      this.$("roam-arena").appendChild(token);
      this.heroToken = token;
      this.draw();
    };
    if (isBrowserRuntime()) {
      clearSheetFrame(hero);
      const heroStrip = chibiStripPath(g.p);
      if (heroStrip) {
        getSpriteStripFrames(heroStrip, 5).then(() => {
          if (this.session.mode === "exploring") this.draw();
        });
      }
      const heroChibi = chibiSpritePath(g.p);
      const heroIsekai = isekaiPortraitPath(g.p);
      if (heroChibi) getCutoutCanvas(heroChibi);
      if (heroIsekai) {
        applyIsekaiCutoutToImg(hero, heroIsekai);
        getCutoutCanvas(heroIsekai);
      }
    } else if (!this.sheetFor(g.p.id)) {
      clearSheetFrame(hero);
      if (hero.getAttribute("src") !== src) hero.src = src;
    } else if (hero.getAttribute("src") !== src && !hero.classList?.contains?.("sheet-anim")) {
      hero.src = src;
    }
    hero.alt = this.t(g.p.name);
    for (const [id, node] of this.sprites)
      if (!g.roam.field.some((enemy) => enemy.id === id)) {
        node.remove();
        this.sprites.delete(id);
      }
    for (const enemy of g.roam.field) {
      let node = this.sprites.get(enemy.id);
      if (!node) {
        node = this.document.createElement("img");
        node.className = "roam-rival";
        node.alt = this.t(enemy.name);
        node.draggable = false;
        node.onerror = () => {
          node.hidden = true;
        };
        if (!isBrowserRuntime()) node.src = `assets/${enemy.art}.png`;
        this.$("roam-arena").appendChild(node);
        this.sprites.set(enemy.id, node);
      }
      if (isBrowserRuntime()) {
        const enemyChibi = chibiSpritePath(enemy);
        const enemyIsekai = isekaiPortraitPath(enemy);
        if (enemyChibi) getCutoutCanvas(enemyChibi);
        if (enemyIsekai) {
          applyIsekaiCutoutToImg(node, enemyIsekai);
          getCutoutCanvas(enemyIsekai);
        }
      }
      node.alt = this.t(enemy.name);
      node.hidden = false;
    }
    for (const [id, node] of this.followers)
      if (!(g.roam.followers || []).some((follower) => follower.id === id)) {
        node.remove();
        this.followers.delete(id);
      }
    for (const follower of g.roam.followers || []) {
      let node = this.followers.get(follower.id);
      if (!node) {
        node = this.document.createElement("img");
        node.className = "roam-follower";
        node.draggable = false;
        node.onerror = () => {
          node.hidden = true;
        };
        const still = `assets/${follower.id}-sprite.png`;
        if (!isBrowserRuntime()) node.src = still;
        if (node.dataset) node.dataset.stillSrc = still;
        this.$("roam-arena").appendChild(node);
        this.followers.set(follower.id, node);
      }
      node.alt = follower.id;
      node.hidden = false;
      if (node.dataset) node.dataset.stillSrc = `assets/${follower.id}-sprite.png`;
      if (isBrowserRuntime()) {
        clearSheetFrame(node);
        const followerStrip = chibiStripPath(follower);
        if (followerStrip) {
          getSpriteStripFrames(followerStrip, 5).then(() => {
            if (this.session.mode === "exploring") this.draw();
          });
        }
        const followerChibi = chibiSpritePath(follower);
        const followerIsekai = isekaiPortraitPath(follower);
        if (followerChibi) getCutoutCanvas(followerChibi);
        if (followerIsekai) {
          applyIsekaiCutoutToImg(node, followerIsekai);
          getCutoutCanvas(followerIsekai);
        }
      }
      // WU-PARTY-07: followers face with the lead (belt-and-suspenders with domain dx).
      node.style.setProperty("--face", g.p.dx < 0 ? "-1" : "1");
    }
    this.draw();
    this.$("roam").focus({ preventScroll: true });
  }
  /** Plain-language next-place signpost on the pass right after winning the first duel (#168). */
  renderFirstWinGuide() {
    const panel = this.$("first-win-next");
    if (!panel) return;
    const step = this.session.mode === "exploring" ? this.session.firstDuelWinNextStep?.() : null;
    const lang = this.session?.profile?.settings?.language || "ja";
    const key = step ? `${lang}|${step.heading}|${step.passLine || ""}|${step.goalLine || ""}` : "hidden";
    if (this._lastFirstWinKey === key) return;
    this._lastFirstWinKey = key;
    panel.hidden = !step;
    if (!step) return;
    const heading = this.$("first-win-next-heading");
    if (heading) heading.textContent = this.t(step.heading);
    const copy = this.$("first-win-next-copy");
    if (copy) copy.textContent = this.t(step.passLine || step.line);
    const goal = this.$("first-win-next-goal");
    if (goal) {
      goal.hidden = !step.goalLine;
      goal.textContent = step.goalLine ? this.t(step.goalLine) : "";
    }
    const openMap = this.$("first-win-open-map");
    if (openMap) {
      openMap.hidden = !step.showRouteMap;
      openMap.textContent = this.t("Open route map");
    }
    const done = this.$("first-win-next-done");
    if (done) done.textContent = this.t("Got it");
  }
  /** Lead vitals are live; cosmetic followers always display catalog health. */
  drawPartyHud(g) {
    const members = [g.p, ...(g.party?.followers || []).map(id => {
      const hero = heroById(id);
      return { id: hero.id, name: hero.name, hp: hero.hp, maxHp: hero.hp };
    })];
    const hud = this.$("roam-health");
    const roster = members.map(member => member.id).join(",");
    // WU-PLAY-01: brief one-shot pulse on follower chips after a won duel.
    if (g.roam?.swapCue) {
      const elapsed = (g.time || 0) - (g.roam.swapCueAt || 0);
      if (elapsed > 6) g.roam.swapCue = false;
    }
    const cue = !!(g.roam?.swapCue) && (g.roam.contact ?? -1) < 0;
    if (hud.dataset.roster !== roster) {
      hud.replaceChildren();
      this.partyChips = members.map((member, index) => {
        const chip = this.document.createElement("div");
        chip.className = index === 0
          ? "party-hp-chip lead"
          : `party-hp-chip swap-ready${cue ? " swap-cue" : ""}`;
        chip.dataset.partyRole = index === 0 ? "lead" : "follower";
        chip.dataset.heroId = member.id;
        const name = this.document.createElement("strong");
        name.className = "chip-name";
        const hp = this.document.createElement("span");
        hp.className = "chip-hp";
        chip.appendChild(name);
        chip.appendChild(hp);
        // PARTY-03: tap a follower chip between encounters to promote them.
        if (index > 0) {
          if (typeof chip.setAttribute === "function") chip.setAttribute("role", "button");
          chip.tabIndex = 0;
          chip.title = this.t("Tap to take the lead");
          chip.onclick = (event) => {
            event?.preventDefault?.();
            this.onGesture?.();
            this.session.swapLead(member.id);
          };
        } else {
          // Dismiss the post-duel swap cue without swapping.
          chip.onclick = (event) => {
            event?.preventDefault?.();
            if (this.session.g?.roam?.swapCue) {
              this.session.g.roam.swapCue = false;
              this.onGesture?.();
            }
          };
        }
        hud.appendChild(chip);
        return { name, hp, el: chip };
      });
      hud.dataset.roster = roster;
    }
    members.forEach((member, index) => {
      const chip = this.partyChips[index];
      const name = this.t(member.name);
      // Composure rides the lead chip; weather rides the heading chip.
      const composure = index === 0 && member.rattled
        ? this.t(" · Rattled")
        : index === 0 && member.composure
          ? this.t(` · Composure ${Math.floor(member.composure)}/100`)
          : "";
      const vitals = index === 0
        ? this.t(`${Math.ceil(member.hp)} / ${member.maxHp} HEALTH · ${Math.floor(g.p.flow)} FLOW`) + (g.roam.sneaking ? this.t(" · SNEAKING") : "") + composure
        : `${member.hp} / ${member.maxHp} ${this.t("HEALTH")}`;
      if (chip.name.textContent !== name) chip.name.textContent = name;
      if (chip.hp.textContent !== vitals) chip.hp.textContent = vitals;
      const el = chip.el || hud.children[index];
      if (el) {
        el.className = index === 0
          ? "party-hp-chip lead"
          : `party-hp-chip swap-ready${cue ? " swap-cue" : ""}`;
        if (index > 0) el.title = this.t("Tap to take the lead");
      }
    });
    // Weather chip: run-seeded, static per run.
    const weatherChip = this.$("roam-weather");
    const weather = g.weather || WEATHERS[0];
    const weatherKey = `${this.session?.profile?.settings?.language || "ja"}:${weather.id}`;
    if (weatherChip && weatherChip.dataset.weather !== weatherKey) {
      weatherChip.dataset.weather = weatherKey;
      weatherChip.textContent = `${weather.cn} ${this.t(weather.name)}`.replace(/^(.) \1.+$/, "$1");
      if (weather.note) weatherChip.title = this.t(weather.note);
    }
    if (typeof hud.classList?.toggle === "function")
      hud.classList.toggle("swap-cue-active", cue);
    else
      hud.className = cue ? "roam-party-hud swap-cue-active" : "roam-party-hud";
  }
  draw() {
    const g = this.session.g;
    if (!g?.roam) return;
    // Soft follow: deadzone hold + lerp toward cameraFocus ideal; followers share cam.
    const cam = smoothCamera(this.cam, g.p, this.dt);
    this.cam = cam;
    this.applyCamera(cam);
    const weatherOverlay = this.$("roam-weather-overlay");
    if (weatherOverlay) {
      const id = g.weather?.id || "clear";
      if (this._lastWeatherKey !== id) {
        this._lastWeatherKey = id;
        weatherOverlay.hidden = id === "clear" || !expansionArtAvailable(`weather-${id}`);
        weatherOverlay.dataset.weather = id;
        weatherOverlay.style.backgroundImage = weatherOverlay.hidden ? "none" : `url("assets/weather-${id}.png")`;
      }
    }
    const oathChip = this.$("roam-oath");
    if (oathChip) {
      const oath = oathFor([g.p.id, ...(g.party?.followers || [])]);
      oathChip.hidden = !oath || !expansionArtAvailable(`oath-${oath.id}`);
      if (!oathChip.hidden && oathChip.dataset.oath !== oath.id) {
        if (isBrowserRuntime()) {
          const seal = this.document.createElement("span");
          seal.className = "anime-crest-chip";
          seal.textContent = oath.cn || "誓";
          const label = this.document.createElement("span");
          label.textContent = this.t(oath.name);
          oathChip.replaceChildren(seal, label); oathChip.dataset.oath = oath.id;
        } else {
          const icon = this.document.createElement("img");
          icon.src = `assets/oath-${oath.id}.png`; icon.alt = "";
          const label = this.document.createElement("span");
          label.textContent = this.t(oath.name);
          oathChip.replaceChildren(icon, label); oathChip.dataset.oath = oath.id;
        }
      } else if (!oathChip.hidden && oathChip.children[1]) oathChip.children[1].textContent = this.t(oath.name);
    }
    // Sync Qinggong Stamina meter & Q-Mode Doll stage flag
    const arena = this.$("roam-arena");
    const useQMode = isBrowserRuntime() && this.qMode;
    arena?.classList?.toggle?.("q-mode-active", useQMode);
    const stamBar = this.$("roam-stamina-bar");
    const stamMeter = this.$("roam-stamina-meter");
    if (stamBar && typeof g.roam.stamina === "number") {
      const pct = Math.max(0, Math.min(100, (g.roam.stamina / (g.roam.maxStamina || 100)) * 100));
      stamBar.style.width = `${pct}%`;
      stamBar.classList?.toggle?.("exhausted", !!g.roam.sprintExhausted);
      stamMeter?.setAttribute?.("aria-valuenow", Math.round(g.roam.stamina));
    }
    const sprintBtn = this.$("roam-sprint");
    if (sprintBtn) {
      sprintBtn.classList?.toggle?.("sprinting", !!g.roam.sprinting);
      sprintBtn.setAttribute?.("aria-pressed", String(this.sprintHeld || this.sprintToggle));
    }
    // The maze replaces the painted-stone props: thicket art and spawn marks
    // would float inside hedges, so they step aside for the labyrinth.
    const inMaze = !!g.roam.maze;
    const camKey = `${Math.round(cam.x * 4)},${Math.round(cam.y * 4)},${inMaze ? 1 : 0}`;
    if (this._lastCamKey !== camKey) {
      this._lastCamKey = camKey;
      for (let index = 0; index < SPAWN_MARKERS.length; index++) {
        const marker = SPAWN_MARKERS[index];
        const node = this.spawnMarkers[index];
        node.hidden = inMaze;
        if (!inMaze) this.place(node, marker.x, marker.y, cam);
      }
      for (let index = 0; index < BLOCKER_ART.length; index++) {
        const prop = BLOCKER_ART[index];
        const node = this.blockerArt[index];
        node.hidden = inMaze;
        if (!inMaze) {
          this.place(node, prop.x, prop.y, cam);
          node.style.width = `${prop.size / VIEWPORT.width * 100}%`;
          node.style.height = `${prop.size / VIEWPORT.height * 100}%`;
        }
      }
    }
    const routeCanvas = this.$("roam-route-map");
    const routeDetails = this.$("roam-route-details") || routeCanvas?.closest?.("details");
    if (this.$("roam-menu")?.open && routeDetails?.open) {
      paintRouteMap(routeCanvas?.getContext?.("2d"), routeMapModel(g, cam), routeCanvas.width, routeCanvas.height);
      const description = this.$("roam-map-location");
      const location = routeMapLocation(g, this.t);
      if (description && description.textContent !== location) description.textContent = location;
    }
    this.drawPartyHud(g);
    this.renderFirstWinGuide?.();
    const sneak = this.$("roam-sneak");
    if (sneak) sneak.setAttribute("aria-pressed", String(!!g.roam.sneaking));
    const buttons = this.roamActionButtons || this.document.querySelectorAll("[data-roam-action]");
    for (const button of buttons) {
      const action = button.dataset.roamAction;
      button.disabled = this.session.mode !== "exploring" || (action === "dodge" ? g.roam.dodgeCD > 0 : action !== "sneak" && g.roam.strikeCD > 0 || action === "technique" && g.p.flow < techniqueCost(g.p, g.curios));
    }
    const heroNode = this.heroToken || this.$("roam-hero");
    heroNode.style.opacity = g.roam.sneaking ? 0.62 : 1;
    this.place(heroNode, g.p.x, g.p.y, cam);
    if (!this.heroToken) {
      this.$("roam-hero").style.setProperty("--face", g.p.dx < 0 ? "-1" : "1");
      // Lead: animate the movement that survived collision.
      this.applyActorSheet(this.$("roam-hero"), g.p.id, !!g.p.moving);
    }
    for (const follower of g.roam.followers || []) {
      const node = this.followers.get(follower.id);
      const moved = this.followerMoved(follower);
      this.followerMoving.set(follower.id, moved);
      if (!node) continue;
      this.place(node, follower.x, follower.y, cam);
      node.style.setProperty("--face", g.p.dx < 0 ? "-1" : "1");
      node.style.opacity = g.roam.sneaking ? 0.5 : 0.92;
      // Followers stay still sprites unless ${id}-sheet exists in the manifest.
      this.applyActorSheet(node, follower.id, moved);
    }
    this.drawEffects(g, cam);
    for (const enemy of g.roam.field) {
      const node = this.sprites.get(enemy.id);
      if (node) {
        this.place(node, enemy.x, enemy.y, cam);
        // First blood reads on the sprite: the duel will open in your favor.
        if (node.dataset.firstBlood !== String(!!enemy.firstBlood)) {
          node.dataset.firstBlood = String(!!enemy.firstBlood);
          node.classList.toggle("first-blood", !!enemy.firstBlood);
        }
      }
    }
  }
  drawEffects(g, cam = { x: 0, y: 0 }) {
    const c = this.context; if (!c) return;
    const to = (x, y) => worldToScreen(x, y, cam);
    c.clearRect(0, 0, VIEWPORT.width, VIEWPORT.height);
    const terrain = this.terrain;
    if (terrain) {
      terrain.clearRect(0, 0, VIEWPORT.width, VIEWPORT.height);
      const maze = g.roam.maze;
      if (maze) {
        const scene = roamScene(this.session.act.id);
        if (scene.mazeStyle) {
          const art = this.roamImageFor(scene.art);
          if (art && !this.roadPatterns.has(scene.mazeStyle)) {
            this.roadPatterns.set(scene.mazeStyle, mazeRoadPattern(this.document, terrain, art, scene.mazeStyle));
          }
          terrain.save();
          terrain.translate(-cam.x, -cam.y);
          terrain.fillStyle = this.roadPatterns.get(scene.mazeStyle) || scene.mazeStyle.floor;
          terrain.fillRect(cam.x, cam.y, VIEWPORT.width, VIEWPORT.height);
          terrain.restore();
        }
        const wallImage = this.roamImageFor(scene.mazeStyle?.wallPanel ? scene.art : scene.blocker);
        paintMazeWalls(terrain, maze, cam, wallImage, scene);
      }
      this.drawShrines(terrain, g, to);
      const useQMode = isBrowserRuntime() && this.qMode;
      if (!useQMode) {
        terrain.fillStyle = "#06141088";
        const drawShadow = (actor) => {
          const sx = actor.x - cam.x, sy = actor.y - cam.y;
          if (sx < -48 || sx > VIEWPORT.width + 48 || sy < -32 || sy > VIEWPORT.height + 32) return;
          terrain.beginPath();
          terrain.ellipse(sx, sy, 32, 9, 0, 0, Math.PI * 2);
          terrain.fill();
        };
        drawShadow(g.p);
        const followers = g.roam.followers;
        if (followers) for (let i = 0; i < followers.length; i++) drawShadow(followers[i]);
        const field = g.roam.field;
        for (let i = 0; i < field.length; i++) drawShadow(field[i]);
      }
    }
    // Per-act ambient drifting bamboo leaves / petals / embers + Qinggong footstep dust
    const actorLayer = this.actorsCtx || c;
    if (this.actorsCtx) this.actorsCtx.clearRect(0, 0, VIEWPORT.width, VIEWPORT.height);
    if (isBrowserRuntime()) {
      drawAmbientActParticles(c, VIEWPORT.width, VIEWPORT.height, this.session.act?.id || "jade-gate", this.animTime);
    }
    drawRoamDustAndStreaks(actorLayer, g.roam, to);

    // Cute Q-Mode (Chibi Doll) depth-sorted 60fps Canvas actors on mid-ground #roam-actors (below weather overlay)!
    if (isBrowserRuntime() && this.qMode) {
      // Sprint speed-afterimages behind the lead chibi doll
      const leadMeta = heroById(g.p.id) || g.p;
      for (const ghost of g.roam.afterimages || []) {
        const gp = to(ghost.x, ghost.y);
        const ratio = Math.max(0, ghost.life / Math.max(0.01, ghost.maxLife || 0.26));
        drawChibiDoll(actorLayer, leadMeta, {
          x: gp.x, y: gp.y, sizePx: 118, moveDir: ghost.dx || 1,
          moving: true, sprinting: true, timeS: this.animTime,
          color: ghost.color || g.p.color || "#7cf5e2",
          alpha: ratio * 0.45, isGhost: true,
        });
      }
      const actors = [];
      for (const enemy of g.roam.field) {
        actors.push({ y: enemy.y, kind: "enemy", actor: enemy });
      }
      for (let i = 0; i < (g.roam.followers || []).length; i++) {
        const f = g.roam.followers[i];
        actors.push({ y: f.y, kind: "follower", actor: f, idx: i });
      }
      actors.push({ y: g.p.y, kind: "hero", actor: g.p });
      actors.sort((a, b) => a.y - b.y);
      for (const item of actors) {
        const pt = to(item.actor.x, item.actor.y);
        if (pt.x < -110 || pt.x > VIEWPORT.width + 110 || pt.y < -120 || pt.y > VIEWPORT.height + 140) continue;
        if (item.kind === "hero") {
          const heroMeta = heroById(g.p.id) || g.p;
          drawChibiDoll(actorLayer, heroMeta, {
            x: pt.x, y: pt.y, sizePx: 118, moveDir: g.p.dx < 0 ? -1 : 1,
            moving: !!g.p.moving, sprinting: !!g.roam.sprinting, sneaking: !!g.roam.sneaking,
            timeS: this.animTime, color: heroMeta?.isekai?.auraColor || g.p.color || "#7cf5e2",
          });
        } else if (item.kind === "follower") {
          const fMeta = heroById(item.actor.id) || item.actor;
          const fMoving = !!this.followerMoving.get(item.actor.id);
          drawChibiDoll(actorLayer, fMeta, {
            x: pt.x, y: pt.y, sizePx: 98, moveDir: g.p.dx < 0 ? -1 : 1,
            moving: fMoving, sprinting: fMoving && !!g.roam.sprinting, sneaking: !!g.roam.sneaking,
            timeS: this.animTime, phaseOffset: (item.idx + 1) * 1.1,
            color: fMeta?.isekai?.auraColor || fMeta?.color || "#7cf5e2", alpha: 0.94,
          });
        } else {
          const enemy = item.actor;
          drawChibiDoll(actorLayer, enemy, {
            x: pt.x, y: pt.y, sizePx: enemy.boss ? 124 : 104,
            moveDir: enemy.dx != null ? enemy.dx : (g.p.x < enemy.x ? -1 : 1),
            moving: !!enemy.moving, sprinting: false, sneaking: false,
            timeS: this.animTime, phaseOffset: (enemy.homeX || 0) * 0.03,
            color: enemy.color || "#ff9c90",
            alerted: !!enemy.alerted, firstBlood: !!enemy.firstBlood,
          });
        }
      }
    }
    for (const e of g.roam.field) if (e.ranged) {
      const p = to(e.x, e.y);
      c.fillStyle = '#100e12'; c.fillRect(p.x-32, p.y-150, 64, 6);
      c.fillStyle = '#efbd79'; c.fillRect(p.x-32, p.y-150, 64*e.hp/e.maxHp, 6);
      if (e.aim) {
        const a = to(e.aim.x, e.aim.y);
        c.setLineDash([12,10]); c.lineWidth=3; c.strokeStyle='#ffb466aa'; c.beginPath();
        c.moveTo(p.x, p.y-40); c.lineTo(a.x, a.y-40); c.stroke(); c.setLineDash([]);
        c.beginPath(); c.arc(a.x, a.y, 28, 0, Math.PI*2); c.stroke();
      }
    }
    if (g.roam.pillar) {
      const {x, y, time} = g.roam.pillar;
      const p = to(x, y);
      c.save(); c.setLineDash([12, 7]); c.strokeStyle = time < .4 ? '#ff6868' : '#e6b46a';
      c.lineWidth = time < .4 ? 7 : 4; c.beginPath(); c.arc(p.x, p.y, 55, 0, Math.PI*2); c.stroke();
      c.setLineDash([]); c.fillStyle = '#2a100f66'; c.beginPath(); c.arc(p.x, p.y, 55, 0, Math.PI*2); c.fill(); c.restore();
    }
    for (const s of g.roam.shots) {
      const p = to(s.x, s.y);
      c.save(); c.translate(p.x, p.y-40); c.rotate(Math.atan2(s.vy, s.vx));
      c.strokeStyle='#fff0bb'; c.lineWidth=3; c.beginPath(); c.moveTo(-32,0);c.lineTo(10,0);c.lineTo(2,-5);c.moveTo(10,0);c.lineTo(2,5);c.stroke(); c.restore();
    }
    for (const e of g.roam.effects) {
      const p = to(e.x, e.y);
      c.save(); c.globalAlpha=Math.min(1,e.life*3); c.strokeStyle=g.p.color; c.lineWidth=e.kind==='technique'?9:4;
      if (['strike','technique'].includes(e.kind)) { c.beginPath(); c.arc(p.x, p.y-40, (.6-e.life)*220+30, -2.5, .7); c.stroke(); }
      if (e.text) { c.fillStyle=e.kind==='hurt'?'#ffafa4':'#fff2c5';c.font='bold 30px Georgia';c.textAlign='center';c.fillText(this.t(e.text), p.x, p.y-115-(.55-e.life)*70); }
      c.restore();
    }
    if (this.debugCollision) paintCollisionDebug(c, cam, { blockers: g.roam.maze?.rects });
  }
  roamImageFor(asset) {
    if (!this.roamImages) this.roamImages = new Map();
    if (!this.roamImages.has(asset)) {
      const image = this.document.createElement("img");
      const entry = { image: null };
      this.roamImages.set(asset, entry);
      image.onload = () => { entry.image = image; };
      image.src = `assets/${asset}.png`;
    }
    return this.roamImages.get(asset).image;
  }
  /** Wayside shrines: a stone lantern whose light dies once the rest is used. */
  drawShrines(c, g, to) {
    for (const shrine of g.roam.shrines || []) {
      const p = to(shrine.x, shrine.y);
      if (p.x < -120 || p.x > VIEWPORT.width + 120 || p.y < -120 || p.y > VIEWPORT.height + 120) continue;
      c.save();
      c.globalAlpha = shrine.used ? 0.45 : 1;
      if (!shrine.used) {
        const glow = 26 + Math.sin(this.animTime * 3) * 6;
        const grad = c.createRadialGradient(p.x, p.y - 36, 4, p.x, p.y - 36, glow);
        grad.addColorStop(0, "#ffd98acc");
        grad.addColorStop(1, "#ffd98a00");
        c.fillStyle = grad;
        c.beginPath(); c.arc(p.x, p.y - 36, glow, 0, Math.PI * 2); c.fill();
      }
      c.fillStyle = "#57584f";
      c.fillRect(p.x - 14, p.y - 26, 28, 26);
      c.fillStyle = shrine.used ? "#3f4038" : "#ffd98a";
      c.fillRect(p.x - 9, p.y - 46, 18, 20);
      c.restore();
    }
  }
  /** Cached FRAME-00 sheet row for heroId, or null (legacy still). */
  sheetFor(heroId) {
    if (this.sheetByHero.has(heroId)) return this.sheetByHero.get(heroId);
    const sheet = loadRoamSheetManifest(this.manifest, heroId);
    this.sheetByHero.set(heroId, sheet);
    return sheet;
  }
  /** Detect follower locomotion from position deltas (no domain flag). */
  followerMoved(follower) {
    const prev = this.followerPrev.get(follower.id);
    this.followerPrev.set(follower.id, { x: follower.x, y: follower.y });
    if (!prev) return false;
    return Math.hypot(follower.x - prev.x, follower.y - prev.y) > 0.5;
  }
  /**
   * Sample walk while moving; when stopped pin a single still cell (no looping idle).
   * WU-FRAME-09: standing = frozen frame; animate walk / attack film only.
   * Missing sheet record → clearSheetFrame (no crash).
   */
  applyActorSheet(node, heroId, moving) {
    if (!node) return;
    if (isBrowserRuntime()) {
      // Browser runtime displays transparent 17–18 isekai anime cutout sprites
      // with smooth anime stride animation instead of legacy realistic sheets.
      clearSheetFrame(node);
      node.style.setProperty?.("--foot-x", "50%");
      node.style.setProperty?.("--foot-y", "96%");
      node.classList?.toggle?.("isekai-stride", !!moving);
      return;
    }
    const sheet = this.sheetFor(heroId);
    node.classList?.toggle?.("original-walk", !sheet && heroId === "hu-sanniang" && moving);
    const cell = moving && sheet?.anims.walk ? sampleAnim(sheet.anims.walk, this.animTime) : null;
    const feet = (cell && sheet?.frameFeet?.[cell.row * 2 + cell.col]) || sheet?.stillFeet || [50, 96];
    node.style.setProperty?.("--foot-x", `${feet[0]}%`);
    node.style.setProperty?.("--foot-y", `${feet[1]}%`);
    if (!sheet?.anims) {
      clearSheetFrame(node);
      return;
    }
    if (cell) {
      applySheetFrame(node, sheet, cell);
      return;
    }
    // Standing: frozen still — first idle cell or [0,0]; never advance idle loop.
    if (!sheet.anims.idle) { clearSheetFrame(node); return; }
    const first = sheet.anims.idle?.frames?.[0];
    const still = first?.length >= 2 ? { col: first[0], row: first[1] } : { col: 0, row: 0 };
    applySheetFrame(node, sheet, still);
  }
  dispose() {
    if (this.cancel && this.frame) this.cancel(this.frame);
    this.off.forEach((off) => off());
    this.blockerArt.forEach((node) => node.remove());
    this.spawnMarkers.forEach((node) => node.remove());
    this.document.defaultView?.removeEventListener("blur", this.clearKeys);
    this.document.removeEventListener("visibilitychange", this.clearKeys);
    this.document.removeEventListener("keydown", this.keydown);
    this.document.removeEventListener("keyup", this.keyup);
  }
}
