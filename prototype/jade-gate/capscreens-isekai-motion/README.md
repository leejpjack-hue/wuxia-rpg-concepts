# Capscreens & Proof — Complete 48/48 Isekai 17–18 Asset & Sprite Overhaul + Card Mode Fight-Motion-Kit Upgrade (12 Actions)

Branch: `feat/all-isekai-assets-and-card-actions` (from `origin/main` @ `14a24e6`)

## Proof Artifacts
- `check-output.txt` — `npm run check` (JS syntax, 263 manifest images, 16 playable heroes, 3 action sheets): **PASS**
- `test-output.txt` — `npm test` (347 tests including 8 property-based fuzz suites covering all 48 isekai portraits, `keyStudioBackdropRGBA` corner flood-fill pixel math, and 320 randomized 12-action card duels): **347/347 PASS (0 fail)**
- `mcp-output.txt` & `mcp-validation-report.json` — `leejpjack-hue/fight-motion-kit` (`hm-studio-mcp`) validation of **1,512 choreography specs** (`36 heroes × 14 actions × 3 stances`) + live `hm_show_patch` / `hm_show_validate` / `hm_export_editable_html`: **PASS**
- `bench-output.txt` — micro-benchmark results:
  - `loadDuelPoses`: `1.52 ms` (4,000 ops)
  - `loadRoamSheetManifest + loadSheetManifest`: `5.47 ms` (669 ops)
  - `roam 60Hz ticks (40-rival Quick Play)`: `9.66 ms` (90 ops)
  - `card-combat turns (500 duels)`: `65.69 ms` (1,250 ops)

## Visual & Gameplay Assets Verified
- **48/48 17–18 cel-shaded Japanese isekai anime portraits** under `../assets/isekai/*.jpg`:
  - 16 playable heroes (`zhao-yun.jpg` .. `venom-adept.jpg`)
  - 20 Hall of Twenty / hidden heroes (`jia-zheng.jpg` .. `zhao-min.jpg`, also updated on `../assets/<id>.jpg`)
  - 11 non-hero rivals & bosses + wandering merchant (`guard.jpg`, `archer.jpg`, `warden.jpg`, `shadow-assassin.jpg`, `skiff-archer.jpg`, `night-heron.jpg`, `canglan-monk.jpg`, `lu-bu-rival.jpg`, `jade-sentinel.jpg`, `meridian-acolyte.jpg`, `sovereign.jpg`, `merchant.jpg`)
- **Live transparent anime sprite cutouts** (`src/platform/isekai-sprite.js`) applied across Roam (`#roam-hero`, `.roam-follower`, `.roam-rival`), Card Mode hero/enemy cards (`duel-view.js`), Card Mode Duel Cinematics (`duel-cinematic.js`), Dialogue & Merchant portraits (`view.js`), and Art Collection (`gallery.html`).
- **Card Mode Fight-Motion-Kit Upgrade & 12 Selectable Actions**:
  - Live `fight-motion-kit` camera matrix (`--mk-cam-x/y/s/r`), 24fps micro-frames, afterimage ghost clones, and procedural `<canvas class="film-fx-canvas">` FX layer (focus beams, curved whip slash arcs, directional starbursts, shockwaves, sparks).
  - 4 new Card Mode actions (`9` Aerial Sky-Step + Vulnerable, `0` 0-Flow Spirit Awaken + Qi Charge, `Q` 2× Guard-Break Crusher, `R` 100%-Dodge Phantom Mirage Step + Bleed) + live Combo Counter badge.
