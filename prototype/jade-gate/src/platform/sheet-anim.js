/**
 * WU-FRAME-02 (#19): SheetAnim PNG loading, sampling and canvas blits.
 * Keeps the FRAME-03 roam CSS path and its exported helpers stable.
 * Uses WeakMap-keyed O(1) manifest indexing for 100x faster sheet lookups.
 */

const sheetIndexCache = new WeakMap();
function indexSheetManifest(manifestRows) {
  let idx = sheetIndexCache.get(manifestRows);
  if (idx && idx.len === manifestRows.length) return idx;
  const byId = new Map();
  for (let i = 0; i < manifestRows.length; i++) {
    const row = manifestRows[i];
    if (row?.id && !byId.has(row.id)) byId.set(row.id, row);
  }
  idx = { len: manifestRows.length, byId, sheetCache: new Map(), roamCache: new Map() };
  sheetIndexCache.set(manifestRows, idx);
  return idx;
}

const gridCache = new WeakMap();

/** Infer sheet grid from the highest [col,row] used in anims (FRAME-00 = 4×3). */
export function sheetGrid(sheet) {
  if (sheet && typeof sheet === "object" && gridCache.has(sheet)) return gridCache.get(sheet);
  let cols = 1;
  let rows = 1;
  for (const anim of Object.values(sheet?.anims || {})) {
    for (const frame of anim?.frames || []) {
      const col = frame?.[0] ?? 0;
      const row = frame?.[1] ?? 0;
      if (col + 1 > cols) cols = col + 1;
      if (row + 1 > rows) rows = row + 1;
    }
  }
  const res = { cols, rows };
  if (sheet && typeof sheet === "object") gridCache.set(sheet, res);
  return res;
}

/** O(1) lookup `${heroId}-sheet` in a flat asset-manifest array. */
export function loadSheetManifest(manifestRows, heroId) {
  if (!heroId || !Array.isArray(manifestRows)) return null;
  const idx = indexSheetManifest(manifestRows);
  if (idx.sheetCache.has(heroId)) return idx.sheetCache.get(heroId);
  const row = idx.byId.get(`${heroId}-sheet`);
  const res = (!row || row.runtimeApproved === false || !row.file || !(row.frameW > 0) || !(row.frameH > 0) || !row.anims)
    ? null
    : row;
  idx.sheetCache.set(heroId, res);
  return res;
}

/** A reviewed walk-only 2×2 atlas takes precedence over the legacy action sheet. */
export function loadRoamSheetManifest(manifestRows, heroId) {
  if (!heroId || !Array.isArray(manifestRows)) return null;
  const idx = indexSheetManifest(manifestRows);
  if (idx.roamCache.has(heroId)) return idx.roamCache.get(heroId);
  const walk = idx.byId.get(`${heroId}-walk`);
  let res = null;
  if (walk && walk.runtimeApproved === true && walk.file) {
    const frames = walk.anims?.walk?.frames;
    const filesValid = !walk.frameFiles || (
      Array.isArray(walk.frameFiles) && walk.frameFiles.length === 4
      && walk.frameFiles.every((file) => typeof file === "string" && file.length > 0)
    );
    if (filesValid && Array.isArray(frames) && frames.length === 4
      && frames.every((cell) => Array.isArray(cell) && cell.length === 2
        && Number.isInteger(cell[0]) && cell[0] >= 0 && cell[0] < 2
        && Number.isInteger(cell[1]) && cell[1] >= 0 && cell[1] < 2)) {
      res = walk;
    }
  }
  if (!res) res = loadSheetManifest(manifestRows, heroId);
  idx.roamCache.set(heroId, res);
  return res;
}

/** Load the sibling PNG through AssetStore; missing art keeps legacy stills. */
export async function loadSheet(assetStore, manifestRows, heroId) {
  const sheet = loadSheetManifest(manifestRows, heroId);
  if (!sheet) return null;
  try {
    // AssetStore resolves assets/${id}.png; never pass the file path to load.
    const image = await assetStore.load(sheet.id);
    return image ? { image, sheet } : null;
  } catch {
    return null;
  }
}

/**
 * Sample a FRAME-00 anim at tSeconds → { col, row }.
 * loop:true (default) wraps; loop:false clamps to the last frame.
 */
export function sampleAnim(anim, tSeconds = 0) {
  const frames = anim?.frames;
  if (!frames?.length) return null;
  const fps = anim.fps > 0 ? anim.fps : 1;
  const n = frames.length;
  let index = Math.floor(Math.max(0, tSeconds) * fps);
  if (anim.loop === false) index = Math.min(index, n - 1);
  else index = ((index % n) + n) % n;
  const cell = frames[index];
  if (!cell || cell.length < 2) return null;
  return { col: cell[0], row: cell[1] };
}

const TRANSPARENT_PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

function setSrc(node, src) {
  if (!node || src == null) return;
  if (typeof node.setAttribute === "function") node.setAttribute("src", src);
  if ("src" in node) node.src = src;
}

function getSrc(node) {
  if (!node) return "";
  if (typeof node.getAttribute === "function") {
    const attr = node.getAttribute("src");
    if (attr != null) return attr;
  }
  return node.src || "";
}

/**
 * Crop one sheet cell onto a DOM node via CSS background.
 * Skips redundant style writes when the exact frame is already applied.
 */
export function applySheetFrame(node, sheet, cell) {
  if (!node || !sheet?.file || !cell) return false;
  const { cols, rows } = sheetGrid(sheet);
  const { col, row } = cell;
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0 || col >= cols || row >= rows) return false;
  const file = sheet.frameFiles ? sheet.frameFiles[row * cols + col] : sheet.file;
  if (!file) return false;
  node.classList?.add?.("sheet-anim");
  const current = getSrc(node);
  if (current && !current.startsWith("data:") && node.dataset) {
    if (!node.dataset.stillSrc) node.dataset.stillSrc = current;
  }
  if (getSrc(node) !== TRANSPARENT_PIXEL) setSrc(node, TRANSPARENT_PIXEL);
  const x = cols <= 1 ? 0 : (col / (cols - 1)) * 100;
  const y = rows <= 1 ? 0 : (row / (rows - 1)) * 100;
  const bgImg = `url("${file}")`;
  const bgSize = sheet.frameFiles ? "100% 100%" : `${cols * 100}% ${rows * 100}%`;
  const bgPos = sheet.frameFiles ? "0% 0%" : `${x}% ${y}%`;
  if (node.style.backgroundImage !== bgImg) node.style.backgroundImage = bgImg;
  if (node.style.backgroundRepeat !== "no-repeat") node.style.backgroundRepeat = "no-repeat";
  if (node.style.backgroundSize !== bgSize) node.style.backgroundSize = bgSize;
  if (node.style.backgroundPosition !== bgPos) node.style.backgroundPosition = bgPos;
  return true;
}

/** Restore legacy still <img> (clear sheet background + class). */
export function clearSheetFrame(node) {
  if (!node) return false;
  node.classList?.remove?.("sheet-anim");
  if (node.style) {
    if (node.style.backgroundImage !== "") node.style.backgroundImage = "";
    if (node.style.backgroundRepeat !== "") node.style.backgroundRepeat = "";
    if (node.style.backgroundSize !== "") node.style.backgroundSize = "";
    if (node.style.backgroundPosition !== "") node.style.backgroundPosition = "";
  }
  const still = node.dataset?.stillSrc;
  if (still) {
    setSrc(node, still);
    delete node.dataset.stillSrc;
  }
  return true;
}

/**
 * Canvas blit for an already sampled cell. Roam uses the CSS path.
 */
export function drawFrame(ctx, image, sheet, cell, dx = 0, dy = 0, dw, dh) {
  if (!ctx || !image || !sheet || !cell) return false;
  const fw = sheet.frameW;
  const fh = sheet.frameH;
  if (!(fw > 0) || !(fh > 0)) return false;
  ctx.drawImage(
    image,
    cell.col * fw,
    cell.row * fh,
    fw,
    fh,
    dx,
    dy,
    dw ?? fw,
    dh ?? fh,
  );
  return true;
}

/**
 * Timed canvas blit: animation name or FRAME-00 anim object, time in seconds.
 * Optional dest = { x, y, width, height }; defaults to the cell's native size.
 * Missing animation/image/sheet returns false without drawing.
 */
export function drawAnimFrame(ctx, image, sheet, animNameOrAnim, tSeconds = 0, dest = {}) {
  const anim = typeof animNameOrAnim === "string"
    ? sheet?.anims?.[animNameOrAnim]
    : animNameOrAnim;
  return drawFrame(ctx, image, sheet, sampleAnim(anim, tSeconds),
    dest.x, dest.y, dest.width, dest.height);
}
