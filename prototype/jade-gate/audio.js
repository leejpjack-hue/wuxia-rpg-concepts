import { scheduleWindow } from "./src/platform/audio-schedule.js";
import { musicStepCount, musicStepsPerBar, musicTempoFor, scoreStep } from "./src/content/music-score.js";
import { resolveVoiceId, voiceProfileFor } from "./src/content/voice-profiles.js";
// audio.js — Procedural Wuxia-Anime Music, Acoustic Instruments & Gendered Vocal Engine
// Synthesizes multi-layered wuxia orchestration (Erhu, Guzheng, Pipa, Xiao Flute, Tanggu war drums,
// Bronze Temple Bell, Luo Gong, lush string Pad, plus rock guitar/bass/drums), stereo mountain-hall
// convolution reverb, and 3-formant gendered martial vocal efforts — zero external dependencies.

let ctx = null;
let masterGain = null;
let sfxGain = null;
let musicGain = null;
let reverbSend = null;
let reverbNode = null;
let reverbReturn = null;
let filterNode = null;
let musicCompressor = null;
let outputLimiter = null;
let noiseBuffer = null;

let soundEnabled = true;
let musicEnabled = true;
let currentMode = "select"; // 'select' | 'waystation' | 'upgrade' | 'battle*' | 'boss*' | 'victory' | 'defeat' | 'paused'
let lastPlayingMode = "select";
let schedulerTimer = null;
let currentStep = 0;
let nextNoteTime = 0;
let tempo = musicTempoFor("select");
let initialized = false;
let masterVolume = 0.75,
  musicVolume = 0.65,
  sfxVolume = 0.85;

const delayedCues = new Set();
function scheduleCue(callback, delay) {
  const timer = setTimeout(() => {
    delayedCues.delete(timer);
    if (ctx && ctx.state !== "closed") callback();
  }, delay);
  delayedCues.add(timer);
  return timer;
}
function clearCues() {
  for (const timer of delayedCues) clearTimeout(timer);
  delayedCues.clear();
}

const PITCHES = {
  E1: 41.2, F1: 43.65, G1: 49.0, A1: 55.0, Bb1: 58.27, B1: 61.74, C2: 65.41, D2: 73.42,
  E2: 82.41, F2: 87.31, G2: 98.0, A2: 110.0, Bb2: 116.54, B2: 123.47, C3: 130.81, D3: 146.83,
  E3: 164.81, G3: 196.0, A3: 220.0, Bb3: 233.08, B3: 246.94, C4: 261.63, D4: 293.66,
  E4: 329.63, G4: 392.0, A4: 440.0, Bb4: 466.16, B4: 493.88, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0,
};

let distortionCurve = null;
function getDistortionCurve() {
  if (!distortionCurve) {
    const samples = 2048;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(5.2 * x) * 0.86;
    }
    distortionCurve = curve;
  }
  return distortionCurve;
}

function getNoiseBuffer() {
  if (!ctx) return null;
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const len = Math.floor(ctx.sampleRate * 1.8);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Deterministic white noise for reproducible acoustics across browsers & tests
  let seed = 133791;
  for (let i = 0; i < len; i++) {
    seed = (seed * 16807) % 2147483647;
    data[i] = (seed / 1073741824) - 1;
  }
  noiseBuffer = buf;
  return buf;
}

function createHallImpulse(audioCtx, seconds = 1.45, decay = 2.6) {
  const rate = audioCtx.sampleRate;
  const len = Math.floor(rate * seconds);
  const impulse = audioCtx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let seed = 7919 + ch * 104729;
    let lp = 0;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      const white = (seed / 1073741824) - 1;
      // Gentle low-pass smoothing mimics warm stone-and-timber mountain temple acoustics
      lp = lp * 0.62 + white * 0.38;
      const env = Math.pow(1 - i / len, decay);
      // Soft pre-delay fade-in over first 18ms keeps dry attacks crisp
      const pre = i < rate * 0.018 ? i / (rate * 0.018) : 1;
      data[i] = lp * env * pre * 0.65;
    }
  }
  return impulse;
}

function connectWithReverb(sourceNode, dryBus, wetAmount = 0.25) {
  sourceNode.connect(dryBus);
  if (reverbSend && wetAmount > 0 && ctx) {
    const send = ctx.createGain();
    send.gain.setValueAtTime(wetAmount, ctx.currentTime);
    sourceNode.connect(send);
    send.connect(reverbSend);
  }
}

// ---------------------------------------------------------------------------
// Audio Graph Initialization & Lifecycle
// ---------------------------------------------------------------------------

function wireGraph(audioCtx, startSequencer = true) {
  ctx = audioCtx;
  noiseBuffer = null;

  filterNode = ctx.createBiquadFilter();
  filterNode.type = "lowpass";
  filterNode.frequency.setValueAtTime(20000, ctx.currentTime);

  masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(soundEnabled ? masterVolume : 0, ctx.currentTime);

  sfxGain = ctx.createGain();
  sfxGain.gain.setValueAtTime(sfxVolume, ctx.currentTime);

  musicGain = ctx.createGain();
  musicGain.gain.setValueAtTime(musicEnabled ? musicVolume : 0, ctx.currentTime);

  // Parallel mountain-hall stereo reverb send bus (adds spatial depth to wuxia instruments & voices)
  reverbSend = ctx.createGain();
  reverbSend.gain.setValueAtTime(0.85, ctx.currentTime);
  reverbReturn = ctx.createGain();
  reverbReturn.gain.setValueAtTime(0.28, ctx.currentTime);
  if (typeof ctx.createConvolver === "function") {
    reverbNode = ctx.createConvolver();
    reverbNode.buffer = createHallImpulse(ctx);
    reverbSend.connect(reverbNode);
    reverbNode.connect(reverbReturn);
    reverbReturn.connect(filterNode);
  } else {
    reverbNode = null;
  }

  musicCompressor = ctx.createDynamicsCompressor();
  musicCompressor.threshold.setValueAtTime(-16, ctx.currentTime);
  musicCompressor.knee.setValueAtTime(18, ctx.currentTime);
  musicCompressor.ratio.setValueAtTime(3.2, ctx.currentTime);
  musicCompressor.attack.setValueAtTime(0.012, ctx.currentTime);
  musicCompressor.release.setValueAtTime(0.22, ctx.currentTime);

  outputLimiter = ctx.createDynamicsCompressor();
  outputLimiter.threshold.setValueAtTime(-4, ctx.currentTime);
  outputLimiter.knee.setValueAtTime(0, ctx.currentTime);
  outputLimiter.ratio.setValueAtTime(18, ctx.currentTime);
  outputLimiter.attack.setValueAtTime(0.002, ctx.currentTime);
  outputLimiter.release.setValueAtTime(0.11, ctx.currentTime);

  sfxGain.connect(filterNode);
  musicGain.connect(musicCompressor);
  musicCompressor.connect(filterNode);
  filterNode.connect(outputLimiter);
  outputLimiter.connect(masterGain);
  masterGain.connect(ctx.destination);

  if (startSequencer) startMusicSequencer();
  initialized = true;
  return ctx;
}

export function initAudio(customCtx = null) {
  if (customCtx) {
    // Allow OfflineAudioContext rendering for real acoustic verification without starting setInterval
    return wireGraph(customCtx, false);
  }
  if (ctx && ctx.state !== "closed") {
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    return wireGraph(new AudioCtx(), true);
  } catch (e) {
    console.warn("AudioContext initialization failed:", e);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Rock & Acoustic Harmony Instruments
// ---------------------------------------------------------------------------

// 1. Power Chord (or warm acoustic chord when `soft = true` on serene wuxia scenes!)
export function playPowerChord(
  rootFreq,
  time = null,
  duration = 0.5,
  velocity = 0.8,
  mute = false,
  soft = false,
) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;

  try {
    const fifthFreq = rootFreq * 1.498307;
    const octFreq = rootFreq * 2;

    if (soft) {
      // Warm acoustic wuxia chord swell (zero harsh clipping distortion on menu/upgrade/bridge!)
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(1350, t);
      lp.frequency.exponentialRampToValueAtTime(620, t + Math.max(0.2, duration));
      const gain = ctx.createGain();
      const peak = 0.14 * velocity;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(peak, t + Math.min(0.12, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.001, t + Math.max(0.18, duration));
      for (const [f, lvl] of [[rootFreq, 0.55], [fifthFreq, 0.32], [octFreq, 0.22]]) {
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(f, t);
        og.gain.setValueAtTime(lvl, t);
        osc.connect(og);
        og.connect(lp);
        osc.start(t);
        osc.stop(t + Math.max(0.2, duration) + 0.02);
      }
      lp.connect(gain);
      connectWithReverb(gain, musicGain, 0.34);
      return;
    }

    const oscRoot = ctx.createOscillator();
    const oscFifth = ctx.createOscillator();
    const oscOct = ctx.createOscillator();
    const preGain = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    const cabinet = ctx.createBiquadFilter();
    const midEq = ctx.createBiquadFilter();
    const postGain = ctx.createGain();

    oscRoot.type = "sawtooth";
    oscRoot.frequency.setValueAtTime(rootFreq, t);
    oscFifth.type = "sawtooth";
    oscFifth.frequency.setValueAtTime(fifthFreq, t);
    oscFifth.detune.setValueAtTime(-4, t);
    oscOct.type = "sawtooth";
    oscOct.frequency.setValueAtTime(octFreq, t);
    oscOct.detune.setValueAtTime(4, t);

    preGain.gain.setValueAtTime(0.21 * velocity, t);
    shaper.curve = getDistortionCurve();
    shaper.oversample = "2x";

    cabinet.type = "lowpass";
    cabinet.frequency.setValueAtTime(mute ? 1850 : 3000, t);
    cabinet.Q.setValueAtTime(1.3, t);

    midEq.type = "peaking";
    midEq.frequency.setValueAtTime(1400, t);
    midEq.gain.setValueAtTime(1.4, t);

    postGain.gain.setValueAtTime(0.001, t);
    if (mute) {
      postGain.gain.linearRampToValueAtTime(0.26 * velocity, t + 0.005);
      postGain.gain.exponentialRampToValueAtTime(0.001, t + Math.min(duration, 0.13));
    } else {
      postGain.gain.linearRampToValueAtTime(0.23 * velocity, t + 0.008);
      postGain.gain.setValueAtTime(0.18 * velocity, t + duration * 0.5);
      postGain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    }

    oscRoot.connect(preGain);
    oscFifth.connect(preGain);
    oscOct.connect(preGain);
    preGain.connect(shaper);
    shaper.connect(cabinet);
    cabinet.connect(midEq);
    midEq.connect(postGain);
    connectWithReverb(postGain, musicGain, mute ? 0.08 : 0.16);

    const stopTime = t + (mute ? Math.min(duration, 0.15) : duration) + 0.02;
    oscRoot.start(t); oscFifth.start(t); oscOct.start(t);
    oscRoot.stop(stopTime); oscFifth.stop(stopTime); oscOct.stop(stopTime);
  } catch (e) {}
}

// 2. Singing Lead Electric Guitar
export function playLeadGuitar(
  freq,
  time = null,
  duration = 0.4,
  velocity = 0.75,
  bend = 0,
  targetBus = null,
) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;
  const length = Math.max(0.09, duration);

  try {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const preGain = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    const presence = ctx.createBiquadFilter();
    const cabinet = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = "sawtooth";
    osc2.type = "sawtooth";
    osc1.frequency.setValueAtTime(freq, t);
    osc2.frequency.setValueAtTime(freq, t);
    osc1.detune.setValueAtTime(-5, t);
    osc2.detune.setValueAtTime(6, t);

    if (bend !== 0) {
      const targetFreq = freq * Math.pow(2, bend / 12);
      osc1.frequency.setValueAtTime(freq, t + length * 0.1);
      osc1.frequency.exponentialRampToValueAtTime(targetFreq, t + length * 0.45);
      osc2.frequency.setValueAtTime(freq, t + length * 0.1);
      osc2.frequency.exponentialRampToValueAtTime(targetFreq, t + length * 0.45);
    }

    const vibrato = ctx.createOscillator();
    const vGain = ctx.createGain();
    vibrato.frequency.setValueAtTime(5.8, t);
    vGain.gain.setValueAtTime(freq * 0.014, t);
    vibrato.connect(vGain);
    vGain.connect(osc1.frequency);
    vGain.connect(osc2.frequency);
    vibrato.start(t + Math.min(0.08, length * 0.25));
    vibrato.stop(t + length);

    preGain.gain.setValueAtTime(0.24 * velocity, t);
    shaper.curve = getDistortionCurve();
    shaper.oversample = "2x";

    presence.type = "peaking";
    presence.frequency.setValueAtTime(2400, t);
    presence.gain.setValueAtTime(1.5, t);

    cabinet.type = "lowpass";
    cabinet.frequency.setValueAtTime(3400, t);

    const peak = 0.21 * velocity;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(peak, t + 0.008);
    gain.gain.setValueAtTime(peak * 0.85, t + length * 0.6);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);

    osc1.connect(preGain);
    osc2.connect(preGain);
    preGain.connect(shaper);
    shaper.connect(presence);
    presence.connect(cabinet);
    cabinet.connect(gain);
    connectWithReverb(gain, targetBus || musicGain, 0.26);

    osc1.start(t); osc2.start(t);
    osc1.stop(t + length + 0.02); osc2.stop(t + length + 0.02);
  } catch (e) {}
}

// 3. Punchy Rock / Warm Acoustic Bass
export function playBassGuitar(
  freq,
  time = null,
  duration = 0.3,
  velocity = 0.85,
  soft = false,
) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;
  const length = Math.max(0.08, duration);

  try {
    const oscSub = ctx.createOscillator();
    const oscPick = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    oscSub.type = "sine";
    oscSub.frequency.setValueAtTime(freq, t);
    oscPick.type = soft ? "triangle" : "sawtooth";
    oscPick.frequency.setValueAtTime(freq, t);

    filter.type = "lowpass";
    if (soft) {
      filter.frequency.setValueAtTime(520, t);
      filter.Q.setValueAtTime(1.0, t);
    } else {
      filter.frequency.setValueAtTime(1350, t);
      filter.frequency.exponentialRampToValueAtTime(320, t + 0.045);
      filter.Q.setValueAtTime(2.0, t);
    }

    const peak = (soft ? 0.24 : 0.28) * velocity;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(peak, t + (soft ? 0.028 : 0.005));
    gain.gain.setValueAtTime(peak * 0.8, t + length * 0.55);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);

    oscSub.connect(filter);
    oscPick.connect(filter);
    filter.connect(gain);
    gain.connect(musicGain);

    oscSub.start(t); oscPick.start(t);
    oscSub.stop(t + length + 0.02); oscPick.stop(t + length + 0.02);
  } catch (e) {}
}

// 4. Punchy Rock Kick Drum
export function playRockKick(time = null, velocity = 1.0, targetBus = null) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;
  const bus = targetBus || musicGain;

  try {
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(170, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.055);
    oscGain.gain.setValueAtTime(0.52 * velocity, t);
    oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(oscGain);
    oscGain.connect(bus);
    osc.start(t); osc.stop(t + 0.28);

    const click = ctx.createOscillator();
    const clickGain = ctx.createGain();
    click.type = "triangle";
    click.frequency.setValueAtTime(580, t);
    click.frequency.exponentialRampToValueAtTime(80, t + 0.02);
    clickGain.gain.setValueAtTime(0.16 * velocity, t);
    clickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.02);
    click.connect(clickGain);
    clickGain.connect(bus);
    click.start(t); click.stop(t + 0.025);
  } catch (e) {}
}

// 5. Cracking Rock Snare Drum
export function playRockSnare(time = null, velocity = 0.9, targetBus = null) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;
  const bus = targetBus || musicGain;

  try {
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(215, t);
    osc.frequency.exponentialRampToValueAtTime(130, t + 0.04);
    oscGain.gain.setValueAtTime(0.28 * velocity, t);
    oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(oscGain);
    oscGain.connect(bus);
    osc.start(t); osc.stop(t + 0.13);

    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer();
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(1250, t);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(3400, t);
    bp.Q.setValueAtTime(1.1, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.28 * velocity, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);

    noise.connect(hp); hp.connect(bp); bp.connect(nGain);
    connectWithReverb(nGain, bus, 0.14);
    noise.start(t); noise.stop(t + 0.16);
  } catch (e) {}
}

// 6. Crisp Metallic Hi-Hats
export function playHiHat(time = null, open = false, velocity = 0.6) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;

  try {
    const duration = open ? 0.24 : 0.045;
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer();
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(5600, t);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime((open ? 0.19 : 0.12) * velocity, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    noise.connect(hp); hp.connect(gain); gain.connect(musicGain);
    noise.start(t); noise.stop(t + duration + 0.01);
  } catch (e) {}
}

// 7. Rock Crash Cymbal
export function playCrashCymbal(time = null, velocity = 0.8, targetBus = null) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;
  const bus = targetBus || musicGain;

  try {
    const duration = 1.35;
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer();
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(4800, t);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24 * velocity, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    noise.connect(hp); hp.connect(gain);
    connectWithReverb(gain, bus, 0.28);
    noise.start(t); noise.stop(t + duration + 0.02);
  } catch (e) {}
}

// ---------------------------------------------------------------------------
// Authentic Wuxia Orchestral Instruments (Guzheng, Pipa, Xiao Flute, Erhu,
// Atmospheric String Pad, Tanggu War Drum, Bronze Luo Gong & Temple Bell)
// ---------------------------------------------------------------------------

// 8. Guzheng (Chinese Zither) — silk-string nail pluck + shimmering harmonic decay
export function playGuzheng(
  freq,
  time = null,
  duration = 1.2,
  velocity = 0.8,
  bend = 0,
  targetBus = null,
) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;
  const length = Math.max(0.12, duration);
  const bus = targetBus || musicGain;

  try {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(4200, t);
    filter.frequency.exponentialRampToValueAtTime(780, t + length);
    filter.Q.setValueAtTime(1.4, t);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.19 * velocity, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);

    for (const [ratio, level, type] of [[1, 1.0, "triangle"], [2, 0.34, "sine"], [3, 0.14, "sine"], [4, 0.06, "sine"]]) {
      const osc = ctx.createOscillator();
      const partial = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq * ratio, t);
      if (bend) {
        osc.frequency.setValueAtTime(freq * ratio, t + 0.03);
        osc.frequency.exponentialRampToValueAtTime(freq * ratio * Math.pow(2, bend / 1200), t + Math.min(0.28, length * 0.55));
      }
      partial.gain.setValueAtTime(level, t);
      osc.connect(partial);
      partial.connect(filter);
      osc.start(t);
      osc.stop(t + length + 0.02);
    }

    // Crisp finger-pick nail transient (16ms)
    const pluck = ctx.createBufferSource();
    pluck.buffer = getNoiseBuffer();
    const pBp = ctx.createBiquadFilter();
    pBp.type = "bandpass";
    pBp.frequency.setValueAtTime(3400, t);
    pBp.Q.setValueAtTime(2.0, t);
    const pGain = ctx.createGain();
    pGain.gain.setValueAtTime(0.06 * velocity, t);
    pGain.gain.exponentialRampToValueAtTime(0.001, t + 0.018);
    pluck.connect(pBp); pBp.connect(pGain); pGain.connect(filter);
    pluck.start(t); pluck.stop(t + 0.02);

    filter.connect(gain);
    connectWithReverb(gain, bus, 0.36);
  } catch (e) {}
}

// 9. Pipa (Chinese Lute) — crisp woody martial pluck + optional fast tremolo flurry
export function playPipa(freq, time = null, duration = 0.36, velocity = 0.7, tremolo = false, targetBus = null) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;
  const bus = targetBus || musicGain;
  const strikes = tremolo ? [0, 0.052, 0.104] : [0];

  try {
    for (let i = 0; i < strikes.length; i++) {
      const st = t + strikes[i];
      const length = Math.max(0.08, tremolo ? 0.15 : duration);
      const body = ctx.createOscillator();
      const edge = ctx.createOscillator();
      const edgeGain = ctx.createGain();
      const wood = ctx.createBiquadFilter();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      body.type = "triangle";
      body.frequency.setValueAtTime(freq, st);
      edge.type = "sawtooth";
      edge.frequency.setValueAtTime(freq * 2.01, st);
      edgeGain.gain.setValueAtTime(0.22, st);

      wood.type = "peaking";
      wood.frequency.setValueAtTime(1650, st);
      wood.gain.setValueAtTime(3.2, st);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(4800, st);
      filter.frequency.exponentialRampToValueAtTime(1050, st + length);

      gain.gain.setValueAtTime(0.001, st);
      gain.gain.linearRampToValueAtTime(0.16 * velocity * (1 - i * 0.1), st + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.001, st + length);

      body.connect(wood);
      edge.connect(edgeGain); edgeGain.connect(wood);
      wood.connect(filter); filter.connect(gain);
      connectWithReverb(gain, bus, 0.24);

      body.start(st); edge.start(st);
      body.stop(st + length + 0.01); edge.stop(st + length + 0.01);
    }
  } catch (e) {}
}

// 10. Xiao / Dizi Bamboo Flute — pure tone + authentic breath air-chiff + portamento slide
export function playXiaoFlute(
  freq,
  time = null,
  duration = 1.2,
  velocity = 0.7,
  slideTo = null,
  targetBus = null,
) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;
  const length = Math.max(0.14, duration);
  const bus = targetBus || musicGain;

  try {
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const overtoneGain = ctx.createGain();
    const gain = ctx.createGain();
    const vibrato = ctx.createOscillator();
    const vibratoDepth = ctx.createGain();

    osc.type = "sine";
    overtone.type = "triangle";
    osc.frequency.setValueAtTime(freq, t);
    overtone.frequency.setValueAtTime(freq * 2, t);
    if (slideTo && slideTo > 0) {
      osc.frequency.setValueAtTime(freq, t + length * 0.16);
      osc.frequency.exponentialRampToValueAtTime(slideTo, t + length * 0.65);
      overtone.frequency.setValueAtTime(freq * 2, t + length * 0.16);
      overtone.frequency.exponentialRampToValueAtTime(slideTo * 2, t + length * 0.65);
    }

    overtoneGain.gain.setValueAtTime(0.14, t);
    vibrato.type = "sine";
    vibrato.frequency.setValueAtTime(5.2, t);
    vibratoDepth.gain.setValueAtTime(0.0001, t);
    vibratoDepth.gain.linearRampToValueAtTime(freq * 0.006, t + Math.min(0.18, length * 0.4));
    vibrato.connect(vibratoDepth);
    vibratoDepth.connect(osc.frequency);
    vibratoDepth.connect(overtone.frequency);

    // Subtle bamboo breath chiff (bandpass air noise around 2.2x fundamental)
    const breath = ctx.createBufferSource();
    breath.buffer = getNoiseBuffer();
    const bBp = ctx.createBiquadFilter();
    bBp.type = "bandpass";
    bBp.frequency.setValueAtTime(Math.min(4200, Math.max(1200, freq * 2.2)), t);
    bBp.Q.setValueAtTime(3.2, t);
    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0.001, t);
    bGain.gain.linearRampToValueAtTime(0.032 * velocity, t + 0.035);
    bGain.gain.exponentialRampToValueAtTime(0.004 * velocity, t + length * 0.7);
    bGain.gain.exponentialRampToValueAtTime(0.001, t + length);
    breath.connect(bBp); bBp.connect(bGain); bGain.connect(gain);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.18 * velocity, t + Math.min(0.075, length * 0.22));
    gain.gain.setValueAtTime(0.15 * velocity, t + length * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);

    osc.connect(gain);
    overtone.connect(overtoneGain); overtoneGain.connect(gain);
    connectWithReverb(gain, bus, 0.42);

    osc.start(t); overtone.start(t); vibrato.start(t); breath.start(t);
    osc.stop(t + length + 0.02); overtone.stop(t + length + 0.02);
    vibrato.stop(t + length + 0.02); breath.stop(t + length + 0.02);
  } catch (e) {}
}

// 11. Erhu (Chinese 2-String Bowed Fiddle) — signature singing wuxia lead voice!
export function playErhu(
  freq,
  time = null,
  duration = 0.85,
  velocity = 0.75,
  slideTo = null,
  targetBus = null,
) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;
  const length = Math.max(0.14, duration);
  const bus = targetBus || musicGain;

  try {
    const saw = ctx.createOscillator();
    const tri = ctx.createOscillator();
    const triGain = ctx.createGain();
    const bodyFormant = ctx.createBiquadFilter();
    const nasalPeak = ctx.createBiquadFilter();
    const warmth = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    saw.type = "sawtooth";
    tri.type = "triangle";
    // Subtle authentic upward bow scoop on attack (-28 cents -> true pitch)
    saw.frequency.setValueAtTime(freq * 0.984, t);
    saw.frequency.exponentialRampToValueAtTime(freq, t + Math.min(0.06, length * 0.2));
    tri.frequency.setValueAtTime(freq * 0.984, t);
    tri.frequency.exponentialRampToValueAtTime(freq, t + Math.min(0.06, length * 0.2));
    triGain.gain.setValueAtTime(0.55, t);

    if (slideTo && slideTo > 0) {
      saw.frequency.setValueAtTime(freq, t + length * 0.22);
      saw.frequency.exponentialRampToValueAtTime(slideTo, t + length * 0.7);
      tri.frequency.setValueAtTime(freq, t + length * 0.22);
      tri.frequency.exponentialRampToValueAtTime(slideTo, t + length * 0.7);
    }

    // Expressive finger vibrato blooming in after bow attack
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    vib.type = "sine";
    vib.frequency.setValueAtTime(5.6, t);
    vibGain.gain.setValueAtTime(0.0001, t);
    vibGain.gain.linearRampToValueAtTime(freq * 0.011, t + Math.min(0.22, length * 0.45));
    vib.connect(vibGain);
    vibGain.connect(saw.frequency);
    vibGain.connect(tri.frequency);

    // Snakeskin resonator cavity (~820 Hz) + bridge nasal singing presence (~2350 Hz)
    bodyFormant.type = "peaking";
    bodyFormant.frequency.setValueAtTime(820, t);
    bodyFormant.Q.setValueAtTime(2.0, t);
    bodyFormant.gain.setValueAtTime(5.5, t);

    nasalPeak.type = "peaking";
    nasalPeak.frequency.setValueAtTime(2350, t);
    nasalPeak.Q.setValueAtTime(2.6, t);
    nasalPeak.gain.setValueAtTime(4.8, t);

    warmth.type = "lowpass";
    warmth.frequency.setValueAtTime(3600, t);

    const peak = 0.16 * velocity;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(peak, t + Math.min(0.055, length * 0.2));
    gain.gain.setValueAtTime(peak * 0.88, t + length * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);

    saw.connect(bodyFormant);
    tri.connect(triGain); triGain.connect(bodyFormant);
    bodyFormant.connect(nasalPeak);
    nasalPeak.connect(warmth);
    warmth.connect(gain);
    connectWithReverb(gain, bus, 0.4);

    saw.start(t); tri.start(t); vib.start(t);
    saw.stop(t + length + 0.02); tri.stop(t + length + 0.02); vib.stop(t + length + 0.02);
  } catch (e) {}
}

// 12. Warm Atmospheric Wuxia String / Qi Pad (gives cinematic orchestral richness!)
export function playPad(freq, time = null, duration = 3.0, velocity = 0.5) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;
  const length = Math.max(0.4, duration);

  try {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(1150, t);
    lp.Q.setValueAtTime(0.8, t);

    const gain = ctx.createGain();
    const peak = 0.095 * velocity;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(peak, t + Math.min(0.38, length * 0.3));
    gain.gain.setValueAtTime(peak * 0.82, t + length * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);

    for (const [f, detune, lvl] of [
      [freq * 0.5, -6, 0.42],
      [freq, 5, 0.38],
      [freq * 1.498, -4, 0.26],
    ]) {
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f, t);
      osc.detune.setValueAtTime(detune, t);
      og.gain.setValueAtTime(lvl, t);
      osc.connect(og); og.connect(lp);
      osc.start(t); osc.stop(t + length + 0.03);
    }

    lp.connect(gain);
    connectWithReverb(gain, musicGain, 0.45);
  } catch (e) {}
}

// 13. REAL Tanggu Chinese War Drum (membrane sweep + wooden shell body + rim transient)
export function playTanggu(time = null, velocity = 1.0, pitch = 1.0, targetBus = null) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;
  const bus = targetBus || musicGain;
  const p = Math.max(0.6, Math.min(1.6, pitch || 1.0));

  try {
    // 1. Deep resonant hide sweep
    const mem = ctx.createOscillator();
    const mGain = ctx.createGain();
    mem.type = "sine";
    mem.frequency.setValueAtTime(165 * p, t);
    mem.frequency.exponentialRampToValueAtTime(48 * p, t + 0.095);
    mGain.gain.setValueAtTime(0.46 * velocity, t);
    mGain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    mem.connect(mGain);
    connectWithReverb(mGain, bus, 0.22);
    mem.start(t); mem.stop(t + 0.4);

    // 2. Wooden drum-shell overtone body
    const shell = ctx.createOscillator();
    const sGain = ctx.createGain();
    shell.type = "triangle";
    shell.frequency.setValueAtTime(248 * p, t);
    shell.frequency.exponentialRampToValueAtTime(118 * p, t + 0.11);
    sGain.gain.setValueAtTime(0.18 * velocity, t);
    sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    shell.connect(sGain); sGain.connect(bus);
    shell.start(t); shell.stop(t + 0.15);

    // 3. Stick-on-skin crack transient
    const crack = ctx.createBufferSource();
    crack.buffer = getNoiseBuffer();
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1550 * p, t);
    bp.Q.setValueAtTime(1.8, t);
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.16 * velocity, t);
    cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
    crack.connect(bp); bp.connect(cGain); cGain.connect(bus);
    crack.start(t); crack.stop(t + 0.035);
  } catch (e) {}
}

// 14. REAL Chinese Bronze Luo Gong (inharmonic modal partials + classic pitch droop)
export function playLuoGong(time = null, velocity = 0.8, pitch = 1.0, targetBus = null) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;
  const bus = targetBus || musicGain;
  const base = 165 * Math.max(0.65, Math.min(1.5, pitch || 1.0));
  const length = 2.0;

  try {
    const mix = ctx.createGain();
    mix.gain.setValueAtTime(0.24 * velocity, t);
    mix.gain.exponentialRampToValueAtTime(0.001, t + length);

    for (const [ratio, level] of [[1.0, 0.55], [1.47, 0.38], [2.09, 0.28], [2.56, 0.2], [3.31, 0.14]]) {
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = "sine";
      // Classic Chinese opera gong droop: swells briefly then slides downward!
      osc.frequency.setValueAtTime(base * ratio * 1.05, t);
      osc.frequency.exponentialRampToValueAtTime(base * ratio * 0.94, t + 0.42);
      og.gain.setValueAtTime(level, t);
      osc.connect(og); og.connect(mix);
      osc.start(t); osc.stop(t + length + 0.03);
    }

    // Metallic bronze splash wash
    const wash = ctx.createBufferSource();
    wash.buffer = getNoiseBuffer();
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(2800, t);
    bp.Q.setValueAtTime(0.9, t);
    const wGain = ctx.createGain();
    wGain.gain.setValueAtTime(0.18 * velocity, t);
    wGain.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
    wash.connect(bp); bp.connect(wGain); wGain.connect(mix);
    wash.start(t); wash.stop(t + 1.15);

    connectWithReverb(mix, bus, 0.46);
  } catch (e) {}
}

// 15. REAL Bronze Temple Bell (multi-partial resonance per SoT spec: 1.0, 1.41, 1.73, 2.3, 2.9)
export function playTempleBell(
  freq = 220,
  time = null,
  duration = 2.8,
  velocity = 0.8,
  targetBus = null,
) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;
  const length = Math.max(0.5, duration);
  const bus = targetBus || musicGain;

  try {
    const mix = ctx.createGain();
    mix.gain.setValueAtTime(0.24 * velocity, t);
    mix.gain.exponentialRampToValueAtTime(0.001, t + length);

    for (const [ratio, level, detune] of [
      [1.0, 0.56, 0],
      [1.004, 0.30, 3], // Slow acoustic shimmer beating
      [1.41, 0.28, -2],
      [1.73, 0.22, 2],
      [2.3, 0.14, 0],
      [2.9, 0.09, 0],
    ]) {
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq * ratio, t);
      osc.detune.setValueAtTime(detune, t);
      og.gain.setValueAtTime(level, t);
      osc.connect(og); og.connect(mix);
      osc.start(t); osc.stop(t + length + 0.03);
    }

    connectWithReverb(mix, bus, 0.48);
  } catch (e) {}
}

// ---------------------------------------------------------------------------
// 16. Gendered 3-Formant Martial Vocal Effort Synthesizer (Female & Male!)
// Synthesizes crisp anime-wuxia kiai shouts, special cries, and hurt gasps
// with true gender-specific fundamental pitch (F0) AND vocal-tract formants (F1/F2/F3).
// ---------------------------------------------------------------------------
export function playVoiceEffort(actorOrId = null, kind = "strike", time = null, velocity = 0.85) {
  if (!ctx || !soundEnabled) return;
  const t = time ?? ctx.currentTime;
  const profile = voiceProfileFor(actorOrId);
  const isFemale = profile.gender === "female";
  const f0 = profile.f0;
  const [f1, f2, f3] = profile.formants;

  try {
    // Choose duration, pitch contour, and vowel shift per effort kind & gender
    let dur = 0.16;
    let pStart = f0, pPeak = f0 * 1.18, pEnd = f0 * 0.92;
    let peakAt = 0.32;
    let fScale = [1, 1, 1];
    let vol = 0.34 * velocity;

    if (kind === "strike") {
      // Female: bright agile "Ei!" / "Haa!" ; Male: sharp chest "Hah!"
      dur = isFemale ? 0.145 : 0.165;
      pStart = isFemale ? f0 * 0.96 : f0 * 1.04;
      pPeak = isFemale ? f0 * 1.24 : f0 * 1.18;
      pEnd = isFemale ? f0 * 1.04 : f0 * 0.84;
      peakAt = 0.35;
      fScale = isFemale ? [1.04, 1.14, 1.04] : [1.0, 1.0, 1.0];
      vol = (isFemale ? 0.30 : 0.28) * velocity;
    } else if (kind === "special") {
      // Soaring anime special callout ("Haaa—!!" / "Yaaah—!!")
      dur = isFemale ? 0.36 : 0.42;
      pStart = isFemale ? f0 * 0.94 : f0 * 0.96;
      pPeak = isFemale ? f0 * 1.32 : f0 * 1.26;
      pEnd = isFemale ? f0 * 1.10 : f0 * 0.86;
      peakAt = 0.38;
      fScale = isFemale ? [1.08, 1.12, 1.05] : [1.06, 0.96, 1.0];
      vol = (isFemale ? 0.36 : 0.34) * velocity;
    } else if (kind === "hurt") {
      // Female: crisp high breathy gasp ("Ah!") — NEVER a low male groan!
      // Male: grounded low grunt ("Ugh!")
      dur = isFemale ? 0.145 : 0.175;
      pStart = isFemale ? f0 * 1.18 : f0 * 1.04;
      pPeak = isFemale ? f0 * 1.08 : f0 * 0.94;
      pEnd = isFemale ? f0 * 0.84 : f0 * 0.66;
      peakAt = 0.22;
      fScale = isFemale ? [0.96, 1.02, 1.0] : [0.92, 0.94, 0.96];
      vol = (isFemale ? 0.36 : 0.34) * velocity;
    } else if (kind === "dodge") {
      dur = 0.11;
      pStart = f0 * 1.05;
      pPeak = f0 * 1.15;
      pEnd = f0 * 0.96;
      vol = 0.18 * velocity;
    } else if (kind === "victory") {
      dur = 0.28;
      pStart = f0 * 0.95;
      pPeak = f0 * 1.24;
      pEnd = f0 * 1.14;
      vol = 0.30 * velocity;
    }

    // Glottal source: fundamental + rich harmonic pulse shaped by gender
    const glottalSaw = ctx.createOscillator();
    const glottalTri = ctx.createOscillator();
    const glottalMix = ctx.createGain();
    const triWeight = ctx.createGain();

    glottalSaw.type = "sawtooth";
    glottalTri.type = "triangle";
    triWeight.gain.setValueAtTime(isFemale ? 0.85 : 0.45, t);

    for (const osc of [glottalSaw, glottalTri]) {
      osc.frequency.setValueAtTime(pStart, t);
      osc.frequency.exponentialRampToValueAtTime(pPeak, t + dur * peakAt);
      osc.frequency.exponentialRampToValueAtTime(pEnd, t + dur);
    }

    if (kind === "special" || kind === "victory") {
      const vib = ctx.createOscillator();
      const vGain = ctx.createGain();
      vib.frequency.setValueAtTime(isFemale ? 6.2 : 5.2, t);
      vGain.gain.setValueAtTime(f0 * 0.014, t);
      vib.connect(vGain);
      vGain.connect(glottalSaw.frequency);
      vGain.connect(glottalTri.frequency);
      vib.start(t + 0.06);
      vib.stop(t + dur + 0.02);
    }

    glottalSaw.connect(glottalMix);
    glottalTri.connect(triWeight); triWeight.connect(glottalMix);

    // Parallel 3-formant vocal tract bank (F1, F2, F3) — defines unmistakable female vs male timbre!
    const vocalOut = ctx.createGain();
    vocalOut.gain.setValueAtTime(0.001, t);
    vocalOut.gain.linearRampToValueAtTime(vol, t + Math.min(0.018, dur * 0.16));
    vocalOut.gain.setValueAtTime(vol * 0.82, t + dur * 0.58);
    vocalOut.gain.exponentialRampToValueAtTime(0.001, t + dur);

    const formantSpecs = [
      [f1 * fScale[0], isFemale ? 6.2 : 5.4, 1.0],
      [f2 * fScale[1], isFemale ? 8.0 : 7.0, isFemale ? 0.82 : 0.65],
      [f3 * fScale[2], isFemale ? 10.5 : 9.0, isFemale ? 0.46 : 0.30],
    ];
    for (const [fc, q, weight] of formantSpecs) {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(fc, t);
      bp.Q.setValueAtTime(q, t);
      const fg = ctx.createGain();
      fg.gain.setValueAtTime(weight, t);
      glottalMix.connect(bp);
      bp.connect(fg);
      fg.connect(vocalOut);
    }

    // Airy consonant aspiration ("H-" / breath sheen — noticeably brighter & airier for female voices)
    const breath = ctx.createBufferSource();
    breath.buffer = getNoiseBuffer();
    const bBp = ctx.createBiquadFilter();
    bBp.type = "bandpass";
    bBp.frequency.setValueAtTime(isFemale ? 3150 : 1850, t);
    bBp.Q.setValueAtTime(1.8, t);
    const bGain = ctx.createGain();
    const breathLevel = (profile.breath ?? (isFemale ? 0.28 : 0.16)) * vol * 0.85;
    bGain.gain.setValueAtTime(0.001, t);
    bGain.gain.linearRampToValueAtTime(breathLevel, t + 0.012);
    bGain.gain.exponentialRampToValueAtTime(0.001, t + Math.min(dur, 0.095));
    breath.connect(bBp); bBp.connect(bGain); bGain.connect(vocalOut);

    // Gentle high-pass removes mud below vocal fundamental
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(isFemale ? 210 : 85, t);
    vocalOut.connect(hp);
    connectWithReverb(hp, sfxGain, 0.2);

    glottalSaw.start(t); glottalTri.start(t); breath.start(t);
    glottalSaw.stop(t + dur + 0.02); glottalTri.stop(t + dur + 0.02); breath.stop(t + dur + 0.02);
  } catch (e) {}
}

// ---------------------------------------------------------------------------
// Adaptive 32-bar Score Dispatch & Sequencer
// ---------------------------------------------------------------------------

/** Dispatch a single score event from `scoreStep(mode, step)` at exact AudioContext `time`. */
export function dispatchScoreEvent(event, time) {
  const { instrument, pitch, duration, velocity } = event;
  switch (instrument) {
    case "chord": playPowerChord(pitch, time, duration, velocity, !!event.mute, !!event.soft); break;
    case "pad": playPad(pitch, time, duration, velocity); break;
    case "lead": playLeadGuitar(pitch, time, duration, velocity, event.bend || 0); break;
    case "bass": playBassGuitar(pitch, time, duration, velocity, !!event.soft); break;
    case "guzheng": playGuzheng(pitch, time, duration, velocity, event.bend || 0); break;
    case "pipa": playPipa(pitch, time, duration, velocity, !!event.tremolo); break;
    case "flute": playXiaoFlute(pitch, time, duration, velocity, event.slideTo || null); break;
    case "erhu": playErhu(pitch, time, duration, velocity, event.slideTo || null); break;
    case "tanggu": playTanggu(time, velocity, event.pitch || 1.0); break;
    case "gong": playLuoGong(time, velocity, event.pitch || 1.0); break;
    case "bell": playTempleBell(pitch || 220, time, duration || 2.6, velocity); break;
    case "kick": playRockKick(time, velocity); break;
    case "snare": playRockSnare(time, velocity); break;
    case "hat": playHiHat(time, !!event.open, velocity); break;
    case "crash": playCrashCymbal(time, velocity); break;
  }
}

function startMusicSequencer() {
  if (schedulerTimer) return;
  nextNoteTime = ctx ? ctx.currentTime + 0.1 : 0;
  schedulerTimer = setInterval(() => {
    if (!ctx || ctx.state !== "running" || !musicEnabled || !soundEnabled) return;
    const mode = currentMode === "waystation" ? "select" : currentMode;
    const stepDuration = (60 / tempo) * (4 / musicStepsPerBar(mode));
    const window = scheduleWindow(nextNoteTime, ctx.currentTime, stepDuration);
    for (const time of window.times) {
      for (const event of scoreStep(mode, currentStep)) {
        dispatchScoreEvent(event, time);
      }
      currentStep = (currentStep + 1) % musicStepCount(mode);
    }
    nextNoteTime = window.next;
  }, 40);
}

// ---------------------------------------------------------------------------
// High-Impact Procedural Sound Effects (SFX) with Gendered Character Voices
// ---------------------------------------------------------------------------

export function playSfx(type, param = null) {
  if (!ctx || !soundEnabled) return;
  const t = ctx.currentTime;

  try {
    switch (type) {
      case "strike": {
        const combo = typeof param === "number" ? param : (typeof param?.combo === "number" ? param.combo : 1);
        const actor = typeof param === "string" ? param : (param?.actor ?? null);
        const actorId = resolveVoiceId(actor);
        const isFemale = actorId ? voiceProfileFor(actorId).gender === "female" : false;
        const baseFreq = (isFemale ? 640 : 480) + combo * 90;

        // Blade air-cut whoosh
        const noise = ctx.createBufferSource();
        noise.buffer = getNoiseBuffer();
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(baseFreq * 2.5, t);
        bp.frequency.exponentialRampToValueAtTime(baseFreq * 0.85, t + 0.11);
        bp.Q.setValueAtTime(isFemale ? 4.0 : 3.2, t);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.38 + combo * 0.06, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        noise.connect(bp); bp.connect(gain); gain.connect(sfxGain);
        noise.start(t); noise.stop(t + 0.13);

        // Blade shimmer ring (brighter silver chime for nimble/female fighters)
        const osc = ctx.createOscillator();
        const oGain = ctx.createGain();
        osc.type = isFemale ? "triangle" : "sawtooth";
        osc.frequency.setValueAtTime(baseFreq * 1.7, t);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.8, t + 0.085);
        oGain.gain.setValueAtTime(0.16, t);
        oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
        osc.connect(oGain); oGain.connect(sfxGain);
        osc.start(t); osc.stop(t + 0.09);

        if (actorId) playVoiceEffort(actorId, "strike", t, 0.82);
        break;
      }

      case "hit": {
        const isBoss = param === "boss" || param === true;
        const osc = ctx.createOscillator();
        const oGain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(isBoss ? 280 : 380, t);
        osc.frequency.exponentialRampToValueAtTime(isBoss ? 55 : 75, t + 0.12);
        oGain.gain.setValueAtTime(isBoss ? 0.56 : 0.4, t);
        oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
        osc.connect(oGain); oGain.connect(sfxGain);
        osc.start(t); osc.stop(t + 0.14);

        const ping = ctx.createOscillator();
        const pGain = ctx.createGain();
        ping.type = "sine";
        ping.frequency.setValueAtTime(1420, t);
        ping.frequency.exponentialRampToValueAtTime(360, t + 0.09);
        pGain.gain.setValueAtTime(0.24, t);
        pGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        ping.connect(pGain); pGain.connect(sfxGain);
        ping.start(t); ping.stop(t + 0.1);
        break;
      }

      case "finisher": {
        const actorId = resolveVoiceId(param);
        playLuoGong(t, 0.85, 0.95, sfxGain);
        playTanggu(t, 0.95, 0.85, sfxGain);
        playPowerChord(PITCHES.E2, t, 1.0, 0.8, false, false);

        const sub = ctx.createOscillator();
        const sGain = ctx.createGain();
        sub.type = "sine";
        sub.frequency.setValueAtTime(185, t);
        sub.frequency.exponentialRampToValueAtTime(36, t + 0.24);
        sGain.gain.setValueAtTime(0.62, t);
        sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
        sub.connect(sGain); sGain.connect(sfxGain);
        sub.start(t); sub.stop(t + 0.27);
        if (actorId) playVoiceEffort(actorId, "special", t, 0.9);
        break;
      }

      case "dodge": {
        const actorId = resolveVoiceId(param);
        const noise = ctx.createBufferSource();
        noise.buffer = getNoiseBuffer();
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(1800, t);
        lp.frequency.exponentialRampToValueAtTime(240, t + 0.16);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.32, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        noise.connect(lp); lp.connect(gain); gain.connect(sfxGain);
        noise.start(t); noise.stop(t + 0.19);

        const osc = ctx.createOscillator();
        const oGain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(680, t);
        osc.frequency.exponentialRampToValueAtTime(260, t + 0.15);
        oGain.gain.setValueAtTime(0.16, t);
        oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        osc.connect(oGain); oGain.connect(sfxGain);
        osc.start(t); osc.stop(t + 0.17);
        if (actorId) playVoiceEffort(actorId, "dodge", t, 0.72);
        break;
      }

      case "special": {
        const profile = voiceProfileFor(param);
        const isFemale = profile.gender === "female";
        // Every fighter emits their true gendered special battle cry!
        playVoiceEffort(param, "special", t, 0.92);

        switch (profile.specialTimbre) {
          case "blade-chime": {
            // Rapid silver twin-blade flurry + crystalline Pipa/Guzheng glissando
            [587.33, 783.99, 987.77, 1174.66].forEach((f, i) => {
              playPipa(f, t + i * 0.055, 0.24, 0.85, false, sfxGain);
            });
            playGuzheng(isFemale ? 880 : 659.25, t + 0.14, 0.75, 0.9, 120, sfxGain);
            playCrashCymbal(t + 0.18, 0.65, sfxGain);
            break;
          }
          case "flute-silk": {
            // Graceful court/silk technique: soaring Xiao Flute + cascading Guzheng arpeggio
            [440, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
              playGuzheng(f, t + i * 0.048, 0.95, 0.82, 0, sfxGain);
            });
            playXiaoFlute(783.99, t + 0.05, 0.68, 0.9, 1046.5, sfxGain);
            break;
          }
          case "spear-gale": {
            // Piercing gale sweep + singing Erhu or Lead Guitar strike
            if (isFemale) {
              playErhu(659.25, t, 0.68, 0.95, 880, sfxGain);
              playGuzheng(587.33, t + 0.06, 0.65, 0.85, 80, sfxGain);
            } else {
              playLeadGuitar(PITCHES.E5, t, 0.72, 0.95, 2, sfxGain);
            }
            const sweep = ctx.createOscillator();
            const sGain = ctx.createGain();
            sweep.type = isFemale ? "triangle" : "sawtooth";
            sweep.frequency.setValueAtTime(isFemale ? 280 : 160, t);
            sweep.frequency.exponentialRampToValueAtTime(isFemale ? 1850 : 1400, t + 0.17);
            sweep.frequency.exponentialRampToValueAtTime(isFemale ? 180 : 75, t + 0.42);
            sGain.gain.setValueAtTime(0.38, t);
            sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
            sweep.connect(sGain); sGain.connect(sfxGain);
            sweep.start(t); sweep.stop(t + 0.47);
            break;
          }
          case "drum-tide": {
            // War-drum tempest + Luo Gong burst
            playTanggu(t, 1.0, isFemale ? 1.12 : 0.92, sfxGain);
            playTanggu(t + 0.1, 0.9, isFemale ? 1.24 : 1.04, sfxGain);
            playLuoGong(t + 0.18, 0.85, isFemale ? 1.15 : 0.95, sfxGain);
            playPipa(isFemale ? 659.25 : 440, t + 0.06, 0.32, 0.85, true, sfxGain);
            break;
          }
          case "bell-thunder": {
            // Resonant bronze Temple Bell + Tanggu slam
            playTempleBell(196, t, 2.2, 0.95, sfxGain);
            playTanggu(t, 1.0, 0.82, sfxGain);
            playPowerChord(PITCHES.E2, t, 1.2, 0.85, false, false);
            break;
          }
          case "zither-wave": {
            // Night Heron / Meridian sonic zither shockwave!
            [440, 523.25, 622.25, 830.61, 880].forEach((f, i) => {
              playGuzheng(f, t + i * 0.04, 0.9, 0.92, -90, sfxGain);
            });
            playXiaoFlute(880, t + 0.08, 0.55, 0.78, 622.25, sfxGain);
            break;
          }
          case "venom-mist": {
            // Whispering jade venom mist + crisp ring chime
            const mist = ctx.createBufferSource();
            mist.buffer = getNoiseBuffer();
            const bp = ctx.createBiquadFilter();
            bp.type = "bandpass";
            bp.frequency.setValueAtTime(2600, t);
            bp.frequency.exponentialRampToValueAtTime(920, t + 0.42);
            bp.Q.setValueAtTime(4.5, t);
            const mGain = ctx.createGain();
            mGain.gain.setValueAtTime(0.34, t);
            mGain.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
            mist.connect(bp); bp.connect(mGain); mGain.connect(sfxGain);
            mist.start(t); mist.stop(t + 0.46);
            playPipa(783.99, t + 0.05, 0.35, 0.85, true, sfxGain);
            break;
          }
          case "fan-wind": {
            // Scholar fan gale: crisp snap + bamboo flute + Pipa arpeggio
            playXiaoFlute(587.33, t, 0.6, 0.85, 783.99, sfxGain);
            [392, 493.88, 587.33].forEach((f, i) => playPipa(f, t + i * 0.06, 0.3, 0.8, false, sfxGain));
            break;
          }
          default: {
            // Halberd Storm (Lü Bu, Guan Yu, Dian Wei)
            playLuoGong(t, 0.95, 0.88, sfxGain);
            playTanggu(t, 1.0, 0.85, sfxGain);
            playPowerChord(PITCHES.E2, t, 1.6, 0.95, false, false);
            playLeadGuitar(PITCHES.E5, t + 0.08, 0.7, 0.9, 2, sfxGain);
            break;
          }
        }
        break;
      }

      case "arrow_shoot": {
        const osc = ctx.createOscillator();
        const oGain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(760, t);
        osc.frequency.exponentialRampToValueAtTime(210, t + 0.08);
        oGain.gain.setValueAtTime(0.24, t);
        oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        osc.connect(oGain); oGain.connect(sfxGain);
        osc.start(t); osc.stop(t + 0.1);
        break;
      }

      case "arrow_hit": {
        const osc = ctx.createOscillator();
        const oGain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(190, t);
        osc.frequency.exponentialRampToValueAtTime(45, t + 0.08);
        oGain.gain.setValueAtTime(0.3, t);
        oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
        osc.connect(oGain); oGain.connect(sfxGain);
        osc.start(t); osc.stop(t + 0.09);
        break;
      }

      case "heal": {
        [PITCHES.D4, PITCHES.E4, PITCHES.G4, PITCHES.A4, PITCHES.D5].forEach((f, i) => {
          playGuzheng(f, t + i * 0.065, 0.85, 0.72, 0, sfxGain);
        });
        playXiaoFlute(PITCHES.A4, t + 0.12, 0.65, 0.58, PITCHES.D5, sfxGain);
        break;
      }

      case "hurt": {
        const actorId = resolveVoiceId(param);
        const profile = actorId ? voiceProfileFor(actorId) : null;
        const isFemale = profile?.gender === "female";

        // Soft physical impact thud (higher & crisper for agile female fighters; deeper for male)
        const thud = ctx.createOscillator();
        const tGain = ctx.createGain();
        thud.type = isFemale ? "triangle" : "sawtooth";
        thud.frequency.setValueAtTime(isFemale ? 210 : 135, t);
        thud.frequency.exponentialRampToValueAtTime(isFemale ? 85 : 38, t + 0.11);
        tGain.gain.setValueAtTime(isFemale ? 0.24 : 0.34, t);
        tGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        thud.connect(tGain); tGain.connect(sfxGain);
        thud.start(t); thud.stop(t + 0.13);

        // Gendered vocal reaction (female bright gasp vs. male grunt!)
        playVoiceEffort(actorId || "guard", "hurt", t, 0.88);
        break;
      }

      case "duel_open": {
        playLuoGong(t, 0.88, 0.94, sfxGain);
        playTempleBell(146.83, t + 0.06, 2.2, 0.62, sfxGain);
        break;
      }

      case "charge":
      case "enemy_windup": {
        const actorId = resolveVoiceId(param);
        const isFemale = actorId ? voiceProfileFor(actorId).gender === "female" : false;
        const osc = ctx.createOscillator();
        const oGain = ctx.createGain();
        osc.type = isFemale ? "triangle" : "sawtooth";
        osc.frequency.setValueAtTime(isFemale ? 310 : 145, t);
        osc.frequency.exponentialRampToValueAtTime(isFemale ? 980 : 490, t + 0.38);
        oGain.gain.setValueAtTime(0.01, t);
        oGain.gain.linearRampToValueAtTime(0.2, t + 0.34);
        oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        osc.connect(oGain);
        connectWithReverb(oGain, sfxGain, 0.24);
        osc.start(t); osc.stop(t + 0.44);
        if (isFemale) playGuzheng(587.33, t + 0.06, 0.45, 0.55, 100, sfxGain);
        break;
      }

      case "upgrade": {
        [PITCHES.D4, PITCHES.G4, PITCHES.A4, PITCHES.D5].forEach((f, i) => {
          playGuzheng(f, t + i * 0.075, 1.15, 0.8, 0, sfxGain);
        });
        playTempleBell(293.66, t + 0.15, 2.2, 0.65, sfxGain);
        break;
      }

      case "ui_click": {
        const osc = ctx.createOscillator();
        const oGain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(580, t);
        osc.frequency.exponentialRampToValueAtTime(175, t + 0.04);
        oGain.gain.setValueAtTime(0.17, t);
        oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
        osc.connect(oGain); oGain.connect(sfxGain);
        osc.start(t); osc.stop(t + 0.05);
        break;
      }

      case "victory": {
        // Wuxia-Anime Triumphant Fanfare: Luo Gong + Tanggu + cascading Guzheng + soaring Erhu/Lead!
        playLuoGong(t, 0.9, 1.04, sfxGain);
        playTanggu(t, 0.92, 0.96, sfxGain);
        [293.66, 392.0, 440.0, 587.33, 659.25, 783.99].forEach((f, i) => {
          playGuzheng(f, t + i * 0.065, 1.4, 0.78, 0, sfxGain);
        });
        scheduleCue(() => {
          playTanggu(null, 0.85, 1.05, sfxGain);
          playErhu(PITCHES.E5, null, 0.55, 0.88, PITCHES.G5, sfxGain);
        }, 320);
        scheduleCue(() => {
          playLuoGong(null, 0.85, 1.12, sfxGain);
          playTempleBell(PITCHES.E4, null, 2.4, 0.65, sfxGain);
          playLeadGuitar(PITCHES.E5, null, 1.35, 0.85, 2, sfxGain);
        }, 720);
        break;
      }

      case "defeat": {
        playTempleBell(146.83, t, 2.8, 0.85, sfxGain);
        playErhu(329.63, t + 0.12, 1.8, 0.75, 246.94, sfxGain);
        const osc = ctx.createOscillator();
        const oGain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(92, t);
        osc.frequency.exponentialRampToValueAtTime(34, t + 2.0);
        oGain.gain.setValueAtTime(0.4, t);
        oGain.gain.exponentialRampToValueAtTime(0.001, t + 2.2);
        osc.connect(oGain); oGain.connect(sfxGain);
        osc.start(t); osc.stop(t + 2.3);
        break;
      }
    }
  } catch (e) {}
}

// ---------------------------------------------------------------------------
// Music State Controller
// ---------------------------------------------------------------------------

function isActiveScoreMode(mode) {
  return (
    ["select", "waystation", "upgrade"].includes(mode) ||
    mode.startsWith("roam") ||
    mode.startsWith("battle") ||
    mode.startsWith("enemy-") ||
    mode.startsWith("boss")
  );
}

export function setMusicMode(mode) {
  if (currentMode === mode) return;
  const oldMode = currentMode;
  currentMode = mode;
  if (isActiveScoreMode(mode)) {
    const priorMode = oldMode === "paused" ? lastPlayingMode : oldMode;
    const scoreMode = (value) => (value === "waystation" ? "select" : value);
    if (scoreMode(mode) !== scoreMode(priorMode)) currentStep = 0;
    lastPlayingMode = mode;
  }
  clearCues();
  const enteringDuelFromRoam =
    oldMode.startsWith("roam") &&
    (mode.startsWith("battle") || mode.startsWith("enemy-") || mode.startsWith("boss"));
  if (ctx) {
    nextNoteTime = ctx.currentTime + 0.03;
    // Brief smooth crossfade envelope dip when shifting between Roam and Card Mode tracks
    if (musicGain && musicEnabled && oldMode !== "paused" && mode !== "paused" && isActiveScoreMode(mode)) {
      const now = ctx.currentTime;
      musicGain.gain.cancelScheduledValues(now);
      musicGain.gain.setValueAtTime(Math.max(0.02, musicGain.gain.value * 0.45), now);
    }
  }

  if (mode === "select" || mode === "waystation") {
    tempo = musicTempoFor("select");
    if (filterNode && ctx) filterNode.frequency.setTargetAtTime(20000, ctx.currentTime, 0.2);
  } else if (mode.startsWith("roam")) {
    tempo = musicTempoFor(mode);
    if (filterNode && ctx) filterNode.frequency.setTargetAtTime(14500, ctx.currentTime, 0.25);
  } else if (mode.startsWith("battle")) {
    tempo = musicTempoFor(mode);
    if (filterNode && ctx) filterNode.frequency.setTargetAtTime(20000, ctx.currentTime, 0.16);
    if (enteringDuelFromRoam) playLuoGong(null, 0.72, 1.04, sfxGain);
  } else if (mode.startsWith("enemy-")) {
    tempo = musicTempoFor(mode);
    if (filterNode && ctx) filterNode.frequency.setTargetAtTime(20000, ctx.currentTime, 0.16);
    if (enteringDuelFromRoam) playLuoGong(null, 0.82, 0.98, sfxGain);
  } else if (mode.startsWith("boss")) {
    tempo = musicTempoFor(mode);
    if (filterNode && ctx) filterNode.frequency.setTargetAtTime(20000, ctx.currentTime, 0.16);
    playLuoGong(null, 0.9, 0.92, sfxGain);
  } else if (mode === "upgrade") {
    tempo = musicTempoFor("upgrade");
    if (filterNode && ctx) filterNode.frequency.setTargetAtTime(6500, ctx.currentTime, 0.3);
  } else if (mode === "paused") {
    if (filterNode && ctx) filterNode.frequency.setTargetAtTime(700, ctx.currentTime, 0.15);
  } else if (mode === "victory") {
    playSfx("victory");
  } else if (mode === "defeat") {
    playSfx("defeat");
  }
  applyMix();
}

// ---------------------------------------------------------------------------
// Audio Settings & Toggles
// ---------------------------------------------------------------------------

export function isSoundEnabled() {
  return soundEnabled;
}

export function isMusicEnabled() {
  return musicEnabled;
}

function applyMix() {
  if (!ctx) return;
  const intensity =
    {
      select: 0.95,
      waystation: 0.95,
      roam: 0.88,
      "roam-bamboo": 0.86,
      "roam-canglan": 0.90,
      "roam-citadel": 0.88,
      "roam-otherworld": 0.86,
      battle: 1.12,
      "battle-bamboo": 1.08,
      "battle-canglan": 1.14,
      "battle-citadel": 1.15,
      "battle-otherworld": 1.10,
      "enemy-ashen-priest": 1.16,
      "enemy-pugilist": 1.20,
      "enemy-shadow-assassin": 1.18,
      "enemy-skiff-archer": 1.15,
      "enemy-canglan-monk": 1.20,
      "enemy-jade-sentinel": 1.18,
      "enemy-meridian-acolyte": 1.17,
      boss: 1.24,
      "boss-heron": 1.20,
      "boss-lubu": 1.26,
      "boss-sovereign": 1.26,
      "boss-zhaomin": 1.22,
      upgrade: 0.80,
      paused: 0.45,
      victory: 0.35,
      defeat: 0.25,
    }[currentMode] ?? 1;

  masterGain?.gain.setTargetAtTime(soundEnabled ? masterVolume : 0, ctx.currentTime, 0.04);
  sfxGain?.gain.setTargetAtTime(sfxVolume, ctx.currentTime, 0.04);
  musicGain?.gain.setTargetAtTime(
    musicEnabled ? Math.min(1, musicVolume * intensity) : 0,
    ctx.currentTime,
    0.12,
  );
}

export function setAudioSettings(settings) {
  const wasAudible = soundEnabled && musicEnabled;
  soundEnabled = settings.sound ?? soundEnabled;
  musicEnabled = settings.music ?? musicEnabled;
  for (const [key, value] of Object.entries(settings)) {
    if (!Number.isFinite(value)) continue;
    const v = Math.max(0, Math.min(1, value));
    if (key === "masterVolume") masterVolume = v;
    if (key === "musicVolume") musicVolume = v;
    if (key === "sfxVolume") sfxVolume = v;
  }
  if (ctx && !wasAudible && soundEnabled && musicEnabled) nextNoteTime = ctx.currentTime + 0.03;
  applyMix();
}

export function toggleSound() {
  setAudioSettings({ sound: !soundEnabled });
  return soundEnabled;
}

export function toggleMusic() {
  setAudioSettings({ music: !musicEnabled });
  return musicEnabled;
}

export function suspendAudio() {
  clearCues();
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  return ctx?.suspend?.().catch(() => {});
}

export function resumeAudio() {
  const context = initAudio();
  if (context) {
    nextNoteTime = context.currentTime + 0.05;
    startMusicSequencer();
    applyMix();
  }
  return context;
}

export async function disposeAudio() {
  clearCues();
  if (schedulerTimer) clearInterval(schedulerTimer);
  schedulerTimer = null;
  const old = ctx;
  ctx = null;
  masterGain = null;
  sfxGain = null;
  musicGain = null;
  reverbSend = null;
  reverbNode = null;
  reverbReturn = null;
  musicCompressor = null;
  outputLimiter = null;
  filterNode = null;
  noiseBuffer = null;
  initialized = false;
  if (old && old.state !== "closed" && typeof old.close === "function") await old.close();
}

export function audioStatus() {
  return {
    initialized,
    state: ctx?.state || "unavailable",
    currentMode,
    tempo,
    soundEnabled,
    musicEnabled,
  };
}

// Fallback tone for legacy compatibility
export function tone(freq = 280, len = 0.07, type = "sine", volume = 0.05) {
  if (!ctx || !soundEnabled) return;
  try {
    const o = ctx.createOscillator(), a = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.55), ctx.currentTime + len);
    a.gain.setValueAtTime(volume, ctx.currentTime);
    a.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + len);
    o.connect(a); a.connect(sfxGain);
    o.start(ctx.currentTime); o.stop(ctx.currentTime + len);
  } catch (e) {}
}
