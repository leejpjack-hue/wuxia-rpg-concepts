import { TRAILER_VOICE, TRAILER_DURATION, TRAILER_IMPACTS, TRAILER_CUTS } from '../content/trailer.js';

// One AudioContext owns the high-energy score, 柔倩 silk flourishes, SFX, voice, and shared clock.
export class TrailerAudio {
  constructor() {
    this.context = null;
    this.buffers = new Map();
    this.nodes = [];
    this.muted = false;
  }

  async prepare(language) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) throw new Error('audio-unavailable');
    this.context ||= new AudioContext();
    await this.context.resume();
    this.output ||= this.context.createGain();
    if (!this.connected) {
      this.output.connect(this.context.destination);
      this.connected = true;
    }
    this.output.gain.value = this.muted ? 0 : .86;
    await Promise.all(TRAILER_VOICE.map(async cue => {
      const key = `${language}-${cue.file}`;
      if (this.buffers.has(key)) return;
      const response = await fetch(`assets/trailer/${key}.wav`);
      if (!response.ok) throw new Error('voice-unavailable');
      this.buffers.set(key, await this.context.decodeAudioData(await response.arrayBuffer()));
    }));
  }

  mute(value) {
    this.muted = value;
    if (this.output) this.output.gain.setTargetAtTime(value ? 0 : .86, this.context.currentTime, .015);
  }

  start(language) {
    this.stop();
    const ctx = this.context;
    this.origin = ctx.currentTime + .08;

    const master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.ratio.value = 9;
    master.connect(limiter);
    limiter.connect(this.output);
    master.gain.setValueAtTime(1, this.origin);
    master.gain.setValueAtTime(1, this.origin + 9.65);
    master.gain.linearRampToValueAtTime(0, this.origin + TRAILER_DURATION);
    this.mix = master;
    this.limiter = limiter;

    const score = ctx.createGain();
    score.connect(master);
    this.score = score;
    score.gain.setValueAtTime(.88, this.origin);

    // Duck music slightly under narration while preserving punchy rhythmic drive
    for (const cue of TRAILER_VOICE) {
      score.gain.setValueAtTime(.88, this.origin + Math.max(0, cue.start - .07));
      score.gain.linearRampToValueAtTime(.56, this.origin + cue.start);
      score.gain.setValueAtTime(.56, this.origin + cue.end - .05);
      score.gain.linearRampToValueAtTime(.88, this.origin + cue.end);
    }

    const tone = (at, frequency, duration, level, type = 'sine', endFrequency = frequency, attack = .008) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, this.origin + at);
      if (endFrequency !== frequency) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), this.origin + at + duration);
      }
      gain.gain.setValueAtTime(0.0001, this.origin + at);
      gain.gain.linearRampToValueAtTime(level, this.origin + at + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.origin + at + duration);
      osc.connect(gain);
      gain.connect(score);
      osc.start(this.origin + at);
      osc.stop(this.origin + at + duration);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
      this.nodes.push(osc);
    };

    const pluck = (at, freq, dur, level, bright = 2400) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, this.origin + at);
      filter.type = 'lowpass';
      filter.Q.value = 1.6;
      filter.frequency.setValueAtTime(bright, this.origin + at);
      filter.frequency.exponentialRampToValueAtTime(Math.max(260, freq * 1.4), this.origin + at + dur);
      gain.gain.setValueAtTime(0.0001, this.origin + at);
      gain.gain.linearRampToValueAtTime(level, this.origin + at + .006);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.origin + at + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(score);
      osc.start(this.origin + at);
      osc.stop(this.origin + at + dur);
      osc.onended = () => { osc.disconnect(); filter.disconnect(); gain.disconnect(); };
      this.nodes.push(osc);
    };

    const taiko = (at, power = 1) => {
      tone(at, 148, .24, .24 * power, 'sine', 40, .004);
      tone(at, 96, .34, .14 * power, 'triangle', 36, .005);
      this.noise(at, .065, .075 * power, score, 1400, 420);
    };

    const clapper = (at, power = 1) => {
      this.noise(at, .04, .06 * power, score, 2800, 1900, 3.5);
    };

    const silkFlute = (at, freq, dur, level = .045) => {
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, this.origin + at);
      lfo.type = 'sine';
      lfo.frequency.value = 5.6;
      lfoGain.gain.value = freq * 0.012;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      gain.gain.setValueAtTime(0.0001, this.origin + at);
      gain.gain.linearRampToValueAtTime(level, this.origin + at + .06);
      gain.gain.setValueAtTime(level * 0.85, this.origin + at + dur * 0.72);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.origin + at + dur);
      osc.connect(gain);
      gain.connect(score);
      osc.start(this.origin + at);
      lfo.start(this.origin + at);
      osc.stop(this.origin + at + dur);
      lfo.stop(this.origin + at + dur);
      osc.onended = () => { osc.disconnect(); lfo.disconnect(); lfoGain.disconnect(); gain.disconnect(); };
      this.nodes.push(osc, lfo);
    };

    // 1. Heroic low power drone (D2 / A2 / D3) for cinematic weight
    [73.42, 110, 146.83].forEach(f => tone(0, f, 9.7, .034, 'triangle'));

    // 2. High-energy 150 BPM driving War Taiko + Pipa/Guzheng heroic ostinato (every 0.20s = 8th-note grid)
    const riff = [293.66, 349.23, 440, 523.25, 587.33, 523.25, 440, 392.0];
    const bassPulse = [73.42, 73.42, 87.31, 98.0, 110.0, 98.0, 87.31, 73.42];
    for (let step = 0; step < 44; step++) {
      const at = step * .20 + .05;
      if (at >= 8.75) break;
      const inGrace = at >= 2.28 && at < 3.16;
      // Driving plucked pipa riff (brighter during fury/duel, airy during grace)
      pluck(at, riff[(step * 3 + (step >> 3)) % riff.length], .28, inGrace ? .032 : .052, inGrace ? 3600 : 2800);
      // War taiko kick & syncopated martial percussion
      if (step % 2 === 0) taiko(at, inGrace ? .58 : .95);
      if (step % 4 === 3 && !inGrace) taiko(at, .72);
      if (step % 4 === 1) clapper(at, inGrace ? .5 : .9);
      if (step % 4 === 0) tone(at, bassPulse[(step >> 2) % bassPulse.length], .36, .08, 'sawtooth', bassPulse[(step >> 2) % bassPulse.length], .01);
    }

    // 3. 柔倩 (Grace & Charm) shimmering Guzheng glissando + airy Bamboo Flute phrases!
    const graceGliss = [587.33, 659.25, 698.46, 880.0, 1046.5, 1174.66, 1396.91, 1760.0];
    graceGliss.forEach((f, idx) => pluck(2.26 + idx * .042, f, .55, .042, 4600));
    silkFlute(2.42, 880.0, .36, .052);
    silkFlute(2.78, 1046.5, .40, .056);
    // Secondary silk shimmer on bamboo river squad (6.50s) and Mu Guiying oath (8.00s)
    graceGliss.slice(0, 6).forEach((f, idx) => pluck(6.50 + idx * .038, f, .45, .036, 4400));
    silkFlute(8.04, 1174.66, .52, .055);

    // 4. Rapid taiko rolls building adrenaline into Fury (3.20s), Eye-Flash (4.20s), and Finale (8.60s)
    for (const target of [2.15, 3.20, 4.20, 8.60]) {
      for (let k = 1; k <= 4; k++) taiko(Math.max(0, target - k * .065), .45 + (5 - k) * .14);
    }

    // 5. Scene-cut war drums & anime blade-draw ring at Eye-Flash (4.20s)
    const reveal = TRAILER_CUTS.find(c => c.id === 'reveal').start;
    for (const at of [0, 2.15, 3.20, 4.20, 6.50, 7.00, 7.50, reveal]) {
      taiko(at, at === reveal ? 1.35 : 1.05);
      this.noise(at, at === reveal ? 1.3 : .26, .095, score, 420, 3800);
    }
    // Metallic sword unsheathe ring for Sakuga Eye-Flash
    [1320, 1980, 2640].forEach(f => tone(4.20, f, .34, .032, 'sine', f * 1.06, .004));

    // 6. Dual Sakuga Weapon Clash Impacts (5.18s & 5.94s) + Qi Charge Vortex (5.50s)
    for (const hit of TRAILER_IMPACTS) {
      this.noise(hit.at - .22, .22, .12 * hit.power, score, 320, 4400);
      taiko(hit.at, 1.3 * hit.power);
      tone(hit.at, 88, .48, .22 * hit.power, 'sine', 30, .003);
      [740, 1174, 1760, 2349].forEach(f => tone(hit.at, f, .32, .032 * hit.power, 'sine', f * .93, .004));
    }
    // Rising qi-charge harmonic surge
    tone(5.50, 293.66, .42, .055, 'sawtooth', 880, .02);
    this.noise(5.50, .42, .085, score, 500, 4800);

    // 7. Grand Legend Finale Chord & Resonant Bronze Gong (8.60s)
    [146.83, 220.0, 293.66, 440.0, 587.33, 880.0].forEach((f, idx) =>
      tone(reveal, f, 1.36, idx < 3 ? .068 : .048, 'triangle', f, .015),
    );
    graceGliss.slice(2).forEach((f, idx) => pluck(reveal + .04 + idx * .045, f, .75, .038, 4600));

    // 8. Synchronized JA / EN voice narration buffers
    for (const cue of TRAILER_VOICE) {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = this.buffers.get(`${language}-${cue.file}`);
      source.playbackRate.value = Math.max(1, source.buffer.duration / (cue.end - cue.start));
      gain.gain.value = .98;
      source.connect(gain);
      gain.connect(master);
      source.start(this.origin + cue.start);
      source.stop(this.origin + cue.end);
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      this.nodes.push(source);
    }
  }

  noise(at, duration, level, destination, fStart = 300, fEnd = 3800, q = .65) {
    const ctx = this.context;
    const buffer = ctx.createBuffer(1, Math.max(1, Math.ceil(ctx.sampleRate * duration)), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 1729;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = seed / 1073741824 - 1;
    }
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = buffer;
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(fStart, this.origin + at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, fEnd), this.origin + at + duration * .55);
    gain.gain.setValueAtTime(0.0001, this.origin + at);
    gain.gain.linearRampToValueAtTime(level, this.origin + at + duration * .22);
    gain.gain.linearRampToValueAtTime(0.0001, this.origin + at + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    source.start(this.origin + at);
    source.stop(this.origin + at + duration);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
    this.nodes.push(source);
  }

  get time() { return Math.max(0, this.context.currentTime - this.origin); }
  pause() { return this.context?.suspend(); }
  resume() { return this.context?.resume(); }
  stop() {
    for (const node of this.nodes) {
      try { node.stop(); } catch {}
      node.disconnect();
    }
    this.nodes = [];
    this.score?.disconnect();
    this.mix?.disconnect();
    this.limiter?.disconnect();
  }
  dispose() {
    this.stop();
    return this.context?.close();
  }
}
