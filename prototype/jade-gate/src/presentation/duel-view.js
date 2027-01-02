import { translate } from "../locales/i18n.js";
import { DuelCinematic } from "./duel-cinematic.js";
import { HERO_TECHNIQUES } from "../content/duels.js";
import { ASSIST_DAMAGE } from "../domain/card-combat.js";
import {
  buildExchangeReplay,
  deltaSign,
  formatSignedDelta,
  prefersReducedMotion,
  replayStepState,
  stepNumericBadges,
} from "../domain/exchange-replay.js";
import { buildExchangeLog } from "../domain/exchange-log.js";
import { previewEndMark, simulateCardOutcome } from "../domain/action-preview.js";
import {
  STATUS_ICON_SVG,
  STATUS_MOTION_MS,
  combatantStatusGlyphs,
  diffStatusGlyphs,
  statusDurationBadge,
} from "../domain/status-glyphs.js";
import { heroById } from "../content/heroes.js";
import { weaponById } from "../content/weapons.js";
import { curioById, techniqueCost } from "../content/curios.js";
import { signatureById, oathFor } from "../content/expansion.js";
import { signatureArtFor, specialArtFor, expansionArtAvailable } from "../content/expansion-art.js";
import { specialArtsFor, stanceById, EXTRA_ACTION_KEYS } from "../content/special-arts.js";
import { characterArt } from "./character-art.js";
import {
  isekaiPortraitPath,
  eyeCutinPath,
  combatStripPath,
  allActionStripPathsFor,
  applyIsekaiCutoutToImg,
  getCutoutCanvasSync,
  getCutoutCanvas,
  getRawImage,
  getSpriteStripFrames,
  getSpriteStripFramesSync,
  facingSignFor,
} from "../platform/isekai-sprite.js";
import { drawArticulatedFighter, drawAmbientActParticles } from "./cinema-rig.js";

const isBrowserRuntime = () => typeof Image !== "undefined" && typeof document !== "undefined";

const ACTION_HOTKEYS = Object.freeze({
  "1": "attack", "2": "guard", "3": "technique", "4": "tea",
  "5": "signature", "6": "burst", "7": "parry", "8": "ultimate",
  "9": "aerial", "0": "awaken", q: "breaker", Q: "breaker", r: "mirage", R: "mirage",
});

export const ACTION_TIERS = Object.freeze(["core", "special", "tactical"]);

/** Pure helper: step mobile action tier left/right without wrapping past ends. */
export function nextActionTier(current, delta = 1) {
  const idx = ACTION_TIERS.indexOf(current);
  const base = idx >= 0 ? idx : 0;
  const next = Math.max(0, Math.min(ACTION_TIERS.length - 1, base + (delta >= 0 ? 1 : -1)));
  return ACTION_TIERS[next];
}

/** Pure helper: summarize visible, enabled, ready, and recommended action counts per tier. */
export function summarizeTierStates(buttons) {
  const summary = {
    core: { visible: 0, enabled: 0, ready: 0, recommended: 0 },
    special: { visible: 0, enabled: 0, ready: 0, recommended: 0 },
    tactical: { visible: 0, enabled: 0, ready: 0, recommended: 0 },
  };
  for (const btn of buttons || []) {
    const tier = btn?.tier || btn?.dataset?.tier;
    if (!tier || !(tier in summary) || btn.hidden) continue;
    const bucket = summary[tier];
    bucket.visible++;
    if (!btn.disabled) bucket.enabled++;
    const ready = btn.ready === true || btn.dataset?.ready === "true";
    const recommended = btn.recommended === true || btn.dataset?.recommended === "true";
    if (ready && !btn.disabled) bucket.ready++;
    if (recommended && !btn.disabled) bucket.recommended++;
  }
  return summary;
}

export class DuelView {
  constructor(session, document, onGesture = () => {}) {
    this.session = session;
    this.t = (text) => translate(text, session.profile.settings.language);
    this.language = session.profile.settings.language;
    this.document = document;
    this._domCache = new Map();
    this.$ = (id) => {
      if (this._domCache.has(id)) return this._domCache.get(id);
      const el = document.getElementById(id);
      if (el) this._domCache.set(id, el);
      return el;
    };
    this.onGesture = onGesture;
    this.busy = false;
    this.activeTier = "core";
    this._stageRaf = 0;
    this._lastTrackKey = "";
    this._lastLogKey = "";
    this._swipeOrigin = null;
    this._replayTimer = 0;
    this._replayState = null;
    this._exchangeLogOpen = false;
    this._selectedAction = null;
    this._statusGlyphs = { hero: [], enemy: [] };
    this._statusKey = { hero: "", enemy: "" };
    this._statusExitTimers = { hero: 0, enemy: 0 };
    this._openStatusDetail = { hero: null, enemy: null };
    this._pointerStatusKey = "";
    this.cinematic = new DuelCinematic(document, this.$("duel-table"), (cue) => session.bus.emit("audio:sfx", cue), (text) => this.t(text));
    this.actionButtons = [...document.querySelectorAll("[data-action]")];
    for (const button of this.actionButtons)
      button.onclick = () => this.selectAction(button.dataset.action);
    const previewConfirm = this.$("duel-preview-confirm");
    if (previewConfirm) previewConfirm.onclick = () => this.confirmSelectedAction();
    const previewCancel = this.$("duel-preview-cancel");
    if (previewCancel) previewCancel.onclick = () => this.cancelActionPreview();
    this.tierTabs = [...(document.querySelectorAll?.("[data-tier-tab]") || [])];
    for (const tab of this.tierTabs)
      tab.onclick = () => this.setActionTier(tab.dataset.tierTab);
    this.stanceButtons = [...document.querySelectorAll("[data-stance]")];
    for (const button of this.stanceButtons)
      button.onclick = () => {
        if (this.busy || this.session.mode !== "playing") return;
        this.onGesture();
        this.session.combat?.setStance?.(button.dataset.stance);
      };
    const assistBtn = this.$("card-assist");
    if (assistBtn) assistBtn.onclick = () => this.assist();
    const resultRetry = this.$("duel-result-retry");
    if (resultRetry) resultRetry.onclick = () => session.retryFirstDuel();
    const resultContinue = this.$("duel-result-continue");
    if (resultContinue) resultContinue.onclick = () => session.acknowledgeFirstDuelResult();
    const replayOpen = this.$("duel-replay-open");
    if (replayOpen) replayOpen.onclick = () => this.startReplay();
    const replaySkip = this.$("duel-replay-skip");
    if (replaySkip) replaySkip.onclick = (event) => {
      event?.stopPropagation?.();
      this.skipReplay();
    };
    const replayStrip = this.$("duel-replay-strip");
    if (replayStrip) replayStrip.onclick = () => this.skipReplay();
    const exchangeToggle = this.$("duel-exchange-toggle");
    if (exchangeToggle) exchangeToggle.onclick = () => this.toggleExchangeLog();
    const intentBadge = this.$("intent-badge");
    if (intentBadge) {
      intentBadge.onclick = () => {
        if (!intentBadge.dataset) return;
        const expanded = intentBadge.dataset.expanded === "true";
        intentBadge.dataset.expanded = expanded ? "false" : "true";
        intentBadge.setAttribute?.("aria-expanded", String(!expanded));
      };
    }
    this._onDeckTouchStart = (event) => {
      const t = event.changedTouches?.[0];
      this._swipeOrigin = t ? { x: t.clientX, y: t.clientY } : null;
    };
    this._onDeckTouchEnd = (event) => {
      if (!this._swipeOrigin) return;
      const t = event.changedTouches?.[0];
      const origin = this._swipeOrigin;
      this._swipeOrigin = null;
      if (!t) return;
      const dx = t.clientX - origin.x;
      const dy = t.clientY - origin.y;
      if (Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        this.shiftActionTier(dx < 0 ? 1 : -1);
      }
    };
    const deck = this.$("duel-actions");
    if (deck?.addEventListener) {
      deck.addEventListener("touchstart", this._onDeckTouchStart, { passive: true });
      deck.addEventListener("touchend", this._onDeckTouchEnd, { passive: true });
    }
    for (const id of ["hero-image", "enemy-image"])
      this.$(id).onerror = () => { this.$(id).hidden = true; };
    this.keydown = (event) => {
      if (event.repeat || event.altKey || event.metaKey || event.ctrlKey ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)) return;
      if (session.g?.duel?.result?.pending) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          session.acknowledgeFirstDuelResult();
        }
        return;
      }
      if (this._replayState?.active && (event.key === "Escape" || event.key === " " || event.key === "Enter")) {
        event.preventDefault();
        this.skipReplay();
        return;
      }
      if (event.key === "Escape" && (this._openStatusDetail.hero || this._openStatusDetail.enemy)) {
        event.preventDefault();
        this.clearStatusDetails();
        return;
      }
      if (this._selectedAction && session.mode === "playing" && !this.busy) {
        if (event.key === "Escape") {
          event.preventDefault();
          this.cancelActionPreview();
          return;
        }
        const interactiveTarget = ["BUTTON", "A", "SUMMARY"].includes(event.target?.tagName);
        if (!interactiveTarget && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          this.confirmSelectedAction();
          return;
        }
      }
      if (event.key === "Escape" && ["playing", "paused"].includes(session.mode)) {
        event.preventDefault();
        session.pause();
      } else if (session.mode === "playing" && this.busy && (event.key === " " || event.key === "Enter")) {
        event.preventDefault();
        this.cinematic.skip();
      } else if (session.mode === "playing") {
        const action = ACTION_HOTKEYS[event.key];
        if (action) { event.preventDefault(); this.selectAction(action); }
      }
    };
    document.addEventListener("keydown", this.keydown);
    this._onDocumentClick = (event) => {
      if (!this._openStatusDetail.hero && !this._openStatusDetail.enemy) return;
      if (event?.target?.closest?.(".status-line, .status-detail")) return;
      this.clearStatusDetails();
    };
    document.addEventListener("click", this._onDocumentClick);
    this.off = [
      session.bus.on("settings:changed", (settings) => {
        const nextReduced = prefersReducedMotion(
          this.session,
          this.document.defaultView || (typeof window !== "undefined" ? window : null)
        );
        if (this._replayState?.active && nextReduced !== this._replayState.reduced) {
          this.skipReplay();
        }
        if (nextReduced) {
          this.clearStatusMotion("hero");
          this.clearStatusMotion("enemy");
        }
        if (this.language !== settings.language) {
          this.language = settings.language;
          this._lastTrackKey = "";
          this._lastLogKey = "";
          this.cinematic.cancel(); this.busy = false;
          this.render();
        }
      }),
      session.bus.on("card:changed", () => this.render()),
      session.bus.on("duel:result", () => this.render()),
      session.bus.on("state:changed", ({ previous, current }) => {
        this.skipReplay();
        this.cancelActionPreview();
        this.clearStatusDetails();
        this.resetStatusMotion();
        this.cinematic.cancel();
        this.busy = false;
        this.$("duel-table").className = "duel-table";
        if (current === "playing") {
          this.setActionTier("core");
          const badge = this.$("intent-badge");
          if (badge?.dataset) {
            badge.dataset.expanded = "false";
            badge.setAttribute?.("aria-expanded", "false");
          }
          const journal = this.$("battle-journal");
          if (journal && typeof window !== "undefined" && window.matchMedia?.("(max-width: 700px)")?.matches) {
            journal.open = false;
          }
        }
        this.render();
        if (previous === "exploring" && current === "playing" && session.g?.duel)
          this.cinematic.intro(session.g.p, session.g.enemies[0], !!session.g.duel.openingStun, session.profile.settings.reducedMotion);
      }),
    ];
    this.setActionTier("core");
    this.render();
  }

  setActionTier(tier) {
    if (!ACTION_TIERS.includes(tier)) return this.activeTier;
    this.activeTier = tier;
    const deck = this.$("duel-actions");
    if (deck?.dataset) deck.dataset.activeTier = tier;
    for (const tab of this.tierTabs || []) {
      const selected = tab.dataset?.tierTab === tier;
      tab.setAttribute?.("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    return this.activeTier;
  }

  shiftActionTier(delta) {
    return this.setActionTier(nextActionTier(this.activeTier, delta));
  }

  syncTierTabs() {
    if (!this.tierTabs?.length) return;
    const deckButtons = [...(this.actionButtons || [])];
    const assistBtn = this.$("card-assist");
    if (assistBtn) deckButtons.push(assistBtn);
    const summary = summarizeTierStates(deckButtons);
    for (const tab of this.tierTabs) {
      const tier = tab.dataset?.tierTab;
      const stats = summary[tier];
      if (!stats) continue;
      if (tab.dataset) {
        tab.dataset.hasReady = stats.ready > 0 ? "true" : "false";
        tab.dataset.hasRecommended = stats.recommended > 0 ? "true" : "false";
      }
      const countEl = tab.querySelector?.(".tier-count");
      if (countEl) countEl.textContent = `${stats.enabled}/${stats.visible}`;
    }
  }

  /** Select an action to preview expected HP & posture changes before confirming (#228). */
  selectAction(action) {
    if (this.busy || this.session.mode !== "playing" || this.session.g?.duel?.result?.pending) return false;
    const intent = this.session.combat?.intent?.();
    const preview = simulateCardOutcome(this.session.g, action, { intent });
    if (!preview) return false;
    this.onGesture();
    this.skipReplay();
    if (this._selectedAction === action) return this.confirmSelectedAction();
    this._selectedAction = action;
    this.renderActionPreview();
    return true;
  }

  /** Confirm the currently previewed action and execute the real turn (#228). */
  confirmSelectedAction() {
    const action = this._selectedAction;
    if (!action || this.busy || this.session.mode !== "playing") return false;
    this._selectedAction = null;
    this.renderActionPreview();
    this.act(action);
    return true;
  }

  /** Cancel the active action preview without spending a turn (#228). */
  cancelActionPreview() {
    const had = !!this._selectedAction;
    this._selectedAction = null;
    this.renderActionPreview();
    return had;
  }

  /** Sync the action outcome preview panel from exact shared combat resolution (#228). */
  renderActionPreview() {
    const panel = this.$("duel-action-preview");
    const buttons = this.actionButtons || this.document?.querySelectorAll?.("[data-action]") || [];
    const g = this.session?.g;
    const canShow =
      !!this._selectedAction &&
      !this.busy &&
      this.session?.mode === "playing" &&
      !!g?.duel &&
      !g.duel.result?.pending;
    const intent = canShow ? this.session.combat?.intent?.() : null;
    const preview = canShow ? simulateCardOutcome(g, this._selectedAction, { intent }) : null;
    if (!preview) this._selectedAction = null;

    for (const btn of buttons) {
      const selected = !!preview && btn.dataset?.action === preview.action;
      if (btn.dataset) btn.dataset.selected = selected ? "true" : "false";
      btn.setAttribute?.("aria-pressed", String(selected));
    }
    if (!panel) return;
    const endEl = this.$("duel-preview-end");
    if (!preview) {
      panel.hidden = true;
      if (panel.dataset) {
        delete panel.dataset.action;
        delete panel.dataset.known;
        delete panel.dataset.outcome;
        delete panel.dataset.endMark;
      }
      if (endEl) {
        endEl.hidden = true;
        endEl.textContent = "";
        if (endEl.dataset) delete endEl.dataset.endMark;
      }
      return;
    }
    const endMark = previewEndMark(preview);
    panel.hidden = false;
    if (panel.dataset) {
      panel.dataset.action = preview.action;
      panel.dataset.known = preview.known ? "true" : "false";
      panel.dataset.outcome = preview.outcome;
      panel.dataset.endMark = endMark ? endMark.kind : "none";
    }
    if (endEl) {
      endEl.hidden = !endMark;
      endEl.textContent = endMark ? `${endMark.icon} ${this.t(endMark.label)}` : "";
      if (endEl.dataset) {
        if (endMark) endEl.dataset.endMark = endMark.kind;
        else delete endEl.dataset.endMark;
      }
    }
    const title = this.$("duel-preview-title");
    if (title) title.textContent = this.t("EXPECTED OUTCOME");
    const card = this.$("duel-preview-card");
    if (card) card.textContent = this.t(preview.cardLabel);
    const confirmBtn = this.$("duel-preview-confirm");
    if (confirmBtn) confirmBtn.textContent = this.t("Confirm");
    const cancelBtn = this.$("duel-preview-cancel");
    if (cancelBtn) cancelBtn.textContent = this.t("Cancel");

    const metrics = this.$("duel-preview-metrics");
    if (!metrics) return;
    if (!preview.known) {
      const unknown = this.document.createElement("span");
      unknown.className = "preview-unknown";
      if (unknown.dataset) unknown.dataset.known = "false";
      unknown.textContent = `${this.t("Unknown")} · ${this.t("Rival action hidden — outcome unknown.")}`;
      metrics.replaceChildren?.(unknown);
      return;
    }
    const chips = [
      { metric: "hero-hp", tag: "You HP", delta: preview.heroHpDelta, after: preview.heroHpAfter, sign: deltaSign(preview.heroHpDelta) },
      { metric: "rival-hp", tag: "Rival HP", delta: preview.rivalHpDelta, after: preview.rivalHpAfter, sign: deltaSign(-preview.rivalHpDelta) },
      { metric: "flow", tag: "Flow", delta: preview.heroFlowDelta, after: preview.heroFlowAfter, sign: deltaSign(preview.heroFlowDelta) },
      { metric: "focus", tag: "Focus", delta: preview.rivalFocusDelta, after: preview.rivalFocusAfter, sign: deltaSign(-preview.rivalFocusDelta) },
    ].map((c) => {
      const el = this.document.createElement("span");
      el.className = "preview-metric";
      if (el.dataset) {
        el.dataset.metric = c.metric;
        el.dataset.sign = c.sign;
      }
      el.textContent = `${this.t(c.tag)} ${formatSignedDelta(c.delta)} (${c.after})`;
      return el;
    });
    metrics.replaceChildren?.(...chips);
  }

  act(action) {
    if (this.busy || this.session.mode !== "playing") return;
    this._selectedAction = null;
    this.renderActionPreview();
    this.skipReplay();
    this.onGesture();
    this.busy = true;
    try {
      const result = this.session.combat.preview(action);
      if (!result) { this.busy = false; this.render(); return; }
      this.render();
      this.$("duel-table").scrollIntoView?.({ block: "nearest", behavior: "instant" });
      const combat = this.session.combat;
      const reduced = this.session.profile.settings.reducedMotion;
      this.cinematic.play(action, this.session.g.p, this.session.g.enemies[0], result, reduced, () => {
        this.busy = false;
        if (this.session.mode === "playing" && this.session.combat === combat) combat.act(action, { silent: true });
        this.render();
      });
    } catch (error) {
      this.cinematic.cancel(); this.busy = false;
      this.$("app-status").textContent = this.t(error.message);
      this.render();
    }
  }

  /** WU-PARTY-09I: once-per-duel free assist after lead dealt damage. */
  assist() {
    if (this.busy || this.session.mode !== "playing") return;
    this.skipReplay();
    this.onGesture();
    const g = this.session.g, d = g?.duel, enemy = g?.enemies?.[0];
    const followers = g?.party?.followers;
    if (!d || !enemy || !Array.isArray(followers) || !followers.length) return;
    if (!d.assistReady || d.assistUses >= (d.assistLimit || 1) || this.session.g?.encounterDone) return;
    const follower = heroById(followers[0]);
    if (!follower) return;
    const oath = oathFor([g.p.id, ...followers]);
    const damage = Math.round(ASSIST_DAMAGE * (oath ? oath.assistMultiplier : 1));
    this.busy = true;
    this.render();
    const combat = this.session.combat;
    const reduced = this.session.profile.settings.reducedMotion;
    this.cinematic.assistFlash({ follower, oath, damage }, g.p, enemy, reduced, () => {
      this.busy = false;
      let result = false;
      if (this.session.mode === "playing" && this.session.combat === combat)
        result = combat.assistStrike?.() || false;
      this.render();
      return result;
    });
  }

  image(id, art, name, { isekaiSrc = null, faceSign = 1 } = {}) {
    const img = this.$(id);
    if (isBrowserRuntime() && isekaiSrc) {
      // Flicker-free browser path: NEVER flash legacy -sprite.png on re-render!
      img.hidden = false;
      applyIsekaiCutoutToImg(img, isekaiSrc);
      getCutoutCanvas(isekaiSrc);
      img.style.setProperty("--card-face", String(faceSign));
    } else {
      if (img.getAttribute("src") !== art.src) { img.hidden = false; img.src = art.src; }
    }
    img.alt = this.t(name);
    img.style.objectPosition = art.position;
    img.style.objectFit = art.fit;
    img.dataset.artFit = art.fit;
  }

  meter(id, value, max) {
    const pct = `${Math.max(0, Math.min(100, (value / max) * 100))}%`;
    this.$(`${id}-bar`).style.width = pct;
    const lag = this.$(`${id}-lag`);
    if (lag) lag.style.width = pct;
    const meter = this.$(`${id}-meter`);
    meter.setAttribute("aria-valuenow", Math.ceil(value));
    meter.setAttribute("aria-valuemin", 0);
    meter.setAttribute("aria-valuemax", max);
  }

  startLiveStageLoop() {
    if (!isBrowserRuntime() || this._stageRaf || typeof requestAnimationFrame !== "function") return;
    const canvas = this.$("duel-stage-canvas");
    const ctx = canvas?.getContext?.("2d");
    if (!ctx) return;

    const tick = (now) => {
      const { g, mode } = this.session;
      if (mode !== "playing" || !g?.duel || !g.enemies?.[0] || this.busy || this.document.hidden) {
        this._stageRaf = 0;
        return;
      }
      const w = canvas.width || 1280;
      const h = canvas.height || 460;
      const timeS = now / 1000;
      const p = g.p, d = g.duel, enemy = g.enemies[0];
      const heroMeta = heroById(p.id) || p;
      const heroSrc = isekaiPortraitPath(heroMeta);
      const enemySrc = isekaiPortraitPath(enemy);
      const heroStripSrc = combatStripPath(heroMeta);
      const enemyStripSrc = combatStripPath(enemy);
      const heroSprite = getCutoutCanvasSync(heroSrc);
      const enemySprite = getCutoutCanvasSync(enemySrc);
      const heroStrip = heroStripSrc ? getSpriteStripFramesSync(heroStripSrc, 5) : null;
      const enemyStrip = enemyStripSrc ? getSpriteStripFramesSync(enemyStripSrc, 5) : null;
      const stance = d.stance || p.stance || "jade";
      const intent = this.session.combat?.intent?.() || { kind: "strike" };
      const heroColor = heroMeta?.isekai?.auraColor || p.color || "#7cf5e2";
      const rivalColor = enemy.color || "#ff9c90";

      ctx.clearRect(0, 0, w, h);
      drawAmbientActParticles(ctx, w, h, this.session.act?.id || "jade-gate", timeS);

      // Subtle arena clash glow on ground between face-to-face fighters
      ctx.save();
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.88, 16, w * 0.5, h * 0.88, w * 0.36);
      grad.addColorStop(0, "rgba(216, 201, 163, 0.16)");
      grad.addColorStop(1, "transparent");
      ctx.fillStyle = grad;
      ctx.fillRect(0, h * 0.65, w, h * 0.35);
      ctx.restore();

      const footY = h * 0.90;
      const heightPx = h * 0.80;

      // Hero stands on LEFT facing RIGHT → in calm poised guard (`stripFrame: 0`, ZERO GIF hand-waving!)
      if (heroSprite || heroStrip) {
        drawArticulatedFighter(ctx, heroSprite, {
          x: 0.25, y: 0, stripFrame: 0,
          crouch: stance === "gale" ? 0.06 : 0.01,
          torsoTwist: stance === "gale" ? 5 : stance === "mirror" ? -4 : 1,
          aura: d.charged ? 0.85 : 0.24,
          shield: stance === "mirror" ? 0.32 : 0,
          charged: d.charged ? 1 : 0,
        }, {
          cx: w * 0.32, footY, heightPx,
          faceSign: heroStrip ? facingSignFor(heroMeta, "right", { strip: true }) : facingSignFor(heroMeta, "right"),
          color: heroColor, timeS, stance,
          stripFrames: heroStrip,
        });
      }

      // Rival stands on RIGHT facing ← LEFT in calm waiting guard (`stripFrame: 0`, ZERO weird hand twitching!)
      if (enemySprite || enemyStrip) {
        const intentAura = intent.special ? "special"
          : intent.kind === "heavy" ? "heavy"
          : intent.kind === "guard" ? "guard"
          : null;
        drawArticulatedFighter(ctx, enemySprite, {
          x: 0.75, y: 0, stripFrame: 0,
          crouch: intent.kind === "heavy" ? 0.06 : 0.01,
          torsoTwist: intent.kind === "heavy" ? 5 : intent.kind === "guard" ? -4 : 1,
          aura: intentAura ? 0.65 : 0.18,
          shield: intent.kind === "guard" ? 0.65 : 0,
        }, {
          cx: w * 0.68, footY, heightPx,
          faceSign: enemyStrip ? facingSignFor(enemy, "left", { strip: true }) : facingSignFor(enemy, "left"),
          color: rivalColor, timeS, stance: "jade", intentAura,
          stripFrames: enemyStrip,
        });
      }

      this._stageRaf = requestAnimationFrame(tick);
    };
    this._stageRaf = requestAnimationFrame(tick);
  }

  stopLiveStageLoop() {
    if (this._stageRaf && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this._stageRaf);
    }
    this._stageRaf = 0;
  }

  /** Carried curios shown as glyph chips with a name/effect tooltip. */
  renderCurios(elementId, ids) {
    const node = this.$(elementId);
    if (!node) return;
    const key = `${this.language}:${(ids || []).join(",")}`;
    if (node.dataset.curios !== key) {
      node.dataset.curios = key;
      node.innerHTML = (ids || []).map((id) => {
        const curio = curioById(id);
        if (!curio) return "";
        const tip = `${this.t(curio.name)}: ${this.t(curio.description)}`.replace(/"/g, "&quot;");
        return `<span class="curio-chip" title="${tip}">${curio.icon}</span>`;
      }).join("");
    }
  }

  /** Dismiss all open status detail tooltips (#225). */
  clearStatusDetails() {
    this._openStatusDetail = { hero: null, enemy: null };
    this.syncStatusDetail("hero");
    this.syncStatusDetail("enemy");
  }

  /** Sync open status tooltip text and button ARIA without rebuilding focused buttons (#225). */
  syncStatusDetail(side) {
    this._statusGlyphs ||= { hero: [], enemy: [] };
    this._openStatusDetail ||= { hero: null, enemy: null };
    const isEnemy = side === "enemy";
    const node = this.$(isEnemy ? "enemy-status" : "hero-status");
    const detailId = isEnemy ? "enemy-status-detail" : "hero-status-detail";
    const detail = this.$(detailId);
    const active = this._openStatusDetail[side];
    const match = active ? (this._statusGlyphs[side] || []).find((g) => g.id === active.id) || null : null;
    if (!match) this._openStatusDetail[side] = null;
    for (const btn of node?.children || []) {
      const open = !!match && btn.dataset?.status === match.id;
      btn.setAttribute?.("aria-expanded", String(open));
      if (open) btn.setAttribute?.("aria-describedby", detailId);
      else btn.removeAttribute?.("aria-describedby");
    }
    if (!detail) return;
    detail.hidden = !match;
    detail.textContent = match ? this.t(match.description) : "";
    if (detail.dataset) {
      if (match) detail.dataset.status = match.id;
      else delete detail.dataset.status;
    }
  }

  /** Cancel any pending status exit-motion timer and strip exiting ghosts for one side (#227). */
  clearStatusMotion(side) {
    this._statusExitTimers ||= { hero: 0, enemy: 0 };
    if (this._statusExitTimers[side]) {
      clearTimeout(this._statusExitTimers[side]);
      this._statusExitTimers[side] = 0;
    }
    const node = this.$(side === "enemy" ? "enemy-status" : "hero-status");
    if (!node) return;
    const ghosts = [...(node.children || [])].filter((c) => c.dataset?.motion === "exit");
    for (const ghost of ghosts) ghost.remove?.();
    if (Array.isArray(node.children) && ghosts.length) {
      node.children = node.children.filter((c) => c.dataset?.motion !== "exit");
    }
  }

  /** Reset tracked status motion across duel boundaries so prior statuses never ghost (#227). */
  resetStatusMotion() {
    this.clearStatusMotion("hero");
    this.clearStatusMotion("enemy");
    this._statusGlyphs = { hero: [], enemy: [] };
    this._statusKey = { hero: "", enemy: "" };
  }

  /** Build a decorative, non-interactive exiting ghost chip for cleansed/expired statuses (#227). */
  makeExitingStatusGhost(glyph) {
    const ghost = this.document.createElement("span");
    ghost.className = "status-glyph status-glyph-exiting";
    ghost.setAttribute?.("aria-hidden", "true");
    if (ghost.dataset) {
      ghost.dataset.status = glyph.id;
      ghost.dataset.tone = glyph.tone;
      ghost.dataset.motion = "exit";
    }
    const icon = this.document.createElement("span");
    icon.className = "status-glyph-icon";
    icon.setAttribute?.("aria-hidden", "true");
    icon.innerHTML = STATUS_ICON_SVG[glyph.iconId] || "";
    const label = this.document.createElement("span");
    label.className = "status-glyph-label";
    label.textContent = this.t(glyph.label);
    ghost.appendChild?.(icon);
    ghost.appendChild?.(label);
    return ghost;
  }

  /** Active statuses shown as compact icon + one-word glyphs with tap/focus details & apply/cleanse motion (#225-#227). */
  renderStatus(side, elementId, glyphs = []) {
    this._statusGlyphs ||= { hero: [], enemy: [] };
    this._statusKey ||= { hero: "", enemy: "" };
    this._statusExitTimers ||= { hero: 0, enemy: 0 };
    this._openStatusDetail ||= { hero: null, enemy: null };
    const node = this.$(elementId);
    if (!node) return;
    const detailId = side === "enemy" ? "enemy-status-detail" : "hero-status-detail";
    const list = Array.isArray(glyphs) ? glyphs : [];
    const prev = this._statusGlyphs[side] || [];
    const diff = diffStatusGlyphs(prev, list);
    const reduced = prefersReducedMotion(
      this.session,
      this.document?.defaultView || (typeof window !== "undefined" ? window : null),
    );
    const enteredSet = reduced ? new Set() : new Set(diff.entered);
    const exitingGhosts = reduced ? [] : diff.exited.map((g) => this.makeExitingStatusGhost(g));
    this._statusGlyphs[side] = list;

    if (!list.length) {
      if (this._statusKey[side] !== "" || exitingGhosts.length) {
        this.clearStatusMotion(side);
        this._statusKey[side] = "";
        node.textContent = "";
        node.replaceChildren?.(...exitingGhosts);
        if (exitingGhosts.length) {
          this._statusExitTimers[side] = setTimeout(() => this.clearStatusMotion(side), STATUS_MOTION_MS);
        }
      }
      this._openStatusDetail[side] = null;
      this.syncStatusDetail(side);
      return;
    }

    const structureKey = `${this.language}|${list.map((g) => g.id).join(",")}`;
    if (this._statusKey[side] !== structureKey) {
      this.clearStatusMotion(side);
      this._statusKey[side] = structureKey;
      const buttons = list.map((glyph) => {
        const btn = this.document.createElement("button");
        btn.type = "button";
        btn.className = "status-glyph";
        const badge = statusDurationBadge(glyph);
        if (btn.dataset) {
          btn.dataset.status = glyph.id;
          btn.dataset.tone = glyph.tone;
          btn.dataset.hasDuration = glyph.hasDuration ? "true" : "false";
          if (badge) btn.dataset.turns = badge;
          if (enteredSet.has(glyph.id)) btn.dataset.motion = "enter";
        }
        btn.setAttribute?.("aria-controls", detailId);
        btn.setAttribute?.("aria-expanded", "false");
        btn.title = this.t(glyph.description);
        const icon = this.document.createElement("span");
        icon.className = "status-glyph-icon";
        icon.setAttribute?.("aria-hidden", "true");
        icon.innerHTML = STATUS_ICON_SVG[glyph.iconId] || "";
        const label = this.document.createElement("span");
        label.className = "status-glyph-label";
        label.textContent = this.t(glyph.label);
        btn.appendChild?.(icon);
        btn.appendChild?.(label);
        if (badge) {
          const turnsEl = this.document.createElement("span");
          turnsEl.className = "status-glyph-turns";
          if (turnsEl.dataset) turnsEl.dataset.turns = badge;
          turnsEl.textContent = badge;
          btn.appendChild?.(turnsEl);
        }
        const key = `${side}:${glyph.id}`;
        const open = (mode) => { this._openStatusDetail[side] = { id: glyph.id, mode }; this.syncStatusDetail(side); };
        btn.addEventListener?.("pointerdown", () => { this._pointerStatusKey = key; });
        btn.addEventListener?.("pointercancel", () => { if (this._pointerStatusKey === key) this._pointerStatusKey = ""; });
        btn.addEventListener?.("focus", () => { if (this._pointerStatusKey !== key) open("focus"); });
        btn.addEventListener?.("blur", () => {
          if (this._pointerStatusKey === key) this._pointerStatusKey = "";
          if (this._openStatusDetail[side]?.id === glyph.id && this._openStatusDetail[side]?.mode === "focus") {
            this._openStatusDetail[side] = null;
            this.syncStatusDetail(side);
          }
        });
        btn.addEventListener?.("click", (event) => {
          event?.stopPropagation?.();
          this._pointerStatusKey = "";
          const cur = this._openStatusDetail[side];
          if (cur?.id === glyph.id && cur.mode === "tap") { this._openStatusDetail[side] = null; this.syncStatusDetail(side); }
          else open("tap");
        });
        return btn;
      });
      node.textContent = list.map((g) => this.t(g.label)).join(" · ");
      node.replaceChildren?.(...buttons, ...exitingGhosts);
      if (exitingGhosts.length) {
        this._statusExitTimers[side] = setTimeout(() => this.clearStatusMotion(side), STATUS_MOTION_MS);
      }
    } else {
      for (let i = 0; i < list.length; i++) {
        const btn = [...(node.children || [])].filter((c) => c.dataset?.motion !== "exit")[i];
        if (!btn) continue;
        const glyph = list[i];
        const badge = statusDurationBadge(glyph);
        btn.title = this.t(glyph.description);
        if (btn.dataset) {
          if (badge) btn.dataset.turns = badge;
          else delete btn.dataset.turns;
        }
        const turnsEl = [...(btn.children || [])].find((c) => c.className === "status-glyph-turns");
        if (badge) {
          if (turnsEl) {
            turnsEl.textContent = badge;
            if (turnsEl.dataset) turnsEl.dataset.turns = badge;
          } else {
            const nextTurns = this.document.createElement("span");
            nextTurns.className = "status-glyph-turns";
            if (nextTurns.dataset) nextTurns.dataset.turns = badge;
            nextTurns.textContent = badge;
            btn.appendChild?.(nextTurns);
          }
        } else if (turnsEl) {
          turnsEl.remove?.();
        }
      }
    }
    this.syncStatusDetail(side);
  }

  render() {
    const { g, mode } = this.session;
    // Paint only. The words and the number still come from combat.intent().
    const play = this.$("play");
    if (play?.dataset) {
      const opening = !!(g?.duel && (g.encounterIndex || 0) === 0 && (g.duel.defeated || 0) === 0);
      play.dataset.telegraph = g?.duel ? (opening ? "first" : "ready") : "";
    }
    this.document.body?.classList?.toggle?.("duel-mobile-active", mode === "playing" && !!g?.duel);
    if (!g?.duel) {
      this.stopLiveStageLoop();
      this.cancelActionPreview();
      this.clearStatusDetails();
      this.resetStatusMotion();
      this.renderReplay();
      this.renderExchangeLog();
      return;
    }
    const p = g.p, d = g.duel, enemy = g.enemies[0];
    const duelTable = this.$("duel-table");
    duelTable.style.setProperty("--arena-image", `url("assets/${this.session.act.arena}.png")`);
    if (isBrowserRuntime() && duelTable.classList) {
      duelTable.classList.add("duel-live-stage");
      const heroRef = heroById(p.id) || p;
      const heroEye = eyeCutinPath(heroRef);
      const enemyEye = eyeCutinPath(enemy);
      if (heroEye) getRawImage(heroEye);
      if (enemyEye) getRawImage(enemyEye);
      // Preload all hero-specific multi-action strips upon entering Card Mode so special attacks fire with zero stall!
      const stripPreloadKey = `${p.id}|${enemy?.kind || enemy?.id || ""}`;
      if (this._preloadedStripKey !== stripPreloadKey) {
        this._preloadedStripKey = stripPreloadKey;
        for (const src of allActionStripPathsFor(heroRef)) getSpriteStripFrames(src, 5);
        for (const src of allActionStripPathsFor(enemy)) getSpriteStripFrames(src, 5);
      }
      if (mode === "playing" && !this.busy) this.startLiveStageLoop();
      else this.stopLiveStageLoop();
    }
    this.$("chapter").textContent = this.t(`ACT ${this.session.act.number} · ${this.session.act.name.toUpperCase()}`);
    this.$("objective").textContent = this.t(this.session.encounter.title);
    this.$("score").textContent = this.t(g.score);

    const trackKey = `${this.session.act.id}:${g.encounterIndex}:${this.language}`;
    if (this._lastTrackKey !== trackKey) {
      this._lastTrackKey = trackKey;
      this.$("encounter-track").replaceChildren(...this.session.act.encounters.map((encounter, index) => {
        const step = this.document.createElement("span");
        step.textContent = `${index < g.encounterIndex ? "✓" : "0" + (index + 1)} · ${this.t(encounter.title)}`;
        step.className = index === g.encounterIndex ? "current" : index < g.encounterIndex ? "complete" : "";
        if (index === g.encounterIndex) step.setAttribute("aria-current", "step");
        return step;
      }));
    }

    const heroMeta = heroById(p.id) || p;
    this.$("hero-name").textContent = this.t(p.name);
    this.$("hero-symbol").textContent = this.t(p.cn);
    this.$("hero-title").textContent = this.t(p.title);
    const badgeEl = this.$("hero-isekai-badge");
    if (badgeEl && heroMeta?.isekai) {
      badgeEl.textContent = this.language === "ja" ? heroMeta.isekai.badgeJa : heroMeta.isekai.badge;
    }
    const weaponChip = this.$("hero-weapon-chip");
    if (weaponChip) {
      const equipped = g.runMode === "campaign" ? weaponById(p.equippedWeaponId) : null;
      weaponChip.hidden = !equipped;
      if (equipped) {
        const temper = p.equippedWeaponTemper > 0 ? ` +${p.equippedWeaponTemper}` : "";
        weaponChip.textContent = `⚔ ${this.t(equipped.name)}${temper}`;
      }
    }
    const heroCard = this.$("hero-card");
    heroCard.style.setProperty("--fighter-color", heroMeta?.isekai?.auraColor || p.color);
    const heroArt = characterArt(heroMeta, "duel");
    this.image("hero-image", heroArt, p.name, {
      isekaiSrc: heroArt.isekaiSprite,
      faceSign: facingSignFor(heroMeta, "right"),
    });
    this.$("hero-health").textContent = this.t(`${Math.ceil(p.hp)} / ${p.maxHp}`);
    this.$("hero-flow").textContent = this.t(`${Math.floor(p.flow)} / 100`);
    this.meter("hero-health", p.hp, p.maxHp);
    this.meter("hero-flow", p.flow, 100);
    this.$("round-number").textContent = this.t(`TURN ${d.round}`);
    const duelShown = d.result?.pending ? Math.max(1, d.defeated) : Math.min(d.defeated + 1, d.total);
    this.$("duel-number").textContent = this.t(`DUEL ${Math.min(duelShown, d.total)} / ${d.total}`);
    const comboBadge = this.$("duel-combo-badge");
    if (comboBadge) {
      const showCombo = (d.combo || 0) >= 2;
      comboBadge.hidden = !showCombo;
      if (showCombo) comboBadge.textContent = `${this.t("COMBO")} ×${d.combo}`;
    }

    const stance = stanceById(d.stance || p.stance || "jade");
    const stanceDesc = this.$("stance-desc");
    if (stanceDesc) stanceDesc.textContent = this.t(stance.description);
    for (const btn of this.stanceButtons || this.document.querySelectorAll("[data-stance]")) {
      const on = btn.dataset.stance === stance.id;
      btn.setAttribute("aria-pressed", String(on));
      btn.disabled = this.busy || mode !== "playing";
    }

    let activeIntent = null;
    if (enemy) {
      this.$("enemy-name").textContent = this.t(enemy.name);
      this.$("enemy-title").textContent = this.t(enemy.title);
      this.$("enemy-phase").textContent = this.t(enemy.type === "boss" ? `STANCE ${enemy.phase + 1}` : "灰旗");
      this.image(
        "enemy-image",
        { src: `assets/${enemy.art}.png`, fit: "contain", position: "50% 50%" },
        enemy.name,
        { isekaiSrc: isekaiPortraitPath(enemy), faceSign: facingSignFor(enemy, "left") },
      );
      this.$("enemy-health").textContent = this.t(`${enemy.hp} / ${enemy.maxHp}`);
      this.meter("enemy-health", enemy.hp, enemy.maxHp);
      const intent = this.session.combat.intent();
      activeIntent = intent;
      const specialArt = this.$("enemy-special-art");
      if (specialArt) {
        const art = specialArtFor(enemy);
        // Never show legacy semi-realistic special-*.png overlay in browser mode (live stage aura telegraphs specials!).
        specialArt.hidden = isBrowserRuntime() || !intent.special || !art || !expansionArtAvailable(art);
        if (!specialArt.hidden) specialArt.src = `assets/${art}.png`;
      }
      this.$("enemy-intent").textContent = this.t(intent.name + (intent.damage ? ` · ${intent.damage} damage` : ""));
      this.$("intent-detail").textContent = this.t(intent.description);
      const badge = this.$("intent-badge");
      if (badge?.dataset) badge.dataset.intent = intent.kind;
      // The Night-Eye Charm reveals the rival's following move as well.
      const after = g.curios?.includes("night-eye") ? this.session.combat.intent(enemy, 1) : null;
      this.$("intent-next").textContent = after
        ? this.t(`Then: ${after.name}${after.damage ? ` · ${after.damage} damage` : ""}`) : "";
      this.$("enemy-card").dataset.intent = intent.kind;
      this.$("attack-detail").textContent = this.t(`${Math.round(p.damage * p.power * stance.damageMult * (intent.kind === "guard" ? 0.5 : 1))} damage · +${12 + p.flowBonus + stance.flowBonus} Flow`);
      this.renderStatus("enemy", "enemy-status", combatantStatusGlyphs({
        side: "enemy",
        status: d.status?.enemy,
        intent,
        enemy,
      }));
    } else {
      this.renderStatus("enemy", "enemy-status", []);
    }

    const technique = HERO_TECHNIQUES[p.id];
    const cost = techniqueCost(p, g.curios);
    this.$("technique-name").textContent = this.t(p.skill);
    this.$("technique-detail").textContent = this.t(`${Math.round(p.damage * p.power * stance.damageMult * technique.multiplier)} damage · ${cost} Flow`);
    this.$("technique-help").textContent = `${this.t(p.skill)}: ${this.t(technique.description)} ${this.t("All techniques pierce guard.")}`;
    this.$("tea-detail").textContent = this.t(`Recover ${30 + (g.curios?.includes("river-charm") ? 15 : 0)} health, clear bleed and poison · ${d.tea} left this encounter`);

    // Hero signature: the fifth action, shown only when the hero carries one.
    const signature = signatureById(p.id);
    const signatureButton = this.$("card-signature");
    const signatureHint = this.$("tutor-signature-shortcut");
    if (signatureHint) {
      signatureHint.hidden = !signature;
      if (signature) signatureHint.textContent = this.t(`5 uses ${signature.name}, your signature action.`);
    }
    const keyHint = this.$("duel-key-hint");
    if (keyHint) keyHint.textContent = signature
      ? this.t(`Keys 1–4 choose a basic action. 5 uses ${signature.name}. 6–0, Q, R unleash special arts. Esc pauses.`)
      : this.t("Keys 1–4 choose an action · 6–0, Q, R special arts · Esc pauses · Only your action advances the duel.");
    if (signatureButton) {
      signatureButton.hidden = !signature;
      if (signature) {
        const icon = this.$("signature-icon");
        if (icon) {
          const art = signatureArtFor(p.id);
          // Hide legacy semi-realistic sig-*.png icon in browser runtime.
          icon.hidden = isBrowserRuntime() || !expansionArtAvailable(art);
          if (!icon.hidden) icon.src = `assets/${art}.png`;
        }
        this.$("signature-name").textContent = this.t(signature.name);
        this.$("signature-detail").textContent = this.t(signature.description);
      }
    }

    // Expanded main-character special motions: keys 6–0, Q, R (7 rich special arts).
    const arts = specialArtsFor(p.id);
    for (const key of EXTRA_ACTION_KEYS) {
      const spec = arts[key];
      const nameEl = this.$(`${key}-name`);
      const detailEl = this.$(`${key}-detail`);
      if (nameEl) nameEl.textContent = this.t(spec.name);
      if (detailEl) {
        const flowText = spec.flow ? this.t(`${spec.flow} Flow`) : this.t("0 Flow · Free");
        detailEl.textContent = `${flowText} · ${this.t(spec.description)}`;
      }
    }

    // Rival focus: the gathering gauge under the intent badge.
    const focus = this.$("enemy-focus");
    if (focus && enemy) {
      const specialAt = enemy.specialAt || 3;
      focus.hidden = false;
      focus.textContent = enemy.focus >= specialAt
        ? this.t("SPECIAL ready")
        : this.t(`Focus ${enemy.focus || 0}/${specialAt}`);
    }
    this.renderStatus("hero", "hero-status", combatantStatusGlyphs({
      side: "hero",
      status: d.status?.hero,
      charged: d.charged,
    }));
    this.renderCurios("curio-icons", g.curios);

    const buttons = this.actionButtons || this.document.querySelectorAll("[data-action]");
    for (const button of buttons) {
      const act = button.dataset.action;
      const extraCost = EXTRA_ACTION_KEYS.includes(act) ? (arts[act]?.flow ?? 0) : null;
      const disabled = this.busy || mode !== "playing" ||
        (act === "technique" && p.flow < cost) ||
        (act === "signature" && (!signature || p.flow < signature.flow)) ||
        (extraCost !== null && p.flow < extraCost) ||
        (act === "tea" && (d.tea < 1 || p.hp >= p.maxHp));
      button.disabled = disabled;
      if (button.dataset) {
        const isFlowSpecialReady = !disabled && (act === "ultimate" || act === "signature" || act === "technique");
        const isTacticalRecommend = !disabled && (
          (act === "breaker" && activeIntent?.kind === "guard") ||
          (act === "parry" && (activeIntent?.kind === "heavy" || activeIntent?.special)) ||
          (act === "awaken" && p.flow < 20)
        );
        button.dataset.ready = isFlowSpecialReady ? "true" : "false";
        button.dataset.recommended = isTacticalRecommend ? "true" : "false";
      }
    }
    this.renderAssist(mode, d, enemy);
    this.syncTierTabs();
    this.$("turn-status").hidden = !!d.result?.pending;
    this.$("turn-status").textContent = this.t(
      d.result?.pending ? d.result.sentence : (this.busy ? "Blades meet…" : d.log[0] || "Your turn. Take your time."),
    );
    this.$("journal-count").textContent = this.t(`${g.turns} turns taken`);
    const logKey = `${g.turns}:${d.log.join("|")}:${this.language}`;
    if (this._lastLogKey !== logKey) {
      this._lastLogKey = logKey;
      this.$("battle-log").replaceChildren(...d.log.map((text) => {
        const li = this.document.createElement("li"); li.textContent = this.t(text); return li;
      }));
    }
    this.renderFirstDuelResult(d);
    this.renderActionPreview();
    this.renderReplay();
    this.renderExchangeLog();
  }

  /** Expand or collapse the current duel's turn history without spending a turn (#217). */
  toggleExchangeLog() {
    const model = buildExchangeLog(this.session.g?.duel);
    if (!model) return false;
    this._exchangeLogOpen = !this._exchangeLogOpen;
    this.renderExchangeLog();
    return true;
  }

  /** Compact last-exchange round row plus expandable round-grouped history (#217 / #230 / #231). */
  renderExchangeLog() {
    const root = this.$("duel-exchange-log");
    const toggle = this.$("duel-exchange-toggle");
    const roundEl = this.$("duel-exchange-round");
    const iconEl = this.$("duel-exchange-icon");
    const line = this.$("duel-exchange-line");
    const sepEl = this.$("duel-exchange-sep");
    const rivalWrap = this.$("duel-exchange-rival");
    const rivalIconEl = this.$("duel-exchange-rival-icon");
    const rivalLine = this.$("duel-exchange-rival-line");
    const history = this.$("duel-exchange-history");
    const model = this.session.mode === "playing" ? buildExchangeLog(this.session.g?.duel) : null;
    if (!root) return;
    const clearIcon = (el, dataKey = "actionIcon") => {
      if (!el) return;
      el.hidden = true;
      el.innerHTML = "";
      if (el.dataset) delete el.dataset[dataKey];
      el.removeAttribute?.("role");
      el.removeAttribute?.("aria-label");
      el.removeAttribute?.("title");
    };
    const applyIcon = (el, iconKey, labelKey, svg, dataKey = "actionIcon") => {
      if (!el) return;
      if (!iconKey || !svg) {
        clearIcon(el, dataKey);
        return;
      }
      const label = this.t(labelKey || "");
      el.hidden = false;
      if (el.dataset) el.dataset[dataKey] = iconKey;
      el.setAttribute?.("role", "img");
      el.setAttribute?.("aria-label", label);
      el.setAttribute?.("title", label);
      el.innerHTML = svg;
    };
    const joinSideText = (side) => (side?.texts?.length ? side.texts : side?.text ? [side.text] : []).map((t) => this.t(t)).join(" / ");
    if (!model) {
      this._exchangeLogOpen = false;
      root.hidden = true;
      if (toggle) toggle.setAttribute?.("aria-expanded", "false");
      if (history) {
        history.hidden = true;
        history.replaceChildren?.();
      }
      if (roundEl) { roundEl.hidden = true; roundEl.textContent = ""; }
      clearIcon(iconEl, "actionIcon");
      if (line) line.textContent = "";
      if (sepEl) sepEl.hidden = true;
      if (rivalWrap) rivalWrap.hidden = true;
      clearIcon(rivalIconEl, "rivalIcon");
      if (rivalLine) rivalLine.textContent = "";
      return;
    }
    root.hidden = false;
    const latest = model.lastRound;
    if (roundEl) { roundEl.hidden = false; roundEl.textContent = this.t(`Round ${latest.round}`); }
    applyIcon(iconEl, latest.player.actionIcon, latest.player.actionLabel, latest.player.iconSvg, "actionIcon");
    if (line) line.textContent = joinSideText(latest.player);
    if (sepEl) sepEl.hidden = false;
    if (rivalWrap) rivalWrap.hidden = false;
    applyIcon(rivalIconEl, latest.rival.actionIcon, latest.rival.actionLabel, latest.rival.iconSvg, "rivalIcon");
    if (rivalLine) rivalLine.textContent = joinSideText(latest.rival);
    const open = !!this._exchangeLogOpen;
    if (toggle) {
      toggle.setAttribute?.("aria-expanded", String(open));
      toggle.setAttribute?.("aria-controls", "duel-exchange-history");
    }
    if (root.dataset) root.dataset.expanded = open ? "true" : "false";
    if (!history) return;
    history.hidden = !open;
    if (!open) {
      history.replaceChildren?.();
      return;
    }
    const makeSide = (sideKey, side, iconCls, dataKey, textCls) => {
      const wrap = this.document.createElement("span");
      wrap.className = `duel-exchange-side duel-exchange-${sideKey}`;
      if (wrap.dataset) wrap.dataset.side = sideKey;
      const badge = this.document.createElement("span");
      badge.className = iconCls;
      applyIcon(badge, side.actionIcon, side.actionLabel, side.iconSvg, dataKey);
      const text = this.document.createElement("span");
      text.className = textCls;
      text.textContent = joinSideText(side);
      wrap.appendChild(badge);
      wrap.appendChild(text);
      return wrap;
    };
    const items = model.rounds.map((entry) => {
      const li = this.document.createElement("li");
      li.className = "duel-exchange-row";
      if (li.dataset) {
        li.dataset.round = String(entry.round);
        if (entry.actionIcon) li.dataset.actionIcon = entry.actionIcon;
        if (entry.rivalIcon) li.dataset.rivalIcon = entry.rivalIcon;
      }
      const num = this.document.createElement("em");
      num.className = "duel-exchange-turn";
      const roundLabel = this.t(`Round ${entry.round}`);
      num.textContent = String(entry.round);
      num.setAttribute?.("aria-label", roundLabel);
      num.setAttribute?.("title", roundLabel);
      const sep = this.document.createElement("span");
      sep.className = "duel-exchange-sep";
      sep.setAttribute?.("aria-hidden", "true");
      sep.textContent = "→";
      li.appendChild(num);
      li.appendChild(makeSide("player", entry.player, "duel-exchange-icon", "actionIcon", "duel-exchange-text"));
      li.appendChild(sep);
      li.appendChild(makeSide("rival", entry.rival, "duel-exchange-rival-icon", "rivalIcon", "duel-exchange-rival-text"));
      return li;
    });
    history.replaceChildren(...items);
  }

  /** Play the last resolved exchange as a <3s motion strip without mutating game state (#222). */
  startReplay() {
    const exchange = this.session.g?.duel?.lastExchange;
    if (!exchange || this.busy || this.session.mode !== "playing" || this.session.g?.duel?.result?.pending) {
      return false;
    }
    const model = buildExchangeReplay(exchange);
    if (!model) return false;
    this.onGesture();
    if (this._replayTimer) {
      clearTimeout(this._replayTimer);
      this._replayTimer = 0;
    }
    const reduced = prefersReducedMotion(this.session, this.document.defaultView || (typeof window !== "undefined" ? window : null));
    this._replayState = {
      active: true,
      stepIndex: reduced ? model.steps.length - 1 : 0,
      model,
      reduced,
    };
    this.renderReplay();
    if (!reduced) {
      const advance = () => {
        if (!this._replayState?.active) return;
        const next = this._replayState.stepIndex + 1;
        if (next >= this._replayState.model.steps.length) {
          this.skipReplay();
          return;
        }
        this._replayState.stepIndex = next;
        this.renderReplay();
        this._replayTimer = setTimeout(advance, this._replayState.model.stepMs);
      };
      this._replayTimer = setTimeout(advance, model.stepMs);
    }
    return true;
  }

  /** Skip/dismiss the active exchange replay immediately with one tap (#222). */
  skipReplay() {
    const wasActive = !!this._replayState?.active;
    if (this._replayTimer) {
      clearTimeout(this._replayTimer);
      this._replayTimer = 0;
    }
    this._replayState = null;
    this.renderReplay();
    return wasActive;
  }

  /** Sync the Replay button and motion strip DOM from recorded exchange state (#222). */
  renderReplay() {
    const exchange = this.session.g?.duel?.lastExchange || null;
    const pendingResult = !!this.session.g?.duel?.result?.pending;
    const available = !!exchange && this.session.mode === "playing" && !this.busy && !pendingResult;
    const isOpen = !!this._replayState?.active && available;
    const btn = this.$("duel-replay-open");
    if (btn) {
      btn.hidden = !available;
      btn.disabled = !available;
      btn.textContent = this.t("Replay last turn");
      btn.setAttribute?.("aria-expanded", String(isOpen));
      btn.setAttribute?.("aria-controls", "duel-replay-strip");
    }
    const strip = this.$("duel-replay-strip");
    this.document.body?.classList?.toggle?.("duel-replay-open", !!strip && isOpen);
    if (!strip) return;
    if (!isOpen) {
      if (this._replayTimer) {
        clearTimeout(this._replayTimer);
        this._replayTimer = 0;
      }
      this._replayState = null;
      strip.hidden = true;
      return;
    }
    const { model, stepIndex, reduced } = this._replayState;
    strip.hidden = false;
    if (strip.dataset) {
      strip.dataset.reducedMotion = reduced ? "true" : "false";
      strip.dataset.step = String(stepIndex + 1);
    }
    const title = this.$("duel-replay-title");
    if (title) title.textContent = this.t("LAST EXCHANGE");
    const progress = this.$("duel-replay-progress");
    if (progress) progress.textContent = `${stepIndex + 1}/${model.steps.length}`;
    const skip = this.$("duel-replay-skip");
    if (skip) skip.textContent = this.t("Skip");

    const list = this.$("duel-replay-steps");
    if (!list) return;
    const items = model.steps.map((step, i) => {
      const li = this.document.createElement("li");
      li.className = "replay-step";
      const state = replayStepState(i, stepIndex, reduced);
      if (li.dataset) {
        li.dataset.kind = step.kind;
        li.dataset.state = state;
      }
      const head = this.document.createElement("span");
      head.className = "replay-step-head";
      const num = this.document.createElement("em");
      num.className = "replay-step-num";
      num.textContent = String(step.stepNumber || i + 1);
      const tag = this.document.createElement("span");
      tag.className = "replay-step-tag";
      tag.textContent = this.t(step.tag);
      head.appendChild(num);
      head.appendChild(tag);
      const body = this.document.createElement("strong");
      body.className = "replay-step-body";
      if (step.kind === "card") {
        body.textContent = `${this.t(step.label)} · ${this.t(step.stanceName)}`;
      } else if (step.kind === "response") {
        body.textContent = this.t(step.label);
      } else if (step.kind === "hp") {
        body.textContent = `${this.t("You")} ${formatSignedDelta(step.heroDelta)} (${step.heroAfter}) · ${this.t("Rival")} ${formatSignedDelta(step.rivalDelta)} (${step.rivalAfter})`;
      } else {
        body.textContent = `${this.t("Flow")} ${formatSignedDelta(step.heroFlowDelta)} (${step.heroFlowAfter}) · ${this.t("Focus")} ${formatSignedDelta(step.rivalFocusDelta)} (${step.rivalFocusAfter})`;
      }
      const nums = this.document.createElement("div");
      nums.className = "replay-step-nums";
      for (const badge of step.badges || stepNumericBadges(step)) {
        const chip = this.document.createElement("span");
        chip.className = "replay-delta";
        if (chip.dataset) {
          chip.dataset.metric = badge.metric;
          chip.dataset.sign = badge.sign;
        }
        chip.textContent = `${this.t(badge.tag)} ${badge.value}`;
        nums.appendChild(chip);
      }
      li.appendChild(head);
      li.appendChild(body);
      li.appendChild(nums);
      return li;
    });
    list.replaceChildren(...items);
  }

  /** One sentence for the first duel, on the table, before the next screen. */
  renderFirstDuelResult(d) {
    const pending = !!d.result?.pending;
    const panel = this.$("duel-result");
    if (panel) panel.hidden = !pending;
    const line = this.$("duel-result-line");
    if (pending && line) line.textContent = this.t(d.result.sentence);
    const isWin = pending && d.result?.won === true;
    const nextStep = isWin ? this.session.firstDuelWinNextStep?.() : null;
    const nextNote = this.$("duel-result-next");
    if (nextNote) {
      nextNote.hidden = !nextStep;
      nextNote.textContent = nextStep ? this.t(nextStep.line) : "";
    }
    const retry = this.$("duel-result-retry");
    if (retry) {
      const canRetry = pending && d.result?.won === false && this.session.canRetryFirstDuel();
      retry.hidden = !canRetry;
      retry.disabled = !canRetry;
      retry.textContent = this.t("Retry this duel");
    }
    const cont = this.$("duel-result-continue");
    if (cont) {
      cont.textContent = this.t(nextStep?.actionLabel || "Continue");
      cont.classList?.toggle?.("primary", isWin);
    }
    for (const id of ["duel-actions", "intent-badge", "stance-picker", "duel-tier-tabs", "technique-help"]) {
      const node = this.$(id);
      if (node) node.hidden = pending ? true : false;
    }
    const tutor = this.$("tutor-duel");
    if (pending && tutor) tutor.hidden = true;
    for (const id of ["duel-reference", "duel-reference-open"]) {
      const node = this.$(id);
      if (pending && node) node.hidden = true;
    }
    const pause = this.$("pause");
    if (pause) pause.disabled = pending ? true : this.session.mode !== "playing";
    const journal = this.$("battle-journal");
    if (pending && journal && !this._collapsedResultLog) {
      journal.open = false;
      this._collapsedResultLog = true;
    }
    if (!pending) this._collapsedResultLog = false;
    if (pending) this.stopLiveStageLoop();
  }

  /** Assist stays on the rival card. Enable it after the lead has dealt damage. */
  renderAssist(mode, d, enemy) {
    const btn = this.$("card-assist");
    if (!btn) return;
    const followers = this.session.g?.party?.followers;
    const hasFollowers = Array.isArray(followers) && followers.length >= 1;
    const inDuel = mode === "playing" && !!enemy && !this.session.g?.encounterDone;
    if (!inDuel || !hasFollowers) {
      btn.hidden = true;
      btn.disabled = true;
      if (btn.dataset) btn.dataset.ready = "false";
      return;
    }
    btn.hidden = false;
    const used = (d.assistUses || 0) >= (d.assistLimit || 1);
    const ready = !!d.assistReady && !used;
    btn.disabled = this.busy || mode !== "playing" || !ready;
    if (btn.dataset) btn.dataset.ready = (!btn.disabled && ready) ? "true" : "false";
    const oath = oathFor([this.session.g.p.id, ...followers]);
    const oathIcon = this.$("assist-oath-icon");
    if (oathIcon) {
      oathIcon.hidden = isBrowserRuntime() || !oath || !expansionArtAvailable(`oath-${oath.id}`);
      if (!oathIcon.hidden) oathIcon.src = `assets/oath-${oath.id}.png`;
    }
    const name = heroById(followers[0])?.name;
    const assistName = this.$("assist-name");
    if (assistName) assistName.textContent = name ? this.t(`Assist · ${name}`) : this.t("Assist");
    const detail = this.$("assist-detail");
    if (detail) {
      const damage = Math.round(ASSIST_DAMAGE * (oath?.assistMultiplier || 1));
      detail.textContent = this.t(used ? "Assist used"
        : ready ? `${damage} damage · free once`
        : "Available after your lead deals damage.");
    }
  }

  dispose() {
    this.skipReplay();
    this.cancelActionPreview();
    this.clearStatusDetails();
    this.resetStatusMotion();
    this.stopLiveStageLoop();
    this.cinematic.cancel();
    this.document.body?.classList?.remove?.("duel-mobile-active");
    this.document.body?.classList?.remove?.("duel-replay-open");
    const deck = this.$("duel-actions");
    if (deck?.removeEventListener) {
      deck.removeEventListener("touchstart", this._onDeckTouchStart);
      deck.removeEventListener("touchend", this._onDeckTouchEnd);
    }
    this.off.forEach((off) => off());
    this.document.removeEventListener("keydown", this.keydown);
    this.document.removeEventListener?.("click", this._onDocumentClick);
  }
}
