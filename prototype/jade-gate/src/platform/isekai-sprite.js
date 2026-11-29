/**
 * Universal Isekai 17–18 character art, facing normalization, Q-Mode Chibi art,
 * and flicker-free transparent cutout sprite cache.
 *
 * Maps EVERY hero (all 36) AND every rival/enemy archetype (all 16 + merchant = 53 total)
 * to its 17–18 isekai anime illustration under `assets/isekai/` and cute 2-head chibi
 * doll under `assets/chibi/`.
 */

export const ENEMY_ISEKAI_IDS = Object.freeze([
  "guard",
  "archer",
  "bandit",
  "pugilist",
  "ashen-priest",
  "gate-shield",
  "halberdier",
  "warden",
  "shadow-assassin",
  "skiff-archer",
  "night-heron",
  "canglan-monk",
  "lu-bu-rival",
  "jade-sentinel",
  "meridian-acolyte",
  "sovereign",
  "merchant",
]);

const ENEMY_ISEKAI_SET = new Set(ENEMY_ISEKAI_IDS);

/**
 * Characters with dedicated hand-crafted 2-head Q-Mode Chibi Doll artwork under `assets/chibi/<id>.jpg`.
 * Characters not listed here automatically synthesize an animated Q-Mode chibi doll from their isekai head crop.
 */
export const CHIBI_ASSET_IDS = Object.freeze([
  "zhao-yun",
  "lu-zhishen",
  "hu-sanniang",
  "lu-bu",
  "guan-yu",
  "wu-song",
  "mu-guiying",
  "liang-hongyu",
  "nie-yinniang",
  "sun-shangxiang",
  "gu-dasao",
  "qin-liangyu",
  "bao-sanniang",
  "dian-wei",
  "yang-zhi",
  "venom-adept",
  "guard",
  "archer",
  "warden",
  "shadow-assassin",
  "night-heron",
  "canglan-monk",
  "sovereign",
]);

const CHIBI_ASSET_SET = new Set(CHIBI_ASSET_IDS);

/**
 * Natural horizontal facing of each 17–18 isekai portrait so Card Mode and Cinema Mode
 * ALWAYS orient Hero facing RIGHT (→) and Rival facing LEFT (←) toward each other.
 */
export const CHARACTER_FACING = Object.freeze({
  // Playable heroes whose pose/weapon angles slightly left -> flip on Hero side so weapon aims right toward rival.
  "zhao-yun": "left",
  "lu-zhishen": "right",
  "hu-sanniang": "right",
  "lu-bu": "right",
  "guan-yu": "right",
  "wu-song": "right",
  "mu-guiying": "right",
  "liang-hongyu": "right",
  "nie-yinniang": "right",
  "sun-shangxiang": "right",
  "gu-dasao": "right",
  "qin-liangyu": "right",
  "bao-sanniang": "right",
  "dian-wei": "right",
  "yang-zhi": "right",
  "venom-adept": "right",
  // Newly generated enemy rivals explicitly posed in left-facing 3/4 combat stance.
  bandit: "left",
  pugilist: "left",
  "ashen-priest": "left",
  "gate-shield": "left",
  halberdier: "left",
  // Existing front/right-leaning enemies -> flip when on enemy side so blade points left toward hero.
  guard: "right",
  archer: "right",
  warden: "right",
  "shadow-assassin": "right",
  "skiff-archer": "right",
  "night-heron": "right",
  "canglan-monk": "right",
  "lu-bu-rival": "right",
  "jade-sentinel": "right",
  "meridian-acolyte": "right",
  sovereign: "right",
});

/** Chibi doll natural facing (all hero chibis step right; enemy chibis step left). */
export const CHIBI_FACING = Object.freeze({
  guard: "left",
  archer: "left",
  warden: "left",
  "shadow-assassin": "left",
  "night-heron": "left",
  "canglan-monk": "left",
  sovereign: "left",
});

/** Normalize any fighter/enemy/art identifier (e.g. `bandit`, `guard-sprite`, `hero-zhao-yun`) to its canonical isekai asset id. */
export function isekaiAssetIdFor(ref) {
  if (!ref) return null;
  if (typeof ref === "object") {
    if (ref.isekaiArt && ref.id) return ref.id;
    // Prefer distinct enemy archetype kind when dedicated 17–18 isekai art exists (bandit, pugilist, ashen-priest, gate-shield, halberdier).
    if (ref.kind && ENEMY_ISEKAI_SET.has(ref.kind)) return ref.kind;
    if (ref.heroId) return ref.heroId;
    if (ref.art) return String(ref.art).replace(/-sprite$/, "");
    if (ref.id) return String(ref.id).replace(/^hero-/, "").replace(/-sprite$/, "");
    return null;
  }
  return String(ref).replace(/^hero-/, "").replace(/-sprite$/, "");
}

/** Return the `assets/isekai/<id>.jpg` path for any hero or enemy/NPC id. */
export function isekaiPortraitPath(ref) {
  const id = isekaiAssetIdFor(ref);
  if (!id) return null;
  if (typeof ref === "object" && ref.isekaiArt) return ref.isekaiArt;
  return `assets/isekai/${id}.jpg`;
}

/** Return the `assets/chibi/<id>.jpg` path when a dedicated Q-Mode chibi doll exists, else null. */
export function chibiSpritePath(ref) {
  const id = isekaiAssetIdFor(ref);
  if (!id) return null;
  if (CHIBI_ASSET_SET.has(id)) return `assets/chibi/${id}.jpg`;
  // Fallback for shared escort/enemy kinds that map cleanly to a themed chibi doll.
  const alias = {
    bandit: "guard",
    pugilist: "wu-song",
    "ashen-priest": "warden",
    "gate-shield": "guard",
    halberdier: "warden",
    "skiff-archer": "archer",
    "lu-bu-rival": "lu-bu",
    "jade-sentinel": "warden",
    "meridian-acolyte": "night-heron",
  }[id];
  if (alias && CHIBI_ASSET_SET.has(alias)) return `assets/chibi/${alias}.jpg`;
  return null;
}

export function isEnemyIsekaiId(id) {
  return ENEMY_ISEKAI_SET.has(String(id || "").replace(/-sprite$/, ""));
}

/**
 * Compute horizontal scaleX (`1` or `-1`) so a fighter faces the requested direction:
 *  - `desiredDir = "right"` (Hero standing on the left facing right →)
 *  - `desiredDir = "left"`  (Rival standing on the right facing ← left)
 */
export function facingSignFor(ref, desiredDir = "right", { chibi = false } = {}) {
  const id = isekaiAssetIdFor(ref);
  const natural = chibi
    ? (CHIBI_FACING[id] || "right")
    : (CHARACTER_FACING[id] || "right");
  if (desiredDir === "left") return natural === "left" ? 1 : -1;
  return natural === "left" ? -1 : 1;
}

/**
 * Edge-connected flood-fill backdrop keyer (pure pixel math, testable in Node & browser).
 * Removes flat studio backdrop pixels connected to the 4 image borders while preserving
 * dark interior hair/boots/outfits and decontaminating rim feather pixels to prevent dark halos.
 */
export function keyStudioBackdropRGBA(data, width, height, { threshold = 34, feather = 26 } = {}) {
  const n = width * height;
  if (!data || data.length < n * 4 || width < 4 || height < 4) return data;

  const corners = [
    0,
    (width - 1) * 4,
    (height - 1) * width * 4,
    ((height - 1) * width + (width - 1)) * 4,
  ];
  let br = 0, bg = 0, bb = 0;
  for (let i = 0; i < 4; i++) {
    const o = corners[i];
    br += data[o]; bg += data[o + 1]; bb += data[o + 2];
  }
  br = (br / 4) | 0;
  bg = (bg / 4) | 0;
  bb = (bb / 4) | 0;

  const hardSq = threshold * threshold;
  const softLimit = threshold + feather;
  const softSq = softLimit * softLimit;
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0, tail = 0;

  const distSqAt = (idx) => {
    const o = idx << 2;
    const dr = data[o] - br;
    const dg = data[o + 1] - bg;
    const db = data[o + 2] - bb;
    return dr * dr + dg * dg + db * db;
  };

  const trySeed = (x, y) => {
    const idx = y * width + x;
    if (visited[idx]) return;
    if (distSqAt(idx) <= softSq) {
      visited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    trySeed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    trySeed(0, y);
    trySeed(width - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const o = idx << 2;
    const d2 = distSqAt(idx);
    if (d2 <= hardSq) {
      data[o + 3] = 0;
    } else {
      const d = Math.sqrt(d2);
      const t = Math.max(0, Math.min(1, (d - threshold) / Math.max(1, feather)));
      const alpha = t * t;
      data[o + 3] = Math.round(data[o + 3] * alpha);
      // Mild color decontamination on soft edge pixels so dark studio slate doesn't leave a grey halo.
      if (alpha > 0.15 && alpha < 0.95) {
        const inv = 1 / alpha;
        data[o] = Math.max(0, Math.min(255, Math.round((data[o] - br * (1 - alpha)) * inv)));
        data[o + 1] = Math.max(0, Math.min(255, Math.round((data[o + 1] - bg * (1 - alpha)) * inv)));
        data[o + 2] = Math.max(0, Math.min(255, Math.round((data[o + 2] - bb * (1 - alpha)) * inv)));
      }
    }
    if (d2 <= softSq) {
      const x = idx % width;
      const y = (idx / width) | 0;
      if (x > 0 && !visited[idx - 1] && distSqAt(idx - 1) <= softSq) { visited[idx - 1] = 1; queue[tail++] = idx - 1; }
      if (x + 1 < width && !visited[idx + 1] && distSqAt(idx + 1) <= softSq) { visited[idx + 1] = 1; queue[tail++] = idx + 1; }
      if (y > 0 && !visited[idx - width] && distSqAt(idx - width) <= softSq) { visited[idx - width] = 1; queue[tail++] = idx - width; }
      if (y + 1 < height && !visited[idx + width] && distSqAt(idx + width) <= softSq) { visited[idx + width] = 1; queue[tail++] = idx + width; }
    }
  }
  return data;
}

const cutoutUrlCache = new Map();
const cutoutCanvasCache = new Map();
const cutoutPending = new Map();

function isCrossOriginUrl(src) {
  if (!/^https?:\/\//i.test(src)) return false;
  try {
    return typeof location !== "undefined" && new URL(src).origin !== location.origin;
  } catch {
    return false;
  }
}

/**
 * Browser-only async loader: loads `src`, keys out its flat `#10191b` backdrop
 * on an offscreen canvas, trims tight to alpha bounds, and caches BOTH the
 * HTMLCanvasElement (for zero-GC 60fps Cinema/Chibi Canvas rendering) AND a PNG data URL.
 * Avoids `crossOrigin = "anonymous"` on local/same-origin URLs so it never breaks on static hosts.
 */
function buildCutoutEntry(src) {
  if (!src || typeof document === "undefined" || typeof Image === "undefined") {
    return Promise.resolve({ url: src, canvas: null });
  }
  if (cutoutCanvasCache.has(src)) {
    return Promise.resolve({ url: cutoutUrlCache.get(src) || src, canvas: cutoutCanvasCache.get(src) });
  }
  if (cutoutPending.has(src)) return cutoutPending.get(src);

  const job = new Promise((resolve) => {
    const img = new Image();
    if (isCrossOriginUrl(src)) img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const maxH = 560;
        const natW = img.naturalWidth || img.width || 1;
        const natH = img.naturalHeight || img.height || 1;
        const scale = Math.min(1, maxH / Math.max(1, natH));
        const w = Math.max(1, Math.round(natW * scale));
        const h = Math.max(1, Math.round(natH * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) { resolve({ url: src, canvas: null }); return; }
        ctx.drawImage(img, 0, 0, w, h);
        const frame = ctx.getImageData(0, 0, w, h);
        keyStudioBackdropRGBA(frame.data, w, h);
        ctx.putImageData(frame, 0, 0);

        let minX = w, minY = h, maxX = 0, maxY = 0;
        const d = frame.data;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            if (d[((y * w + x) << 2) + 3] > 20) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        let finalCanvas = canvas;
        if (maxX > minX + 16 && maxY > minY + 16) {
          const pad = 4;
          const sx = Math.max(0, minX - pad);
          const sy = Math.max(0, minY - pad);
          const sw = Math.min(w - sx, maxX - minX + 1 + pad * 2);
          const sh = Math.min(h - sy, maxY - minY + 1 + pad * 2);
          const trimmed = document.createElement("canvas");
          trimmed.width = sw;
          trimmed.height = sh;
          trimmed.getContext("2d").drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
          finalCanvas = trimmed;
        }
        let outUrl = src;
        try { outUrl = finalCanvas.toDataURL("image/png"); } catch { outUrl = src; }
        cutoutCanvasCache.set(src, finalCanvas);
        cutoutUrlCache.set(src, outUrl);
        resolve({ url: outUrl, canvas: finalCanvas });
      } catch {
        // Fallback: keep loaded Image itself so Canvas renderer can still draw it cleanly.
        resolve({ url: src, canvas: img });
      }
    };
    img.onerror = () => resolve({ url: src, canvas: null });
    img.src = src;
  }).finally(() => cutoutPending.delete(src));

  cutoutPending.set(src, job);
  return job;
}

export function getTransparentIsekaiSprite(src) {
  return buildCutoutEntry(src).then((entry) => entry.url);
}

/** Synchronous cache read + async warm for 60fps Canvas cinema & chibi renderers. */
export function getCutoutCanvasSync(src) {
  if (!src) return null;
  if (cutoutCanvasCache.has(src)) return cutoutCanvasCache.get(src);
  if (typeof document !== "undefined" && typeof Image !== "undefined") {
    buildCutoutEntry(src);
  }
  return null;
}

export function getCutoutCanvas(src) {
  return buildCutoutEntry(src).then((entry) => entry.canvas);
}

/**
 * Flicker-free transparent cutout applier for `<img>` elements in browser runtimes.
 * Never reverts an already-applied cutout back to a raw or legacy source on repeated renders.
 */
export function applyIsekaiCutoutToImg(img, src) {
  if (!img || !src) return;
  if (img.dataset?.isekaiSource === src && img.classList?.contains?.("isekai-cutout")) {
    return;
  }
  if (img.dataset) img.dataset.isekaiSource = src;
  if (cutoutUrlCache.has(src)) {
    const cached = cutoutUrlCache.get(src);
    if (img.getAttribute?.("src") !== cached) img.src = cached;
    img.classList?.add?.("isekai-cutout");
    return;
  }
  if (img.getAttribute?.("src") !== src) img.src = src;
  if (typeof document === "undefined" || typeof Image === "undefined") return;
  buildCutoutEntry(src).then(({ url }) => {
    if (url && img.dataset?.isekaiSource === src) {
      if (url !== src) img.src = url;
      img.classList?.add?.("isekai-cutout");
    }
  });
}
