#!/usr/bin/env node
/**
 * Authors and validates Jade Gate fight actions through `leejpjack-hue/fight-motion-kit`
 * `hm-studio-mcp` (`hm_catalog_list`, `hm_show_validate`, `hm_show_patch`, `hm_export_editable_html`).
 *
 * Usage:
 *   node scripts/author-fight-motions-mcp.mjs [--kit /path/to/fight-motion-kit] [--out capscreens-isekai-motion]
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { HEROES } from "../src/content/heroes.js";
import { ACTION_MOTION_SPECS, motionSpecFor } from "../src/content/fight-motion-choreography.js";
import { CAMERA_PRESET_CURVES, VALID_CUTS, VALID_EASES, VALID_MOODS } from "../src/platform/motion-kit-runtime.js";

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const argVal = (flag, fallback) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const kitDir = resolve(argVal(
  "--kit",
  "/home/leejpjack/.gemini/antigravity-cli/brain/ba2985a8-98b3-49b4-8cd0-13a7437f2b6c/scratch/fight-motion-kit",
));
const outDir = resolve(argVal("--out", "capscreens-isekai-motion"));
mkdirSync(outDir, { recursive: true });

if (!existsSync(resolve(kitDir, "mcp/hm-studio-mcp/tools.cjs"))) {
  throw new Error(`fight-motion-kit MCP not found at ${kitDir}`);
}

const { createToolset } = require(resolve(kitDir, "mcp/hm-studio-mcp/tools.cjs"));
const toolset = createToolset({ workspaceRoot: kitDir, repoRoot: kitDir });

const catalog = await toolset.callTool("hm_catalog_list", {});
const liveCameras = new Set(catalog.camera.presets.map((p) => p.id));
const liveEases = new Set(catalog.camera.eases);
const liveFx = new Set(catalog.fx.map((f) => f.id));
const liveCuts = new Set([
  ...catalog.cuts.gold.map((c) => c.id),
  ...catalog.cuts.extended.map((c) => c.id),
]);
const liveMoods = new Set(catalog.mood.map((m) => m.id));
const liveDensities = new Set(catalog.density.profiles);
const liveMicroActions = new Set(catalog.density.actions);
const liveImpacts = new Set(catalog.impact.archetypes.map((a) => a.id));

const verifiedSpecs = [];
const actions = Object.keys(ACTION_MOTION_SPECS);
const stances = ["jade", "gale", "mirror"];

for (const hero of HEROES) {
  for (const action of actions) {
    for (const stance of stances) {
      const spec = motionSpecFor(hero.id, action, stance);
      if (!liveCameras.has(spec.camera.preset))
        throw new Error(`Invalid camera preset for ${spec.id}: ${spec.camera.preset}`);
      if (!liveEases.has(spec.camera.ease))
        throw new Error(`Invalid camera ease for ${spec.id}: ${spec.camera.ease}`);
      if (!liveCuts.has(spec.cut.preset))
        throw new Error(`Invalid cut preset for ${spec.id}: ${spec.cut.preset}`);
      if (!liveMoods.has(spec.mood))
        throw new Error(`Invalid mood for ${spec.id}: ${spec.mood}`);
      if (!liveDensities.has(spec.densityProfile))
        throw new Error(`Invalid densityProfile for ${spec.id}: ${spec.densityProfile}`);
      if (!liveImpacts.has(spec.impact.archetype))
        throw new Error(`Invalid impact archetype for ${spec.id}: ${spec.impact.archetype}`);
      for (const mf of spec.microFrames) {
        if (!liveMicroActions.has(mf.action))
          throw new Error(`Invalid micro-frame action for ${spec.id}: ${mf.action}`);
      }
      for (const fx of spec.fxHooks) {
        if (!liveFx.has(fx))
          throw new Error(`Invalid FX hook for ${spec.id}: ${fx}`);
      }
      if (!CAMERA_PRESET_CURVES[spec.camera.preset])
        throw new Error(`Missing runtime curve for ${spec.camera.preset}`);
      if (!VALID_EASES.includes(spec.camera.ease))
        throw new Error(`Missing runtime ease for ${spec.camera.ease}`);
      if (!VALID_CUTS.includes(spec.cut.preset))
        throw new Error(`Missing runtime cut for ${spec.cut.preset}`);
      if (!VALID_MOODS.includes(spec.mood))
        throw new Error(`Missing runtime mood for ${spec.mood}`);
      verifiedSpecs.push(spec.id);
    }
  }
}

// Now run real hm_show_patch + hm_show_validate + hm_export_editable_html through the MCP server
// on a scratch copy inside fight-motion-kit workspace to produce a verified playable showcase.
const patchRel = "work/jade-gate-isekai-fight.motion.json";
const htmlRel = "work/jade-gate-isekai-fight.html";
mkdirSync(resolve(kitDir, "work"), { recursive: true });

const zhaoBurst = motionSpecFor("zhao-yun", "burst", "gale");
const zhaoParry = motionSpecFor("zhao-yun", "parry", "mirror");
const zhaoUlt = motionSpecFor("zhao-yun", "ultimate", "jade");

const patched = await toolset.callTool("hm_show_patch", {
  path: "public/shows/daiyu-wang-five-seconds.json",
  out_path: patchRel,
  operations: [
    { op: "set_mood", mood: zhaoUlt.mood, intensity: 0.6, motes: true },
    { op: "apply_motion_density", profile: "sakuga_dense" },
    { op: "set_clip_camera", clip_index: 0, preset: zhaoBurst.camera.preset, ease: zhaoBurst.camera.ease, intensity: zhaoBurst.camera.intensity },
    { op: "set_clip_cut", clip_index: 1, preset: zhaoBurst.cut.preset, dur_s: zhaoBurst.cut.dur_s, dir: 1 },
    { op: "set_clip_camera", clip_index: 2, preset: zhaoParry.camera.preset, ease: zhaoParry.camera.ease, intensity: zhaoParry.camera.intensity },
    { op: "set_clip_cut", clip_index: 3, preset: zhaoParry.cut.preset, dur_s: zhaoParry.cut.dur_s, dir: 1 },
    { op: "set_clip_camera", clip_index: 6, preset: zhaoUlt.camera.preset, ease: zhaoUlt.camera.ease, intensity: zhaoUlt.camera.intensity },
    { op: "set_clip_cut", clip_index: 7, preset: zhaoUlt.cut.preset, dur_s: zhaoUlt.cut.dur_s, dir: 1 },
    { op: "add_clip_fx", clip_index: 7, type: "hit_pink", t_rel: 0.14 },
  ],
});

const validation = await toolset.callTool("hm_show_validate", { path: patchRel });
if (!validation.ok) {
  throw new Error(`hm_show_validate failed: ${JSON.stringify(validation.errors)}`);
}

const exported = await toolset.callTool("hm_export_editable_html", {
  path: patchRel,
  out_html: htmlRel,
});
if (!exported.ok) {
  throw new Error(`hm_export_editable_html failed: ${JSON.stringify(exported)}`);
}

const report = {
  mcpServer: "fight-motion-kit-mcp (leejpjack-hue/fight-motion-kit)",
  verifiedAt: new Date().toISOString(),
  heroesVerified: HEROES.length,
  actionsVerified: actions.length,
  stancesVerified: stances.length,
  totalChoreographySpecsVerified: verifiedSpecs.length,
  mcpPatchOk: patched.ok,
  mcpValidateOk: validation.ok,
  mcpValidateErrors: validation.errors || [],
  mcpExportHtmlOk: exported.ok,
  mcpExportHtmlBytes: exported.bytes || exported.html_bytes || 0,
  sampleValidatedSpecs: {
    "zhao-yun:burst:gale": zhaoBurst,
    "zhao-yun:parry:mirror": zhaoParry,
    "zhao-yun:ultimate:jade": zhaoUlt,
    "hu-sanniang:ultimate:jade": motionSpecFor("hu-sanniang", "ultimate", "jade"),
    "lu-zhishen:ultimate:jade": motionSpecFor("lu-zhishen", "ultimate", "jade"),
    "lu-bu:ultimate:jade": motionSpecFor("lu-bu", "ultimate", "jade"),
  },
};

writeFileSync(resolve(outDir, "mcp-validation-report.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({
  ok: true,
  heroesVerified: report.heroesVerified,
  totalChoreographySpecsVerified: report.totalChoreographySpecsVerified,
  mcpValidateOk: report.mcpValidateOk,
  mcpExportHtmlOk: report.mcpExportHtmlOk,
}, null, 2));
