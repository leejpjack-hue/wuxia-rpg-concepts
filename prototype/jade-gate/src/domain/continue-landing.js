/**
 * Pure domain model for Issue #172:
 * "Continue from the last encounter lands on a readable here's-where-you-are card."
 *
 * Names the restored place, the last completed encounter, and the next
 * already-unlocked step. Never unlocks an Act, never invents destinations,
 * never adds party verbs, and never restores a mid-turn snapshot.
 */

function lastCompletedTitle(session) {
  const act = session.act;
  const g = session.g;
  if (!act || !g) return "None yet";

  if (g.openField) {
    let last = null;
    for (const encounter of act.encounters) {
      if (session.openAreaCleared?.(encounter.id)) last = encounter;
    }
    if (last) return last.title;
    if (["upgrade", "map", "waystation"].includes(session.mode) || g.encounterDone) {
      return session.encounter?.title || "None yet";
    }
    return "None yet";
  }

  const idx = g.encounterIndex || 0;
  const stage = session.profile?.checkpoint?.stage;
  const completedCurrent =
    ["upgrade", "waystation", "map"].includes(session.mode) ||
    (typeof stage === "string" && stage.endsWith("-fall"));
  if (completedCurrent) return act.encounters[idx]?.title || "None yet";
  if (idx > 0) return act.encounters[idx - 1]?.title || "None yet";
  return "None yet";
}

function nextUnlockedStep(session) {
  const mode = session.mode;
  const encounter = session.encounter;
  if (mode === "dialogue") return "Continue the story";
  if (mode === "upgrade") return "Choose a discipline";
  if (mode === "waystation") return "Rest at the Tea House";
  if (mode === "map") {
    if (session.g?.map?.pendingCurios?.length || session.g?.map?.judgement) {
      return "Finish the wayside offer";
    }
    return "Choose the next path";
  }
  if (encounter?.title) return `Walk the pass for ${encounter.title}`;
  return `Continue along ${session.act?.name || "the pass"}`;
}

function placeName(session) {
  if (session.mode === "waystation") return "The Tea House";
  return session.act?.name || "The pass";
}

/**
 * Build the short continue landing summary for the restored campaign scene.
 * Returns null when there is no active restored run to describe.
 */
export function continueLandingCard(session) {
  if (!session?.g || !session.act || session.mode === "menu") return null;
  if (session.g.runMode && session.g.runMode !== "campaign") return null;

  const place = placeName(session);
  const lastCompleted = lastCompletedTitle(session);
  const nextStep = nextUnlockedStep(session);

  return {
    heading: "Here's where you are",
    place,
    lastCompleted,
    nextStep,
    placeLine: `Place: ${place}`,
    lastLine: `Last completed encounter: ${lastCompleted}`,
    nextLine: `Next already-unlocked step: ${nextStep}`,
    dismissLabel: "Continue",
  };
}
