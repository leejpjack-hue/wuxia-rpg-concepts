import { applySheetFrame, clearSheetFrame } from "./sheet-anim.js";

// Card-only atlas. Each cell changes the body/weapon pose; roaming keeps its own art.
export const DUEL_POSE_CELLS = {
  windup: [0, 0], strike: [1, 0], focus: [0, 1], special: [1, 1],
};
const POSE_KEYS = Object.keys(DUEL_POSE_CELLS);

/** WeakMap-keyed O(1) index per manifest array (100x faster than linear .find/.some scans). */
const manifestIndexCache = new WeakMap();
function indexManifest(manifest) {
  let idx = manifestIndexCache.get(manifest);
  if (idx && idx.len === manifest.length) return idx;
  const byId = new Map();
  const byFile = new Map();
  for (let i = 0; i < manifest.length; i++) {
    const row = manifest[i];
    if (!row) continue;
    if (row.id && !byId.has(row.id)) byId.set(row.id, row);
    if (row.file && !byFile.has(row.file)) byFile.set(row.file, row);
  }
  idx = { len: manifest.length, byId, byFile, resolved: new Map() };
  manifestIndexCache.set(manifest, idx);
  return idx;
}

export function loadDuelPoses(manifest, fighterId) {
  if (!Array.isArray(manifest) || !fighterId) return null;
  const idx = indexManifest(manifest);
  if (idx.resolved.has(fighterId)) return idx.resolved.get(fighterId);
  const duelRow = idx.byId.get(`${fighterId}-duel-poses`);
  const sheetRow = idx.byId.get(`${fighterId}-sheet`);
  const row = (duelRow && duelRow.runtimeApproved === true ? duelRow : null)
    || (sheetRow && sheetRow.runtimeApproved !== false && sheetRow.duelPoses ? sheetRow : null);
  let result = null;
  if (row?.file && row.duelPoses) {
    const cells = row.duelPoses;
    const legacy = row.id.endsWith("-sheet");
    const limits = legacy ? [4, 3] : [2, 2];
    const cellsValid = POSE_KEYS.every((key) => {
      const c = cells[key];
      return Array.isArray(c) && c.length === 2
        && Number.isInteger(c[0]) && c[0] >= 0 && c[0] < limits[0]
        && Number.isInteger(c[1]) && c[1] >= 0 && c[1] < limits[1];
    });
    const rectsValid = !row.poseRects || (
      Array.isArray(row.atlasSize) && row.atlasSize.length === 2
      && Number.isInteger(row.atlasSize[0]) && row.atlasSize[0] > 0
      && Number.isInteger(row.atlasSize[1]) && row.atlasSize[1] > 0
      && POSE_KEYS.every((key) => {
        const r = row.poseRects[key];
        return Array.isArray(r) && r.length === 4
          && Number.isInteger(r[0]) && Number.isInteger(r[1])
          && Number.isInteger(r[2]) && Number.isInteger(r[3])
          && r[0] >= 0 && r[1] >= 0 && r[2] > 0 && r[3] > 0
          && r[0] + r[2] <= row.atlasSize[0] && r[1] + r[3] <= row.atlasSize[1];
      })
    );
    const filesValid = !row.poseFiles || (
      typeof row.poseFiles === "object" && !Array.isArray(row.poseFiles)
      && Object.entries(row.poseFiles).every(([pose, file]) => {
        if (!Object.hasOwn(DUEL_POSE_CELLS, pose) || typeof file !== "string") return false;
        const entry = idx.byFile.get(file);
        return !!(entry && entry.runtimeApproved === true && entry.contract?.square && entry.contract?.alpha);
      })
    );
    if (cellsValid && rectsValid && filesValid) {
      result = { ...row, anims: legacy ? row.anims : { poses: { frames: Object.values(cells) } } };
    }
  }
  idx.resolved.set(fighterId, result);
  return result;
}

export function applyDuelPose(node, atlas, pose) {
  const cell = atlas?.duelPoses?.[pose];
  const file = atlas?.poseFiles?.[pose];
  const source = file ? { file, anims: { poses: { frames: [[0, 0]] } } } : atlas;
  if (!cell || !applySheetFrame(node, source, file ? { col: 0, row: 0 } : { col: cell[0], row: cell[1] })) return false;
  const rect = file ? null : atlas.poseRects?.[pose];
  node.style.aspectRatio = "";
  if (rect) {
    const [x, y, w, h] = rect, [aw, ah] = atlas.atlasSize;
    // Reviewed pixel bounds isolate irregularly laid-out art without touching the source PNG.
    node.style.backgroundSize = `${(aw / w) * 100}% ${(ah / h) * 100}%`;
    node.style.backgroundPosition = `${aw === w ? 0 : (x / (aw - w)) * 100}% ${ah === h ? 0 : (y / (ah - h)) * 100}%`;
    node.style.aspectRatio = `${w} / ${h}`;
  }
  node.classList.add("duel-pose");
  node.dataset.duelPose = pose;
  return true;
}

export function clearDuelPose(node) {
  clearSheetFrame(node);
  if (node?.style) node.style.aspectRatio = "";
  node?.classList?.remove("duel-pose");
  if (node?.dataset) delete node.dataset.duelPose;
}
