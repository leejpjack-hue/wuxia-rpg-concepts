import { specialFor } from "../content/expansion.js";

/**
 * Pure catalog of existing Card Mode status effects (#225 / WU-GLYPH-01).
 * No new statuses are invented and no combat behaviour changes.
 */
export const STATUS_GLYPH_IDS = Object.freeze([
  "bleed", "poison", "stun", "siphon", "twin", "mend", "vulnerable", "charged",
]);

const svg = (body) =>
  `<svg viewBox="0 0 16 16" width="13" height="13" class="status-glyph-svg" aria-hidden="true">${body}</svg>`;

export const STATUS_ICON_SVG = Object.freeze({
  bleed: svg('<path d="M8 1.5C5.6 5 3.5 7.4 3.5 10a4.5 4.5 0 0 0 9 0c0-2.6-2.1-5-4.5-8.5Z" fill="currentColor"/>'),
  poison: svg('<path d="M6 2h4v1.5l1 1.5v7.5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5l1-1.5V2Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="7.2" cy="9.5" r="1.2" fill="currentColor"/><circle cx="9.6" cy="11.4" r="0.9" fill="currentColor"/>'),
  stun: svg('<path d="M8 1.5 9.6 6 14.5 8 9.6 10 8 14.5 6.4 10 1.5 8 6.4 6Z" fill="currentColor"/>'),
  siphon: svg('<path d="M12.5 5.2A5 5 0 1 0 13 8.5M12.5 2.5v3h-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="8" r="1.5" fill="currentColor"/>'),
  twin: svg('<path d="M3 13 12.5 3.5M10 3.5h2.5V6M13 13 3.5 3.5M6 3.5H3.5V6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>'),
  mend: svg('<path d="M6.5 2.5h3v4h4v3h-4v4h-3v-4h-4v-3h4v-4Z" fill="currentColor"/>'),
  vulnerable: svg('<path d="M8 2 13 4v4c0 3-2.1 5.2-5 6-2.9-.8-5-3-5-6V4l5-2Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8.5 5 7 8h2l-1.5 3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  charged: svg('<path d="M9 1.5 3.5 9H8l-1 5.5L12.5 7H8l1-5.5Z" fill="currentColor"/>'),
});

const spec = (id, label, hasDuration, description) =>
  Object.freeze({ id, iconId: id, label, hasDuration, tone: id, description });

export const STATUS_GLYPHS = Object.freeze({
  bleed: spec("bleed", "Bleed", true, "Bleed: 3 damage over 2 turns. Bleed ignores guard."),
  poison: spec("poison", "Poison", true, "Poison: 3 damage over 3 turns. Tea clears it."),
  stun: spec("stun", "Stun", false, "You lose your next turn — the rival strikes freely."),
  siphon: spec("siphon", "Siphon", false, "Siphons Flow from your gauge."),
  twin: spec("twin", "Twin", false, "Two rapid hits. Guard blunts each one."),
  mend: spec("mend", "Mend", false, "The rival chants and mends 12 health, washing away bleed and poison."),
  vulnerable: spec("vulnerable", "Vulnerable", true, "Vulnerable: +35% damage taken for 2 turns."),
  charged: spec("charged", "Charged", false, "Charged: +45% damage on your next Strike."),
});

const makeGlyph = (id, description, turns = null) => {
  const s = STATUS_GLYPHS[id];
  if (!s) return null;
  const cleanTurns = s.hasDuration && Number.isFinite(turns) && turns > 0 ? Math.trunc(turns) : null;
  return Object.freeze({
    id: s.id, iconId: s.iconId, label: s.label, description: description || s.description,
    turns: cleanTurns, hasDuration: s.hasDuration, tone: s.tone,
  });
};

const turnUnit = (t) => (t === 1 ? "1 turn" : `${t} turns`);

/** Pure projection of active combatant statuses + telegraphed rival status intents. */
export function combatantStatusGlyphs({ side = "hero", status = null, charged = 0, intent = null, enemy = null } = {}) {
  const out = [];
  if (status?.bleed?.turns > 0) {
    const t = Math.trunc(status.bleed.turns);
    out.push(makeGlyph("bleed", `Bleed: ${Number(status.bleed.amount) || 3} damage over ${turnUnit(t)}. Bleed ignores guard.`, t));
  }
  if (status?.poison?.turns > 0) {
    const t = Math.trunc(status.poison.turns);
    out.push(makeGlyph("poison", `Poison: ${Number(status.poison.amount) || 3} damage over ${turnUnit(t)}. Tea clears it.`, t));
  }
  if (side === "hero") {
    if (status?.stunned) out.push(makeGlyph("stun", "You lose your next turn — the rival strikes freely."));
    if (Number(charged) > 1) out.push(makeGlyph("charged", `Charged: +${Math.round((Number(charged) - 1) * 100)}% damage on your next Strike.`));
    return Object.freeze(out);
  }
  if (status?.vulnerable?.turns > 0) {
    const t = Math.trunc(status.vulnerable.turns);
    out.push(makeGlyph("vulnerable", `Vulnerable: +${Math.round((status.vulnerable.bonus || 0.35) * 100)}% damage taken for ${turnUnit(t)}.`, t));
  }
  if (intent) {
    const sp = intent.special && enemy?.kind ? specialFor(enemy.kind) : null;
    if (intent.kind === "drain" || (intent.special && sp?.drain)) {
      out.push(makeGlyph("siphon", intent.description || (sp?.drain ? `Siphons ${sp.drain} of your Flow.` : "Siphons Flow from your gauge.")));
    }
    if (intent.kind === "double" || (intent.special && (sp?.hits || intent.hits || 1) > 1)) {
      out.push(makeGlyph("twin", intent.description || "Two rapid hits. Guard blunts each one."));
    }
    if (intent.kind === "mend" || (intent.special && sp?.mend)) {
      out.push(makeGlyph("mend", intent.description || `The rival chants and mends ${sp?.mend || 12} health, washing away bleed and poison.`));
    }
  }
  return Object.freeze(out);
}

/**
 * Small numeric duration badge text for a status glyph (#226 / WU-GLYPH-02).
 * Returns the remaining turns as a string for duration-based statuses, or null otherwise.
 */
export function statusDurationBadge(glyph) {
  if (!glyph?.hasDuration) return null;
  if (!Number.isInteger(glyph.turns) || glyph.turns <= 0) return null;
  return String(glyph.turns);
}

/** Short visual motion duration (ms) for status apply/cleanse icons (#227 / WU-GLYPH-03). */
export const STATUS_MOTION_MS = 240;

/**
 * Pure diff between previous and next combatant status glyphs (#227 / WU-GLYPH-03).
 * Returns newly applied ids ("entered"), removed/cleansed glyph objects ("exited"),
 * and continuing ids ("persisted") without mutating either input list.
 */
export function diffStatusGlyphs(prevGlyphs = [], nextGlyphs = []) {
  const prev = Array.isArray(prevGlyphs) ? prevGlyphs : [];
  const next = Array.isArray(nextGlyphs) ? nextGlyphs : [];
  const prevIds = new Set(prev.map((g) => g.id));
  const nextIds = new Set(next.map((g) => g.id));
  return Object.freeze({
    entered: Object.freeze(next.filter((g) => !prevIds.has(g.id)).map((g) => g.id)),
    exited: Object.freeze(prev.filter((g) => !nextIds.has(g.id))),
    persisted: Object.freeze(next.filter((g) => prevIds.has(g.id)).map((g) => g.id)),
  });
}
