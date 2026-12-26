import { specialFor } from "../content/expansion.js";

/**
 * Pure catalog of existing Card Mode status effects (#225 / WU-GLYPH-01).
 * No new statuses are invented and no combat behaviour changes.
 * Each status carries one distinct inline SVG icon and a strictly one-word label,
 * with its full existing description shown on tap or keyboard focus.
 */
export const STATUS_GLYPH_IDS = Object.freeze([
  "bleed",
  "poison",
  "stun",
  "siphon",
  "twin",
  "mend",
  "vulnerable",
  "charged",
]);

export const STATUS_ICON_SVG = Object.freeze({
  bleed:
    '<svg viewBox="0 0 16 16" width="13" height="13" class="status-glyph-svg" aria-hidden="true">' +
    '<path d="M8 1.5C5.6 5 3.5 7.4 3.5 10a4.5 4.5 0 0 0 9 0c0-2.6-2.1-5-4.5-8.5Z" fill="currentColor"/>' +
    "</svg>",
  poison:
    '<svg viewBox="0 0 16 16" width="13" height="13" class="status-glyph-svg" aria-hidden="true">' +
    '<path d="M6 2h4v1.5l1 1.5v7.5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5l1-1.5V2Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
    '<circle cx="7.2" cy="9.5" r="1.2" fill="currentColor"/><circle cx="9.6" cy="11.4" r="0.9" fill="currentColor"/>' +
    "</svg>",
  stun:
    '<svg viewBox="0 0 16 16" width="13" height="13" class="status-glyph-svg" aria-hidden="true">' +
    '<path d="M8 1.5 9.6 6 14.5 8 9.6 10 8 14.5 6.4 10 1.5 8 6.4 6Z" fill="currentColor"/>' +
    "</svg>",
  siphon:
    '<svg viewBox="0 0 16 16" width="13" height="13" class="status-glyph-svg" aria-hidden="true">' +
    '<path d="M12.5 5.2A5 5 0 1 0 13 8.5M12.5 2.5v3h-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<circle cx="8" cy="8" r="1.5" fill="currentColor"/>' +
    "</svg>",
  twin:
    '<svg viewBox="0 0 16 16" width="13" height="13" class="status-glyph-svg" aria-hidden="true">' +
    '<path d="M3 13 12.5 3.5M10 3.5h2.5V6M13 13 3.5 3.5M6 3.5H3.5V6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    "</svg>",
  mend:
    '<svg viewBox="0 0 16 16" width="13" height="13" class="status-glyph-svg" aria-hidden="true">' +
    '<path d="M6.5 2.5h3v4h4v3h-4v4h-3v-4h-4v-3h4v-4Z" fill="currentColor"/>' +
    "</svg>",
  vulnerable:
    '<svg viewBox="0 0 16 16" width="13" height="13" class="status-glyph-svg" aria-hidden="true">' +
    '<path d="M8 2 13 4v4c0 3-2.1 5.2-5 6-2.9-.8-5-3-5-6V4l5-2Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
    '<path d="M8.5 5 7 8h2l-1.5 3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>' +
    "</svg>",
  charged:
    '<svg viewBox="0 0 16 16" width="13" height="13" class="status-glyph-svg" aria-hidden="true">' +
    '<path d="M9 1.5 3.5 9H8l-1 5.5L12.5 7H8l1-5.5Z" fill="currentColor"/>' +
    "</svg>",
});

export const STATUS_GLYPHS = Object.freeze({
  bleed: Object.freeze({
    id: "bleed",
    iconId: "bleed",
    label: "Bleed",
    hasDuration: true,
    tone: "bleed",
    description: "Bleed: 3 damage over 2 turns. Bleed ignores guard.",
  }),
  poison: Object.freeze({
    id: "poison",
    iconId: "poison",
    label: "Poison",
    hasDuration: true,
    tone: "poison",
    description: "Poison: 3 damage over 3 turns. Tea clears it.",
  }),
  stun: Object.freeze({
    id: "stun",
    iconId: "stun",
    label: "Stun",
    hasDuration: false,
    tone: "stun",
    description: "You lose your next turn — the rival strikes freely.",
  }),
  siphon: Object.freeze({
    id: "siphon",
    iconId: "siphon",
    label: "Siphon",
    hasDuration: false,
    tone: "siphon",
    description: "Siphons Flow from your gauge.",
  }),
  twin: Object.freeze({
    id: "twin",
    iconId: "twin",
    label: "Twin",
    hasDuration: false,
    tone: "twin",
    description: "Two rapid hits. Guard blunts each one.",
  }),
  mend: Object.freeze({
    id: "mend",
    iconId: "mend",
    label: "Mend",
    hasDuration: false,
    tone: "mend",
    description: "The rival chants and mends 12 health, washing away bleed and poison.",
  }),
  vulnerable: Object.freeze({
    id: "vulnerable",
    iconId: "vulnerable",
    label: "Vulnerable",
    hasDuration: true,
    tone: "vulnerable",
    description: "Vulnerable: +35% damage taken for 2 turns.",
  }),
  charged: Object.freeze({
    id: "charged",
    iconId: "charged",
    label: "Charged",
    hasDuration: false,
    tone: "charged",
    description: "Charged: +45% damage on your next Strike.",
  }),
});

function makeGlyph(id, description, turns = null) {
  const spec = STATUS_GLYPHS[id];
  if (!spec) return null;
  const cleanTurns = spec.hasDuration && Number.isFinite(turns) && turns > 0 ? Math.trunc(turns) : null;
  return Object.freeze({
    id: spec.id,
    iconId: spec.iconId,
    label: spec.label,
    description: description || spec.description,
    turns: cleanTurns,
    hasDuration: spec.hasDuration,
    tone: spec.tone,
  });
}

function turnUnit(turns) {
  return turns === 1 ? "1 turn" : `${turns} turns`;
}

/**
 * Pure derivation of active status glyphs for a combatant ("hero" or "enemy").
 * Reads existing duel status state + rival intent specs without mutating anything.
 */
export function combatantStatusGlyphs({ side = "hero", status = null, charged = 0, intent = null, enemy = null } = {}) {
  const out = [];
  if (status?.bleed && status.bleed.turns > 0) {
    const amount = Number(status.bleed.amount) || 3;
    const turns = Math.trunc(status.bleed.turns);
    out.push(
      makeGlyph("bleed", `Bleed: ${amount} damage over ${turnUnit(turns)}. Bleed ignores guard.`, turns),
    );
  }
  if (status?.poison && status.poison.turns > 0) {
    const amount = Number(status.poison.amount) || 3;
    const turns = Math.trunc(status.poison.turns);
    out.push(
      makeGlyph("poison", `Poison: ${amount} damage over ${turnUnit(turns)}. Tea clears it.`, turns),
    );
  }
  if (side === "hero") {
    if (status?.stunned) {
      out.push(makeGlyph("stun", "You lose your next turn — the rival strikes freely."));
    }
    if (Number(charged) > 1) {
      const pct = Math.round((Number(charged) - 1) * 100);
      out.push(makeGlyph("charged", `Charged: +${pct}% damage on your next Strike.`));
    }
    return Object.freeze(out);
  }

  if (status?.vulnerable && status.vulnerable.turns > 0) {
    const pct = Math.round((status.vulnerable.bonus || 0.35) * 100);
    const turns = Math.trunc(status.vulnerable.turns);
    out.push(
      makeGlyph("vulnerable", `Vulnerable: +${pct}% damage taken for ${turnUnit(turns)}.`, turns),
    );
  }

  if (intent) {
    const special = intent.special && enemy?.kind ? specialFor(enemy.kind) : null;
    if (intent.kind === "drain" || (intent.special && special?.drain)) {
      const fallback = special?.drain
        ? `Siphons ${special.drain} of your Flow.`
        : "Siphons Flow from your gauge.";
      out.push(makeGlyph("siphon", intent.description || fallback));
    }
    if (intent.kind === "double" || (intent.special && (special?.hits || intent.hits || 1) > 1)) {
      out.push(makeGlyph("twin", intent.description || "Two rapid hits. Guard blunts each one."));
    }
    if (intent.kind === "mend" || (intent.special && special?.mend)) {
      const mendAmt = special?.mend || 12;
      const fallback = `The rival chants and mends ${mendAmt} health, washing away bleed and poison.`;
      out.push(makeGlyph("mend", intent.description || fallback));
    }
  }

  return Object.freeze(out);
}
