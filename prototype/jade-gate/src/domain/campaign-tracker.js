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

/**
 * Pure path-diagram geometry for Issue #232 (WU-CAMP-02).
 * Plots ONLY the ordered encounters in model.nodes — never invents nodes or branches.
 */
export function campaignPathDiagram(model) {
  const nodes = model?.nodes || [];
  if (!nodes.length) return null;
  const width = 460;
  const height = 76;
  const padX = 36;
  const y = 38;
  const stepX = nodes.length > 1 ? (width - padX * 2) / (nodes.length - 1) : 0;
  const points = nodes.map((node, index) => Object.freeze({
    ...node,
    x: Math.round((nodes.length > 1 ? padX + stepX * index : width / 2) * 10) / 10,
    y,
  }));
  const edges = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const status =
      (a.status === "cleared" && (b.status === "cleared" || b.status === "current")) ||
      (a.status === "current" && b.status === "cleared")
        ? "cleared"
        : a.status === "current" && b.isNext
          ? "next"
          : "locked";
    edges.push(Object.freeze({ fromId: a.id, toId: b.id, x1: a.x, y1: y, x2: b.x, y2: y, status }));
  }
  const marker = model.currentIndex >= 0 ? points[model.currentIndex] || null : null;
  return Object.freeze({
    actId: model.actId,
    width,
    height,
    nodes: Object.freeze(points),
    edges: Object.freeze(edges),
    marker,
  });
}

/** Short compositor-only marker travel duration (ms) after a win (#233 / WU-CAMP-03). */
export const PATH_MARKER_MOVE_MS = 480;

/**
 * Pure descriptor for moving the path marker one node forward after a win (#233).
 * Returns null unless the current marker sits exactly one node ahead of a cleared
 * previous node in the same diagram. Under reduced motion, animate is false and
 * durationMs is 0 so the marker lands instantly at the destination node.
 */
export function campaignPathMove(diagram, prevIndex, { reducedMotion = false } = {}) {
  const marker = diagram?.marker;
  if (!marker || !Number.isInteger(prevIndex)) return null;
  if (marker.index !== prevIndex + 1) return null;
  const from = diagram.nodes[prevIndex];
  const to = diagram.nodes[marker.index];
  if (!from || !to || from.status !== "cleared") return null;
  return Object.freeze({
    actId: diagram.actId,
    fromIndex: from.index,
    toIndex: to.index,
    fromId: from.id,
    toId: to.id,
    fromX: from.x,
    toX: to.x,
    dx: Math.round((from.x - to.x) * 10) / 10,
    y: to.y,
    animate: !reducedMotion,
    durationMs: reducedMotion ? 0 : PATH_MARKER_MOVE_MS,
  });
}

/**
 * Pure state-transition resolver for post-win +1 marker travel (#233).
 * Detects either a live encounter clear (+1 node) or a reload/return immediately
 * following a recorded win in the same act, and clears pending state once
 * consumed on one surface and the player moves to another.
 */
export function nextPathAdvance(
  prevPos,
  model,
  { pending = null, surface = null, shownKeys = null, runKey = "", lastDuelRecap = null } = {},
) {
  if (!model) return { pos: null, pending: null };
  let nextPending = pending;
  const key = `${runKey}:${model.actId}:${model.currentIndex}`;
  if (
    prevPos &&
    prevPos.actId === model.actId &&
    model.clearedCount > prevPos.clearedCount &&
    model.currentIndex === prevPos.currentIndex + 1
  ) {
    nextPending = { actId: model.actId, fromIndex: prevPos.currentIndex, toIndex: model.currentIndex, surface: null, key };
  } else if (
    !nextPending &&
    !shownKeys?.has(key) &&
    prevPos?.actId !== model.actId &&
    model.currentIndex > 0 &&
    lastDuelRecap?.won === true &&
    (!lastDuelRecap.actId || lastDuelRecap.actId === model.actId) &&
    model.nodes[model.currentIndex - 1]?.status === "cleared"
  ) {
    nextPending = { actId: model.actId, fromIndex: model.currentIndex - 1, toIndex: model.currentIndex, surface: null, key };
  }
  if (nextPending?.surface && nextPending.surface !== surface) nextPending = null;
  return {
    pos: { actId: model.actId, currentIndex: model.currentIndex, clearedCount: model.clearedCount },
    pending: nextPending,
  };
}

function escapeAttr(text) {
  return String(text ?? "").replace(/[&"<>]/g, (ch) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" }[ch]));
}

/** Render the small SVG pass path diagram strictly from campaignPathDiagram(model). */
export function campaignPathSvg(diagram, { label = "Pass path", translate = (s) => s, move = null } = {}) {
  if (!diagram?.nodes?.length) return "";
  const { width, height, nodes, edges, marker } = diagram;
  const activeMove = move && marker && move.actId === diagram.actId && move.toIndex === marker.index ? move : null;
  const edgeSvg = edges.map((e, i) => {
    const animAttr = activeMove?.animate && i === activeMove.fromIndex ? ' pathLength="1" data-edge-animate="true"' : "";
    return `<line class="path-edge" data-edge-status="${e.status}"${animAttr} x1="${e.x1}" y1="${e.y1}" x2="${e.x2}" y2="${e.y2}"/>`;
  }).join("");
  const nodeSvg = nodes.map((n) => {
    const r = n.status === "current" ? 15 : n.kind === "boss" ? 13 : 12;
    const statusWord = translate(n.status === "cleared" ? "Cleared" : n.status === "current" ? "Current" : n.isNext ? "Next" : "Locked");
    const nodeTitle = `${String(n.number).padStart(2, "0")} · ${translate(n.title)} (${statusWord})`;
    const inner = n.status === "cleared"
      ? `<path class="path-check" d="M${n.x - 4.5} ${n.y + 0.5} l3.2 3.2 l5.8 -6.4" fill="none"/>`
      : n.status === "locked" && !n.isNext
        ? `<path class="path-lock" d="M${n.x - 3.2} ${n.y - 0.5} h6.4 v4.8 h-6.4 Z M${n.x - 2} ${n.y - 0.5} v-1.8 a2 2 0 0 1 4 0 v1.8" fill="none"/>`
        : `<text class="path-num" x="${n.x}" y="${n.y + 4}" text-anchor="middle">${String(n.number).padStart(2, "0")}</text>`;
    const ring = n.status === "current"
      ? `<circle class="path-current-halo" cx="${n.x}" cy="${n.y}" r="20"/>`
      : "";
    return `<g class="path-node" data-node-id="${escapeAttr(n.id)}" data-node-status="${n.status}" data-node-next="${n.isNext ? "true" : "false"}"><title>${escapeAttr(nodeTitle)}</title>${ring}<circle class="path-dot" cx="${n.x}" cy="${n.y}" r="${r}"/>${inner}</g>`;
  }).join("");
  let markerSvg = "";
  if (marker) {
    const moveAttrs = activeMove
      ? ` data-path-move="${activeMove.animate ? "animate" : "instant"}" data-move-from="${activeMove.fromIndex}" data-move-to="${activeMove.toIndex}"`
      : "";
    const pinStyle = activeMove?.animate ? ` style="--marker-dx:${activeMove.dx}px"` : "";
    markerSvg = `<g class="path-marker" data-marker-index="${marker.index}" data-marker-id="${escapeAttr(marker.id)}"${moveAttrs} transform="translate(${marker.x}, ${marker.y - 25})"><g class="path-marker-pin"${pinStyle}><path d="M0 7 L-5.5 -2 L0 -6 L5.5 -2 Z"/></g></g>`;
  }
  return `<svg class="campaign-path-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeAttr(label)}">${edgeSvg}${nodeSvg}${markerSvg}</svg>`;
}
