# Capscreens & Proof — Issue #179: Zero Old-Image Leaks, 1.4s–4.8s 60fps Cinema Fights, Face-to-Face Stage & Cute Q-Mode Chibi Walking + Sprint

Branch: `feat/issue-179-cinema-chibi-overhaul` (includes PR #178 + full Issue #179 implementation)

## Proof Artifacts
- `check-output.txt` — `npm run check` (JS syntax, 263 manifest images, 16 playable heroes, 3 action sheets): **PASS**
- `verify-output.txt` — `npm run verify` (6-class mathematical & systemic verifier across browser-mode runtime, CSS cascade/z-index/layout, 60fps C⁰ kinematics & phase-sync, 53 isekai + 23 chibi JPEG headers/corners, FSM, and i18n): **0 findings (0 CRITICAL / 0 HIGH / 0 MEDIUM / 0 LOW; 118 browser Canvas draws, 0 NaN, 0 old-image leaks, 0 rAF leaks)**
- `test-output.txt` — `npm test` (348 tests including 9 property-based fuzz suites): **348/348 PASS (0 fail)**
- `mcp-output.txt` & `mcp-validation-report.json` — `leejpjack-hue/fight-motion-kit` (`hm-studio-mcp`) validation of **1,512 choreography specs** (`36 heroes × 14 actions × 3 stances`) + live `hm_show_patch` / `hm_show_validate` / `hm_export_editable_html`: **PASS**
- `bench-output.txt` — micro-benchmark results:
  - `loadDuelPoses`: `1.54 ms` (4,000 ops)
  - `loadRoamSheetManifest + loadSheetManifest`: `5.00 ms` (669 ops)
  - `roam 60Hz ticks (40-rival Quick Play)`: `12.71 ms` (90 ops)
  - `card-combat turns (500 duels)`: `64.84 ms` (1,250 ops)

## Issue #179 Deliverables Verified
1. **Zero Old-Image Leaks**
   - **53/53 17–18 Isekai portraits** (`36 heroes + 17 distinct rivals/NPCs` including new `bandit.jpg`, `pugilist.jpg`, `ashen-priest.jpg`, `gate-shield.jpg`, `halberdier.jpg` under `../assets/isekai/`).
   - Fixed `DuelView.render()` & `DuelCinematic.cast()` render flicker (never assigns legacy `-sprite.png` in browser runtime), fixed `isekai-sprite.js` `crossOrigin` taint hazard & added rim color decontamination, hid legacy `sig-*.png` / `special-*.png` / `oath-*.png` in browser runtime, updated `game.js` boot preloader & `trailer.html` + `trailer-view.js`.
2. **1.4s–4.8s 60fps Articulated Card Mode Cinema Fights** (`src/presentation/cinema-rig.js`, `duel-cinematic.js`, `cinematic.css`)
   - Continuous 60fps 4-band articulated anime fighter puppet (legs, waist/coat, torso/arms, head/hair) + motion-smear afterimage echoes + weapon swing arcs + anime eye-bar cut-ins (`.film-cutin`) + B&W sakuga impact frames + 14-shard shield shatter (`breaker`) + airborne launch (`aerial`) + 3-clone decoy burst (`mirage`) + Qi pillar (`awaken`) + quick-skip button (`Skip ⏭` / Space).
   - Fixed CSS specificity collision on `.film-camera`.
3. **Face-to-Face Card Mode Orientation & Live Battle Stage** (`duel-view.js`, `duel.css`, `isekai-sprite.js`)
   - Explicit `CHARACTER_FACING` & `facingSignFor(ref, "right" | "left")` guarantee Hero (left) faces **Right →** and Rival (right) faces **← Left** across the shared live 60fps `#duel-stage-canvas` battle stage and fighter cards.
4. **Cute Q-Mode Chibi Doll Walking & Qinggong Sprint** (`assets/chibi/*.jpg`, `src/presentation/chibi-doll.js`, `src/domain/roam.js`, `roam-view.js`, `roam.css`)
   - **23 hand-crafted 2-head Q-Mode Chibi Dolls** (`16 playable heroes + 7 iconic rivals/bosses`) + auto-synthesized cute 2-head chibi dolls for all remaining characters, with 3-band bouncy walk/sprint animation and `Q-Doll: ON` default toggle.
   - Real **Sprint (`Shift` hold / `#roam-sprint` button / double-tap Wind-Step burst)** (`495 px/s`), Qinggong Stamina gauge, footstep dust puffs, sprint speed-afterimages, and `!` enemy aggro indicators.
5. **Visual Polish**
   - Fighting-game delayed lag HP/Flow drain bars, 3-tier color-coded 12-action deck with Flow-ready & Tactical-recommend pulses, stance-reactive hero idle auras, and ambient per-act particles (bamboo leaves, blossoms, embers).
   - Visual spot-checks verified (`assets/isekai/bandit.jpg`, `assets/chibi/zhao-yun.jpg`, `assets/chibi/hu-sanniang.jpg`, `assets/chibi/lu-bu.jpg`, `assets/chibi/sovereign.jpg`).
