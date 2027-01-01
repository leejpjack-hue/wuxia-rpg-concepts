import { rosterForEncounter, DUEL_ENEMIES, HERO_TECHNIQUES, isNamedRivalKind } from "../content/duels.js";
import { techniqueCost } from "../content/curios.js";
import { heroById } from "../content/heroes.js";
import { oathFor, signatureById, specialFor } from "../content/expansion.js";
import { specialArtByKey, stanceById, STANCE_IDS } from "../content/special-arts.js";

/** Fixed small assist bump (WU-PARTY-09I). Modest vs hero strikes (~19–40). */
export const ASSIST_DAMAGE = 8;

const VALID_ACTIONS = new Set([
  "attack", "guard", "technique", "tea", "signature",
  "burst", "parry", "ultimate", "aerial", "awaken", "breaker", "mirage",
]);

/** Pure, synchronous turns. No timers, DOM, random hit chance, or background damage.
 *  `roster` overrides encounter resolution for the open-field campaign map. */
export function createCardCombat(g, bus, { encounter, roster: explicitRoster } = {}) {
  const roster = explicitRoster || rosterForEncounter(encounter?.id, g.runMode);
  if (!roster) throw new Error("This encounter has no card duel yet.");
  g.turns ||= 0;
  // Run curios bend duel rules; effects below read this set.
  const has = (id) => g.curios?.includes(id);

  /** Intent specs: how a rival's telegraphed move resolves against the hero. */
  const INTENTS = {
    strike:  { hits: 1, scale: 1,    name: "Weapon strike",
      describe: (total) => `${total} damage after your action.` },
    heavy:   { hits: 1, scale: 1.8,  name: "Heavy strike",
      describe: (total) => `${total} damage next. Guard to reduce it by 80%.` },
    guard:   { hits: 0, scale: 0,    name: "Iron guard",
      describe: () => "Blocks half of a normal attack. Techniques and Guard-Break pierce guard." },
    double:  { hits: 2, scale: 0.65, name: "Twin strike",
      describe: (total) => `Two rapid hits, ${total} total. Guard blunts each one.` },
    bleed:   { hits: 1, scale: 1,    name: "Rending slash", heroBleed: { turns: 2, amount: 3 },
      describe: (total) => `${total} damage, then Bleed: 3 damage over 2 turns. Bleed ignores guard.` },
    poison:  { hits: 1, scale: 0.6,  name: "Envenomed dart", heroPoison: { turns: 3, amount: 3 },
      describe: (total) => `${total} damage, then Poison: 3 damage over 3 turns. Tea clears it.` },
    drain:   { hits: 1, scale: 0.8,  name: "Qi siphon", drain: 10,
      describe: (total) => `${total} damage and siphons 10 of your Flow.` },
    concuss: { hits: 1, scale: 0.5,  name: "Pommel smash", stun: true,
      describe: (total) => `${total} damage. You lose your next turn — the rival strikes freely.` },
    mend:    { hits: 0, scale: 0,    name: "Ashen resolve", mend: 12,
      describe: () => "The rival chants and mends 12 health, washing away bleed and poison." },
  };

  function getStance() {
    return stanceById(g.duel?.stance || g.p?.stance || "jade");
  }

  function setStance(stanceId) {
    if (!STANCE_IDS.includes(stanceId)) return false;
    if (g.p) g.p.stance = stanceId;
    if (g.duel) g.duel.stance = stanceId;
    bus.emit("card:changed");
    return true;
  }

  /** One duel per contacted rival; tea and progress persist within the encounter. */
  function begin(kind, id = `${encounter.id}-card`, opening = false, elite = false) {
    const rival = DUEL_ENEMIES[kind];
    if (!rival) throw new Error(`Unknown rival: ${kind}`);
    const eliteScale = encounter.scale ?? (encounter.elite || elite ? 1.35 : 1);
    const damageScale = encounter.damageScale ?? (encounter.elite || elite ? 1.15 : 1);
    const hp = Math.round(rival.hp * eliteScale);
    g.enemies = [
      {
        ...rival,
        id,
        kind,
        type: rival.boss ? "boss" : kind,
        hp,
        maxHp: hp,
        damage: Math.round(rival.damage * damageScale),
        reward: Math.round(rival.reward * (encounter.elite ? 1.5 : 1)),
        phase: 0,
        move: 0,
        focus: isNamedRivalKind(kind) ? 1 : 0,
        specialAt: specialFor(kind)?.focus || 3,
      },
    ];
    g.encounterDone = false;
    g.duel = {
      round: 1,
      total: roster.length,
      defeated: g.roam?.defeated ?? g.duel?.defeated ?? 0,
      tea: g.duel?.tea ?? g.p.teaPots ?? 1,
      stance: g.p?.stance || g.duel?.stance || "jade",
      combo: 0,
      log: [],
      lastAction: null,
      lastExchange: null,
      exchangeHistory: [],
      lastDamage: 0,
      lastIncoming: 0,
      strikes: 0,
      fangStrikes: 0,
      pendantUsed: false,
      sashUsed: false,
      charged: 0,
      assistUses: 0,
      assistReady: false,
      assistLimit: 1 + (g.assistLimitBonus || 0),
      openingStun: opening,
      // The teachable duel: first encounter, nobody has fallen yet.
      firstDuel: (g.encounterIndex || 0) === 0 && (g.roam?.defeated ?? 0) === 0,
      status: {
        hero: { bleed: null, poison: null, stunned: false },
        enemy: { bleed: null, poison: null, vulnerable: null },
      },
    };
    bus.emit("card:changed");
  }

  function intent(enemy = g.enemies[0], ahead = 0) {
    if (!enemy) return null;
    const special = specialFor(enemy.kind);
    if (special && ahead === 0 && (enemy.focus || 0) >= (enemy.specialAt || special.focus || 3)) {
      const each = Math.round(enemy.damage * special.scale * (enemy.phase ? 1.2 : 1));
      const damage = special.hits ? each * special.hits : each;
      const effects = [
        special.heroBleed ? "bleed" : "",
        special.heroPoison ? "poison" : "",
        special.drain ? `siphons ${special.drain} Flow` : "",
        special.stun ? "stuns" : "",
        special.mend ? `mends ${special.mend}` : "",
        special.hits ? `${special.hits} hits` : "",
      ].filter(Boolean).join(", ");
      return {
        kind: "special",
        damage,
        hits: special.hits || 1,
        each,
        name: special.name,
        description: `SPECIAL — ${damage} damage${effects ? `, ${effects}` : ""}. A technique or Guard-Break shatters the gathering.`,
        special: true,
      };
    }
    const kind = enemy.pattern[(enemy.move + ahead) % enemy.pattern.length];
    const spec = INTENTS[kind] || INTENTS.strike;
    const each = Math.round(enemy.damage * spec.scale * (enemy.phase ? 1.2 : 1));
    const damage = spec.hits ? each * spec.hits : 0;
    return {
      kind,
      damage,
      hits: spec.hits,
      each,
      name: spec.name,
      description: spec.describe(damage),
    };
  }

  function log(text) {
    g.duel.log.unshift(text);
    if (g.duel.log.length > 8) g.duel.log.length = 8;
  }

  /**
   * Record the completed duel's plain outcome (opponent, win/loss, one-sentence reason).
   * Always fills `d.outcome` for the last-duel recap (#170); fills `d.result` only for
   * the teachable first duel (#165) so later duels keep `d.result === undefined`.
   */
  function sealFirstDuel(won, parts) {
    const d = g.duel;
    if (!d) return;
    const rival = parts.rival || g.enemies?.[0]?.name || "the rival";
    const rivalKind = parts.rivalKind || g.enemies?.[0]?.kind || null;
    let sentence;
    if (won && parts.assist) sentence = `You win: the assist dropped ${rival}.`;
    else if (won && parts.status) sentence = `You win: ${parts.status} dropped ${rival}.`;
    else if (won) sentence = `You win: your ${parts.move} dropped ${rival}.`;
    else if (parts.status) sentence = `You lose: ${parts.status} dropped you.`;
    else sentence = `You lose: ${rival}'s ${parts.move} dropped you.`;
    if (!d.outcome) {
      d.outcome = {
        opponent: rival,
        opponentKind: rivalKind,
        won: !!won,
        reason: sentence,
        turns: Math.max(1, d.round || 1),
      };
    }
    if (d.firstDuel && !d.result) d.result = { won, sentence, pending: true };
  }

  function finishingMove(action, hero, extraArt, signature) {
    if (action === "technique") return hero.skill;
    if (action === "signature") return signature?.name || hero.skill;
    if (extraArt?.name) return extraArt.name;
    return "Strike";
  }

  function cardLabelForAction(action, hero, extraArt, signature) {
    if (action === "guard") return "Guard";
    if (action === "tea") return "Healing tea";
    return finishingMove(action, hero, extraArt, signature);
  }

  function statusWord(kind) {
    return kind === "bleed" ? "bleeding" : "poison";
  }

  function defeatRival(enemy) {
    const p = g.p, d = g.duel;
    const reward = enemy.reward + (has("ashen-tally") ? 30 : 0);
    g.score += reward;
    g.totalKills++;
    p.kills++;
    p.hp = Math.min(p.maxHp, p.hp + 12);
    p.flow = Math.min(100, p.flow + 8);
    d.defeated++;
    log(`${enemy.name} falls. +${reward} Renown, +12 health, +8 Flow.`);
    g.enemies.shift();
    g.encounterDone = true;
    bus.emit("duel:won");
  }

  function enemyReply(enemy, next, protect, rivalStunned) {
    const p = g.p, d = g.duel;
    const clampedProtect = Math.max(0, Math.min(1, protect));
    const special = specialFor(enemy.kind);
    const spec = next.special
      ? { hits: next.hits, heroBleed: special?.heroBleed, heroPoison: special?.heroPoison,
          drain: special?.drain, stun: special?.stun, mend: special?.mend }
      : INTENTS[next.kind] || INTENTS.strike;
    if (rivalStunned) {
      log(`${enemy.name} is stunned and cannot reply.`);
      return;
    }
    if (d.openingStun) {
      d.openingStun = false;
      log(`${enemy.name} reels from your ambush and cannot reply.`);
      return;
    }
    if (next.special) {
      enemy.focus = 0;
      enemy.specialAt = special?.focus || 3;
      log(`${enemy.name} unleashes ${next.name}!`);
    } else {
      enemy.focus = (enemy.focus || 0) + (enemy.phase && special?.phaseGather ? special.phaseGather : 1);
      enemy.specialAt = special?.focus || 3;
      if (special && enemy.focus === enemy.specialAt - 1)
        log(`${enemy.name} gathers power — the next blow will be special.`);
    }
    if (spec.mend) {
      const healed = Math.min(spec.mend, enemy.maxHp - enemy.hp);
      enemy.hp += healed;
      d.status.enemy.bleed = null;
      d.status.enemy.poison = null;
      log(`${enemy.name} chants: +${healed} health, wounds knit closed.`);
      return;
    }
    let incoming = 0;
    for (let hit = 0; hit < spec.hits; hit++)
      incoming += Math.round(next.each * (1 - clampedProtect));
    d.lastIncoming = Math.min(p.hp, incoming);
    p.hp = Math.max(0, p.hp - incoming);
    p.damageTaken += d.lastIncoming;
    if (d.lastIncoming > 0 && p.hp <= 0) sealFirstDuel(false, { rival: enemy.name, rivalKind: enemy.kind, move: next.name });
    log(
      spec.hits > 1
        ? `${enemy.name} uses ${next.name.toLowerCase()}: ${spec.hits} hits, ${d.lastIncoming} damage.`
        : next.kind === "guard"
          ? `${enemy.name} holds a defensive stance.`
          : `${enemy.name} uses ${next.name.toLowerCase()}: ${d.lastIncoming} damage.`,
    );
    if (spec.heroBleed && clampedProtect < 1) {
      d.status.hero.bleed = { ...spec.heroBleed, fresh: true };
      log("The wound keeps bleeding.");
    }
    if (spec.heroPoison && clampedProtect < 1) {
      d.status.hero.poison = { ...spec.heroPoison, fresh: true };
      log("Venom creeps through your veins.");
    }
    if (spec.drain && clampedProtect < 1) {
      p.flow = Math.max(0, p.flow - spec.drain);
      log(`${enemy.name} siphons ${spec.drain} Flow.`);
    }
    if (spec.stun && clampedProtect < 1) {
      d.status.hero.stunned = true;
      log("The blow rattles you — next turn is lost.");
    }
  }

  function tickStatuses(onSettled) {
    const p = g.p, d = g.duel;
    // Decay enemy Vulnerable mark at end of turn (skipping its fresh application turn).
    const vuln = d.status.enemy.vulnerable;
    if (vuln) {
      if (vuln.fresh) vuln.fresh = false;
      else {
        vuln.turns--;
        if (vuln.turns <= 0) d.status.enemy.vulnerable = null;
      }
    }
    for (const side of ["hero", "enemy"]) {
      for (const kind of ["bleed", "poison"]) {
        const status = d.status[side][kind];
        if (!status || status.turns <= 0) continue;
        if (status.fresh) {
          status.fresh = false;
          continue;
        }
        const target = side === "hero" ? p : g.enemies[0];
        if (!target) break;
        const damage = Math.min(target.hp, status.amount);
        target.hp = Math.max(0, target.hp - damage);
        status.turns--;
        if (!status.turns) d.status[side][kind] = null;
        if (damage > 0 && target.hp <= 0) {
          const word = statusWord(kind);
          if (side === "hero") sealFirstDuel(false, { rival: g.enemies[0]?.name, rivalKind: g.enemies[0]?.kind, status: word });
          else sealFirstDuel(true, { rival: target.name, rivalKind: target.kind, status: word });
        }
        log(
          side === "hero"
            ? `${kind === "bleed" ? "Bleed" : "Poison"} sears you for ${damage}.`
            : `${target.name} suffers ${damage} ${kind} damage.`,
        );
        if (side === "hero" && p.hp <= 0) {
          onSettled?.();
          bus.emit("combat:defeat");
          return;
        }
      }
    }
    onSettled?.();
    const enemy = g.enemies[0];
    if (enemy && enemy.hp <= 0) defeatRival(enemy);
  }

  /** Shared damage multiplier for enemy Vulnerable mark. */
  function vulnMult(d) {
    const v = d.status?.enemy?.vulnerable;
    return v && v.turns > 0 ? 1 + (v.bonus || 0.35) : 1;
  }

  function preview(action) {
    if (g.mode !== "playing" || !g.duel || !g.enemies.length || g.encounterDone || !VALID_ACTIONS.has(action))
      return null;
    const p = g.p, d = g.duel, enemy = g.enemies[0], next = intent(enemy);
    const technique = HERO_TECHNIQUES[p.id];
    const signature = signatureById(p.id);
    const extraArt = specialArtByKey(p.id, action);
    const stance = getStance();
    if (action === "technique" && p.flow < techniqueCost(p, g.curios)) return null;
    if (action === "tea" && (!d.tea || p.hp >= p.maxHp)) return null;
    if (action === "signature" && (!signature || p.flow < signature.flow)) return null;
    if (extraArt && p.flow < extraArt.flow) return null;

    if (d.status.hero.stunned) {
      const incoming = d.openingStun ? 0 : Math.min(p.hp, next.damage);
      return { damage: 0, incoming, lethal: false, heal: 0, stunned: false, intent: next.kind, stance: stance.id, combo: 0 };
    }

    const base = p.damage * p.power;
    const vm = vulnMult(d);
    let damage = 0, protect = 0, healAmt = 0, vanish = false, stunned = false;
    if (action === "attack") {
      damage = Math.round(base * stance.damageMult * (next.kind === "guard" ? 0.5 : 1));
      if (d.charged) damage = Math.round(damage * d.charged);
      if (has("twin-irons") && (d.strikes + 1) % 3 === 0) damage = Math.round(damage * 1.5);
      if (vm !== 1) damage = Math.round(damage * vm);
    } else if (action === "technique") {
      damage = Math.round(base * stance.damageMult * technique.multiplier * vm);
      protect = technique.protect || 0;
      if (has("shadow-sash") && !d.sashUsed) protect = Math.max(protect, 0.5);
      healAmt = technique.heal || 0;
      stunned = !!technique.stun;
    } else if (action === "tea") {
      healAmt = 30 + (has("river-charm") ? 15 : 0);
    } else if (action === "guard") {
      protect = Math.max(0, Math.min(0.95, 0.8 + stance.guardBonus));
      if (has("jade-pendant") && !d.pendantUsed) healAmt = 6;
    } else if (action === "signature") {
      const a = signature.archetype;
      if (a === "counter") {
        damage = Math.round(base * (signature.damage || 0) * stance.counterMult * vm);
        protect = Math.min(0.95, (signature.power || 0) + Math.max(0, stance.guardBonus));
        healAmt = signature.heal || 0;
      } else if (a === "focusGuard") {
        protect = Math.min(0.95, (signature.power || 0) + Math.max(0, stance.guardBonus));
        healAmt = signature.heal || 0;
      } else if (a === "bleedCut" || a === "drainStrike") {
        damage = Math.round(base * (signature.damage || 0) * stance.damageMult * vm);
      } else if (a === "execute") {
        const statused = !!(d.status?.enemy?.bleed || d.status?.enemy?.poison);
        damage = Math.round(base * (signature.damage || 0) * stance.damageMult * (statused ? 1 + (signature.bonus || 0) : 1) * vm);
        protect = signature.power || 0;
      } else if (a === "charged") {
        protect = signature.power || 0;
      } else if (a === "cleanse") {
        healAmt = signature.heal || 0;
      } else if (a === "doubleSig") {
        damage = Math.round(base * (signature.damage || 0) * stance.damageMult * vm) * (signature.hits || 2);
      } else if (a === "vanish") {
        vanish = true;
        protect = 1;
      }
    } else if (extraArt) {
      const guardMult = next.kind === "guard"
        ? (extraArt.guardBonusMult || (extraArt.pierceGuard ? 1 : 0.5))
        : 1;
      const offenseMult = action === "parry" ? stance.counterMult : stance.damageMult;
      const chargeMult = action === "burst" && d.charged ? d.charged : 1;
      damage = extraArt.multiplier
        ? Math.round(base * extraArt.multiplier * offenseMult * guardMult * chargeMult * vm)
        : 0;
      if (extraArt.vanish) {
        vanish = true;
        protect = 1;
      } else {
        protect = extraArt.protect
          ? Math.max(0, Math.min(0.95, extraArt.protect + (action === "parry" ? stance.guardBonus : 0)))
          : 0;
      }
      healAmt = extraArt.heal || 0;
      stunned = !!extraArt.stun;
    }

    const clampedDamage = Math.min(enemy.hp, damage);
    const lethal = clampedDamage >= enemy.hp;
    const heal = Math.min(p.maxHp - p.hp, healAmt);
    const clampedProtect = Math.max(0, Math.min(1, protect));
    let rawIncoming = 0;
    if (!lethal && !stunned && !vanish && !d.openingStun) {
      for (let hit = 0; hit < (next.hits || 0); hit++)
        rawIncoming += Math.round(next.each * (1 - clampedProtect));
    }
    const incoming = Math.min(p.hp + heal, rawIncoming);
    const nextCombo = clampedDamage > 0 ? (d.combo || 0) + 1 : 0;
    return {
      damage: clampedDamage, incoming, lethal, heal, stunned,
      intent: next.kind, stance: stance.id, combo: nextCombo,
      evaded: !!vanish && (next.hits || 0) > 0 && !lethal,
      guardBroken: !!(extraArt?.guardBonusMult && next.kind === "guard"),
      hits: extraArt?.hits || (action === "signature" && signature?.hits) || 1,
    };
  }

  function act(action, { silent = false } = {}) {
    if (g.mode !== "playing" || !g.duel || !g.enemies.length || g.encounterDone) return false;
    if (!VALID_ACTIONS.has(action)) return false;
    const signature = signatureById(g.p.id);
    const extraArt = specialArtByKey(g.p.id, action);
    if (action === "signature" && !signature) return false;
    const p = g.p, d = g.duel, enemy = g.enemies[0], next = intent(enemy);
    const cost = techniqueCost(p, g.curios);
    if (action === "technique" && p.flow < cost) return false;
    if (action === "tea" && (d.tea < 1 || p.hp >= p.maxHp)) return false;
    if (action === "signature" && p.flow < (signature?.flow ?? 25)) return false;
    if (extraArt && p.flow < extraArt.flow) return false;

    const stance = getStance();
    const vm = vulnMult(d);
    const beforeRound = d.round;
    const snapState = () => ({
      heroHp: Math.ceil(p.hp),
      heroFlow: Math.floor(p.flow),
      rivalHp: Math.max(0, Math.ceil(enemy.hp)),
      rivalFocus: enemy.focus || 0,
    });
    const diffState = (from, to) => Object.freeze({
      heroHpDelta: to.heroHp - from.heroHp,
      rivalHpDelta: to.rivalHp - from.rivalHp,
      heroFlowDelta: to.heroFlow - from.heroFlow,
      rivalFocusDelta: to.rivalFocus - from.rivalFocus,
    });
    const zeroDeltas = Object.freeze({ heroHpDelta: 0, rivalHpDelta: 0, heroFlowDelta: 0, rivalFocusDelta: 0 });
    const beforeSnap = snapState();
    const recordExchange = (heroCard, rivalMove, rivalOutcome, cardDeltas = zeroDeltas, replyDeltas = zeroDeltas) => {
      const afterSnap = snapState();
      d.lastExchange = Object.freeze({
        turn: g.turns,
        round: beforeRound,
        heroName: p.name,
        rivalName: enemy.name,
        stance: stance.id,
        heroAction: action,
        heroCard,
        rivalMove,
        rivalOutcome,
        heroHpBefore: beforeSnap.heroHp,
        heroHpAfter: afterSnap.heroHp,
        heroHpDelta: afterSnap.heroHp - beforeSnap.heroHp,
        heroFlowBefore: beforeSnap.heroFlow,
        heroFlowAfter: afterSnap.heroFlow,
        heroFlowDelta: afterSnap.heroFlow - beforeSnap.heroFlow,
        rivalHpBefore: beforeSnap.rivalHp,
        rivalHpAfter: afterSnap.rivalHp,
        rivalHpDelta: afterSnap.rivalHp - beforeSnap.rivalHp,
        rivalFocusBefore: beforeSnap.rivalFocus,
        rivalFocusAfter: afterSnap.rivalFocus,
        rivalFocusDelta: afterSnap.rivalFocus - beforeSnap.rivalFocus,
        cardDeltas,
        replyDeltas,
      });
      const prior = Array.isArray(d.exchangeHistory) ? d.exchangeHistory : [];
      d.exchangeHistory = Object.freeze([...prior, d.lastExchange]);
    };
    const resolveRivalOutcome = (wasStunned, wasOpeningStun) => {
      if (wasStunned) return "stunned";
      if (wasOpeningStun) return "ambushed";
      if (next.kind === "guard") return "guarded";
      if (next.kind === "mend" || (next.special && !!specialFor(enemy.kind)?.mend)) return "mended";
      return "replied";
    };
    let damage = 0, protect = 0, stunned = false;
    d.lastAction = action;
    d.lastIncoming = 0;
    g.turns++;

    if (d.status.hero.stunned) {
      d.status.hero.stunned = false;
      d.combo = 0;
      const wasOpeningStun = !!d.openingStun;
      const stunnedOutcome = resolveRivalOutcome(false, wasOpeningStun);
      const stunnedMove = stunnedOutcome === "ambushed" ? null : next.name;
      log("You reel, senses scattered — the turn is lost.");
      enemyReply(enemy, next, 0, false);
      enemy.move++;
      const replyDeltas = diffState(beforeSnap, snapState());
      if (p.hp > 0 && g.enemies.length) {
        tickStatuses(() => recordExchange("Stunned", stunnedMove, enemy.hp <= 0 ? "defeated" : stunnedOutcome, zeroDeltas, replyDeltas));
        if (p.hp > 0 && g.enemies.length) d.round++;
      } else {
        recordExchange("Stunned", stunnedMove, stunnedOutcome, zeroDeltas, replyDeltas);
        if (p.hp <= 0 && !g.encounterDone) bus.emit("combat:defeat");
      }
      bus.emit("card:changed");
      return true;
    }

    if (action === "attack") {
      d.strikes++;
      d.fangStrikes++;
      damage = Math.round(p.damage * p.power * stance.damageMult * (next.kind === "guard" ? 0.5 : 1));
      if (d.charged) {
        damage = Math.round(damage * d.charged);
        d.charged = 0;
        log("The wound-up strike lands with full force!");
      }
      if (has("twin-irons") && d.strikes % 3 === 0) {
        damage = Math.round(damage * 1.5);
        log("The twin irons ring — a heavy follow-through!");
      }
      if (vm !== 1) damage = Math.round(damage * vm);
      if (has("rending-fang") && d.fangStrikes % 4 === 0 && enemy.hp > damage) {
        d.status.enemy.bleed = { turns: 2, amount: 3, fresh: true };
        log("The rending fang opens a bleeding wound.");
      }
      p.flow = Math.min(100, p.flow + 12 + p.flowBonus + stance.flowBonus);
      if (!silent) bus.emit("audio:sfx", { type: "strike", param: p.id });
    } else if (action === "guard") {
      protect = Math.max(0, Math.min(0.95, 0.8 + stance.guardBonus));
      p.flow = Math.min(100, p.flow + 20);
      log("You guard and gather 20 Flow.");
      if (has("jade-pendant") && !d.pendantUsed) {
        d.pendantUsed = true;
        const pendantHeal = Math.min(6, p.maxHp - p.hp);
        p.hp += pendantHeal;
        if (pendantHeal) log(`The jade pendant glows: +${pendantHeal} health.`);
      }
      if (!silent) bus.emit("audio:sfx", { type: "dodge", param: p.id });
    } else if (action === "tea") {
      const healed = Math.min(30 + (has("river-charm") ? 15 : 0), p.maxHp - p.hp);
      p.hp += healed;
      d.tea--;
      const cleansed = [];
      if (d.status.hero.bleed) { d.status.hero.bleed = null; cleansed.push("bleed"); }
      if (d.status.hero.poison) { d.status.hero.poison = null; cleansed.push("poison"); }
      log(`Healing tea restores ${healed} health${cleansed.length ? ` and clears ${cleansed.join(" and ")}` : ""}. The enemy still takes its turn.`);
      if (!silent) bus.emit("audio:sfx", { type: "heal" });
    } else if (action === "signature") {
      p.flow -= signature.flow;
      const base = p.damage * p.power;
      const statused = !!(d.status.enemy.bleed || d.status.enemy.poison);
      if (signature.archetype === "counter") {
        protect = Math.min(0.95, signature.power + Math.max(0, stance.guardBonus));
        damage = Math.round(base * signature.damage * stance.counterMult * vm);
        if (signature.heal) p.hp = Math.min(p.maxHp, p.hp + signature.heal);
        log(`${p.skill !== signature.name ? signature.name : "Your counter"}: ${signature.cn} — strike and brace.`);
      } else if (signature.archetype === "focusGuard") {
        protect = Math.min(0.95, signature.power + Math.max(0, stance.guardBonus));
        enemy.focus = 0;
        if (signature.heal) p.hp = Math.min(p.maxHp, p.hp + signature.heal);
        log("The roar scatters the rival's gathering power.");
      } else if (signature.archetype === "bleedCut") {
        damage = Math.round(base * signature.damage * stance.damageMult * vm);
        d.status.enemy.bleed = { ...signature.bleed, fresh: true };
        log("The cut leaves a bleeding wound.");
      } else if (signature.archetype === "execute") {
        damage = Math.round(base * signature.damage * stance.damageMult * (statused ? 1 + signature.bonus : 1) * vm);
        protect = signature.power || 0;
        if (statused) log("The wound opens wide — the marked cut bites deep!");
      } else if (signature.archetype === "charged") {
        d.charged = signature.charged;
        protect = signature.power;
        log(`You wind the blow — your next Strike deals ${Math.round(signature.charged * 100)}%.`);
      } else if (signature.archetype === "cleanse") {
        d.status.hero.bleed = null;
        d.status.hero.poison = null;
        p.hp = Math.min(p.maxHp, p.hp + signature.heal);
        if (signature.refreshAssist) d.assistUses = 0;
        log("The signal rallies the line — wounds steadied, allies ready.");
      } else if (signature.archetype === "drainStrike") {
        damage = Math.round(base * signature.damage * stance.damageMult * vm);
        p.flow = Math.min(100, p.flow + signature.drain);
        log(`The grapple returns ${signature.drain} Flow to you.`);
      } else if (signature.archetype === "doubleSig") {
        damage = Math.round(base * signature.damage * stance.damageMult * vm) * (signature.hits || 2);
        log(`Both beats land — ${signature.hits || 2} strikes in one turn.`);
      } else if (signature.archetype === "vanish") {
        protect = 1;
        d.status.enemy.bleed = { ...signature.bleed, fresh: true };
        log("You melt into the mist — the reply finds only air, and a cut.");
      }
      if (!silent) bus.emit("audio:sfx", { type: "special", param: p.id });
    } else if (extraArt) {
      p.flow -= extraArt.flow;
      const base = p.damage * p.power;
      const guardMult = next.kind === "guard"
        ? (extraArt.guardBonusMult || (extraArt.pierceGuard ? 1 : 0.5))
        : 1;
      const offenseMult = action === "parry" ? stance.counterMult : stance.damageMult;
      const chargeMult = action === "burst" && d.charged ? d.charged : 1;
      if (action === "burst" && d.charged) d.charged = 0;
      damage = extraArt.multiplier
        ? Math.round(base * extraArt.multiplier * offenseMult * guardMult * chargeMult * vm)
        : 0;
      if (extraArt.vanish) {
        protect = 1;
      } else {
        protect = extraArt.protect
          ? Math.max(0, Math.min(0.95, extraArt.protect + (action === "parry" ? stance.guardBonus : 0)))
          : 0;
      }
      stunned = !!extraArt.stun;
      if (extraArt.heal) p.hp = Math.min(p.maxHp, p.hp + extraArt.heal);
      if (extraArt.flowGain) p.flow = Math.min(100, p.flow + extraArt.flowGain);
      if (extraArt.charged) d.charged = Math.max(d.charged || 0, extraArt.charged);
      if (extraArt.bleed && enemy.hp > damage) {
        d.status.enemy.bleed = { ...extraArt.bleed, fresh: true };
      }
      if (extraArt.vulnerable && enemy.hp > damage) {
        d.status.enemy.vulnerable = { ...extraArt.vulnerable, fresh: true };
      }
      if (extraArt.breakFocus && enemy.focus) {
        enemy.focus = Math.max(0, enemy.focus - extraArt.breakFocus);
        if (enemy.focus === 0) log(`${extraArt.name} shatters the rival's gathering!`);
      }
      log(`${extraArt.name} (${extraArt.cn}) unleashes!`);
      if (!silent) bus.emit("audio:sfx", { type: action === "parry" || action === "mirage" ? "dodge" : action === "awaken" ? "heal" : "special", param: p.id });
    } else {
      const technique = HERO_TECHNIQUES[p.id];
      p.flow -= cost;
      damage = Math.round(p.damage * p.power * stance.damageMult * technique.multiplier * vm);
      p.hp = Math.min(p.maxHp, p.hp + technique.heal);
      protect = technique.protect;
      stunned = technique.stun;
      if (enemy.focus) {
        enemy.focus = 0;
        log("Your technique breaks the rival's gathering!");
      }
      if (has("shadow-sash") && !d.sashUsed) {
        d.sashUsed = true;
        protect = Math.max(protect, 0.5);
        log("The shadow sash unfurls — half the reply slips past.");
      }
      if (has("monk-beads") && stunned) {
        p.flow = Math.min(100, p.flow + 15);
        log("The monk's beads hum: +15 Flow.");
      }
      if (has("venom-vial")) {
        d.status.enemy.poison = { turns: 3, amount: 3, fresh: true };
        log("The venom vial's residue coats your technique.");
      }
      if (!silent) bus.emit("audio:sfx", { type: "special", param: p.id });
    }

    d.lastDamage = Math.min(enemy.hp, damage);
    enemy.hp = Math.max(0, enemy.hp - damage);
    if (damage) {
      d.combo = (d.combo || 0) + 1;
      const label = action === "technique" ? p.skill : extraArt ? extraArt.name : "Your strike";
      log(`${label} deals ${d.lastDamage} damage.`);
      d.assistReady = true;
    } else {
      d.combo = 0;
    }
    const heroCard = cardLabelForAction(action, p, extraArt, signature);
    const afterCard = snapState();
    const cardDeltas = diffState(beforeSnap, afterCard);
    if (enemy.hp <= 0) {
      sealFirstDuel(true, { rival: enemy.name, rivalKind: enemy.kind, move: finishingMove(action, p, extraArt, signature) });
      recordExchange(heroCard, null, "defeated", cardDeltas, zeroDeltas);
      defeatRival(enemy);
    } else {
      const wasOpeningStun = !!d.openingStun;
      const rivalOutcome = resolveRivalOutcome(stunned, wasOpeningStun);
      const rivalMove = (rivalOutcome === "stunned" || rivalOutcome === "ambushed") ? null : next.name;
      enemyReply(enemy, next, protect, stunned);
      enemy.move++;
      if (enemy.type === "boss" && enemy.phase === 0 && enemy.hp <= enemy.maxHp / 2) {
        enemy.phase = 1;
        log(`${enemy.name} enters a second stance. Incoming damage rises by 20%.`);
        bus.emit("boss:phase", { name: `${enemy.name} · second stance` });
      }
      const replyDeltas = diffState(afterCard, snapState());
      if (p.hp > 0 && g.enemies.length) {
        tickStatuses(() => recordExchange(heroCard, rivalMove, enemy.hp <= 0 ? "defeated" : rivalOutcome, cardDeltas, replyDeltas));
        if (p.hp > 0 && g.enemies.length) d.round++;
      } else {
        recordExchange(heroCard, rivalMove, rivalOutcome, cardDeltas, replyDeltas);
        if (p.hp <= 0 && !g.encounterDone) bus.emit("combat:defeat");
      }
    }
    bus.emit("card:changed");
    return true;
  }

  function assistStrike() {
    if (g.mode !== "playing" || !g.duel || !g.enemies.length || g.encounterDone) return false;
    const d = g.duel;
    if ((d.assistUses || 0) >= (d.assistLimit || 1) || !d.assistReady) return false;
    const followers = g.party?.followers;
    if (!Array.isArray(followers) || !followers.length) return false;
    const followerId = followers[0];
    const follower = heroById(followerId);
    if (!follower) return false;
    const enemy = g.enemies[0];
    const oath = oathFor([g.p.id, ...(g.party?.followers || [])]);
    const multiplier = oath ? oath.assistMultiplier : 1;
    let dealt = Math.min(enemy.hp, Math.round(ASSIST_DAMAGE * multiplier));
    enemy.hp = Math.max(0, enemy.hp - dealt);
    d.assistUses = (d.assistUses || 0) + 1;
    d.lastDamage = dealt;
    if (oath) {
      g.p.flow = Math.min(100, g.p.flow + oath.assistFlow);
      log(`${follower.name} answers the ${oath.name} (${oath.cn}): ${dealt} damage, +${oath.assistFlow} Flow.`);
    } else log(`${follower.name} assists: ${dealt} damage.`);
    bus.emit("audio:sfx", { type: "strike", param: follower.id });
    if (enemy.hp <= 0) {
      sealFirstDuel(true, { rival: enemy.name, rivalKind: enemy.kind, assist: true });
      defeatRival(enemy);
    }
    bus.emit("card:changed");
    bus.emit("notice", { text: `${follower.name} assists (+${dealt} damage)` });
    return { followerId, followerName: follower.name, damage: dealt, oath: oath?.name || null };
  }

  return { act, preview, intent, begin, assistStrike, getStance, setStance, clearInput() {}, step() {} };
}
