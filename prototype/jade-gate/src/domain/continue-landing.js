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

export const CONTINUE_CARD_ICONS = Object.freeze({
  location:
    '<svg viewBox="0 0 16 16" width="18" height="18" class="continue-item-svg" aria-hidden="true">' +
    '<path d="M8 1.5a4.5 4.5 0 0 0-4.5 4.5c0 3.2 4.5 8.5 4.5 8.5s4.5-5.3 4.5-8.5A4.5 4.5 0 0 0 8 1.5Zm0 6.2a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4Z" fill="currentColor"/></svg>',
  result:
    '<svg viewBox="0 0 16 16" width="18" height="18" class="continue-item-svg" aria-hidden="true">' +
    '<path d="M3.5 2.5h9v1.5h-9V2.5Zm1 2.5h7v2.8a3.5 3.5 0 0 1-7 0V5Zm2 6.5h3v1.2h1.5V14H5v-1.3h1.5v-1.2Z" fill="currentColor"/></svg>',
  next:
    '<svg viewBox="0 0 16 16" width="18" height="18" class="continue-item-svg" aria-hidden="true">' +
    '<path d="M2.5 8h9.2M8.2 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
});

/** Build the three icon-led items from a continue landing card model. */
export function continueLandingItems(card) {
  if (!card) return [];
  if (Array.isArray(card.items) && card.items.length === 3) return card.items;
  return Object.freeze([
    Object.freeze({ id: "location", iconId: "location", label: "Location", value: card.place, line: card.placeLine }),
    Object.freeze({ id: "result", iconId: "result", label: "Last result", value: card.lastCompleted, line: card.lastLine }),
    Object.freeze({ id: "next", iconId: "next", label: "Next step", value: card.nextStep, line: card.nextLine }),
  ]);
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
  const placeLine = `Place: ${place}`;
  const lastLine = `Last completed encounter: ${lastCompleted}`;
  const nextLine = `Next already-unlocked step: ${nextStep}`;

  return {
    heading: "Here's where you are",
    place,
    lastCompleted,
    nextStep,
    placeLine,
    lastLine,
    nextLine,
    items: continueLandingItems({ place, lastCompleted, nextStep, placeLine, lastLine, nextLine }),
    dismissLabel: "Continue",
  };
}
