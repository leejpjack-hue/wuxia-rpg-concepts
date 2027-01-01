/**
 * Pure read-only last-exchange log for Issue #217 (WU-CARD-176):
 * "During a Card Mode duel, a compact 1-line exchange log shows what just
 * happened on the last turn."
 *
 * Formats the frozen `g.duel.lastExchange` snapshot (and the current duel's
 * `exchangeHistory`) in the same plain-language vocabulary as the win/loss
 * "why" sentences (#173). Never mutates combat state.
 */
import { formatSignedDelta } from "./exchange-replay.js";

function trunc(value) {
  return Math.trunc(Number(value) || 0);
}

function heroHpTaken(exchange) {
  const reply = exchange?.replyDeltas?.heroHpDelta;
  if (typeof reply === "number") return Math.max(0, -trunc(reply));
  return Math.max(0, -trunc(exchange?.heroHpDelta));
}

function rivalHpTaken(exchange) {
  return Math.max(0, -trunc(exchange?.rivalHpDelta));
}

function heroHealed(exchange) {
  const cardHeal = exchange?.cardDeltas?.heroHpDelta;
  if (typeof cardHeal === "number" && cardHeal > 0) return trunc(cardHeal);
  return Math.max(0, trunc(exchange?.heroHpDelta));
}

function flowPhrase(exchange) {
  return formatSignedDelta(exchange?.heroFlowDelta);
}

/**
 * One plain-language sentence for a resolved Card Mode exchange.
 * Lethal finishes reuse the #173 win/loss "why" wording when the duel sealed it.
 */
export function formatExchangeLine(exchange, outcome = null) {
  if (!exchange || typeof exchange !== "object" || !exchange.heroCard) return "";
  const rival = exchange.rivalName || "the rival";
  const card = exchange.heroCard;
  const move = exchange.rivalMove || "";
  const taken = heroHpTaken(exchange);
  const dealt = rivalHpTaken(exchange);
  const flow = flowPhrase(exchange);
  const heroDown = trunc(exchange.heroHpAfter) <= 0;
  const rivalDown = exchange.rivalOutcome === "defeated" || trunc(exchange.rivalHpAfter) <= 0;

  if (heroDown) {
    if (outcome && outcome.won === false && typeof outcome.reason === "string" && outcome.reason.trim()) {
      return outcome.reason.trim();
    }
    if (move) return `You lose: ${rival}'s ${move} dropped you.`;
    return "You lose: your opponent dropped you.";
  }
  if (rivalDown) {
    if (outcome && outcome.won === true && typeof outcome.reason === "string" && outcome.reason.trim()) {
      return outcome.reason.trim();
    }
    return `You win: your ${card} dropped ${rival}.`;
  }

  if (card === "Stunned") {
    if (move) return `You were stunned — ${rival}'s ${move} hit you for ${taken} HP, ${flow} Flow.`;
    return `You were stunned — ${rival} could not reply, ${flow} Flow.`;
  }

  if (card === "Healing tea" || exchange.heroAction === "tea") {
    const healed = heroHealed(exchange);
    if (exchange.rivalOutcome === "stunned" || exchange.rivalOutcome === "ambushed" || !move) {
      return `Healing tea restored ${healed} HP — ${rival} could not reply.`;
    }
    if (exchange.rivalOutcome === "guarded") {
      return `Healing tea restored ${healed} HP — ${rival} held guard.`;
    }
    if (exchange.rivalOutcome === "mended") {
      return `Healing tea restored ${healed} HP — ${rival} mended.`;
    }
    return `Healing tea restored ${healed} HP — ${rival}'s ${move} hit you for ${taken} HP.`;
  }

  if (exchange.heroAction === "guard" || card === "Guard") {
    if (exchange.rivalOutcome === "guarded" && move) {
      return `Your Guard met ${rival}'s ${move} — took ${taken} HP, ${flow} Flow.`;
    }
    if (exchange.rivalOutcome === "stunned" || exchange.rivalOutcome === "ambushed" || !move) {
      return `Your Guard held — ${rival} could not reply, ${flow} Flow.`;
    }
    if (exchange.rivalOutcome === "mended") {
      return `Your Guard held — ${rival} mended, took ${taken} HP, ${flow} Flow.`;
    }
    return `Your Guard blocked ${rival}'s ${move} — took ${taken} HP, ${flow} Flow.`;
  }

  if (exchange.rivalOutcome === "stunned" || exchange.rivalOutcome === "ambushed" || !move) {
    return `Your ${card} hit ${rival} — they took ${dealt} HP and could not reply, ${flow} Flow.`;
  }
  if (exchange.rivalOutcome === "guarded") {
    return `Your ${card} hit ${rival}'s ${move} — they took ${dealt} HP, ${flow} Flow.`;
  }
  if (exchange.rivalOutcome === "mended") {
    return `Your ${card} hit ${rival} — they took ${dealt} HP and mended, ${flow} Flow.`;
  }
  return `Your ${card} hit ${rival} — they took ${dealt} HP; you took ${taken} HP, ${flow} Flow.`;
}

/**
 * Compact last-exchange model for the current duel.
 * Returns null before the first card resolution.
 */
export function buildExchangeLog(duel) {
  if (!duel || typeof duel !== "object") return null;
  const recorded = Array.isArray(duel.exchangeHistory) ? duel.exchangeHistory.filter((ex) => ex?.heroCard) : [];
  const last = duel.lastExchange?.heroCard ? duel.lastExchange : recorded[recorded.length - 1] || null;
  if (!last) return null;
  const historySource = recorded.length ? recorded : [last];
  const outcome = duel.outcome || null;
  const history = historySource.map((exchange, index) => Object.freeze({
    turn: exchange.turn || index + 1,
    line: formatExchangeLine(exchange, index === historySource.length - 1 ? outcome : null),
  }));
  return Object.freeze({
    lastLine: formatExchangeLine(last, outcome),
    history: Object.freeze(history),
  });
}
