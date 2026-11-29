# Capscreens & Proof — Isekai 17–18 Redesign, Fight-Motion-Kit MCP Choreography, Expanded Special Arts, Speedups & Property Tests

Branch: `feat/isekai-motion-kit-upgrade` (from `origin/main` @ `c2c6021`)

## Proof Artifacts
- `check-output.txt` — `npm run check` (JS syntax, 263 manifest images, 16 playable heroes, 3 action sheets): **PASS**
- `test-output.txt` — `npm test` (346 tests including 7 property-based fuzz suites): **346/346 PASS**
- `mcp-output.txt` & `mcp-validation-report.json` — `leejpjack-hue/fight-motion-kit` (`hm-studio-mcp`) validation of **1,080 choreography specs** (`36 heroes × 10 actions × 3 stances`) + live `hm_show_patch` / `hm_show_validate` / `hm_export_editable_html`: **PASS**
- `bench-output.txt` — micro-benchmark results:
  - `loadDuelPoses`: `53.21 ms → 1.35 ms` (**39.4× faster**)
  - `loadRoamSheetManifest + loadSheetManifest`: `112.35 ms → 1.62 ms` (**69.4× faster**)
  - `card-combat turns`: `98.59 ms → 65.24 ms` (**1.51× faster**)
  - Boot asset preload cut from 200+ multi-MB PNGs to 20 lightweight boot assets with lazy scene warming; `RoamView` rAF stops completely when idle.
- Redesigned 17–18 isekai anime portraits for all 16 playable heroes under `../assets/isekai/*.jpg` (e.g. `zhao-yun.jpg`, `hu-sanniang.jpg`, `lu-zhishen.jpg`, `lu-bu.jpg`), plus the full 36-hero prompt spec in `../prompts/isekai-youth-character-prompts.json`.
