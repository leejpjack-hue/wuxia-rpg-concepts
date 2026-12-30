/** Pure domain model for Issue #219 (WU-LOADOUT-178): side-by-side pre-duel stance loadout comparison. */
import { HEROES, heroById } from "../content/heroes.js";
import { HERO_TECHNIQUES } from "../content/duels.js";
import { COMBAT_STANCES, STANCE_IDS, specialArtsFor, stanceById } from "../content/special-arts.js";

export const DEFAULT_STANCE_ID = "jade";

/** Inline SVG icons marking loadout differences and shared metric axes (#236 / WU-LOAD-02). */
export const LOADOUT_DIFF_ICONS = Object.freeze({
  higher: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M8 2.5 L13.5 11.5 H2.5 Z" fill="currentColor"/></svg>',
  lower: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M8 13.5 L13.5 4.5 H2.5 Z" fill="currentColor"/></svg>',
  changed: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M2.5 6 H11.5 M9.5 3.5 L12.5 6 L9.5 8.5 M13.5 10 H4.5 M6.5 7.5 L3.5 10 L6.5 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  same: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3.5 6 H12.5 M3.5 10 H12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
});

export const LOADOUT_METRIC_ICONS = Object.freeze({
  guard: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M8 2 L13 4.2 V8.1 C13 11.1 10.8 13.2 8 14.2 C5.2 13.2 3 11.1 3 8.1 V4.2 Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  burst: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M9.2 1.8 L3.6 9 H7.8 L6.8 14.2 L12.4 7 H8.2 Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  counter: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3 12.5 L12.5 3 M9.5 3 H12.5 V6 M13 12.5 L3.5 3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
});
export const normalizeStanceId = (id) => (typeof id === "string" && STANCE_IDS.includes(id) ? id : DEFAULT_STANCE_ID);
export const activeStanceId = (session) =>
  normalizeStanceId(session?.g?.duel?.stance || session?.g?.p?.stance || session?.profile?.preferredStance);
export const defaultCandidateStanceId = (currentId) =>
  STANCE_IDS.find((id) => id !== normalizeStanceId(currentId)) || DEFAULT_STANCE_ID;
const resolveHero = (h) => (h && typeof h === "object" && h.id ? h : (typeof h === "string" && heroById(h)) || HEROES[0]);

export function stanceProfile(stanceId, heroOrId = null) {
  const stance = stanceById(normalizeStanceId(stanceId)), hero = resolveHero(heroOrId), arts = specialArtsFor(hero.id);
  const guardPct = Math.round(Math.max(0, Math.min(0.95, 0.8 + stance.guardBonus)) * 100);
  const offensePct = Math.round(stance.damageMult * 100), counterPct = Math.round(stance.counterMult * 100);
  const flowPerStrike = 12 + (hero.flowBonus || 0) + stance.flowBonus;
  const strikeDamage = Math.round((hero.damage || 16) * (hero.power || 1) * stance.damageMult);
  const offDelta = offensePct - 100, ctrDelta = counterPct - 100;
  const guardText = guardPct >= 90 ? `Ironclad · ${guardPct}% block` : guardPct <= 70 ? `Lighter · ${guardPct}% block` : `Steady · ${guardPct}% block`;
  const burstText = stance.flowBonus > 0
    ? offDelta > 0 ? `Fast burst · +${stance.flowBonus} Flow, +${offDelta}% hit`
      : offDelta < 0 ? `Faster Flow · +${stance.flowBonus} Flow, ${offDelta}% hit`
        : `Faster Flow · +${stance.flowBonus} Flow`
    : "Balanced · standard pace";
  const counterText = ctrDelta > 0 ? `Sharp riposte · +${ctrDelta}% counter` : "Standard riposte";
  return Object.freeze({
    id: stance.id, name: stance.name, cn: stance.cn, description: stance.description,
    guardPct, offensePct, flowPerStrike, counterPct, strikeDamage,
    burstName: arts.burst?.name || "Burst", parryName: arts.parry?.name || "Parry",
    techniqueName: hero.skill || HERO_TECHNIQUES[hero.id]?.name || "Technique",
    rows: Object.freeze([
      Object.freeze({ key: "guard", label: "Guard strength", value: guardText, score: guardPct }),
      Object.freeze({ key: "burst", label: "Burst window", value: burstText, score: flowPerStrike }),
      Object.freeze({ key: "counter", label: "Counter focus", value: counterText, score: counterPct }),
    ]),
  });
}

export function compareStanceLoadouts(currentId, candidateId, heroOrId = null) {
  const current = stanceProfile(currentId, heroOrId), candidate = stanceProfile(candidateId, heroOrId);
  const same = current.id === candidate.id;
  const rows = current.rows.map((cur, i) => {
    const cand = candidate.rows[i];
    const differs = cur.value !== cand.value;
    const direction = cand.score > cur.score ? "higher" : cand.score < cur.score ? "lower" : "same";
    const iconKey = differs ? (direction === "same" ? "changed" : direction) : "same";
    return Object.freeze({
      key: cur.key, label: cur.label, metricIcon: cur.key,
      currentValue: cur.value, candidateValue: cand.value,
      sharedValue: differs ? null : cur.value,
      differs, direction, iconKey,
    });
  });
  const gains = [], tradeoffs = [];
  if (!same) {
    if (candidate.guardPct > current.guardPct) gains.push("Stronger Guard blocks more incoming damage.");
    else if (candidate.guardPct < current.guardPct) tradeoffs.push("Guard softens and absorbs less incoming damage.");
    const heavier = candidate.offensePct > current.offensePct, softer = candidate.offensePct < current.offensePct;
    const fasterFlow = candidate.flowPerStrike > current.flowPerStrike, slowerFlow = candidate.flowPerStrike < current.flowPerStrike;
    if (heavier && fasterFlow) gains.push("Heavier strikes and faster Flow open burst cards sooner.");
    else {
      if (fasterFlow) gains.push("Faster Flow opens burst cards sooner.");
      if (heavier) gains.push("Heavier strikes push offense harder.");
    }
    if (softer && slowerFlow) tradeoffs.push("Softer strikes and slower Flow delay burst cards.");
    else {
      if (softer) tradeoffs.push("Regular strikes hit slightly softer.");
      if (slowerFlow) tradeoffs.push("Slower Flow buildup on regular strikes.");
    }
    if (candidate.counterPct > current.counterPct) gains.push("Heavier Parry ripostes reward reading enemy attacks.");
    else if (candidate.counterPct < current.counterPct) tradeoffs.push("Parry ripostes lose their counter damage bonus.");
  }
  return Object.freeze({
    current, candidate, same, rows: Object.freeze(rows), gains: Object.freeze(gains), tradeoffs: Object.freeze(tradeoffs),
    sharedKeyCards: Object.freeze({ burstName: current.burstName, parryName: current.parryName }),
    summary: same ? "Same stance selected — pick another stance to compare trade-offs." : gains[0] || candidate.description,
  });
}

export function stanceLoadoutModel(session, { heroId = null, candidateId = null } = {}) {
  const hero = resolveHero(session?.g?.p || heroId || session?.profile?.checkpoint?.heroId);
  const currentId = activeStanceId(session);
  const resolvedCandidate = candidateId && STANCE_IDS.includes(candidateId) ? candidateId : defaultCandidateStanceId(currentId);
  return Object.freeze({
    heroId: hero.id, heroName: hero.name, stances: Object.freeze(STANCE_IDS.map((id) => COMBAT_STANCES[id])),
    currentId, candidateId: resolvedCandidate, comparison: compareStanceLoadouts(currentId, resolvedCandidate, hero),
  });
}
