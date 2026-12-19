/**
 * Pure domain resolver for Issue #168:
 * "After winning the first duel, the next place to go is obvious."
 *
 * Points strictly to already-unlocked, already-shipped destinations (the pass
 * & nearest rival, discipline choice, wayside offer, or the Act's Tea House).
 * Never unlocks an Act, never invents new destinations, never adds party verbs.
 */
import { DUEL_ENEMIES, isNamedRivalKind } from "../content/duels.js";

function compassDirection(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.hypot(dx, dy) <= 64) return "nearby";
  return Math.abs(dx) >= Math.abs(dy)
    ? (dx < 0 ? "west" : "east")
    : (dy < 0 ? "north" : "south");
}

function nearestRival(player, candidates, preferredArea = null) {
  if (!candidates.length) return null;
  const pickClosest = (list) => {
    let best = null;
    let bestDist = Infinity;
    for (const rival of list) {
      const dist = Math.hypot(rival.x - player.x, rival.y - player.y);
      if (dist < bestDist) {
        best = rival;
        bestDist = dist;
      }
    }
    return best;
  };
  const melee = candidates.filter((r) => !r.ranged);
  const inArea = preferredArea
    ? melee.filter((r) => r.area === preferredArea)
    : [];
  if (inArea.length) return pickClosest(inArea);
  if (melee.length) return pickClosest(melee);
  return pickClosest(candidates);
}

function predictOpenFieldOutcome(session, contacted, remaining) {
  const g = session.g;
  const area = contacted.area;
  const encounterId = g.openField.areaOf?.[area] ?? area;
  const encounter = session.act?.encounters.find((item) => item.id === encounterId);
  const leader = DUEL_ENEMIES[contacted.kind]?.boss || isNamedRivalKind(contacted.kind);
  const areaAlreadyCleared = g.openField.cleared.includes(area);

  let areaClears = false;
  if (!areaAlreadyCleared) {
    if (leader) {
      const namedLeft = remaining.some(
        (r) => r.area === area && (isNamedRivalKind(r.kind) || DUEL_ENEMIES[r.kind]?.boss),
      );
      areaClears = !namedLeft;
    } else if (area) {
      const coreLeft = remaining.some((r) => r.area === area && r.core !== false);
      areaClears = !coreLeft;
    }
  }
  if (!areaClears) return "pass";
  if (encounter?.bossId) return g.runMode === "campaign" ? "tea-house" : "victory";

  const nextCleared = new Set(g.openField.cleared);
  nextCleared.add(area);
  if (String(area).includes("#") && !nextCleared.has(encounterId)) {
    const rankCamp = remaining.filter((r) => r.area === encounterId);
    if (
      rankCamp.length &&
      !rankCamp.some((r) => isNamedRivalKind(r.kind) || DUEL_ENEMIES[r.kind]?.boss)
    ) {
      nextCleared.add(encounterId);
    }
  }
  const units = g.openField.units?.[encounterId] || [area];
  const encounterDone = units.every((unit) => nextCleared.has(unit));
  if (!encounterDone) return "pass";
  return encounter?.elite ? "wayside-offer" : "discipline";
}

function predictNextKind(session, contacted, remaining) {
  const g = session.g;
  if (g.openField && contacted) {
    return predictOpenFieldOutcome(session, contacted, remaining);
  }
  if (remaining.length > 0) return "pass";
  if (g.runMode === "wander") return "pass";
  if (g.map?.current?.startsWith("elite:")) return "wayside-offer";
  if (g.encounterIndex === (session.act?.encounters?.length || 1) - 1) {
    return g.runMode === "campaign" ? "tea-house" : "victory";
  }
  return "discipline";
}

/**
 * Compute the plain-language next destination after winning the first duel.
 * Works both on the first-duel win card (`duel.resultHold === "win"`) and
 * back on the pass (`mode === "exploring" && g.firstWinGuide`).
 */
export function firstDuelWinNextStep(session) {
  const g = session?.g;
  const roam = g?.roam;
  const act = session?.act;
  if (!g || !roam || !act) return null;

  const holdingWin = session.mode === "playing" && g.duel?.resultHold === "win" && g.duel?.result?.won === true;
  const guidingPass = session.mode === "exploring" && !!g.firstWinGuide;
  if (!holdingWin && !guidingPass) return null;

  const contacted = holdingWin ? roam.field[roam.contact] || null : null;
  const rawRemaining = holdingWin
    ? roam.field.filter((_, idx) => idx !== roam.contact)
    : roam.field;
  // In openField, defeating a named legend routes their area's non-legend retinue.
  const leaderFell = !!(
    holdingWin &&
    g.openField &&
    contacted &&
    (DUEL_ENEMIES[contacted.kind]?.boss || isNamedRivalKind(contacted.kind))
  );
  const remaining = leaderFell
    ? rawRemaining.filter(
        (r) =>
          r.area !== contacted.area ||
          isNamedRivalKind(r.kind) ||
          DUEL_ENEMIES[r.kind]?.boss,
      )
    : rawRemaining;

  const kind = holdingWin ? predictNextKind(session, contacted, rawRemaining) : "pass";

  if (kind === "tea-house") {
    return {
      kind,
      heading: "The Tea House",
      line: "Next: continue to the Tea House to rest and spend Renown.",
      passLine: null,
      goalLine: null,
      actionLabel: "Continue to the Tea House",
      targetName: null,
      direction: null,
      showRouteMap: false,
    };
  }
  if (kind === "victory") {
    return {
      kind,
      heading: "Victory",
      line: "Next: view your victory summary.",
      passLine: null,
      goalLine: null,
      actionLabel: "View victory",
      targetName: null,
      direction: null,
      showRouteMap: false,
    };
  }
  if (kind === "wayside-offer") {
    return {
      kind,
      heading: "Wayside offer",
      line: "Next: claim your curio and decide the fallen rival's fate.",
      passLine: null,
      goalLine: null,
      actionLabel: "Continue to wayside offer",
      targetName: null,
      direction: null,
      showRouteMap: false,
    };
  }
  if (kind === "discipline") {
    return {
      kind,
      heading: "Choose a discipline",
      line: "Next: pick a discipline, then return to the pass for the next encounter.",
      passLine: null,
      goalLine: null,
      actionLabel: "Choose a discipline",
      targetName: null,
      direction: null,
      showRouteMap: false,
    };
  }

  const encounterTitle = session.encounter?.title || act.name;
  const preferredArea =
    contacted?.area ||
    (g.openField
      ? (g.openField.units?.[session.encounter?.id] || []).find(
          (unit) => !g.openField.cleared.includes(unit),
        ) || null
      : null);
  const target = nearestRival(g.p, remaining, preferredArea);
  const direction = target ? compassDirection(g.p, target) : null;
  const bossName = g.runMode === "campaign" && act.bossId ? DUEL_ENEMIES[act.bossId]?.name || null : null;
  const goalLine = bossName
    ? `Defeating ${bossName} clears this act and opens the Tea House.`
    : null;

  let line;
  let passLine;
  if (target && direction === "nearby") {
    line = `Next: return to ${act.name} — ${target.name} is nearby (${encounterTitle}).`;
    passLine = `${target.name} is nearby on ${act.name}. Walk into them for your next duel, or open the route map to see the pass.`;
  } else if (target && direction) {
    line = `Next: return to ${act.name} and walk ${direction} toward ${target.name} (${encounterTitle}).`;
    passLine = `Walk ${direction} on ${act.name} toward ${target.name} for your next duel, or open the route map to see the pass.`;
  } else {
    line = `Next: return to ${act.name} (${encounterTitle}).`;
    passLine = `Continue along ${act.name} (${encounterTitle}), or open the route map to see the pass.`;
  }

  return {
    kind: "pass",
    heading: encounterTitle,
    line,
    passLine,
    goalLine,
    actionLabel: "Return to the pass",
    targetName: target?.name || null,
    direction,
    showRouteMap: true,
  };
}
