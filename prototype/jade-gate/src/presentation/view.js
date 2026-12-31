import { translate, localizeDocument } from "../locales/i18n.js";
import { campaignActUnlocked, campaignHeroUnlocked } from "../domain/unlocks.js";
import { HEROES, heroById } from "../content/heroes.js";
import { UPGRADES } from "../content/disciplines.js";
import { ACTS, CULTIVATIONS, actById } from "../content/campaign.js";
import { meridianState, equippedWeaponFor } from "../domain/progression.js";
import { VESSELS, MERIDIAN_NODES, nodeById } from "../content/meridians.js";
import { curioById, EVENTS, CURIOS as CURIOS_LIST } from "../content/curios.js";
import {
  WEAPONS,
  WEAPON_TYPE_LABELS,
  MAX_WEAPON_TEMPER,
  weaponById,
  weaponTypeForHero,
  canHeroEquipWeapon,
  formatWeaponStatSummary,
} from "../content/weapons.js";
import { weaponSourceEnemyName } from "../domain/weapon-drops.js";
import { followerCatalogModel } from "../domain/follower-catalog.js";
import { CONTINUE_CARD_ICONS, continueLandingCard, continueLandingItems } from "../domain/continue-landing.js";
import { campaignPathDiagram, campaignPathMove, campaignPathSvg, campaignTrackerModel, nextPathAdvance } from "../domain/campaign-tracker.js";
import { LOADOUT_DIFF_ICONS, LOADOUT_METRIC_ICONS, activeStanceId, defaultCandidateStanceId, stanceLoadoutModel } from "../domain/stance-loadout.js";
import { stanceById } from "../content/special-arts.js";
import { prefersReducedMotion } from "../domain/exchange-replay.js";
import { defeatSummaryModel } from "../domain/defeat-summary.js";
import { JUDGEMENT, SHOP_STOCK, shopItemById, signatureById } from "../content/expansion.js";
import { DUEL_ENEMIES } from "../content/duels.js";
import { signatureArtFor, expansionArtAvailable } from "../content/expansion-art.js";
import { createSpeaker, portraitFor } from "../platform/speech.js";
import { characterArt } from "./character-art.js";
import { isekaiPortraitPath } from "../platform/isekai-sprite.js";

const isBrowserRuntime = () => typeof Image !== "undefined" && typeof document !== "undefined";
export class GameView {
  constructor(session, document, onGesture = () => {}) {
    this.session = session;
    // Hold the first-duel sentence on the table before the pass or defeat screen.
    session.presentFirstDuelResult = true;
    this.language = session.profile.settings.language;
    this.t = text => translate(text, session.profile.settings.language);
    this.document = document;
    this.$ = (id) => document.getElementById(id);
    // The JavaScript speaker: dialogue lines read aloud, female-first, one
    // stable voice per speaker.
    this.speech = createSpeaker({ synthesis: document.defaultView?.speechSynthesis || null });
    this.spokenKey = "";
    this.heroId = HEROES[0].id;
    this.partyIds = [];
    this.runMode = "campaign";
    this.quickAct = "jade-gate";
    this.ready = false;
    this.noticeTime = 0;
    this.onGesture = onGesture;
    // Everyone cards up for Quick Play (hidden legends included); Campaign
    // hides the hidden ones per the story gate.
    const roster = HEROES.filter((hero) => !hero.recruitedOnly || session.profile.recruits?.includes(hero.id));
    this.$("heroes").innerHTML = roster.map(
      (hero, index) => {
        const art = characterArt(hero);
        const aura = hero.isekai?.auraColor || hero.color || "#8ce1c3";
        const badge = this.language === "ja" ? (hero.isekai?.badgeJa || `${hero.age || 17}歳`) : (hero.isekai?.badge || `Age ${hero.age || 17}`);
        return `<button class="hero-card isekai-card" data-hero="${hero.id}" style="--isekai-aura: ${aura}" aria-pressed="false" aria-label="Choose ${hero.name}"><img src="${art.src}" alt="${hero.name} character art" loading="lazy" decoding="async" style="object-position: ${art.position}"><span class="card-number">${String(index + 1).padStart(2, "0")} / ${hero.cn}</span><span class="isekai-card-badge">${badge}</span><span class="card-check">✓</span><span class="lead-chip" hidden>Lead</span><span class="follower-chip" hidden></span><div class="card-copy"><small>${hero.title}</small><h2>${hero.name}</h2><p>${hero.weapon}</p><div class="stats">${hero.style.toUpperCase()}</div><span class="lock-note"></span><p class="card-biography" hidden></p></div></button>`;
      },
    ).join("");
    for (const button of document.querySelectorAll("[data-hero]"))
      button.onclick = () => {
        this.onGesture();
        const id = button.dataset.hero;
        if (this.runMode === "quickplay") {
          const index = this.partyIds.indexOf(id);
          if (index > 0) {
            // Tap a selected follower to set lead before start (WU-PARTY-06).
            this.partyIds.splice(index, 1);
            this.partyIds.unshift(id);
          } else if (index === 0) {
            this.partyIds.splice(0, 1);
          } else if (this.partyIds.length < 3) {
            this.partyIds.push(id);
          }
          this.heroId = this.partyIds[0] || HEROES[0].id;
        } else {
          this.heroId = id;
        }
        this.refreshMenu();
        session.bus.emit("audio:sfx", { type: "ui_click" });
      };
    for (const button of document.querySelectorAll("[data-mode]"))
      button.onclick = () => {
        const next = button.dataset.mode;
        if (next !== this.runMode) {
          this.partyIds = next === "quickplay" ? this.rememberedParty() : [];
          if (this.partyIds[0]) this.heroId = this.partyIds[0];
        }
        this.runMode = next;
        if (
          this.runMode === "campaign" &&
          !campaignHeroUnlocked(session.profile, this.heroId)
        )
          this.heroId = HEROES[0].id;
        this.refreshMenu();
      };
    this.$("language").onchange = event => this.perform(() => session.setSetting("language", event.target.value));
    this.$("quick-act").onchange = event => { this.quickAct = event.target.value; };
    this.$("start").onclick = () =>
      this.perform(() =>
        session.start(
          this.runMode === "quickplay" ? this.partyIds[0] : this.heroId,
          this.runMode,
          this.runMode === "quickplay" ? this.quickAct : "jade-gate",
          this.runMode === "quickplay"
            ? { lead: this.partyIds[0], followers: this.partyIds.slice(1) }
            : undefined,
        ),
      );
    this.$("continue").onclick = () =>
      this.perform(() => session.continueCheckpoint());
    this.$("open-codex").onclick = () => {
      this.onGesture();
      this.armoryOpen = false;
      this.recapOpen = false;
      this.followersOpen = false;
      this.followersPausedFromPass = false;
      this.codexPausedFromPass = session.mode === "exploring";
      this.codexOpen = true;
      if (this.codexPausedFromPass) session.pause();
      this.render();
    };
    if (this.$("open-tracker")) {
      this.$("open-tracker").onclick = () => {
        this.onGesture();
        this.codexOpen = this.armoryOpen = this.recapOpen = this.followersOpen = false;
        this.followersPausedFromPass = this.trackerReturnAfterRecap = false;
        this.trackerPausedFromPass = session.mode === "exploring";
        this.trackerOpen = true;
        if (this.trackerPausedFromPass) session.pause();
        this.render();
      };
    }
    for (const id of ["open-loadout", "roam-loadout"]) if (this.$(id)) this.$(id).onclick = () => this.openStanceLoadout();
    if (this.$("open-armory")) {
      this.$("open-armory").onclick = () => {
        this.onGesture();
        this.codexOpen = false;
        this.recapOpen = false;
        this.followersOpen = false;
        this.followersPausedFromPass = false;
        this.armoryPausedFromPass = session.mode === "exploring";
        this.armoryOpen = true;
        if (this.armoryPausedFromPass) session.pause();
        this.render();
      };
    }
    if (this.$("open-followers")) {
      this.$("open-followers").onclick = () => {
        this.onGesture();
        this.codexOpen = false;
        this.armoryOpen = false;
        this.recapOpen = false;
        this.followersPausedFromPass = session.mode === "exploring";
        this.followersOpen = true;
        if (this.followersPausedFromPass) session.pause();
        this.render();
      };
    }
    if (this.$("open-recap")) {
      this.$("open-recap").onclick = () => {
        if (!session.profile.lastDuelRecap) return;
        this.onGesture();
        this.codexOpen = false;
        this.armoryOpen = false;
        this.followersOpen = false;
        this.followersPausedFromPass = false;
        this.recapPausedFromPass = session.mode === "exploring";
        this.recapOpen = true;
        if (this.recapPausedFromPass) session.pause();
        this.render();
      };
    }
    this.$("start-wander").onclick = () =>
      this.perform(() => {
        const party = this.partyIds.length === 3
          ? { lead: this.partyIds[0], followers: this.partyIds.slice(1) }
          : null;
        session.startWander(party);
      });
    for (const id of ["pause", "roam-pause"])
      this.$(id).onclick = () => session.pause();
    for (const [id, key] of [
      ["sound", "sound"],
      ["music", "music"],
      ["motion", "reducedMotion"],
    ])
      this.$(id).onclick = () =>
        this.perform(() =>
          session.setSetting(key, !session.profile.settings[key]),
        );
    for (const key of ["masterVolume", "musicVolume", "sfxVolume"])
      this.$(key).oninput = (event) =>
        this.perform(() => session.setSetting(key, Number(event.target.value)));
    this.$("overlay").addEventListener("keydown", (event) => {
      if (event.key !== "Tab") return;
      const buttons = [
          ...this.$("overlay").querySelectorAll("button:not(:disabled)"),
        ],
        first = buttons[0],
        last = buttons.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    });
    this.off = [
      session.bus.on("state:changed", () => this.render()),
      session.bus.on("dialogue:changed", () => this.render()),
      session.bus.on("profile:changed", () => {
        const languageChanged = this.language !== session.profile.settings.language;
        this.settings();
        this.refreshMenu();
        if (languageChanged || session.mode === "waystation" || this.armoryOpen || this.codexOpen || this.recapOpen || this.followersOpen || this.trackerOpen || this.loadoutOpen || session.continueLanding) this.render();
      }),
      session.bus.on("notice", ({ text }) => this.notice(text)),
      session.bus.on("boss:phase", ({ name }) => this.notice(name)),
    ];
    this.settings();
    this.render();
  }
  rememberedParty() {
    const party = this.session.profile.lastQuickParty;
    return party ? [party.lead, ...party.followers] : [];
  }
  perform(fn) {
    try {
      this.onGesture();
      this.$("app-status").textContent = "";
      fn();
    } catch (error) {
      this.$("app-status").textContent = this.t(error.message);
    }
  }
  settings() {
    const s = this.session.profile.settings;
    this.language = s.language;
    // Sound off mid-scene stops the spoken line; it re-reads on the next line.
    if (!s.sound) this.speech.cancel();
    this.$("language").value = s.language;
    localizeDocument(this.document, s.language);
    this.document.body.classList.toggle("reduced-motion", s.reducedMotion);
    for (const id of ["sound", "music"]) {
      this.$(id).textContent =
        this.t(`${id === "sound" ? "Sound" : "Music"} ${s[id] ? "on" : "off"}`);
      this.$(id).setAttribute("aria-pressed", String(s[id]));
    }
    this.$("motion").textContent = this.t(s.reducedMotion ? "Motion reduced" : "Motion on");
    this.$("motion").setAttribute("aria-pressed", String(s.reducedMotion));
    for (const key of ["masterVolume", "musicVolume", "sfxVolume"])
      this.$(key).value = s[key];
    this.$("save-status").textContent = this.t(this.session.store.warning);
  }
  refreshMenu() {
    const profile = this.session.profile,
      hero = heroById(this.heroId) || HEROES[0];
    for (const button of this.document.querySelectorAll("[data-hero]")) {
      const selected =
        this.runMode === "quickplay"
          ? this.partyIds.includes(button.dataset.hero)
          : button.dataset.hero === this.heroId,
        locked =
          this.runMode === "campaign" &&
          !campaignHeroUnlocked(profile, button.dataset.hero);
      const cardHero = heroById(button.dataset.hero);
      button.hidden = this.runMode === "campaign" && (locked || cardHero.hidden);
      button.setAttribute("aria-label", this.t(`Choose ${cardHero.name}`));
      button.querySelector("img").alt = this.t(`${cardHero.name} character art`);
      const badgeEl = button.querySelector(".isekai-card-badge");
      if (badgeEl && cardHero.isekai) {
        badgeEl.textContent = this.language === "ja" ? cardHero.isekai.badgeJa : cardHero.isekai.badge;
      }
      for (const [selector, value] of [[".card-copy small", cardHero.title], ["h2", cardHero.name], [".card-copy p", cardHero.weapon], [".stats", cardHero.style]])
        button.querySelector(selector).textContent = this.t(value);
      const biography = button.querySelector(".card-biography");
      const showBio =
        this.runMode === "quickplay"
          ? selected && button.dataset.hero === this.partyIds[0]
          : selected;
      biography.hidden = !showBio;
      biography.textContent = showBio ? this.t(cardHero.description) : "";
      button.classList.toggle("selected", selected);
      const partyIndex =
        this.runMode === "quickplay" ? this.partyIds.indexOf(button.dataset.hero) : -1;
      button.classList.toggle("party-lead", partyIndex === 0);
      button.classList.toggle("party-follower", partyIndex > 0);
      const leadChip = button.querySelector(".lead-chip");
      if (leadChip) {
        leadChip.hidden = partyIndex !== 0;
        leadChip.textContent = this.t("LEAD");
      }
      const followerChip = button.querySelector(".follower-chip");
      if (followerChip) {
        followerChip.hidden = partyIndex < 1;
        followerChip.textContent =
          partyIndex === 1 ? this.t("Follower 1") : partyIndex === 2 ? this.t("Follower 2") : "";
      }
      button.setAttribute("aria-pressed", String(selected));
      button.disabled = locked;
      button.querySelector(".lock-note").textContent = this.t(locked ? "Story rival · playable in Quick Play" : "");
    }
    for (const button of this.document.querySelectorAll("[data-mode]"))
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.mode === this.runMode),
      );
    this.$("quick-act-picker").hidden = this.runMode !== "quickplay";
    this.$("quick-act").value = this.quickAct;
    if (this.runMode === "quickplay") {
      this.$("selected-hero-name").textContent = this.partyIds.length
        ? `${this.t("Lead")}: ${this.t(hero.name)}`
        : this.t("Select 3 heroes");
      this.$("hero-description").textContent = this.partyIds.length
        ? this.t(hero.description)
        : this.t("Choose exactly three distinct heroes. Tap a selected follower to set the lead before start; followers are cosmetic on the pass.");
    } else {
      this.$("selected-hero-name").textContent = this.t(hero.name);
      this.$("hero-description").textContent = this.t(hero.description);
    }
    const record = profile.records[this.heroId];
    const eq = this.runMode === "campaign" ? equippedWeaponFor(profile, this.heroId) : null;
    const eqSuffix = eq
      ? ` · ${this.t("Equipped")}: ${this.t(eq.weapon.name)}${eq.temper > 0 ? ` +${eq.temper}` : ""}`
      : "";
    this.$("record").textContent = this.t(record
      ? `Personal best: ${record.best} renown · ${record.wins} victories`
      : "A new legend awaits. Your best run is saved on this device.") + eqSuffix;
    const partyReady = this.runMode !== "quickplay" || this.partyIds.length === 3;
    this.$("start").disabled = !this.ready || !partyReady;
    this.$("start").textContent = this.t(this.ready
      ? this.runMode === "campaign"
        ? "Begin the journey →"
        : partyReady
          ? "Enter quick play →"
          : `Select ${3 - this.partyIds.length} more`
      : "Preparing your journey…");
    this.$("continue").hidden = this.runMode !== "campaign" || !profile.checkpoint || !campaignHeroUnlocked(profile, profile.checkpoint.heroId);
    this.$("continue").disabled = !this.ready;
    this.$("journey-summary").textContent =
      this.runMode === "campaign"
        ? this.t(`Campaign · ${profile.wallet} Renown · Continue restores the saved encounter boundary or a story, upgrade, or tea-house scene — not a mid-duel turn or mid-turn snapshot.`)
        : `${this.t("Pick 3 → roam bamboo → duel → tap follower chip to swap → next rival")} · ${this.partyIds.length}/3`;
    if (this.$("open-tracker")) {
      const tracker = campaignTrackerModel(this.session);
      this.$("open-tracker").hidden = this.runMode !== "campaign";
      this.$("open-tracker").textContent = tracker
        ? `${this.t("Campaign tracker")} ${tracker.clearedCount}/${tracker.totalCount}`
        : this.t("Campaign tracker");
    }
    if (this.$("open-loadout")) {
      const stance = stanceById(activeStanceId(this.session));
      this.$("open-loadout").textContent = `${this.t("Stance loadout")} · ${this.t(stance.name)}`;
    }
    if (this.$("open-armory")) {
      const ownedCount = (profile.weapons || []).length;
      this.$("open-armory").textContent = `${this.t("Armory")} ${ownedCount}/${WEAPONS.length}`;
    }
    if (this.$("open-codex")) {
      const { seen, total } = this.codexCounts(profile);
      this.$("open-codex").textContent = `${this.t("Codex")} ${seen}/${total}`;
    }
    if (this.$("open-followers")) {
      const model = followerCatalogModel(this.session);
      this.$("open-followers").textContent = model.followers.length
        ? `${this.t("Followers")} ${model.followers.length}`
        : this.t("Followers");
    }
    if (this.$("open-recap")) {
      const recap = profile.lastDuelRecap;
      this.$("open-recap").hidden = !recap;
      this.$("open-recap").textContent = this.t("Last duel");
    }
    if (this.$("start-wander")) {
      const unlocked = (profile.completedActs || []).includes("mount-canglan");
      this.$("start-wander").disabled = !unlocked || !this.ready;
      this.$("start-wander").textContent = unlocked
        ? `${this.t("Jianghu Wander")} · ${this.t("Best: stage {n}").replace("{n}", profile.wander?.bestStage || 0)}`
        : this.t("Reclaim Act III to unlock the endless wander.");
    }
    const actCount = this.$("campaign-act-count");
    if (actCount) actCount.textContent = this.t(`${ACTS.filter(act => act.available).length} acts`);
    this.$("campaign-route").innerHTML = ACTS.map((act) => {
      const complete = profile.completedActs.includes(act.id);
      const unlocked = this.runMode === "quickplay" || campaignActUnlocked(profile, act.id);
      const status = complete ? "Reclaimed" : !act.available ? "In development" : unlocked ? "Playable" : "Locked";
      return `<span class="route-act ${complete ? "complete" : ""}"><b>0${act.number}</b> ${this.t(act.name)}<small>${this.t(status)}</small></span>`;
    }).join("");
  }
  setReady(value) {
    this.ready = value;
    this.refreshMenu();
  }
  notice(text) {
    clearTimeout(this.noticeTimer);
    this.$("banner").textContent = this.t(text);
    this.$("banner").classList.add("show");
    this.noticeTime = 2.5;
    // The banner lives outside the scene mains now, so clear it ourselves.
    this.noticeTimer = setTimeout(() => {
      this.$("banner").classList.remove("show");
      this.$("banner").textContent = "";
    }, 2600);
  }
  modal(kicker, title, copy) {
    this.$("overlay").hidden = false;
    this.$("modal-kicker").textContent = this.t(kicker);
    this.$("modal-title").textContent = this.t(title);
    this.$("modal-copy").textContent = this.t(copy);
    this.$("choices").innerHTML = "";
    const extra = this.$("modal-extra");
    if (extra) {
      extra.innerHTML = "";
      extra.hidden = true;
    }
    this.$("modal-actions").innerHTML = "";
    const portrait = this.$("dialogue-portrait");
    if (portrait) portrait.hidden = true;
  }
  /** Dialogue scene dressing: the speaker's card and their spoken line. */
  speakScene(line) {
    const session = this.session;
    const portrait = this.$("dialogue-portrait");
    const artId = portraitFor(line.speaker, {
      heroes: HEROES,
      rivals: DUEL_ENEMIES,
      fallback: session.hero?.id || HEROES[0].id,
    });
    if (portrait) {
      const img = portrait.querySelector("img");
      const caption = portrait.querySelector("figcaption");
      if (img && caption) {
        const hero = HEROES.find(entry => entry.id === artId);
        const art = hero?.cinematicArt || hero?.keyArt
          ? characterArt(hero, "duel")
          : { src: `assets/${artId}.png`, fit: "cover", position: "26% 22%" };
        const isekaiSrc = isBrowserRuntime() ? isekaiPortraitPath(hero || artId) : null;
        img.src = isekaiSrc || art.src;
        img.style.objectFit = isekaiSrc ? "cover" : art.fit;
        img.style.objectPosition = isekaiSrc ? "50% 18%" : art.position;
        img.alt = this.t(line.speaker);
        caption.textContent = this.t(line.speaker);
        portrait.hidden = false;
      } else portrait.hidden = true;
    }
    // Read the line as shown (translated), once per line and language.
    const settings = session.profile.settings;
    const key = `${session.dialogue?.key}:${session.dialogue?.index}:${settings.language}`;
    if (!settings.sound || key === this.spokenKey) return;
    this.spokenKey = key;
    this.speech.speak(this.t(line.text), line.speaker, settings.language, {
      voiceId: artId,
      fallback: session.hero?.id || HEROES[0].id,
    });
  }
  button(
    text,
    onClick,
    { primary = false, disabled = false, parent = "modal-actions" } = {},
  ) {
    const btn = this.document.createElement("button");
    btn.textContent = this.t(text);
    btn.disabled = disabled;
    if (primary) btn.classList.add("primary");
    btn.onclick = () => this.perform(onClick);
    this.$(parent).appendChild(btn);
    return btn;
  }
  /** The pass forks: curio drafts and events resolve here, then node choices. */
  renderMap(g) {
    const session = this.session;
    const map = g.map;
    const carried = (g.curios || [])
      .map((id) => curioById(id))
      .filter(Boolean)
      .map((curio) => `${curio.icon} ${this.t(curio.name)}`)
      .join(" · ");
    if (map.judgement) {
      this.modal(
        `ACT ${session.act.number} · ${this.t(session.act.name.toUpperCase())}`,
        "Spare or finish",
        `${map.judgement.name} kneels among the fallen. Your call is remembered.`,
      );
      const spare = this.button(
        "Spare — the people will remember",
        () => session.resolveJudgement(true),
        { parent: "choices", primary: true },
      );
      spare.className = "upgrade";
      const finish = this.button(
        `Finish — the Banner nods (+${JUDGEMENT.executeScoreBonus} Renown)`,
        () => session.resolveJudgement(false),
        { parent: "choices" },
      );
      finish.className = "upgrade";
    } else if (map.shop) {
      this.modal(
        `ACT ${session.act.number} · ${this.t(session.act.name.toUpperCase())}`,
        "The pass merchant",
        carried
          ? `${g.score} Renown to spend. Carried curios: ${carried}. The road is long.`
          : `${g.score} Renown to spend. The road is long.`,
      );
      const portrait = this.document.createElement("img");
      portrait.src = isBrowserRuntime() ? "assets/isekai/merchant.jpg" : "assets/merchant.png";
      portrait.alt = this.t("The pass merchant");
      portrait.className = "merchant-portrait";
      this.$("choices").appendChild(portrait);
      for (const entry of map.shop.stock) {
        const item = shopItemById(entry.id);
        const bought = map.shop.bought.includes(entry.id);
        const b = this.button(
          `${this.t(item.name)} — ${this.t(item.description)} · ${bought ? this.t("Mastered") : entry.price + " " + this.t("Renown")}`,
          () => session.buyShopItem(entry.id),
          { disabled: bought || g.score < entry.price, parent: "choices" },
        );
        b.className = "upgrade";
      }
      this.button("Leave the merchant", () => session.leaveShop(), { primary: true });
    } else if (map.pendingCurios.length) {
      this.modal(
        `ACT ${session.act.number} · ${this.t(session.act.name.toUpperCase())}`,
        "A curio recovered",
        map.pendingCurios.length > 1
          ? "The fallen carried curios. Choose one to carry for the rest of the run."
          : "A sealed box from the wayside. Take the curio within.",
      );
      for (const id of map.pendingCurios) {
        const curio = curioById(id);
        const b = this.button(
          `${this.t(curio.name)} ${curio.icon} — ${this.t(curio.description)}`,
          () => session.chooseCurio(id),
          { parent: "choices", primary: true },
        );
        b.className = "upgrade";
      }
    } else if (map.event && EVENTS[map.event]) {
      const event = EVENTS[map.event];
      this.modal(
        `ACT ${session.act.number} · ${this.t(session.act.name.toUpperCase())}`,
        event.title,
        event.text,
      );
      event.choices.forEach((choice, index) => {
        const b = this.button(
          `${this.t(choice.label)} — ${this.t(choice.description)}`,
          () => session.resolveEvent(index),
          { parent: "choices", primary: index === 0 },
        );
        b.className = "upgrade";
      });
    } else if (g.openField) {
      // Open field: every rival is already deployed on the pass, so there are
      // no nodes to march. This scene is a wayside stop — always exitable.
      this.modal(
        `ACT ${session.act.number} · ${this.t(session.act.name.toUpperCase())}`,
        "Wayside on the open pass",
        carried
          ? `The pass stretches on. Carried curios: ${carried}`
          : "The pass stretches on. Rivals hold their ground ahead.",
      );
      this.button("Return to the pass", () => session.resumeOpenField(), { primary: true });
    } else {
      const rows = session.act.map.rows;
      const nodes = rows[map.row] || [];
      this.modal(
        `ACT ${session.act.number} · ${this.t(session.act.name.toUpperCase())}`,
        "The pass forks ahead",
        carried
          ? `Choose your next step. Carried curios: ${carried}`
          : "Choose your next step along the pass.",
      );
      for (const node of nodes) {
        if (map.cleared.includes(node)) continue;
        const info = session.nodeInfo(node);
        let label;
        if (node.startsWith("rest:"))
          label = "Roadside rest · 路旁 — restore 30 health and 10 Flow";
        else if (node.startsWith("event:"))
          label = `${this.t(EVENTS[info.encounterId]?.title || "Travelers by the wayside")}${this.t(" · event")}`;
        else if (info.encounter?.bossId)
          label = `${this.t(info.encounter.title)}${this.t(" · BOSS")}`;
        else if (info.encounter?.elite)
          label = `${this.t(info.encounter.title)}${this.t(" · ELITE · recovers a curio")}`;
        else if (node.startsWith("ambush:"))
          label = `${this.t(info.encounter.title)}${this.t(" · archer ambush")}`;
        else if (node.startsWith("shop:"))
          label = this.t("The pass merchant · wares for run renown");
        else label = this.t(info.encounter.title);
        const b = this.button(label, () => session.chooseNode(node), {
          parent: "choices",
          primary: !!info.encounter?.bossId,
        });
        b.className = "upgrade";
      }
    }
  }
  /** Single source of truth for Codex recorded/total counts across Menu badge and modal. */
  codexCounts(profile) {
    const codex = profile?.codex || { heroes: {}, rivals: {}, curios: {}, weapons: {} };
    const heroes = HEROES.filter((hero) => !!codex.heroes?.[hero.id]).length;
    const rivals = Object.keys(DUEL_ENEMIES).filter((kind) => !!codex.rivals?.[kind]).length;
    const curios = CURIOS_LIST.filter((curio) => !!codex.curios?.[curio.id]).length;
    const weapons = WEAPONS.filter((w) => !!(codex.weapons?.[w.id] || profile?.weapons?.includes(w.id))).length;
    const total = HEROES.length + Object.keys(DUEL_ENEMIES).length + CURIOS_LIST.length + WEAPONS.length;
    return { seen: heroes + rivals + curios + weapons, total };
  }
  /** The codex: legends, rivals and curios recorded so far. */
  renderCodex() {
    const session = this.session;
    const codex = session.profile.codex || { heroes: {}, rivals: {}, curios: {}, weapons: {} };
    this.modal("CODEX · 図鑑", "Records of the jianghu", "Entries are recorded as you meet them on the pass.");
    const groups = [
      ["Legends", HEROES.map((hero) => ({
        known: !!codex.heroes[hero.id],
        name: hero.name, cn: hero.cn, art: `${hero.id}`,
        line: hero.title, signatureArt: signatureArtFor(hero.id),
      }))],
      ["Rivals", Object.entries(DUEL_ENEMIES).map(([kind, def]) => ({
        known: !!codex.rivals[kind],
        name: def.name, cn: "", art: def.art,
        line: def.title,
      }))],
      ["Curios", []],
      ["Weapons", WEAPONS.map((w) => {
        const temper = session.profile.weaponTemper?.[w.id] || 0;
        const stats = formatWeaponStatSummary(w, temper, (s) => this.t(s));
        return {
          known: !!(codex.weapons?.[w.id] || session.profile.weapons?.includes(w.id)),
          name: temper > 0 ? `${this.t(w.name)} +${temper}` : w.name,
          cn: w.cn,
          art: null,
          line: `${this.t(WEAPON_TYPE_LABELS[w.type]?.name || w.type)} · ${stats}`,
        };
      })],
    ];
    for (const curio of CURIOS_LIST) {
      groups[2][1].push({
        known: !!codex.curios[curio.id],
        name: curio.name, cn: curio.cn, art: null,
        line: curio.description,
      });
    }
    for (const [title, entries] of groups) {
      const heading = this.document.createElement("p");
      heading.className = "vessel-heading";
      const known = entries.filter((entry) => entry.known).length;
      heading.textContent = `${this.t(title)} · ${known}/${entries.length} ${this.t("recorded")}`;
      this.$("choices").appendChild(heading);
      for (const entry of entries) {
        if (!entry.known) continue;
        const localizedName = this.t(entry.name);
        const prefix = this.language !== "ja" && entry.cn && entry.cn !== localizedName ? `${entry.cn} ` : "";
        const b = this.button(
          `${prefix}${localizedName} — ${this.t(entry.line)}`,
          () => {},
          { disabled: true, parent: "choices" },
        );
        b.className = "upgrade codex-entry";
        if (entry.signatureArt && expansionArtAvailable(entry.signatureArt)) {
          if (isBrowserRuntime()) {
            const crest = this.document.createElement("span");
            crest.className = "anime-crest-chip";
            crest.textContent = entry.cn || "奥";
            b.appendChild(crest);
          } else {
            const icon = this.document.createElement("img");
            icon.src = `assets/${entry.signatureArt}.png`; icon.alt = ""; icon.className = "action-icon";
            b.appendChild(icon);
          }
        }
      }
    }
    this.button("Close", () => {
      this.codexOpen = false;
      if (this.codexPausedFromPass) {
        this.codexPausedFromPass = false;
        session.resume();
      } else this.render();
    }, { primary: true });
  }
  /** Campaign Armory: view owned weapons, +1..+3 Temper upgrades, and type-restricted equip slots. */
  renderArmory() {
    const session = this.session;
    const profile = session.profile;
    const activeHeroId =
      (session.mode === "waystation" || session.mode === "paused") && session.g?.p?.id
        ? session.g.p.id
        : this.heroId;
    const hero = heroById(activeHeroId) || HEROES[0];
    const heroType = weaponTypeForHero(hero);
    const rawTypeName = WEAPON_TYPE_LABELS[heroType]?.name || heroType;
    const typeLabel = this.t(rawTypeName);
    const owned = (profile.weapons || []).map((id) => weaponById(id)).filter(Boolean);
    const compatible = owned.filter((w) => canHeroEquipWeapon(hero, w));
    const others = owned.filter((w) => !canHeroEquipWeapon(hero, w));
    const current = equippedWeaponFor(profile, hero.id);
    const sourceTextFor = (weaponId) => {
      const enemyName = weaponSourceEnemyName(profile.weaponSources?.[weaponId]);
      return enemyName ? this.t(`Dropped by ${enemyName}`) : this.t("Source not recorded");
    };
    const currentSummary = current
      ? `${this.t(current.weapon.name)}${current.temper > 0 ? ` +${current.temper}` : ""} (${typeLabel} · ${formatWeaponStatSummary(current.weapon, current.temper, (s) => this.t(s))})`
      : `${this.t(hero.weapon)} (${typeLabel} · ${this.t("Default weapon")})`;
    this.modal(
      "ARMORY · 武器庫",
      `${this.t(hero.name)} · ${typeLabel}`,
      `${this.t(`Stored: ${owned.length}`)} · ${this.t("Equipped")}: ${currentSummary} · ${this.t(`${hero.name} can only equip ${rawTypeName} weapons.`)}`,
    );

    const compatHeading = this.document.createElement("p");
    compatHeading.className = "vessel-heading";
    compatHeading.textContent = `${this.t("Compatible weapons")} · ${typeLabel} (${compatible.length})`;
    this.$("choices").appendChild(compatHeading);

    const defBtn = this.button(
      `${!current ? "✓ " : ""}${this.t(hero.weapon)} · ${typeLabel} · ${this.t(!current ? "Equipped" : "Default weapon")}`,
      () => session.equipWeapon(hero.id, null),
      { disabled: !current, parent: "choices" },
    );
    defBtn.className = !current ? "upgrade weapon-equipped" : "upgrade";

    if (!compatible.length) {
      const emptyBtn = this.button(
        "Defeat key enemies in Campaign for a 10% chance to drop weapons.",
        () => {},
        { disabled: true, parent: "choices" },
      );
      emptyBtn.className = "upgrade codex-entry";
    } else {
      for (const w of compatible) {
        const temper = profile.weaponTemper?.[w.id] || 0;
        const isEq = current?.weapon?.id === w.id;
        const temperTag = temper > 0 ? ` +${temper}${temper >= MAX_WEAPON_TEMPER ? ` (${this.t("MAX")})` : ""}` : "";
        const stats = formatWeaponStatSummary(w, temper, (s) => this.t(s));
        const statusTag = this.t(isEq ? "Equipped" : "Stored");
        const sourceTag = sourceTextFor(w.id);
        const btn = this.button(
          `${isEq ? "✓ " : ""}${this.t(w.name)}${temperTag} · ${typeLabel} · ${statusTag} · ${sourceTag} — ${stats}`,
          () => session.equipWeapon(hero.id, w.id),
          { disabled: isEq, parent: "choices" },
        );
        btn.className = isEq ? "upgrade weapon-equipped" : "upgrade";
      }
    }

    if (others.length) {
      const otherHeading = this.document.createElement("p");
      otherHeading.className = "vessel-heading";
      otherHeading.textContent = `${this.t("Other weapon types")} (${others.length})`;
      this.$("choices").appendChild(otherHeading);
      for (const w of others) {
        const temper = profile.weaponTemper?.[w.id] || 0;
        const reqType = WEAPON_TYPE_LABELS[w.type]?.name || w.type;
        const stats = formatWeaponStatSummary(w, temper, (s) => this.t(s));
        const sourceTag = sourceTextFor(w.id);
        const btn = this.button(
          `${this.t(w.name)}${temper > 0 ? ` +${temper}` : ""} · ${this.t(reqType)} · ${this.t("Stored")} · ${this.t(`Requires ${reqType}`)} · ${sourceTag} — ${stats}`,
          () => {},
          { disabled: true, parent: "choices" },
        );
        btn.className = "upgrade codex-entry";
      }
    }

    this.button("Close", () => {
      this.armoryOpen = false;
      if (this.armoryPausedFromPass) {
        this.armoryPausedFromPass = false;
        session.resume();
      } else this.render();
    }, { primary: true });
  }
  /** Track +1 campaign path advances and render the inline SVG path diagram (#232 / #233). */
  pathSurfaceKey() {
    return this.trackerOpen ? "tracker" : this.session.continueLanding ? "continue" : this.session.mode;
  }
  syncPathAdvance(model) {
    const { pos, pending } = nextPathAdvance(this._lastTrackerPos, model, {
      pending: this._pendingPathMove,
      surface: this.pathSurfaceKey(),
      shownKeys: this._shownPathActKeys,
      runKey: this.session.g?.runId || "menu",
      lastDuelRecap: this.session.profile?.lastDuelRecap,
    });
    this._lastTrackerPos = pos;
    this._pendingPathMove = pending;
  }
  renderPathDiagram(container, model, className = "campaign-path-figure", requireMove = false) {
    const diagram = campaignPathDiagram(model);
    if (!container || !diagram) return false;
    const pending = this._pendingPathMove;
    const surface = this.pathSurfaceKey();
    let move = null;
    if (pending && diagram.marker && pending.actId === diagram.actId && pending.toIndex === diagram.marker.index) {
      if (!pending.surface || pending.surface === surface) {
        pending.surface = surface;
        (this._shownPathActKeys ||= new Set()).add(pending.key);
        const reducedMotion = prefersReducedMotion(this.session, this.document.defaultView || (typeof window !== "undefined" ? window : null));
        move = campaignPathMove(diagram, pending.fromIndex, { reducedMotion });
      }
    }
    if (requireMove && !move) return false;
    const figure = this.el("figure", className);
    figure.innerHTML = campaignPathSvg(diagram, {
      label: `${this.t("Pass path")} · ${this.t(model.actName)} · ${this.t(`${model.clearedCount}/${model.totalCount} cleared`)}`,
      translate: (s) => this.t(s),
      move,
    });
    container.appendChild?.(figure);
    return true;
  }
  /** Short continue landing card: place, last completed encounter, next unlocked step (#172). */
  el(tag, cls, text) {
    const node = this.document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  renderContinueLanding() {
    const session = this.session;
    const card = session.continueLandingCard() || continueLandingCard(session);
    if (!card) {
      session.continueLanding = false;
      this.render();
      return;
    }
    this.modal(
      "HERE'S WHERE YOU ARE",
      card.heading,
      "Continue restores the saved encounter boundary or a story, upgrade, or tea-house scene — not a mid-duel turn or mid-turn snapshot.",
    );
    for (const item of continueLandingItems(card)) {
      const row = this.document.createElement("div");
      row.className = "continue-item";
      row.textContent = this.t(item.line);
      if (row.dataset) row.dataset.continueItem = item.id;
      row.setAttribute?.("role", "group");
      row.setAttribute?.("aria-label", this.t(item.line));
      const icon = this.document.createElement("span");
      icon.className = "continue-item-icon";
      icon.setAttribute?.("aria-hidden", "true");
      icon.innerHTML = CONTINUE_CARD_ICONS[item.iconId] || "";
      const body = this.document.createElement("span");
      body.className = "continue-item-body";
      const lbl = this.document.createElement("span");
      lbl.className = "continue-item-label";
      lbl.textContent = this.t(item.label);
      const val = this.document.createElement("strong");
      val.className = "continue-item-value";
      val.textContent = this.t(item.value);
      body.appendChild?.(lbl);
      body.appendChild?.(val);
      row.replaceChildren?.(icon, body);
      this.$("choices").appendChild(row);
    }
    const extra = this.$("modal-extra");
    const tracker = campaignTrackerModel(session);
    if (extra && tracker) {
      const detail = tracker.nextTitle
        ? `${this.t(tracker.actName)} · ${this.t(`Next: ${tracker.nextTitle}`)}`
        : tracker.currentTitle
          ? `${this.t(tracker.actName)} · ${this.t(`Current: ${tracker.currentTitle}`)}`
          : `${this.t(tracker.actName)} · ${this.t("Act reclaimed")}`;
      const bar = this.el("div", "continue-tracker-bar");
      const summary = this.el("div", "continue-tracker-summary");
      summary.appendChild?.(this.el("span", "continue-tracker-kicker", `${this.t("Campaign tracker")} · ${this.t(`${tracker.clearedCount}/${tracker.totalCount} cleared`)}`));
      summary.appendChild?.(this.el("span", "continue-tracker-text", detail));
      const openBtn = this.el("button", "continue-tracker-open", this.t("Open tracker"));
      openBtn.type = "button";
      openBtn.id = "continue-open-tracker";
      openBtn.onclick = () => this.perform(() => { this.trackerOpen = true; this.render(); });
      bar.appendChild?.(summary);
      bar.appendChild?.(openBtn);
      extra.appendChild?.(bar);
      extra.hidden = false;
    }
    this.button(card.dismissLabel, () => session.dismissContinueLanding(), { primary: true });
  }
  openStanceLoadout() {
    this.onGesture();
    this.codexOpen = this.armoryOpen = this.recapOpen = this.followersOpen = this.trackerOpen = this.followersPausedFromPass = this.trackerReturnAfterRecap = false;
    this.loadoutCandidateId = defaultCandidateStanceId(activeStanceId(this.session));
    this.loadoutPausedFromPass = this.session.mode === "exploring";
    this.loadoutOpen = true;
    if (this.loadoutPausedFromPass) this.session.pause(); else this.render();
  }
  closeStanceLoadout() {
    const resume = this.loadoutPausedFromPass;
    this.loadoutOpen = this.loadoutPausedFromPass = false;
    if (resume) this.session.resume(); else this.render();
  }
  renderStanceLoadout() {
    const session = this.session, heroId = session.g?.p?.id || (this.runMode === "quickplay" ? this.partyIds[0] : this.heroId);
    const model = stanceLoadoutModel(session, { heroId, candidateId: this.loadoutCandidateId }), cmp = model.comparison;
    this.modal("PRE-DUEL PREP · STANCE LOADOUT", "Compare combat stances",
      `${this.t(model.heroName)} · ${this.t("Compare guard strength, burst window, and counter focus before entering a duel.")}`);
    const picker = this.el("div", "loadout-picker");
    picker.setAttribute?.("role", "group"); picker.setAttribute?.("aria-label", this.t("Candidate stance"));
    for (const s of model.stances) {
      const btn = this.el("button", "loadout-pick-btn", s.id === model.currentId ? `${this.t(s.name)} (${this.t("Active")})` : this.t(s.name));
      btn.type = "button"; if (btn.dataset) btn.dataset.loadoutCandidate = s.id;
      btn.setAttribute?.("aria-pressed", String(s.id === model.candidateId));
      btn.onclick = () => this.perform(() => { this.loadoutCandidateId = s.id; this.render(); });
      picker.appendChild?.(btn);
    }
    this.$("choices").appendChild(picker);
    const table = this.el("table", "loadout-compare");
    table.setAttribute?.("aria-label", this.t("Compare combat stances"));
    const thead = this.el("thead"), hrow = this.el("tr", "loadout-head-row");
    const corner = this.el("td", "loadout-corner"); corner.setAttribute?.("aria-hidden", "true");
    hrow.appendChild?.(corner);
    for (const [key, badge, p] of [["current", "Active", cmp.current], ["candidate", "Candidate", cmp.candidate]]) {
      const th = this.el("th", "loadout-col-head");
      th.setAttribute?.("scope", "col");
      if (th.dataset) Object.assign(th.dataset, { loadoutSide: key, stanceId: p.id });
      const head = this.el("div", "loadout-card-head");
      head.appendChild?.(this.el("strong", "loadout-card-title", this.t(p.name)));
      head.appendChild?.(this.el("span", "loadout-side-badge", this.t(badge)));
      th.appendChild?.(head);
      hrow.appendChild?.(th);
    }
    thead.appendChild?.(hrow);
    table.appendChild?.(thead);

    const tbody = this.el("tbody");
    const diffWord = { higher: "Higher", lower: "Lower", changed: "Changed", same: "Same" };
    for (const row of cmp.rows) {
      const tr = this.el("tr", "loadout-row");
      if (tr.dataset) Object.assign(tr.dataset, { metricKey: row.key, differs: String(row.differs) });
      const th = this.el("th", "loadout-row-label");
      th.setAttribute?.("scope", "row");
      const mIcon = this.el("span", "loadout-metric-icon");
      mIcon.setAttribute?.("aria-hidden", "true");
      mIcon.innerHTML = LOADOUT_METRIC_ICONS[row.metricIcon] || "";
      th.appendChild?.(mIcon);
      th.appendChild?.(this.el("span", "", this.t(row.label)));
      tr.appendChild?.(th);

      if (!row.differs) {
        const td = this.el("td", "loadout-cell loadout-cell-same");
        td.colSpan = 2; td.setAttribute?.("colspan", "2");
        if (td.dataset) Object.assign(td.dataset, { metricKey: row.key, diff: "same" });
        const icon = this.el("span", "loadout-diff-icon");
        if (icon.dataset) icon.dataset.diffIcon = "same";
        icon.setAttribute?.("role", "img"); icon.setAttribute?.("aria-label", this.t("Same"));
        icon.innerHTML = LOADOUT_DIFF_ICONS.same;
        td.appendChild?.(icon);
        td.appendChild?.(this.el("span", "loadout-val", this.t(row.sharedValue)));
        tr.appendChild?.(td);
      } else {
        const curTd = this.el("td", "loadout-cell loadout-cell-current");
        if (curTd.dataset) Object.assign(curTd.dataset, { metricKey: row.key, diff: "same" });
        curTd.appendChild?.(this.el("span", "loadout-val", this.t(row.currentValue)));
        const candTd = this.el("td", "loadout-cell loadout-cell-candidate");
        if (candTd.dataset) Object.assign(candTd.dataset, { metricKey: row.key, diff: row.iconKey });
        const icon = this.el("span", "loadout-diff-icon");
        if (icon.dataset) icon.dataset.diffIcon = row.iconKey;
        icon.setAttribute?.("role", "img"); icon.setAttribute?.("aria-label", this.t(diffWord[row.iconKey] || "Changed"));
        icon.innerHTML = LOADOUT_DIFF_ICONS[row.iconKey] || "";
        candTd.appendChild?.(icon);
        candTd.appendChild?.(this.el("span", "loadout-val", this.t(row.candidateValue)));
        tr.appendChild?.(curTd);
        tr.appendChild?.(candTd);
      }
      tbody.appendChild?.(tr);
    }
    table.appendChild?.(tbody);
    this.$("choices").appendChild(table);
    this.$("choices").appendChild(
      this.el("p", "loadout-arts", `${this.t("Key cards")}: ${this.t(cmp.sharedKeyCards.burstName)} · ${this.t(cmp.sharedKeyCards.parryName)}`),
    );
    const trade = this.el("div", "loadout-tradeoffs");
    trade.setAttribute?.("role", "status");
    if (cmp.same) trade.appendChild?.(this.el("p", "loadout-tradeoff-note", this.t(cmp.summary)));
    else {
      for (const g of cmp.gains) trade.appendChild?.(this.el("p", "loadout-tradeoff-gain", `${this.t("Gain")}: ${this.t(g)}`));
      for (const c of cmp.tradeoffs) trade.appendChild?.(this.el("p", "loadout-tradeoff-cost", `${this.t("Trade-off")}: ${this.t(c)}`));
    }
    this.$("choices").appendChild(trade);
    if (cmp.same) this.button(`Keep ${cmp.current.name}`, () => this.closeStanceLoadout(), { primary: true });
    else this.button(`Use ${cmp.candidate.name}`, () => {
      const resume = this.loadoutPausedFromPass; this.loadoutOpen = this.loadoutPausedFromPass = false;
      session.setPreferredStance(model.candidateId);
      if (resume) session.resume(); else this.render();
    }, { primary: true });
    this.button("Close", () => this.closeStanceLoadout());
  }
  /** Jade Gate campaign milestone tracker: Cleared, Current, Next/Locked (#218). */
  renderCampaignTracker() {
    const session = this.session;
    const model = campaignTrackerModel(session);
    if (!model) { this.trackerOpen = false; this.render(); return; }
    const parts = [this.t(`${model.clearedCount}/${model.totalCount} cleared`)];
    if (model.currentTitle) parts.push(this.t(`Current: ${model.currentTitle}`));
    if (model.nextTitle) parts.push(this.t(`Next: ${model.nextTitle}`));
    else if (model.clearedCount === model.totalCount) parts.push(this.t("Act reclaimed"));
    this.modal("CAMPAIGN TRACKER", model.actName, parts.join(" · "));

    const list = this.el("ol", "campaign-tracker-list campaign-path-nodes");
    for (const node of model.nodes) {
      const li = this.el("li", "tracker-node");
      if (li.dataset) Object.assign(li.dataset, { trackerId: node.id, trackerStatus: node.status, trackerNext: node.isNext ? "true" : "false" });
      const main = this.el("div", "tracker-node-main");
      main.appendChild?.(this.el("span", "tracker-step", String(node.number).padStart(2, "0")));
      const wrap = this.el("div", "tracker-title-wrap");
      wrap.appendChild?.(this.el("strong", "tracker-title", this.t(node.title)));
      if (node.kind === "elite" || node.kind === "boss") wrap.appendChild?.(this.el("span", "tracker-kind", this.t(node.kind === "boss" ? "Boss" : "Elite")));
      main.appendChild?.(wrap);
      const meta = this.el("div", "tracker-node-meta");
      const badgeKey = node.status === "cleared" ? "Cleared" : node.status === "current" ? "Current" : node.isNext ? "Next" : "Locked";
      meta.appendChild?.(this.el("span", "tracker-badge", this.t(badgeKey)));
      if (node.hasRecap) {
        const recapBtn = this.el("button", "tracker-recap-btn", this.t("View last duel"));
        recapBtn.type = "button";
        recapBtn.onclick = () => this.perform(() => { this.trackerReturnAfterRecap = true; this.trackerOpen = false; this.recapOpen = true; this.render(); });
        meta.appendChild?.(recapBtn);
      }
      li.appendChild?.(main);
      li.appendChild?.(meta);
      list.appendChild?.(li);
    }
    this.$("choices").appendChild(list);
    this.syncPathAdvance(model);
    this.renderPathDiagram(this.$("choices"), model);
    this.button("Close", () => {
      this.trackerOpen = this.trackerReturnAfterRecap = false;
      if (this.trackerPausedFromPass) { this.trackerPausedFromPass = false; session.resume(); }
      else this.render();
    }, { primary: true });
  }
  /** Plain-language recap of the last completed duel (distinct from Codex; #170). */
  renderLastDuelRecap() {
    const session = this.session;
    const recap = session.profile.lastDuelRecap;
    if (!recap) {
      this.recapOpen = false;
      this.render();
      return;
    }
    const outcomeWord = recap.won ? "Victory" : "Defeat";
    this.modal(
      "LAST DUEL · 前回の決闘",
      `${this.t(outcomeWord)} · ${this.t(recap.opponent)}`,
      this.t(recap.reason),
    );
    const heading = this.document.createElement("p");
    heading.className = "vessel-heading";
    heading.textContent = this.t("LAST COMPLETED DUEL");
    this.$("choices").appendChild(heading);

    const rows = [
      this.t(`Opponent: ${recap.opponent}`),
      this.t(`Outcome: ${outcomeWord}`),
      this.t(`Main reason: ${recap.reason}`),
    ];
    const act = recap.actId ? actById(recap.actId) : null;
    if (act) {
      rows.push(`${this.t(`Where: ${act.name}`)} · ${this.t(`${recap.turns} turns taken`)}`);
    }
    for (const label of rows) {
      const b = this.button(label, () => {}, { disabled: true, parent: "choices" });
      b.className = "upgrade codex-entry";
    }
    this.button("Close", () => {
      this.recapOpen = false;
      if (this.trackerReturnAfterRecap) {
        this.trackerReturnAfterRecap = false;
        this.trackerOpen = true;
        this.render();
      } else if (this.recapPausedFromPass) {
        this.recapPausedFromPass = false;
        session.resume();
      } else this.render();
    }, { primary: true });
  }
  /** Catalog-only follower modal: lists living followers with no invented duel HP or Assist control (#171). */
  renderFollowerCatalog() {
    const session = this.session;
    const model = followerCatalogModel(session);
    this.modal("FOLLOWERS · 従者一覧", "Follower catalog", model.summary);

    const appendRow = (entry) => {
      const localizedName = this.t(entry.name);
      const prefix = this.language !== "ja" && entry.cn && entry.cn !== localizedName ? `${entry.cn} ` : "";
      const b = this.button(
        `${prefix}${localizedName} — ${this.t(entry.title)} · ${this.t(entry.weapon)} · ${this.t(entry.style)} · ${this.t(entry.note)}`,
        () => {},
        { disabled: true, parent: "choices" },
      );
      b.className = "upgrade codex-entry";
    };

    if (model.lead) {
      const leadHeading = this.document.createElement("p");
      leadHeading.className = "vessel-heading";
      leadHeading.textContent = this.t("ACTIVE LEAD");
      this.$("choices").appendChild(leadHeading);
      appendRow(model.lead);
    }

    const folHeading = this.document.createElement("p");
    folHeading.className = "vessel-heading";
    folHeading.textContent = `${this.t("FOLLOWERS · CATALOG ONLY")} · ${model.followers.length}`;
    this.$("choices").appendChild(folHeading);

    if (!model.followers.length) {
      const empty = this.button(this.t("No followers travel with you on this journey."), () => {}, {
        disabled: true,
        parent: "choices",
      });
      empty.className = "upgrade codex-entry";
    } else {
      for (const entry of model.followers) appendRow(entry);
    }

    this.button("Close", () => {
      this.followersOpen = false;
      if (this.followersPausedFromPass) {
        this.followersPausedFromPass = false;
        session.resume();
      } else this.render();
    }, { primary: true });
  }
  render() {
    const session = this.session,
      mode = session.mode,
      g = session.g;
    const prevMode = this.lastMode;
    const wasMenu = prevMode === "menu";
    this.lastMode = mode;
    this.$("selection").hidden = mode !== "menu";
    this.$("roam").hidden = mode !== "exploring";
    this.$("play").hidden = mode !== "playing";
    this.$("overlay").hidden =
      mode === "menu" || mode === "playing" || mode === "exploring";
    this.$("roam").inert = mode !== "exploring";
    this.$("play").inert = mode !== "playing";
    this.$("selection").inert = mode !== "menu";
    if (this.$("roam-loadout")) {
      const stance = stanceById(activeStanceId(session));
      this.$("roam-loadout").textContent = `${this.t("Stance loadout")} · ${this.t(stance.name)}`;
    }
    if (mode === "menu" && !this.trackerOpen) { this._lastTrackerPos = null; this._pendingPathMove = null; }
    else if (session.g?.runMode === "campaign") this.syncPathAdvance(campaignTrackerModel(session));
    if (session.continueLanding && mode !== "menu") {
      this.$("roam").inert = true;
      this.$("play").inert = true;
      if (this.recapOpen) this.renderLastDuelRecap();
      else if (this.trackerOpen) this.renderCampaignTracker();
      else this.renderContinueLanding();
      return;
    }
    // Codex, Armory, Tracker, and Last-duel recap show over menu, pause, or tea house; clear on mode jumps.
    const enteringPauseFromPass = prevMode === "exploring" && mode === "paused";
    if (
      (mode !== "menu" && mode !== "paused" && mode !== "waystation") ||
      (prevMode && prevMode !== mode && !enteringPauseFromPass)
    ) {
      this.codexOpen = false;
      this.armoryOpen = false;
      this.recapOpen = false;
      this.followersOpen = false;
      this.followersPausedFromPass = false;
      this.trackerOpen = false;
      this.trackerPausedFromPass = false;
      this.trackerReturnAfterRecap = false;
      this.loadoutOpen = false;
      this.loadoutPausedFromPass = false;
    }
    if (this.codexOpen || this.armoryOpen || this.followersOpen) {
      this.trackerOpen = this.trackerReturnAfterRecap = this.loadoutOpen = false;
    }
    if (mode === "menu") {
      this.refreshMenu();
      if (this.codexOpen) this.renderCodex();
      else if (this.armoryOpen) this.renderArmory();
      else if (this.followersOpen) this.renderFollowerCatalog();
      else if (this.recapOpen) this.renderLastDuelRecap();
      else if (this.trackerOpen) this.renderCampaignTracker();
      else if (this.loadoutOpen) this.renderStanceLoadout();
      else this.$("overlay").hidden = true;
      if (!wasMenu && this.ready && !this.codexOpen && !this.armoryOpen && !this.followersOpen && !this.recapOpen && !this.trackerOpen && !this.loadoutOpen) this.$("start").focus();
      return;
    }
    this.speech.cancel();
    if (mode === "playing") {
      this.$("play").focus({ preventScroll: true });
      this.$("play").scrollIntoView({ block: "start" });
      return;
    }
    if (mode === "dialogue") {
      const d = session.dialogue,
        line = d.lines[d.index];
      this.modal(
        `${this.t(session.act.name)} · ${d.index + 1} / ${d.lines.length}`,
        line.speaker,
        line.text,
      );
      this.speakScene(line);
      this.button(
        d.index === d.lines.length - 1
          ? (d.key === "warden-fall" || d.key === "heron-fall" || d.key?.endsWith("-fall"))
            ? "Enter the tea house"
            : "Draw your blade"
          : "Continue",
        () => session.advanceDialogue(),
        { primary: true },
      );
      this.button("Skip conversation", () => session.advanceDialogue(true));
    } else if (mode === "map") {
      this.renderMap(g);
    } else if (mode === "paused") {
      if (this.codexOpen) {
        this.renderCodex();
      } else if (this.armoryOpen) {
        this.renderArmory();
      } else if (this.followersOpen) {
        this.renderFollowerCatalog();
      } else if (this.recapOpen) {
        this.renderLastDuelRecap();
      } else if (this.trackerOpen) {
        this.renderCampaignTracker();
      } else if (this.loadoutOpen) {
        this.renderStanceLoadout();
      } else {
        const campaign = session.g?.runMode === "campaign";
        const midDuel = session.pausedFrom === "playing";
        const midDuelCampaign = campaign && midDuel;
        this.modal(
          "A MOMENT OF STILLNESS",
          "The mountain can wait.",
          midDuelCampaign
            ? "Leaving this duel restores the saved encounter boundary, or the story, upgrade, or tea-house scene. Your save is intact. This mid-duel turn is not kept."
            : campaign
              ? "The journey is paused. Continue restores the saved encounter boundary or a story, upgrade, or tea-house scene — not a mid-duel turn or mid-turn snapshot."
              : "The journey is paused. Campaign Continue returns to the last encounter checkpoint.",
        );
        this.button("Resume journey", () => session.resume(), { primary: true });
        if (campaign && !midDuel) {
          this.button("Campaign tracker", () => {
            this.codexOpen = this.armoryOpen = this.recapOpen = this.followersOpen = this.loadoutOpen = this.trackerReturnAfterRecap = false;
            this.trackerOpen = true;
            this.render();
          });
          this.button("Stance loadout", () => this.openStanceLoadout());
          this.button("Armory", () => {
            this.codexOpen = false;
            this.recapOpen = false;
            this.followersOpen = false;
            this.armoryOpen = true;
            this.render();
          });
          this.button("Codex", () => {
            this.armoryOpen = false;
            this.recapOpen = false;
            this.followersOpen = false;
            this.codexOpen = true;
            this.render();
          });
          this.button("Followers", () => {
            this.codexOpen = false;
            this.armoryOpen = false;
            this.recapOpen = false;
            this.followersOpen = true;
            this.render();
          });
        }
        if (!midDuel && session.profile.lastDuelRecap) {
          this.button("Last duel", () => {
            this.codexOpen = false;
            this.armoryOpen = false;
            this.followersOpen = false;
            this.recapOpen = true;
            this.render();
          });
        }
        this.button("Return to roster", () => session.menu());
        if (!campaign && !midDuel) {
          this.button("Stance loadout", () => this.openStanceLoadout());
          this.button("Followers", () => {
            this.codexOpen = false;
            this.armoryOpen = false;
            this.recapOpen = false;
            this.followersOpen = true;
            this.render();
          });
        }
      }
    } else if (mode === "upgrade") {
      this.modal(
        `ENCOUNTER ${g.wave} COMPLETE`,
        "A lesson earned.",
        (session.encounter.unlockStory && session.g.runMode === "campaign")
          ? `${this.t(session.encounter.unlockStory)} ${this.t("Choose a discipline for this run. The next encounter restores 22 health and 20 Flow.")}`
          : "Choose a discipline for this run. The next encounter restores 22 health and 20 Flow.",
      );
      for (const item of UPGRADES) {
        const b = this.button(
          `${this.t(item.name)} — ${this.t(item.description)}`,
          () => session.chooseDiscipline(item.id),
          { parent: "choices" },
        );
        b.className = "upgrade";
      }
      if (session.g?.runMode === "campaign") {
        const extra = this.$("modal-extra");
        if (this.renderPathDiagram(extra, campaignTrackerModel(session), "campaign-path-figure campaign-path-advance", true)) {
          extra.hidden = false;
        }
      }
    } else if (mode === "waystation") {
      if (this.codexOpen) {
        this.renderCodex();
        this.$("overlay").querySelector("button:not(:disabled)")?.focus();
        return;
      }
      if (this.armoryOpen) {
        this.renderArmory();
        this.$("overlay").querySelector("button:not(:disabled)")?.focus();
        return;
      }
      if (this.recapOpen) {
        this.renderLastDuelRecap();
        this.$("overlay").querySelector("button:not(:disabled)")?.focus();
        return;
      }
      if (this.trackerOpen) {
        this.renderCampaignTracker();
        this.$("overlay").querySelector("button:not(:disabled)")?.focus();
        return;
      }
      this.modal(
        "THE TEA HOUSE · 草庵茶肆",
        "Rest between the storms.",
        `${session.profile.wallet} Renown available. Strike acupoints along the meridian map — points and cavities apply on your next campaign run. Your checkpoint is saved here.`,
      );
      for (const vessel of VESSELS) {
        const heading = this.document.createElement("p");
        heading.className = "vessel-heading";
        const vesselName = this.t(vessel.name);
        heading.textContent = `${vesselName}${vesselName !== vessel.cn ? ` ${vessel.cn}` : ""} · ${this.t(`+${vessel.amount} ${vessel.unit} per point`)}`;
        this.$("choices").appendChild(heading);
        for (const node of MERIDIAN_NODES.filter((item) => item.vessel === vessel.id)) {
          const state = meridianState(session.profile, node.id);
          const pointLabel = this.t(node.point);
          const b = this.button(
            state.struck
              ? `✓ ${pointLabel}`
              : state.locked
                ? `${pointLabel} · ${this.t("requires")} ${node.requires.map((need) => this.t(nodeById(need).point)).join(" + ")}`
                : `${pointLabel} · ${node.cost} ${this.t("Renown")}`,
            () => session.buy(node.id),
            { disabled: state.struck || state.locked || !state.affordable, parent: "choices" },
          );
          b.className = "upgrade";
        }
      }
      const crossHeading = this.document.createElement("p");
      crossHeading.className = "vessel-heading";
      crossHeading.textContent = this.t("Crossing cavities · gated perks");
      this.$("choices").appendChild(crossHeading);
      for (const node of MERIDIAN_NODES.filter((item) => item.vessel === "cross")) {
        const state = meridianState(session.profile, node.id);
        const pointLabel = this.t(node.point);
        // Every perk row reads the same way — name, effect, cost — whether or
        // not the gates are met, so the player knows what Renown buys first.
        const b = this.button(
          state.struck
            ? `✓ ${pointLabel} · ${this.t(node.effect)}`
            : `${pointLabel} · ${this.t(node.effect)} · ${node.cost} ${this.t("Renown")}`
              + (state.locked ? ` · ${this.t("requires")} ${node.requires.map((need) => this.t(nodeById(need).point)).join(" + ")}` : ""),
          () => session.buy(node.id),
          { disabled: state.struck || state.locked || !state.affordable, parent: "choices" },
        );
        b.className = "upgrade";
      }
      const next = actById(session.act.next);
      if (!session.act.next) {
        // The finale: no further act, the oath stands fulfilled.
        this.button(
          "THE OATH IS FULFILLED — the jianghu is yours",
          () => session.menu(),
          { primary: true, disabled: true },
        );
      } else {
        this.button(
          next?.available
            ? `Travel to ${next.name}`
            : `${next?.name || "The journey"} · in development`,
          () => session.start(g.p.id, "campaign", next.id),
          { primary: true, disabled: !next?.available },
        );
      }
      this.button("Campaign tracker", () => {
        this.codexOpen = this.armoryOpen = this.recapOpen = this.trackerReturnAfterRecap = false;
        this.trackerOpen = true;
        this.render();
      });
      this.button("Armory", () => {
        this.codexOpen = false;
        this.recapOpen = false;
        this.armoryOpen = true;
        this.render();
      });
      this.button("Codex", () => {
        this.armoryOpen = false;
        this.recapOpen = false;
        this.codexOpen = true;
        this.render();
      });
      if (session.profile.lastDuelRecap) {
        this.button("Last duel", () => {
          this.codexOpen = false;
          this.armoryOpen = false;
          this.recapOpen = true;
          this.render();
        });
      }
      this.button("Return to roster", () => session.menu());
    } else if (mode === "victory" || mode === "defeat") {
      const won = mode === "victory";
      const canRetryFirst = !won && session.canRetryFirstDuel();
      const canRetryBoundary = !won && !canRetryFirst && session.canRetryEncounterBoundary();
      const defeat = !won ? defeatSummaryModel(session) : null;
      const summary = `${g.p.name} · ${g.score} renown · ${g.totalKills} foes defeated · ${g.turns || 0} turns.`;
      this.modal(
        won ? "THE OATH ENDURES" : "EVERY LEGEND BEGINS AGAIN",
        won ? "The gate is yours." : "Rise, and try again.",
        won ? summary : `${this.t(defeat.reason)} ${this.t(defeat.nextStep)}`,
      );
      if (!won) {
        const placeLabel = defeat.encounterTitle
          ? `${this.t(`Where: ${defeat.place}`)} · ${this.t(defeat.encounterTitle)}`
          : this.t(`Where: ${defeat.place}`);
        for (const label of [placeLabel, this.t(summary)]) {
          const b = this.button(label, () => {}, { disabled: true, parent: "choices" });
          b.className = "upgrade codex-entry";
        }
      }
      if (canRetryFirst) {
        this.button(
          "Retry this duel",
          () => session.retryFirstDuel(),
          { primary: true },
        );
      } else if (canRetryBoundary) {
        this.button(
          "Retry this encounter",
          () => session.retryEncounterBoundary(),
          { primary: true },
        );
      }
      this.button(
        "Walk the path again",
        () => session.start(g.p.id, g.runMode, g.actId, g.party),
        { primary: !canRetryFirst && !canRetryBoundary },
      );
      this.button("Choose another hero", () => session.menu());
    }
    this.$("overlay").querySelector("button:not(:disabled)")?.focus();
  }
  dispose() {
    clearTimeout(this.noticeTimer);
    this.off.forEach((off) => off());
  }
}
