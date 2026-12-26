/**
 * Pure domain model for Issue #218 (WU-CAMP-177):
 * Jade Gate campaign milestone tracker (completed duels, current node, next unlocked encounter).
 *
 * Derives every node strictly from existing campaign Acts and live/persisted
 * checkpoint state (#169). Never invents nodes or stats and never unlocks Acts.
 */
import { actById } from "../content/campaign.js";
import { isEscortKind, isNamedRivalKind, rosterForEncounter } from "../content/duels.js";

function mapClearedEncounterIds(clearedNodes) {
  const ids = new Set();
  for (const node of clearedNodes || []) {
    const [, encId] = String(node).split(":");
    if (encId) ids.add(encId);
  }
  return ids;
}

function expectedOpenAreas(encounter) {
  if (encounter.bossId) return [encounter.id];
  const kinds = rosterForEncounter(encounter.id, "campaign");
  const heroes = kinds.filter(isNamedRivalKind);
  const grunts = kinds.filter((kind) => !isNamedRivalKind(kind) && !isEscortKind(kind));
  const areas = [];
  for (let i = 0; i < heroes.length; i += 2) areas.push(`${encounter.id}#${i / 2}`);
  if (grunts.length || !heroes.length) areas.push(encounter.id);
  return areas;
}

function openFieldEncounterCleared(encounter, openClearedSet) {
  if (openClearedSet.has(encounter.id)) return true;
  const areas = expectedOpenAreas(encounter);
  return areas.length > 0 && areas.every((area) => openClearedSet.has(area));
}

function resolveActAndSource(session) {
  if (session?.g && session.g.runMode === "campaign" && session.act) {
    return { act: session.act, source: "live", cp: null };
  }
  const cp = session?.profile?.checkpoint || null;
  const cpAct = cp?.actId ? actById(cp.actId) : null;
  if (cp && cpAct) return { act: cpAct, source: "checkpoint", cp };
  return { act: actById("jade-gate"), source: "fresh", cp: null };
}

function computeClearedSet(session, act, source, cp) {
  const cleared = new Set();
  const encounters = act?.encounters || [];
  if (!encounters.length) return cleared;

  if (source === "live") {
    const g = session.g;
    if (session.mode === "waystation") {
      encounters.forEach((enc) => cleared.add(enc.id));
      return cleared;
    }
    if (g.openField) {
      const openCleared = new Set(g.openField.cleared || []);
      const mapCleared = mapClearedEncounterIds(g.map?.cleared);
      for (const enc of encounters) {
        if (session.openAreaCleared?.(enc.id) || openFieldEncounterCleared(enc, openCleared) || mapCleared.has(enc.id)) {
          cleared.add(enc.id);
        }
      }
      return cleared;
    }
    const idx = g.encounterIndex || 0;
    const doneCurrent = ["upgrade", "map"].includes(session.mode) || !!g.encounterDone;
    for (let i = 0; i < encounters.length; i++) {
      if (i < idx || (i === idx && doneCurrent)) cleared.add(encounters[i].id);
    }
    return cleared;
  }

  if (source === "checkpoint" && cp) {
    const stage = String(cp.stage || "");
    if (stage === "waystation" || stage.endsWith("-fall")) {
      encounters.forEach((enc) => cleared.add(enc.id));
      return cleared;
    }
    if (Array.isArray(cp.openField)) {
      const openCleared = new Set(cp.openField);
      const mapCleared = mapClearedEncounterIds(cp.map?.cleared);
      for (const enc of encounters) {
        if (openFieldEncounterCleared(enc, openCleared) || mapCleared.has(enc.id)) cleared.add(enc.id);
      }
      return cleared;
    }
    const idx = Number.isInteger(cp.encounterIndex) ? cp.encounterIndex : 0;
    const doneCurrent = stage === "upgrade" || stage === "map";
    for (let i = 0; i < encounters.length; i++) {
      if (i < idx || (i === idx && doneCurrent)) cleared.add(encounters[i].id);
    }
    return cleared;
  }

  if (session?.profile?.completedActs?.includes(act.id)) {
    encounters.forEach((enc) => cleared.add(enc.id));
  }
  return cleared;
}

/**
 * Build the ordered campaign milestone tracker model for the active, saved,
 * or default Jade Gate act. Returns null if the act cannot be resolved.
 */
export function campaignTrackerModel(session) {
  const { act, source, cp } = resolveActAndSource(session);
  if (!act || !Array.isArray(act.encounters)) return null;

  const clearedSet = computeClearedSet(session, act, source, cp);
  let currentIndex = act.encounters.findIndex((enc) => !clearedSet.has(enc.id));
  if (source === "live" && session.encounter?.id && !clearedSet.has(session.encounter.id)) {
    const liveIdx = act.encounters.findIndex((enc) => enc.id === session.encounter.id);
    if (liveIdx >= 0) currentIndex = liveIdx;
  }

  let nextIndex = act.encounters.findIndex(
    (enc, i) => !clearedSet.has(enc.id) && i > currentIndex,
  );
  if (nextIndex < 0 && currentIndex >= 0) {
    nextIndex = act.encounters.findIndex(
      (enc, i) => !clearedSet.has(enc.id) && i !== currentIndex,
    );
  }

  const recap = session?.profile?.lastDuelRecap || null;
  const recapMatchesAct = Boolean(recap && (!recap.actId || recap.actId === act.id));
  let recapTargetId = null;
  if (recapMatchesAct) {
    if (recap.won && clearedSet.size > 0) {
      if (recap.opponentKind === "boss" && act.bossId && clearedSet.has(act.bossId)) {
        recapTargetId = act.bossId;
      } else {
        for (const enc of act.encounters) {
          if (clearedSet.has(enc.id)) recapTargetId = enc.id;
        }
      }
    } else if (!recap.won && currentIndex >= 0) {
      recapTargetId = act.encounters[currentIndex].id;
    }
  }

  const nodes = act.encounters.map((enc, index) => {
    const status = clearedSet.has(enc.id)
      ? "cleared"
      : index === currentIndex
        ? "current"
        : "locked";
    return Object.freeze({
      id: enc.id,
      index,
      number: index + 1,
      title: enc.title,
      kind: enc.bossId ? "boss" : enc.elite ? "elite" : "duel",
      status,
      isNext: status === "locked" && index === nextIndex,
      hasRecap: enc.id === recapTargetId,
    });
  });

  const currentNode = currentIndex >= 0 ? nodes[currentIndex] : null;
  const nextNode = nextIndex >= 0 ? nodes[nextIndex] : null;
  const clearedCount = nodes.filter((node) => node.status === "cleared").length;

  return Object.freeze({
    actId: act.id,
    actNumber: act.number,
    actName: act.name,
    source,
    clearedCount,
    totalCount: nodes.length,
    currentIndex,
    currentTitle: currentNode?.title || null,
    nextTitle: nextNode?.title || null,
    hasRecap: Boolean(recapTargetId),
    nodes: Object.freeze(nodes),
  });
}
