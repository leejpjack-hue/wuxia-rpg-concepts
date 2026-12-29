import { StateMachine } from "../engine/state-machine.js";
import { campaignActUnlocked, campaignHeroUnlocked } from "./unlocks.js";
import { EventBus } from "../engine/events.js";
import { HEROES, heroById } from "../content/heroes.js";
import { UPGRADES, applyUpgrade } from "../content/disciplines.js";
import { ACTS, BOSSES, CULTIVATIONS, actById } from "../content/campaign.js";
import { dialogueFor } from "../content/dialogue.js";
import { validateContent } from "../content/validate.js";
import { CURIOS, CURIO_IDS, curioById, EVENTS, techniqueCost } from "../content/curios.js";
import {
  JUDGEMENT, SHOP_STOCK, shopItemById, weatherForRun,
} from "../content/expansion.js";
import { STANCE_IDS, stanceById } from "../content/special-arts.js";
import { makePlayer } from "./player.js";
import { createEnemies } from "./encounters.js";
import { createCombat } from "./combat.js";
import { createRoam, isRanged } from "./roam.js";
import { generateMaze, hashSeed } from "./maze.js";
import { seededRandom } from "../engine/clock.js";
import { DUEL_ENEMIES, isNamedRivalKind, isEscortKind, rosterForEncounter, escortSquadFor } from "../content/duels.js";
import {
  applyCultivation,
  applyEquippedWeapon,
  swapPlayerWeapon,
  awardResult,
  hasPerk,
  strikeNode,
} from "./progression.js";
import {
  weaponById,
  canHeroEquipWeapon,
  weaponTypeForHero,
  WEAPON_TYPE_LABELS,
  effectiveWeaponStats,
} from "../content/weapons.js";
import {
  isKeyEnemy,
  rollKeyEnemyWeaponDrop,
  applyWeaponDrop,
} from "./weapon-drops.js";
import { firstDuelWinNextStep } from "./first-win-next.js";
import { continueLandingCard } from "./continue-landing.js";
import { defeatSummaryModel } from "./defeat-summary.js";

/** Camp layout for one open-field encounter. Named legends split into camps of two. */
function layoutEncounterCamps(encounter, runMode) {
  const camps = [];
  const kinds = rosterForEncounter(encounter.id, runMode);
  if (encounter.bossId) {
    camps.push({ area: encounter.id, kinds, encounterId: encounter.id });
    return camps;
  }
  const heroes = kinds.filter(isNamedRivalKind);
  const grunts = kinds.filter((kind) => !isNamedRivalKind(kind) && !isEscortKind(kind));
  for (let i = 0; i < heroes.length; i += 2) {
    const camp = heroes.slice(i, i + 2);
    const area = `${encounter.id}#${i / 2}`;
    camps.push({
      area,
      kinds: [...camp, ...escortSquadFor(area, camp.length + 2)],
      encounterId: encounter.id,
    });
  }
  if (grunts.length || !heroes.length) {
    camps.push({
      area: encounter.id,
      kinds: heroes.length ? grunts : kinds,
      encounterId: encounter.id,
    });
  }
  return camps;
}

/** Full open-field camp identity for an act, including camps already scattered. */
function layoutOpenField(act, runMode) {
  const camps = [];
  const unitMap = {};
  const areaOf = {};
  for (const encounter of act.encounters) {
    for (const camp of layoutEncounterCamps(encounter, runMode)) {
      camps.push(camp);
      (unitMap[encounter.id] ||= []).push(camp.area);
      areaOf[camp.area] = encounter.id;
    }
  }
  return { camps, unitMap, areaOf };
}

let sequence = 0;
let defaultContentValidated = false;
export class GameSession {
  constructor(
    store,
    {
      bus = new EventBus(),
      runId = () => `${Date.now().toString(36)}-${++sequence}`,
      combatFactory = createCombat,
      rng = Math.random,
    } = {},
  ) {
    if (!defaultContentValidated) {
      validateContent({
        heroes: HEROES,
        acts: ACTS,
        bosses: BOSSES,
        disciplines: UPGRADES,
        cultivations: CULTIVATIONS,
      });
      defaultContentValidated = true;
    }
    this.store = store;
    this.bus = bus;
    this.makeRunId = runId;
    this.combatFactory = combatFactory;
    this.rng = rng;
    this.profile = store.load();
    this.machine = new StateMachine();
    this.g = null;
    this.combat = null;
    this.roam = null;
    this.dialogue = null;
    this.pausedFrom = null;
    this.continueLanding = false;
    this.disposers = [
      bus.on("roam:contact", () => this.beginDuel()),
      bus.on("roam:rival-defeated", (event) => {
        if (event?.kind) this.unlockCodex("rivals", event.kind);
        if (this.mode === "exploring" && !this.g.roam.field.length) {
          // Open field: the act boss is melee and only falls in a duel, so an
          // emptied field means something is off — never auto-finish there.
          if (this.g.openField) return;
          this.g.encounterDone = true;
          this.clearEncounter();
        }
      }),
      bus.on("duel:won", () => this.endDuel()),
      bus.on("combat:defeat", () => this.finish(false)),
      bus.on("roam:rest", (shrine) => this.restAtShrine(shrine)),
    ];
  }
  get mode() {
    return this.machine.value;
  }
  get act() {
    return actById(this.g?.actId || "jade-gate");
  }
  get encounter() {
    if (this.g?.runMode === "wander") return this.g.wanderEncounter;
    return this.act.encounters[this.g?.encounterIndex || 0];
  }
  get hero() {
    return heroById(this.g?.p.id);
  }
  save() {
    this.store.save(this.profile);
    this.bus.emit("profile:changed");
  }
  transition(next) {
    const event = this.machine.transition(next);
    this.combat?.clearInput();
    this.roam?.clearInput();
    if (this.g) this.g.mode = next;
    const dialogueKey = this.dialogue?.key || null;
    const activeEnemy = next === "playing" ? this.g?.enemies?.[0] || null : null;
    const enemyKind = activeEnemy?.kind || null;
    const enemyId = activeEnemy?.heroId || activeEnemy?.kind || activeEnemy?.id || null;
    const stage =
      dialogueKey ||
      (next === "playing"
        ? this.encounter?.bossId || activeEnemy?.boss
          ? "boss"
          : "battle"
        : next);
    this.bus.emit("state:changed", {
      ...event,
      boss: !!(this.encounter?.bossId || activeEnemy?.boss),
      dialogueKey,
      stage,
      runMode: this.g?.runMode || null,
      actId: this.g?.actId || null,
      encounterIndex: this.g?.encounterIndex ?? null,
      enemyKind,
      enemyId,
    });
  }

  normalizeParty(heroId, party) {
    const followers = Array.isArray(party?.followers) ? party.followers : null;
    if (!party || party.lead !== heroId || !followers || followers.length !== 2)
      throw new Error("Quick play needs a party of exactly three distinct heroes.");
    const ids = [party.lead, ...followers];
    if (new Set(ids).size !== 3)
      throw new Error("Quick play party heroes must be distinct.");
    for (const id of ids) {
      const hero = HEROES.find((hero) => hero.id === id);
      if (!hero) throw new Error("This hero or act is not available in this build.");
      if (hero.recruitedOnly && !this.profile.recruits?.includes(id))
        throw new Error("Spare this rival on the pass to recruit them.");
    }
    return { lead: party.lead, followers: [...followers] };
  }
  createRun(hero, act, runMode, party = null) {
    const p = makePlayer(hero);
    p.stance = STANCE_IDS.includes(this.profile.preferredStance) ? this.profile.preferredStance : "jade";
    if (runMode === "campaign") {
      applyCultivation(p, this.profile);
      applyEquippedWeapon(p, this.profile);
    }
    const runId = this.makeRunId();
    this.g = {
      mode: this.mode,
      runId,
      runMode,
      actId: act.id,
      weather: weatherForRun(runId),
      hazards: [...(act.hazards || [])],
      shallows: act.hazards?.includes("shallows") || false,
      encounterIndex: 0,
      wave: 1,
      p,
      enemies: [],
      effects: [],
      shots: [],
      pickups: [],
      score: 0,
      time: 0,
      waveTime: 0,
      totalKills: 0,
      shake: 0,
      hitStop: 0,
      encounterDone: false,
      curios: [],
      party: party ? { lead: party.lead, followers: [...party.followers] } : { lead: hero.id, followers: [] },
      // Campaign-only branching map; null in Quick play (linear encounters).
      // In the open field the map scene only hosts elite offers.
      map: runMode === "campaign" && act.map ? { row: 0, cleared: [], pendingCurios: [], event: null } : null,
      // Dynasty-Warriors open field: campaign passes deploy everyone at once
      // on one persistent map; areas fall when their leader falls.
      openField: runMode === "campaign" ? { cleared: [] } : null,
    };
    if (runMode === "campaign") this.prepareOpenField();
    else this.prepareEncounter();
  }
  start(heroId, runMode = "campaign", actId = "jade-gate", party = null) {
    this.continueLanding = false;
    if (!["menu", "defeat", "victory", "waystation"].includes(this.mode))
      throw new Error("Return to the menu before starting a new run.");
    if (!["campaign", "quickplay"].includes(runMode))
      throw new Error("Unknown game mode.");
    const hero = HEROES.find((h) => h.id === heroId),
      act = actById(actId);
    if (!hero || !act?.available)
      throw new Error("This hero or act is not available in this build.");
    // The hidden legends fight for the player in Quick Play; Campaign keeps
    // its story gate.
    if (runMode === "campaign" && hero.hidden)
      throw new Error("This hero is hidden until unlocked.");
    if (hero.recruitedOnly && !this.profile.recruits?.includes(heroId))
      throw new Error("Spare this rival on the pass to recruit them.");
    if (act.bossId && BOSSES[act.bossId]?.planned && act.available)
      throw new Error("Cannot launch unbuilt boss.");
    if (runMode === "campaign" && hero.quickPlayOnly && !campaignHeroUnlocked(this.profile, heroId))
      throw new Error("This hero is available in Quick play only.");
    if (runMode === "campaign" && !campaignHeroUnlocked(this.profile, heroId))
      throw new Error(
        "This hero is a Story rival. Use Quick Play to play them.",
      );
    if (runMode === "campaign" && !campaignActUnlocked(this.profile, actId))
      throw new Error("Complete the preceding act first.");
    const resolvedParty =
      runMode === "quickplay" ? this.normalizeParty(heroId, party) : { lead: heroId, followers: [] };
    this.unlockCodex("heroes", heroId);
    for (const followerId of resolvedParty.followers) this.unlockCodex("heroes", followerId);
    this.createRun(hero, act, runMode, resolvedParty);
    if (runMode === "quickplay") {
      this.profile.lastQuickParty = resolvedParty;
      this.save();
    }
    if (runMode === "campaign") {
      const arrivalKey = act.id === "bamboo-crossing" ? "bamboo-arrival"
        : act.id === "mount-canglan" ? "canglan-arrival"
        : act.id === "meridian-citadel" ? "citadel-arrival"
        : act.id === "otherworld" ? "rift-arrival"
        : "arrival";
      this.beginDialogue(arrivalKey);
    } else {
      this.transition("exploring");
      // WU-PLAY-01: one-line demo beat toast on Quick Play roam entry.
      if (resolvedParty.followers.length)
        this.bus.emit("notice", {
          text: "Pick 3 → roam bamboo → duel → tap follower chip to swap → next rival",
        });
    }
    this.bus.emit("audio:sfx", { type: "ui_click" });
  }
  prepareEncounter() {
    const g = this.g;
    if (g.runMode === "wander") this.rollWanderStage();
    g.wave = g.encounterIndex + 1;
    g.hazards = [
      ...new Set([
        ...(this.act.hazards || []),
        ...(this.encounter?.hazards || []),
      ]),
    ];
    g.shallows = g.hazards.includes("shallows");
    g.enemies = createEnemies(this.encounter, g.encounterIndex);
    g.shots = [];
    g.pickups = [];
    g.effects = [];
    g.waveTime = 0;
    g.encounterDone = false;
    g.hitStop = 0;
    g.p.x = 640;
    g.p.y = 500;
    for (const key of [
      "attackCD",
      "dodgeCD",
      "specialCD",
      "invulnerable",
      "dash",
      "attackAnim",
      "perfectWindow",
      "chainTime",
      "comboTime",
    ])
      g.p[key] = 0;
    g.p.chain = 0;
    g.p.combo = 0;
    this.combat = this.combatFactory(g, this.bus, {
      seed: 1337 + g.encounterIndex,
      encounter: this.encounter,
    });
    // Rivals wait on the pass; each duel starts when the hero walks into one.
    g.duel = null;
    this.roam = createRoam(g, this.bus, { encounter: this.encounter });
  }
  /**
   * Open-field campaign (Dynasty-Warriors style): every pass rival of the act
   * deploys at once on one persistent hedge maze that climbs and descends as
   * well as running west → east. Each encounter owns a camp plaza anchored by
   * path distance from the west gate; the act boss holds the deepest room.
   * Ranks are tripled with act grunts, and wayside shrines dot the dead ends.
   * Nothing resets between areas — the same roam survives until the act ends.
   */
  /** An encounter is cleared when its own area id or every one of its camps is. */
  openAreaCleared(id) {
    const cleared = new Set(this.g?.openField?.cleared || []);
    if (cleared.has(id)) return true;
    const mapped = this.g?.openField?.units?.[id];
    const encounter = this.act?.encounters?.find((item) => item.id === id);
    const units = Array.isArray(mapped) && mapped.length
      ? mapped
      : encounter
        ? layoutEncounterCamps(encounter, this.g?.runMode).map((camp) => camp.area)
        : [];
    return units.length > 0 && units.every((unit) => cleared.has(unit));
  }

  prepareOpenField() {
    const g = this.g, act = this.act;
    // Keep every encounter's camp ids so a restored cleared camp such as
    // vanguard#0 still names Break the vanguard after live units rebuild.
    const layout = layoutOpenField(act, g.runMode);
    g.openField.units = layout.unitMap;
    g.openField.areaOf = layout.areaOf;
    // Deploy only camps whose encounter is still live. The Hall of Twenty
    // fields nothing else — only the twenty legends and their retinues;
    // other acts also keep one grunt camp per encounter (with tripled ranks).
    const hallOfTwenty = act.id === "otherworld";
    const units = layout.camps.filter((camp) => !this.openAreaCleared(camp.encounterId));
    const maze = generateMaze(hashSeed(`${g.runId}:${act.id}:maze`), {
      areas: units.filter((unit) => !act.encounters.find((e) => e.id === unit.encounterId)?.bossId).map((unit) => unit.area),
    });
    const roster = [], areas = [];
    for (const unit of units)
      for (const kind of unit.kinds) {
        roster.push(kind);
        areas.push(unit.area);
      }
    // Only the story-deployed core holds a camp; ranks scatter with it.
    const coreCount = roster.length;
    const gruntAreas = [...new Set(units.filter((unit) =>
      unit.kinds.some((kind) => !isNamedRivalKind(kind) && !DUEL_ENEMIES[kind]?.boss && !isEscortKind(kind))
    ).map((unit) => unit.area))];
    // Triple the ranks on the grunt camps: the story roster stands as-is; the
    // extra bodies are act grunts, so a fallen legend still scatters thick ranks.
    if (!hallOfTwenty && gruntAreas.length) {
      const gruntKinds = [...new Set(roster.filter((kind) =>
        !isNamedRivalKind(kind) && !DUEL_ENEMIES[kind]?.boss && !isEscortKind(kind) && !isRanged(kind)))];
      const pool = gruntKinds.length ? gruntKinds : ["guard"];
      const rng = seededRandom(hashSeed(`${g.runId}:${act.id}:ranks`));
      const target = roster.length * 3;
      while (roster.length < target) {
        const area = gruntAreas[Math.floor(rng() * gruntAreas.length)];
        roster.push(pool[Math.floor(rng() * pool.length)]);
        areas.push(area);
      }
    }
    const anchors = {};
    for (const unit of units)
      anchors[unit.area] = act.encounters.find((e) => e.id === unit.encounterId)?.bossId
        ? maze.anchors.boss
        : maze.anchors[unit.area];
    const first = act.encounters.find((encounter) => !this.openAreaCleared(encounter.id)) || act.encounters[0];
    g.encounterIndex = act.encounters.indexOf(first);
    g.wave = g.encounterIndex + 1;
    g.enemies = [];
    g.shots = [];
    g.pickups = [];
    g.effects = [];
    g.waveTime = 0;
    g.encounterDone = false;
    g.hitStop = 0;
    g.duel = null;
    const encounter = { id: `open:${act.id}`, hazards: [...(act.hazards || [])], enemies: [] };
    this.combat = this.combatFactory(g, this.bus, { seed: 1337 + g.encounterIndex, encounter, roster });
    this.roam = createRoam(g, this.bus, { encounter, roster, areas, anchors, maze, coreCount });
  }
  checkpoint(stage) {
    if (this.g.runMode !== "campaign") return;
    const g = this.g,
      p = g.p;
    this.profile.checkpoint = {
      stage,
      runId: g.runId,
      heroId: p.id,
      actId: g.actId,
      encounterIndex: g.encounterIndex,
      player: Object.fromEntries(
        [
          "hp",
          "maxHp",
          "flow",
          "power",
          "flowBonus",
          "cost",
          "kills",
          "damageTaken",
        ].map((key) => [key, p[key]]),
      ),
      score: g.score,
      time: g.time,
      totalKills: g.totalKills,
      turns: g.turns || 0,
      curios: [...g.curios],
      weaponId: p.equippedWeaponId || null,
      weaponTemper: p.equippedWeaponTemper || 0,
      map: g.map ? { row: g.map.row, cleared: [...g.map.cleared] } : null,
      openField: g.openField ? [...g.openField.cleared] : null,
    };
    this.save();
  }
  beginDialogue(key) {
    this.dialogue = { key, index: 0, lines: dialogueFor(key, this.hero) };
    this.checkpoint(key);
    this.transition("dialogue");
  }
  advanceDialogue(skip = false) {
    if (this.mode !== "dialogue") return false;
    if (!skip && ++this.dialogue.index < this.dialogue.lines.length) {
      this.bus.emit("dialogue:changed");
      return true;
    }
    const key = this.dialogue.key;
    this.dialogue = null;
    if (
      key === "warden-fall" ||
      key === "night-heron-fall" ||
      key === "heron-fall" ||
      key.endsWith("-fall")
    ) {
      this.checkpoint("waystation");
      this.transition("waystation");
    } else if (this.g?.pendingBossDuel != null) {
      // The boss finished speaking: the challenge waits on the pass.
      const index = this.g.pendingBossDuel;
      this.g.pendingBossDuel = null;
      this.checkpoint("combat");
      this.transition("exploring");
      this.beginDuel(index);
    } else {
      this.checkpoint("combat");
      this.transition("exploring");
      this.bus.emit("notice", { text: this.encounter.title });
    }
    return true;
  }
  step(dt, input) {
    if (this.mode === "playing") this.combat.step(dt, input);
    else if (this.mode === "exploring") this.roam?.step(dt, input);
  }
  /** Row bookkeeping after a node resolves; single-node rows auto-march. */
  advanceRow() {
    const map = this.g.map;
    map.row++;
    this.arriveAtRow();
    return true;
  }
  arriveAtRow() {
    const map = this.g.map;
    const rows = this.act.map.rows;
    // Open field: the field is the map; rows only host elite offers now.
    if (this.g.openField) {
      if (this.mode !== "map") {
        this.checkpoint("map");
        this.transition("map");
      } else
        // An offer settled while the map scene was already up (judgement →
        // curio draft); re-render so the next offer replaces the resolved one.
        this.bus.emit("state:changed", {
          previous: "map", current: "map", boss: false, dialogueKey: null, stage: "map",
          runMode: this.g.runMode, actId: this.g.actId, encounterIndex: this.g.encounterIndex,
        });
      return true;
    }
    if (map.row >= rows.length) return false;
    if (!map.pendingCurios.length && !map.event && rows[map.row].length === 1) {
      this.selectNode(rows[map.row][0]);
      return true;
    }
    if (this.mode !== "map") {
      this.checkpoint("map");
      this.transition("map");
    } else
      this.bus.emit("state:changed", {
        previous: "map", current: "map", boss: false, dialogueKey: null, stage: "map",
        runMode: this.g.runMode, actId: this.g.actId, encounterIndex: this.g.encounterIndex,
      });
    return true;
  }
  nodeInfo(node) {
    const [type, encounterId] = node.split(":");
    return { type, encounterId, encounter: this.act.encounters.find((e) => e.id === encounterId) };
  }
  selectNode(node) {
    const info = this.nodeInfo(node);
    if (!info.encounter) return false;
    this.g.map.current = node;
    this.g.encounterIndex = this.act.encounters.indexOf(info.encounter);
    this.prepareEncounter();
    if (info.encounter.bossId) {
      const introKey = info.encounter.bossId === "warden" ? "warden-intro" : `${info.encounter.bossId}-intro`;
      this.beginDialogue(introKey);
    } else {
      this.checkpoint("combat");
      this.transition("exploring");
      this.bus.emit("notice", { text: this.encounter.title });
    }
    return true;
  }
  chooseNode(node) {
    if (this.mode !== "map" || !this.g.map) return false;
    // Open field: every rival is already on the pass — no node marching.
    if (this.g.openField) return false;
    const rows = this.act.map.rows;
    if (!rows[this.g.map.row]?.includes(node)) return false;
    if (!this.g.map.cleared.includes(node)) this.g.map.cleared.push(node);
    if (node.startsWith("rest:")) {
      const healed = Math.min(30, this.g.p.maxHp - this.g.p.hp);
      this.g.p.hp += healed;
      this.g.p.flow = Math.min(100, this.g.p.flow + 10);
      this.bus.emit("notice", { text: `Roadside rest: +${healed} health, +10 Flow` });
      this.bus.emit("audio:sfx", { type: "heal" });
      this.advanceRow();
      return true;
    }
    if (node.startsWith("event:")) {
      this.g.map.event = node.slice(6);
      this.arriveAtRow();
      return true;
    }
    if (node.startsWith("shop:")) {
      this.openShop(node);
      this.arriveAtRow();
      return true;
    }
    return this.selectNode(node);
  }
  resolveEvent(choiceIndex) {
    const map = this.g.map;
    const event = map.event && EVENTS[map.event];
    if (this.mode !== "map" || !event) return false;
    const choice = event.choices[choiceIndex] || event.choices[0];
    if (choice.heal) {
      const healed = Math.min(choice.heal, this.g.p.maxHp - this.g.p.hp);
      this.g.p.hp += healed;
      this.bus.emit("notice", { text: `The travelers' gift restores ${healed} health.` });
      this.bus.emit("audio:sfx", { type: "heal" });
    }
    if (choice.hurt) {
      this.g.p.hp = Math.max(1, this.g.p.hp - choice.hurt);
      this.bus.emit("notice", { text: `A needle trap bites for ${choice.hurt}.` });
    }
    if (choice.curio && !map.pendingCurios.length)
      map.pendingCurios = this.draftCurios(1);
    map.event = null;
    this.advanceRow();
    return true;
  }
  chooseCurio(id) {
    const map = this.g.map;
    if (this.mode !== "map" || !map?.pendingCurios.includes(id)) return false;
    // Pick one of the draft; the unchosen curios are lost with the fallen.
    map.pendingCurios = [];
    this.g.curios.push(id);
    this.unlockCodex("curios", id);
    this.bus.emit("audio:sfx", { type: "upgrade" });
    // Either a pending upgrade waits, or the row was already advanced.
    this.settleMapOffers();
    return true;
  }
  /** Codex: remember the first sight of each rival, hero and curio. */
  unlockCodex(group, id) {
    const codex = (this.profile.codex ||= {});
    codex[group] ||= {};
    if (codex[group][id]) return false;
    codex[group][id] = true;
    this.save();
    return true;
  }
  /** Pass merchant: run renown (score) for run-scoped goods. */
  openShop(node) {
    const map = this.g.map;
    if (!map) return false;
    map.shop = { stock: this.draftShopStock(), bought: [] };
    return true;
  }
  draftShopStock() {
    // Deterministic per run + row: the curio box plus the three staples.
    let seed = 0;
    for (const char of this.g.runId) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
    seed = (seed + this.g.map.row * 613) >>> 0;
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const discount = (this.profile.reputation?.people || 0) >= 20 ? JUDGEMENT.peopleShopDiscount : 0;
    return SHOP_STOCK.map((item) => ({
      id: item.id,
      price: Math.round(item.price * (1 - discount / 100)),
    }));
  }
  /** Leave the merchant and continue down the pass. */
  leaveShop() {
    if (this.mode !== "map" || !this.g.map?.shop) return false;
    this.g.map.shop = null;
    this.advanceRow();
    return true;
  }
  buyShopItem(itemId) {
    const map = this.g.map;
    if (this.mode !== "map" || !map?.shop) return false;
    const entry = map.shop.stock.find((item) => item.id === itemId);
    if (!entry || map.shop.bought.includes(itemId) || this.g.score < entry.price) return false;
    this.g.score -= entry.price;
    map.shop.bought.push(itemId);
    const p = this.g.p;
    if (itemId === "curio") {
      map.pendingCurios = this.draftCurios(1);
    } else if (itemId === "tea") {
      p.teaPots = Math.min(3, (p.teaPots || 1) + 1);
    } else if (itemId === "vitality") {
      p.maxHp += 20;
      p.hp += 20;
    } else if (itemId === "incense") {
      this.g.party = { ...this.g.party };
      this.g.assistLimitBonus = 1;
    }
    this.bus.emit("audio:sfx", { type: "upgrade" });
    this.bus.emit("state:changed", {
      previous: "map", current: "map", boss: false, dialogueKey: null, stage: "map",
      runMode: this.g.runMode, actId: this.g.actId, encounterIndex: this.g.encounterIndex,
    });
    return true;
  }
  /** Spare or finish a defeated elite rival: reputation, renown, recruits. */
  resolveJudgement(spare) {
    const map = this.g.map;
    if (this.mode !== "map" || !map?.judgement) return false;
    const judgement = map.judgement;
    map.judgement = null;
    const reputation = (this.profile.reputation ||= { people: 0, ashen: 0 });
    if (spare) {
      reputation.people += JUDGEMENT.spareGain;
      if (judgement.kind === JUDGEMENT.recruitable && !this.profile.recruits?.includes(judgement.kind)) {
        (this.profile.recruits ||= []).push(judgement.kind);
        this.bus.emit("notice", { text: `${judgement.name} slips into the mists — and into your roster.` });
      } else {
        this.bus.emit("notice", { text: `${judgement.name} limps away. The people will remember.` });
      }
    } else {
      reputation.ashen += JUDGEMENT.executeGain;
      this.g.score += JUDGEMENT.executeScoreBonus;
      this.bus.emit("notice", { text: `${judgement.name} is finished. +${JUDGEMENT.executeScoreBonus} Renown. The Banner nods.` });
    }
    this.save();
    this.settleMapOffers();
    return true;
  }
  /** Endless Jianghu Wander: escalating stages until the party falls. */
  startWander(party) {
    if (this.mode !== "menu") throw new Error("Return to the menu before starting a new run.");
    const resolvedParty = this.normalizeParty(party?.lead || HEROES[0].id, party);
    for (const id of [resolvedParty.lead, ...resolvedParty.followers]) this.unlockCodex("heroes", id);
    const hero = HEROES.find((h) => h.id === resolvedParty.lead);
    this.createRun(hero, ACTS[0], "wander", resolvedParty);
    this.g.wander = { stage: 1 };
    this.g.map = null;
    this.transition("exploring");
    this.bus.emit("notice", { text: "The jianghu stretches beyond the maps. How far will the party walk?" });
    this.bus.emit("audio:sfx", { type: "ui_click" });
    return true;
  }
  /** Promote a follower to lead only between encounters (not mid-duel / mid-contact). */
  swapLead(heroId) {
    if (this.mode !== "exploring" || !this.g?.roam || !this.g.party) return false;
    // Hard reject mid-contact handoff (duel is mode "playing"; g.duel may linger after a win).
    if (this.g.roam.contact >= 0) return false;
    const party = this.g.party;
    if (!Array.isArray(party.followers) || !party.followers.includes(heroId)) return false;
    if (heroId === party.lead || heroId === this.g.p.id) return false;
    const hero = HEROES.find((h) => h.id === heroId);
    if (!hero) return false;

    const prev = this.g.p;
    const prevId = prev.id;
    const next = makePlayer(hero);
    // Keep pass position/facing; carry run modifiers that live on the lead body.
    Object.assign(next, {
      x: prev.x,
      y: prev.y,
      dx: prev.dx || 1,
      dy: prev.dy || 0,
      power: prev.power,
      flowBonus: prev.flowBonus,
      cost: prev.cost,
      teaPots: prev.teaPots,
      flow: prev.flow,
      stance: prev.stance || this.profile.preferredStance || "jade",
    });
    const followers = [prevId, ...party.followers.filter((id) => id !== heroId)];
    this.g.party = { lead: heroId, followers };
    this.g.p = next;

    const roam = this.g.roam;
    const byId = new Map((roam.followers || []).map((f) => [f.id, f]));
    const promoted = byId.get(heroId);
    roam.followers = followers.map((id, index) => {
      if (id === prevId && promoted)
        return { id, x: promoted.x, y: promoted.y, dx: promoted.dx || 1 };
      const existing = byId.get(id);
      if (existing) return { id, x: existing.x, y: existing.y, dx: existing.dx || 1 };
      return { id, x: next.x - 48 * (index + 1), y: next.y + 12 * (index + 1), dx: next.dx || 1 };
    });
    // Reseed trail behind the new lead so followers do not yank across the courtyard.
    const seedTrail = [];
    for (let i = 16; i >= 0; i--) seedTrail.push({ x: next.x - 12 * i, y: next.y });
    roam.trail = seedTrail;
    roam.sneakMaster = next.id === "nie-yinniang";
    if (!roam.sneakMaster) roam.sneaking = false;
    roam.swapCue = false;

    this.bus.emit("notice", { text: `${hero.name} takes the lead` });
    this.bus.emit("audio:sfx", { type: "ui_click" });
    this.bus.emit("state:changed", {
      previous: this.mode,
      current: this.mode,
      boss: !!this.encounter?.bossId,
      dialogueKey: null,
      stage: this.mode,
      runMode: this.g.runMode,
      actId: this.g.actId,
      encounterIndex: this.g.encounterIndex,
    });
    return true;
  }
  beginDuel(index = this.g?.roam?.contact ?? -1) {

    if (this.mode !== "exploring" || !this.g?.roam) return false;
    const field = this.g.roam.field;
    if (index < 0 || index >= field.length || isRanged(field[index].kind)) return false;
    this.g.roam.shots = [];
    this.g.roam.swapCue = false;
    for (const rival of field) { rival.windup = 0; rival.aim = null; rival.cooldown = Math.max(1, rival.cooldown); }
    this.g.roam.contact = index;
    const enemy = field[index];
    this.unlockCodex("rivals", enemy.kind);
    // Open field: the HUD and music follow the area whose rival stepped to.
    const areaEncounter = this.g.openField
      ? this.act.encounters.find((item) => item.id === (this.g.openField.areaOf?.[enemy.area] ?? enemy.area))
      : null;
    if (areaEncounter) this.g.encounterIndex = this.act.encounters.indexOf(areaEncounter);
    // First blood on the pass or a sneak contact: the duel opens with a reel.
    const ambush = !!(enemy.firstBlood || this.g.roam.sneaking);
    this.g.roam.sneaking = false;
    // Open field: the act boss bars the way with words before blades (once).
    if (this.g.openField && DUEL_ENEMIES[enemy.kind]?.boss && !this.g.openField.intros?.[enemy.kind]) {
      (this.g.openField.intros ||= {})[enemy.kind] = true;
      this.g.pendingBossDuel = index;
      // The bridge steadies you: a pot of tea and a deep breather before the keeper.
      if (this.g.duel) this.g.duel.tea = this.g.p.teaPots ?? 1;
      const steadied = Math.min(45, this.g.p.maxHp - this.g.p.hp);
      this.g.p.hp += steadied;
      this.g.p.flow = Math.min(100, this.g.p.flow + 10);
      this.beginDialogue(`${enemy.kind}-intro`);
      return true;
    }
    // Open field: story areas (the hall reveal, the first round) speak once
    // when the hero first crosses blades inside them.
    if (this.g.openField && areaEncounter?.intro && !this.g.openField.areaIntros?.[areaEncounter.id]) {
      (this.g.openField.areaIntros ||= {})[areaEncounter.id] = true;
      this.g.pendingBossDuel = index;
      this.beginDialogue(areaEncounter.intro);
      return true;
    }
    const isFirstDuel = (this.g.encounterIndex || 0) === 0 && (this.g.roam?.defeated ?? 0) === 0;
    if (!isFirstDuel) this.g.firstWinGuide = false;
    this.g.firstDuelRetry = isFirstDuel
      ? {
          heroId: this.g.p.id,
          runMode: this.g.runMode,
          actId: this.g.actId,
          party: this.g.party
            ? { lead: this.g.party.lead, followers: [...(this.g.party.followers || [])] }
            : null,
          rivalIndex: index,
          rivalKind: enemy.kind,
        }
      : null;
    this.combat.begin?.(enemy.kind, enemy.id, ambush, !!areaEncounter?.elite);
    this.transition("playing");
    this.bus.emit("audio:sfx", { type: "ui_click" });
    this.bus.emit("notice", { text: ambush ? `${enemy.name} reels from your ambush` : `${enemy.name} bars your way` });
    return true;
  }
  endDuel() {
    if (this.mode !== "playing" || !this.g?.roam) return;
    const duel = this.g.duel;
    // The first duel stays on the table until the player has read the sentence.
    if (duel?.resultHold === "win") return;
    if (this.presentFirstDuelResult && duel?.result?.pending && duel.result.won) {
      duel.resultHold = "win";
      this.bus.emit("duel:result");
      return;
    }
    if (duel?.result?.pending && duel.result.won) duel.result.pending = false;
    if (duel?.firstDuel && !this.g.firstWinGuideDismissed) this.g.firstWinGuide = true;
    this.g.firstDuelRetry = null;
    this.recordLastDuelRecap();
    const removed = this.roam.removeContacted();
    if (!removed) return;
    this.g.lastDefeatedKind = removed.kind;
    // Campaign key-enemy 10% random weapon drop (with +1 Temper on duplicates, persisted immediately).
    if (this.g.runMode === "campaign" && isKeyEnemy(removed.kind)) {
      const drop = rollKeyEnemyWeaponDrop(removed.kind, this.profile, this.rng);
      if (drop.dropped) {
        applyWeaponDrop(this.profile, drop);
        if (drop.outcome === "temper" && this.g.p.equippedWeaponId === drop.weapon.id) {
          swapPlayerWeapon(this.g.p, drop.weapon.id, drop.temper);
        }
        this.g.lastWeaponDrop = drop;
        this.save();
        this.bus.emit("weapon:dropped", drop);
        const dropMsg = drop.outcome === "new"
          ? `Weapon dropped: ${drop.weapon.name}`
          : drop.outcome === "temper"
            ? `Weapon tempered: ${drop.weapon.name} +${drop.temper}`
            : `Max temper reached: ${drop.weapon.name} · +${drop.renownBonus} Renown`;
        this.bus.emit("notice", { text: dropMsg });
      }
    }
    // Open field: a fallen boss or named legend breaks their camp. Legends
    // fight to the last — a partner legend stands and the camp keeps its post.
    const leader = DUEL_ENEMIES[removed.kind]?.boss || isNamedRivalKind(removed.kind);
    if (this.g.openField && leader && !this.g.openField.cleared.includes(removed.area)) {
      if (this.clearOpenArea(removed.area)) return;
    }
    if (!this.g.roam.field.length && !this.g.openField) {
      this.clearEncounter();
      return;
    }
    if (this.g.openField) {
      // A camp breaks when its story core falls: legends and bosses headliner
      // the fall, and leaderless outposts hold only while their original
      // story rivals do — the extra ranks scatter with them.
      if (removed.area && !this.g.roam.field.some((rival) => rival.area === removed.area && rival.core !== false)) {
        if (this.clearOpenArea(removed.area)) return;
      }
      this.transition("exploring");
      const left = this.g.roam.field.length;
      this.bus.emit("notice", {
        text: `${left} ${left === 1 ? "rival" : "rivals"} remain${left === 1 ? "s" : ""} on the pass`,
      });
      return;
    }
    const left = this.g.roam.field.length;
    this.g.encounterDone = false;
    this.transition("exploring");
    // WU-PLAY-01: between-encounter soft invite to swap lead via follower HUD chip.
    const canSwap = !!(this.g.party?.followers?.length);
    if (canSwap) {
      this.g.roam.swapCue = true;
      this.g.roam.swapCueAt = this.g.time || 0;
    }
    this.bus.emit("notice", {
      text: canSwap
        ? "Tap a follower chip to swap lead before the next rival"
        : `${left} ${left === 1 ? "rival" : "rivals"} remain${left === 1 ? "s" : ""} on the pass`,
    });
  }
  /** Open field: the leader's area scatters; elites still face the judgement. */
  clearOpenArea(area) {
    const g = this.g;
    if (!g.openField || g.openField.cleared.includes(area)) return false;
    const encounterId = g.openField.areaOf?.[area] ?? area;
    const encounter = this.act.encounters.find((item) => item.id === encounterId);
    // The retinue routs; named legends and bosses stand their ground.
    const scattered = this.roam.scatterArea(area, true);
    // Every broken camp yields a fresh pot of tea and a breather, as cleared
    // encounters and roadside rests once did — even when a partner legend
    // still holds the camp.
    if (g.duel) g.duel.tea = g.p.teaPots ?? 1;
    const healed = Math.min(25, g.p.maxHp - g.p.hp);
    g.p.hp += healed;
    g.p.flow = Math.min(100, g.p.flow + 10);
    const namedLeft = g.roam.field.some((rival) => rival.area === area &&
      (isNamedRivalKind(rival.kind) || DUEL_ENEMIES[rival.kind]?.boss));
    if (namedLeft) {
      this.bus.emit("notice", { text: "The retinue routs — the legend stands alone." });
      return false;
    }
    g.openField.cleared.push(area);
    const next = this.act.encounters.find((item) => !this.openAreaCleared(item.id));
    g.encounterIndex = next ? this.act.encounters.indexOf(next) : this.act.encounters.length - 1;
    if (encounter?.bossId) {
      // The act's biggest boss has fallen: the pass is won.
      this.finish(true);
      return true;
    }
    this.bus.emit("notice", {
      text: scattered.length
        ? `${encounter?.title || "The pass"} — ${scattered.length} ${scattered.length === 1 ? "rival" : "rivals"} scatter.`
        : `${encounter?.title || "The camp"} falls.`,
    });
    // The nearby pass routs with its legend: clearing a hero camp scatters
    // the encounter's rank camp as well.
    if (String(area).includes("#") && !g.openField.cleared.includes(encounterId)) {
      const rankCamp = g.roam.field.filter((rival) => rival.area === encounterId);
      if (rankCamp.length && !rankCamp.some((rival) => isNamedRivalKind(rival.kind) || DUEL_ENEMIES[rival.kind]?.boss)) {
        this.roam.scatterArea(encounterId, true);
        g.openField.cleared.push(encounterId);
      }
    }
    // The encounter settles only when every one of its camps has fallen.
    const encounterDone = (g.openField.units?.[encounterId] || [area]).every((unit) =>
      g.openField.cleared.includes(unit));
    if (!encounterDone) return false;
    if (encounter?.elite) {
      // Elite areas keep their map offers: curio draft and the judgement.
      g.map.current = `elite:${encounterId}`;
      if (!g.map.cleared.includes(g.map.current)) g.map.cleared.push(g.map.current);
      g.map.pendingCurios = this.draftCurios();
      if (g.lastDefeatedKind)
        g.map.judgement = {
          kind: g.lastDefeatedKind,
          name: DUEL_ENEMIES[g.lastDefeatedKind]?.name || "The fallen",
        };
      g.map.pendingUpgrade = true;
      this.checkpoint("map");
      this.transition("map");
      return true;
    }
    this.checkpoint("upgrade");
    this.transition("upgrade");
    this.bus.emit("audio:sfx", { type: "upgrade" });
    return true;
  }
  /** Back to the same open field — positions, curios and cleared areas intact. */
  resumeOpenField() {
    this.checkpoint("combat");
    this.transition("exploring");
    const left = this.g.roam.field.length;
    this.bus.emit("notice", {
      text: `${left} ${left === 1 ? "rival" : "rivals"} still hold${left === 1 ? "s" : ""} the pass`,
    });
  }
  /** Wayside shrine (one incense each): health, Flow, nerve and a fresh tea pot. */
  restAtShrine(shrine) {
    if (this.mode !== "exploring" || !this.g?.roam) return false;
    const p = this.g.p;
    const healed = Math.min(35, p.maxHp - p.hp);
    p.hp += healed;
    p.flow = Math.min(100, p.flow + 45);
    p.composure = 0;
    p.rattled = false;
    p.teaPots = Math.min(3, (p.teaPots ?? 1) + 1);
    if (this.g.duel) this.g.duel.tea = p.teaPots;
    this.bus.emit("notice", {
      text: `You rest at the wayside shrine: +${healed} health, Flow returns, your nerve steadies, and a fresh pot of tea is steeped.`,
    });
    this.bus.emit("audio:sfx", { type: "heal" });
    return true;
  }
  clearEncounter() {
    if (!["playing", "exploring"].includes(this.mode)) return;
    if (this.g.runMode === "wander") {
      // Endless wander: each cleared stage rolls a harder one.
      this.g.wander.stage++;
      this.g.p.hp = Math.min(this.g.p.maxHp, this.g.p.hp + 15);
      this.g.p.composure = Math.max(0, (this.g.p.composure || 0) - 20);
      this.prepareEncounter();
      if (this.mode !== "exploring") this.transition("exploring");
      this.bus.emit("notice", { text: `Stage ${this.g.wander.stage} of the wander` });
      return;
    }
    if (this.g.map?.current) {
      if (!this.g.map.cleared.includes(this.g.map.current))
        this.g.map.cleared.push(this.g.map.current);
      const eliteNode = this.g.map.current.startsWith("elite:");
      if (eliteNode) {
        this.g.map.pendingCurios = this.draftCurios();
        // Elites face the judgement: spare or finish (bosses never do).
        if (this.g.lastDefeatedKind)
          this.g.map.judgement = {
            kind: this.g.lastDefeatedKind,
            name: DUEL_ENEMIES[this.g.lastDefeatedKind]?.name || "The fallen",
          };
      }
    }
    if (this.g.map?.judgement || this.g.map?.pendingCurios?.length) {
      // The map scene resolves the judgement and curio draft before the discipline.
      this.g.map.pendingUpgrade = true;
      this.checkpoint("map");
      this.transition("map");
      return;
    }
    if (this.g.encounterIndex === this.act.encounters.length - 1) {
      this.finish(true);
      return;
    }
    this.checkpoint("upgrade");
    this.transition("upgrade");
    this.bus.emit("audio:sfx", { type: "upgrade" });
  }
  /** After map offers (judgement, curios, shop) settle, resume the pending upgrade. */
  settleMapOffers() {
    const map = this.g.map;
    if (!map) return;
    if (map.pendingUpgrade && !map.judgement && !map.pendingCurios.length && !map.event && !map.shop) {
      map.pendingUpgrade = false;
      this.checkpoint("upgrade");
      this.transition("upgrade");
      this.bus.emit("audio:sfx", { type: "upgrade" });
      return;
    }
    this.arriveAtRow();
  }
  /** Wander: deterministic escalating stage from every act's encounter pool. */
  rollWanderStage() {
    const stage = this.g.wander?.stage || 1;
    const pool = ACTS.filter((act) => act.available)
      .flatMap((act) => act.encounters.filter((encounter) => !encounter.bossId));
    const base = pool[(stage * 7 + 3) % pool.length];
    this.g.wanderEncounter = {
      ...base,
      id: base.id,
      title: `Wander · stage ${stage}`,
      elite: stage % 3 === 0,
      // Stage mutators: rivals harden as the wander deepens.
      scale: 1 + 0.12 * (stage - 1) + (stage % 3 === 0 ? 0.25 : 0),
      damageScale: 1 + 0.06 * (stage - 1),
    };
  }
  /** Seeded draft of three unowned curios, deterministic within a run. */
  draftCurios(count = hasPerk(this.profile, "phoenix-eye") ? 4 : 3) {
    const owned = new Set(this.g.curios);
    let seed = 0;
    for (const char of this.g.runId) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
    seed = (seed + this.g.map.row * 977) >>> 0;
    const pool = CURIOS.filter((curio) => !owned.has(curio.id));
    const picks = [];
    for (let i = 0; i < count && pool.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      picks.push(pool.splice(seed % pool.length, 1)[0].id);
    }
    return picks;
  }
  chooseDiscipline(id) {
    if (this.mode !== "upgrade") return false;
    if (!UPGRADES.some((item) => item.id === id))
      throw new Error("Unknown discipline.");
    applyUpgrade(this.g.p, id);
    this.g.p.hp = Math.min(this.g.p.maxHp, this.g.p.hp + 22);
    this.g.p.flow = Math.min(100, this.g.p.flow + 20);
    // Open field: back to the same pass — the map never resets between areas.
    if (this.g.openField) {
      this.resumeOpenField();
      this.bus.emit("audio:sfx", { type: "ui_click" });
      return true;
    }
    if (this.g.map) {
      this.g.map.event = null;
      this.advanceRow();
      this.bus.emit("audio:sfx", { type: "ui_click" });
      return true;
    }
    this.g.encounterIndex++;
    this.prepareEncounter();
    if (this.g.runMode === "campaign" && this.encounter.bossId) {
      if (BOSSES[this.encounter.bossId]?.planned)
        throw new Error(`Cannot launch unbuilt boss: ${this.encounter.bossId}`);
      const introKey = this.encounter.bossId === "warden" ? "warden-intro" : `${this.encounter.bossId}-intro`;
      this.beginDialogue(introKey);
    } else {
      this.checkpoint("combat");
      this.transition("exploring");
      this.bus.emit("notice", { text: this.encounter.title });
    }
    this.bus.emit("audio:sfx", { type: "ui_click" });
    return true;
  }
  /** Persist the plain recap of the last completed duel (opponent, outcome, reason; #170). */
  recordLastDuelRecap() {
    const outcome = this.g?.duel?.outcome;
    if (!outcome) return false;
    this.profile.lastDuelRecap = {
      opponent: outcome.opponent,
      opponentKind: outcome.opponentKind || null,
      won: !!outcome.won,
      reason: outcome.reason,
      actId: this.g?.actId || null,
      turns: Math.max(1, Math.floor(Number(outcome.turns) || 1)),
    };
    this.save();
    return true;
  }
  /** The player has read the first-duel sentence; continue the existing end. */
  acknowledgeFirstDuelResult() {
    const duel = this.g?.duel;
    if (!duel?.result?.pending || !duel.resultHold) return false;
    const hold = duel.resultHold;
    duel.result.pending = false;
    duel.resultHold = null;
    if (hold === "win") {
      if (!this.g.firstWinGuideDismissed) this.g.firstWinGuide = true;
      this.endDuel();
    } else this.finish(false);
    return true;
  }
  /** Plain-language next already-unlocked destination after winning the first duel (#168). */
  firstDuelWinNextStep() {
    return firstDuelWinNextStep(this);
  }
  /** Short continue landing summary: place, last completed encounter, next unlocked step (#172). */
  continueLandingCard() {
    return this.continueLanding ? continueLandingCard(this) : null;
  }
  /** Hide the continue landing card so the restored encounter boundary can resume. */
  dismissContinueLanding() {
    if (!this.continueLanding) return false;
    this.continueLanding = false;
    this.bus.emit("state:changed", {
      previous: this.mode,
      current: this.mode,
      boss: false,
      dialogueKey: this.dialogue?.key || null,
      stage: this.mode,
      runMode: this.g?.runMode || null,
      actId: this.g?.actId || null,
      encounterIndex: this.g?.encounterIndex ?? null,
    });
    return true;
  }
  /** Hide the post-first-win signpost once the player acknowledges it. */
  dismissFirstWinGuide() {
    if (!this.g) return false;
    this.g.firstWinGuide = false;
    this.g.firstWinGuideDismissed = true;
    this.bus.emit("first-win-guide:changed");
    return true;
  }
  /** Plain-language defeat reason and encounter-boundary next step (#173). */
  defeatSummary() {
    return this.mode === "defeat" ? defeatSummaryModel(this) : null;
  }
  /** True when a later Campaign defeat can cleanly retry from the saved encounter boundary (#173). */
  canRetryEncounterBoundary() {
    if (this.mode !== "defeat" || this.canRetryFirstDuel()) return false;
    const g = this.g;
    if (!g || g.runMode !== "campaign") return false;
    const cp = this.profile?.checkpoint;
    if (!cp || cp.heroId !== g.p?.id || cp.actId !== g.actId) return false;
    const act = actById(cp.actId);
    if (!act?.available || !campaignActUnlocked(this.profile, cp.actId) || !campaignHeroUnlocked(this.profile, cp.heroId)) {
      return false;
    }
    return cp.stage === "combat" || (typeof cp.stage === "string" && (cp.stage === "arrival" || cp.stage.endsWith("-arrival") || cp.stage.endsWith("-intro")));
  }
  /** Restore the saved Campaign encounter boundary after a later-encounter defeat (never mid-turn; #173). */
  retryEncounterBoundary() {
    if (!this.canRetryEncounterBoundary()) return false;
    const restored = this.continueCheckpoint({ showLanding: false });
    if (restored) this.bus.emit("notice", { text: "Returned to the start of this encounter." });
    return restored;
  }
  /** True when the player has just lost the opening duel and can retry it directly. */
  canRetryFirstDuel() {
    const g = this.g;
    if (!g?.firstDuelRetry || !g.duel?.firstDuel) return false;
    if (!["campaign", "quickplay"].includes(g.runMode)) return false;
    if (this.mode === "playing") return g.duel.resultHold === "loss" && g.duel.result?.won === false;
    if (this.mode === "defeat") return true;
    return false;
  }
  /**
   * Restart the opening duel cleanly at the encounter boundary after a first-duel defeat.
   * Never unlocks an act and preserves encounter-boundary checkpoint honesty (not mid-turn save).
   */
  retryFirstDuel() {
    if (!this.canRetryFirstDuel()) return false;
    const snap = this.g.firstDuelRetry;
    const hero = HEROES.find((h) => h.id === snap.heroId);
    const act = actById(snap.actId);
    if (!hero || !act?.available) return false;
    if (snap.runMode === "campaign" && !campaignActUnlocked(this.profile, snap.actId)) return false;
    if (snap.runMode === "campaign" && !campaignHeroUnlocked(this.profile, snap.heroId)) return false;

    if (this.mode === "playing" && this.g.duel?.resultHold === "loss") {
      this.g.duel.result.pending = false;
      this.g.duel.resultHold = null;
      this.recordLastDuelRecap();
      awardResult(this.profile, this.g, false, this.act);
      this.save();
    }

    const resolvedParty = snap.runMode === "quickplay"
      ? this.normalizeParty(snap.heroId, snap.party)
      : { lead: snap.heroId, followers: [] };

    this.createRun(hero, act, snap.runMode, resolvedParty);
    if (snap.runMode === "campaign") this.checkpoint("combat");
    this.transition("exploring");

    const field = this.g.roam?.field || [];
    let target = -1;
    if (
      snap.rivalIndex >= 0 &&
      snap.rivalIndex < field.length &&
      !isRanged(field[snap.rivalIndex].kind) &&
      field[snap.rivalIndex].kind === snap.rivalKind
    ) {
      target = snap.rivalIndex;
    }
    if (target < 0) target = field.findIndex((rival) => rival.kind === snap.rivalKind && !isRanged(rival.kind));
    if (target < 0) target = field.findIndex((rival) => !isRanged(rival.kind));
    if (target >= 0) this.beginDuel(target);
    this.bus.emit("notice", { text: "First duel restarted." });
    return true;
  }
  finish(won) {
    if (!["playing", "exploring"].includes(this.mode)) return;
    const duel = this.g?.duel;
    if (!won && duel?.resultHold === "loss") return;
    if (!won && this.presentFirstDuelResult && duel?.result?.pending && duel.result.won === false) {
      duel.resultHold = "loss";
      this.bus.emit("duel:result");
      return;
    }
    if (!won && duel?.result?.pending && duel.result.won === false) duel.result.pending = false;
    if (!won && duel?.outcome?.won === false) this.recordLastDuelRecap();
    this.g.firstWinGuide = false;
    if (won) this.g.score += Math.max(0, Math.round(this.g.p.hp * 3));
    if (this.g.runMode === "wander") {
      const wander = (this.profile.wander ||= { bestStage: 0, runs: 0 });
      wander.runs++;
      wander.bestStage = Math.max(wander.bestStage, this.g.wander?.stage || 1);
      this.save();
      this.transition("defeat");
      return;
    }
    awardResult(this.profile, this.g, won, this.act);
    this.save();
    if (won && this.g.runMode === "campaign") {
      // Store reward and post-boss checkpoint together before exposing the next scene.
      const dialogueKey = this.encounter?.bossId === "warden" || this.act.bossId === "warden"
        ? "warden-fall"
        : `${this.act.bossId}-fall`;
      this.checkpoint(dialogueKey);
      this.beginDialogue(dialogueKey);
      this.bus.emit("audio:sfx", { type: "victory" });
    } else this.transition(won ? "victory" : "defeat");
  }
  pause() {
    if (this.g?.duel?.result?.pending) return;
    if (this.mode === "playing" || this.mode === "exploring") {
      this.pausedFrom = this.mode;
      this.transition("paused");
    } else if (this.mode === "paused") this.resume();
  }
  resume() {
    if (this.mode === "paused") this.transition(this.pausedFrom || "playing");
  }
  menu() {
    if (this.mode === "menu") return;
    if (this.mode === "playing" || this.mode === "exploring") this.pause();
    this.dialogue = null;
    this.continueLanding = false;
    this.transition("menu");
  }
  continueCheckpoint({ showLanding = true } = {}) {
    if (this.mode !== "menu" && this.mode !== "defeat") return false;
    const cp = this.profile.checkpoint;
    if (!cp) return false;
    if (
      this.mode === "defeat" &&
      !(cp.stage === "combat" || (typeof cp.stage === "string" && (cp.stage === "arrival" || cp.stage.endsWith("-arrival") || cp.stage.endsWith("-intro"))))
    ) {
      return false;
    }
    const hero = HEROES.find((h) => h.id === cp.heroId),
      act = actById(cp.actId);
    if (!hero || !campaignHeroUnlocked(this.profile, hero.id) || !act?.available) return false;
    this.continueLanding = !!showLanding;
    this.unlockCodex("heroes", hero.id);
    this.createRun(hero, act, "campaign");
    Object.assign(this.g, {
      runId: cp.runId,
      encounterIndex: cp.encounterIndex,
      score: cp.score,
      time: cp.time,
      totalKills: cp.totalKills,
      turns: cp.turns || 0,
    });
    Object.assign(this.g.p, cp.player);
    const cpWeaponId = cp.weaponId || null;
    const cpWeaponTemper = cp.weaponTemper || 0;
    this.g.p.equippedWeaponId = cpWeaponId;
    this.g.p.equippedWeaponTemper = cpWeaponTemper;
    this.g.p.weaponAppliedStats = effectiveWeaponStats(cpWeaponId, cpWeaponTemper);
    applyEquippedWeapon(this.g.p, this.profile);
    if (this.g.map && cp.map) {
      this.g.map.row = Math.max(0, Math.min(cp.map.row, this.act.map.rows.length - 1));
      this.g.map.cleared = cp.map.cleared.filter((node) =>
        this.act.map.rows.some((row) => row.includes(node)));
      this.g.curios = cp.curios.filter((id) => CURIO_IDS.includes(id));
      const node = this.act.map.rows[this.g.map.row]?.find((entry) =>
        entry.endsWith(`:${this.act.encounters[this.g.encounterIndex]?.id}`));
      if (node) this.g.map.current = node;
    }
    if (this.g.openField) {
      // Rejoin the persistent field minus every area already scattered.
      this.g.openField.cleared = (cp.openField || []).filter((id) =>
        this.act.encounters.some((encounter) => encounter.id === String(id).split("#")[0]));
      this.g.curios = cp.curios.filter((id) => CURIO_IDS.includes(id));
      this.prepareOpenField();
    } else this.prepareEncounter();
    const dialogueStages = [
      "arrival",
      "warden-intro",
      "warden-fall",
      "bamboo-arrival",
      "night-heron-intro",
      "night-heron-fall",
      "heron-intro",
      "heron-fall",
      "canglan-arrival",
      "lu-bu-rival-intro",
      "lu-bu-rival-fall",
      "citadel-arrival",
      "sovereign-intro",
      "sovereign-fall",
      "rift-arrival",
      "hall-reveal",
      "first-round",
      "zhao-min-rival-intro",
      "zhao-min-rival-fall",
    ];
    if (dialogueStages.includes(cp.stage))
      this.beginDialogue(cp.stage);
    else if (cp.stage === "map" && this.g.map && !this.g.openField) this.arriveAtRow();
    else if (cp.stage === "map" && this.g.openField) {
      // Reload during elite offers: the draft is gone, but the discipline still waits.
      this.transition("exploring");
      this.g.encounterDone = true;
      this.transition("upgrade");
    }
    else if (cp.stage === "waystation") this.transition("waystation");
    else if (cp.stage === "upgrade") {
      // Menu-to-upgrade restoration uses a validated encounter entry, without simulating a frame.
      this.transition("exploring");
      this.g.encounterDone = true;
      this.transition("upgrade");
    } else this.transition("exploring");
    return true;
  }
  buy(id) {
    if (this.mode !== "waystation") return false;
    const bought = strikeNode(this.profile, id);
    if (bought) {
      this.save();
      this.bus.emit("audio:sfx", { type: "upgrade" });
    }
    return bought;
  }
  /** Select and persist the player's pre-duel combat stance loadout (#219). */
  setPreferredStance(stanceId) {
    if (!STANCE_IDS.includes(stanceId)) return false;
    this.profile.preferredStance = stanceId;
    if (this.g?.p) this.g.p.stance = stanceId;
    if (this.g?.duel) this.g.duel.stance = stanceId;
    this.save();
    this.bus.emit("card:changed");
    this.bus.emit("audio:sfx", { type: "ui_click" });
    this.bus.emit("notice", { text: `Combat stance set to ${stanceById(stanceId).name}` });
    return true;
  }
  /** Equip or unequip (`weaponId = null`) a Campaign weapon matching `heroId`'s weapon type. */
  equipWeapon(heroId, weaponId) {
    const allowedPause = this.mode === "paused" && this.pausedFrom === "exploring";
    if (!["menu", "waystation", "exploring"].includes(this.mode) && !allowedPause) {
      return false;
    }
    const hero = heroById(heroId);
    if (!hero) throw new Error("Unknown hero.");
    this.profile.equippedWeapons ||= {};
    if (weaponId === null || weaponId === "") {
      delete this.profile.equippedWeapons[heroId];
      if (this.g?.runMode === "campaign" && this.g.p?.id === heroId) {
        swapPlayerWeapon(this.g.p, null, 0);
      }
      this.save();
      this.bus.emit("audio:sfx", { type: "ui_click" });
      this.bus.emit("notice", { text: `${hero.name} returns to their default weapon.` });
      return true;
    }
    const weapon = weaponById(weaponId);
    if (!weapon || !this.profile.weapons?.includes(weaponId)) {
      throw new Error("You have not obtained this weapon yet.");
    }
    if (!canHeroEquipWeapon(heroId, weaponId)) {
      const want = WEAPON_TYPE_LABELS[weaponTypeForHero(heroId)]?.name || weaponTypeForHero(heroId);
      throw new Error(`${hero.name} can only equip ${want} weapons.`);
    }
    this.profile.equippedWeapons[heroId] = weaponId;
    const temper = this.profile.weaponTemper?.[weaponId] || 0;
    if (this.g?.runMode === "campaign" && this.g.p?.id === heroId) {
      swapPlayerWeapon(this.g.p, weaponId, temper);
    }
    this.save();
    this.bus.emit("audio:sfx", { type: "ui_click" });
    this.bus.emit("notice", {
      text: temper > 0 ? `Equipped ${weapon.name} +${temper}` : `Equipped ${weapon.name}`,
    });
    return true;
  }
  setSetting(key, value) {
    if (!Object.hasOwn(this.profile.settings, key))
      throw new Error("Unknown setting");
    if (key === "language") {
      if (!["ja", "en"].includes(value)) return;
    } else if (key.endsWith("Volume")) value = Math.max(0, Math.min(1, Number(value)));
    else value = !!value;
    if (typeof value === "number" && !Number.isFinite(value)) return;
    this.profile.settings[key] = value;
    this.save();
    this.bus.emit("settings:changed", this.profile.settings);
  }
  dispose() {
    this.disposers.forEach((off) => off());
    this.bus.clear();
  }
}
