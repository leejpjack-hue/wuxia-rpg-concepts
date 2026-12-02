/**
 * Universal Isekai 17–18 character art, visually verified facing normalization,
 * 5-frame (10 FPS) combat & Q-mode chibi action strip slicing, and ink-barrier
 * transparent cutout sprite cache.
 *
 * Maps EVERY hero (all 36) AND every rival/enemy archetype (all 16 + merchant = 53 total)
 * to its 17–18 isekai anime illustration under `assets/isekai/`, cute 2-head chibi doll
 * under `assets/chibi/`, 5-frame combat strips under `assets/isekai-sprites/`, and
 * 5-frame chibi walk strips under `assets/chibi-strips/`.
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
 * Featured heroes & story bosses with bespoke 16:9 widescreen Sakuga Macro Eye-Shot art
 * under `assets/isekai/eyes/<id>-eyes.jpg` (obsidian ink-slashed framing, luminous neon irises,
 * horizontal anamorphic eye flare, warm-vs-cool chiaroscuro split lighting).
 * All remaining characters automatically render a 4.4× procedural macro eye-shot with matching FX.
 */
export const EYE_CUTIN_IDS = Object.freeze([
  "zhao-yun",
  "guan-yu",
  "hu-sanniang",
  "lu-zhishen",
  "lu-bu",
  "wu-song",
  "qin-liangyu",
  "warden",
  "night-heron",
  "sovereign",
]);

const EYE_CUTIN_SET = new Set(EYE_CUTIN_IDS);

/**
 * Characters with dedicated 5-frame horizontal combat animation strips (`assets/isekai-sprites/<id>-combat.jpg`).
 * All combat strips face RIGHT in every frame (`10 FPS` = 5 frames per 0.5s: Guard -> Windup -> Lunge -> Slash -> Follow-through).
 */
export const COMBAT_STRIP_IDS = Object.freeze([
  // ── Core 16 Playable Martial Heroes (16/16 complete!) ──
  "zhao-yun",
  "guan-yu",
  "hu-sanniang",
  "lu-zhishen",
  "lu-bu",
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
  // ── Classic Literary & Court Heroes (20/20 complete!) ──
  "jia-zheng",
  "jia-yucun",
  "bao-zheng",
  "di-renjie",
  "kuang-zhong",
  "fan-jin",
  "lu-su",
  "xun-yu",
  "song-jiang",
  "wu-yong",
  "jia-yuanchun",
  "xue-baochai",
  "lin-daiyu",
  "wang-xifeng",
  "diaochan",
  "yang-yuhuan",
  "zhen-huan",
  "empress-yixiu",
  "hua-fei",
  "zhao-min",
  // ── All 15 Distinct Combat Enemies & Story Bosses (15/15 complete! lu-bu-rival & zhao-min-rival alias hero strips) ──
  "guard",
  "archer",
  "warden",
  "bandit",
  "pugilist",
  "ashen-priest",
  "gate-shield",
  "halberdier",
  "shadow-assassin",
  "skiff-archer",
  "night-heron",
  "canglan-monk",
  "jade-sentinel",
  "meridian-acolyte",
  "sovereign",
]);

const COMBAT_STRIP_SET = new Set(COMBAT_STRIP_IDS);

/**
 * Characters with dedicated 5-frame horizontal Q-Mode chibi walking strips (`assets/chibi-strips/<id>-walk.jpg`).
 * All chibi strips face RIGHT in every frame (`10 FPS` walking / `14 FPS` Qinggong sprint).
 * Covers all 16/16 core Quick-Play heroes!
 */
export const CHIBI_STRIP_IDS = Object.freeze([
  "zhao-yun",
  "hu-sanniang",
  "guan-yu",
  "lu-zhishen",
  "lu-bu",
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
]);

const CHIBI_STRIP_SET = new Set(CHIBI_STRIP_IDS);

/**
 * 100% VISUALLY VERIFIED natural horizontal facing of all 53 isekai portraits (`assets/isekai/<id>.jpg`).
 * Ensures Hero on the LEFT always faces RIGHT (→) and Rival on the RIGHT always faces LEFT (←).
 */
export const CHARACTER_FACING = Object.freeze({
  // ── 16 Playable Heroes (all visually audited) ──
  "zhao-yun": "left",
  "lu-zhishen": "left",
  "hu-sanniang": "right",
  "lu-bu": "left",
  "guan-yu": "left",
  "wu-song": "left",
  "mu-guiying": "left",
  "liang-hongyu": "right",
  "nie-yinniang": "left",
  "sun-shangxiang": "left",
  "gu-dasao": "right",
  "qin-liangyu": "left",
  "bao-sanniang": "left",
  "dian-wei": "left",
  "yang-zhi": "left",
  "venom-adept": "left",

  // ── 20 Unlockable / Hidden Heroes (all visually audited) ──
  "zhao-min": "left",
  "lin-daiyu": "left",
  diaochan: "right",
  "wang-xifeng": "right",
  "bao-zheng": "left",
  "di-renjie": "left",
  "empress-yixiu": "left",
  "fan-jin": "right",
  "hua-fei": "right",
  "jia-yuanchun": "right",
  "jia-yucun": "right",
  "jia-zheng": "right",
  "kuang-zhong": "right",
  "lu-su": "left",
  "song-jiang": "left",
  "wu-yong": "right",
  "xue-baochai": "right",
  "xun-yu": "right",
  "yang-yuhuan": "right",
  "zhen-huan": "right",

  // ── 17 Enemies & NPCs (all visually audited) ──
  guard: "right",
  archer: "left",
  bandit: "left",
  pugilist: "right",
  "ashen-priest": "right",
  "gate-shield": "left",
  halberdier: "left",
  warden: "right",
  "shadow-assassin": "right",
  "skiff-archer": "right",
  "night-heron": "right",
  "canglan-monk": "right",
  "lu-bu-rival": "left",
  "jade-sentinel": "right",
  "meridian-acolyte": "right",
  sovereign: "right",
  merchant: "left",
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
    // Prefer distinct enemy archetype kind when dedicated 17–18 isekai art exists (bandit, pugilist, ashen-priest, gate-shield, halberdier).
    if (ref.kind && ENEMY_ISEKAI_SET.has(ref.kind)) return ref.kind;
    if (ref.heroId) return ref.heroId;
    if (ref.isekaiArt) {
      const m = String(ref.isekaiArt).match(/\/([^/]+)\.(?:jpg|jpeg|png)$/i);
      if (m) return m[1];
    }
    if (ref.art) return String(ref.art).replace(/-sprite$/, "");
    if (ref.kind && String(ref.kind).startsWith("hero-")) return String(ref.kind).replace(/^hero-/, "");
    if (ref.type && ENEMY_ISEKAI_SET.has(ref.type)) return ref.type;
    if (ref.id) {
      const clean = String(ref.id).replace(/^hero-/, "").replace(/-sprite$/, "");
      // Avoid encounter slot ids like "vanguard-0" or "vanguard-field-0" leaking as image filenames!
      if (!/-field-\d+$|-\d+$/.test(clean)) return clean;
    }
    return "guard";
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

/** Return the bespoke 16:9 Sakuga Macro Eye-Shot path (`assets/isekai/eyes/<id>-eyes.jpg`) when available, else null. */
export function eyeCutinPath(ref) {
  const id = isekaiAssetIdFor(ref);
  if (!id) return null;
  if (EYE_CUTIN_SET.has(id)) return `assets/isekai/eyes/${id}-eyes.jpg`;
  if (id === "lu-bu-rival" && EYE_CUTIN_SET.has("lu-bu")) {
    return "assets/isekai/eyes/lu-bu-eyes.jpg";
  }
  return null;
}

const COMBAT_STRIP_ALIASES = Object.freeze({
  "lu-bu-rival": "lu-bu",
  "zhao-min-rival": "zhao-min",
  "banner-guard": "jade-sentinel",
  "qi-warden": "meridian-acolyte",
  "bell-guard": "canglan-monk",
});

/** Canonical motion-group mapping from every Card Mode duel action to a 5-frame strip motion category. */
export const ACTION_MOTION_GROUP = Object.freeze({
  attack: "combat",
  burst: "combat",
  assist: "combat",
  counter: "combat",
  "counter-special": "signature",
  technique: "signature",
  signature: "signature",
  breaker: "signature",
  aerial: "aerial",
  ultimate: "ultimate",
  guard: "defense",
  parry: "defense",
  awaken: "defense",
  mirage: "defense",
  tea: "defense",
});

/**
 * Main characters with dedicated multi-action 5-frame Card Mode strips
 * (`assets/isekai-sprites/<id>-<motion>.jpg`) beyond their base `<id>-combat.jpg`.
 * Each special attack category plays distinct hero-specific body/weapon choreography!
 */
export const ACTION_STRIP_CATALOG = Object.freeze({
  "zhao-yun": Object.freeze(["signature", "aerial", "ultimate", "defense"]),
  "lu-zhishen": Object.freeze(["signature", "aerial", "ultimate", "defense"]),
  "hu-sanniang": Object.freeze(["signature", "aerial", "ultimate", "defense"]),
  "lu-bu": Object.freeze(["signature", "aerial", "ultimate", "defense"]),
});

/** Resolve canonical strip id (applying story rival & escort aliases). */
export function canonicalStripIdFor(ref) {
  const id = isekaiAssetIdFor(ref);
  if (!id) return null;
  return COMBAT_STRIP_ALIASES[id] || id;
}

/** Return the canonical strip motion group (`combat`, `signature`, `aerial`, `ultimate`, or `defense`) for any duel action. */
export function actionMotionGroupFor(action) {
  return ACTION_MOTION_GROUP[action] || "combat";
}

/** Return the 5-frame combat action strip path (`assets/isekai-sprites/<id>-combat.jpg`) if available, else null. */
export function combatStripPath(ref) {
  const canon = canonicalStripIdFor(ref);
  if (!canon) return null;
  if (COMBAT_STRIP_SET.has(canon)) return `assets/isekai-sprites/${canon}-combat.jpg`;
  return null;
}

/**
 * Return the action-specific 5-frame strip path (`assets/isekai-sprites/<id>-<motion>.jpg`)
 * when the hero has bespoke multi-action motion art for `action`, else gracefully fall back
 * to their base `<id>-combat.jpg` strip (zero 404s for non-main fighters!).
 */
export function actionStripPath(ref, action = "attack") {
  const canon = canonicalStripIdFor(ref);
  if (!canon) return null;
  const group = actionMotionGroupFor(action);
  if (group !== "combat") {
    const groups = ACTION_STRIP_CATALOG[canon];
    if (groups && groups.includes(group)) {
      return `assets/isekai-sprites/${canon}-${group}.jpg`;
    }
  }
  return combatStripPath(ref);
}

/** Return all unique 5-frame Card Mode strip paths for a fighter (for zero-stall preloading on duel entry). */
export function allActionStripPathsFor(ref) {
  const canon = canonicalStripIdFor(ref);
  if (!canon) return [];
  const paths = [];
  const base = combatStripPath(ref);
  if (base) paths.push(base);
  const groups = ACTION_STRIP_CATALOG[canon];
  if (groups) {
    for (const group of groups) {
      paths.push(`assets/isekai-sprites/${canon}-${group}.jpg`);
    }
  }
  return paths;
}

/** Return the 5-frame Q-Mode chibi walk strip path (`assets/chibi-strips/<id>-walk.jpg`) if available, else null. */
export function chibiStripPath(ref) {
  const id = isekaiAssetIdFor(ref);
  if (!id) return null;
  if (CHIBI_STRIP_SET.has(id)) return `assets/chibi-strips/${id}-walk.jpg`;
  if (id === "lu-bu-rival" && CHIBI_STRIP_SET.has("lu-bu")) {
    return "assets/chibi-strips/lu-bu-walk.jpg";
  }
  return null;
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
 *  - `strip = true` for 5-frame combat/chibi strips which are ALL drawn facing RIGHT natively!
 */
export function facingSignFor(ref, desiredDir = "right", { chibi = false, strip = false } = {}) {
  if (strip) return desiredDir === "left" ? -1 : 1;
  const id = isekaiAssetIdFor(ref);
  const natural = chibi
    ? (CHIBI_FACING[id] || "right")
    : (CHARACTER_FACING[id] || "right");
  if (desiredDir === "left") return natural === "left" ? 1 : -1;
  return natural === "left" ? -1 : 1;
}

/**
 * Watermark-Immune Ink-Barrier Edge-Connected Studio Backdrop Keyer (pure pixel math, testable in Node & browser).
 *
 * Solves BOTH real-world failures:
 *  1. Samples 12 perimeter pixels (skipping the bottom-right corner where subtle generator watermarks
 *     can brighten pixels) and uses the PER-CHANNEL MEDIAN as `(br, bg, bb)` so a single bright corner
 *     can NEVER poison the backdrop reference or block keying of the entire image!
 *  2. Hard-blocks true cel-shaded black ink outlines (`r + g + b <= Math.min(48, bgLuma - 24)`) from
 *     BFS traversal, preserving 100% solid dark hair, pants, and boots inside every character silhouette.
 *  3. Clears tiny disconnected corner watermark specks in the bottom-right margin when isolated from
 *     the main silhouette, plus runs a non-recursive 1-pixel rim anti-aliasing pass.
 */
export function keyStudioBackdropRGBA(data, width, height, { threshold = 15, feather = 14, maxChan = 10 } = {}) {
  const n = width * height;
  if (!data || data.length < n * 4 || width < 4 || height < 4) return data;

  // Sample 12 border points avoiding the bottom-right corner (x=w-1, y=h-1) which may contain a faint watermark.
  const pts = [
    [0, 0], [1, 1], [width - 1, 0], [width - 2, 1],
    [0, height - 1], [1, height - 2],
    [width >> 2, 0], [width >> 1, 0], [(width * 3) >> 2, 0],
    [0, height >> 1], [width - 1, height >> 2], [width >> 2, height - 1],
  ];
  const rs = [], gs = [], bs = [];
  for (const [px, py] of pts) {
    const cx = Math.max(0, Math.min(width - 1, px));
    const cy = Math.max(0, Math.min(height - 1, py));
    const o = (cy * width + cx) << 2;
    rs.push(data[o]); gs.push(data[o + 1]); bs.push(data[o + 2]);
  }
  const median = (arr) => { arr.sort((a, b) => a - b); return arr[arr.length >> 1]; };
  const br = median(rs);
  const bg = median(gs);
  const bb = median(bs);
  const bgLuma = br + bg + bb;
  const bgIsTeal = (bb - br >= 10) && (bg - br >= 8);
  // True cel-shaded black ink lines have r+g+b <= 48, well below studio dark teal (~70..105).
  const inkBarrier = bgLuma >= 55 ? Math.min(48, bgLuma - 24) : -1;

  const hardSq = threshold * threshold;
  const softLimit = threshold + feather;
  const softSq = softLimit * softLimit;
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0, tail = 0;

  const isBackdropCore = (idx) => {
    const o = idx << 2;
    const r = data[o], g = data[o + 1], b = data[o + 2];
    if (inkBarrier >= 0 && (r + g + b) <= inkBarrier) return false;
    const dr = r - br;
    const dg = g - bg;
    const db = b - bb;
    if (dr > maxChan || dr < -maxChan || dg > maxChan || dg < -maxChan || db > maxChan || db < -maxChan) {
      return false;
    }
    return (dr * dr + dg * dg + db * db) <= hardSq;
  };

  const trySeed = (x, y) => {
    const idx = y * width + x;
    if (visited[idx]) return;
    if (isBackdropCore(idx)) {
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

  // Pass 1: BFS strictly over flat studio backdrop pixels (stops cold at black ink outlines!)
  while (head < tail) {
    const idx = queue[head++];
    data[(idx << 2) + 3] = 0;
    const x = idx % width;
    const y = (idx / width) | 0;
    if (x > 0 && !visited[idx - 1] && isBackdropCore(idx - 1)) { visited[idx - 1] = 1; queue[tail++] = idx - 1; }
    if (x + 1 < width && !visited[idx + 1] && isBackdropCore(idx + 1)) { visited[idx + 1] = 1; queue[tail++] = idx + 1; }
    if (y > 0 && !visited[idx - width] && isBackdropCore(idx - width)) { visited[idx - width] = 1; queue[tail++] = idx - width; }
    if (y + 1 < height && !visited[idx + width] && isBackdropCore(idx + width)) { visited[idx + width] = 1; queue[tail++] = idx + width; }
  }

  // Pass 1B: Remove enclosed flat studio-teal pockets (e.g. inside an archer's bow loop or between raised arms & staff!)
  // Uses measured pixel statistics across all combat/chibi strips: genuine enclosed studio holes have
  // avg squared distance <= 13.5 to (br,bg,bb) AND >= 72% pixels within distSq <= 12 AND area >= 0.045% of image.
  // Cel-shaded dark-teal trousers/robes (e.g. Zhao Yun's pants: avgDs >= 16, exactPct <= 69%) stay 100% solid!
  if (bgIsTeal && width >= 32 && height >= 32) {
    const holeVisited = new Uint8Array(n);
    const holeQueue = new Int32Array(n);
    const minHoleArea = Math.max(48, Math.round(n * 0.00045));
    const isExactTealStudio = (idx) => {
      if (visited[idx]) return false;
      const o = idx << 2;
      const r = data[o], g = data[o + 1], b = data[o + 2];
      if ((b - r) < 12 || (g - r) < 10) return false;
      const dr = r - br, dg = g - bg, db = b - bb;
      return dr >= -6 && dr <= 6 && dg >= -6 && dg <= 6 && db >= -6 && db <= 6;
    };
    for (let i = 0; i < n; i++) {
      if (holeVisited[i] || !isExactTealStudio(i)) continue;
      let hh = 0, ht = 0, distSum = 0, exactCount = 0;
      holeVisited[i] = 1;
      holeQueue[ht++] = i;
      while (hh < ht) {
        const cur = holeQueue[hh++];
        const o = cur << 2;
        const dr = data[o] - br, dg = data[o + 1] - bg, db = data[o + 2] - bb;
        const ds = dr * dr + dg * dg + db * db;
        distSum += ds;
        if (ds <= 12) exactCount++;
        const x = cur % width;
        const y = (cur / width) | 0;
        if (x > 0 && !holeVisited[cur - 1] && isExactTealStudio(cur - 1)) { holeVisited[cur - 1] = 1; holeQueue[ht++] = cur - 1; }
        if (x + 1 < width && !holeVisited[cur + 1] && isExactTealStudio(cur + 1)) { holeVisited[cur + 1] = 1; holeQueue[ht++] = cur + 1; }
        if (y > 0 && !holeVisited[cur - width] && isExactTealStudio(cur - width)) { holeVisited[cur - width] = 1; holeQueue[ht++] = cur - width; }
        if (y + 1 < height && !holeVisited[cur + width] && isExactTealStudio(cur + width)) { holeVisited[cur + width] = 1; holeQueue[ht++] = cur + width; }
      }
      if (ht >= minHoleArea && (distSum / ht) <= 13.5 && (exactCount / ht) >= 0.72) {
        for (let k = 0; k < ht; k++) {
          const idx = holeQueue[k];
          visited[idx] = 1;
          data[(idx << 2) + 3] = 0;
        }
      }
    }
  }

  // Pass 2: Clear subtle corner watermark sparkle in bottom-right margin if it is isolated from any character body.
  if (width >= 64 && height >= 64) {
    const wmW = Math.min(72, Math.round(width * 0.065));
    const wmH = Math.min(72, Math.round(height * 0.095));
    const x0 = width - wmW;
    const y0 = height - wmH;
    // Only wipe if the top & left edges of the corner box are already transparent studio backdrop (i.e. isolated!)
    let borderOpaque = 0;
    for (let x = x0; x < width; x++) if (data[((y0 * width + x) << 2) + 3] > 24) borderOpaque++;
    for (let y = y0; y < height; y++) if (data[((y * width + x0) << 2) + 3] > 24) borderOpaque++;
    if (borderOpaque === 0) {
      for (let y = y0; y < height; y++) {
        const row = y * width;
        for (let x = x0; x < width; x++) {
          data[((row + x) << 2) + 3] = 0;
          visited[row + x] = 1;
        }
      }
    }
  }

  // Pass 3: Safe 1-pixel rim anti-aliasing ONLY on immediate outer edge adjacent to removed backdrop.
  // Never recurses and never touches dark ink outlines, so interior dark clothing/hair stays 100% opaque.
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      if (visited[idx]) continue;
      if (!visited[idx - 1] && !visited[idx + 1] && !visited[idx - width] && !visited[idx + width]) continue;
      const o = idx << 2;
      const r = data[o], g = data[o + 1], b = data[o + 2];
      if (inkBarrier >= 0 && (r + g + b) <= inkBarrier) continue;
      const dr = r - br, dg = g - bg, db = b - bb;
      const d2 = dr * dr + dg * dg + db * db;
      if (d2 <= softSq) {
        const d = Math.sqrt(d2);
        const t = Math.max(0, Math.min(1, (d - threshold) / Math.max(1, feather)));
        const alpha = t * t;
        data[o + 3] = Math.round(data[o + 3] * alpha);
        if (alpha > 0.2 && alpha < 0.95) {
          const inv = 1 / alpha;
          data[o] = Math.max(0, Math.min(255, Math.round((r - br * (1 - alpha)) * inv)));
          data[o + 1] = Math.max(0, Math.min(255, Math.round((g - bg * (1 - alpha)) * inv)));
          data[o + 2] = Math.max(0, Math.min(255, Math.round((b - bb * (1 - alpha)) * inv)));
        }
      }
    }
  }
  return data;
}

/**
 * Remove any stray thin full-width horizontal baseline line drawn beneath a multi-frame strip
 * (e.g., 1–3px dark line spanning > 72% of strip width right below all 5 pairs of boots).
 */
export function stripHorizontalBaselineRGBA(data, width, height) {
  if (!data || width < 20 || height < 20) return data;
  const startY = Math.floor(height * 0.65);
  for (let y = startY; y < height; y++) {
    let opaque = 0;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (data[((row + x) << 2) + 3] > 20) opaque++;
    }
    if (opaque / width > 0.72) {
      let aboveOpaque = 0;
      const aboveRow = Math.max(0, y - 3) * width;
      for (let x = 0; x < width; x++) {
        if (data[((aboveRow + x) << 2) + 3] > 20) aboveOpaque++;
      }
      if (aboveOpaque / width < 0.56) {
        for (let x = 0; x < width; x++) data[((row + x) << 2) + 3] = 0;
      }
    }
  }
  return data;
}

/**
 * Topology-aware 2D connected-component frame extractor for horizontal multi-frame strips.
 * Assigns each intact fighter + overhanging weapon silhouette to its owning frame `0..count-1`
 * WITHOUT guillotine-clipping protruding spears, glaives, plumes, or capes that pass above/below
 * a neighboring pose in empty studio space! Falls back to valley `cuts` only if two poses physically touch.
 */
export function assignStripPixelFrames(data, w, h, count = 5, cuts = null) {
  const n = w * h;
  const frameOf = new Int8Array(n);
  frameOf.fill(-1);
  if (!data || w < count * 8 || h < 8) return frameOf;
  const vCuts = cuts || findStripCutColumns(data, w, h, count);

  // Estimate each frame's torso/leg center X using lower-body pixels (`y >= 45%`), where bodies never overlap horizontally
  const anchorX = new Float32Array(count);
  for (let f = 0; f < count; f++) {
    let sumX = 0, cnt = 0;
    for (let y = Math.floor(h * 0.45); y < h; y++) {
      const row = y * w;
      for (let x = vCuts[f]; x < vCuts[f + 1]; x++) {
        if (data[((row + x) << 2) + 3] > 28) { sumX += x; cnt++; }
      }
    }
    anchorX[f] = cnt > 0 ? sumX / cnt : (vCuts[f] + vCuts[f + 1]) * 0.5;
  }

  const labels = new Int32Array(n);
  const queue = new Int32Array(n);
  // A single lunging polearm fighter + streaming cape + forward slash crescent can span up to ~1.66× nominal cell width,
  // whereas two physically touching silhouettes span ~1.85–2.2× cell width!
  const maxSingleBlobW = (w / count) * 1.68;
  let nextLbl = 1;

  for (let i = 0; i < n; i++) {
    if (labels[i] !== 0 || data[(i << 2) + 3] <= 24) continue;
    const lbl = nextLbl++;
    let head = 0, tail = 0;
    labels[i] = lbl;
    queue[tail++] = i;
    let minX = w, maxX = 0;
    let sumAllX = 0, sumLowX = 0, cntLow = 0;

    while (head < tail) {
      const cur = queue[head++];
      const x = cur % w;
      const y = (cur / w) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      sumAllX += x;
      if (y >= h * 0.45) { sumLowX += x; cntLow++; }
      if (x > 0 && labels[cur - 1] === 0 && data[((cur - 1) << 2) + 3] > 24) { labels[cur - 1] = lbl; queue[tail++] = cur - 1; }
      if (x + 1 < w && labels[cur + 1] === 0 && data[((cur + 1) << 2) + 3] > 24) { labels[cur + 1] = lbl; queue[tail++] = cur + 1; }
      if (y > 0 && labels[cur - w] === 0 && data[((cur - w) << 2) + 3] > 24) { labels[cur - w] = lbl; queue[tail++] = cur - w; }
      if (y + 1 < h && labels[cur + w] === 0 && data[((cur + w) << 2) + 3] > 24) { labels[cur + w] = lbl; queue[tail++] = cur + w; }
    }

    const blobW = maxX - minX + 1;
    if (blobW <= maxSingleBlobW) {
      // Intact fighter or weapon/effect blob -> assign whole blob cleanly to its nearest frame anchor!
      const isFloatingFx = cntLow < 16;
      const cx = isFloatingFx ? (sumAllX / tail) : (sumLowX / cntLow);
      let bestF = 0, bestD = Infinity;
      for (let f = 0; f < count; f++) {
        // All combat strips face RIGHT (→): floating mid-air slash crescents extending right of Frame 4
        // (index 3) belong to Frame 4's strike rather than Frame 5's recovery stance!
        const bias = (isFloatingFx && count >= 5 && f === 3 && cx >= anchorX[3] && cx <= anchorX[4] - w * 0.035)
          ? -w * 0.08
          : 0;
        const d = Math.abs(cx - anchorX[f]) + bias;
        if (d < bestD) { bestD = d; bestF = f; }
      }
      for (let k = 0; k < tail; k++) frameOf[queue[k]] = bestF;
    } else {
      // Two or more neighboring silhouettes physically touched (e.g. a sword tip kissing a neighbor's boot).
      // Run a multi-source geodesic BFS outward from each frame's torso/pelvis core STRICTLY through
      // opaque pixels of this blob so overhanging overhead weapons, bows, staffs, and slash crescents
      // stay 100% attached to their owning fighter instead of being guillotined by a straight vertical cut!
      const cellW = w / count;
      const seedHalfW = cellW * 0.16;
      const seedMinY = Math.floor(h * 0.42);
      const seedMaxY = Math.floor(h * 0.88);
      const bfsQ = new Int32Array(tail);
      let bHead = 0, bTail = 0;

      for (let k = 0; k < tail; k++) {
        const cur = queue[k];
        const x = cur % w;
        const y = (cur / w) | 0;
        if (y < seedMinY || y > seedMaxY) continue;
        for (let f = 0; f < count; f++) {
          if (Math.abs(x - anchorX[f]) <= seedHalfW) {
            frameOf[cur] = f;
            bfsQ[bTail++] = cur;
            break;
          }
        }
      }

      // Fallback if a narrow/airborne blob missed the central torso band
      if (bTail === 0) {
        for (let k = 0; k < tail; k++) {
          const cur = queue[k];
          const x = cur % w;
          let f = count - 1;
          for (let j = 0; j < count; j++) {
            if (x < vCuts[j + 1]) { f = j; break; }
          }
          frameOf[cur] = f;
        }
      } else {
        const postSlashX = count >= 5 ? vCuts[count - 1] : 0;
        const overheadY = Math.floor(h * 0.28);
        const lowerY = Math.floor(h * 0.58);
        const canEnter = (ni, nx, ny, f) => {
          if (labels[ni] !== lbl || frameOf[ni] !== -1) return false;
          // Prevent Frame 5's recovery stance from marching left across the post-slash cut
          // and stealing Frame 4's wide mid-body forward slash crescent (`28%..58%`), while
          // still preserving raised overhead weapons (`ny < 28%`) and lowered recovery blades (`ny >= 58%`)!
          if (count >= 5 && f === count - 1 && nx < postSlashX && ny >= overheadY && ny < lowerY) return false;
          return true;
        };
        while (bHead < bTail) {
          const cur = bfsQ[bHead++];
          const f = frameOf[cur];
          const x = cur % w;
          const y = (cur / w) | 0;
          if (x > 0 && canEnter(cur - 1, x - 1, y, f)) { frameOf[cur - 1] = f; bfsQ[bTail++] = cur - 1; }
          if (x + 1 < w && canEnter(cur + 1, x + 1, y, f)) { frameOf[cur + 1] = f; bfsQ[bTail++] = cur + 1; }
          if (y > 0 && canEnter(cur - w, x, y - 1, f)) { frameOf[cur - w] = f; bfsQ[bTail++] = cur - w; }
          if (y + 1 < h && canEnter(cur + w, x, y + 1, f)) { frameOf[cur + w] = f; bfsQ[bTail++] = cur + w; }
        }
        // Any remaining pixels blocked on both sides fall back to `vCuts`
        for (let k = 0; k < tail; k++) {
          const cur = queue[k];
          if (frameOf[cur] !== -1) continue;
          const x = cur % w;
          let f = count - 1;
          for (let j = 0; j < count; j++) {
            if (x < vCuts[j + 1]) { f = j; break; }
          }
          frameOf[cur] = f;
        }
      }
    }
  }
  return frameOf;
}

/**
 * Clean disconnected neighbor fragments touching the left/right slice boundaries of a strip cell
 * (e.g. a neighboring frame's ponytail tuft or overlapping spear tip crossing the vertical cut line).
 */
export function pruneEdgeFragmentsRGBA(data, fullW, fullH, x0, x1) {
  const cw = Math.max(0, x1 - x0);
  if (!data || cw < 6 || fullH < 6) return data;
  const n = cw * fullH;
  const labels = new Int32Array(n);
  const queue = new Int32Array(n);
  const areas = [0];
  const touchesEdge = [false];
  let nextLabel = 1;

  for (let y = 0; y < fullH; y++) {
    const row = y * fullW;
    for (let lx = 0; lx < cw; lx++) {
      const li = y * cw + lx;
      if (labels[li] !== 0) continue;
      if (data[((row + x0 + lx) << 2) + 3] <= 24) continue;
      const lbl = nextLabel++;
      let area = 0;
      let edge = false;
      let head = 0, tail = 0;
      labels[li] = lbl;
      queue[tail++] = li;
      while (head < tail) {
        const cur = queue[head++];
        area++;
        const cx = cur % cw;
        const cy = (cur / cw) | 0;
        if (cx === 0 || cx === cw - 1) edge = true;
        const tryPush = (nx, ny) => {
          const ni = ny * cw + nx;
          if (labels[ni] === 0 && data[((ny * fullW + x0 + nx) << 2) + 3] > 24) {
            labels[ni] = lbl;
            queue[tail++] = ni;
          }
        };
        if (cx > 0) tryPush(cx - 1, cy);
        if (cx + 1 < cw) tryPush(cx + 1, cy);
        if (cy > 0) tryPush(cx, cy - 1);
        if (cy + 1 < fullH) tryPush(cx, cy + 1);
      }
      areas.push(area);
      touchesEdge.push(edge);
    }
  }
  let maxArea = 0;
  for (let i = 1; i < areas.length; i++) if (areas[i] > maxArea) maxArea = areas[i];
  const cutoff = maxArea * 0.22;
  for (let y = 0; y < fullH; y++) {
    const row = y * fullW;
    for (let lx = 0; lx < cw; lx++) {
      const lbl = labels[y * cw + lx];
      if (lbl > 0 && touchesEdge[lbl] && areas[lbl] < cutoff) {
        data[((row + x0 + lx) << 2) + 3] = 0;
      }
    }
  }
  return data;
}

/**
 * Pure valley-finding horizontal strip slicer (Node & browser testable).
 * Finds exact minimum-opacity cut columns between `count` frames so long spears or
 * crescent slash arcs never get clipped by blind equal division.
 */
export function findStripCutColumns(data, width, height, count = 5) {
  const cuts = [0];
  if (!data || width < count * 8 || height < 4) {
    for (let k = 1; k < count; k++) cuts.push(Math.round((k * width) / count));
    cuts.push(width);
    return cuts;
  }
  const colCounts = new Int32Array(width);
  const upperCounts = new Int32Array(width);
  const upperCutY = Math.round(height * 0.56);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const isUpper = y < upperCutY;
    for (let x = 0; x < width; x++) {
      if (data[((row + x) << 2) + 3] > 24) {
        colCounts[x]++;
        if (isUpper) upperCounts[x]++;
      }
    }
  }
  // Prefer the cleanest vertical valley near each nominal frame boundary (`k * width / count`).
  // On the penultimate cut (`k === count - 1`, right after Frame 4's forward slash crescent),
  // search across `[nom - 4.5% .. nom + 7.5%]` and prefer the RIGHTMOST true valley (just before
  // Frame 5's body) so floating Frame 4 slash arcs NEVER get split onto Frame 5, while still
  // picking a true empty valley left of `nom` whenever Frame 5's cape/hand starts early!
  const searchRadius = Math.max(8, Math.round(width * 0.068));
  for (let k = 1; k < count; k++) {
    const nom = Math.round((k * width) / count);
    const isPostSlashCut = count >= 5 && k === count - 1;
    // Only step past `nom + 3%` when Frame 4's wide forward slash arc solidly spans the UPPER/MID
    // body across the ENTIRE `[nom - 1.5% .. nom + 2.8%]` band (no upper-body gap <= 4.5% height
    // and no full-column gap <= 8.5% height, e.g. Zhao Yun & Qin Liangyu!).
    // When an upper-body gap already exists near `nom` (e.g. Halberdier, Song Jiang, Wang Xifeng —
    // where only boots/hem touch near ground), stay near `nom` so Frame 5's torso is never sliced!
    let slashSpansNom = false;
    if (isPostSlashCut) {
      const checkLo = Math.max(cuts[k - 1] + 8, nom - Math.round(width * 0.015));
      const checkHi = Math.min(width - 8, nom + Math.round(width * 0.028));
      let minNear = Infinity;
      let minUpperNear = Infinity;
      for (let x = checkLo; x <= checkHi; x++) {
        if (colCounts[x] < minNear) minNear = colCounts[x];
        if (upperCounts[x] < minUpperNear) minUpperNear = upperCounts[x];
      }
      if (minNear > Math.max(24, Math.round(height * 0.085)) && minUpperNear > Math.max(16, Math.round(height * 0.045))) {
        // Only jump past `nom + 3%` if a genuine lower/comparable valley exists past the slash arc.
        const rightLo = Math.min(width - 8, nom + Math.round(width * 0.03));
        const rightHi = Math.min(width - 8, nom + Math.round(width * 0.082));
        let minRight = Infinity;
        for (let x = rightLo; x <= rightHi; x++) if (colCounts[x] < minRight) minRight = colCounts[x];
        slashSpansNom = minRight <= minNear * 1.65;
      }
    }
    const lo = Math.max(
      cuts[k - 1] + 8,
      slashSpansNom ? nom + Math.round(width * 0.03) : nom - (isPostSlashCut ? Math.round(width * 0.018) : searchRadius),
    );
    const hi = Math.min(width - 8, nom + (isPostSlashCut ? Math.round(width * 0.082) : searchRadius));
    let bestX = nom;
    let bestScore = Infinity;
    for (let x = lo; x <= hi; x++) {
      const dist = Math.abs(x - nom);
      const tieBias = isPostSlashCut ? (hi - x) * 0.45 : dist * dist * 0.08;
      const score = colCounts[x] * 220 + tieBias;
      if (score < bestScore) {
        bestScore = score;
        bestX = x;
      }
    }
    cuts.push(bestX);
  }
  cuts.push(width);
  return cuts;
}

const cutoutUrlCache = new Map();
const cutoutCanvasCache = new Map();
const cutoutPending = new Map();
const stripFramesCache = new Map();
const stripPending = new Map();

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
 * on an offscreen canvas with ink-barrier protection, trims tight to alpha bounds,
 * and caches BOTH the HTMLCanvasElement AND a PNG data URL.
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
        resolve({ url: src, canvas: img });
      }
    };
    img.onerror = () => resolve({ url: src, canvas: null });
    img.src = src;
  }).finally(() => cutoutPending.delete(src));

  cutoutPending.set(src, job);
  return job;
}

/**
 * Load a 5-frame horizontal sprite strip, key its `#10191b` studio backdrop cleanly with
 * ink-barrier protection, valley-slice all 5 frames, and normalize every frame onto a
 * uniform foot-aligned canvas height so 10 FPS playback (5 sprites / 0.5s) has ZERO jitter!
 */
function buildStripFrames(src, count = 5) {
  if (!src || typeof document === "undefined" || typeof Image === "undefined") {
    return Promise.resolve(null);
  }
  const key = `${src}#${count}`;
  if (stripFramesCache.has(key)) return Promise.resolve(stripFramesCache.get(key));
  if (stripPending.has(key)) return stripPending.get(key);

  const job = new Promise((resolve) => {
    const img = new Image();
    if (isCrossOriginUrl(src)) img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const maxW = 1400;
        const natW = img.naturalWidth || img.width || 1;
        const natH = img.naturalHeight || img.height || 1;
        const scale = Math.min(1, maxW / Math.max(1, natW));
        const w = Math.max(count * 8, Math.round(natW * scale));
        const h = Math.max(8, Math.round(natH * scale));
        const sheet = document.createElement("canvas");
        sheet.width = w;
        sheet.height = h;
        const sctx = sheet.getContext("2d", { willReadFrequently: true });
        if (!sctx) { resolve(null); return; }
        sctx.drawImage(img, 0, 0, w, h);
        const imgData = sctx.getImageData(0, 0, w, h);
        keyStudioBackdropRGBA(imgData.data, w, h);
        stripHorizontalBaselineRGBA(imgData.data, w, h);
        sctx.putImageData(imgData, 0, 0);

        const cuts = findStripCutColumns(imgData.data, w, h, count);
        const frameOf = assignStripPixelFrames(imgData.data, w, h, count, cuts);
        const d = imgData.data;

        // Build per-frame isolated ImageData + noise-proof bounding boxes (ZERO weapon clipping!)
        const framePixels = [];
        const boxes = [];
        let maxCellH = 1;
        let maxCellW = 1;

        for (let i = 0; i < count; i++) {
          const rc = new Int32Array(h);
          const cc = new Int32Array(w);
          for (let y = 0; y < h; y++) {
            const row = y * w;
            for (let x = 0; x < w; x++) {
              if (frameOf[row + x] === i && d[((row + x) << 2) + 3] > 28) {
                rc[y]++; cc[x]++;
              }
            }
          }
          let minX = w, maxX = 0, minY = h, maxY = 0;
          for (let y = 0; y < h; y++) if (rc[y] >= 3) { if (y < minY) minY = y; if (y > maxY) maxY = y; }
          for (let x = 0; x < w; x++) if (cc[x] >= 3) { if (x < minX) minX = x; if (x > maxX) maxX = x; }
          if (maxX <= minX + 4 || maxY <= minY + 4) {
            minX = cuts[i]; maxX = cuts[i + 1] - 1; minY = 0; maxY = h - 1;
          }
          const cw = maxX - minX + 1;
          const ch = maxY - minY + 1;
          if (ch > maxCellH) maxCellH = ch;
          if (cw > maxCellW) maxCellW = cw;
          boxes.push({ minX, minY, cw, ch });
          // Extract strictly pixels belonging to Frame `i` (so overhanging neighbor weapons never bleed in!)
          const isolated = new Uint8ClampedArray(cw * ch * 4);
          for (let ly = 0; ly < ch; ly++) {
            const sy = minY + ly;
            const sRow = sy * w;
            const dRow = ly * cw;
            for (let lx = 0; lx < cw; lx++) {
              const sx = minX + lx;
              if (frameOf[sRow + sx] === i) {
                const so = (sRow + sx) << 2;
                const doff = (dRow + lx) << 2;
                isolated[doff] = d[so];
                isolated[doff + 1] = d[so + 1];
                isolated[doff + 2] = d[so + 2];
                isolated[doff + 3] = d[so + 3];
              }
            }
          }
          framePixels.push(isolated);
        }

        // Normalize all 5 frames onto an identical foot-aligned canvas box (`normW × normH`)
        // so swapping frames keeps feet locked squarely on the arena floor, AND record
        // `scaleBoost` (`normH / refStandingH`) so overhead weapons/slash arcs NEVER shrink the fighter!
        const pad = 4;
        const normW = maxCellW + pad * 2;
        const normH = maxCellH + pad * 2;
        const refStandingH = Math.max(1, boxes[0]?.ch || maxCellH);
        const frames = boxes.map((b, idx) => {
          const cell = document.createElement("canvas");
          cell.width = normW;
          cell.height = normH;
          const cctx = cell.getContext("2d");
          const tmp = document.createElement("canvas");
          tmp.width = b.cw;
          tmp.height = b.ch;
          const tctx = tmp.getContext("2d");
          const idata = tctx.createImageData(b.cw, b.ch);
          idata.data.set(framePixels[idx]);
          tctx.putImageData(idata, 0, 0);
          const dx = Math.round((normW - b.cw) * 0.5);
          const dy = normH - pad - b.ch; // Bottom-align boots on exact shared ground baseline!
          cctx.drawImage(tmp, dx, dy);
          return cell;
        });
        frames.scaleBoost = Math.max(1, Math.min(1.5, normH / refStandingH));

        stripFramesCache.set(key, frames);
        resolve(frames);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  }).finally(() => stripPending.delete(key));

  stripPending.set(key, job);
  return job;
}

export function getSpriteStripFrames(src, count = 5) {
  return buildStripFrames(src, count);
}

/** Synchronous cache read + async warm for 10 FPS (5 frames / 0.5s) Canvas combat & chibi strips. */
export function getSpriteStripFramesSync(src, count = 5) {
  if (!src) return null;
  const key = `${src}#${count}`;
  if (stripFramesCache.has(key)) return stripFramesCache.get(key);
  if (typeof document !== "undefined" && typeof Image !== "undefined") {
    buildStripFrames(src, count);
  }
  return null;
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

const rawImageCache = new Map();
const rawImagePending = new Map();

/** Preload & cache a raw full-bleed artwork image (e.g. 16:9 sakuga macro eye-shot JPEGs) without chroma-keying. */
export function getRawImage(src) {
  if (!src) return Promise.resolve(null);
  if (rawImageCache.has(src)) return Promise.resolve(rawImageCache.get(src));
  if (typeof Image === "undefined") return Promise.resolve(null);
  if (rawImagePending.has(src)) return rawImagePending.get(src);
  const job = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      rawImageCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  }).finally(() => rawImagePending.delete(src));
  rawImagePending.set(src, job);
  return job;
}

/** Synchronous cache read + async warm for 60fps Canvas rendering of raw full-bleed art (e.g. eye cut-ins). */
export function getRawImageSync(src) {
  if (!src) return null;
  if (rawImageCache.has(src)) return rawImageCache.get(src);
  if (typeof Image !== "undefined") getRawImage(src);
  return null;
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
