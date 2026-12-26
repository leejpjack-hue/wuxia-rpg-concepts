/**
 * Pure read-only exchange replay model for Issue #222 (WU-REPLAY-01):
 * "Replay control plays the last exchange as a short motion strip."
 *
 * Converts the frozen `g.duel.lastExchange` snapshot recorded by `card-combat.js`
 * into a 4-step motion strip (card -> rival response -> HP delta -> posture/Flow
 * delta) lasting strictly under 3 seconds and never mutating duel state.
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

function responseLabelFor(exchange) {
  if (exchange.rivalOutcome === "defeated") return "Defeated";
  if (exchange.rivalOutcome === "stunned") return "Stunned";
  if (exchange.rivalOutcome === "ambushed") return "Reeling";
  if (exchange.rivalOutcome === "guarded") return exchange.rivalMove || "Held guard";
  if (exchange.rivalOutcome === "mended") return exchange.rivalMove || "Mended";
  return exchange.rivalMove || "Strike";
}

/**
 * Build a pure, immutable 4-step motion strip model from a recorded exchange.
 * Returns null if no resolved exchange exists yet.
 */
export function buildExchangeReplay(exchange) {
  if (!exchange || typeof exchange !== "object" || !exchange.heroCard) return null;
  const stance = stanceById(exchange.stance || "jade");
  const steps = [
    Object.freeze({
      id: "card",
      index: 0,
      kind: "card",
      tag: "Card",
      label: exchange.heroCard,
      stanceId: stance.id,
      stanceName: stance.name,
    }),
    Object.freeze({
      id: "response",
      index: 1,
      kind: "response",
      tag: "Response",
      label: responseLabelFor(exchange),
      outcome: exchange.rivalOutcome || "replied",
      rivalName: exchange.rivalName || "Rival",
    }),
    Object.freeze({
      id: "hp",
      index: 2,
      kind: "hp",
      tag: "HP",
      heroBefore: exchange.heroHpBefore,
      heroAfter: exchange.heroHpAfter,
      heroDelta: exchange.heroHpDelta,
      rivalBefore: exchange.rivalHpBefore,
      rivalAfter: exchange.rivalHpAfter,
      rivalDelta: exchange.rivalHpDelta,
    }),
    Object.freeze({
      id: "posture",
      index: 3,
      kind: "posture",
      tag: "Posture",
      stanceId: stance.id,
      stanceName: stance.name,
      heroFlowBefore: exchange.heroFlowBefore,
      heroFlowAfter: exchange.heroFlowAfter,
      heroFlowDelta: exchange.heroFlowDelta,
      rivalFocusBefore: exchange.rivalFocusBefore,
      rivalFocusAfter: exchange.rivalFocusAfter,
      rivalFocusDelta: exchange.rivalFocusDelta,
    }),
  ];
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
