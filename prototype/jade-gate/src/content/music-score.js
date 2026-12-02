// Deterministic 32-bar Wuxia-Anime adaptive score engine.
// Each scene & act has its own musical scale, harmonic progression, rhythmic groove,
// multi-note flowing melody motifs, countermelody call-and-response, and 4-section arc
// (A: Theme -> B: Countermelody -> C: Atmospheric Bridge -> D: Full Climax).
// Keeping composition pure and separate from Web Audio makes every mode 100% testable in Node.
export const MUSIC_BARS = 32;

const NOTE = Object.freeze({
  // Bass & low roots
  A1: 55.00, Bb1: 58.27, B1: 61.74, C2: 65.41, D2: 73.42, Eb2: 77.78, E2: 82.41, F2: 87.31, Fs2: 92.50, G2: 98.00, Ab2: 103.83,
  A2: 110.00, Bb2: 116.54, B2: 123.47, C3: 130.81, Cs3: 138.59, D3: 146.83, Eb3: 155.56, E3: 164.81, F3: 174.61, Fs3: 185.00, G3: 196.00, Ab3: 207.65,
  // Mid register (Guzheng / Pipa / Erhu / Pad)
  A3: 220.00, Bb3: 233.08, B3: 246.94, C4: 261.63, Cs4: 277.18, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392.00, Ab4: 415.30,
  A4: 440.00, Bb4: 466.16, B4: 493.88, C5: 523.25, Cs5: 554.37, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, Fs5: 739.99, G5: 783.99, Ab5: 830.61,
  A5: 880.00, Bb5: 932.33, B5: 987.77, C6: 1046.50, D6: 1174.66, E6: 1318.51,
});

const ROOTS = Object.freeze({
  A:  { bass: NOTE.A1,  chord: NOTE.A2,  fifth: NOTE.E3,  third: NOTE.C3,  arp: [NOTE.A3, NOTE.C4, NOTE.E4, NOTE.G4, NOTE.A4, NOTE.C5] },
  Bb: { bass: NOTE.Bb1, chord: NOTE.Bb2, fifth: NOTE.F3,  third: NOTE.D3,  arp: [NOTE.Bb3, NOTE.D4, NOTE.F4, NOTE.A4, NOTE.Bb4, NOTE.D5] },
  B:  { bass: NOTE.B1,  chord: NOTE.B2,  fifth: NOTE.Fs3, third: NOTE.D3,  arp: [NOTE.B3, NOTE.D4, NOTE.Fs4, NOTE.A4, NOTE.B4, NOTE.D5] },
  C:  { bass: NOTE.C2,  chord: NOTE.C3,  fifth: NOTE.G3,  third: NOTE.Eb3, arp: [NOTE.C4, NOTE.Eb4, NOTE.G4, NOTE.Bb4, NOTE.C5, NOTE.Eb5] },
  Cmaj:{ bass: NOTE.C2, chord: NOTE.C3,  fifth: NOTE.G3,  third: NOTE.E3,  arp: [NOTE.C4, NOTE.E4, NOTE.G4, NOTE.A4, NOTE.C5, NOTE.E5] },
  Cs: { bass: NOTE.Cs3 / 2, chord: NOTE.Cs3, fifth: NOTE.Ab3, third: NOTE.E3, arp: [NOTE.Cs4, NOTE.E4, NOTE.Ab4, NOTE.B4, NOTE.Cs5, NOTE.E5] },
  D:  { bass: NOTE.D2,  chord: NOTE.D3,  fifth: NOTE.A3,  third: NOTE.F3,  arp: [NOTE.D4, NOTE.F4, NOTE.A4, NOTE.C5, NOTE.D5, NOTE.F5] },
  Dmaj:{ bass: NOTE.D2, chord: NOTE.D3,  fifth: NOTE.A3,  third: NOTE.Fs3, arp: [NOTE.D4, NOTE.Fs4, NOTE.A4, NOTE.B4, NOTE.D5, NOTE.Fs5] },
  Eb: { bass: NOTE.Eb2, chord: NOTE.Eb3, fifth: NOTE.Bb3, third: NOTE.G3,  arp: [NOTE.Eb4, NOTE.G4, NOTE.Bb4, NOTE.D5, NOTE.Eb5, NOTE.G5] },
  E:  { bass: NOTE.E2,  chord: NOTE.E2,  fifth: NOTE.B2,  third: NOTE.G2,  arp: [NOTE.E4, NOTE.G4, NOTE.B4, NOTE.D5, NOTE.E5, NOTE.G5] },
  F:  { bass: NOTE.F2,  chord: NOTE.F2,  fifth: NOTE.C3,  third: NOTE.A2,  arp: [NOTE.F4, NOTE.A4, NOTE.C5, NOTE.D5, NOTE.F5, NOTE.A5] },
  Fs: { bass: NOTE.Fs2, chord: NOTE.Fs2, fifth: NOTE.Cs3, third: NOTE.A2,  arp: [NOTE.Fs4, NOTE.A4, NOTE.Cs5, NOTE.E5, NOTE.Fs5, NOTE.A5] },
  G:  { bass: NOTE.G2,  chord: NOTE.G2,  fifth: NOTE.D3,  third: NOTE.B2,  arp: [NOTE.G4, NOTE.B4, NOTE.D5, NOTE.E5, NOTE.G5, NOTE.B5] },
  Ab: { bass: NOTE.Ab2, chord: NOTE.Ab2, fifth: NOTE.Eb3, third: NOTE.C3,  arp: [NOTE.Ab4, NOTE.C5, NOTE.Eb5, NOTE.G5, NOTE.Ab5, NOTE.C6] },
});

/**
 * Helper to expand a compact 4-bar melodic phrase table (per 8-bar section) into timed notes.
 * Each phrase entry is `[stepInBar, noteKey, duration, slideKey?]`, giving flowing
 * 3-to-6-note wuxia phrases per bar instead of a single static note!
 */
const n = (step, key, dur, slide = null) => ({
  step,
  pitch: NOTE[key],
  dur,
  slide: slide ? NOTE[slide] : null,
});

// ---------------------------------------------------------------------------
// 10 Distinct Musical Worlds (each with unique scale, chords, groove & phrases)
// ---------------------------------------------------------------------------
const THEMES = Object.freeze({
  // 1. MENU / WAYSTATION — Misty Jade Gate Overture (D minor pentatonic, 92 BPM, acoustic wuxia)
  select: {
    bpm: 92,
    stepsPerBar: 8,
    style: "ballad",
    primaryLead: "flute",
    counterLead: "erhu",
    pluck: "guzheng",
    progression: "D F Cmaj G D Bb Cmaj A F Cmaj G D Bb Cmaj A D D F G A Bb Cmaj D A F G Bb Cmaj D A D D".split(" "),
    // 4 distinct 4-bar melodies (one per 8-bar section; bars 4..7 answer bars 0..3!)
    phrases: [
      // Section A: Serene mountain flute opening
      [
        [n(0, "D5", 0.9, "F5"), n(3, "A4", 0.6), n(5, "G4", 0.55), n(6, "A4", 0.8)],
        [n(0, "C5", 0.85), n(3, "A4", 0.55), n(5, "F4", 0.85)],
        [n(0, "G4", 0.6), n(2, "A4", 0.6), n(4, "C5", 0.85, "D5"), n(6, "C5", 0.5)],
        [n(0, "A4", 1.35), n(5, "G4", 0.5), n(7, "F4", 0.45)],
      ],
      // Section B: Singing Erhu soaring theme
      [
        [n(0, "F5", 0.9, "G5"), n(3, "D5", 0.6), n(5, "C5", 0.55), n(6, "D5", 0.85)],
        [n(0, "A4", 0.7), n(2, "C5", 0.6), n(4, "D5", 0.95), n(7, "C5", 0.45)],
        [n(0, "Bb4", 0.75), n(3, "A4", 0.55), n(5, "G4", 0.6), n(7, "A4", 0.5)],
        [n(0, "D5", 1.45), n(6, "A4", 0.6)],
      ],
      // Section C: Delicate mist breakdown (sparse high flute + guzheng rain)
      [
        [n(1, "A5", 1.0, "G5"), n(5, "F5", 0.85)],
        [n(0, "D5", 0.7), n(3, "C5", 0.75), n(6, "A4", 0.7)],
        [n(1, "G5", 0.95, "F5"), n(5, "D5", 0.85)],
        [n(0, "C5", 1.25), n(5, "A4", 0.8)],
      ],
      // Section D: Full emotional crescendo (Erhu + Flute harmony)
      [
        [n(0, "D5", 0.65), n(2, "F5", 0.65), n(4, "G5", 0.85, "A5"), n(6, "F5", 0.6)],
        [n(0, "G5", 0.75), n(3, "F5", 0.55), n(5, "D5", 0.8), n(7, "C5", 0.45)],
        [n(0, "Bb4", 0.6), n(2, "D5", 0.6), n(4, "C5", 0.7), n(6, "A4", 0.65)],
        [n(0, "D5", 1.65)],
      ],
    ],
  },

  // 2. CULTIVATION / UPGRADE — Jade Qi Meditation (G major pentatonic, 100 BPM, luminous)
  upgrade: {
    bpm: 100,
    stepsPerBar: 8,
    style: "meditation",
    primaryLead: "flute",
    counterLead: "guzheng",
    pluck: "guzheng",
    progression: "G Dmaj E Cmaj G Dmaj A B Cmaj G Dmaj E A Cmaj Dmaj G G Cmaj Dmaj E G A Dmaj B Cmaj G E A Dmaj B G G".split(" "),
    phrases: [
      [
        [n(0, "B4", 0.85), n(3, "D5", 0.7), n(6, "E5", 0.7)],
        [n(0, "G5", 1.0, "E5"), n(4, "D5", 0.85)],
        [n(1, "E5", 0.75), n(4, "B4", 0.65), n(6, "A4", 0.7)],
        [n(0, "G4", 1.3), n(5, "B4", 0.65)],
      ],
      [
        [n(0, "D5", 0.65), n(2, "E5", 0.65), n(4, "G5", 0.9), n(7, "E5", 0.45)],
        [n(0, "D5", 0.8), n(3, "B4", 0.65), n(5, "A4", 0.85)],
        [n(0, "B4", 0.7), n(3, "D5", 0.7), n(5, "E5", 0.85)],
        [n(0, "G5", 1.4)],
      ],
      [
        [n(1, "E5", 0.95), n(5, "D5", 0.9)],
        [n(0, "B4", 0.8), n(4, "A4", 0.85), n(7, "B4", 0.5)],
        [n(1, "D5", 0.9), n(5, "E5", 0.85)],
        [n(0, "G5", 1.25), n(6, "D5", 0.65)],
      ],
      [
        [n(0, "G5", 0.7), n(2, "A5", 0.65), n(4, "B5", 0.95, "A5"), n(7, "G5", 0.45)],
        [n(0, "E5", 0.75), n(3, "D5", 0.65), n(5, "B4", 0.85)],
        [n(0, "A4", 0.6), n(2, "B4", 0.6), n(4, "D5", 0.75), n(6, "E5", 0.65)],
        [n(0, "G5", 1.6)],
      ],
    ],
  },

  // 3. ACT I BATTLE — Jade Gate Wuxia-Rock Duel (E minor, 138 BPM)
  battle: {
    bpm: 138,
    stepsPerBar: 16,
    style: "wuxia-rock",
    primaryLead: "erhu",
    counterLead: "lead",
    pluck: "pipa",
    progression: "E E G A Cmaj Dmaj E B E G Cmaj Dmaj A Cmaj B E E G A B Cmaj Dmaj E E G A Cmaj Dmaj E B E E".split(" "),
    phrases: [
      // Section A: Heroic Erhu blades-drawn motif
      [
        [n(0, "E5", 0.35), n(4, "G5", 0.28), n(6, "A5", 0.32), n(10, "G5", 0.28), n(12, "E5", 0.35)],
        [n(0, "D5", 0.32), n(4, "E5", 0.35), n(8, "B4", 0.45, "D5"), n(14, "E5", 0.22)],
        [n(0, "G5", 0.32), n(4, "E5", 0.28), n(8, "D5", 0.3), n(12, "B4", 0.35)],
        [n(0, "A4", 0.35), n(4, "B4", 0.35), n(8, "E5", 0.65)],
      ],
      // Section B: Blazing Electric Lead Guitar response
      [
        [n(0, "B4", 0.25), n(2, "D5", 0.25), n(4, "E5", 0.42), n(8, "G5", 0.32), n(12, "A5", 0.38)],
        [n(0, "B5", 0.45), n(6, "A5", 0.28), n(10, "G5", 0.32), n(14, "E5", 0.25)],
        [n(0, "D5", 0.3), n(4, "E5", 0.3), n(8, "G5", 0.35), n(12, "D5", 0.32)],
        [n(0, "E5", 0.65), n(10, "D5", 0.24), n(12, "B4", 0.32)],
      ],
      // Section C: Dramatic Wind-Through-Gate Bridge (Xiao Flute + Tanggu war pulse)
      [
        [n(0, "E5", 0.7, "G5"), n(8, "D5", 0.65)],
        [n(0, "C5", 0.55), n(6, "B4", 0.55), n(12, "A4", 0.45)],
        [n(0, "G4", 0.55), n(6, "A4", 0.55), n(12, "B4", 0.5, "D5")],
        [n(0, "E5", 0.85), n(12, "G5", 0.35)],
      ],
      // Section D: Full Duel Climax (Erhu + Lead octave charge!)
      [
        [n(0, "E5", 0.26), n(3, "G5", 0.26), n(6, "A5", 0.32), n(10, "B5", 0.38), n(14, "A5", 0.24)],
        [n(0, "G5", 0.3), n(4, "A5", 0.3), n(8, "B5", 0.48), n(14, "G5", 0.25)],
        [n(0, "A5", 0.32), n(4, "G5", 0.28), n(8, "E5", 0.32), n(12, "D5", 0.3)],
        [n(0, "E5", 0.78), n(12, "B4", 0.35)],
      ],
    ],
  },

  // 4. ACT I BOSS — Ashen Warden (E Phrygian dark war anthem, 158 BPM)
  boss: {
    bpm: 158,
    stepsPerBar: 16,
    style: "boss-rock",
    primaryLead: "lead",
    counterLead: "erhu",
    pluck: "pipa",
    progression: "E E F E E G F B Cmaj B A G E F B E E E G A Cmaj B F E E G Cmaj Dmaj F B E E".split(" "),
    phrases: [
      [
        [n(0, "E5", 0.28), n(3, "F5", 0.24), n(6, "E5", 0.26), n(10, "B4", 0.32), n(14, "E5", 0.22)],
        [n(0, "G5", 0.3), n(4, "F5", 0.28), n(8, "E5", 0.35), n(12, "D5", 0.28)],
        [n(0, "C5", 0.28), n(4, "B4", 0.28), n(8, "A4", 0.3), n(12, "B4", 0.32)],
        [n(0, "E5", 0.55), n(10, "F5", 0.24), n(12, "E5", 0.28)],
      ],
      [
        [n(0, "B5", 0.32), n(4, "A5", 0.25), n(6, "G5", 0.25), n(8, "F5", 0.32), n(12, "E5", 0.32)],
        [n(0, "G5", 0.28), n(4, "A5", 0.28), n(8, "B5", 0.42), n(14, "A5", 0.22)],
        [n(0, "G5", 0.26), n(3, "F5", 0.26), n(6, "E5", 0.3), n(10, "D5", 0.28), n(13, "B4", 0.28)],
        [n(0, "E5", 0.62), n(12, "B4", 0.28)],
      ],
      // Section C: Eerie Temple Bell + Flute tension bridge
      [
        [n(0, "F5", 0.65, "E5"), n(8, "B4", 0.65)],
        [n(0, "C5", 0.6), n(8, "D5", 0.6, "E5")],
        [n(0, "G5", 0.55), n(6, "F5", 0.55), n(12, "E5", 0.45)],
        [n(0, "B4", 0.7), n(12, "E5", 0.35)],
      ],
      // Section D: Relentless finale shred
      [
        [n(0, "E5", 0.22), n(2, "F5", 0.22), n(4, "G5", 0.26), n(8, "B5", 0.35), n(12, "A5", 0.28)],
        [n(0, "G5", 0.24), n(4, "F5", 0.24), n(8, "E5", 0.32), n(12, "F5", 0.28)],
        [n(0, "G5", 0.26), n(4, "A5", 0.26), n(8, "B5", 0.38), n(13, "C6", 0.26)],
        [n(0, "B5", 0.42), n(8, "E5", 0.65)],
      ],
    ],
  },

  // 5. ACT II BATTLE — Bamboo Crossing (A minor misty river groove, 126 BPM)
  "battle-bamboo": {
    bpm: 126,
    stepsPerBar: 16,
    style: "river-wuxia",
    primaryLead: "flute",
    counterLead: "erhu",
    pluck: "guzheng",
    progression: "A Cmaj D E A G Cmaj B A D E Cmaj G A B E Cmaj A G D E B Cmaj A D G E Cmaj A B G A".split(" "),
    phrases: [
      [
        [n(0, "A4", 0.42, "C5"), n(4, "D5", 0.35), n(8, "E5", 0.48), n(14, "D5", 0.25)],
        [n(0, "C5", 0.38), n(4, "A4", 0.35), n(8, "G4", 0.45), n(12, "A4", 0.35)],
        [n(0, "D5", 0.35), n(4, "E5", 0.4), n(8, "G5", 0.48, "E5"), n(14, "D5", 0.25)],
        [n(0, "E5", 0.72), n(12, "C5", 0.35)],
      ],
      [
        [n(0, "E5", 0.35), n(4, "G5", 0.35), n(8, "A5", 0.5, "G5"), n(14, "E5", 0.25)],
        [n(0, "D5", 0.38), n(4, "C5", 0.32), n(8, "A4", 0.45), n(12, "C5", 0.35)],
        [n(0, "G4", 0.35), n(4, "A4", 0.35), n(8, "C5", 0.4), n(12, "D5", 0.35)],
        [n(0, "E5", 0.7), n(12, "A4", 0.38)],
      ],
      [
        [n(0, "A5", 0.65, "G5"), n(8, "E5", 0.6)],
        [n(0, "D5", 0.55), n(6, "C5", 0.55), n(12, "G4", 0.45)],
        [n(0, "A4", 0.55), n(6, "C5", 0.55), n(12, "D5", 0.48)],
        [n(0, "E5", 0.85)],
      ],
      [
        [n(0, "A5", 0.32), n(4, "G5", 0.28), n(8, "E5", 0.35), n(12, "G5", 0.3)],
        [n(0, "A5", 0.42), n(6, "E5", 0.32), n(10, "D5", 0.32), n(14, "C5", 0.25)],
        [n(0, "D5", 0.32), n(4, "E5", 0.32), n(8, "G5", 0.38), n(12, "E5", 0.32)],
        [n(0, "A5", 0.78)],
      ],
    ],
  },

  // 6. ACT II BOSS — The Night Heron (A minor virtuosic Zither-Assassin duel, 142 BPM)
  "boss-heron": {
    bpm: 142,
    stepsPerBar: 16,
    style: "zither-boss",
    primaryLead: "guzheng",
    counterLead: "erhu",
    pluck: "guzheng",
    progression: "A A F E A G F E Cmaj A B G A E F E A D Cmaj G E A B Cmaj D E A G F E A A".split(" "),
    phrases: [
      [
        [n(0, "A5", 0.25), n(2, "G5", 0.22), n(4, "E5", 0.28), n(8, "F5", 0.3), n(10, "E5", 0.24), n(12, "C5", 0.3)],
        [n(0, "A4", 0.28), n(4, "C5", 0.25), n(6, "E5", 0.28), n(10, "Ab5", 0.35), n(14, "E5", 0.22)],
        [n(0, "F5", 0.28), n(4, "E5", 0.26), n(8, "D5", 0.3), n(12, "C5", 0.28)],
        [n(0, "B4", 0.35), n(6, "E5", 0.35), n(12, "A4", 0.38)],
      ],
      [
        [n(0, "E5", 0.3), n(4, "F5", 0.28), n(8, "A5", 0.4, "G5"), n(14, "F5", 0.22)],
        [n(0, "E5", 0.28), n(4, "D5", 0.28), n(8, "C5", 0.32), n(12, "B4", 0.32)],
        [n(0, "C5", 0.26), n(4, "D5", 0.26), n(8, "E5", 0.35), n(12, "Ab5", 0.35)],
        [n(0, "A5", 0.65), n(12, "E5", 0.3)],
      ],
      [
        [n(0, "E5", 0.65), n(8, "Ab5", 0.65, "A5")],
        [n(0, "F5", 0.55), n(8, "E5", 0.55), n(12, "D5", 0.45)],
        [n(0, "C5", 0.55), n(6, "B4", 0.55), n(12, "A4", 0.5)],
        [n(0, "E5", 0.8)],
      ],
      [
        [n(0, "A5", 0.22), n(2, "B5", 0.22), n(4, "C6", 0.32), n(8, "A5", 0.28), n(12, "G5", 0.26)],
        [n(0, "F5", 0.26), n(4, "E5", 0.26), n(8, "D5", 0.28), n(12, "E5", 0.3)],
        [n(0, "F5", 0.26), n(4, "Ab5", 0.3), n(8, "A5", 0.38), n(12, "E5", 0.3)],
        [n(0, "A5", 0.72)],
      ],
    ],
  },

  // 7. ACT III BATTLE — Mount Canglan War March (D minor epic mountain march, 144 BPM)
  "battle-canglan": {
    bpm: 144,
    stepsPerBar: 16,
    style: "war-march",
    primaryLead: "erhu",
    counterLead: "pipa",
    pluck: "pipa",
    progression: "D A G E D Cmaj G A Bb D Cmaj A G F Bb A D F G A Bb D A Bb Cmaj G D A F Bb D D".split(" "),
    phrases: [
      [
        [n(0, "D5", 0.38), n(6, "F5", 0.3), n(8, "A5", 0.42), n(12, "G5", 0.32)],
        [n(0, "F5", 0.35), n(4, "E5", 0.3), n(8, "D5", 0.38), n(12, "C5", 0.32)],
        [n(0, "Bb4", 0.35), n(4, "C5", 0.32), n(8, "D5", 0.42), n(12, "F5", 0.32)],
        [n(0, "E5", 0.45), n(8, "A4", 0.55)],
      ],
      [
        [n(0, "A5", 0.32), n(4, "G5", 0.28), n(8, "F5", 0.35), n(12, "E5", 0.3)],
        [n(0, "D5", 0.32), n(4, "F5", 0.32), n(8, "G5", 0.4), n(12, "A5", 0.35)],
        [n(0, "Bb5", 0.38), n(6, "A5", 0.3), n(10, "G5", 0.3), n(14, "F5", 0.25)],
        [n(0, "A5", 0.65), n(12, "D5", 0.35)],
      ],
      [
        [n(0, "D5", 0.7, "F5"), n(8, "C5", 0.65)],
        [n(0, "Bb4", 0.65), n(8, "A4", 0.65)],
        [n(0, "G4", 0.6), n(6, "A4", 0.55), n(12, "C5", 0.5)],
        [n(0, "D5", 0.85)],
      ],
      [
        [n(0, "D5", 0.28), n(4, "F5", 0.28), n(8, "A5", 0.38), n(12, "Bb5", 0.32)],
        [n(0, "A5", 0.3), n(4, "G5", 0.28), n(8, "F5", 0.32), n(12, "G5", 0.3)],
        [n(0, "A5", 0.32), n(4, "F5", 0.28), n(8, "E5", 0.32), n(12, "C5", 0.3)],
        [n(0, "D5", 0.78)],
      ],
    ],
  },

  // 8. ACT III BOSS — Lü Bu Skybreaker (E Phrygian/Minor blistering shred-wuxia, 164 BPM)
  "boss-lubu": {
    bpm: 164,
    stepsPerBar: 16,
    style: "shred-boss",
    primaryLead: "lead",
    counterLead: "erhu",
    pluck: "pipa",
    progression: "E B E G A E B Cmaj E Dmaj Cmaj B A G F B E E G A B E Cmaj B G Dmaj E Cmaj B F E E".split(" "),
    phrases: [
      [
        [n(0, "E5", 0.22), n(2, "B5", 0.22), n(4, "A5", 0.22), n(6, "G5", 0.22), n(8, "E5", 0.28), n(12, "G5", 0.26)],
        [n(0, "A5", 0.26), n(4, "B5", 0.32), n(8, "C6", 0.32), n(12, "B5", 0.26)],
        [n(0, "A5", 0.24), n(3, "G5", 0.24), n(6, "F5", 0.26), n(10, "E5", 0.26), n(13, "D5", 0.24)],
        [n(0, "E5", 0.45), n(8, "B4", 0.28), n(12, "E5", 0.28)],
      ],
      [
        [n(0, "B5", 0.26), n(4, "C6", 0.26), n(8, "D6", 0.35), n(12, "C6", 0.25)],
        [n(0, "B5", 0.24), n(4, "A5", 0.24), n(8, "G5", 0.28), n(12, "A5", 0.26)],
        [n(0, "B5", 0.26), n(4, "G5", 0.24), n(8, "F5", 0.28), n(12, "E5", 0.28)],
        [n(0, "B5", 0.58), n(12, "E5", 0.28)],
      ],
      [
        [n(0, "E5", 0.6), n(8, "G5", 0.55, "A5")],
        [n(0, "B5", 0.6), n(8, "F5", 0.55)],
        [n(0, "G5", 0.5), n(6, "A5", 0.5), n(12, "B5", 0.45)],
        [n(0, "E5", 0.72)],
      ],
      [
        [n(0, "E5", 0.2), n(2, "G5", 0.2), n(4, "A5", 0.2), n(6, "B5", 0.24), n(8, "D6", 0.34), n(12, "B5", 0.26)],
        [n(0, "C6", 0.24), n(4, "B5", 0.24), n(8, "A5", 0.26), n(12, "G5", 0.26)],
        [n(0, "F5", 0.24), n(4, "G5", 0.24), n(8, "A5", 0.28), n(12, "B5", 0.28)],
        [n(0, "E6", 0.72)],
      ],
    ],
  },

  // 9. ACT IV BATTLE — Meridian Citadel (C minor blood-moon imperial, 148 BPM)
  "battle-citadel": {
    bpm: 148,
    stepsPerBar: 16,
    style: "imperial",
    primaryLead: "erhu",
    counterLead: "lead",
    pluck: "pipa",
    progression: "C Ab Eb Bb C F Ab G C Eb F G Ab Bb G C C Ab Bb C Eb F G Ab Bb G C Ab F G C C".split(" "),
    phrases: [
      [
        [n(0, "C5", 0.4), n(4, "Eb5", 0.32), n(8, "G5", 0.45, "Ab5"), n(14, "G5", 0.24)],
        [n(0, "F5", 0.35), n(4, "Eb5", 0.32), n(8, "D5", 0.4), n(12, "C5", 0.35)],
        [n(0, "Ab4", 0.35), n(4, "Bb4", 0.35), n(8, "C5", 0.42), n(12, "Eb5", 0.32)],
        [n(0, "G5", 0.65), n(12, "D5", 0.35)],
      ],
      [
        [n(0, "G5", 0.32), n(4, "Ab5", 0.32), n(8, "Bb5", 0.42), n(12, "Ab5", 0.3)],
        [n(0, "G5", 0.32), n(4, "F5", 0.3), n(8, "Eb5", 0.38), n(12, "D5", 0.3)],
        [n(0, "Eb5", 0.3), n(4, "F5", 0.3), n(8, "G5", 0.42), n(12, "F5", 0.3)],
        [n(0, "C5", 0.72)],
      ],
      [
        [n(0, "C6", 0.65, "Bb5"), n(8, "Ab5", 0.6)],
        [n(0, "G5", 0.55), n(8, "F5", 0.55), n(12, "Eb5", 0.45)],
        [n(0, "D5", 0.55), n(6, "Eb5", 0.55), n(12, "G5", 0.5)],
        [n(0, "C5", 0.85)],
      ],
      [
        [n(0, "C5", 0.28), n(4, "Eb5", 0.28), n(8, "G5", 0.35), n(12, "C6", 0.38)],
        [n(0, "Bb5", 0.3), n(4, "Ab5", 0.28), n(8, "G5", 0.34), n(12, "F5", 0.3)],
        [n(0, "Eb5", 0.3), n(4, "F5", 0.3), n(8, "G5", 0.38), n(12, "Bb5", 0.32)],
        [n(0, "C6", 0.78)],
      ],
    ],
  },

  // 10. ACT IV BOSS — The Ashen Sovereign (C minor apocalyptic finale, 162 BPM)
  "boss-sovereign": {
    bpm: 162,
    stepsPerBar: 16,
    style: "imperial-boss",
    primaryLead: "erhu",
    counterLead: "lead",
    pluck: "guzheng",
    progression: "C C Ab G C Eb F G Ab G F Eb C Ab G C C Eb F Ab Bb G C Ab C Eb G Bb Ab G C C".split(" "),
    phrases: [
      [
        [n(0, "C5", 0.3), n(3, "G5", 0.28), n(6, "Ab5", 0.32), n(10, "G5", 0.26), n(13, "Eb5", 0.26)],
        [n(0, "F5", 0.28), n(4, "G5", 0.3), n(8, "Bb5", 0.38), n(12, "Ab5", 0.28)],
        [n(0, "G5", 0.28), n(4, "F5", 0.26), n(8, "Eb5", 0.3), n(12, "D5", 0.28)],
        [n(0, "C5", 0.58), n(10, "G5", 0.35)],
      ],
      [
        [n(0, "C6", 0.34), n(4, "Bb5", 0.26), n(8, "Ab5", 0.32), n(12, "G5", 0.28)],
        [n(0, "Ab5", 0.28), n(4, "Bb5", 0.28), n(8, "C6", 0.42), n(14, "Bb5", 0.22)],
        [n(0, "G5", 0.28), n(4, "Ab5", 0.28), n(8, "F5", 0.3), n(12, "G5", 0.3)],
        [n(0, "C6", 0.65)],
      ],
      [
        [n(0, "Ab5", 0.65, "G5"), n(8, "Eb5", 0.65)],
        [n(0, "F5", 0.6), n(8, "G5", 0.65)],
        [n(0, "Bb5", 0.55), n(6, "Ab5", 0.55), n(12, "G5", 0.45)],
        [n(0, "C6", 0.78)],
      ],
      [
        [n(0, "C6", 0.24), n(3, "Bb5", 0.24), n(6, "Ab5", 0.26), n(10, "G5", 0.28), n(14, "Ab5", 0.24)],
        [n(0, "Bb5", 0.26), n(4, "C6", 0.32), n(8, "D6", 0.38), n(12, "C6", 0.28)],
        [n(0, "Bb5", 0.26), n(4, "Ab5", 0.26), n(8, "G5", 0.3), n(12, "B5", 0.28)],
        [n(0, "C6", 0.78)],
      ],
    ],
  },

  // 11. ACT V BATTLE — Otherworld Cloud Causeway (B minor spirited steppe-court, 134 BPM)
  "battle-otherworld": {
    bpm: 134,
    stepsPerBar: 16,
    style: "steppe-wuxia",
    primaryLead: "flute",
    counterLead: "pipa",
    pluck: "guzheng",
    progression: "B Dmaj E Fs B A G Fs E G A B Dmaj A G Fs B Dmaj A B G E Fs B Dmaj E G A B Fs B B".split(" "),
    phrases: [
      [
        [n(0, "B4", 0.35), n(4, "D5", 0.3), n(6, "E5", 0.3), n(10, "Fs5", 0.38), n(14, "E5", 0.24)],
        [n(0, "D5", 0.35), n(4, "B4", 0.32), n(8, "A4", 0.38), n(12, "B4", 0.32)],
        [n(0, "E5", 0.32), n(4, "Fs5", 0.35), n(8, "A5", 0.45), n(12, "Fs5", 0.32)],
        [n(0, "E5", 0.45), n(8, "D5", 0.32), n(12, "B4", 0.35)],
      ],
      [
        [n(0, "Fs5", 0.32), n(4, "A5", 0.32), n(8, "B5", 0.45), n(14, "A5", 0.24)],
        [n(0, "Fs5", 0.32), n(4, "E5", 0.3), n(8, "D5", 0.35), n(12, "E5", 0.32)],
        [n(0, "G5", 0.32), n(4, "Fs5", 0.3), n(8, "E5", 0.35), n(12, "D5", 0.3)],
        [n(0, "B4", 0.7)],
      ],
      [
        [n(0, "B5", 0.65, "A5"), n(8, "Fs5", 0.6)],
        [n(0, "E5", 0.55), n(6, "D5", 0.55), n(12, "A4", 0.48)],
        [n(0, "B4", 0.55), n(6, "D5", 0.55), n(12, "Fs5", 0.5)],
        [n(0, "E5", 0.8)],
      ],
      [
        [n(0, "B5", 0.28), n(4, "A5", 0.26), n(8, "Fs5", 0.32), n(12, "A5", 0.3)],
        [n(0, "B5", 0.38), n(6, "A5", 0.28), n(10, "Fs5", 0.3), n(14, "E5", 0.24)],
        [n(0, "D5", 0.3), n(4, "E5", 0.3), n(8, "Fs5", 0.35), n(12, "A5", 0.32)],
        [n(0, "B5", 0.75)],
      ],
    ],
  },

  // 12. ACT V BOSS — Zhao Min (B minor swift luminous blade dance, 150 BPM)
  "boss-zhaomin": {
    bpm: 150,
    stepsPerBar: 16,
    style: "steppe-boss",
    primaryLead: "erhu",
    counterLead: "flute",
    pluck: "guzheng",
    progression: "B B G Fs B A G Fs E G A B Dmaj A G Fs B Dmaj E Fs G A B Fs E G Dmaj A B Fs B B".split(" "),
    phrases: [
      [
        [n(0, "B5", 0.28), n(3, "A5", 0.24), n(6, "Fs5", 0.28), n(10, "E5", 0.28), n(13, "D5", 0.24)],
        [n(0, "E5", 0.28), n(4, "Fs5", 0.28), n(8, "A5", 0.38), n(12, "B5", 0.3)],
        [n(0, "G5", 0.28), n(4, "Fs5", 0.26), n(8, "E5", 0.3), n(12, "D5", 0.28)],
        [n(0, "Fs5", 0.55), n(10, "B4", 0.35)],
      ],
      [
        [n(0, "D5", 0.26), n(4, "E5", 0.26), n(8, "Fs5", 0.32), n(12, "B5", 0.35)],
        [n(0, "A5", 0.28), n(4, "G5", 0.26), n(8, "Fs5", 0.32), n(12, "E5", 0.28)],
        [n(0, "D5", 0.26), n(4, "Fs5", 0.28), n(8, "A5", 0.36), n(12, "G5", 0.28)],
        [n(0, "B5", 0.65)],
      ],
      [
        [n(0, "Fs5", 0.6, "A5"), n(8, "E5", 0.6)],
        [n(0, "D5", 0.55), n(8, "E5", 0.55), n(12, "Fs5", 0.45)],
        [n(0, "A5", 0.55), n(6, "G5", 0.55), n(12, "Fs5", 0.48)],
        [n(0, "B5", 0.78)],
      ],
      [
        [n(0, "B5", 0.24), n(3, "A5", 0.24), n(6, "B5", 0.28), n(10, "D6", 0.35), n(14, "B5", 0.24)],
        [n(0, "A5", 0.26), n(4, "Fs5", 0.26), n(8, "E5", 0.28), n(12, "Fs5", 0.28)],
        [n(0, "G5", 0.26), n(4, "A5", 0.26), n(8, "B5", 0.35), n(12, "A5", 0.28)],
        [n(0, "B5", 0.75)],
      ],
    ],
  },

  // -------------------------------------------------------------------------
  // 5 Calm Atmospheric Roam Exploration Themes (distinct from Card Mode duels!)
  // -------------------------------------------------------------------------

  // 13. ACT I ROAM — Jade Gate Mountain Trail (D Dorian lyrical flute & guzheng, 104 BPM)
  roam: {
    bpm: 104,
    stepsPerBar: 8,
    style: "roam",
    primaryLead: "flute",
    counterLead: "erhu",
    pluck: "guzheng",
    progression: "D Cmaj G A D F Cmaj G Bb Cmaj D A F G A D D Cmaj F G Bb Cmaj A D G F Cmaj A Bb Cmaj D D".split(" "),
    phrases: [
      [
        [n(0, "A4", 0.75, "C5"), n(3, "D5", 0.7), n(6, "E5", 0.65)],
        [n(0, "D5", 0.65), n(2, "C5", 0.65), n(4, "A4", 0.8), n(7, "G4", 0.45)],
        [n(0, "A4", 0.7), n(3, "G4", 0.6), n(5, "F4", 0.65), n(7, "G4", 0.45)],
        [n(0, "A4", 1.25), n(6, "D5", 0.55)],
      ],
      [
        [n(0, "D5", 0.7), n(2, "F5", 0.65), n(4, "E5", 0.75), n(6, "D5", 0.6)],
        [n(0, "C5", 0.75), n(3, "A4", 0.65), n(5, "G4", 0.8)],
        [n(0, "Bb4", 0.65), n(2, "C5", 0.6), n(4, "D5", 0.8), n(6, "C5", 0.55)],
        [n(0, "A4", 1.35)],
      ],
      [
        [n(1, "F5", 0.95, "E5"), n(5, "D5", 0.85)],
        [n(0, "C5", 0.8), n(4, "G4", 0.85)],
        [n(1, "A4", 0.85, "C5"), n(5, "D5", 0.85)],
        [n(0, "E5", 1.2), n(5, "D5", 0.7)],
      ],
      [
        [n(0, "F5", 0.65), n(2, "G5", 0.65), n(4, "A5", 0.85, "G5"), n(6, "F5", 0.6)],
        [n(0, "E5", 0.7), n(3, "D5", 0.6), n(5, "C5", 0.75), n(7, "A4", 0.45)],
        [n(0, "G4", 0.6), n(2, "A4", 0.6), n(4, "C5", 0.7), n(6, "E5", 0.6)],
        [n(0, "D5", 1.55)],
      ],
    ],
  },

  // 14. ACT II ROAM — Whispering Bamboo Mist Walk (A minor nocturnal flute & water guzheng, 98 BPM)
  "roam-bamboo": {
    bpm: 98,
    stepsPerBar: 8,
    style: "roam",
    primaryLead: "flute",
    counterLead: "erhu",
    pluck: "guzheng",
    progression: "A G F E A Cmaj G E D E F G A E G A A F Cmaj G D E A G F Cmaj D E A G A A".split(" "),
    phrases: [
      [
        [n(0, "E5", 0.85, "G5"), n(4, "D5", 0.7), n(6, "C5", 0.65)],
        [n(0, "B4", 0.75), n(3, "A4", 0.7), n(6, "G4", 0.7)],
        [n(0, "A4", 0.7), n(2, "C5", 0.65), n(4, "D5", 0.85, "C5"), n(7, "B4", 0.45)],
        [n(0, "E5", 1.35)],
      ],
      [
        [n(0, "C5", 0.7), n(2, "D5", 0.65), n(4, "E5", 0.85), n(6, "G5", 0.6)],
        [n(0, "A5", 0.85, "G5"), n(4, "E5", 0.7), n(6, "D5", 0.6)],
        [n(0, "C5", 0.65), n(3, "B4", 0.6), n(5, "A4", 0.8)],
        [n(0, "G4", 0.7), n(3, "A4", 1.15)],
      ],
      [
        [n(1, "G5", 0.95), n(5, "E5", 0.9)],
        [n(0, "D5", 0.8), n(4, "C5", 0.85)],
        [n(1, "B4", 0.9, "C5"), n(5, "E5", 0.85)],
        [n(0, "A4", 1.35)],
      ],
      [
        [n(0, "E5", 0.65), n(2, "G5", 0.65), n(4, "A5", 0.9), n(7, "G5", 0.45)],
        [n(0, "E5", 0.7), n(3, "D5", 0.65), n(5, "C5", 0.75), n(7, "B4", 0.45)],
        [n(0, "C5", 0.65), n(2, "D5", 0.6), n(4, "E5", 0.75), n(6, "B4", 0.6)],
        [n(0, "A4", 1.55)],
      ],
    ],
  },

  // 15. ACT III ROAM — Mount Canglan Cloud Ascent (G minor wind-swept stone road, 108 BPM)
  "roam-canglan": {
    bpm: 108,
    stepsPerBar: 8,
    style: "roam",
    primaryLead: "erhu",
    counterLead: "flute",
    pluck: "guzheng",
    progression: "G F Eb D G Bb C D Eb F G D C Bb A D G Bb F C Eb D G F C Bb Eb F G D G G".split(" "),
    phrases: [
      [
        [n(0, "G4", 0.7), n(2, "Bb4", 0.65), n(4, "D5", 0.85, "C5"), n(7, "Bb4", 0.45)],
        [n(0, "A4", 0.75), n(3, "G4", 0.65), n(5, "F4", 0.75)],
        [n(0, "G4", 0.65), n(2, "A4", 0.6), n(4, "Bb4", 0.75), n(6, "C5", 0.6)],
        [n(0, "D5", 1.3)],
      ],
      [
        [n(0, "D5", 0.7), n(2, "F5", 0.65), n(4, "G5", 0.85), n(6, "F5", 0.55)],
        [n(0, "Eb5", 0.75), n(3, "D5", 0.6), n(5, "C5", 0.75)],
        [n(0, "Bb4", 0.65), n(2, "C5", 0.6), n(4, "D5", 0.75), n(6, "A4", 0.6)],
        [n(0, "G4", 1.4)],
      ],
      [
        [n(1, "G5", 0.95, "F5"), n(5, "D5", 0.85)],
        [n(0, "C5", 0.8), n(4, "Bb4", 0.85)],
        [n(1, "Eb5", 0.9), n(5, "D5", 0.85)],
        [n(0, "A4", 1.25), n(6, "D5", 0.6)],
      ],
      [
        [n(0, "G5", 0.65), n(2, "F5", 0.6), n(4, "Eb5", 0.75), n(6, "D5", 0.6)],
        [n(0, "C5", 0.7), n(3, "D5", 0.65), n(5, "F5", 0.75)],
        [n(0, "Eb5", 0.6), n(2, "D5", 0.6), n(4, "C5", 0.7), n(6, "A4", 0.6)],
        [n(0, "G4", 1.55)],
      ],
    ],
  },

  // 16. ACT IV ROAM — Meridian Citadel Moonlit Corridor (C minor brooding imperial walk, 106 BPM)
  "roam-citadel": {
    bpm: 106,
    stepsPerBar: 8,
    style: "roam",
    primaryLead: "erhu",
    counterLead: "flute",
    pluck: "guzheng",
    progression: "C Bb Ab G C Eb F G Ab Bb C G F Eb D G C Ab Bb Eb F G Ab G C Bb Ab F G C C C".split(" "),
    phrases: [
      [
        [n(0, "G4", 0.75), n(2, "C5", 0.7), n(4, "Eb5", 0.85, "D5"), n(7, "C5", 0.45)],
        [n(0, "Bb4", 0.75), n(3, "Ab4", 0.65), n(5, "G4", 0.8)],
        [n(0, "Ab4", 0.7), n(2, "Bb4", 0.65), n(4, "C5", 0.8), n(6, "D5", 0.6)],
        [n(0, "G4", 1.35)],
      ],
      [
        [n(0, "Eb5", 0.75), n(2, "F5", 0.65), n(4, "G5", 0.85), n(6, "F5", 0.55)],
        [n(0, "Eb5", 0.75), n(3, "D5", 0.65), n(5, "C5", 0.75)],
        [n(0, "Bb4", 0.65), n(2, "C5", 0.6), n(4, "Ab4", 0.75), n(6, "G4", 0.65)],
        [n(0, "C5", 1.4)],
      ],
      [
        [n(1, "Ab5", 0.95, "G5"), n(5, "Eb5", 0.85)],
        [n(0, "F5", 0.8), n(4, "D5", 0.85)],
        [n(1, "Eb5", 0.9), n(5, "C5", 0.85)],
        [n(0, "G4", 1.3)],
      ],
      [
        [n(0, "C5", 0.65), n(2, "Eb5", 0.65), n(4, "G5", 0.85, "Ab5"), n(6, "G5", 0.6)],
        [n(0, "F5", 0.7), n(3, "Eb5", 0.65), n(5, "D5", 0.75)],
        [n(0, "Eb5", 0.6), n(2, "D5", 0.6), n(4, "C5", 0.7), n(6, "Bb4", 0.6)],
        [n(0, "C5", 1.55)],
      ],
    ],
  },

  // 17. ACT V ROAM — Otherworld Cloud Causeway (B minor dreamy lantern-lit courtyard, 102 BPM)
  "roam-otherworld": {
    bpm: 102,
    stepsPerBar: 8,
    style: "roam",
    primaryLead: "flute",
    counterLead: "erhu",
    pluck: "guzheng",
    progression: "B A G Fs B Dmaj E Fs G A B Fs E Dmaj A Fs B G Dmaj A E Fs G A B A G Fs B Fs B B".split(" "),
    phrases: [
      [
        [n(0, "Fs5", 0.8, "E5"), n(3, "D5", 0.7), n(6, "B4", 0.7)],
        [n(0, "A4", 0.75), n(3, "B4", 0.65), n(5, "D5", 0.8)],
        [n(0, "E5", 0.7), n(2, "Fs5", 0.65), n(4, "G5", 0.85, "Fs5"), n(7, "E5", 0.45)],
        [n(0, "Fs5", 1.35)],
      ],
      [
        [n(0, "D5", 0.7), n(2, "E5", 0.65), n(4, "Fs5", 0.85), n(6, "A5", 0.6)],
        [n(0, "B5", 0.85, "A5"), n(4, "Fs5", 0.7), n(6, "E5", 0.6)],
        [n(0, "D5", 0.65), n(3, "B4", 0.65), n(5, "A4", 0.8)],
        [n(0, "B4", 1.4)],
      ],
      [
        [n(1, "A5", 0.95, "G5"), n(5, "Fs5", 0.85)],
        [n(0, "E5", 0.8), n(4, "D5", 0.85)],
        [n(1, "Fs5", 0.9), n(5, "E5", 0.85)],
        [n(0, "B4", 1.35)],
      ],
      [
        [n(0, "B4", 0.65), n(2, "D5", 0.65), n(4, "Fs5", 0.85), n(6, "A5", 0.6)],
        [n(0, "G5", 0.7), n(3, "Fs5", 0.65), n(5, "E5", 0.75)],
        [n(0, "D5", 0.6), n(2, "E5", 0.6), n(4, "Fs5", 0.75), n(6, "A4", 0.6)],
        [n(0, "B4", 1.55)],
      ],
    ],
  },

  // -------------------------------------------------------------------------
  // 7 Dedicated Key-Enemy Signature Card Mode Battle Themes
  // -------------------------------------------------------------------------

  // 18. KEY ENEMY — Ashen Priest (F# minor eerie occult temple bells, drone & hypnotic erhu, 132 BPM)
  "enemy-ashen-priest": {
    bpm: 132,
    stepsPerBar: 16,
    style: "occult-chant",
    primaryLead: "erhu",
    counterLead: "flute",
    pluck: "pipa",
    progression: "Fs Fs G Fs Fs Dmaj E Fs B A G Fs E Dmaj Cs Fs Fs G A Fs B G E Fs Dmaj E G Fs E Cs Fs Fs".split(" "),
    phrases: [
      [
        [n(0, "Fs5", 0.45, "G5"), n(6, "Fs5", 0.35), n(10, "E5", 0.38), n(14, "Cs5", 0.28)],
        [n(0, "D5", 0.42), n(6, "Cs5", 0.35), n(10, "B4", 0.45)],
        [n(0, "Cs5", 0.38), n(4, "E5", 0.36), n(8, "G5", 0.48, "Fs5"), n(14, "E5", 0.25)],
        [n(0, "Fs5", 0.78), n(12, "Cs5", 0.35)],
      ],
      [
        [n(0, "A5", 0.38), n(4, "G5", 0.32), n(8, "Fs5", 0.42), n(12, "E5", 0.35)],
        [n(0, "Fs5", 0.36), n(4, "G5", 0.34), n(8, "A5", 0.46), n(14, "G5", 0.26)],
        [n(0, "Fs5", 0.36), n(4, "E5", 0.34), n(8, "D5", 0.4), n(12, "Cs5", 0.36)],
        [n(0, "Fs5", 0.72)],
      ],
      [
        [n(0, "G5", 0.72, "Fs5"), n(8, "Cs5", 0.68)],
        [n(0, "D5", 0.65), n(8, "E5", 0.65, "Fs5")],
        [n(0, "A5", 0.62), n(8, "G5", 0.62)],
        [n(0, "Fs5", 0.85)],
      ],
      [
        [n(0, "Fs5", 0.28), n(3, "G5", 0.28), n(6, "A5", 0.34), n(10, "G5", 0.3), n(13, "Fs5", 0.3)],
        [n(0, "E5", 0.32), n(4, "Fs5", 0.32), n(8, "G5", 0.42), n(12, "E5", 0.32)],
        [n(0, "D5", 0.32), n(4, "E5", 0.32), n(8, "Fs5", 0.38), n(12, "Cs5", 0.32)],
        [n(0, "Fs5", 0.78)],
      ],
    ],
  },

  // 19. KEY ENEMY — Iron Pugilist (D minor fast percussive bionic street-brawler, 152 BPM)
  "enemy-pugilist": {
    bpm: 152,
    stepsPerBar: 16,
    style: "brawler-groove",
    primaryLead: "lead",
    counterLead: "erhu",
    pluck: "pipa",
    progression: "D D F G D Bb Cmaj A D F G Bb Cmaj A G D D Cmaj Bb A D F G A Bb Cmaj D A F G D D".split(" "),
    phrases: [
      [
        [n(0, "D5", 0.24), n(3, "F5", 0.22), n(6, "D5", 0.22), n(8, "G5", 0.3), n(12, "F5", 0.24), n(14, "D5", 0.22)],
        [n(0, "C5", 0.26), n(4, "D5", 0.28), n(8, "A4", 0.34), n(12, "C5", 0.28)],
        [n(0, "F5", 0.26), n(4, "G5", 0.26), n(8, "A5", 0.36), n(12, "G5", 0.26)],
        [n(0, "D5", 0.52), n(10, "C5", 0.24), n(12, "A4", 0.28)],
      ],
      [
        [n(0, "A5", 0.26), n(3, "G5", 0.22), n(6, "F5", 0.24), n(10, "G5", 0.28), n(14, "A5", 0.22)],
        [n(0, "Bb5", 0.32), n(6, "A5", 0.26), n(10, "G5", 0.28), n(14, "F5", 0.22)],
        [n(0, "E5", 0.26), n(4, "F5", 0.26), n(8, "G5", 0.32), n(12, "E5", 0.28)],
        [n(0, "D5", 0.6)],
      ],
      [
        [n(0, "D5", 0.62, "F5"), n(8, "A4", 0.62)],
        [n(0, "Bb4", 0.58), n(8, "C5", 0.58)],
        [n(0, "D5", 0.55), n(6, "F5", 0.55), n(12, "G5", 0.45)],
        [n(0, "A5", 0.72)],
      ],
      [
        [n(0, "D5", 0.22), n(2, "F5", 0.22), n(4, "G5", 0.24), n(8, "Bb5", 0.34), n(12, "A5", 0.26)],
        [n(0, "G5", 0.24), n(4, "F5", 0.24), n(8, "E5", 0.3), n(12, "G5", 0.28)],
        [n(0, "A5", 0.26), n(4, "G5", 0.24), n(8, "F5", 0.28), n(12, "C5", 0.26)],
        [n(0, "D5", 0.72)],
      ],
    ],
  },

  // 20. KEY ENEMY — Shadow Assassin (B minor high-tempo stealthy pipa flurry & razor flute, 156 BPM)
  "enemy-shadow-assassin": {
    bpm: 156,
    stepsPerBar: 16,
    style: "assassin-flurry",
    primaryLead: "flute",
    counterLead: "erhu",
    pluck: "pipa",
    progression: "B B Cmaj B B G Fs B E Fs G A B Cmaj Fs B B G E Fs B A G Fs E G Fs B Cmaj A Fs B".split(" "),
    phrases: [
      [
        [n(0, "B5", 0.2), n(2, "C6", 0.2), n(4, "B5", 0.22), n(6, "G5", 0.22), n(8, "Fs5", 0.28), n(12, "B4", 0.26)],
        [n(0, "D5", 0.24), n(4, "E5", 0.24), n(8, "Fs5", 0.32), n(12, "G5", 0.26)],
        [n(0, "A5", 0.24), n(3, "G5", 0.22), n(6, "Fs5", 0.24), n(10, "E5", 0.26), n(13, "D5", 0.24)],
        [n(0, "B4", 0.48), n(10, "Fs5", 0.26), n(14, "B5", 0.22)],
      ],
      [
        [n(0, "Fs5", 0.24), n(3, "G5", 0.22), n(6, "A5", 0.26), n(10, "B5", 0.32), n(14, "G5", 0.22)],
        [n(0, "Fs5", 0.24), n(4, "E5", 0.24), n(8, "D5", 0.28), n(12, "Cs5", 0.28)],
        [n(0, "D5", 0.24), n(4, "Fs5", 0.24), n(8, "B5", 0.34), n(12, "A5", 0.26)],
        [n(0, "Fs5", 0.58)],
      ],
      [
        [n(0, "B5", 0.58, "C6"), n(8, "Fs5", 0.58)],
        [n(0, "G5", 0.55), n(8, "E5", 0.55)],
        [n(0, "D5", 0.52), n(6, "E5", 0.52), n(12, "Fs5", 0.45)],
        [n(0, "B5", 0.72)],
      ],
      [
        [n(0, "B5", 0.2), n(2, "A5", 0.2), n(4, "G5", 0.22), n(6, "Fs5", 0.22), n(8, "B5", 0.32), n(12, "C6", 0.28)],
        [n(0, "B5", 0.24), n(4, "G5", 0.24), n(8, "Fs5", 0.28), n(12, "E5", 0.26)],
        [n(0, "G5", 0.24), n(4, "Fs5", 0.24), n(8, "D5", 0.28), n(12, "Fs5", 0.26)],
        [n(0, "B5", 0.7)],
      ],
    ],
  },

  // 21. KEY ENEMY — Skiff Archer (G minor misty-river arpeggiated guzheng & crisp bamboo flute, 140 BPM)
  "enemy-skiff-archer": {
    bpm: 140,
    stepsPerBar: 16,
    style: "river-volley",
    primaryLead: "flute",
    counterLead: "guzheng",
    pluck: "guzheng",
    progression: "G Bb C D G F Eb D C D Eb F G F D G G Eb F Bb C D G F Eb C D F G F D G".split(" "),
    phrases: [
      [
        [n(0, "G5", 0.28), n(4, "F5", 0.26), n(6, "D5", 0.28), n(10, "C5", 0.28), n(12, "Bb4", 0.3)],
        [n(0, "C5", 0.3), n(4, "D5", 0.32), n(8, "F5", 0.4, "G5"), n(14, "F5", 0.24)],
        [n(0, "Eb5", 0.3), n(4, "D5", 0.28), n(8, "C5", 0.32), n(12, "Bb4", 0.3)],
        [n(0, "D5", 0.58), n(10, "G4", 0.34)],
      ],
      [
        [n(0, "Bb4", 0.28), n(4, "C5", 0.28), n(8, "D5", 0.35), n(12, "G5", 0.35)],
        [n(0, "F5", 0.3), n(4, "Eb5", 0.28), n(8, "D5", 0.34), n(12, "C5", 0.3)],
        [n(0, "Bb4", 0.28), n(4, "D5", 0.3), n(8, "F5", 0.38), n(12, "D5", 0.3)],
        [n(0, "G5", 0.65)],
      ],
      [
        [n(0, "D5", 0.65, "F5"), n(8, "C5", 0.62)],
        [n(0, "Bb4", 0.6), n(8, "G4", 0.6)],
        [n(0, "C5", 0.55), n(6, "D5", 0.55), n(12, "F5", 0.48)],
        [n(0, "G5", 0.8)],
      ],
      [
        [n(0, "G5", 0.26), n(3, "F5", 0.24), n(6, "G5", 0.28), n(10, "Bb5", 0.36), n(14, "G5", 0.24)],
        [n(0, "F5", 0.28), n(4, "Eb5", 0.26), n(8, "D5", 0.32), n(12, "F5", 0.3)],
        [n(0, "Eb5", 0.28), n(4, "D5", 0.26), n(8, "C5", 0.32), n(12, "D5", 0.3)],
        [n(0, "G5", 0.74)],
      ],
    ],
  },

  // 22. KEY ENEMY — Canglan Iron Monk (D minor thunderous bronze temple bell & war-drum march, 136 BPM)
  "enemy-canglan-monk": {
    bpm: 136,
    stepsPerBar: 16,
    style: "temple-march",
    primaryLead: "erhu",
    counterLead: "lead",
    pluck: "pipa",
    progression: "D D Cmaj D D G F A Bb A G F E F A D D F Cmaj G Bb G A D F Cmaj G Bb A G D D".split(" "),
    phrases: [
      [
        [n(0, "A4", 0.42), n(4, "D5", 0.4), n(8, "F5", 0.48), n(12, "E5", 0.34)],
        [n(0, "D5", 0.4), n(4, "C5", 0.34), n(8, "A4", 0.48), n(14, "C5", 0.26)],
        [n(0, "G4", 0.38), n(4, "A4", 0.38), n(8, "Bb4", 0.46), n(12, "D5", 0.36)],
        [n(0, "A4", 0.65), n(12, "D5", 0.38)],
      ],
      [
        [n(0, "F5", 0.38), n(4, "E5", 0.32), n(8, "D5", 0.4), n(12, "F5", 0.36)],
        [n(0, "G5", 0.42), n(6, "F5", 0.32), n(10, "E5", 0.34), n(14, "D5", 0.26)],
        [n(0, "C5", 0.36), n(4, "D5", 0.36), n(8, "F5", 0.44), n(12, "E5", 0.34)],
        [n(0, "D5", 0.72)],
      ],
      [
        [n(0, "A4", 0.72, "D5"), n(8, "C5", 0.68)],
        [n(0, "Bb4", 0.68), n(8, "G4", 0.68)],
        [n(0, "A4", 0.62), n(6, "C5", 0.58), n(12, "E5", 0.5)],
        [n(0, "D5", 0.85)],
      ],
      [
        [n(0, "D5", 0.3), n(4, "E5", 0.3), n(8, "F5", 0.42), n(12, "A5", 0.38)],
        [n(0, "G5", 0.32), n(4, "F5", 0.3), n(8, "E5", 0.36), n(12, "D5", 0.32)],
        [n(0, "Bb4", 0.32), n(4, "D5", 0.32), n(8, "C5", 0.36), n(12, "A4", 0.34)],
        [n(0, "D5", 0.78)],
      ],
    ],
  },

  // 23. KEY ENEMY — Jade Sentinel (C minor disciplined imperial iron cadence & soaring erhu, 146 BPM)
  "enemy-jade-sentinel": {
    bpm: 146,
    stepsPerBar: 16,
    style: "imperial-guard",
    primaryLead: "erhu",
    counterLead: "lead",
    pluck: "pipa",
    progression: "C G C Eb F C G Bb Ab G F Eb D G C C C Eb G Ab Bb G F C Eb F G Ab G F C C".split(" "),
    phrases: [
      [
        [n(0, "G4", 0.32), n(4, "C5", 0.34), n(8, "D5", 0.34), n(12, "Eb5", 0.38)],
        [n(0, "F5", 0.36), n(4, "Eb5", 0.3), n(8, "C5", 0.38), n(12, "G4", 0.34)],
        [n(0, "Ab4", 0.34), n(4, "C5", 0.34), n(8, "Eb5", 0.42), n(12, "D5", 0.34)],
        [n(0, "G5", 0.62), n(12, "C5", 0.34)],
      ],
      [
        [n(0, "C5", 0.3), n(4, "D5", 0.3), n(8, "Eb5", 0.38), n(12, "G5", 0.38)],
        [n(0, "Ab5", 0.36), n(4, "G5", 0.3), n(8, "F5", 0.36), n(12, "Eb5", 0.32)],
        [n(0, "D5", 0.32), n(4, "Eb5", 0.32), n(8, "F5", 0.38), n(12, "G5", 0.34)],
        [n(0, "C5", 0.7)],
      ],
      [
        [n(0, "G5", 0.65, "Ab5"), n(8, "F5", 0.62)],
        [n(0, "Eb5", 0.6), n(8, "D5", 0.6)],
        [n(0, "C5", 0.56), n(6, "Eb5", 0.56), n(12, "G5", 0.48)],
        [n(0, "C6", 0.8)],
      ],
      [
        [n(0, "G5", 0.28), n(4, "C6", 0.34), n(8, "Bb5", 0.32), n(12, "Ab5", 0.32)],
        [n(0, "G5", 0.3), n(4, "F5", 0.28), n(8, "Eb5", 0.34), n(12, "G5", 0.32)],
        [n(0, "F5", 0.3), n(4, "Eb5", 0.28), n(8, "D5", 0.34), n(12, "G4", 0.32)],
        [n(0, "C5", 0.76)],
      ],
    ],
  },

  // 24. KEY ENEMY — Meridian Acolyte (E minor / Bb qi-vortex arpeggios, ethereal pad & flute, 144 BPM)
  "enemy-meridian-acolyte": {
    bpm: 144,
    stepsPerBar: 16,
    style: "qi-vortex",
    primaryLead: "flute",
    counterLead: "lead",
    pluck: "guzheng",
    progression: "E Bb A E G Bb B E Cmaj Bb A G E Bb B E E G Bb Cmaj A G F E Bb A G E Cmaj B E E".split(" "),
    phrases: [
      [
        [n(0, "E5", 0.3), n(3, "Bb5", 0.32), n(6, "A5", 0.28), n(10, "G5", 0.32), n(13, "E5", 0.28)],
        [n(0, "G5", 0.32), n(4, "A5", 0.32), n(8, "Bb5", 0.42, "B5"), n(14, "A5", 0.24)],
        [n(0, "G5", 0.3), n(4, "E5", 0.3), n(8, "D5", 0.34), n(12, "Bb4", 0.34)],
        [n(0, "B4", 0.56), n(10, "E5", 0.36)],
      ],
      [
        [n(0, "B5", 0.3), n(4, "Bb5", 0.28), n(8, "G5", 0.36), n(12, "E5", 0.32)],
        [n(0, "G5", 0.3), n(4, "Bb5", 0.32), n(8, "C6", 0.4), n(12, "B5", 0.3)],
        [n(0, "A5", 0.3), n(4, "G5", 0.28), n(8, "F5", 0.34), n(12, "E5", 0.3)],
        [n(0, "Bb5", 0.64)],
      ],
      [
        [n(0, "Bb5", 0.65, "A5"), n(8, "E5", 0.62)],
        [n(0, "G5", 0.6), n(8, "F5", 0.6)],
        [n(0, "E5", 0.56), n(6, "G5", 0.56), n(12, "Bb5", 0.48)],
        [n(0, "B5", 0.8)],
      ],
      [
        [n(0, "E5", 0.26), n(3, "G5", 0.26), n(6, "Bb5", 0.32), n(10, "B5", 0.36), n(14, "G5", 0.24)],
        [n(0, "A5", 0.28), n(4, "Bb5", 0.28), n(8, "C6", 0.38), n(12, "A5", 0.28)],
        [n(0, "G5", 0.28), n(4, "F5", 0.28), n(8, "E5", 0.34), n(12, "B4", 0.3)],
        [n(0, "E5", 0.76)],
      ],
    ],
  },
});

export const MUSIC_MODES = Object.freeze(Object.keys(THEMES));

/** Return canonical BPM for any music mode so audio.js & tests share one SoT. */
export function musicTempoFor(mode) {
  const key = mode === "waystation" ? "select" : mode;
  return THEMES[key]?.bpm ?? 120;
}

/** Return canonical steps-per-bar (8 for serene/roam, 16 for combat/enemy/boss). */
export function musicStepsPerBar(mode) {
  const key = mode === "waystation" ? "select" : mode;
  const theme = THEMES[key];
  if (theme) return theme.stepsPerBar;
  return mode.startsWith("battle") || mode.startsWith("boss") || mode.startsWith("enemy-") ? 16 : 8;
}

export function musicStepCount(mode) {
  return MUSIC_BARS * musicStepsPerBar(mode);
}

export function scoreStep(mode, step) {
  const key = mode === "waystation" ? "select" : mode;
  const theme = THEMES[key];
  if (!theme) return [];

  const { stepsPerBar, style, progression, phrases, primaryLead, counterLead, pluck } = theme;
  const bar = Math.floor(step / stepsPerBar) % MUSIC_BARS;
  const sub = step % stepsPerBar;
  const beatSize = stepsPerBar / 4;
  const beat = Math.floor(sub / beatSize);
  const section = Math.floor(bar / 8); // 0=A(Theme), 1=B(Counter), 2=C(Bridge), 3=D(Climax)
  const sectionBar = bar % 8;
  const phraseBar = bar % 4;
  const isSecondHalf = sectionBar >= 4;
  const rootKey = progression[bar];
  const root = ROOTS[rootKey] || ROOTS.E;
  const calm = style === "ballad" || style === "meditation" || style === "roam";
  const boss = key.startsWith("boss");
  const keyEnemy = key.startsWith("enemy-");
  const bridge = section === 2;
  const climax = section === 3;
  const events = [];
  const add = (instrument, pitch, duration, velocity, extra = {}) =>
    events.push({ instrument, pitch, duration, velocity, ...extra });

  // -------------------------------------------------------------------------
  // 1. Harmonic Foundation: Chords, Atmospheric Pad, Temple Bell & Luo Gong
  // -------------------------------------------------------------------------
  if (sub === 0) {
    // Section landmarks: bronze Luo Gong / Crash / Temple Bell
    if (bar === 0 || (sectionBar === 0 && section > 0)) {
      if (calm) {
        add("bell", root.chord * 2, 3.2, style === "roam" ? 0.30 : 0.36);
      } else if (
        style === "war-march" ||
        style === "temple-march" ||
        style === "imperial" ||
        style === "imperial-guard" ||
        style === "imperial-boss"
      ) {
        add("gong", 0, 1.9, boss ? 0.65 : 0.52, { pitch: boss ? 0.92 : 1.02 });
        if (section === 2 || section === 0) add("bell", root.chord * 2, 2.8, 0.38);
      } else if (style === "occult-chant") {
        add("bell", root.chord * 1.5, 3.4, 0.44);
        add("gong", 0, 2.0, 0.42, { pitch: 0.86 });
      } else {
        add(boss || keyEnemy ? "gong" : "crash", 0, 1.4, boss ? 0.58 : 0.44);
      }
    } else if (
      (style === "war-march" && phraseBar === 0) ||
      ((style === "occult-chant" || style === "temple-march") && bar % 2 === 0) ||
      (style === "imperial-guard" && phraseBar === 0)
    ) {
      add("bell", root.chord * 2, 2.4, style === "occult-chant" ? 0.34 : 0.28);
    }

    // Primary chord event (soft acoustic harmony on calm/roam/bridge/occult; punchy rock chord in battle)
    const softChord =
      calm ||
      bridge ||
      style === "river-wuxia" ||
      style === "river-volley" ||
      style === "steppe-wuxia" ||
      style === "occult-chant" ||
      style === "qi-vortex";
    add("chord", root.chord, softChord ? 1.5 : 0.64, softChord ? 0.34 : (climax ? 0.56 : 0.48), {
      soft: softChord,
    });

    // Warm atmospheric string/qi pad swells every 2 bars (or every bar for occult/qi-vortex!)
    if (bar % 2 === 0 || style === "occult-chant" || style === "qi-vortex") {
      add(
        "pad",
        root.chord * 2,
        calm ? 4.4 : (style === "occult-chant" || style === "qi-vortex" ? 3.2 : 2.6),
        calm ? 0.34 : (bridge || style === "occult-chant" || style === "qi-vortex" ? 0.36 : 0.24),
      );
    }
  }

  // Rhythmic palm-muted guitar push on battle/boss/brawler grooves (not during calm or quiet bridge!)
  if (!calm && !bridge && style !== "occult-chant") {
    if (sub === beatSize * 2) {
      const turn = sectionBar === 7 ? ROOTS[progression[(bar + 1) % MUSIC_BARS]] : root;
      add("chord", turn.chord, 0.26, 0.38, { mute: true });
    }
    if ((boss || climax || style === "brawler-groove") && (sub === 6 || sub === 14)) {
      add("chord", root.chord, 0.16, 0.30, { mute: true });
    }
  }

  // -------------------------------------------------------------------------
  // 2. Flowing Plucked Ostinato (Guzheng arpeggios / Pipa combat runs)
  // -------------------------------------------------------------------------
  const arp = root.arp;
  if (calm) {
    // Rippling silk Guzheng cascade across 8th-note steps (alternating ascending/wave contours!)
    const pattern = isSecondHalf
      ? [0, 2, 4, 5, 3, 2, 4, 1]
      : [0, 1, 2, 4, 2, 3, 5, 4];
    const shouldPluck = style === "meditation"
      ? (sub === 0 || sub === 2 || sub === 4 || sub === 6 || (section === 3 && sub === 7))
      : style === "roam"
        ? (sub === 0 || sub === 2 || sub === 3 || sub === 5 || (isSecondHalf && sub === 7))
        : (sub === 0 || sub === 1 || sub === 2 || sub === 4 || sub === 5 || (isSecondHalf && sub === 6));
    if (shouldPluck) {
      const noteIdx = pattern[sub % pattern.length];
      add("guzheng", arp[noteIdx], sub === 0 ? 1.55 : 0.95, sub === 0 ? 0.40 : 0.27, {
        bend: sub === 4 && phraseBar === 2 ? 60 : 0,
      });
    }
    // Gentle Pipa harmonic sparkles in Section B & D of ballad/meditation/roam
    if ((section === 1 || section === 3) && (sub === 3 || sub === 7)) {
      add("pipa", arp[(sub + phraseBar) % arp.length], 0.32, 0.22);
    }
  } else {
    // Active Wuxia Combat Ostinato: Zither cascades or Pipa gallops!
    const isZitherTrack = pluck === "guzheng";
    if (isZitherTrack) {
      // Flowing river / zither-assassin / steppe / qi-vortex arpeggio runs
      const stepMask = (boss || climax || style === "qi-vortex" || style === "river-volley")
        ? (sub % 2 === 0 || sub === 11 || sub === 15)
        : (sub % 4 === 0 || sub === 6 || sub === 10 || sub === 14);
      if (stepMask) {
        const idx = (sub / 2 + phraseBar + (isSecondHalf ? 2 : 0)) | 0;
        add("guzheng", arp[Math.abs(idx) % arp.length], bridge ? 0.85 : 0.46, bridge ? 0.34 : 0.31, {
          bend: sub === 10 && (boss || style === "qi-vortex") ? 90 : 0,
        });
      }
    } else {
      // Crisp percussive Pipa martial ostinato (syncopated 16th-note flurries!)
      const pipaHit = bridge
        ? (sub === 0 || sub === 6 || sub === 12)
        : style === "assassin-flurry"
          ? (sub % 2 === 0 || sub === 3 || sub === 11 || sub === 15)
          : (sub === 0 || sub === 3 || sub === 6 || sub === 8 || sub === 10 || sub === 14 || (climax && sub === 15));
      if (pipaHit) {
        const idx = (sub + sectionBar) % arp.length;
        add("pipa", arp[idx], 0.2, bridge ? 0.24 : 0.31, {
          tremolo: (boss || style === "assassin-flurry") && (sub === 14 || sub === 6),
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3. Walking / Syncopated Bass Line
  // -------------------------------------------------------------------------
  if (calm) {
    if (sub === 0 || sub === 4) {
      const bp = sub === 4 && sectionBar === 7 ? root.fifth : root.bass;
      add("bass", bp, 0.85, 0.36, { soft: true });
    }
  } else {
    const eighth = stepsPerBar / 8;
    if (sub % eighth === 0) {
      const eIdx = sub / eighth;
      const playBass = bridge
        ? (eIdx === 0 || eIdx === 4)
        : (eIdx % 2 === 0 || eIdx === 7 || ((boss || style === "brawler-groove") && eIdx === 3));
      if (playBass) {
        const bp = eIdx === 6 && sectionBar === 7
          ? root.fifth
          : eIdx === 7
            ? root.third
            : root.bass;
        add("bass", bp, bridge ? 0.42 : 0.22, bridge ? 0.36 : 0.48, { soft: bridge || style === "occult-chant" });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4. Percussion Groove (Distinct per style — Tanggu war drums + Rock kit!)
  // -------------------------------------------------------------------------
  if (calm) {
    // Distant ceremonial / walking Tanggu pulse — NO noisy rock snare on Menu/Roam/Upgrade!
    if (style === "ballad" && !bridge) {
      if (sub === 0) add("tanggu", 0, 0.45, 0.36, { pitch: 0.92 });
      if (section >= 1 && sub === 5) add("tanggu", 0, 0.32, 0.24, { pitch: 1.15 });
    } else if (style === "roam") {
      if (sub === 0) add("tanggu", 0, 0.42, 0.30, { pitch: 0.94 });
      if (!bridge && sub === 4) add("tanggu", 0, 0.30, 0.22, { pitch: 1.10 });
      if (section === 3 && sub === 6) add("tanggu", 0, 0.26, 0.20, { pitch: 1.18 });
    } else if (style === "meditation" && sub === 0 && bar % 2 === 0) {
      add("tanggu", 0, 0.5, 0.22, { pitch: 0.88 });
    }
  } else if (bridge) {
    // Atmospheric Section C War-Drum Tension (Tanggu heartbeat only — big dynamic dip before climax!)
    if (sub === 0 || sub === 6 || sub === 10) {
      add("tanggu", 0, 0.36, sub === 0 ? 0.52 : 0.36, { pitch: sub === 10 ? 1.18 : 0.95 });
    }
    if (sectionBar === 7 && (sub === 12 || sub === 14 || sub === 15)) {
      add("tanggu", 0, 0.25, 0.48 + (sub - 12) * 0.08, { pitch: 1.05 + (sub - 12) * 0.06 });
    }
  } else {
    // Driving Combat Percussion: Tanggu war drum + Kick + Snare + Hats + 4/8-bar fills!
    const isMarch =
      style === "war-march" ||
      style === "temple-march" ||
      style === "imperial" ||
      style === "imperial-guard" ||
      style === "imperial-boss";
    const isBrawler = style === "brawler-groove";
    const isAssassin = style === "assassin-flurry";
    if (sub === 0 || ((boss || isBrawler) && sub === 8) || ((climax || isBrawler) && sub === 10)) {
      add("kick", 0, 0.28, boss || isBrawler ? 0.68 : 0.58);
      if (sub === 0 || isMarch || isBrawler) add("tanggu", 0, 0.35, isMarch || isBrawler ? 0.66 : 0.48, { pitch: 0.95 });
    }
    if (isMarch && (sub === 6 || sub === 12)) {
      add("tanggu", 0, 0.3, 0.54, { pitch: sub === 12 ? 1.14 : 1.02 });
    } else if (isBrawler && (sub === 3 || sub === 6 || sub === 14)) {
      add("tanggu", 0, 0.24, 0.52, { pitch: 1.08 + (sub % 3) * 0.05 });
    } else if (sub === 10 && !isMarch) {
      add("tanggu", 0, 0.28, 0.38, { pitch: 1.12 });
    }
    if (sub === beatSize || sub === beatSize * 3) {
      if (style !== "occult-chant") add("snare", 0, 0.16, boss || isBrawler ? 0.52 : 0.44);
      else add("tanggu", 0, 0.32, 0.46, { pitch: 0.88 });
    }
    if (sub % 2 === 0 && (boss || isAssassin || sub % 4 === 0 || climax)) {
      add("hat", 0, 0.06, boss || isAssassin ? 0.25 : 0.18, { open: sub === 14 });
    }
    // Dynamic 4-bar / 8-bar martial fill!
    if (sectionBar === 7 && (sub === 12 || sub === 13 || sub === 14 || sub === 15)) {
      add(sub % 2 === 0 && style !== "occult-chant" ? "snare" : "tanggu", 0, 0.18, 0.44 + (sub - 12) * 0.06, { pitch: 1.0 + (sub - 12) * 0.07 });
    } else if (phraseBar === 3 && sub === 14) {
      add(style === "occult-chant" ? "tanggu" : "snare", 0, 0.14, 0.34);
    }
  }

  // -------------------------------------------------------------------------
  // 5. Flowing Multi-Note Melodies & Countermelody Call-and-Response!
  // -------------------------------------------------------------------------
  const barPhrase = phrases[section][phraseBar] || [];
  // Choose lead voice dynamically per section so the timbre evolves across the 32-bar arc!
  const leadInstrument =
    bridge
      ? (calm ? "flute" : "flute")
      : section === 0
        ? primaryLead
        : section === 1
          ? counterLead
          : (isSecondHalf ? counterLead : primaryLead);

  // Subtle melodic variation on bars 4..7 of each 8-bar section (answer phrasing!)
  for (const item of barPhrase) {
    if (item.step !== sub) continue;
    // Slight expressive contour lift in bars 4..7 on the penultimate bar so 4-bar halves don't clone
    const transpose = isSecondHalf && phraseBar === 2 && item.step >= beatSize * 2 ? 1.12246 : 1; // +whole step answer
    const pitch = item.pitch * transpose;
    const vel = climax ? 0.58 : bridge ? 0.44 : 0.50;
    add(leadInstrument, pitch, item.dur, vel, {
      slideTo: item.slide ? item.slide * transpose : null,
      bend: leadInstrument === "lead" && item.step === 0 && climax ? 2 : 0,
    });

    // Climax (Section D): layer a soaring harmony / counter-instrument on key downbeats!
    if (climax && item.step === 0) {
      const harmonyInst = leadInstrument === "erhu" ? (calm ? "flute" : "lead") : "erhu";
      const harmonyPitch = harmonyInst === "lead" ? pitch : pitch * (calm ? 0.5 : 1);
      add(harmonyInst, harmonyPitch, item.dur * 1.15, 0.34);
    }
  }

  // Call-and-response counter-answer on the tail of odd bars (creates rich orchestral dialogue!)
  if (!calm && !bridge && phraseBar % 2 === 1 && sub === stepsPerBar - 2) {
    const answerPitch = arp[(sectionBar + 3) % arp.length];
    const answerInst = leadInstrument === "erhu" ? "pipa" : "guzheng";
    add(answerInst, answerPitch, 0.24, 0.32);
  }

  return events;
}
