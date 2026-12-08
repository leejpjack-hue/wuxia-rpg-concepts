import {
  trailerFrame,
  TRAILER_DURATION,
  TRAILER_GRACE_CAST,
  TRAILER_POWER_CAST,
  TRAILER_ACTION_STRIPS,
} from '../content/trailer.js';
import { loadDuelPoses, applyDuelPose } from '../platform/duel-poses.js';
import { loadRoamSheetManifest, sampleAnim, applySheetFrame } from '../platform/sheet-anim.js';
import {
  applyIsekaiCutoutToImg,
  getCutoutCanvas,
  getSpriteStripFrames,
  getSpriteStripFramesSync,
} from '../platform/isekai-sprite.js';

const identities = {
  'zhao-yun': {
    ja: ['白龍 · 常山の誓い', '趙雲', '疾風槍術 · 蒼龍一閃'],
    en: ['THE WHITE DRAGON', 'ZHAO YUN', 'GALE SPEAR · AZURE DRAGON'],
  },
  'hu-sanniang': {
    ja: ['柔倩 · 紅月双刀', '扈三娘', '百花繚乱 · 舞う刃と柔き光'],
    en: ['CRIMSON GRACE · TWIN SABERS', 'HU SANNIANG', 'BLOSSOM DANCE · SILK & STEEL'],
  },
  'lu-zhishen': {
    ja: ['剛烈 · 花和尚の覇', '魯智深', '天地轟く禅杖 · 群雄激突'],
    en: ['THE FLOWER MONK', 'LU ZHISHEN', 'THUNDER STAFF · UNBROKEN MIGHT'],
  },
  'mu-guiying': {
    ja: ['柔倩 · 桜花戦姫', '穆桂英', '舞い散る桜 · 伝説を継ぐ者'],
    en: ['BLOSSOM GENERAL', 'MU GUIYING', 'PETAL LANCE · RADIANT VALOR'],
  },
};

const locations = {
  river: { ja: '幽篁夜渡 / 柔倩と蒼龍の竹林', en: 'WHISPERING BAMBOO · SILK & STEEL' },
  mountain: { ja: '滄嵐絶頂 / 群雄激突の雲海', en: 'MOUNT CANGLAN · STORM OF STYLES' },
  citadel: { ja: '天脈城 / 百花群雄、最終決戦', en: 'IMPERIAL MERIDIAN · LEGENDS CONVERGE' },
};

const GRACE_MOODS = new Set(['grace', 'grace-run', 'grace-oath', 'hothouse', 'legend']);
const POWER_MOODS = new Set(['ignite', 'power', 'fury', 'eyeclash', 'clash', 'surge', 'overdrive', 'fury-run', 'imperial-run', 'legend']);

// Deterministic seeded particles for zero-jitter clock-sampled petals & energy sparks.
const PETALS = Array.from({ length: 28 }, (_, i) => ({
  seed: i * 1.37 + 0.4,
  x0: ((i * 197 + 43) % 1000) / 1000,
  y0: ((i * 313 + 71) % 1000) / 1000,
  speedX: 0.045 + (i % 5) * 0.014,
  speedY: 0.09 + (i % 4) * 0.025,
  size: 7 + (i % 5) * 2.6,
  spin: (i % 2 ? 1 : -1) * (1.8 + (i % 4) * 0.7),
  hue: i % 3 === 0 ? '#ffd7ea' : i % 3 === 1 ? '#ff9cc4' : '#ffe9cc',
}));

const STREAKS = Array.from({ length: 26 }, (_, i) => ({
  x0: ((i * 223 + 17) % 1000) / 1000,
  y0: ((i * 157 + 89) % 1000) / 1000,
  speed: 0.42 + (i % 5) * 0.14,
  len: 75 + (i % 4) * 42,
  width: 1.4 + (i % 3) * 0.9,
  colorIdx: i % 4,
}));

function drawSakuraPetal(ctx, x, y, size, angle, color, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.shadowColor = '#ff8fb8';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.bezierCurveTo(size * 0.85, -size * 0.65, size * 0.78, size * 0.55, 0, size * 0.95);
  ctx.bezierCurveTo(-size * 0.78, size * 0.55, -size * 0.85, -size * 0.65, 0, -size);
  ctx.fill();
  ctx.restore();
}

function drawSilkRibbons(ctx, w, h, t, alphaBoost = 1) {
  // Graceful sweeping celestial S-ribbons positioned along lower robes & upper sky corners so faces stay 100% clear!
  const ribbons = [
    { y0: 0.90, y1: 0.64, y2: 0.78, y3: 0.56, amp: 34, phase: 0.0, width: 14, c0: 'rgba(255,158,196,0)', c1: 'rgba(255,176,214,0.28)', c2: 'rgba(255,232,190,0.34)' },
    { y0: 0.72, y1: 0.86, y2: 0.66, y3: 0.84, amp: 28, phase: 2.1, width: 11, c0: 'rgba(229,164,255,0)', c1: 'rgba(229,164,255,0.24)', c2: 'rgba(255,176,208,0.30)' },
    { y0: 0.10, y1: 0.07, y2: 0.14, y3: 0.09, amp: 14, phase: 4.0, width: 9, c0: 'rgba(255,212,138,0)', c1: 'rgba(255,218,150,0.20)', c2: 'rgba(142,240,216,0.22)' },
  ];
  for (const r of ribbons) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const grad = ctx.createLinearGradient(0, h * r.y0, w, h * r.y3);
    grad.addColorStop(0, r.c0);
    grad.addColorStop(0.28, r.c1);
    grad.addColorStop(0.68, r.c2);
    grad.addColorStop(1, r.c0);
    ctx.globalAlpha = Math.min(0.9, 0.76 * alphaBoost);
    ctx.strokeStyle = grad;
    ctx.lineCap = 'round';

    const p0y = h * r.y0 + Math.sin(t * 2.0 + r.phase) * r.amp;
    const c1y = h * r.y1 + Math.cos(t * 2.3 + r.phase + 1.1) * (r.amp * 1.2);
    const c2y = h * r.y2 + Math.sin(t * 1.8 + r.phase + 2.4) * (r.amp * 1.2);
    const p3y = h * r.y3 + Math.cos(t * 2.1 + r.phase + 3.4) * r.amp;

    ctx.lineWidth = r.width;
    ctx.beginPath();
    ctx.moveTo(-40, p0y);
    ctx.bezierCurveTo(w * 0.33, c1y, w * 0.66, c2y, w + 40, p3y);
    ctx.stroke();

    // Soft pearl-gold silk edge highlight
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255,244,230,0.38)';
    ctx.beginPath();
    ctx.moveTo(-40, p0y - r.width * 0.38);
    ctx.bezierCurveTo(w * 0.33, c1y - r.width * 0.38, w * 0.66, c2y - r.width * 0.38, w + 40, p3y - r.width * 0.38);
    ctx.stroke();
    ctx.restore();
  }
}

function drawSpeedStreaks(ctx, w, h, t, mood, energyBoost = 1) {
  const palette = mood === 'grace' || mood === 'grace-oath'
    ? ['#ffd4e8', '#ffd89b', '#e5a4ff', '#fff7e8']
    : mood === 'fury' || mood === 'fury-run'
      ? ['#ffb84d', '#ff5e78', '#c484ff', '#fff0c8']
      : ['#7cf5e2', '#ffd87a', '#ff7ba5', '#c484ff'];
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const s of STREAKS) {
    const prog = (s.x0 + t * s.speed) % 1.25 - 0.12;
    const x = prog * w;
    const y = ((s.y0 + t * s.speed * 0.28) % 1.15 - 0.08) * h;
    const angle = -0.34;
    const dx = Math.cos(angle) * s.len * (0.7 + energyBoost * 0.6);
    const dy = Math.sin(angle) * s.len * (0.7 + energyBoost * 0.6);
    const grad = ctx.createLinearGradient(x - dx, y - dy, x + dx, y + dy);
    const col = palette[s.colorIdx];
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, col);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = Math.min(0.85, 0.36 * energyBoost);
    ctx.strokeStyle = grad;
    ctx.lineWidth = s.width;
    ctx.beginPath();
    ctx.moveTo(x - dx, y - dy);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawStripFighter(ctx, frames, frameIdx, cx, bottomY, targetH, facingSign, glowColor) {
  if (!frames || !frames.length) return;
  const cell = frames[Math.max(0, Math.min(frames.length - 1, frameIdx))];
  if (!cell || !cell.width || !cell.height) return;
  const boost = frames.scaleBoost || 1;
  const drawH = targetH * Math.min(1.36, boost);
  const drawW = drawH * (cell.width / cell.height);
  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.scale(facingSign, 1);
  if (glowColor) {
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 24;
  }
  ctx.drawImage(cell, -drawW * 0.5, -drawH, drawW, drawH);
  ctx.restore();
}

/** All movement is sampled from audio time. Pausing freezes every visual and canvas layer. */
export class TrailerView {
  constructor(document, manifest) {
    this.document = document;
    this.$ = id => document.getElementById(id);
    this.screen = this.$('screen');
    this.shots = [...this.screen.querySelectorAll('[data-shot]')];
    this.portraits = [...this.screen.querySelectorAll('[data-focus]')];
    this.cutoutImgs = [...this.screen.querySelectorAll('img[data-cutout]')];
    this.canvas = this.$('trailer-fx');
    this.ctx = this.canvas?.getContext?.('2d') || null;
    this.heroPoses = loadDuelPoses(manifest, 'zhao-yun');
    this.walk = loadRoamSheetManifest(manifest, 'zhao-yun');
    this.assetFiles = [
      ...new Set([
        this.heroPoses?.file,
        ...(this.walk?.frameFiles || []),
        ...TRAILER_ACTION_STRIPS.map(s => s.src),
      ].filter(Boolean)),
    ];
    for (let i = 0; i < 32; i++) {
      const spark = document.createElement('i');
      spark.style.cssText = `--x:${(i * 3.18) % 99}%;--drift:${i % 2 ? 7 : -6}`;
      this.$('embers').append(spark);
    }
    this.sparks = [...this.$('embers').children];
    this.track = document.querySelector('.track');
    this.strips = { 'zhao-yun': null, 'hu-sanniang': null, 'lu-bu': null };
    this._visualsReady = false;
  }

  /** Pre-key all transparent character cutouts and pre-slice the 5-frame Sakuga battle strips. */
  async preloadVisuals() {
    const isBrowser = typeof Image !== 'undefined' && typeof document !== 'undefined';
    if (!isBrowser) return;
    const uniqueCutouts = [...new Set(this.cutoutImgs.map(img => img.dataset.cutout).filter(Boolean))];
    await Promise.all([
      ...uniqueCutouts.map(src => getCutoutCanvas(src).catch(() => null)),
      ...TRAILER_ACTION_STRIPS.map(async strip => {
        const frames = await getSpriteStripFrames(strip.src, 5).catch(() => null);
        if (frames) this.strips[strip.id] = frames;
      }),
    ]);
    for (const img of this.cutoutImgs) {
      applyIsekaiCutoutToImg(img, img.dataset.cutout);
    }
    this._visualsReady = true;
  }

  _syncStripCache() {
    if (typeof Image === 'undefined' || typeof document === 'undefined') return false;
    for (const strip of TRAILER_ACTION_STRIPS) {
      if (!this.strips[strip.id]) {
        const cached = getSpriteStripFramesSync(strip.src, 5);
        if (cached) this.strips[strip.id] = cached;
      }
    }
    return !!(this.strips['zhao-yun'] && this.strips['hu-sanniang'] && this.strips['lu-bu']);
  }

  drawSakugaCanvas(frame, reduced) {
    const ctx = this.ctx;
    const canvas = this.canvas;
    if (!ctx || !canvas) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (reduced) return;

    const { time, scene, shot, effects, shotProgress } = frame;
    const mood = shot.mood || 'legend';

    // 1. Flowing luminous silk ribbons (柔倩 grace signature)
    if (GRACE_MOODS.has(mood)) {
      const boost = mood === 'grace' || mood === 'grace-oath' ? 1.15 : mood === 'grace-run' ? 0.95 : 0.72;
      drawSilkRibbons(ctx, w, h, time, boost);
    }

    // 2. High-energy kinetic diagonal speed streaks
    if (POWER_MOODS.has(mood)) {
      const boost = mood === 'clash' || mood === 'overdrive' || mood === 'fury' ? 1.35 : 0.85;
      drawSpeedStreaks(ctx, w, h, time, mood, boost);
    }

    // 3. Eye-flash luminous blade seams across the 3 eye bands (4.20–4.95s)
    if (mood === 'eyeclash') {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const sweep = ((shotProgress * 1.4) % 1) * w;
      for (const [ry, col] of [[0.35, '#7cf5e2'], [0.65, '#ff86b0']]) {
        const grad = ctx.createLinearGradient(0, h * ry, w, h * (ry - 0.06));
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(Math.max(0.05, Math.min(0.95, sweep / w)), '#ffffff');
        grad.addColorStop(1, col);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 4;
        ctx.shadowColor = col;
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.moveTo(0, h * (ry + 0.03));
        ctx.lineTo(w, h * (ry - 0.03));
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Live 5-Frame Sakuga Duel Stage (4.95–6.50s: Zhao Yun + Hu Sanniang vs Lü Bu!)
    const clashActive = scene.id === 'duel' && shot.id !== 'challenge' && this._syncStripCache();
    this.screen.classList.toggle('canvas-clash', clashActive);
    if (clashActive) {
      const groundY = h * 0.86;
      const travel = effects.travel;
      const energy = effects.energy;

      // Ground energy stage ellipse
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const floorGrad = ctx.createRadialGradient(w * 0.52, groundY - 12, 20, w * 0.52, groundY - 12, w * 0.44);
      floorGrad.addColorStop(0, 'rgba(255, 224, 156, 0.42)');
      floorGrad.addColorStop(0.5, 'rgba(124, 245, 226, 0.18)');
      floorGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, groundY - 110, w, 150);
      ctx.restore();

      // Determine exact deterministic 5-frame indices from the shared clock
      let zyIdx = 0;
      let huIdx = 0;
      let lbIdx = 0;
      if (shot.id === 'strike') {
        const p = shotProgress;
        zyIdx = p < 0.2 ? 0 : p < 0.4 ? 1 : p < 0.65 ? 2 : p < 0.85 ? 3 : 4;
        huIdx = p < 0.18 ? 0 : p < 0.36 ? 1 : p < 0.54 ? 2 : p < 0.84 ? 3 : 4;
        lbIdx = p < 0.25 ? 0 : p < 0.48 ? 1 : p < 0.72 ? 2 : 3;
      } else if (shot.id === 'charge') {
        zyIdx = shotProgress < 0.5 ? 0 : 1;
        huIdx = shotProgress < 0.5 ? 0 : 1;
        lbIdx = shotProgress < 0.5 ? 0 : 1;
      } else {
        // release / overdrive (5.87–6.50s)
        const p = shotProgress;
        zyIdx = p < 0.14 ? 2 : p < 0.68 ? 3 : 4;
        huIdx = p < 0.18 ? 2 : p < 0.72 ? 3 : 4;
        lbIdx = p < 0.18 ? 2 : p < 0.74 ? 3 : 4;
      }

      // Dynamic lunge geometry with crystal-clear silhouette separation for all 3 fighters
      const zyX = w * (0.31 + travel * 0.14);
      const huX = w * (0.14 + travel * 0.12);
      const huY = groundY - 46 - travel * 18;
      const lbX = w * (0.76 - travel * 0.08);

      // Draw Hu Sanniang swirling sakura X-slash support + Zhao Yun Jade Dragon lead vs Lü Bu
      drawStripFighter(ctx, this.strips['hu-sanniang'], huIdx, huX, huY, h * 0.48, 1, '#ff7ba5');
      drawStripFighter(ctx, this.strips['zhao-yun'], zyIdx, zyX, groundY, h * 0.54, 1, '#7cf5e2');
      drawStripFighter(ctx, this.strips['lu-bu'], lbIdx, lbX, groundY, h * 0.58, -1, '#c484ff');

      // Charge Qi Vortex (5.50–5.87s)
      if (shot.id === 'charge') {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const cx = w * 0.30;
        const cy = h * 0.54;
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.strokeStyle = k === 0 ? '#7cf5e2' : k === 1 ? '#ff9ec4' : '#ffd878';
          ctx.lineWidth = 3 - k * 0.6;
          ctx.globalAlpha = 0.35 + energy * 0.55;
          const r = (90 + k * 42) * (1.18 - energy * 0.32);
          ctx.arc(cx, cy, r, time * (4 + k * 2), time * (4 + k * 2) + Math.PI * 1.35);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Dual Prismatic Blade Slash + Starburst Impact Core + Radial Sparks
      if (effects.ringOpacity > 0.01) {
        const ix = w * 0.55;
        const iy = h * 0.49;
        const ro = effects.ringOpacity;
        const ring = effects.ring;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';

        // Twin crisscrossing energy crescents (Cyan Dragon + Crimson Sakura)
        for (const [ang, col] of [[-0.42, '#7cf5e2'], [0.36, '#ff7aa8']]) {
          ctx.save();
          ctx.translate(ix, iy);
          ctx.rotate(ang);
          const len = w * (0.28 + ring * 0.22);
          const g = ctx.createLinearGradient(-len, 0, len, 0);
          g.addColorStop(0, 'rgba(255,255,255,0)');
          g.addColorStop(0.5, '#ffffff');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.globalAlpha = ro * 0.95;
          ctx.fillStyle = g;
          ctx.shadowColor = col;
          ctx.shadowBlur = 28;
          ctx.beginPath();
          ctx.ellipse(0, 0, len, 10 * (1 - ring * 0.55), 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Expanding chromatic shockwave rings
        ctx.globalAlpha = ro * 0.85;
        ctx.strokeStyle = '#fff5d8';
        ctx.lineWidth = Math.max(2, 10 * ro);
        ctx.shadowColor = '#7cf5e2';
        ctx.shadowBlur = 24;
        ctx.beginPath();
        ctx.arc(ix, iy, 36 + ring * 260, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = ro * 0.65;
        ctx.strokeStyle = '#ff9ec4';
        ctx.lineWidth = Math.max(1.5, 6 * ro);
        ctx.beginPath();
        ctx.arc(ix, iy, 18 + ring * 190, 0, Math.PI * 2);
        ctx.stroke();

        // Radial impact spark burst
        for (let s = 0; s < 24; s++) {
          const a = (s / 24) * Math.PI * 2 + 0.13;
          const dist = 34 + ring * (190 + (s % 5) * 48);
          const slen = 22 + (s % 3) * 14;
          ctx.strokeStyle = s % 3 === 0 ? '#ffd878' : s % 3 === 1 ? '#ff9ec4' : '#7cf5e2';
          ctx.lineWidth = 2.5;
          ctx.globalAlpha = ro * 0.9;
          ctx.beginPath();
          ctx.moveTo(ix + Math.cos(a) * dist, iy + Math.sin(a) * dist);
          ctx.lineTo(ix + Math.cos(a) * (dist + slen), iy + Math.sin(a) * (dist + slen));
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 5. Drifting Sakura Petals (柔倩 grace moments, Hu Sanniang clash, and grand legend finale)
    if (GRACE_MOODS.has(mood) || mood === 'clash' || mood === 'overdrive') {
      const count = mood === 'grace' || mood === 'grace-oath' ? PETALS.length : mood === 'legend' ? 20 : 14;
      for (let i = 0; i < count; i++) {
        const p = PETALS[i];
        const px = ((p.x0 + time * p.speedX + Math.sin(time * 2.2 + p.seed) * 0.04) % 1.12 - 0.06) * w;
        const py = ((p.y0 + time * p.speedY) % 1.12 - 0.06) * h;
        const ang = time * p.spin + p.seed;
        const alpha = mood === 'grace' || mood === 'grace-oath' ? 0.88 : 0.68;
        drawSakuraPetal(ctx, px, py, p.size, ang, p.hue, alpha);
      }
    }
  }

  render(seconds, language = 'ja', { poster = false, reduced = false, state = 'ready' } = {}) {
    const frame = trailerFrame(poster ? 10 : seconds, reduced);
    const { scene, shot, effects } = frame;
    const screen = this.screen;
    screen.dataset.scene = scene.id;
    screen.dataset.cut = shot.id;
    screen.dataset.mood = shot.mood || 'legend';
    screen.dataset.playback = state;
    screen.dataset.focus = shot.focus || '';
    screen.classList.toggle('reduced', reduced);

    const values = {
      p: frame.progress,
      q: frame.shotProgress,
      t: frame.time,
      travel: effects.travel,
      energy: effects.energy,
      flash: effects.flash,
      shake: `${effects.shake * 11}px`,
      'shake-y': `${effects.shake * -4}px`,
      ring: effects.ring,
      'ring-opacity': effects.ringOpacity,
      wipe: reduced || poster ? 0 : Math.max(0, 1 - frame.shotProgress * 18),
    };
    for (const [key, value] of Object.entries(values)) screen.style.setProperty(`--${key}`, value);

    this.shots.forEach(node => node.classList.toggle('active', node.dataset.shot === scene.id));
    this.portraits.forEach(node => node.classList.toggle('active', node.dataset.focus === shot.focus));
    this.$('closeup').classList.toggle('active', !!shot.focus);

    if (shot.focus && identities[shot.focus]) {
      const [role, name, styleTag] = identities[shot.focus][language];
      this.$('portrait-role').textContent = role;
      this.$('portrait-name').textContent = name;
      const styleEl = this.$('portrait-style');
      if (styleEl) styleEl.textContent = styleTag || '';
    }

    // Keep gallery card labels localized in JA / EN
    for (let i = 0; i < TRAILER_GRACE_CAST.length; i++) {
      const el = screen.querySelector(`[data-grace-label="${i}"]`);
      if (el) el.textContent = TRAILER_GRACE_CAST[i][language];
    }
    for (let i = 0; i < TRAILER_POWER_CAST.length; i++) {
      const el = screen.querySelector(`[data-power-label="${i}"]`);
      if (el) el.textContent = TRAILER_POWER_CAST[i][language];
    }

    this.$('shot-title').textContent = scene[language][0];
    this.$('shot-kicker').textContent = scene[language][1];
    this.$('subtitle').textContent = !poster && frame.voice ? frame.voice[language] : '';
    this.$('location').textContent = locations[shot.id]?.[language] || '';

    const isBrowser = typeof Image !== 'undefined' && typeof document !== 'undefined';
    if (!isBrowser && scene.id === 'duel') {
      applyDuelPose(this.$('duel-hero'), this.heroPoses, reduced ? 'windup' : frame.pose);
    }
    if (!isBrowser && scene.id === 'pass' && this.walk) {
      applySheetFrame(this.$('wanderer'), this.walk, sampleAnim(this.walk.anims.walk, reduced ? 0 : frame.time));
    }
    if (isBrowser) {
      this.drawSakugaCanvas(frame, reduced);
    }

    this.sparks.forEach((spark, i) => {
      spark.style.setProperty('--rise', (i * 39 + frame.time * (48 + (i % 5) * 16)) % 680);
    });

    const time = poster ? 0 : frame.time;
    const display = `00:${String(Math.floor(time)).padStart(2, '0')} / 00:10`;
    this.$('timer').textContent = display;
    this.$('film-time').textContent = display;
    this.$('progress').style.width = `${(time / TRAILER_DURATION) * 100}%`;
    this.track.setAttribute('aria-valuenow', time.toFixed(1));
    return frame;
  }
}
