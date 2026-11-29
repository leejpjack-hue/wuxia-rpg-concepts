/**
 * Universal Isekai 17–18 character art & live transparent sprite cutout service.
 *
 * Maps EVERY hero (all 36) AND every rival/enemy archetype (all 11 + merchant)
 * to its 17–18 isekai anime illustration under `assets/isekai/`, and in browser
 * runtimes applies edge-connected corner backdrop keying (adapted from
 * fight-motion-kit's backdrop remover) so every roam, duel-card, and cinematic
 * actor renders as a crisp alpha-transparent anime cutout sprite with zero
 * rectangular dark box.
 */

export const ENEMY_ISEKAI_IDS = Object.freeze([
  "guard",
  "archer",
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

/** Normalize any fighter/enemy/art identifier (e.g. `guard-sprite`, `hero-zhao-yun`) to its canonical isekai asset id. */
export function isekaiAssetIdFor(ref) {
  if (!ref) return null;
  if (typeof ref === "object") {
    if (ref.isekaiArt) return ref.id || null;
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

export function isEnemyIsekaiId(id) {
  return ENEMY_ISEKAI_SET.has(String(id || "").replace(/-sprite$/, ""));
}

/**
 * Edge-connected flood-fill backdrop keyer (pure pixel math, testable in Node & browser).
 * Removes flat studio backdrop pixels connected to the 4 image borders while preserving
 * dark interior hair/boots/outfits and softly feathering the character rim glow.
 */
export function keyStudioBackdropRGBA(data, width, height, { threshold = 34, feather = 24 } = {}) {
  const n = width * height;
  if (!data || data.length < n * 4 || width < 4 || height < 4) return data;

  // Sample 4 corners to measure the exact studio backdrop RGB (typically #10191b).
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
      data[o + 3] = Math.round(data[o + 3] * t * t);
    }
    // Only propagate flood-fill through pixels close enough to backdrop.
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

const cutoutCache = new Map();
const cutoutPending = new Map();

/**
 * Browser-only async converter: loads `src`, keys out its flat `#10191b` backdrop
 * on a 512px-tall offscreen canvas, crops tight to the character alpha bounds,
 * and caches a crisp transparent PNG data URL. Safe no-op in Node/headless tests.
 */
export function getTransparentIsekaiSprite(src) {
  if (!src || typeof document === "undefined" || typeof Image === "undefined") {
    return Promise.resolve(src);
  }
  if (cutoutCache.has(src)) return Promise.resolve(cutoutCache.get(src));
  if (cutoutPending.has(src)) return cutoutPending.get(src);

  const job = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const maxH = 560;
        const scale = Math.min(1, maxH / Math.max(1, img.naturalHeight || img.height));
        const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) { resolve(src); return; }
        ctx.drawImage(img, 0, 0, w, h);
        const frame = ctx.getImageData(0, 0, w, h);
        keyStudioBackdropRGBA(frame.data, w, h);
        ctx.putImageData(frame, 0, 0);

        // Trim transparent margins tightly so feet sit directly on the ground line.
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
        let outUrl;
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
          outUrl = trimmed.toDataURL("image/png");
        } else {
          outUrl = canvas.toDataURL("image/png");
        }
        cutoutCache.set(src, outUrl);
        resolve(outUrl);
      } catch {
        resolve(src);
      }
    };
    img.onerror = () => resolve(src);
    img.src = src;
  }).finally(() => cutoutPending.delete(src));

  cutoutPending.set(src, job);
  return job;
}

/**
 * Applies a transparent isekai sprite cutout onto an `<img>` element in browser runtimes.
 * Immediately sets `src` (fallback) and upgrades seamlessly once the cutout is cached.
 * Never overrides unrelated images if the node's target changed while decoding.
 */
export function applyIsekaiCutoutToImg(img, src) {
  if (!img || !src) return;
  if (img.dataset) img.dataset.isekaiSource = src;
  if (cutoutCache.has(src)) {
    const cached = cutoutCache.get(src);
    if (img.getAttribute?.("src") !== cached) img.src = cached;
    img.classList?.add?.("isekai-cutout");
    return;
  }
  if (img.getAttribute?.("src") !== src) img.src = src;
  if (typeof document === "undefined" || typeof Image === "undefined") return;
  getTransparentIsekaiSprite(src).then((cutoutUrl) => {
    if (cutoutUrl && cutoutUrl !== src && img.dataset?.isekaiSource === src) {
      img.src = cutoutUrl;
      img.classList?.add?.("isekai-cutout");
    }
  });
}
