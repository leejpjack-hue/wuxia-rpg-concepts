import { translate } from "../locales/i18n.js";
import { DuelCinematic } from "./duel-cinematic.js";
import { HERO_TECHNIQUES } from "../content/duels.js";
import { ASSIST_DAMAGE } from "../domain/card-combat.js";
import { heroById } from "../content/heroes.js";
import { curioById, techniqueCost } from "../content/curios.js";
import { signatureById, oathFor } from "../content/expansion.js";
import { signatureArtFor, specialArtFor, expansionArtAvailable } from "../content/expansion-art.js";
import { specialArtsFor, stanceById, EXTRA_ACTION_KEYS } from "../content/special-arts.js";
import { characterArt } from "./character-art.js";
import { isekaiPortraitPath, applyIsekaiCutoutToImg } from "../platform/isekai-sprite.js";

const isBrowserRuntime = () => typeof Image !== "undefined" && typeof document !== "undefined";

const ACTION_HOTKEYS = Object.freeze({
  "1": "attack", "2": "guard", "3": "technique", "4": "tea",
  "5": "signature", "6": "burst", "7": "parry", "8": "ultimate",
  "9": "aerial", "0": "awaken", q: "breaker", Q: "breaker", r: "mirage", R: "mirage",
});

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
    this._lastTrackKey = "";
    this._lastLogKey = "";
    this.cinematic = new DuelCinematic(document, this.$("duel-table"), (cue) => session.bus.emit("audio:sfx", cue), (text) => this.t(text));
    this.actionButtons = [...document.querySelectorAll("[data-action]")];
    for (const button of this.actionButtons)
      button.onclick = () => this.act(button.dataset.action);
    this.stanceButtons = [...document.querySelectorAll("[data-stance]")];
    for (const button of this.stanceButtons)
      button.onclick = () => {
        if (this.busy || this.session.mode !== "playing") return;
        this.onGesture();
        this.session.combat?.setStance?.(button.dataset.stance);
      };
    const assistBtn = this.$("card-assist");
    if (assistBtn) assistBtn.onclick = () => this.assist();
    for (const id of ["hero-image", "enemy-image"])
      this.$(id).onerror = () => { this.$(id).hidden = true; };
    this.keydown = (event) => {
      if (event.repeat || event.altKey || event.metaKey || event.ctrlKey ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)) return;
      if (event.key === "Escape" && ["playing", "paused"].includes(session.mode)) {
        event.preventDefault();
        session.pause();
      } else if (session.mode === "playing") {
        const action = ACTION_HOTKEYS[event.key];
        if (action) { event.preventDefault(); this.act(action); }
      }
    };
    document.addEventListener("keydown", this.keydown);
    this.off = [
      session.bus.on("settings:changed", (settings) => {
        if (this.language !== settings.language) {
          this.language = settings.language;
          this._lastTrackKey = "";
          this._lastLogKey = "";
          this.cinematic.cancel(); this.busy = false;
          this.render();
        }
      }),
      session.bus.on("card:changed", () => this.render()),
      session.bus.on("state:changed", ({ previous, current }) => {
        this.cinematic.cancel();
        this.busy = false;
        this.$("duel-table").className = "duel-table";
        this.render();
        if (previous === "exploring" && current === "playing" && session.g?.duel)
          this.cinematic.intro(session.g.p, session.g.enemies[0], !!session.g.duel.openingStun, session.profile.settings.reducedMotion);
      }),
    ];
    this.render();
  }

  act(action) {
    if (this.busy || this.session.mode !== "playing") return;
    this.onGesture();
    this.busy = true;
    try {
      const result = this.session.combat.preview(action);
      if (!result) { this.busy = false; this.render(); return; }
      this.render();
      this.$("duel-table").scrollIntoView({ block: "center", behavior: "instant" });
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

  image(id, art, name) {
    const img = this.$(id);
    if (img.getAttribute("src") !== art.src) { img.hidden = false; img.src = art.src; }
    img.alt = this.t(name);
    img.style.objectPosition = art.position;
    img.style.objectFit = art.fit;
    img.dataset.artFit = art.fit;
  }

  meter(id, value, max) {
    this.$(`${id}-bar`).style.width = `${Math.max(0, Math.min(100, (value / max) * 100))}%`;
    const meter = this.$(`${id}-meter`);
    meter.setAttribute("aria-valuenow", Math.ceil(value));
    meter.setAttribute("aria-valuemin", 0);
    meter.setAttribute("aria-valuemax", max);
  }

  /** Carried curios shown as glyph chips with a name/effect tooltip. */
  renderCurios(elementId, ids) {
    const node = this.$(elementId);
    if (!node) return;
    const key = (ids || []).join(",");
    if (node.dataset.curios !== key) {
      node.dataset.curios = key;
      node.innerHTML = (ids || []).map((id) => {
        const curio = curioById(id);
        return curio
          ? `<span class="curio-chip" title="${curio.name}: ${curio.description}">${curio.icon}</span>`
          : "";
      }).join("");
    }
  }

  /** Active bleed/poison/stun/vulnerable/charged shown as compact status chips. */
  renderStatus(elementId, status, extraChips = []) {
    const node = this.$(elementId);
    if (!node) return;
    const chips = [];
    if (status?.bleed) chips.push(`Bleed ${status.bleed.amount}×${status.bleed.turns}`);
    if (status?.poison) chips.push(`Poison ${status.poison.amount}×${status.poison.turns}`);
    if (status?.vulnerable) chips.push(`Vulnerable +${Math.round((status.vulnerable.bonus || 0.35) * 100)}%×${status.vulnerable.turns}`);
    if (status?.stunned) chips.push("Stunned");
    for (const c of extraChips) if (c) chips.push(c);
    const text = this.t(chips.join(" · "));
    if (node.textContent !== text) node.textContent = text;
  }

  render() {
    const { g, mode } = this.session;
    // Paint only. The words and the number still come from combat.intent().
    const play = this.$("play");
    if (play?.dataset) {
      const opening = !!(g?.duel && (g.encounterIndex || 0) === 0 && (g.duel.defeated || 0) === 0);
      play.dataset.telegraph = g?.duel ? (opening ? "first" : "ready") : "";
    }
    if (!g?.duel) return;
    const p = g.p, d = g.duel, enemy = g.enemies[0];
    this.$("duel-table").style.setProperty("--arena-image", `url("assets/${this.session.act.arena}.png")`);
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
    const heroCard = this.$("hero-card");
    heroCard.style.setProperty("--fighter-color", heroMeta?.isekai?.auraColor || p.color);
    const heroArt = characterArt(heroMeta, "duel");
    this.image("hero-image", heroArt, p.name);
    if (isBrowserRuntime() && heroArt.isekaiSprite) {
      applyIsekaiCutoutToImg(this.$("hero-image"), heroArt.isekaiSprite);
    }
    this.$("hero-health").textContent = this.t(`${Math.ceil(p.hp)} / ${p.maxHp}`);
    this.$("hero-flow").textContent = this.t(`${Math.floor(p.flow)} / 100`);
    this.meter("hero-health", p.hp, p.maxHp);
    this.meter("hero-flow", p.flow, 100);
    this.$("round-number").textContent = this.t(`TURN ${d.round}`);
    this.$("duel-number").textContent = this.t(`DUEL ${Math.min(d.defeated + 1, d.total)} / ${d.total}`);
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

    if (enemy) {
      this.$("enemy-name").textContent = this.t(enemy.name);
      this.$("enemy-title").textContent = this.t(enemy.title);
      this.$("enemy-phase").textContent = this.t(enemy.type === "boss" ? `STANCE ${enemy.phase + 1}` : "灰旗");
      this.image("enemy-image", { src: `assets/${enemy.art}.png`, fit: "contain", position: "50% 50%" }, enemy.name);
      if (isBrowserRuntime()) {
        const enemyIsekai = isekaiPortraitPath(enemy);
        if (enemyIsekai) applyIsekaiCutoutToImg(this.$("enemy-image"), enemyIsekai);
      }
      this.$("enemy-health").textContent = this.t(`${enemy.hp} / ${enemy.maxHp}`);
      this.meter("enemy-health", enemy.hp, enemy.maxHp);
      const intent = this.session.combat.intent();
      const specialArt = this.$("enemy-special-art");
      if (specialArt) {
        const art = specialArtFor(enemy);
        specialArt.hidden = !intent.special || !art || !expansionArtAvailable(art);
        if (art && expansionArtAvailable(art)) specialArt.src = `assets/${art}.png`;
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
      this.renderStatus("enemy-status", d.status?.enemy);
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
          icon.hidden = !expansionArtAvailable(art);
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
      if (detailEl) detailEl.textContent = this.t(`${spec.flow ? `${spec.flow} Flow` : "0 Flow · Free"} · ${spec.description}`);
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
    const heroExtras = d.charged ? [`Charged +${Math.round((d.charged - 1) * 100)}%`] : [];
    this.renderStatus("hero-status", d.status?.hero, heroExtras);
    this.renderCurios("curio-icons", g.curios);

    const buttons = this.actionButtons || this.document.querySelectorAll("[data-action]");
    for (const button of buttons) {
      const act = button.dataset.action;
      const extraCost = EXTRA_ACTION_KEYS.includes(act) ? (arts[act]?.flow ?? 0) : null;
      button.disabled = this.busy || mode !== "playing" ||
        (act === "technique" && p.flow < cost) ||
        (act === "signature" && (!signature || p.flow < signature.flow)) ||
        (extraCost !== null && p.flow < extraCost) ||
        (act === "tea" && (d.tea < 1 || p.hp >= p.maxHp));
    }
    this.renderAssist(mode, d, enemy);
    this.$("turn-status").textContent = this.t(this.busy ? "Blades meet…" : d.log[0] || "Your turn. Take your time.");
    this.$("journal-count").textContent = this.t(`${g.turns} turns taken`);
    const logKey = `${g.turns}:${d.log.join("|")}:${this.language}`;
    if (this._lastLogKey !== logKey) {
      this._lastLogKey = logKey;
      this.$("battle-log").replaceChildren(...d.log.map((text) => {
        const li = this.document.createElement("li"); li.textContent = this.t(text); return li;
      }));
    }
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
      return;
    }
    btn.hidden = false;
    const used = (d.assistUses || 0) >= (d.assistLimit || 1);
    const ready = !!d.assistReady && !used;
    btn.disabled = this.busy || mode !== "playing" || !ready;
    const oath = oathFor([this.session.g.p.id, ...followers]);
    const oathIcon = this.$("assist-oath-icon");
    if (oathIcon) {
      oathIcon.hidden = !oath || !expansionArtAvailable(`oath-${oath.id}`);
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
    this.cinematic.cancel();
    this.off.forEach((off) => off());
    this.document.removeEventListener("keydown", this.keydown);
  }
}
