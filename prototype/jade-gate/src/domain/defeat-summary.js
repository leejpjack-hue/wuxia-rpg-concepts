/**
 * Pure read-only defeat summary model for Issue #173:
 * "A later-encounter loss uses the same plain-language 'why' as the first duel."
 *
 * Supplies the exact same one-sentence plain-language defeat reason as the first
 * duel ("You lose: ..."), plus a clear encounter-boundary next step that never
 * invents a new act or adds a #74 assist/tag-in mechanic.
 */

export const FALLBACK_DEFEAT_REASON = "You lose: your opponent dropped you.";

/**
 * Resolve the one-sentence plain-language defeat reason for the current loss.
 * Ignores any stale win outcome from an earlier duel in the same run.
 */
export function defeatReasonFor(session) {
  const g = session?.g;
  if (!g) return FALLBACK_DEFEAT_REASON;
  const outcome = g.duel?.outcome;
  if (outcome && outcome.won === false && typeof outcome.reason === "string" && outcome.reason.trim()) {
    return outcome.reason.trim();
  }
  if (typeof g.defeatReason === "string" && g.defeatReason.trim()) {
    return g.defeatReason.trim();
  }
  return FALLBACK_DEFEAT_REASON;
}

/**
 * Build the plain-language defeat summary for any defeat (first duel or later encounter).
 * Never mutates session/profile state, never unlocks acts, never adds assist controls.
 */
export function defeatSummaryModel(session) {
  const g = session?.g;
  if (!g) return null;

  const canRetryFirst = !!session.canRetryFirstDuel?.();
  const canRetryBoundary = !canRetryFirst && !!session.canRetryEncounterBoundary?.();
  const nextAction = canRetryFirst
    ? "retry-first"
    : canRetryBoundary
      ? "retry-encounter"
      : "restart-act";

  const nextStep = canRetryFirst
    ? "Retry restarts this first duel from the start — no new act is unlocked."
    : canRetryBoundary
      ? "Retry returns to the start of this encounter — no new act is unlocked."
      : "Walk the path again restarts at the start of the pass — no new act is unlocked.";

  const outcome = g.duel?.outcome;
  const opponent = outcome && outcome.won === false ? outcome.opponent || null : null;

  return {
    reason: defeatReasonFor(session),
    opponent,
    place: session.act?.name || "The pass",
    encounterTitle: session.encounter?.title || null,
    nextAction,
    nextStep,
  };
}
