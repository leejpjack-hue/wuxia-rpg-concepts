/**
 * Property-based & fuzz tests for Jade Gate (deterministic seeded PRNG, zero external deps).
 * Verifies invariants across randomized combat sequences, all 36 isekai 17–18 heroes,
 * all 8 duel actions + 3 combat stances, fight-motion-kit curves/micro-frames/cuts,
 * roam physics/camera bounds, and save-store corruption resilience.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { HEROES, heroById } from "../src/content/heroes.js";
import { isekaiProfileFor } from "../src/content/isekai-profiles.js";
import { specialArtsFor, COMBAT_STANCES, STANCE_IDS } from "../src/content/special-arts.js";
import { ACTION_MOTION_SPECS, motionSpecFor } from "../src/content/fight-motion-choreography.js";
import {
  CAMERA_PRESET_CURVES,
  VALID_EASES,
  VALID_CUTS,
  VALID_MOODS,
  cameraEase,
  evaluateCameraPose,
  resolveMicroFrameAt,
  resolveCutTransition,
  motionKitPhaseVars,
} from "../src/platform/motion-kit-runtime.js";
import { GameSession } from "../src/domain/session.js";
import { createCardCombat } from "../src/domain/card-combat.js";
import { SaveStore } from "../src/platform/save-store.js";
import { WORLD, VIEWPORT, smoothCamera, resolveBlockers, BLOCKERS } from "../src/domain/ground.js";
import { DuelCinematic, CUTS } from "../src/presentation/duel-cinematic.js";
import { memoryStorage, quickParty } from "./helpers.js";
import { setQuickplayHorde } from "../src/content/duels.js";

/** Deterministic Mulberry32 PRNG for reproducible property-based fuzzing. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const randInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));

test("PROPERTY: all 36 heroes satisfy 17–18 isekai character redesign invariants", () => {
  assert.equal(HEROES.length, 36);
  for (const hero of HEROES) {
    assert.equal(heroById(hero.id), hero, `O(1) heroById must match ${hero.id}`);
    assert.ok(hero.age === 17 || hero.age === 18, `${hero.id} age must be 17 or 18 (got ${hero.age})`);
    const profile = isekaiProfileFor(hero);
    assert.equal(profile.style, "isekai-anime");
    assert.equal(profile.age, hero.age);
    assert.ok(profile.isekaiClass.length >= 4, `${hero.id} needs an isekaiClass`);
    assert.ok(profile.isekaiClassJa.length >= 2, `${hero.id} needs a Japanese isekaiClassJa`);
    assert.match(profile.auraColor, /^#[0-9a-fA-F]{6}$/, `${hero.id} auraColor must be hex`);
    assert.ok(profile.promptSpec && profile.promptSpec.includes(String(hero.age)), `${hero.id} promptSpec must encode age`);
    if (!hero.hidden) {
      assert.ok(hero.isekaiArt, `${hero.id} playable hero must carry isekaiArt`);
      assert.ok(existsSync(new URL(`../${hero.isekaiArt}`, import.meta.url)), `${hero.id} isekaiArt missing on disk`);
    }
    const arts = specialArtsFor(hero.id);
    for (const key of ["burst", "parry", "ultimate"]) {
      assert.ok(arts[key]?.name, `${hero.id} missing ${key} special art`);
      assert.ok(arts[key].flow >= 5 && arts[key].flow <= 80, `${hero.id}.${key} flow out of bounds`);
    }
  }
});

test("PROPERTY: fight-motion-kit cameraEase, micro-frames, cuts & phase vars stay finite for 1,000 random samples", () => {
  const rng = mulberry32(20261129);
  // Boundary & range invariants for every ease curve
  for (const ease of VALID_EASES) {
    assert.equal(cameraEase(ease, 0), 0, `${ease}(0) must be 0`);
    assert.equal(cameraEase(ease, 1), 1, `${ease}(1) must be 1`);
    assert.equal(cameraEase(ease, -5), 0, `${ease}(-5) must clamp to 0`);
    assert.equal(cameraEase(ease, 9), 1, `${ease}(9) must clamp to 1`);
  }

  const actions = Object.keys(ACTION_MOTION_SPECS);
  const phases = ["prepare", "focus", "strike", "impact", "reply", "counter-focus", "counter", "counter-impact"];
  for (let i = 0; i < 1000; i++) {
    const hero = pick(rng, HEROES);
    const action = pick(rng, actions);
    const stance = pick(rng, STANCE_IDS);
    const phase = pick(rng, phases);
    const u = rng() * 1.4 - 0.2;
    const dur = 0.05 + rng() * 2.5;
    const side = rng() < 0.5 ? 1 : -1;

    const spec = motionSpecFor(hero.id, action, stance);
    assert.ok(CAMERA_PRESET_CURVES[spec.camera.preset], `valid preset ${spec.camera.preset}`);
    assert.ok(VALID_EASES.includes(spec.camera.ease), `valid ease ${spec.camera.ease}`);
    assert.ok(VALID_CUTS.includes(spec.cut.preset), `valid cut ${spec.cut.preset}`);
    assert.ok(VALID_MOODS.includes(spec.mood), `valid mood ${spec.mood}`);

    const pose = evaluateCameraPose(spec.camera, u, dur, side);
    for (const k of ["x", "y", "s", "r"]) {
      assert.ok(Number.isFinite(pose[k]), `pose.${k} finite`);
    }
    assert.ok(pose.s >= 1, `camera scale must never shrink below 1 (got ${pose.s})`);

    const mf = resolveMicroFrameAt(spec.microFrames, rng() * dur, dur, 24);
    if (mf) {
      for (const k of ["dx", "dy", "sx", "sy", "skewX", "rotDeg"]) {
        assert.ok(Number.isFinite(mf[k]), `microFrame.${k} finite`);
      }
      assert.ok(mf.sx > 0.5 && mf.sy > 0.5, "micro-frame scale stays positive");
    }

    const cut = resolveCutTransition(spec.cut, u);
    assert.ok(cut && cut.peak >= 0 && cut.peak <= 1, "cut peak in [0, 1]");

    const vars = motionKitPhaseVars(spec, phase, side);
    assert.ok(vars && Number.isFinite(vars.hitstopMs) && vars.hitstopMs >= 0);
    assert.ok(Number.isFinite(vars.angleDeg) && Number.isFinite(vars.recoilPx));
  }
});

test("PROPERTY: randomized card-combat fuzzing (300 duels × all 36 heroes × all 8 actions + 3 stances + curios) preserves invariants & preview accuracy", () => {
  setQuickplayHorde(1);
  const rng = mulberry32(991731);
  const allActions = ["attack", "guard", "technique", "tea", "signature", "burst", "parry", "ultimate", "invalid-action"];
  const curioPool = ["jade-pendant", "twin-irons", "qiang-feather", "monk-beads", "river-charm", "shadow-sash", "venom-vial", "rending-fang"];
  let totalValidTurns = 0;

  for (let trial = 0; trial < 300; trial++) {
    const hero = pick(rng, HEROES);
    const g = new GameSession(new SaveStore(memoryStorage()), { combatFactory: createCardCombat });
    if (hero.recruitedOnly) g.profile.recruits.push(hero.id);
    g.start(hero.id, "quickplay", "jade-gate", quickParty(hero.id));
    // Randomly grant 0-3 curios before duel starts
    g.g.curios = curioPool.filter(() => rng() < 0.25);
    g.beginDuel(0);

    // Randomly apply initial Flow/HP states and focus
    g.g.p.flow = randInt(rng, 0, 100);
    g.g.p.hp = randInt(rng, 15, g.g.p.maxHp);
    g.g.enemies[0].focus = randInt(rng, 0, 3);
    const stance = pick(rng, STANCE_IDS);
    assert.equal(g.combat.setStance(stance), true);

    for (let step = 0; step < 18 && g.mode === "playing"; step++) {
      if (rng() < 0.25) {
        g.combat.setStance(pick(rng, STANCE_IDS));
      }
      const action = pick(rng, allActions);
      const snap = JSON.stringify({
        turns: g.g.turns,
        hp: g.g.p.hp,
        flow: g.g.p.flow,
        enemyHp: g.g.enemies[0]?.hp,
        tea: g.g.duel.tea,
      });

      const prev = g.combat.preview(action);
      const enemyBefore = g.g.enemies[0];
      const enemyHadStatus = !!(g.g.duel.status.enemy.bleed || g.g.duel.status.enemy.poison);
      const heroHadStatus = !!(g.g.duel.status.hero.bleed || g.g.duel.status.hero.poison);
      const enemyWasMend = g.combat.intent(enemyBefore)?.kind === "mend";

      const acted = g.combat.act(action, { silent: true });

      // Invariant 1: preview null iff act returns false
      assert.equal(acted, prev !== null, `trial=${trial} hero=${hero.id} action=${action}: preview/act mismatch`);

      if (!acted) {
        // Invariant 2: rejected action mutates NOTHING
        const after = JSON.stringify({
          turns: g.g.turns,
          hp: g.g.p.hp,
          flow: g.g.p.flow,
          enemyHp: g.g.enemies[0]?.hp,
          tea: g.g.duel.tea,
        });
        assert.equal(after, snap, `rejected action ${action} mutated duel state!`);
        continue;
      }

      totalValidTurns++;
      // Invariant 3: HP and Flow are always finite integers clamped inside bounds
      assert.ok(Number.isFinite(g.g.p.hp) && g.g.p.hp >= 0 && g.g.p.hp <= g.g.p.maxHp, `HP out of bounds: ${g.g.p.hp}`);
      assert.ok(Number.isFinite(g.g.p.flow) && g.g.p.flow >= 0 && g.g.p.flow <= 100, `Flow out of bounds: ${g.g.p.flow}`);

      // Invariant 4: preview damage matches actual damage dealt
      assert.equal(g.g.duel.lastDamage, prev.damage, `trial=${trial} hero=${hero.id} action=${action} stance=${g.g.duel.stance}: preview damage mismatch`);

      // Invariant 5: lethal preview never suffers counterattack damage
      if (prev.lethal) {
        assert.equal(g.g.duel.lastIncoming, 0, "defeated rival must never retaliate");
      } else if (!enemyWasMend && !heroHadStatus && !enemyHadStatus && g.mode === "playing") {
        // Invariant 6: preview incoming matches actual incoming damage when no mend/status tick intervened
        assert.equal(g.g.duel.lastIncoming, prev.incoming, `trial=${trial} hero=${hero.id} action=${action}: preview incoming mismatch`);
      }
    }
  }
  assert.ok(totalValidTurns >= 500, `expected >= 500 fuzzed valid turns, got ${totalValidTurns}`);
});

test("PROPERTY: DuelCinematic random-beat cancellation never leaks callbacks, poses, or motion-kit attributes", () => {
  const rng = mulberry32(424242);
  const actions = ["attack", "guard", "tea", "technique", "signature", "burst", "parry", "ultimate"];

  function makeFakeDom() {
    const makeNode = () => {
      const classes = new Set();
      const props = new Map();
      const node = {
        hidden: false,
        src: "",
        textContent: "",
        dataset: {},
        style: {
          backgroundImage: "",
          backgroundRepeat: "",
          backgroundSize: "",
          backgroundPosition: "",
          aspectRatio: "",
          setProperty(k, v) { props.set(k, v); },
          getPropertyValue(k) { return props.get(k) || ""; },
        },
        classList: {
          add(c) { classes.add(c); },
          remove(c) { classes.delete(c); },
          toggle(c, f) { if (f === undefined ? !classes.has(c) : f) classes.add(c); else classes.delete(c); },
          contains(c) { return classes.has(c); },
        },
        setAttribute() {},
        removeAttribute(k) { if (k === "src") node.src = ""; },
        getAttribute(k) { return k === "src" ? node.src : null; },
        appendChild() {},
      };
      return node;
    };
    const root = makeNode();
    const parts = {
      ".film-hero": makeNode(),
      ".film-enemy": makeNode(),
      ".film-title": makeNode(),
      ".film-caption": makeNode(),
      ".film-number": makeNode(),
      ".film-seal": makeNode(),
      ".film-action-art": makeNode(),
      ".film-plate-hero small": makeNode(),
      ".film-plate-hero b": makeNode(),
      ".film-plate-enemy small": makeNode(),
      ".film-plate-enemy b": makeNode(),
    };
    root.querySelector = (sel) => parts[sel] || makeNode();
    return {
      document: { createElement: () => root },
      table: { appendChild() {} },
      root,
      parts,
    };
  }

  for (let i = 0; i < 80; i++) {
    const { document, table, root, parts } = makeFakeDom();
    const scheduled = [];
    const timeline = {
      timers: [],
      generation: 0,
      cancel() { this.generation++; scheduled.length = 0; },
      play(cut, beat, complete) {
        this.cancel();
        const gen = this.generation;
        beat(cut[0][0], 0);
        for (let k = 1; k < cut.length; k++) {
          const [name, ms] = cut[k];
          scheduled.push(() => {
            if (gen !== this.generation) return;
            if (name === "end") { this.cancel(); complete(); } else beat(name, ms);
          });
        }
      },
    };
    const cin = new DuelCinematic(document, table, () => {}, (x) => x, timeline);
    const hero = pick(rng, HEROES.filter((h) => !h.hidden));
    const action = pick(rng, actions);
    const reduced = rng() < 0.15;
    let completed = 0;
    cin.play(
      action,
      hero,
      { name: "Rival", kind: "guard", art: "guard-sprite", type: "guard" },
      { damage: 25, incoming: rng() < 0.5 ? 12 : 0, lethal: false, heal: 0, stunned: false, intent: rng() < 0.3 ? "special" : "strike", stance: pick(rng, STANCE_IDS) },
      reduced,
      () => { completed++; },
    );

    const cancelEarly = rng() < 0.5;
    if (cancelEarly) {
      const stepsBeforeCancel = randInt(rng, 0, Math.max(0, scheduled.length - 2));
      for (let s = 0; s < stepsBeforeCancel && scheduled.length; s++) scheduled.shift()();
      cin.cancel();
      // Firing stale callbacks after cancel must not complete
      while (scheduled.length) scheduled.shift()();
      assert.equal(completed, 0, "cancelled cinematic must never invoke complete()");
      assert.equal(root.hidden, true);
      assert.equal(root.dataset.mkCut, undefined);
      assert.equal(parts[".film-hero"].classList.contains("duel-pose"), false);
    } else {
      while (scheduled.length) scheduled.shift()();
      assert.equal(completed, 1, "completed cinematic must invoke complete() exactly once");
      assert.equal(root.hidden, true);
    }
  }
});

test("PROPERTY: roam physics, blocker resolution & camera stay finite and bounded across 500 random steps", () => {
  const rng = mulberry32(771122);
  let cam = null;
  let pos = { x: 640, y: 500 };

  for (let i = 0; i < 500; i++) {
    const dt = 0.005 + rng() * 0.095;
    const nx = pos.x + (rng() - 0.5) * 420;
    const ny = pos.y + (rng() - 0.5) * 420;
    pos = resolveBlockers(nx, ny, 18, pos, BLOCKERS);
    assert.ok(Number.isFinite(pos.x) && Number.isFinite(pos.y), "resolved position finite");
    assert.ok(pos.x >= 0 && pos.x <= WORLD.width, `x within world: ${pos.x}`);
    assert.ok(pos.y >= 0 && pos.y <= WORLD.height, `y within world: ${pos.y}`);

    cam = smoothCamera(cam, pos, dt);
    assert.ok(Number.isFinite(cam.x) && Number.isFinite(cam.y), "camera finite");
    assert.ok(cam.x >= 0 && cam.x <= WORLD.width - VIEWPORT.width, `cam.x out of bounds: ${cam.x}`);
    assert.ok(cam.y >= 0 && cam.y <= WORLD.height - VIEWPORT.height, `cam.y out of bounds: ${cam.y}`);
  }
});

test("PROPERTY: SaveStore never throws on corrupt, truncated, or fuzzed storage payloads", () => {
  const rng = mulberry32(314159);
  const corruptPayloads = [
    "", "null", "[]", "42", "{bad json", "{\"version\":999,\"wallet\":\"NaN\"}",
    "{\"version\":2,\"wallet\":-999,\"settings\":{\"language\":\"xx\",\"masterVolume\":99}}",
    "{\"version\":2,\"records\":{\"zhao-yun\":{\"best\":\"oops\",\"wins\":-5}},\"checkpoint\":{\"heroId\":\"missing\"}}",
  ];
  for (let i = 0; i < 40; i++) {
    const raw = i < corruptPayloads.length
      ? corruptPayloads[i]
      : JSON.stringify({
          version: randInt(rng, -2, 10),
          wallet: rng() < 0.5 ? "bad" : randInt(rng, -1000, 10000),
          settings: rng() < 0.5 ? null : { language: pick(rng, ["ja", "en", "zz", 123]), masterVolume: rng() * 5 - 2 },
        });
    const storage = memoryStorage();
    storage.setItem("blades-profile-v2", raw);
    const store = new SaveStore(storage);
    const profile = store.load();
    assert.ok(profile && typeof profile === "object");
    assert.ok(["ja", "en"].includes(profile.settings.language));
    assert.ok(Number.isFinite(profile.wallet) && profile.wallet >= 0);
  }
});

test("PROPERTY: expanded special motions (burst/parry/ultimate) and combat stances behave deterministically and respect Flow/focus rules", () => {
  setQuickplayHorde(1);
  for (const heroId of ["zhao-yun", "lu-zhishen", "hu-sanniang", "lu-bu"]) {
    const g = new GameSession(new SaveStore(memoryStorage()), { combatFactory: createCardCombat });
    g.start(heroId, "quickplay", "jade-gate", quickParty(heroId));
    g.beginDuel(0);
    g.g.enemies[0].hp = g.g.enemies[0].maxHp = 800;

    // Gale stance strictly increases attack damage over Jade stance
    g.combat.setStance("jade");
    const jadePrev = g.combat.preview("attack");
    g.combat.setStance("gale");
    const galePrev = g.combat.preview("attack");
    assert.ok(galePrev.damage > jadePrev.damage, `${heroId}: gale stance must boost attack damage`);

    // Burst costs 15 Flow and pierces enemy guard
    g.g.enemies[0].move = 2; // guard intent
    g.g.p.flow = 14;
    assert.equal(g.combat.act("burst", { silent: true }), false, "burst requires 15 Flow");
    g.g.p.flow = 20;
    const burstPrev = g.combat.preview("burst");
    assert.ok(burstPrev && burstPrev.damage > 0);
    assert.equal(g.combat.act("burst", { silent: true }), true);
    assert.equal(g.g.duel.lastDamage, burstPrev.damage);

    // Parry reduces incoming damage >= 85% and refunds Flow
    g.g.enemies[0].move = 1; // heavy strike
    g.g.p.flow = 15;
    g.combat.setStance("mirror");
    const parryPrev = g.combat.preview("parry");
    assert.ok(parryPrev && parryPrev.incoming <= Math.ceil(g.combat.intent().damage * 0.15) + 1);
    assert.equal(g.combat.act("parry", { silent: true }), true);
    assert.equal(g.g.duel.lastIncoming, parryPrev.incoming);

    // Ultimate costs 60 Flow, shatters focus, and deals massive damage
    g.g.enemies[0].focus = 3;
    g.g.p.flow = 59;
    assert.equal(g.combat.act("ultimate", { silent: true }), false, "ultimate requires 60 Flow");
    g.g.p.flow = 65;
    const ultPrev = g.combat.preview("ultimate");
    assert.ok(ultPrev.damage >= g.g.p.damage * 2.5, `${heroId}: ultimate must hit hard`);
    assert.equal(g.combat.act("ultimate", { silent: true }), true);
    assert.equal(g.g.duel.lastDamage, ultPrev.damage);
    assert.ok(g.g.enemies[0].focus <= 1, "ultimate shatters rival focus");
  }
});
