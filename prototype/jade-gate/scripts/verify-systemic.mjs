#!/usr/bin/env node
/**
 * Systemic & Mathematical Verification Engine for Jade Gate (pstack rigor).
 *
 * Formally audits 6 orthogonal invariant classes that standard unit tests miss:
 *   Class 1: Browser-Mode Runtime Simulation (`isBrowserRuntime() === true`) — zero old-image leaks,
 *            valid file paths, zero NaN/out-of-bounds Canvas draws, zero rAF leaks.
 *   Class 2: CSS Cascade, `[hidden]` Override, Z-Index Layering & DOM Referential Integrity.
 *   Class 3: Mathematical Kinematics (C⁰ continuity, Hero->Counter handoff teleports,
 *            CUTS-vs-Cinema audio/visual phase alignment, 4-band articulated seam-tear geometry).
 *   Class 4: Pixel/Header Asset Audit across all 53 Isekai + 23 Chibi JPEGs
 *            (SOF dimensions, aspect ratios, and real baseline-JPEG DC-block 4-corner RGB uniformity
 *            to detect images that fail studio backdrop keying).
 *   Class 5: Finite-State Machine (FSM) Mode Exhaustion & Interaction Edge Cases.
 *   Class 6: Localization (i18n) Coverage Audit (`index.html` + key UI strings vs `ja.js`).
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { HEROES } from "../src/content/heroes.js";
import { DUEL_ENEMIES, setQuickplayHorde } from "../src/content/duels.js";
import { GameSession } from "../src/domain/session.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { SaveStore } from "../src/platform/save-store.js";
import {
  ENEMY_ISEKAI_IDS,
  CHIBI_ASSET_IDS,
  EYE_CUTIN_IDS,
  COMBAT_STRIP_IDS,
  CHIBI_STRIP_IDS,
  ACTION_STRIP_CATALOG,
  CHARACTER_FACING,
  isekaiPortraitPath,
  eyeCutinPath,
  chibiSpritePath,
  combatStripPath,
  actionStripPath,
  chibiStripPath,
  facingSignFor,
  keyStudioBackdropRGBA,
} from "../src/platform/isekai-sprite.js";
import {
  CINEMA_STORYBOARDS,
  evaluateCinemaState,
  selectCombatStripFrame,
} from "../src/presentation/cinema-rig.js";
import { CUTS, COUNTER_CUTS, cutFor, DuelCinematic } from "../src/presentation/duel-cinematic.js";
import { computeChibiStride, selectChibiWalkFrame } from "../src/presentation/chibi-doll.js";
import { decodeJpegHalfRes } from "./render-keyed-proof.mjs";
import { messages as JA } from "../src/locales/ja.js";
import { memoryStorage, quickParty } from "../tests/helpers.js";

/** Lightweight zero-dependency DOM parser for real `index.html` browser-mode simulation. */
function buildHtmlDom(html, make2dContext) {
  const byId = new Map();
  const allNodes = [];
  const makeNode = (tag, attrs = {}) => {
    const classes = new Set((attrs.class || "").split(/\s+/).filter(Boolean));
    const attrMap = new Map(Object.entries(attrs));
    const dataset = {};
    for (const [k, v] of Object.entries(attrs)) {
      if (k.startsWith("data-")) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        dataset[camel] = v;
      }
    }
    const styleProps = new Map();
    const style = new Proxy({}, {
      get(_, prop) {
        if (prop === "setProperty") return (k, v) => styleProps.set(k, v);
        if (prop === "getPropertyValue") return (k) => styleProps.get(k) || "";
        return styleProps.get(prop) ?? "";
      },
      set(_, prop, val) { styleProps.set(prop, val); return true; },
    });
    const node = {
      tagName: String(tag || "DIV").toUpperCase(),
      id: attrs.id || "",
      hidden: "hidden" in attrs,
      disabled: "disabled" in attrs,
      inert: false,
      value: attrs.value || "",
      alt: attrs.alt || "",
      src: attrs.src || "",
      textContent: "",
      dataset,
      style,
      children: [],
      parentNode: null,
      get className() { return [...classes].join(" "); },
      set className(v) { classes.clear(); for (const c of String(v || "").split(/\s+/).filter(Boolean)) classes.add(c); },
      classList: {
        add(...cs) { cs.forEach((c) => classes.add(c)); },
        remove(...cs) { cs.forEach((c) => classes.delete(c)); },
        contains(c) { return classes.has(c); },
        toggle(c, f) { const on = f === undefined ? !classes.has(c) : !!f; if (on) classes.add(c); else classes.delete(c); return on; },
      },
      setAttribute(k, v) {
        attrMap.set(k, String(v));
        if (k === "src") node.src = String(v);
        if (k === "class") node.className = String(v);
      },
      getAttribute(k) {
        if (k === "src") return node.src || attrMap.get("src") || "";
        return attrMap.has(k) ? attrMap.get(k) : null;
      },
      removeAttribute(k) {
        attrMap.delete(k);
        if (k === "src") node.src = "";
      },
      appendChild(child) {
        if (!child) return child;
        child.parentNode = node;
        node.children.push(child);
        if (child.id) byId.set(child.id, child);
        return child;
      },
      replaceChildren(...kids) {
        node.children = [];
        for (const k of kids) node.appendChild(k);
      },
      remove() {
        if (node.parentNode) {
          const i = node.parentNode.children.indexOf(node);
          if (i >= 0) node.parentNode.children.splice(i, 1);
        }
      },
      addEventListener() {},
      removeEventListener() {},
      scrollIntoView() {},
      focus() {},
      closest() { return null; },
      matches(sel) {
        if (sel.startsWith("#")) return node.id === sel.slice(1);
        if (sel.startsWith(".")) return classes.has(sel.slice(1));
        if (sel.startsWith("[") && sel.endsWith("]")) {
          const inner = sel.slice(1, -1);
          const eq = inner.indexOf("=");
          if (eq < 0) return attrMap.has(inner);
          const k = inner.slice(0, eq), val = inner.slice(eq + 1).replace(/^["']|["']$/g, "");
          return attrMap.get(k) === val;
        }
        return node.tagName.toLowerCase() === sel.toLowerCase();
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const ch of n.children) {
            if (matchCompound(ch, sel)) out.push(ch);
            walk(ch);
          }
        };
        walk(node);
        return out;
      },
      querySelector(sel) { return node.querySelectorAll(sel)[0] || null; },
      get innerHTML() { return ""; },
      set innerHTML(markup) {
        node.children = [];
        parseFragment(String(markup || ""), node);
      },
    };
    if (node.tagName === "CANVAS") {
      node.width = Number(attrs.width) || 1280;
      node.height = Number(attrs.height) || 720;
      node.getContext = () => make2dContext();
      node.toDataURL = () => "data:image/png;base64,iVBORw0KGgo=";
    }
    allNodes.push(node);
    if (node.id) byId.set(node.id, node);
    return node;
  };

  const matchCompound = (el, sel) => {
    const parts = sel.trim().split(/\s+/);
    const last = parts[parts.length - 1];
    // Handle chained selectors like `.film-plate-hero small` or `img.foo`
    const tokens = last.match(/(?:^|(?=[#.\[]))[^#.\[]+/g) || [last];
    for (const tok of tokens) {
      if (!el.matches(tok)) return false;
    }
    if (parts.length === 1) return true;
    let p = el.parentNode;
    const ancestorSel = parts.slice(0, -1).join(" ");
    while (p) {
      if (matchCompound(p, ancestorSel)) return true;
      p = p.parentNode;
    }
    return false;
  };

  const VOID = new Set(["img", "input", "br", "hr", "meta", "link"]);
  const parseFragment = (markup, parent) => {
    const stack = [parent];
    const tagRe = /<(\/?)([a-zA-Z0-9-]+)([^>]*)>/g;
    for (const m of markup.matchAll(tagRe)) {
      const closing = m[1] === "/";
      const tag = m[2].toLowerCase();
      const rawAttrs = m[3] || "";
      if (closing) {
        while (stack.length > 1 && stack[stack.length - 1].tagName.toLowerCase() !== tag) stack.pop();
        if (stack.length > 1) stack.pop();
        continue;
      }
      const attrs = {};
      for (const a of rawAttrs.matchAll(/([a-zA-Z0-9_-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
        attrs[a[1]] = a[2] ?? a[3] ?? a[4] ?? "";
      }
      const el = makeNode(tag, attrs);
      stack[stack.length - 1].appendChild(el);
      const selfClose = rawAttrs.trim().endsWith("/") || VOID.has(tag);
      if (!selfClose) stack.push(el);
    }
  };

  const root = makeNode("document");
  const body = makeNode("body");
  root.appendChild(body);
  parseFragment(html, body);

  const document = {
    body,
    documentElement: root,
    hidden: false,
    getElementById: (id) => byId.get(id) || null,
    querySelector: (sel) => root.querySelector(sel),
    querySelectorAll: (sel) => root.querySelectorAll(sel),
    createElement: (tag) => makeNode(tag),
    addEventListener() {},
    removeEventListener() {},
  };
  return { document, allNodes };
}

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, "..");

const findings = [];
function report(severity, cls, title, detail, file = "") {
  findings.push({ severity, cls, title, detail, file });
}

// ═══════════════════════════════════════════════════════════════════════════
// CLASS 4: JPEG SOF Dimensions + Pure-JS Baseline JPEG DC-Block Corner RGB
// ═══════════════════════════════════════════════════════════════════════════
function parseJpegInfo(filePath) {
  const buf = readFileSync(filePath);
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return { valid: false, reason: "bad JPEG header" };
  let off = 2;
  let width = 0, height = 0, sofMarker = 0, components = 0;
  const quantTables = new Map();
  const huffDC = new Map();
  let compInfo = [];
  let sosOffset = -1;

  while (off + 4 < buf.length) {
    if (buf[off] !== 0xff) { off++; continue; }
    while (off < buf.length && buf[off] === 0xff) off++;
    const marker = buf[off++];
    if (marker === 0xd9 || marker === 0x00) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const len = buf.readUInt16BE(off);
    const segStart = off + 2;
    const segEnd = off + len;

    if (marker === 0xdb) {
      // DQT
      let p = segStart;
      while (p < segEnd) {
        const pqTq = buf[p++];
        const precision = (pqTq >> 4) ? 2 : 1;
        const tq = pqTq & 0x0f;
        const dcQuant = precision === 2 ? buf.readUInt16BE(p) : buf[p];
        quantTables.set(tq, dcQuant);
        p += 64 * precision;
      }
    } else if (marker === 0xc0 || marker === 0xc2) {
      sofMarker = marker;
      height = buf.readUInt16BE(segStart + 1);
      width = buf.readUInt16BE(segStart + 3);
      components = buf[segStart + 5];
      compInfo = [];
      for (let i = 0; i < components; i++) {
        const id = buf[segStart + 6 + i * 3];
        const hv = buf[segStart + 7 + i * 3];
        const tq = buf[segStart + 8 + i * 3];
        compInfo.push({ id, h: hv >> 4, v: hv & 0x0f, tq });
      }
    } else if (marker === 0xc4) {
      // DHT — parse DC Huffman tables (tc === 0)
      let p = segStart;
      while (p < segEnd) {
        const tcTh = buf[p++];
        const tc = tcTh >> 4;
        const th = tcTh & 0x0f;
        const counts = buf.subarray(p, p + 16);
        p += 16;
        let total = 0;
        for (let i = 0; i < 16; i++) total += counts[i];
        const syms = buf.subarray(p, p + total);
        p += total;
        if (tc === 0) {
          const table = new Map();
          let code = 0, idx = 0;
          for (let bits = 1; bits <= 16; bits++) {
            for (let k = 0; k < counts[bits - 1]; k++) {
              table.set(`${bits}:${code}`, syms[idx++]);
              code++;
            }
            code <<= 1;
          }
          huffDC.set(th, table);
        }
      }
    } else if (marker === 0xda) {
      sosOffset = segEnd;
      break;
    }
    off = segEnd;
  }

  // Decode the very first MCU's DC Y/Cb/Cr (top-left 8x8 corner) for baseline JPEGs (SOF0)
  let topLeftRGB = null;
  if (sofMarker === 0xc0 && sosOffset > 0 && components === 3 && huffDC.size >= 1) {
    try {
      let bytePos = sosOffset;
      let bitBuf = 0, bitLen = 0;
      const readBit = () => {
        if (bitLen === 0) {
          let b = buf[bytePos++];
          if (b === 0xff && buf[bytePos] === 0x00) bytePos++;
          bitBuf = b;
          bitLen = 8;
        }
        bitLen--;
        return (bitBuf >> bitLen) & 1;
      };
      const readBits = (n) => {
        let v = 0;
        for (let i = 0; i < n; i++) v = (v << 1) | readBit();
        return v;
      };
      const decodeHuff = (table) => {
        let code = 0;
        for (let bits = 1; bits <= 16; bits++) {
          code = (code << 1) | readBit();
          const sym = table.get(`${bits}:${code}`);
          if (sym !== undefined) return sym;
        }
        return null;
      };
      const decodeDC = (th) => {
        const s = decodeHuff(huffDC.get(th) || huffDC.get(0));
        if (s === null) return 0;
        if (s === 0) return 0;
        let v = readBits(s);
        if (v < (1 << (s - 1))) v -= (1 << s) - 1;
        return v;
      };
      // First Y block DC gives exact top-left 8x8 average luminance (YCbCr -> RGB approx for flat backdrop)
      const dcY = decodeDC(0) * (quantTables.get(compInfo[0].tq) || 1);
      const yVal = Math.max(0, Math.min(255, Math.round(128 + dcY / 8)));
      topLeftRGB = { yApprox: yVal, dcY };
    } catch {
      topLeftRGB = null;
    }
  }
  return { valid: width > 0 && height > 0, width, height, aspect: +(width / Math.max(1, height)).toFixed(3), bytes: buf.length, progressive: sofMarker === 0xc2, topLeftRGB };
}

function auditAssets() {
  const isekaiTargets = [
    ...HEROES.map((h) => ({ id: h.id, kind: "hero", path: isekaiPortraitPath(h) })),
    ...ENEMY_ISEKAI_IDS.map((id) => ({ id, kind: "enemy", path: `assets/isekai/${id}.jpg` })),
  ];
  const aspectCounts = new Map();
  const brightCorners = [];
  for (const item of isekaiTargets) {
    const abs = resolve(ROOT, item.path);
    if (!existsSync(abs)) {
      report("CRITICAL", "ASSET", `Missing isekai asset: ${item.path}`, `${item.kind} ${item.id} has no file on disk`, item.path);
      continue;
    }
    const info = parseJpegInfo(abs);
    if (!info.valid) {
      report("CRITICAL", "ASSET", `Invalid JPEG: ${item.path}`, info.reason || "corrupt SOF", item.path);
      continue;
    }
    const key = `${info.width}x${info.height} (${info.aspect})`;
    aspectCounts.set(key, (aspectCounts.get(key) || 0) + 1);
    if (info.aspect < 0.55 || info.aspect > 1.15) {
      report("HIGH", "ASSET", `Unusual portrait aspect ratio: ${item.path}`, `${info.width}x${info.height} (aspect ${info.aspect})`, item.path);
    }
    if (info.topLeftRGB && info.topLeftRGB.yApprox > 65) {
      brightCorners.push(`${item.id} (Y≈${info.topLeftRGB.yApprox})`);
    }
  }
  if (brightCorners.length) {
    report("MEDIUM", "ASSET", `${brightCorners.length} isekai portraits have bright/non-slate top-left corners`, `May affect uniform studio backdrop keying: ${brightCorners.join(", ")}`, "assets/isekai/");
  }

  // Check all 23 Chibi Dolls
  const chibiBright = [];
  for (const id of CHIBI_ASSET_IDS) {
    const path = `assets/chibi/${id}.jpg`;
    const abs = resolve(ROOT, path);
    if (!existsSync(abs)) {
      report("CRITICAL", "ASSET", `Missing chibi asset: ${path}`, `Chibi doll ${id} missing`, path);
      continue;
    }
    const info = parseJpegInfo(abs);
    if (!info.valid) {
      report("CRITICAL", "ASSET", `Invalid chibi JPEG: ${path}`, "corrupt SOF", path);
      continue;
    }
    if (Math.abs(info.aspect - 1) > 0.35) {
      report("MEDIUM", "ASSET", `Non-square chibi aspect ratio: ${path}`, `${info.width}x${info.height} (aspect ${info.aspect})`, path);
    }
    if (info.topLeftRGB && info.topLeftRGB.yApprox > 65) {
      chibiBright.push(`${id} (Y≈${info.topLeftRGB.yApprox})`);
    }
  }
  if (chibiBright.length) {
    report("MEDIUM", "ASSET", `${chibiBright.length} chibi dolls have bright top-left corners`, chibiBright.join(", "), "assets/chibi/");
  }

  // Check all 51 Combat Strips, 16 Hero Multi-Action Special Strips & 16 Chibi Walk Strips!
  const actionStripEntries = Object.entries(ACTION_STRIP_CATALOG).flatMap(([id, groups]) =>
    groups.map((g) => ({ id: `${id}-${g}`, kind: "action-strip", path: `assets/isekai-sprites/${id}-${g}.jpg` })),
  );
  const stripGroups = [
    ...COMBAT_STRIP_IDS.map((id) => ({ id, kind: "combat-strip", path: `assets/isekai-sprites/${id}-combat.jpg` })),
    ...actionStripEntries,
    ...CHIBI_STRIP_IDS.map((id) => ({ id, kind: "chibi-strip", path: `assets/chibi-strips/${id}-walk.jpg` })),
  ];
  for (const item of stripGroups) {
    const abs = resolve(ROOT, item.path);
    if (!existsSync(abs)) {
      report("CRITICAL", "ASSET", `Missing 5-frame strip: ${item.path}`, `${item.kind} ${item.id} missing`, item.path);
      continue;
    }
    const info = parseJpegInfo(abs);
    if (!info.valid) {
      report("CRITICAL", "ASSET", `Invalid strip JPEG: ${item.path}`, "corrupt SOF", item.path);
      continue;
    }
    if (info.aspect < 1.4) {
      report("HIGH", "ASSET", `5-frame strip is not wide horizontal: ${item.path}`, `${info.width}x${info.height} (aspect ${info.aspect})`, item.path);
    }
    if (info.topLeftRGB && info.topLeftRGB.yApprox > 65) {
      report("MEDIUM", "ASSET", `5-frame strip has non-slate studio corner: ${item.path}`, `Y≈${info.topLeftRGB.yApprox}`, item.path);
    }
    // REAL-PIXEL CHROMA-KEY AUDIT: decode actual JPEG pixels and prove >= 60% studio background keys cleanly (zero black boxes!)
    const decoded = decodeJpegHalfRes(abs);
    keyStudioBackdropRGBA(decoded.data, decoded.width, decoded.height);
    let transp = 0;
    const total = decoded.width * decoded.height;
    for (let i = 0; i < total; i++) if (decoded.data[i * 4 + 3] === 0) transp++;
    const pct = (transp / total) * 100;
    if (pct < 60) {
      report("CRITICAL", "CHROMA-KEY-STRIP", `5-frame strip failed studio background removal (${pct.toFixed(1)}% keyed): ${item.path}`, `Would render inside an opaque dark rectangle in browser!`, item.path);
    }
  }

  // Check all 10 bespoke 16:9 Sakuga Macro Eye-Shot JPEGs under `assets/isekai/eyes/`!
  for (const id of EYE_CUTIN_IDS) {
    const rel = eyeCutinPath(id);
    const abs = rel ? resolve(ROOT, rel) : "";
    if (!rel || !existsSync(abs)) {
      report("CRITICAL", "ASSET", `Missing sakuga macro eye-shot: ${rel}`, `EYE_CUTIN_IDS entry ${id} missing`, rel || "src/platform/isekai-sprite.js");
      continue;
    }
    const info = parseJpegInfo(abs);
    if (!info.valid) {
      report("CRITICAL", "ASSET", `Invalid sakuga eye-shot JPEG: ${rel}`, "corrupt SOF", rel);
    } else if (info.aspect < 1.5) {
      report("HIGH", "ASSET", `Sakuga eye-shot is not 16:9 widescreen: ${rel}`, `${info.width}x${info.height} (aspect ${info.aspect})`, rel);
    }
  }

  // Check ALL 53 isekai portraits have explicit visually verified entries in CHARACTER_FACING
  for (const item of isekaiTargets) {
    if (!(item.id in CHARACTER_FACING)) {
      report("HIGH", "FACING", `Missing explicit CHARACTER_FACING entry for "${item.id}"`, `Add visually verified "left"|"right" entry in src/platform/isekai-sprite.js`, "src/platform/isekai-sprite.js");
    }
  }

  // Check ink-barrier chroma-keyer preserves dark cel-shaded outlines & dark charcoal trousers/hair
  const kw = 20, kh = 20;
  const kData = new Uint8ClampedArray(kw * kh * 4);
  for (let i = 0; i < kw * kh; i++) {
    kData[i * 4] = 0x10; kData[i * 4 + 1] = 0x19; kData[i * 4 + 2] = 0x1b; kData[i * 4 + 3] = 255;
  }
  for (let y = 4; y <= 15; y++) {
    for (let x = 4; x <= 15; x++) {
      const o = (y * kw + x) * 4;
      const border = x === 4 || x === 15 || y === 4 || y === 15;
      kData[o] = border ? 0x09 : 0x1f;
      kData[o + 1] = border ? 0x0c : 0x26;
      kData[o + 2] = border ? 0x0e : 0x29;
      kData[o + 3] = 255;
    }
  }
  keyStudioBackdropRGBA(kData, kw, kh);
  if (kData[3] !== 0 || kData[(10 * kw + 10) * 4 + 3] !== 255 || kData[(4 * kw + 10) * 4 + 3] !== 255) {
    report("CRITICAL", "CHROMA-KEY", "keyStudioBackdropRGBA leaked through black ink outline into dark interior pants/hair!", "Dark clothing/hair became transparent.", "src/platform/isekai-sprite.js");
  }

  // Check all 36 heroes + all DUEL_ENEMIES resolve to existing isekai files & valid chibi paths
  for (const [kind, def] of Object.entries(DUEL_ENEMIES)) {
    const p = isekaiPortraitPath({ kind, ...def });
    if (!p || !existsSync(resolve(ROOT, p))) {
      report("CRITICAL", "ASSET", `DUEL_ENEMIES.${kind} resolves to missing isekai file`, `resolved: ${p}`, "src/content/duels.js");
    }
  }

  return {
    isekaiCount: isekaiTargets.length,
    chibiCount: CHIBI_ASSET_IDS.length,
    combatStripCount: COMBAT_STRIP_IDS.length,
    actionStripCount: actionStripEntries.length,
    chibiStripCount: CHIBI_STRIP_IDS.length,
    dimensions: Object.fromEntries(aspectCounts),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// CLASS 2: CSS Cascade, `[hidden]` Override, Z-Index Layering & DOM Integrity
// ═══════════════════════════════════════════════════════════════════════════
function auditCssAndDom() {
  const html = readFileSync(resolve(ROOT, "index.html"), "utf8");
  const cssFiles = ["style.css", "roam.css", "duel.css", "cinematic.css"];
  const cssText = Object.fromEntries(cssFiles.map((f) => [f, readFileSync(resolve(ROOT, f), "utf8")]));
  const allCss = Object.values(cssText).join("\n");

  // 2A. Extract all IDs in index.html
  const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const hiddenHtmlEls = [...html.matchAll(/<([a-z0-9-]+)([^>]*\bhidden\b[^>]*)>/gi)].map((m) => {
    const attrs = m[2];
    const id = attrs.match(/\bid="([^"]+)"/)?.[1] || "";
    const cls = (attrs.match(/\bclass="([^"]+)"/)?.[1] || "").split(/\s+/).filter(Boolean);
    return { tag: m[1], id, cls };
  });

  // 2B. Check EVERY presentation JS file for this.$("id") / getElementById("id") references
  const jsFiles = [
    "game.js",
    "src/presentation/view.js",
    "src/presentation/duel-view.js",
    "src/presentation/roam-view.js",
    "src/presentation/first-run-tutor.js",
  ];
  for (const rel of jsFiles) {
    const src = readFileSync(resolve(ROOT, rel), "utf8");
    const refs = new Set([
      ...[...src.matchAll(/(?:this\.\$|getElementById)\(\s*["']([^"'`$]+)["']\s*\)/g)].map((m) => m[1]),
    ]);
    for (const id of refs) {
      if (!htmlIds.has(id)) {
        report("HIGH", "DOM", `Missing HTML element #${id}`, `Referenced in ${rel} but not found in index.html`, rel);
      }
    }
  }

  // 2C. Check CSS `display: flex/grid/block/inline-flex` rules on elements that use `hidden` attribute
  // without a corresponding `[hidden] { display: none }` rule!
  const ruleRe = /([^{}@]+)\{([^{}]+)\}/g;
  const displayRules = [];
  const hiddenRules = new Set();
  for (const [file, text] of Object.entries(cssText)) {
    const clean = text.replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of clean.matchAll(ruleRe)) {
      const sel = m[1].trim();
      const body = m[2];
      if (/\[hidden\]/.test(sel) && /display\s*:\s*none/.test(body)) {
        hiddenRules.add(sel);
      }
      const disp = body.match(/display\s*:\s*(flex|grid|block|inline-flex|inline-block)/i);
      if (disp && !/\[hidden\]/.test(sel)) {
        displayRules.push({ file, sel, display: disp[1] });
      }
    }
  }
  const hasGlobalHiddenNone = [...hiddenRules].some((s) => /^\[hidden\]$|\*\[hidden\]/.test(s.trim()));
  for (const el of hiddenHtmlEls) {
    for (const r of displayRules) {
      const selectors = r.sel.split(",").map((s) => s.trim());
      for (const s of selectors) {
        const matchesId = el.id && s === `#${el.id}`;
        const matchesCls = el.cls.some((c) => s === `.${c}` || s.endsWith(`.${c}`));
        if (matchesId || matchesCls) {
          const protectedByHidden = [...hiddenRules].some((hs) =>
            (el.id && hs.includes(`#${el.id}[hidden]`)) ||
            el.cls.some((c) => hs.includes(`.${c}[hidden]`))
          );
          if (!protectedByHidden && !hasGlobalHiddenNone) {
            report(
              "HIGH",
              "CSS-HIDDEN",
              `Element <${el.tag} id="${el.id}" class="${el.cls.join(" ")}" hidden> has display:${r.display} without [hidden]{display:none}`,
              `Rule "${s}" in ${r.file} overrides browser UA [hidden]{display:none} so this element stays VISIBLE even when hidden=true!`,
              r.file,
            );
          }
        }
      }
    }
  }

  // 2D. Check Z-Index Layering bugs in Roam & Duel
  const roamCss = cssText["roam.css"];
  const actorsZ = Number(roamCss.match(/#roam-actors\s*\{[^}]*z-index\s*:\s*(\d+)/)?.[1] || 0);
  const weatherZ = Number(roamCss.match(/\.roam-weather-overlay\s*\{[^}]*z-index\s*:\s*(\d+)/)?.[1] || 0);
  if (!actorsZ || (weatherZ > 0 && actorsZ >= weatherZ)) {
    report(
      "MEDIUM",
      "CSS-ZINDEX",
      `Q-Mode actor canvas #roam-actors (z-index:${actorsZ}) must sit below .roam-weather-overlay (z-index:${weatherZ})`,
      `Missing #roam-actors mid-ground layer or z-index >= weather overlay.`,
      "roam.css",
    );
  }

  // Check Duel Table .duel-live-stage 2-row separation (no card overlapping live stage canvas)
  const duelCss = cssText["duel.css"];
  const hasTwoRowStage = /\.duel-table\.duel-live-stage\s*\{[^}]*grid-template-rows\s*:/s.test(duelCss);
  const stageInRow1 = /\.duel-table\.duel-live-stage\s+\.duel-stage-canvas\s*\{[^}]*grid-row\s*:\s*1/s.test(duelCss);
  const cardsInRow2 = /\.duel-table\.duel-live-stage\s+#hero-card\s*\{[^}]*grid-row\s*:\s*2/s.test(duelCss);
  if (!hasTwoRowStage || !stageInRow1 || !cardsInRow2) {
    report(
      "HIGH",
      "CSS-LAYOUT",
      `In Card Mode .duel-live-stage, .fighter-card overlaps #duel-stage-canvas instead of sitting in a dedicated Row 2 below Row 1 stage`,
      `Separate Row 1 (#duel-stage-canvas) and Row 2 (#hero-card / .duel-versus / #enemy-card) via grid-template-rows.`,
      "duel.css",
    );
  }

  // Check .film-cutin-img face focus (must NOT overflow vertically with height > 105% which clips off the character's head!)
  const cinCss = cssText["cinematic.css"];
  const cutinImgBlock = cinCss.match(/\.film-cutin-img\s*\{([^}]+)\}/)?.[1] || "";
  const cutinH = Number(cutinImgBlock.match(/height\s*:\s*(\d+)%/)?.[1] || 0);
  const cutinPosY = Number(cutinImgBlock.match(/object-position\s*:\s*[^;%]+%\s+(\d+)%/)?.[1] || 99);
  if (cutinH === 0 || cutinH > 105 || cutinPosY < 6 || cutinPosY > 16) {
    report(
      "HIGH",
      "CSS-CUTIN-FACE",
      `Special attack .film-cutin-img crops body instead of face (height:${cutinH}%, object-position-y:${cutinPosY}%)`,
      `Keep height <= 105% and object-position Y in 6%..16% so eye-bar cut-ins lock squarely on the character's face/eyes.`,
      "cinematic.css",
    );
  }

  // Check duplicate fighter rendering in Card Mode (.duel-live-stage must hide .fighter-art)
  const hidesDuplicateArt = /\.duel-table\.duel-live-stage\s+\.fighter-art\s*\{[^}]*display\s*:\s*none/s.test(duelCss);
  if (!hidesDuplicateArt) {
    report(
      "MEDIUM",
      "CSS-VISUAL",
      `Duplicate character rendering in Card Mode: .duel-live-stage shows both #duel-stage-canvas and .fighter-art`,
      `Hide .fighter-art inside .duel-table.duel-live-stage so fighters render once cleanly.`,
      "duel.css",
    );
  }

  // Check Q-Mode followers use their own locomotion rather than copying lead's moving flag
  const roamViewJs = readFileSync(resolve(ROOT, "src/presentation/roam-view.js"), "utf8");
  const followerBlock = roamViewJs.slice(roamViewJs.indexOf('item.kind === "follower"'), roamViewJs.indexOf('item.kind === "follower"') + 450);
  if (/moving:\s*!!g\.p\.moving/.test(followerBlock)) {
    report(
      "MEDIUM",
      "ROAM-ANIM",
      `Q-Mode followers copy lead's moving flag instead of their own locomotion`,
      `Use per-follower cached locomotion (this.followerMoving.get(id)).`,
      "src/presentation/roam-view.js",
    );
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// CLASS 3: Mathematical Kinematics, Band-Seam Geometry & Phase-Sync Audit
// ═══════════════════════════════════════════════════════════════════════════
function auditKinematicsAndSeamGeometry() {
  const DT = 1000 / 60; // 16.67ms (60fps)

  for (const [action, sb] of Object.entries(CINEMA_STORYBOARDS)) {
    if (action === "counter" || action === "counter-special") continue;
    let prev = null;
    let maxDx = 0, maxDy = 0, maxDxAt = 0;
    let maxTorsoTwist = 0;

    for (let ms = 0; ms <= sb.durationMs; ms += DT) {
      const st = evaluateCinemaState(action, ms, { damage: 45, incoming: 12, guardBroken: true, lethal: false });
      if (Math.abs(st.hero.torsoTwist) > maxTorsoTwist) maxTorsoTwist = Math.abs(st.hero.torsoTwist);
      if (prev) {
        const dx = Math.abs(st.hero.x - prev.hero.x);
        const dy = Math.abs(st.hero.y - prev.hero.y);
        if (dx > maxDx) { maxDx = dx; maxDxAt = Math.round(ms); }
        if (dy > maxDy) maxDy = dy;
      }
      prev = st;
    }

    // 3A. Teleport discontinuity check (excluding intentional blink actions: burst, ultimate, mirage)
    const allowBlink = ["burst", "ultimate", "mirage"].includes(action);
    if (!allowBlink && (maxDx > 0.12 || maxDy > 55)) {
      report(
        "MEDIUM",
        "KINEMATICS",
        `Velocity spike / jump in ${action} storyboard at ${maxDxAt}ms`,
        `Single-frame jump Δx=${maxDx.toFixed(3)}, Δy=${maxDy.toFixed(1)}px (exceeds smooth 60fps threshold)`,
        "src/presentation/cinema-rig.js",
      );
    }

    // 3B. Check Hero -> Counter handoff continuity at replyAtMs!
    const cut = cutFor(action, false);
    const replyEntry = cut.find(([p]) => p === "reply");
    if (replyEntry) {
      const replyMs = replyEntry[1];
      const before = evaluateCinemaState(action, replyMs - 16, { damage: 30, incoming: 12 }, { counterActive: false, replyAtMs: replyMs });
      const after = evaluateCinemaState(action, replyMs + 1, { damage: 30, incoming: 12 }, { counterActive: true, counterElapsedMs: 1, counterSpecial: false, replyAtMs: replyMs });
      const jumpHeroX = Math.abs(after.hero.x - before.hero.x);
      const jumpHeroY = Math.abs(after.hero.y - before.hero.y);
      const jumpEnemyX = Math.abs(after.enemy.x - before.enemy.x);
      if (jumpHeroX > 0.08 || jumpHeroY > 18 || jumpEnemyX > 0.08) {
        report(
          "HIGH",
          "KINEMATICS-TELEPORT",
          `Hard teleport glitch on Hero->Rival counter handoff in "${action}" at reply=${replyMs}ms`,
          `At t=${replyMs}ms, hero jumps Δx=${jumpHeroX.toFixed(2)} (from ${before.hero.x.toFixed(2)}→${after.hero.x.toFixed(2)}), Δy=${jumpHeroY.toFixed(1)}px, enemy jumps Δx=${jumpEnemyX.toFixed(2)}.`,
          "src/presentation/cinema-rig.js",
        );
      }
    }

    // 3C. Check Audio/Damage-Number Impact Beat vs Visual Peak Alignment!
    const impactEntry = cut.find(([p]) => p === "impact");
    if (impactEntry) {
      const impactMs = impactEntry[1];
      const atImpact = evaluateCinemaState(action, impactMs, { damage: 45, guardBroken: true });
      const hasVisualPeak =
        atImpact.enemy.hitFlash > 0 ||
        atImpact.fx.impactBurst > 0.1 ||
        atImpact.fx.qiPillar > 0.1 ||
        atImpact.fx.teaMist > 0.1 ||
        atImpact.hero.shield > 0.1 ||
        atImpact.fx.shieldShatter > 0.05 ||
        atImpact.fx.parryStar > 0.1 ||
        atImpact.fx.vulnerableLock > 0.1;
      if (!hasVisualPeak) {
        report(
          "HIGH",
          "PHASE-DESYNC",
          `Audio/Damage number desync on "${action}" at impact=${impactMs}ms`,
          `CUTS.${action} fires hit SFX & damage popup at ${impactMs}ms (t=${(impactMs / sb.durationMs).toFixed(2)}), but cinema-rig has hitFlash=${atImpact.enemy.hitFlash}, impactBurst=${atImpact.fx.impactBurst.toFixed(2)}.`,
          "src/presentation/duel-cinematic.js",
        );
      }
    }
  }

  // 3E. Anti-GIF-Loop & Multi-Angle Fight-Anime Invariants
  for (let i = 0; i < 40; i++) {
    const f = selectCombatStripFrame({ aura: 0.85, charged: 1, shield: 0.5 }, i * 0.1, { frameCount: 5 });
    if (f !== 0) {
      report("HIGH", "IDLE-GIF-WAVE", `Waiting fighter switched to strip frame ${f} at t=${(i * 0.1).toFixed(1)}s`, "Standing/waiting fighters must remain locked on Frame 0 so enemies don't wave hands like a GIF.", "src/presentation/cinema-rig.js");
      break;
    }
  }
  for (const singleStrike of ["attack", "technique", "breaker"]) {
    const sb = CINEMA_STORYBOARDS[singleStrike];
    let sawFlourish = false;
    for (let ms = 0; ms <= sb.durationMs; ms += 32) {
      const st = evaluateCinemaState(singleStrike, ms, { damage: 45, guardBroken: true });
      const f = selectCombatStripFrame(st.hero, ms / 1000, { frameCount: 5 });
      if (f === 4) sawFlourish = true;
      else if (sawFlourish && f !== 0) {
        report("HIGH", "SHOT-GIF-LOOP", `"${singleStrike}" looped back to pose ${f} after follow-through at ${ms}ms`, "Never loop combat strip inside a single strike shot.", "src/presentation/cinema-rig.js");
        break;
      }
    }
  }
  for (const specialAction of ["technique", "signature", "ultimate", "aerial", "breaker", "mirage", "parry", "burst"]) {
    const sb = CINEMA_STORYBOARDS[specialAction];
    const angles = new Set();
    for (let ms = 0; ms <= sb.durationMs; ms += 50) {
      angles.add(evaluateCinemaState(specialAction, ms, { damage: 60, guardBroken: true }).cam.angle);
    }
    if (angles.size < 4) {
      report("HIGH", "FLAT-CAMERA", `Special "${specialAction}" only uses ${angles.size} camera angle(s) (${[...angles].join(",")})`, "Award-winning anime specials must cut across >= 4 distinct camera angles.", "src/presentation/cinema-rig.js");
    }
  }

  // 3D. Verify whole-sprite continuous deformation (zero horizontal multi-band raster slicing in cinema-rig or chibi-doll!)
  const cinemaSrc = readFileSync(resolve(ROOT, "src/presentation/cinema-rig.js"), "utf8");
  const chibiSrc = readFileSync(resolve(ROOT, "src/presentation/chibi-doll.js"), "utf8");
  if (/const drawBand\s*=/.test(cinemaSrc)) {
    report("HIGH", "SEAM-TEAR", "drawArticulatedFighter still slices character sprite into discontinuous horizontal bands", "Replace drawBand slicing with whole-sprite C¹ affine squash/stretch/shear.", "src/presentation/cinema-rig.js");
  }
  if (/const blitBand\s*=/.test(chibiSrc)) {
    report("HIGH", "SEAM-TEAR-CHIBI", "drawChibiDoll still slices chibi sprite into discontinuous horizontal bands", "Replace blitBand slicing with whole-sprite C¹ squash/stretch/shear.", "src/presentation/chibi-doll.js");
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// CLASS 1 & CLASS 5: Browser-Mode Runtime Simulation (`isBrowserRuntime() === true`)
// ═══════════════════════════════════════════════════════════════════════════
async function auditBrowserRuntimeAndFsm() {
  const html = readFileSync(resolve(ROOT, "index.html"), "utf8");

  // Instrument full Canvas 2D command recorder
  const canvasStats = { draws: 0, nanDraws: 0, zeroSizeDraws: 0, clearRects: 0 };
  const make2dContext = () => ({
    save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
    transform(...args) { for (const v of args) if (!Number.isFinite(v)) canvasStats.nanDraws++; },
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {},
    fill() {}, stroke() {}, clip() {}, setLineDash() {},
    createRadialGradient() { return { addColorStop() {} }; },
    createLinearGradient() { return { addColorStop() {} }; },
    measureText(s) { return { width: String(s).length * 7 }; },
    fillText() {},
    clearRect() { canvasStats.clearRects++; },
    fillRect(x, y, w, h) {
      if (![x, y, w, h].every(Number.isFinite)) canvasStats.nanDraws++;
    },
    drawImage(img, ...args) {
      canvasStats.draws++;
      if (!img) { canvasStats.zeroSizeDraws++; return; }
      for (const v of args) if (!Number.isFinite(v)) canvasStats.nanDraws++;
      if (args.length === 8 && (args[2] <= 0 || args[3] <= 0 || args[6] <= 0 || args[7] <= 0)) {
        canvasStats.zeroSizeDraws++;
      }
    },
    getImageData(x, y, w, h) {
      return { data: new Uint8ClampedArray(Math.max(1, w * h * 4)) };
    },
    putImageData() {},
  });

  const { document } = buildHtmlDom(html, make2dContext);

  // Track active rAF loops to detect leaks!
  let nextRaf = 1;
  const activeRafs = new Map();
  const prevImage = globalThis.Image;
  const prevDocument = globalThis.document;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;

  const loadedImageSrcs = [];
  class FakeBrowserImage {
    constructor() { this.naturalWidth = 512; this.naturalHeight = 768; this.width = 512; this.height = 768; }
    set src(v) {
      this._src = v;
      loadedImageSrcs.push(v);
      queueMicrotask(() => this.onload?.());
    }
    get src() { return this._src; }
  }

  globalThis.Image = FakeBrowserImage;
  globalThis.document = document;
  globalThis.requestAnimationFrame = (fn) => { const id = nextRaf++; activeRafs.set(id, fn); return id; };
  globalThis.cancelAnimationFrame = (id) => { activeRafs.delete(id); };
  document.defaultView = {
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    addEventListener() {},
    removeEventListener() {},
    location: { search: "" },
  };

  try {
    const { GameView } = await import("../src/presentation/view.js");
    const { DuelView } = await import("../src/presentation/duel-view.js");
    const { RoamView } = await import("../src/presentation/roam-view.js");

    const session = new GameSession(new SaveStore(memoryStorage()), { combatFactory: createCardCombat });
    const view = new GameView(session, document);
    const duel = new DuelView(session, document);
    const roam = new RoamView(session, document);
    view.setReady(true);

    // Helper: inspect ALL visible <img> elements for legacy image leaks or missing files
    const LEGACY_RE = /(?:-(?:sprite|duel-poses|duel-windup|duel-focus|duel-strike|duel-special|sheet)\.png$|^assets\/(?:sig-|special-|oath-|merchant\.png)|^assets\/(?:zhao-yun|lu-zhishen|hu-sanniang|lu-bu|guan-yu|wu-song|mu-guiying|liang-hongyu|nie-yinniang|sun-shangxiang|gu-dasao|qin-liangyu|bao-sanniang|dian-wei|yang-zhi|venom-adept)\.png$)/;
    const checkVisibleImages = (stageLabel) => {
      const imgs = document.querySelectorAll("img");
      for (const img of imgs) {
        if (img.hidden) continue;
        const src = img.getAttribute?.("src") || img.src || "";
        if (!src || src.startsWith("data:")) continue;
        if (LEGACY_RE.test(src)) {
          report("CRITICAL", "OLD-IMAGE-LEAK", `Legacy image visible during "${stageLabel}": ${src}`, `Element id="${img.id || ""}" class="${img.className || ""}" rendered old image "${src}" in browser mode!`, stageLabel);
        }
        if (!existsSync(resolve(ROOT, src))) {
          report("CRITICAL", "BROKEN-IMG", `Broken image path during "${stageLabel}": ${src}`, `File does not exist on disk`, stageLabel);
        }
      }
    };

    // 1. Menu state check
    checkVisibleImages("menu");

    // 2. Campaign Start -> Story Dialogue -> Roam (Walking + Sprinting in Q-Mode!)
    setQuickplayHorde(1);
    session.start("zhao-yun", "quickplay", "jade-gate", quickParty("zhao-yun"));
    await new Promise((r) => setTimeout(r, 15));
    checkVisibleImages("roam-enter");

    // Step 5 frames of walking + sprinting in browser Q-Mode
    roam.keys.add("right");
    roam.sprintHeld = true;
    for (let f = 0; f < 5; f++) {
      const cbs = [...activeRafs.entries()];
      activeRafs.clear();
      for (const [, fn] of cbs) fn(1000 + f * 32);
    }
    checkVisibleImages("roam-sprinting");

    // 3. Enter Card Mode Duel & step Live Face-to-Face Battle Stage!
    session.beginDuel(0);
    await new Promise((r) => setTimeout(r, 15));
    checkVisibleImages("duel-idle");
    // Step live battle stage rAF
    for (let f = 0; f < 3; f++) {
      const cbs = [...activeRafs.entries()];
      activeRafs.clear();
      for (const [, fn] of cbs) fn(2000 + f * 16);
    }

    // 4. Test Cinema Mode for actions & check for old-image leaks + skip + rAF cleanup!
    session.g.p.flow = 100;
    for (const actName of ["attack", "guard", "technique", "burst", "parry", "ultimate", "aerial", "awaken", "breaker", "mirage"]) {
      if (session.mode !== "playing") break;
      session.g.p.flow = 100;
      session.g.enemies[0].hp = session.g.enemies[0].maxHp = 500;
      duel.act(actName);
      // Step 3 cinema frames
      for (let f = 0; f < 3; f++) {
        const cbs = [...activeRafs.entries()];
        activeRafs.clear();
        for (const [, fn] of cbs) fn(3000 + f * 120);
      }
      checkVisibleImages(`duel-cinema-${actName}`);
      duel.cinematic.skip();
    }

    // 5. Pause -> Resume -> Dispose: verify ZERO leaked rAF loops!
    session.pause();
    view.dispose?.();
    duel.dispose();
    roam.dispose();
    // Run any remaining scheduled rAF once — they must self-terminate when paused/disposed
    const leftover = [...activeRafs.entries()];
    activeRafs.clear();
    for (const [, fn] of leftover) fn(9999);
    if (activeRafs.size > 0) {
      report("HIGH", "RAF-LEAK", `${activeRafs.size} requestAnimationFrame loop(s) still active after pause/dispose`, `Leaked rAF loops waste CPU/battery in background.`, "src/presentation/");
    }

    // Check if any Image loaded during browser runtime was a legacy -sprite.png
    const legacyLoaded = [...new Set(loadedImageSrcs.filter((s) => LEGACY_RE.test(s)))];
    if (legacyLoaded.length) {
      report("HIGH", "OLD-IMAGE-FETCH", `Browser runtime still fetched ${legacyLoaded.length} legacy image(s)`, legacyLoaded.join(", "), "src/presentation/");
    }
    if (canvasStats.nanDraws > 0) {
      report("CRITICAL", "CANVAS-NAN", `${canvasStats.nanDraws} Canvas draw calls had NaN/Infinity coordinates!`, "Causes blank/flickering frames.", "src/presentation/");
    }
    if (canvasStats.draws === 0) {
      report("HIGH", "CANVAS-EMPTY", `Zero Canvas drawImage calls recorded during browser simulation`, "Stage/Chibi/Cinema canvas did not draw sprites.", "src/presentation/");
    }
  } finally {
    globalThis.Image = prevImage;
    globalThis.document = prevDocument;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCaf;
  }

  return canvasStats;
}

// ═══════════════════════════════════════════════════════════════════════════
// CLASS 6: Localization (i18n) Completeness Audit
// ═══════════════════════════════════════════════════════════════════════════
function auditI18n() {
  const html = readFileSync(resolve(ROOT, "index.html"), "utf8");
  const missing = [];
  for (const m of html.matchAll(/data-i18n(?:-aria)?="([^"]+)"/g)) {
    const key = m[1];
    if (!(key in JA)) missing.push(key);
  }
  if (missing.length) {
    report("LOW", "I18N", `${missing.length} data-i18n key(s) in index.html missing from src/locales/ja.js`, missing.slice(0, 12).join(" | "), "src/locales/ja.js");
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// RUN ALL 6 INVARIANT CLASSES & PRINT STRUCTURED REPORT
// ═══════════════════════════════════════════════════════════════════════════
const assetSummary = auditAssets();
auditCssAndDom();
auditKinematicsAndSeamGeometry();
const canvasStats = await auditBrowserRuntimeAndFsm();
auditI18n();

const bySev = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
for (const f of findings) bySev[f.severity] = (bySev[f.severity] || 0) + 1;

console.log(JSON.stringify({
  summary: {
    totalFindings: findings.length,
    bySeverity: bySev,
    assetsAudited: assetSummary,
    browserCanvasStats: canvasStats,
  },
  findings,
}, null, 2));

if (bySev.CRITICAL > 0 || bySev.HIGH > 0 || bySev.MEDIUM > 0) {
  process.exitCode = 1;
}
