/**
 * Pure read-only exchange replay model for Issues #222 (WU-REPLAY-01) and #223 (WU-REPLAY-02):
 * - #222: "Replay control plays the last exchange as a short motion strip."
 * - #223: "Replay strip labels each step with a number, not a sentence."
 *
 * Converts the frozen `g.duel.lastExchange` snapshot recorded by `card-combat.js`
 * into a 4-step motion strip (numbered 1–4, each carrying exact numeric HP and
 * posture/Flow/Focus deltas from the record, zero sentences, lasting < 3s).
 */
import { stanceById } from "../content/special-arts.js";

/** Step cadence in milliseconds (4 steps × 650ms = 2600ms < 3000ms). */
export const REPLAY_STEP_MS = 650;
export const REPLAY_MAX_DURATION_MS = 2600;

/** Format a signed integer delta cleanly (e.g., "+12", "-14", "0"). */
export function formatSignedDelta(value) {
  const n = Math.trunc(Number(value) || 0);
  if (n > 0) return `+${n}`;
  return String(n);
}

/** Sign classification for numeric delta badges ("pos" | "neg" | "zero"). */
export function deltaSign(value) {
  const n = Math.trunc(Number(value) || 0);
  if (n > 0) return "pos";
  if (n < 0) return "neg";
  return "zero";
}

/**
 * True when either the in-game reducedMotion setting or OS prefers-reduced-motion
 * requests still-frame presentation (#224).
 */
export function prefersReducedMotion(session, win = typeof window !== "undefined" ? window : null) {
  if (session?.profile?.settings?.reducedMotion) return true;
  try {
    return !!win?.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  } catch {
    return false;
  }
}

/**
 * Visual state for each replay strip step:
 * - Reduced motion: all steps render immediately as "still" frames in order (#224).
 * - Full motion: "done" | "active" | "upcoming".
 */
export function replayStepState(index, stepIndex, reduced) {
  if (reduced) return "still";
  if (index < stepIndex) return "done";
  if (index === stepIndex) return "active";
  return "upcoming";
}

function responseLabelFor(exchange) {
  if (exchange.rivalOutcome === "defeated") return "Defeated";
  if (exchange.rivalOutcome === "stunned") return "Stunned";
  if (exchange.rivalOutcome === "ambushed") return "Reeling";
  if (exchange.rivalOutcome === "guarded") return exchange.rivalMove || "Held guard";
  if (exchange.rivalOutcome === "mended") return exchange.rivalMove || "Mended";
  return exchange.rivalMove || "Strike";
}

function normalizePhaseDeltas(phase, fallback) {
  const src = phase && typeof phase === "object" ? phase : fallback;
  return Object.freeze({
    heroHpDelta: Math.trunc(Number(src?.heroHpDelta) || 0),
    rivalHpDelta: Math.trunc(Number(src?.rivalHpDelta) || 0),
    heroFlowDelta: Math.trunc(Number(src?.heroFlowDelta) || 0),
    rivalFocusDelta: Math.trunc(Number(src?.rivalFocusDelta) || 0),
  });
}

/**
 * Build compact numeric HP and posture delta tokens for a single replay step (#223).
 * Never emits sentences; every number comes straight from the recorded exchange.
 */
export function stepNumericBadges(step) {
  if (!step) return Object.freeze([]);
  const hpHero = Math.trunc(Number(step.hpDelta?.hero) || 0);
  const hpRival = Math.trunc(Number(step.hpDelta?.rival) || 0);
  const flow = Math.trunc(Number(step.postureDelta?.heroFlow) || 0);
  const focus = Math.trunc(Number(step.postureDelta?.rivalFocus) || 0);

  let hpValue = formatSignedDelta(hpHero);
  let hpSign = deltaSign(hpHero);
  if (hpHero !== 0 && hpRival !== 0) {
    hpValue = `${formatSignedDelta(hpHero)}/${formatSignedDelta(hpRival)}`;
    hpSign = hpHero < 0 ? "neg" : "pos";
  } else if (hpRival !== 0) {
    hpValue = formatSignedDelta(hpRival);
    hpSign = deltaSign(hpRival);
  }

  const badges = [
    Object.freeze({ metric: "hp", tag: "HP", value: hpValue, sign: hpSign }),
  ];

  if (step.kind === "card") {
    badges.push(Object.freeze({ metric: "posture", tag: "Flow", value: formatSignedDelta(flow), sign: deltaSign(flow) }));
    if (focus !== 0) {
      badges.push(Object.freeze({ metric: "posture", tag: "Focus", value: formatSignedDelta(focus), sign: deltaSign(focus) }));
    }
  } else if (step.kind === "response") {
    badges.push(Object.freeze({ metric: "posture", tag: "Focus", value: formatSignedDelta(focus), sign: deltaSign(focus) }));
    if (flow !== 0) {
      badges.push(Object.freeze({ metric: "posture", tag: "Flow", value: formatSignedDelta(flow), sign: deltaSign(flow) }));
    }
  } else if (flow !== 0 && focus !== 0) {
    badges.push(Object.freeze({ metric: "posture", tag: "Flow", value: formatSignedDelta(flow), sign: deltaSign(flow) }));
    badges.push(Object.freeze({ metric: "posture", tag: "Focus", value: formatSignedDelta(focus), sign: deltaSign(focus) }));
  } else if (flow === 0 && focus !== 0) {
    badges.push(Object.freeze({ metric: "posture", tag: "Focus", value: formatSignedDelta(focus), sign: deltaSign(focus) }));
  } else {
    badges.push(Object.freeze({ metric: "posture", tag: "Flow", value: formatSignedDelta(flow), sign: deltaSign(flow) }));
  }

  return Object.freeze(badges);
}

/**
 * Build a pure, immutable 4-step motion strip model from a recorded exchange.
 * Each step is numbered (1–4) and carries numeric HP and posture deltas from the record.
 * Returns null if no resolved exchange exists yet.
 */
export function buildExchangeReplay(exchange) {
  if (!exchange || typeof exchange !== "object" || !exchange.heroCard) return null;
  const stance = stanceById(exchange.stance || "jade");
  const totalHeroHp = Math.trunc(Number(exchange.heroHpDelta) || 0);
  const totalRivalHp = Math.trunc(Number(exchange.rivalHpDelta) || 0);
  const totalHeroFlow = Math.trunc(Number(exchange.heroFlowDelta) || 0);
  const totalRivalFocus = Math.trunc(Number(exchange.rivalFocusDelta) || 0);

  const cardPhase = normalizePhaseDeltas(exchange.cardDeltas, {
    heroHpDelta: 0,
    rivalHpDelta: totalRivalHp < 0 ? totalRivalHp : 0,
    heroFlowDelta: totalHeroFlow,
    rivalFocusDelta: 0,
  });
  const replyPhase = normalizePhaseDeltas(exchange.replyDeltas, {
    heroHpDelta: totalHeroHp < 0 ? totalHeroHp : 0,
    rivalHpDelta: totalRivalHp > 0 ? totalRivalHp : 0,
    heroFlowDelta: 0,
    rivalFocusDelta: totalRivalFocus,
  });

  const totalHpDelta = Object.freeze({ hero: totalHeroHp, rival: totalRivalHp });
  const totalPostureDelta = Object.freeze({ heroFlow: totalHeroFlow, rivalFocus: totalRivalFocus });

  const rawSteps = [
    {
      id: "card",
      index: 0,
      stepNumber: 1,
      kind: "card",
      tag: "Card",
      label: exchange.heroCard,
      stanceId: stance.id,
      stanceName: stance.name,
      hpDelta: Object.freeze({ hero: cardPhase.heroHpDelta, rival: cardPhase.rivalHpDelta }),
      postureDelta: Object.freeze({ heroFlow: cardPhase.heroFlowDelta, rivalFocus: cardPhase.rivalFocusDelta }),
    },
    {
      id: "response",
      index: 1,
      stepNumber: 2,
      kind: "response",
      tag: "Response",
      label: responseLabelFor(exchange),
      outcome: exchange.rivalOutcome || "replied",
      rivalName: exchange.rivalName || "Rival",
      hpDelta: Object.freeze({ hero: replyPhase.heroHpDelta, rival: replyPhase.rivalHpDelta }),
      postureDelta: Object.freeze({ heroFlow: replyPhase.heroFlowDelta, rivalFocus: replyPhase.rivalFocusDelta }),
    },
    {
      id: "hp",
      index: 2,
      stepNumber: 3,
      kind: "hp",
      tag: "HP",
      heroBefore: exchange.heroHpBefore,
      heroAfter: exchange.heroHpAfter,
      heroDelta: totalHeroHp,
      rivalBefore: exchange.rivalHpBefore,
      rivalAfter: exchange.rivalHpAfter,
      rivalDelta: totalRivalHp,
      hpDelta: totalHpDelta,
      postureDelta: totalPostureDelta,
    },
    {
      id: "posture",
      index: 3,
      stepNumber: 4,
      kind: "posture",
      tag: "Posture",
      stanceId: stance.id,
      stanceName: stance.name,
      heroFlowBefore: exchange.heroFlowBefore,
      heroFlowAfter: exchange.heroFlowAfter,
      heroFlowDelta: totalHeroFlow,
      rivalFocusBefore: exchange.rivalFocusBefore,
      rivalFocusAfter: exchange.rivalFocusAfter,
      rivalFocusDelta: totalRivalFocus,
      hpDelta: totalHpDelta,
      postureDelta: totalPostureDelta,
    },
  ];
  const steps = rawSteps.map((step) => Object.freeze({ ...step, badges: stepNumericBadges(step) }));
  const stepMs = REPLAY_STEP_MS;
  const totalDurationMs = steps.length * stepMs;
  return Object.freeze({
    turn: exchange.turn || 1,
    round: exchange.round || 1,
    stepMs,
    totalDurationMs,
    steps: Object.freeze(steps),
  });
}
