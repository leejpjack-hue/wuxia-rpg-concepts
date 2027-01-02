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

/** Inline SVG action icons for the turn log (#230 / WU-LOG-02). */
export const EXCHANGE_ACTION_ICONS = Object.freeze({
  strike: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M13 2.5 L6.2 9.3 M4.2 7.8 L8.2 11.8 M5.5 10.5 L3 13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  guard: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M8 2 L13 4.2 V8.1 C13 11.1 10.8 13.2 8 14.2 C5.2 13.2 3 11.1 3 8.1 V4.2 Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  technique: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M9.4 1.8 L3.6 9 H7.8 L6.6 14.2 L12.4 7 H8.2 Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  tea: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3 7 H11 V10.2 C11 12.1 9.5 13.4 7 13.4 C4.5 13.4 3 12.1 3 10.2 Z M11 7.8 H12.4 C13.2 7.8 13.7 8.4 13.7 9.1 C13.7 9.8 13.2 10.4 12.4 10.4 H11 M5.6 4.8 C5.6 3.7 6.5 3.6 6.5 2.5 M8.4 4.8 C8.4 3.7 9.3 3.6 9.3 2.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  stunned: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M8 2.2 L9.5 6 L13.5 6.4 L10.4 9 L11.3 13 L8 10.9 L4.7 13 L5.6 9 L2.5 6.4 L6.5 6 Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>',
});

export const EXCHANGE_ACTION_LABELS = Object.freeze({
  strike: "Strike",
  guard: "Guard",
  technique: "Technique",
  tea: "Healing tea",
  stunned: "Stunned",
});

const rivalSvg = (d) => `<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">${d}</svg>`;
export const EXCHANGE_RIVAL_ICONS = Object.freeze({
  replied: rivalSvg('<path d="M3 2.5 L9.8 9.3 M11.8 7.8 L7.8 11.8 M10.5 10.5 L13 13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'),
  guarded: EXCHANGE_ACTION_ICONS.guard,
  mended: rivalSvg('<path d="M8 3 V13 M3 8 H13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  stunned: EXCHANGE_ACTION_ICONS.stunned,
  defeated: rivalSvg('<path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
});
export const EXCHANGE_RIVAL_LABELS = Object.freeze({ replied: "Response", guarded: "Held guard", mended: "Mended", stunned: "Stunned", ambushed: "Reeling", defeated: "Defeated" });
const isHeroDown = (ex) => typeof ex?.heroHpAfter === "number" && trunc(ex.heroHpAfter) <= 0;
const isRivalDown = (ex) => ex?.rivalOutcome === "defeated" || (typeof ex?.rivalHpAfter === "number" && trunc(ex.rivalHpAfter) <= 0);

/** Classify the rival's response in a resolved exchange (#231). */
export function rivalResponseIconKey(ex) {
  if (!ex || typeof ex !== "object" || (!ex.heroCard && !ex.rivalOutcome && !ex.rivalMove)) return null;
  if (isRivalDown(ex)) return "defeated";
  if (ex.rivalOutcome === "guarded" || ex.rivalOutcome === "mended") return ex.rivalOutcome;
  return (ex.rivalOutcome === "stunned" || ex.rivalOutcome === "ambushed" || !ex.rivalMove) ? "stunned" : "replied";
}
const rivalResponseLabel = (ex, k) => (k === "stunned" && ex?.rivalOutcome === "ambushed" ? EXCHANGE_RIVAL_LABELS.ambushed : EXCHANGE_RIVAL_LABELS[k] || EXCHANGE_RIVAL_LABELS.replied);

/** Classify a resolved exchange into its turn-log action icon key (#230). */
export function exchangeActionIconKey(exchange) {
  if (!exchange || typeof exchange !== "object") return null;
  const card = exchange.heroCard || "";
  const action = exchange.heroAction || "";
  if (!card && !action) return null;
  if (card === "Stunned" || action === "stunned") return "stunned";
  if (action === "tea" || card === "Healing tea") return "tea";
  if (action === "guard" || card === "Guard") return "guard";
  if (action === "attack" || card === "Strike") return "strike";
  return "technique";
}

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
 * Shorten an existing exchange line ONLY by removing the repeated leading action
 * name already shown by the row's action icon (#230). Preserves #173 why wording
 * and never strips words from named hero techniques or special arts.
 */
export function formatShortExchangeLine(exchange, outcome = null) {
  const full = formatExchangeLine(exchange, outcome);
  if (!full) return "";
  if (/^(You win:|You lose:|You were stunned\b)/.test(full)) return full;
  const icon = exchangeActionIconKey(exchange);
  const card = exchange?.heroCard || "";
  let prefix = "";
  if (icon === "strike" && full.startsWith("Your Strike ")) prefix = "Your Strike ";
  else if (icon === "guard" && full.startsWith("Your Guard ")) prefix = "Your Guard ";
  else if (icon === "tea" && full.startsWith("Healing tea ")) prefix = "Healing tea ";
  else if (icon === "technique" && card === "Technique" && full.startsWith("Your Technique ")) prefix = "Your Technique ";
  else if (full.startsWith("Your ")) prefix = "Your ";
  if (!prefix) return full;
  const trimmed = full.slice(prefix.length);
  return trimmed ? trimmed[0].toUpperCase() + trimmed.slice(1) : full;
}

/** Compact player-side summary for a grouped round row (#231). */
export function formatPlayerSide(ex, outcome = null) {
  if (!ex || typeof ex !== "object" || !ex.heroCard) return "";
  const rival = ex.rivalName || "the rival", card = ex.heroCard, icon = exchangeActionIconKey(ex);
  const dealt = rivalHpTaken(ex), healed = heroHealed(ex), flow = flowPhrase(ex);
  if (!isHeroDown(ex) && isRivalDown(ex)) return outcome?.won === true && outcome.reason?.trim() ? outcome.reason.trim() : `You win: your ${card} dropped ${rival}.`;
  if (icon === "stunned") return "You were stunned";
  if (icon === "tea") return `Restored ${healed} HP`;
  if (icon === "guard") return `${ex.rivalOutcome === "replied" ? "Blocked" : "Held"} · ${healed > 0 ? `+${healed} HP, ` : ""}${flow} Flow`;
  if (icon === "strike" || card === "Technique") return `Dealt ${dealt} HP, ${flow} Flow`;
  return dealt > 0 ? `${card} · ${dealt} HP, ${flow} Flow` : healed > 0 ? `${card} (+${healed} HP, ${flow} Flow)` : `${card} (${flow} Flow)`;
}

/** Compact rival-side response summary for a grouped round row (#231). */
export function formatRivalSide(ex, outcome = null) {
  if (!ex || typeof ex !== "object" || !ex.heroCard) return "";
  const rival = ex.rivalName || "the rival", move = ex.rivalMove || "", taken = heroHpTaken(ex);
  if (isHeroDown(ex)) return outcome?.won === false && outcome.reason?.trim() ? outcome.reason.trim() : move ? `You lose: ${rival}'s ${move} dropped you.` : "You lose: your opponent dropped you.";
  if (isRivalDown(ex)) return "Defeated";
  if (ex.rivalOutcome === "stunned" || ex.rivalOutcome === "ambushed" || !move) return "Could not reply";
  if (ex.rivalOutcome === "guarded" || ex.rivalOutcome === "mended") return move;
  return taken > 0 ? `${move} · -${taken} HP` : `${move} · 0 HP`;
}

/** Group resolved exchanges into one row per round in exact resolution order (#231). */
export function groupExchangeRounds(exchanges, outcome = null) {
  const valid = Array.isArray(exchanges) ? exchanges.filter((ex) => ex?.heroCard) : [];
  if (!valid.length) return Object.freeze([]);
  const byRound = new Map();
  valid.forEach((ex, i) => {
    const round = Number.isInteger(ex.round) && ex.round > 0 ? ex.round : i + 1;
    const actionIcon = exchangeActionIconKey(ex), rivalIcon = rivalResponseIconKey(ex);
    const out = i === valid.length - 1 ? outcome : null;
    const step = Object.freeze({
      turn: ex.turn || i + 1, round,
      player: Object.freeze({ side: "player", actionIcon, actionLabel: EXCHANGE_ACTION_LABELS[actionIcon], iconSvg: EXCHANGE_ACTION_ICONS[actionIcon], text: formatPlayerSide(ex, out) }),
      rival: Object.freeze({ side: "rival", actionIcon: rivalIcon, actionLabel: rivalResponseLabel(ex, rivalIcon), iconSvg: EXCHANGE_RIVAL_ICONS[rivalIcon], text: formatRivalSide(ex, out) }),
      line: formatExchangeLine(ex, out), shortLine: formatShortExchangeLine(ex, out),
    });
    if (!byRound.has(round)) byRound.set(round, []);
    byRound.get(round).push(step);
  });
  return Object.freeze([...byRound.entries()].map(([round, steps]) => {
    const first = steps[0], last = steps[steps.length - 1];
    const p = Object.freeze({ ...first.player, texts: Object.freeze(steps.map((s) => s.player.text).filter(Boolean)) });
    const r = Object.freeze({ ...last.rival, texts: Object.freeze(steps.map((s) => s.rival.text).filter(Boolean)) });
    return Object.freeze({
      round, turn: last.turn, steps: Object.freeze(steps), player: p, rival: r,
      actionIcon: p.actionIcon, actionLabel: p.actionLabel, iconSvg: p.iconSvg,
      rivalIcon: r.actionIcon, rivalLabel: r.actionLabel, rivalIconSvg: r.iconSvg,
      line: last.line, shortLine: last.shortLine,
    });
  }));
}

/**
 * Compact last-exchange model for the current duel, grouped one row per round (#217 / #230 / #231).
 * Returns null before the first card resolution.
 */
export function buildExchangeLog(duel) {
  if (!duel || typeof duel !== "object") return null;
  const recorded = Array.isArray(duel.exchangeHistory) ? duel.exchangeHistory.filter((ex) => ex?.heroCard) : [];
  const last = duel.lastExchange?.heroCard ? duel.lastExchange : recorded[recorded.length - 1] || null;
  if (!last) return null;
  const rounds = groupExchangeRounds(recorded.length ? recorded : [last], duel.outcome || null);
  const lastIcon = exchangeActionIconKey(last);
  return Object.freeze({
    lastActionIcon: lastIcon, lastActionLabel: EXCHANGE_ACTION_LABELS[lastIcon], lastIconSvg: EXCHANGE_ACTION_ICONS[lastIcon],
    lastLine: formatExchangeLine(last, duel.outcome || null), lastShortLine: formatShortExchangeLine(last, duel.outcome || null),
    lastRound: rounds[rounds.length - 1], rounds, history: rounds,
  });
}
