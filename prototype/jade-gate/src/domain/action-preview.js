import { createCardCombat } from "./card-combat.js";
import { HERO_TECHNIQUES } from "../content/duels.js";
import { techniqueCost } from "../content/curios.js";
import { signatureById } from "../content/expansion.js";
import { specialArtByKey } from "../content/special-arts.js";

const VALID_ACTIONS = new Set([
  "attack", "guard", "technique", "tea", "signature",
  "burst", "parry", "ultimate", "aerial", "awaken", "breaker", "mirage",
]);

function cardLabelFor(action, hero) {
  if (action === "attack") return "Strike";
  if (action === "guard") return "Guard";
  if (action === "tea") return "Healing tea";
  if (action === "technique") return hero?.skill || HERO_TECHNIQUES[hero?.id]?.name || "Technique";
  if (action === "signature") return signatureById(hero?.id)?.name || "Signature";
  return specialArtByKey(hero?.id, action)?.name || action;
}

function canPerformAction(g, action) {
  if (!VALID_ACTIONS.has(action)) return false;
  const p = g.p, d = g.duel;
  if (!p || !d) return false;
  if (action === "technique") return p.flow >= techniqueCost(p, g.curios);
  if (action === "tea") return (d.tea || 0) >= 1 && p.hp < p.maxHp;
  if (action === "signature") {
    const sig = signatureById(p.id);
    return !!sig && p.flow >= (sig.flow ?? 25);
  }
  const extraArt = specialArtByKey(p.id, action);
  if (extraArt) return p.flow >= extraArt.flow;
  return true;
}

/**
 * Pure outcome preview for a Card Mode action (#228 / WU-PREVIEW-01).
 * Runs the EXACT same `createCardCombat().act()` resolution code on a deep-cloned
 * combat snapshot with a silent no-op bus, so preview numbers can never drift from
 * real turns and never mutate live game state.
 * When the rival's next action is hidden, returns `{ known: false, status: "unknown" }`
 * instead of guessing or revealing hidden information.
 */
export function simulateCardOutcome(g, action, { intent = undefined, rivalActionHidden = false } = {}) {
  if (!g || g.mode !== "playing" || !g.p || !g.duel || !Array.isArray(g.enemies) || !g.enemies.length || g.encounterDone) {
    return null;
  }
  if (!canPerformAction(g, action)) return null;
  const enemy = g.enemies[0];
  const hidden =
    !!rivalActionHidden ||
    !!enemy?.intentHidden ||
    (intent !== undefined && (!intent || !!intent.hidden));

  if (hidden) {
    return Object.freeze({
      known: false,
      status: "unknown",
      action,
      cardLabel: cardLabelFor(action, g.p),
      stance: g.duel.stance || g.p?.stance || "jade",
      rivalMove: null,
      rivalOutcome: "unknown",
      heroHpBefore: Math.ceil(g.p.hp),
      heroHpAfter: null,
      heroHpDelta: null,
      heroFlowBefore: Math.floor(g.p.flow),
      heroFlowAfter: null,
      heroFlowDelta: null,
      rivalHpBefore: Math.max(0, Math.ceil(enemy.hp)),
      rivalHpAfter: null,
      rivalHpDelta: null,
      rivalFocusBefore: enemy.focus || 0,
      rivalFocusAfter: null,
      rivalFocusDelta: null,
      outcome: "unknown",
    });
  }

  const clone = structuredClone({
    mode: g.mode,
    runMode: g.runMode,
    turns: g.turns || 0,
    score: g.score || 0,
    totalKills: g.totalKills || 0,
    encounterIndex: g.encounterIndex || 0,
    encounterDone: !!g.encounterDone,
    curios: g.curios || [],
    party: g.party || null,
    p: g.p,
    enemies: g.enemies,
    duel: g.duel,
  });

  const events = [];
  const silentBus = { emit(name) { events.push(name); } };
  const sim = createCardCombat(clone, silentBus, { roster: clone.enemies.map((e) => e.kind) });
  if (!sim.act(action, { silent: true })) return null;

  const ex = clone.duel?.lastExchange;
  if (!ex) return null;
  const lostByEvent = events.includes("combat:defeat");
  const won = !lostByEvent && (events.includes("duel:won") || ex.rivalHpAfter <= 0);
  const lost = lostByEvent || (!won && ex.heroHpAfter <= 0);

  return Object.freeze({
    known: true,
    status: "known",
    action,
    cardLabel: ex.heroCard,
    stance: ex.stance,
    rivalMove: ex.rivalMove,
    rivalOutcome: ex.rivalOutcome,
    heroHpBefore: ex.heroHpBefore,
    heroHpAfter: ex.heroHpAfter,
    heroHpDelta: ex.heroHpDelta,
    heroFlowBefore: ex.heroFlowBefore,
    heroFlowAfter: ex.heroFlowAfter,
    heroFlowDelta: ex.heroFlowDelta,
    rivalHpBefore: ex.rivalHpBefore,
    rivalHpAfter: ex.rivalHpAfter,
    rivalHpDelta: ex.rivalHpDelta,
    rivalFocusBefore: ex.rivalFocusBefore,
    rivalFocusAfter: ex.rivalFocusAfter,
    rivalFocusDelta: ex.rivalFocusDelta,
    outcome: won ? "win" : lost ? "loss" : "continue",
  });
}

/**
 * Pure duel-ending mark for an outcome preview (#229 / WU-PREVIEW-02).
 * Uses the exact simulated win/loss outcome; returns null when the duel continues
 * or when the rival action is hidden.
 */
export function previewEndMark(preview) {
  if (!preview?.known) return null;
  if (preview.outcome === "win") return Object.freeze({ kind: "win", icon: "★", label: "Wins duel" });
  if (preview.outcome === "loss") return Object.freeze({ kind: "loss", icon: "✕", label: "Loses duel" });
  return null;
}
