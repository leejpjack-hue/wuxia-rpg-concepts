// Seconds on one shared audio/visual clock; every scene owns a half-open interval.
export const TRAILER_DURATION = 10;

export const TRAILER_SCENES = [
  {
    id: 'pass',
    start: 0,
    end: 2.15,
    ja: ['灰旗に、抗え。', '群雄開戦 · 翠門関'],
    en: ['DEFY THE ASHEN BANNER.', 'BLADES IGNITE · THE JADE GATE'],
  },
  {
    id: 'legends',
    start: 2.15,
    end: 4.2,
    ja: ['百花繚乱、群雄集結。', '柔倩の舞 · 剛烈の覇'],
    en: ['GRACE & FURY. LEGENDS COLLIDE.', 'SILK, STEEL & UNBROKEN POWER.'],
  },
  {
    id: 'duel',
    start: 4.2,
    end: 6.5,
    ja: ['刃と札で、運命を斬れ。', '覚醒奥義 · 一閃激突'],
    en: ['UNLEASH YOUR STYLE. BREAK THE SKY.', 'EYE-FLASH · AWAKENED OVERDRIVE.'],
  },
  {
    id: 'journey',
    start: 6.5,
    end: 8,
    ja: ['百花群雄、江湖を駆ける。', '多彩な流派 · 伝説の饗宴'],
    en: ['EVERY STYLE. ONE LEGEND.', 'THREE REALMS · UNSTOPPABLE ENSEMBLE.'],
  },
  {
    id: 'title',
    start: 8,
    end: 10,
    ja: ['四人の刃', '百花群雄、今、伝説を創れ。'],
    en: ['BLADES OF THE FOUR', 'FORGE THE LEGEND NOW.'],
  },
];

export const TRAILER_VOICE = [
  { start: .25, end: 2.05, file: '1', ja: '灰旗に、抗え。', en: 'Defy the Ashen Banner.' },
  { start: 2.3, end: 4.1, file: '2', ja: '十六の伝説、集結。', en: 'Sixteen legends. One oath.' },
  { start: 4.35, end: 6.45, file: '3', ja: '刃と札で、運命を変えろ。', en: 'Master the blade. Command the duel.' },
  { start: 8.08, end: 9.92, file: '4', ja: '四人の刃。今、江湖へ。', en: 'Blades of the Four. Play now.' },
];

export const TRAILER_CARD_LABELS = {
  ja: {
    hero: '趙雲 · 扈三娘',
    heroSkill: '九天白龍閃 × 紅月舞',
    rival: '呂布 · 飛将',
    rivalSkill: '落天画戟 · SKYBREAKER',
    impactWord: '紅月蒼龍破',
  },
  en: {
    hero: 'ZHAO YUN × HU SANNIANG',
    heroSkill: 'DRAGON RUSH × CRIMSON DANCE',
    rival: 'LÜ BU · FLYING GENERAL',
    rivalSkill: 'SKYBREAKER HALBERD',
    impactWord: 'CRIMSON DRAGON',
  },
};

/** 柔倩 (grace & allure) heroine roster featured in the silk-and-petals spotlight. */
export const TRAILER_GRACE_CAST = Object.freeze([
  { id: 'diaochan', color: '#e5a4ff', ja: '貂蝉 · 閉月舞', en: 'DIAOCHAN · SILK CRESCENT' },
  { id: 'yang-yuhuan', color: '#ffd08a', ja: '楊玉環 · 霓裳扇', en: 'YANG YUHUAN · RAINBOW FAN' },
  { id: 'lin-daiyu', color: '#ff9ec2', ja: '林黛玉 · 落花剣', en: 'LIN DAIYU · PETAL BLADE' },
  { id: 'mu-guiying', color: '#ff8da8', ja: '穆桂英 · 桜花槍', en: 'MU GUIYING · BLOSSOM LANCE' },
  { id: 'zhao-min', color: '#8ef0d8', ja: '趙敏 · 倚天双剣', en: 'ZHAO MIN · GILDED TWIN' },
]);

/** 剛烈 (high-energy martial titans & wildcards) balancing the ensemble "hot house". */
export const TRAILER_POWER_CAST = Object.freeze([
  { id: 'lu-bu', color: '#c484ff', ja: '呂布 · 鬼神方天', en: 'LÜ BU · SKY PIERCER' },
  { id: 'guan-yu', color: '#58e8a8', ja: '関羽 · 青龍偃月', en: 'GUAN YU · GREEN DRAGON' },
  { id: 'sun-shangxiang', color: '#ff7b5c', ja: '孫尚香 · 紅蓮双剣', en: 'SUN SHANGXIANG · LOTUS BLADES' },
  { id: 'liang-hongyu', color: '#6ec4ff', ja: '梁紅玉 · 蒼波双刀', en: 'LIANG HONGYU · TIDAL SABERS' },
  { id: 'wu-song', color: '#f5b85c', ja: '武松 · 伏虎双戒', en: 'WU SONG · TIGER BREAKER' },
]);

/** Grand 9-character "Hot House of Legends" finale & lineup ensemble (transparent cutouts). */
export const TRAILER_ENSEMBLE = Object.freeze([
  { id: 'guan-yu', tier: 'back', slot: -4, accent: '#58e8a8' },
  { id: 'liang-hongyu', tier: 'back', slot: -3, accent: '#6ec4ff' },
  { id: 'diaochan', tier: 'mid', slot: -2, accent: '#e5a4ff', grace: true },
  { id: 'mu-guiying', tier: 'mid', slot: -1, accent: '#ff8da8', grace: true },
  { id: 'zhao-yun', tier: 'lead', slot: 0, accent: '#7cf5e2' },
  { id: 'hu-sanniang', tier: 'lead', slot: 1, accent: '#ff6d88', grace: true },
  { id: 'yang-yuhuan', tier: 'mid', slot: 2, accent: '#ffd08a', grace: true },
  { id: 'zhao-min', tier: 'mid', slot: 3, accent: '#8ef0d8', grace: true },
  { id: 'lu-bu', tier: 'back', slot: 4, accent: '#c484ff' },
]);

/** Distinct multi-style squads surging across each chapter burst (6.5s–8.0s). */
export const TRAILER_CHAPTER_SQUADS = Object.freeze({
  river: ['diaochan', 'lin-daiyu', 'hu-sanniang', 'zhao-yun'],
  mountain: ['mu-guiying', 'liang-hongyu', 'sun-shangxiang', 'lu-zhishen'],
  citadel: ['zhao-min', 'yang-yuhuan', 'guan-yu', 'lu-bu'],
});

export const TRAILER_EYE_CUTINS = Object.freeze(['zhao-yun', 'hu-sanniang', 'lu-bu']);

export const TRAILER_ACTION_STRIPS = Object.freeze([
  { id: 'zhao-yun', motion: 'ultimate', src: 'assets/isekai-sprites/zhao-yun-ultimate.jpg' },
  { id: 'hu-sanniang', motion: 'signature', src: 'assets/isekai-sprites/hu-sanniang-signature.jpg' },
  { id: 'lu-bu', motion: 'ultimate', src: 'assets/isekai-sprites/lu-bu-ultimate.jpg' },
]);

// Editorial cuts live on the same clock as the narration and sound effects.
// Every focus ID maps to an existing assets/<id>.png portrait (verified by tests/trailer.test.js)
// while its browser visuals upgrade cleanly to chroma-keyed high-res isekai cutouts.
export const TRAILER_CUTS = [
  { id: 'approach', start: 0, end: .25, mood: 'ignite' },
  { id: 'oath', start: .25, end: 2.15, focus: 'zhao-yun', mood: 'power' },
  { id: 'gather', start: 2.15, end: 2.3, mood: 'hothouse' },
  { id: 'crimson', start: 2.3, end: 3.2, focus: 'hu-sanniang', mood: 'grace' },
  { id: 'temple', start: 3.2, end: 4.2, focus: 'lu-zhishen', mood: 'fury' },
  { id: 'challenge', start: 4.2, end: 4.95, focus: 'zhao-yun', mood: 'eyeclash' },
  { id: 'strike', start: 4.95, end: 5.5, mood: 'clash' },
  { id: 'charge', start: 5.5, end: 5.87, mood: 'surge' },
  { id: 'release', start: 5.87, end: 6.5, mood: 'overdrive' },
  { id: 'river', start: 6.5, end: 7, mood: 'grace-run' },
  { id: 'mountain', start: 7, end: 7.5, mood: 'fury-run' },
  { id: 'citadel', start: 7.5, end: 8, mood: 'imperial-run' },
  { id: 'last-oath', start: 8, end: 8.6, focus: 'mu-guiying', mood: 'grace-oath' },
  { id: 'reveal', start: 8.6, end: 10, mood: 'legend' },
];

export const TRAILER_IMPACTS = [
  { at: 5.18, duration: .38, power: .78 },
  { at: 5.94, duration: .52, power: 1 },
];

const clamp = value => Math.max(0, Math.min(1, value));
const ease = value => 1 - (1 - clamp(value)) ** 3;

function attackTravel(time, start, contact, hold, end) {
  if (time < start || time >= end) return 0;
  if (time < contact) return ease((time - start) / (contact - start));
  if (time < hold) return 1; // A short contact hold gives the blow weight.
  return 1 - ease((time - hold) / (end - hold));
}

export function trailerFrame(seconds, reducedMotion = false) {
  const time = Math.max(0, Math.min(TRAILER_DURATION, Number.isFinite(seconds) ? seconds : 0));
  const scene = TRAILER_SCENES.find(s => time >= s.start && time < s.end) || TRAILER_SCENES.at(-1);
  const shot = TRAILER_CUTS.find(c => time >= c.start && time < c.end) || TRAILER_CUTS.at(-1);
  const impact = TRAILER_IMPACTS.find(c => time >= c.at && time < c.at + c.duration);
  const impactProgress = impact ? clamp((time - impact.at) / impact.duration) : 1;
  const travel = Math.max(
    attackTravel(time, 4.99, 5.18, 5.25, 5.5),
    attackTravel(time, 5.87, 5.94, 6.05, 6.45),
  );
  const pose = time < 5.08 ? 'windup' : time < 5.5 ? 'strike' : time < 5.87 ? 'focus' : 'special';
  // Keep impact flash gentle & well below WCAG 2.3.1 (2 total bursts across 10s, 0.76s apart).
  const effects = reducedMotion
    ? { travel: 0, energy: 0, flash: 0, shake: 0, ring: 0, ringOpacity: 0 }
    : {
        travel,
        energy: shot.id === 'charge' ? clamp((time - 5.5) / .37) : impact ? 1 - impactProgress : 0,
        flash: impact ? Math.max(0, 1 - impactProgress * 4.5) * .32 : 0,
        shake: impact ? Math.sin(impactProgress * Math.PI * 12) * (1 - impactProgress) * impact.power : 0,
        ring: impactProgress,
        ringOpacity: impact ? (1 - impactProgress) * impact.power : 0,
      };
  return {
    time,
    scene,
    shot,
    pose,
    effects,
    shotProgress: clamp((time - shot.start) / (shot.end - shot.start)),
    progress: (time - scene.start) / (scene.end - scene.start),
    ended: time === TRAILER_DURATION,
    voice: TRAILER_VOICE.find(c => time >= c.start && time < c.end) || null,
  };
}
