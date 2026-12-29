/** Pure domain model for Issue #219 (WU-LOADOUT-178): side-by-side pre-duel stance loadout comparison. */
import { HEROES, heroById } from "../content/heroes.js";
import { HERO_TECHNIQUES } from "../content/duels.js";
import { COMBAT_STANCES, STANCE_IDS, specialArtsFor, stanceById } from "../content/special-arts.js";

export const DEFAULT_STANCE_ID = "jade";
export const normalizeStanceId = (id) => (typeof id === "string" && STANCE_IDS.includes(id) ? id : DEFAULT_STANCE_ID);
export const activeStanceId = (session) =>
  normalizeStanceId(session?.g?.duel?.stance || session?.g?.p?.stance || session?.profile?.preferredStance);
export const defaultCandidateStanceId = (currentId) =>
  STANCE_IDS.find((id) => id !== normalizeStanceId(currentId)) || DEFAULT_STANCE_ID;

function resolveHero(heroOrId) {
  if (heroOrId && typeof heroOrId === "object" && heroOrId.id) return heroOrId;
  return (typeof heroOrId === "string" && heroById(heroOrId)) || HEROES[0];
}

/** Plain-language profile of one stance grounded in existing COMBAT_STANCES & hero card data. */
export function stanceProfile(stanceId, heroOrId = null) {
  const stance = stanceById(normalizeStanceId(stanceId));
  const hero = resolveHero(heroOrId);
  const arts = specialArtsFor(hero.id);
  const guardPct = Math.round(Math.max(0, Math.min(0.95, 0.8 + stance.guardBonus)) * 100);
  const offensePct = Math.round(stance.damageMult * 100);
  const flowPerStrike = 12 + (hero.flowBonus || 0) + stance.flowBonus;
  const counterPct = Math.round(stance.counterMult * 100);
  const strikeDamage = Math.round((hero.damage || 16) * (hero.power || 1) * stance.damageMult);
  const guardText = guardPct >= 90 ? "Ironclad · 90% block" : guardPct <= 70 ? "Lighter · 70% block" : "Steady · 80% block";
  const burstText = offensePct > 100 ? "Fast burst · +15% hit, +4 Flow" : offensePct < 100 ? "Measured · -5% hit, +2 Flow" : "Balanced · standard pace";
  const counterText = counterPct > 100 ? "Sharp riposte · +25% counter" : "Standard riposte";

  return Object.freeze({
    id: stance.id, name: stance.name, cn: stance.cn, description: stance.description,
    guardPct, offensePct, flowPerStrike, counterPct, strikeDamage,
    burstName: arts.burst?.name || "Burst", parryName: arts.parry?.name || "Parry",
    techniqueName: hero.skill || HERO_TECHNIQUES[hero.id]?.name || "Technique",
    rows: Object.freeze([
      Object.freeze({ key: "guard", label: "Guard strength", value: guardText, score: guardPct }),
      Object.freeze({ key: "burst", label: "Burst window", value: burstText, score: offensePct }),
      Object.freeze({ key: "counter", label: "Counter focus", value: counterText, score: counterPct }),
    ]),
  });
}

/** Compare current vs candidate stance side-by-side with per-row diff direction and plain-language trade-offs. */
export function compareStanceLoadouts(currentId, candidateId, heroOrId = null) {
  const current = stanceProfile(currentId, heroOrId);
  const candidate = stanceProfile(candidateId, heroOrId);
  const same = current.id === candidate.id;
  const rows = current.rows.map((cur, i) => {
    const cand = candidate.rows[i];
    const direction = cand.score > cur.score ? "higher" : cand.score < cur.score ? "lower" : "same";
    return Object.freeze({ key: cur.key, label: cur.label, currentValue: cur.value, candidateValue: cand.value, differs: cur.value !== cand.value, direction });
  });

  const gains = [], tradeoffs = [];
  if (!same) {
    if (candidate.guardPct > current.guardPct) gains.push("Stronger Guard blocks more incoming damage.");
    else if (candidate.guardPct < current.guardPct) tradeoffs.push("Guard softens and absorbs less incoming damage.");
    if (candidate.offensePct > current.offensePct && candidate.flowPerStrike >= current.flowPerStrike) gains.push("Heavier strikes and faster Flow open burst cards sooner.");
    else if (candidate.offensePct > current.offensePct) gains.push("Heavier strikes push offense harder.");
    else if (candidate.offensePct < current.offensePct) tradeoffs.push("Regular strikes hit slightly softer.");
    if (candidate.counterPct > current.counterPct) gains.push("Heavier Parry ripostes reward reading enemy attacks.");
    else if (candidate.counterPct < current.counterPct) tradeoffs.push("Parry ripostes lose their counter damage bonus.");
  }

  return Object.freeze({
    current, candidate, same, rows: Object.freeze(rows),
    gains: Object.freeze(gains), tradeoffs: Object.freeze(tradeoffs),
    summary: same ? "Same stance selected — pick another stance to compare trade-offs." : gains[0] || candidate.description,
  });
}

export function stanceLoadoutModel(session, { heroId = null, candidateId = null } = {}) {
  const hero = resolveHero(session?.g?.p || heroId || session?.profile?.checkpoint?.heroId);
  const currentId = activeStanceId(session);
  const resolvedCandidate = candidateId && STANCE_IDS.includes(candidateId) ? candidateId : defaultCandidateStanceId(currentId);
  return Object.freeze({
    heroId: hero.id, heroName: hero.name,
    stances: Object.freeze(STANCE_IDS.map((id) => COMBAT_STANCES[id])),
    currentId, candidateId: resolvedCandidate,
    comparison: compareStanceLoadouts(currentId, resolvedCandidate, hero),
  });
}
