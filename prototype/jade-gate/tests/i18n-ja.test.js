import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { translate } from "../src/locales/i18n.js";
import { CURIOS, EVENTS } from "../src/content/curios.js";
import { SHOP_STOCK, SIGNATURES, OATHS, WEATHERS, ENEMY_SPECIALS } from "../src/content/expansion.js";
import { DUEL_ENEMIES, HERO_TECHNIQUES } from "../src/content/duels.js";
import { VESSELS, MERIDIAN_NODES } from "../src/content/meridians.js";
import { UPGRADES } from "../src/content/disciplines.js";
import { ACTS, BOSSES, CULTIVATIONS } from "../src/content/campaign.js";
import { HEROES } from "../src/content/heroes.js";
import { COMBAT_STANCES, specialArtsFor, EXTRA_ACTION_KEYS } from "../src/content/special-arts.js";
import { GameView } from "../src/presentation/view.js";
import { DuelView } from "../src/presentation/duel-view.js";
import { GameSession } from "../src/domain/session.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { SaveStore } from "../src/platform/save-store.js";
import { memoryStorage, quickParty } from "./helpers.js";

/** Assert a translated Japanese string has no leaked English prose words. */
function assertNoEnglishLeak(label, source) {
  const ja = translate(source, "ja");
  assert.notEqual(ja, source, `[${label}] untranslated in ja: ${source}`);
  const stripped = ja.replace(/\b(?:WASD|Space|Esc|Shift|Q-Doll)\b/g, "");
  assert.doesNotMatch(
    stripped,
    /[A-Za-z]{3,}/,
    `[${label}] leaked English word in ja output: ${source} -> ${ja}`,
  );
  assert.equal(translate(source, "en"), source, `[${label}] en must stay unchanged`);
}

function makeFakeDom() {
  const elements = new Map();
  function element() {
    let htmlValue = "";
    return {
      children: [],
      textContent: "",
      hidden: false,
      inert: false,
      disabled: false,
      value: "",
      dataset: {},
      className: "",
      classList: { add() {}, toggle() {}, remove() {} },
      style: { setProperty() {} },
      get innerHTML() { return htmlValue; },
      set innerHTML(value) { htmlValue = String(value); this.children = []; },
      getAttribute() { return null; },
      setAttribute() {},
      removeAttribute() {},
      addEventListener() {},
      removeEventListener() {},
      scrollIntoView() {},
      appendChild(child) { this.children.push(child); },
      replaceChildren(...nodes) { this.children = [...nodes]; },
      focus() { document.activeElement = this; },
      querySelector() {
        return elements.get("modal-actions")?.children.find((b) => !b.disabled) || element();
      },
      querySelectorAll: () => [],
    };
  }
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) elements.set(match[1], element());
  const cards = HEROES.filter((hero) => !hero.hidden && !hero.recruitedOnly).map((hero) => {
    const card = element();
    const parts = new Map();
    card.dataset = { hero: hero.id };
    card.querySelector = (selector) => {
      if (!parts.has(selector)) parts.set(selector, element());
      return parts.get(selector);
    };
    return card;
  });
  const modes = ["campaign", "quickplay"].map((mode) => Object.assign(element(), { dataset: { mode } }));
  const document = {
    getElementById: (id) => elements.get(id) || null,
    documentElement: {},
    body: element(),
    addEventListener() {},
    removeEventListener() {},
    querySelectorAll: (selector) =>
      selector === "[data-hero]" ? cards
        : selector === "[data-mode]" ? modes
        : [],
    createElement: () => element(),
  };
  return { document, $: (id) => elements.get(id) };
}

test("100% Japanese coverage across every item, skill, meridian, enemy, and content registry", () => {
  for (const curio of CURIOS) {
    assertNoEnglishLeak(`curio.name:${curio.id}`, curio.name);
    assertNoEnglishLeak(`curio.desc:${curio.id}`, curio.description);
  }
  for (const item of SHOP_STOCK) {
    assertNoEnglishLeak(`shop.name:${item.id}`, item.name);
    assertNoEnglishLeak(`shop.desc:${item.id}`, item.description);
  }
  for (const [id, sig] of Object.entries(SIGNATURES)) {
    assertNoEnglishLeak(`signature.name:${id}`, sig.name);
    assertNoEnglishLeak(`signature.desc:${id}`, sig.description);
  }
  for (const oath of OATHS) {
    assertNoEnglishLeak(`oath.name:${oath.id}`, oath.name);
    assertNoEnglishLeak(`oath.note:${oath.id}`, oath.note);
  }
  for (const weather of WEATHERS) {
    assertNoEnglishLeak(`weather.name:${weather.id}`, weather.name);
    if (weather.note) assertNoEnglishLeak(`weather.note:${weather.id}`, weather.note);
  }
  for (const [id, special] of Object.entries(ENEMY_SPECIALS)) {
    assertNoEnglishLeak(`enemySpecial:${id}`, special.name);
  }
  for (const [id, enemy] of Object.entries(DUEL_ENEMIES)) {
    assertNoEnglishLeak(`enemy.name:${id}`, enemy.name);
    assertNoEnglishLeak(`enemy.title:${id}`, enemy.title);
  }
  for (const [id, tech] of Object.entries(HERO_TECHNIQUES)) {
    assertNoEnglishLeak(`technique.desc:${id}`, tech.description);
  }
  for (const vessel of VESSELS) {
    assertNoEnglishLeak(`vessel.name:${vessel.id}`, vessel.name);
    assertNoEnglishLeak(`vessel.unit:${vessel.id}`, `+${vessel.amount} ${vessel.unit} per point`);
  }
  for (const node of MERIDIAN_NODES) {
    assertNoEnglishLeak(`meridian.point:${node.id}`, node.point);
    if (node.effect) assertNoEnglishLeak(`meridian.effect:${node.id}`, node.effect);
  }
  for (const upgrade of UPGRADES) {
    assertNoEnglishLeak(`discipline.name:${upgrade.id}`, upgrade.name);
    assertNoEnglishLeak(`discipline.desc:${upgrade.id}`, upgrade.description);
  }
  for (const cult of CULTIVATIONS) {
    assertNoEnglishLeak(`cultivation.name:${cult.id}`, cult.name);
    assertNoEnglishLeak(`cultivation.desc:${cult.id}`, cult.description);
  }
  for (const act of ACTS) {
    assertNoEnglishLeak(`act.name:${act.id}`, act.name);
    for (const enc of act.encounters) {
      assertNoEnglishLeak(`enc.title:${enc.id}`, enc.title);
      if (enc.tip) assertNoEnglishLeak(`enc.tip:${enc.id}`, enc.tip);
    }
  }
  for (const [id, boss] of Object.entries(BOSSES)) {
    assertNoEnglishLeak(`boss.name:${id}`, boss.name);
    if (boss.title) assertNoEnglishLeak(`boss.title:${id}`, boss.title);
    for (const phase of boss.phases || []) {
      assertNoEnglishLeak(`boss.phase.name:${id}`, phase.name);
      if (phase.description) assertNoEnglishLeak(`boss.phase.desc:${id}`, phase.description);
    }
  }
  for (const hero of HEROES) {
    assertNoEnglishLeak(`hero.name:${hero.id}`, hero.name);
    assertNoEnglishLeak(`hero.title:${hero.id}`, hero.title);
    assertNoEnglishLeak(`hero.weapon:${hero.id}`, hero.weapon);
    assertNoEnglishLeak(`hero.style:${hero.id}`, hero.style);
    assertNoEnglishLeak(`hero.skill:${hero.id}`, hero.skill);
    assertNoEnglishLeak(`hero.desc:${hero.id}`, hero.description);
    assertNoEnglishLeak(`hero.isekaiClass:${hero.id}`, hero.isekai.isekaiClass);
    const arts = specialArtsFor(hero.id);
    for (const key of EXTRA_ACTION_KEYS) {
      assertNoEnglishLeak(`art.name:${hero.id}:${key}`, arts[key].name);
      assertNoEnglishLeak(`art.desc:${hero.id}:${key}`, arts[key].description);
    }
  }
  for (const stance of Object.values(COMBAT_STANCES)) {
    assertNoEnglishLeak(`stance.name:${stance.id}`, stance.name);
    assertNoEnglishLeak(`stance.desc:${stance.id}`, stance.description);
  }
  for (const [id, event] of Object.entries(EVENTS)) {
    assertNoEnglishLeak(`event.title:${id}`, event.title);
    assertNoEnglishLeak(`event.text:${id}`, event.text);
    for (const ch of event.choices) {
      assertNoEnglishLeak(`event.choice.label:${id}`, ch.label);
      assertNoEnglishLeak(`event.choice.desc:${id}`, ch.description);
    }
  }
});

test("dynamic card-combat logs, item procs, enemy specials, and status chips translate cleanly in ja", () => {
  const dynamicSamples = [
    "The jade pendant glows: +6 health.",
    "The twin irons ring — a heavy follow-through!",
    "The wound-up strike lands with full force!",
    "The shadow sash unfurls — half the reply slips past.",
    "The monk's beads hum: +15 Flow.",
    "The rending fang opens a bleeding wound.",
    "The venom vial's residue coats your technique.",
    "Scale Guard: 龍鱗 — strike and brace.",
    "The roar scatters the rival's gathering power.",
    "The cut leaves a bleeding wound.",
    "The wound opens wide — the marked cut bites deep!",
    "You wind the blow — your next Strike deals 160%.",
    "The signal rallies the line — wounds steadied, allies ready.",
    "The grapple returns 15 Flow to you.",
    "Both beats land — 2 strikes in one turn.",
    "You melt into the mist — the reply finds only air, and a cut.",
    "Gate-Piercing Lance shatters the rival's gathering!",
    "Silver Flash Thrust (銀閃連突) unleashes!",
    "The Ashen Warden falls. +700 Renown, +12 health, +8 Flow.",
    "The Ashen Warden is stunned and cannot reply.",
    "The Night Heron unleashes Silken Requiem!",
    "Skiff Archer uses river volley: 2 hits, 32 damage.",
    "The Ashen Warden · second stance",
    "Vulnerable +35%×2",
    "Charged +45%",
    "Blocks half of a normal attack. Techniques and Guard-Break pierce guard.",
    "SPECIAL — 43 damage. A technique or Guard-Break shatters the gathering.",
    "SPECIAL — 41 damage, poison, siphons 15 Flow. A technique or Guard-Break shatters the gathering.",
    "Keys 1–4 choose a basic action. 5 uses Scale Guard. 6–0, Q, R unleash special arts. Esc pauses.",
    "15 Flow",
    "0 Flow · Free",
  ];
  for (const sample of dynamicSamples) {
    assertNoEnglishLeak("dynamic", sample);
  }
});

test("rendered Japanese surfaces (Card Mode curio chips, Shop, Codex, Tea House Meridians) leak zero English", () => {
  const { document, $ } = makeFakeDom();
  const session = new GameSession(new SaveStore(memoryStorage()), { combatFactory: createCardCombat });
  assert.equal(session.profile.settings.language, "ja");
  const view = new GameView(session, document);
  const duelView = new DuelView(session, document);
  view.setReady(true);

  // 1. Card Mode with carried curios, multiple status effects, and dynamic combat logs
  session.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
  session.g.curios = ["jade-pendant", "twin-irons", "night-eye"];
  session.beginDuel(0);
  session.g.p.hp = session.g.p.maxHp - 20;
  session.g.duel.charged = 1.45;
  session.g.duel.status.hero.bleed = { turns: 2, amount: 3 };
  session.g.duel.status.enemy.vulnerable = { turns: 2, bonus: 0.35 };
  session.combat.act("guard"); // triggers Jade Pendant heal log
  duelView.render();

  const curioHtml = $("curio-icons").innerHTML;
  assert.match(curioHtml, /玉佩/, "curio chip tooltip renders Japanese name");
  assert.match(curioHtml, /双鉄環/, "second curio chip tooltip renders Japanese name");
  assert.doesNotMatch(curioHtml, /Jade Pendant|Twin Iron Rings|restores 6 health/i, "no English in curio tooltips");

  const heroStatus = $("hero-status").textContent;
  assert.match(heroStatus, /出血/, "combined status chips translate individually");
  assert.match(heroStatus, /蓄力/, "charged chip translates");
  assert.doesNotMatch(heroStatus, /Bleed|Charged/i);

  const enemyStatus = $("enemy-status").textContent;
  assert.match(enemyStatus, /弱点露出/);
  assert.doesNotMatch(enemyStatus, /Vulnerable/i);

  for (const key of EXTRA_ACTION_KEYS) {
    const nameText = $(`${key}-name`).textContent;
    const detailText = $(`${key}-detail`).textContent;
    assert.doesNotMatch(nameText, /[A-Za-z]{3,}/, `special art name ${key}: ${nameText}`);
    assert.doesNotMatch(detailText, /[A-Za-z]{3,}/, `special art detail ${key}: ${detailText}`);
  }
  const logTexts = $("battle-log").children.map((li) => li.textContent);
  assert(logTexts.some((t) => /玉佩が淡く光る/.test(t)), `expected translated Jade Pendant log, got: ${logTexts}`);
  for (const line of logTexts) {
    assert.doesNotMatch(line, /[A-Za-z]{3,}/, `battle log leaked English: ${line}`);
  }

  // Switching EN -> JA updates curio chip tooltip cache properly
  session.setSetting("language", "en");
  assert.match($("curio-icons").innerHTML, /Jade Pendant/);
  session.setSetting("language", "ja");
  assert.match($("curio-icons").innerHTML, /玉佩/);

  // 2. Shop modal with carried curios (legal edge: exploring -> playing -> map)
  session.menu();
  session.start("zhao-yun", "campaign");
  while (session.mode === "dialogue") session.advanceDialogue(true);
  session.beginDuel(0);
  session.g.curios = ["jade-pendant", "ashen-tally"];
  session.g.score = 500;
  session.g.map.shop = { stock: session.draftShopStock(), bought: [] };
  session.transition("map");
  const shopCopy = $("modal-copy").textContent;
  assert.match(shopCopy, /所持名声：500/, `shop copy: ${shopCopy}`);
  assert.match(shopCopy, /玉佩/, `shop copy carried curio: ${shopCopy}`);
  assert.match(shopCopy, /灰の帳簿/, `shop copy carried curio 2: ${shopCopy}`);
  assert.doesNotMatch(shopCopy, /[A-Za-z]{3,}/, `shop copy leaked English: ${shopCopy}`);
  const shopChoices = $("choices").children.map((c) => c.textContent).join("\n");
  assert.doesNotMatch(shopChoices, /[A-Za-z]{3,}/, `shop items leaked English:\n${shopChoices}`);

  // 2b. Pass fork & open-field wayside with carried curios
  session.g.map.shop = null;
  view.renderMap(session.g);
  assert.match($("modal-copy").textContent, /玉佩/);
  assert.doesNotMatch($("modal-copy").textContent, /[A-Za-z]{3,}/);
  const savedOpenField = session.g.openField;
  session.g.openField = null;
  view.renderMap(session.g);
  assert.match($("modal-copy").textContent, /玉佩/);
  assert.doesNotMatch($("modal-copy").textContent, /[A-Za-z]{3,}/);
  session.g.openField = savedOpenField;

  // 3. Codex modal with unlocked heroes, rivals, and curios
  session.unlockCodex("rivals", "bandit");
  session.unlockCodex("rivals", "ashen-priest");
  session.unlockCodex("curios", "jade-pendant");
  session.menu();
  view.codexOpen = true;
  view.render();
  assert.doesNotMatch($("modal-kicker").textContent, /[A-Za-z]{3,}/);
  assert.doesNotMatch($("modal-title").textContent, /[A-Za-z]{3,}/);
  assert.doesNotMatch($("modal-copy").textContent, /[A-Za-z]{3,}/);
  const codexLabels = $("choices").children.map((c) => c.textContent).join("\n");
  assert.match(codexLabels, /玉佩/);
  assert.match(codexLabels, /紅峠の匪賊/);
  assert.doesNotMatch(codexLabels, /[A-Za-z]{3,}/, `codex leaked English:\n${codexLabels}`);

  // 4. Tea House / Waystation meridians
  view.codexOpen = false;
  session.profile.wallet = 1000;
  session.transition("waystation");
  const teaCopy = $("modal-copy").textContent;
  assert.match(teaCopy, /所持名声：1000/);
  assert.doesNotMatch(teaCopy, /[A-Za-z]{3,}/, `waystation copy leaked English: ${teaCopy}`);
  const meridianLabels = $("choices").children.map((c) => c.textContent).join("\n");
  assert.match(meridianLabels, /気海/);
  assert.match(meridianLabels, /丹田/);
  assert.doesNotMatch(meridianLabels, /[A-Za-z]{3,}/, `meridians leaked English:\n${meridianLabels}`);

  duelView.dispose();
  view.dispose();
});
