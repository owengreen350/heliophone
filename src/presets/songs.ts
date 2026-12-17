import type {
  CrystalElement,
  CrystalTimbre,
  EmitterElement,
  OpticalElement,
  PrismElement,
  SceneSettings,
  SceneState,
  ScoreNote,
} from '../types';

interface ArcTrackSpec {
  idPrefix: string;
  emitterId: string;
  emitterLabel: string;
  cx: number;
  cy: number;
  arcRadius: number;
  startAngle: number;
  endAngle: number;
  spectrum: EmitterElement['spectrum'];
  wavelength: number;
  intensity: number;
  timbre: CrystalTimbre;
  crystalRadius?: number;
  midis: number[];
}

function buildCrystalArc(spec: ArcTrackSpec): {
  emitter: EmitterElement;
  crystals: CrystalElement[];
  crystalMap: Map<number, string>;
} {
  const {
    idPrefix,
    emitterId,
    emitterLabel,
    cx,
    cy,
    arcRadius,
    startAngle,
    endAngle,
    spectrum,
    wavelength,
    intensity,
    timbre,
    crystalRadius = 20,
    midis,
  } = spec;

  const sorted = [...new Set(midis)].sort((a, b) => a - b);
  const n = sorted.length;
  const centerAngle = (startAngle + endAngle) * 0.5;

  const emitter: EmitterElement = {
    id: emitterId,
    kind: 'emitter',
    x: cx,
    y: cy,
    angle: centerAngle,
    angularSpeed: 0,
    label: emitterLabel,
    spectrum,
    wavelength,
    intensity,
    spread: 0,
    rayCount: 1,
    beamWidth: 0,
    pulseHz: 0,
  };

  const crystals: CrystalElement[] = [];
  const crystalMap = new Map<number, string>();

  for (let i = 0; i < n; i++) {
    const midi = sorted[i];
    const t = n === 1 ? 0.5 : i / (n - 1);
    const theta = startAngle + (endAngle - startAngle) * t;
    const x = Math.round(cx + arcRadius * Math.cos(theta));
    const y = Math.round(cy + arcRadius * Math.sin(theta));
    const id = `${idPrefix}-c-${midi}`;
    crystalMap.set(midi, id);

    crystals.push({
      id,
      kind: 'crystal',
      x,
      y,
      angle: theta * 0.5,
      angularSpeed: 0,
      radius: crystalRadius,
      facets: 6,
      octave: 0,
      pitchOffset: 0,
      fixedMidi: midi,
      timbre,
      absorb: false,
    });
  }

  return { emitter, crystals, crystalMap };
}

function buildOuterPrisms(
  idPrefix: string,
  cx: number,
  cy: number,
  radius: number,
  angles: number[],
  angleOffset: number = 0.38,
): PrismElement[] {
  return angles.map((theta, idx) => ({
    id: `${idPrefix}-prism-${idx + 1}`,
    kind: 'prism',
    x: Math.round(cx + radius * Math.cos(theta)),
    y: Math.round(cy + radius * Math.sin(theta)),
    angle: theta + angleOffset,
    angularSpeed: 0,
    label: `Dispersion Prism ${idx + 1}`,
    shape: 'equilateral',
    size: 74,
    refractiveIndex: 1.48,
    dispersion: 0.16,
  }));
}

function mapNotes(
  crystalMap: Map<number, string>,
  items: Array<[midi: number, beat: number, duration: number, velocity?: number]>,
): ScoreNote[] {
  return items.map(([midi, beat, duration, velocity]) => {
    const crystalId = crystalMap.get(midi);
    if (!crystalId) {
      throw new Error(`Missing crystal for MIDI ${midi}`);
    }
    return velocity !== undefined
      ? { beat, duration, crystalId, velocity }
      : { beat, duration, crystalId };
  });
}

const BASE_SONG_SETTINGS: SceneSettings = {
  scale: 'lydian',
  rootMidi: 60,
  reverbMix: 0.48,
  bloomStrength: 0.92,
  spectralBands: 7,
  maxBounces: 8,
};

// ---------------------------------------------------------------------------
// 1. Canon in D — J. Pachelbel (bpm: 84, loopBeats: 32, 3 tracks)
// ---------------------------------------------------------------------------
function createCanonPreset(): SceneState {
  const bassArc = buildCrystalArc({
    idPrefix: 'can-b',
    emitterId: 'can-emit-bass',
    emitterLabel: 'Bass Beam',
    cx: 495,
    cy: 345,
    arcRadius: 215,
    startAngle: -2.96,
    endAngle: -1.62,
    spectrum: 'warm',
    wavelength: 615,
    intensity: 1.1,
    timbre: 'bowl',
    crystalRadius: 19,
    midis: [38, 42, 43, 45, 47, 50],
  });

  const harmArc = buildCrystalArc({
    idPrefix: 'can-h',
    emitterId: 'can-emit-harm',
    emitterLabel: 'Harmony Beam',
    cx: 495,
    cy: 405,
    arcRadius: 215,
    startAngle: 1.62,
    endAngle: 2.96,
    spectrum: 'cool',
    wavelength: 485,
    intensity: 1.05,
    timbre: 'glass',
    crystalRadius: 19,
    midis: [57, 59, 61, 62, 64, 66, 69],
  });

  const leadArc = buildCrystalArc({
    idPrefix: 'can-l',
    emitterId: 'can-emit-lead',
    emitterLabel: 'Lead Prism Beam',
    cx: 625,
    cy: 375,
    arcRadius: 280,
    startAngle: -0.96,
    endAngle: 0.96,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.15,
    timbre: 'celesta',
    crystalRadius: 20,
    midis: [69, 71, 73, 74, 76, 78, 79, 81],
  });

  const prisms = buildOuterPrisms(
    'can',
    625,
    375,
    395,
    [-0.686, 0.137, 0.686],
    0.38,
  );

  const bassPattern: Array<[number, number, number]> = [
    [50, 0, 2],
    [45, 2, 2],
    [47, 4, 2],
    [42, 6, 2],
    [43, 8, 2],
    [38, 10, 2],
    [43, 12, 2],
    [45, 14, 2],
  ];
  const bassRaw: Array<[number, number, number, number]> = [
    ...bassPattern.map(([m, b, d]): [number, number, number, number] => [m, b, d, 0.95]),
    ...bassPattern.map(([m, b, d]): [number, number, number, number] => [m, b + 16, d, 1.0]),
  ];

  const harmRaw: Array<[number, number, number, number]> = [
    // Cycle 1 chord pulses
    [69, 1, 1.5, 0.82],
    [64, 3, 1.5, 0.82],
    [66, 5, 1.5, 0.82],
    [61, 7, 1.5, 0.82],
    [62, 9, 1.5, 0.82],
    [57, 11, 1.5, 0.82],
    [59, 13, 1.5, 0.82],
    [61, 15, 1.5, 0.82],
    // Cycle 2 harmonic support
    [66, 16, 1, 0.88],
    [69, 17, 1, 0.85],
    [64, 18, 1, 0.88],
    [69, 19, 1, 0.85],
    [62, 20, 1, 0.88],
    [66, 21, 1, 0.85],
    [61, 22, 1, 0.88],
    [66, 23, 1, 0.85],
    [59, 24, 1, 0.88],
    [62, 25, 1, 0.85],
    [57, 26, 1, 0.88],
    [62, 27, 1, 0.85],
    [59, 28, 1, 0.88],
    [62, 29, 1, 0.85],
    [61, 30, 1, 0.88],
    [64, 31, 1, 0.85],
  ];

  const leadRaw: Array<[number, number, number, number]> = [
    // Cycle 1 half notes
    [78, 0, 2, 0.95],
    [76, 2, 2, 0.95],
    [74, 4, 2, 0.95],
    [73, 6, 2, 0.95],
    [71, 8, 2, 0.95],
    [69, 10, 2, 0.95],
    [71, 12, 2, 0.95],
    [73, 14, 2, 0.95],
    // Cycle 2 8th-note Canon arpeggios
    [74, 16, 0.5, 1.0],
    [78, 16.5, 0.5, 0.92],
    [81, 17, 0.5, 1.0],
    [78, 17.5, 0.5, 0.92],
    [76, 18, 0.5, 1.0],
    [81, 18.5, 0.5, 0.92],
    [73, 19, 0.5, 0.95],
    [76, 19.5, 0.5, 0.92],
    [74, 20, 0.5, 1.0],
    [78, 20.5, 0.5, 0.92],
    [71, 21, 0.5, 0.95],
    [74, 21.5, 0.5, 0.92],
    [73, 22, 0.5, 1.0],
    [78, 22.5, 0.5, 0.92],
    [69, 23, 0.5, 0.95],
    [73, 23.5, 0.5, 0.92],
    [71, 24, 0.5, 1.0],
    [74, 24.5, 0.5, 0.92],
    [79, 25, 0.5, 1.0],
    [74, 25.5, 0.5, 0.92],
    [69, 26, 0.5, 0.95],
    [74, 26.5, 0.5, 0.92],
    [78, 27, 0.5, 1.0],
    [74, 27.5, 0.5, 0.92],
    [71, 28, 0.5, 0.95],
    [79, 28.5, 0.5, 1.0],
    [78, 29, 0.5, 0.95],
    [79, 29.5, 0.5, 0.92],
    [81, 30, 0.5, 1.05],
    [79, 30.5, 0.5, 0.98],
    [78, 31, 0.5, 0.95],
    [76, 31.5, 0.5, 0.92],
  ];

  return {
    id: 'song-canon',
    name: 'Canon in D (卡农)',
    description: 'Pachelbel’s three-voice optical canon sweeping across celesta, glass, and singing bowl crystals.',
    category: 'song',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'lydian',
      rootMidi: 62,
      reverbMix: 0.52,
    },
    elements: [
      bassArc.emitter,
      harmArc.emitter,
      leadArc.emitter,
      ...bassArc.crystals,
      ...harmArc.crystals,
      ...leadArc.crystals,
      ...prisms,
    ],
    score: {
      title: 'Canon in D (卡农)',
      composer: 'Johann Pachelbel',
      bpm: 84,
      loopBeats: 32,
      tracks: [
        { emitterId: bassArc.emitter.id, gapBeats: 0.14, notes: mapNotes(bassArc.crystalMap, bassRaw) },
        { emitterId: harmArc.emitter.id, gapBeats: 0.12, notes: mapNotes(harmArc.crystalMap, harmRaw) },
        { emitterId: leadArc.emitter.id, gapBeats: 0.1, notes: mapNotes(leadArc.crystalMap, leadRaw) },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Jasmine Flower (茉莉花) — Traditional Chinese (bpm: 88, loopBeats: 32, 2 tracks)
// ---------------------------------------------------------------------------
function createJasminePreset(): SceneState {
  const accompArc = buildCrystalArc({
    idPrefix: 'jas-a',
    emitterId: 'jas-emit-accomp',
    emitterLabel: 'Guzheng Bowl Beam',
    cx: 500,
    cy: 375,
    arcRadius: 245,
    startAngle: Math.PI - 0.92,
    endAngle: Math.PI + 0.92,
    spectrum: 'warm',
    wavelength: 590,
    intensity: 1.08,
    timbre: 'bowl',
    crystalRadius: 20,
    midis: [43, 45, 48, 50, 52, 55, 60, 62, 64],
  });

  const melodyArc = buildCrystalArc({
    idPrefix: 'jas-m',
    emitterId: 'jas-emit-melody',
    emitterLabel: 'Jasmine Lead Beam',
    cx: 660,
    cy: 375,
    arcRadius: 260,
    startAngle: -0.82,
    endAngle: 0.82,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.15,
    timbre: 'celesta',
    crystalRadius: 20,
    midis: [72, 74, 76, 79, 81, 84],
  });

  const prisms = buildOuterPrisms(
    'jas',
    660,
    375,
    375,
    [-0.492, 0.164, 0.492],
    0.38,
  );

  const melodyRaw: Array<[number, number, number, number]> = [
    // Bars 1-2
    [76, 0, 1, 0.95],
    [76, 1, 0.5, 0.9],
    [79, 1.5, 0.5, 0.95],
    [81, 2, 0.5, 1.0],
    [84, 2.5, 0.5, 1.02],
    [84, 3, 0.5, 0.98],
    [81, 3.5, 0.5, 0.92],
    [79, 4, 1, 0.95],
    [79, 5, 0.5, 0.9],
    [81, 5.5, 0.5, 0.95],
    [79, 6, 2, 1.0],
    // Bars 3-4 (repeat)
    [76, 8, 1, 0.95],
    [76, 9, 0.5, 0.9],
    [79, 9.5, 0.5, 0.95],
    [81, 10, 0.5, 1.0],
    [84, 10.5, 0.5, 1.02],
    [84, 11, 0.5, 0.98],
    [81, 11.5, 0.5, 0.92],
    [79, 12, 1, 0.95],
    [79, 13, 0.5, 0.9],
    [81, 13.5, 0.5, 0.95],
    [79, 14, 2, 1.0],
    // Bars 5-6
    [79, 16, 1, 0.95],
    [79, 17, 1, 0.95],
    [79, 18, 1, 0.98],
    [76, 19, 0.5, 0.9],
    [79, 19.5, 0.5, 0.94],
    [81, 20, 1, 1.0],
    [81, 21, 1, 0.96],
    [79, 22, 2, 0.98],
    // Bars 7-8
    [76, 24, 1, 0.95],
    [74, 25, 0.5, 0.9],
    [76, 25.5, 0.5, 0.92],
    [79, 26, 1, 0.98],
    [76, 27, 0.5, 0.9],
    [74, 27.5, 0.5, 0.88],
    [72, 28, 1, 0.95],
    [74, 29, 0.5, 0.9],
    [76, 29.5, 0.5, 0.92],
    [72, 30, 2, 1.0],
  ];

  const accompMidis = [
    // Bar 1-4
    48, 55, 64, 55,
    55, 62, 60, 55,
    45, 52, 60, 52,
    43, 50, 55, 50,
    // Bar 5-8
    48, 55, 64, 55,
    45, 52, 43, 50,
    48, 55, 43, 50,
    48, 55, 60, 55,
  ];
  const accompRaw: Array<[number, number, number, number]> = accompMidis.map((m, idx) => [
    m,
    idx,
    1,
    idx % 4 === 0 ? 0.92 : 0.78,
  ]);

  return {
    id: 'song-jasmine',
    name: 'Jasmine Flower (茉莉花)',
    description: 'Traditional Chinese pentatonic melody traced in celesta light over gentle guzheng-bowl arpeggios.',
    category: 'song',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'pentatonic',
      rootMidi: 60,
      reverbMix: 0.5,
    },
    elements: [
      accompArc.emitter,
      melodyArc.emitter,
      ...accompArc.crystals,
      ...melodyArc.crystals,
      ...prisms,
    ],
    score: {
      title: 'Jasmine Flower (茉莉花)',
      composer: 'Traditional Chinese',
      bpm: 88,
      loopBeats: 32,
      tracks: [
        { emitterId: melodyArc.emitter.id, gapBeats: 0.1, notes: mapNotes(melodyArc.crystalMap, melodyRaw) },
        { emitterId: accompArc.emitter.id, gapBeats: 0.12, notes: mapNotes(accompArc.crystalMap, accompRaw) },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 3. Für Elise (致爱丽丝) — L. van Beethoven (bpm: 118, loopBeats: 36, 2 tracks)
// ---------------------------------------------------------------------------
function createElisePreset(): SceneState {
  const lhArc = buildCrystalArc({
    idPrefix: 'eli-l',
    emitterId: 'eli-emit-lh',
    emitterLabel: 'Left-Hand Marimba',
    cx: 495,
    cy: 375,
    arcRadius: 245,
    startAngle: Math.PI - 0.95,
    endAngle: Math.PI + 0.95,
    spectrum: 'cool',
    wavelength: 470,
    intensity: 1.05,
    timbre: 'marimba',
    crystalRadius: 19,
    midis: [40, 43, 45, 48, 52, 55, 56, 57, 59, 60],
  });

  const melArc = buildCrystalArc({
    idPrefix: 'eli-m',
    emitterId: 'eli-emit-mel',
    emitterLabel: 'Elise Lead Beam',
    cx: 625,
    cy: 375,
    arcRadius: 280,
    startAngle: -1.04,
    endAngle: 1.04,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.15,
    timbre: 'celesta',
    crystalRadius: 19,
    midis: [60, 64, 65, 67, 68, 69, 71, 72, 74, 75, 76, 77],
  });

  const prisms = buildOuterPrisms(
    'eli',
    625,
    375,
    392,
    [-0.662, 0.095, 0.662],
    0.38,
  );

  const melRaw: Array<[number, number, number, number]> = [
    [76, 0, 0.5, 0.95],
    [75, 0.5, 0.5, 0.9],
    [76, 1, 0.5, 0.95],
    [75, 1.5, 0.5, 0.9],
    [76, 2, 0.5, 0.98],
    [71, 2.5, 0.5, 0.92],
    [74, 3, 0.5, 0.95],
    [72, 3.5, 0.5, 0.92],
    [69, 4, 1.0, 1.0],
    [60, 5.5, 0.5, 0.85],
    [64, 6, 0.5, 0.88],
    [69, 6.5, 0.5, 0.94],
    [71, 7, 1.0, 1.0],
    [64, 8.5, 0.5, 0.88],
    [68, 9, 0.5, 0.92],
    [71, 9.5, 0.5, 0.96],
    [72, 10, 1.0, 1.02],
    [64, 11.5, 0.5, 0.88],
    [76, 12, 0.5, 0.96],
    [75, 12.5, 0.5, 0.9],
    [76, 13, 0.5, 0.96],
    [75, 13.5, 0.5, 0.9],
    [76, 14, 0.5, 0.98],
    [71, 14.5, 0.5, 0.92],
    [74, 15, 0.5, 0.95],
    [72, 15.5, 0.5, 0.92],
    [69, 16, 1.0, 1.0],
    [60, 17.5, 0.5, 0.86],
    [64, 18, 0.5, 0.88],
    [69, 18.5, 0.5, 0.94],
    [71, 19, 1.0, 1.0],
    [64, 20.5, 0.5, 0.88],
    [72, 21, 0.5, 0.96],
    [71, 21.5, 0.5, 0.92],
    [69, 22, 1.5, 1.0],
    [71, 23.5, 0.5, 0.9],
    [72, 24, 0.5, 0.94],
    [74, 24.5, 0.5, 0.98],
    [76, 25, 1.5, 1.02],
    [67, 26.5, 0.5, 0.88],
    [77, 27, 0.5, 1.0],
    [76, 27.5, 0.5, 0.95],
    [74, 28, 1.5, 1.0],
    [65, 29.5, 0.5, 0.88],
    [76, 30, 0.5, 0.98],
    [74, 30.5, 0.5, 0.94],
    [72, 31, 1.5, 1.0],
    [64, 32.5, 0.5, 0.88],
    [74, 33, 0.5, 0.96],
    [72, 33.5, 0.5, 0.92],
    [71, 34, 1.0, 0.98],
  ];

  const lhRaw: Array<[number, number, number, number]> = [
    // Bar 2
    [45, 4, 0.5, 0.92],
    [52, 4.5, 0.5, 0.85],
    [57, 5, 0.5, 0.88],
    // Bar 3
    [40, 7, 0.5, 0.92],
    [52, 7.5, 0.5, 0.85],
    [56, 8, 0.5, 0.88],
    // Bar 4
    [45, 10, 0.5, 0.92],
    [52, 10.5, 0.5, 0.85],
    [57, 11, 0.5, 0.88],
    // Bar 6
    [45, 16, 0.5, 0.92],
    [52, 16.5, 0.5, 0.85],
    [57, 17, 0.5, 0.88],
    // Bar 7
    [40, 19, 0.5, 0.92],
    [52, 19.5, 0.5, 0.85],
    [56, 20, 0.5, 0.88],
    // Bar 8
    [45, 22, 0.5, 0.92],
    [52, 22.5, 0.5, 0.85],
    [57, 23, 0.5, 0.88],
    // Bar 9
    [48, 25, 0.5, 0.92],
    [55, 25.5, 0.5, 0.85],
    [60, 26, 0.5, 0.88],
    // Bar 10
    [43, 28, 0.5, 0.92],
    [55, 28.5, 0.5, 0.85],
    [59, 29, 0.5, 0.88],
    // Bar 11
    [45, 31, 0.5, 0.92],
    [52, 31.5, 0.5, 0.85],
    [57, 32, 0.5, 0.88],
    // Bar 12
    [40, 34, 0.5, 0.92],
    [52, 34.5, 0.5, 0.85],
    [56, 35, 0.5, 0.88],
  ];

  return {
    id: 'song-elise',
    name: 'Für Elise (致爱丽丝)',
    description: 'Beethoven’s Bagatelle in A minor traced across sparkling celesta light and marimba pulse.',
    category: 'song',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'harmonic',
      rootMidi: 57,
      reverbMix: 0.44,
    },
    elements: [
      lhArc.emitter,
      melArc.emitter,
      ...lhArc.crystals,
      ...melArc.crystals,
      ...prisms,
    ],
    score: {
      title: 'Für Elise (致爱丽丝)',
      composer: 'Ludwig van Beethoven',
      bpm: 118,
      loopBeats: 36,
      tracks: [
        { emitterId: melArc.emitter.id, gapBeats: 0.1, notes: mapNotes(melArc.crystalMap, melRaw) },
        { emitterId: lhArc.emitter.id, gapBeats: 0.1, notes: mapNotes(lhArc.crystalMap, lhRaw) },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 4. Moonlight Sonata (月光奏鸣曲) — L. van Beethoven (bpm: 56, loopBeats: 32, 3 tracks)
// ---------------------------------------------------------------------------
function createMoonlightPreset(): SceneState {
  const bassArc = buildCrystalArc({
    idPrefix: 'moo-b',
    emitterId: 'moo-emit-bass',
    emitterLabel: 'Lunar Bass Beam',
    cx: 500,
    cy: 345,
    arcRadius: 215,
    startAngle: -2.92,
    endAngle: -1.68,
    spectrum: 'cool',
    wavelength: 445,
    intensity: 1.1,
    timbre: 'bowl',
    crystalRadius: 20,
    midis: [42, 44, 45, 47, 49],
  });

  const arpArc = buildCrystalArc({
    idPrefix: 'moo-a',
    emitterId: 'moo-emit-arp',
    emitterLabel: 'Triplet Glass Beam',
    cx: 500,
    cy: 395,
    arcRadius: 255,
    startAngle: 1.42,
    endAngle: 3.04,
    spectrum: 'cool',
    wavelength: 495,
    intensity: 1.0,
    timbre: 'glass',
    crystalRadius: 19,
    midis: [52, 56, 57, 59, 60, 61, 62, 63, 64, 66],
  });

  const melArc = buildCrystalArc({
    idPrefix: 'moo-m',
    emitterId: 'moo-emit-mel',
    emitterLabel: 'Moonlight Lead Beam',
    cx: 650,
    cy: 375,
    arcRadius: 255,
    startAngle: -0.58,
    endAngle: 0.58,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.15,
    timbre: 'celesta',
    crystalRadius: 21,
    midis: [66, 68, 69],
  });

  const prisms = buildOuterPrisms(
    'moo',
    650,
    375,
    375,
    [-0.58, 0.0, 0.58],
    0.38,
  );

  const bassRaw: Array<[number, number, number, number]> = [
    [49, 0, 4, 0.95],
    [47, 4, 4, 0.92],
    [45, 8, 2, 0.92],
    [42, 10, 2, 0.9],
    [44, 12, 2, 0.92],
    [44, 14, 2, 0.88],
    [49, 16, 4, 0.95],
    [44, 20, 4, 0.92],
    [49, 24, 2, 0.95],
    [42, 26, 2, 0.92],
    [44, 28, 4, 0.92],
  ];

  const barTriplets: Array<[number, number, number][]> = [
    // Bar 1
    [[56, 61, 64], [56, 61, 64], [56, 61, 64], [56, 61, 64]],
    // Bar 2
    [[56, 61, 64], [56, 61, 64], [56, 61, 64], [56, 61, 64]],
    // Bar 3
    [[57, 61, 64], [57, 61, 64], [57, 62, 66], [57, 62, 66]],
    // Bar 4
    [[56, 61, 64], [56, 61, 64], [56, 60, 63], [56, 60, 63]],
    // Bar 5
    [[52, 56, 61], [52, 56, 61], [52, 56, 61], [52, 56, 61]],
    // Bar 6
    [[56, 63, 66], [56, 63, 66], [56, 63, 66], [56, 63, 66]],
    // Bar 7
    [[56, 61, 64], [56, 61, 64], [57, 61, 66], [57, 61, 66]],
    // Bar 8
    [[56, 59, 64], [56, 59, 64], [56, 60, 63], [56, 60, 63]],
  ];

  const arpRaw: Array<[number, number, number, number]> = [];
  for (let bar = 0; bar < barTriplets.length; bar++) {
    for (let group = 0; group < 4; group++) {
      const triad = barTriplets[bar][group];
      for (let k = 0; k < 3; k++) {
        const beat = bar * 4 + group + k / 3;
        arpRaw.push([triad[k], beat, 1 / 3, k === 0 ? 0.8 : 0.72]);
      }
    }
  }

  const melRaw: Array<[number, number, number, number]> = [
    [68, 19, 2 / 3, 0.92],
    [68, 19 + 2 / 3, 1 / 3, 0.86],
    [68, 20, 3, 1.0],
    [68, 23, 2 / 3, 0.92],
    [68, 23 + 2 / 3, 1 / 3, 0.86],
    [68, 24, 2, 1.0],
    [69, 26, 2, 1.02],
    [68, 28, 2, 0.96],
    [66, 30, 1, 0.92],
    [68, 31, 1, 0.94],
  ];

  return {
    id: 'song-moonlight',
    name: 'Moonlight Sonata (月光奏鸣曲)',
    description: 'Beethoven’s Adagio sostenuto in rolling triplet glass arpeggios and luminous celesta melody.',
    category: 'song',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'harmonic',
      rootMidi: 61,
      reverbMix: 0.62,
    },
    elements: [
      bassArc.emitter,
      arpArc.emitter,
      melArc.emitter,
      ...bassArc.crystals,
      ...arpArc.crystals,
      ...melArc.crystals,
      ...prisms,
    ],
    score: {
      title: 'Moonlight Sonata (月光奏鸣曲)',
      composer: 'Ludwig van Beethoven',
      bpm: 56,
      loopBeats: 32,
      tracks: [
        { emitterId: bassArc.emitter.id, gapBeats: 0.15, notes: mapNotes(bassArc.crystalMap, bassRaw) },
        { emitterId: arpArc.emitter.id, gapBeats: 0.08, notes: mapNotes(arpArc.crystalMap, arpRaw) },
        { emitterId: melArc.emitter.id, gapBeats: 0.08, notes: mapNotes(melArc.crystalMap, melRaw) },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 5. Gymnopédie No. 1 (裸体歌舞) — Erik Satie (bpm: 76, loopBeats: 48, 3 tracks)
// ---------------------------------------------------------------------------
function createGymnopediePreset(): SceneState {
  const bassArc = buildCrystalArc({
    idPrefix: 'gym-b',
    emitterId: 'gym-emit-bass',
    emitterLabel: 'Waltz Bass Beam',
    cx: 495,
    cy: 345,
    arcRadius: 215,
    startAngle: -2.96,
    endAngle: -1.62,
    spectrum: 'warm',
    wavelength: 620,
    intensity: 1.08,
    timbre: 'bowl',
    crystalRadius: 19,
    midis: [38, 40, 42, 43, 45, 47],
  });

  const chordArc = buildCrystalArc({
    idPrefix: 'gym-c',
    emitterId: 'gym-emit-chord',
    emitterLabel: 'Maj7 Glass Beam',
    cx: 495,
    cy: 405,
    arcRadius: 215,
    startAngle: 1.62,
    endAngle: 2.96,
    spectrum: 'cool',
    wavelength: 480,
    intensity: 1.02,
    timbre: 'glass',
    crystalRadius: 19,
    midis: [55, 57, 59, 61, 62, 64, 66],
  });

  const melArc = buildCrystalArc({
    idPrefix: 'gym-m',
    emitterId: 'gym-emit-mel',
    emitterLabel: 'Gymnopédie Lead Beam',
    cx: 625,
    cy: 375,
    arcRadius: 280,
    startAngle: -0.96,
    endAngle: 0.96,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.15,
    timbre: 'celesta',
    crystalRadius: 20,
    midis: [66, 69, 71, 73, 74, 76, 78, 79, 81],
  });

  const prisms = buildOuterPrisms(
    'gym',
    625,
    375,
    395,
    [-0.72, 0.0, 0.72],
    0.38,
  );

  const bassRaw: Array<[number, number, number, number]> = [];
  for (let bar = 0; bar < 12; bar++) {
    bassRaw.push([bar % 2 === 0 ? 43 : 38, bar * 3, 2.6, 0.94]);
  }
  bassRaw.push([42, 36, 2.6, 0.94]);
  bassRaw.push([47, 39, 2.6, 0.94]);
  bassRaw.push([40, 42, 2.6, 0.94]);
  bassRaw.push([45, 45, 2.6, 0.94]);

  const chordRaw: Array<[number, number, number, number]> = [];
  for (let bar = 0; bar < 16; bar++) {
    const b = bar * 3;
    let triad: [number, number, number];
    if (bar < 12) {
      triad = bar % 2 === 0 ? [59, 62, 66] : [57, 61, 66];
    } else if (bar === 12) {
      triad = [57, 61, 66];
    } else if (bar === 13) {
      triad = [59, 62, 66];
    } else if (bar === 14) {
      triad = [55, 59, 64];
    } else {
      triad = [57, 61, 64];
    }
    chordRaw.push([triad[0], b + 1.0, 0.2, 0.78]);
    chordRaw.push([triad[1], b + 1.2, 0.2, 0.8]);
    chordRaw.push([triad[2], b + 1.4, 1.2, 0.84]);
  }

  const melRaw: Array<[number, number, number, number]> = [
    // Bars 0..3 rest
    [78, 13, 1, 0.94],
    [81, 14, 1, 0.98],
    [79, 15, 1, 0.95],
    [78, 16, 1, 0.92],
    [73, 17, 1, 0.9],
    [71, 18, 1, 0.9],
    [73, 19, 1, 0.92],
    [74, 20, 1, 0.95],
    [69, 21, 2.8, 0.96],
    [66, 24, 2.8, 0.92],
    [78, 28, 1, 0.94],
    [81, 29, 1, 0.98],
    [79, 30, 1, 0.95],
    [78, 31, 1, 0.92],
    [73, 32, 1, 0.9],
    [71, 33, 1, 0.9],
    [73, 34, 1, 0.92],
    [74, 35, 1, 0.95],
    [69, 36, 2.8, 0.96],
    [73, 39, 2.8, 0.95],
    [78, 42, 2.8, 0.98],
    [76, 45, 2.8, 0.96],
  ];

  return {
    id: 'song-gymnopedie',
    name: 'Gymnopédie No. 1 (裸体歌舞)',
    description: 'Satie’s languid waltz in floating Maj7 glass rolls, deep bowl bass, and wistful celesta.',
    category: 'song',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'lydian',
      rootMidi: 62,
      reverbMix: 0.58,
    },
    elements: [
      bassArc.emitter,
      chordArc.emitter,
      melArc.emitter,
      ...bassArc.crystals,
      ...chordArc.crystals,
      ...melArc.crystals,
      ...prisms,
    ],
    score: {
      title: 'Gymnopédie No. 1 (裸体歌舞)',
      composer: 'Erik Satie',
      bpm: 76,
      loopBeats: 48,
      tracks: [
        { emitterId: bassArc.emitter.id, gapBeats: 0.15, notes: mapNotes(bassArc.crystalMap, bassRaw) },
        { emitterId: chordArc.emitter.id, gapBeats: 0.09, notes: mapNotes(chordArc.crystalMap, chordRaw) },
        { emitterId: melArc.emitter.id, gapBeats: 0.12, notes: mapNotes(melArc.crystalMap, melRaw) },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 6. Merry Christmas, Mr. Lawrence — Ryuichi Sakamoto (bpm: 100, loopBeats: 48, 3 tracks)
// ---------------------------------------------------------------------------
function createLawrencePreset(): SceneState {
  const bassArc = buildCrystalArc({
    idPrefix: 'law-b',
    emitterId: 'law-emit-bass',
    emitterLabel: 'Candlelight Bass',
    cx: 495,
    cy: 345,
    arcRadius: 225,
    startAngle: -2.96,
    endAngle: -1.62,
    spectrum: 'monochrome',
    wavelength: 605,
    intensity: 1.1,
    timbre: 'bowl',
    crystalRadius: 19,
    midis: [40, 41, 43, 45, 47, 48, 50, 52],
  });

  const glassArc = buildCrystalArc({
    idPrefix: 'law-g',
    emitterId: 'law-emit-glass',
    emitterLabel: 'Winter Glass Beam',
    cx: 495,
    cy: 405,
    arcRadius: 225,
    startAngle: 1.62,
    endAngle: 2.96,
    spectrum: 'cool',
    wavelength: 485,
    intensity: 1.05,
    timbre: 'glass',
    crystalRadius: 19,
    midis: [59, 60, 62, 64, 67, 69, 71, 72],
  });

  const leadArc = buildCrystalArc({
    idPrefix: 'law-l',
    emitterId: 'law-emit-lead',
    emitterLabel: 'Ice Star Lead',
    cx: 625,
    cy: 375,
    arcRadius: 280,
    startAngle: -0.96,
    endAngle: 0.96,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.15,
    timbre: 'celesta',
    crystalRadius: 20,
    midis: [69, 71, 72, 74, 76, 79, 81],
  });

  const prisms = buildOuterPrisms(
    'law',
    625,
    375,
    395,
    [-0.64, 0.0, 0.64],
    0.38,
  );

  const bassRaw: Array<[number, number, number, number]> = [
    // Bars 1-4
    [41, 0, 2, 0.95], [48, 2, 2, 0.9],
    [43, 4, 2, 0.95], [50, 6, 2, 0.9],
    [45, 8, 2, 0.95], [52, 10, 2, 0.9],
    [40, 12, 2, 0.95], [43, 14, 2, 0.9],
    // Bars 5-8
    [41, 16, 2, 0.95], [48, 18, 2, 0.9],
    [43, 20, 2, 0.95], [50, 22, 2, 0.9],
    [45, 24, 2, 0.95], [52, 26, 2, 0.9],
    [40, 28, 2, 0.95], [47, 30, 2, 0.9],
    // Bars 9-12
    [41, 32, 2, 0.95], [48, 34, 2, 0.9],
    [43, 36, 2, 0.95], [50, 38, 2, 0.9],
    [45, 40, 2, 0.95], [52, 42, 2, 0.9],
    [43, 44, 2, 0.95], [40, 46, 2, 0.9],
  ];

  const glassRaw: Array<[number, number, number, number]> = [];
  for (let bar = 0; bar < 12; bar++) {
    const b = bar * 4;
    const kind = bar % 4;
    if (kind === 0) {
      // Fmaj7
      glassRaw.push(
        [60, b + 0.5, 0.5, 0.82],
        [67, b + 1.0, 0.5, 0.85],
        [69, b + 1.5, 0.5, 0.88],
        [64, b + 2.5, 0.5, 0.82],
        [69, b + 3.0, 0.5, 0.88],
        [67, b + 3.5, 0.5, 0.85],
      );
    } else if (kind === 1) {
      // G6
      glassRaw.push(
        [62, b + 0.5, 0.5, 0.82],
        [69, b + 1.0, 0.5, 0.85],
        [71, b + 1.5, 0.5, 0.88],
        [62, b + 2.5, 0.5, 0.82],
        [67, b + 3.0, 0.5, 0.85],
        [71, b + 3.5, 0.5, 0.88],
      );
    } else if (kind === 2) {
      // Am7
      glassRaw.push(
        [64, b + 0.5, 0.5, 0.82],
        [69, b + 1.0, 0.5, 0.85],
        [72, b + 1.5, 0.5, 0.88],
        [64, b + 2.5, 0.5, 0.82],
        [67, b + 3.0, 0.5, 0.85],
        [72, b + 3.5, 0.5, 0.88],
      );
    } else {
      // Em7
      glassRaw.push(
        [59, b + 0.5, 0.5, 0.82],
        [64, b + 1.0, 0.5, 0.85],
        [67, b + 1.5, 0.5, 0.88],
        [59, b + 2.5, 0.5, 0.82],
        [62, b + 3.0, 0.5, 0.85],
        [67, b + 3.5, 0.5, 0.88],
      );
    }
  }

  const leadRaw: Array<[number, number, number, number]> = [
    // Bar 1
    [76, 0, 0.5, 0.96], [74, 0.5, 0.5, 0.9], [76, 1, 0.5, 0.94], [81, 1.5, 1, 1.02], [76, 2.5, 0.5, 0.94], [74, 3, 0.5, 0.9], [76, 3.5, 0.5, 0.94],
    // Bar 2
    [74, 4, 1, 0.96], [76, 5, 0.5, 0.94], [81, 5.5, 1, 1.02], [76, 6.5, 0.5, 0.94], [74, 7, 1, 0.94],
    // Bar 3
    [74, 8, 0.5, 0.95], [72, 8.5, 0.5, 0.9], [74, 9, 0.5, 0.94], [79, 9.5, 1, 1.0], [74, 10.5, 0.5, 0.94], [72, 11, 0.5, 0.9], [74, 11.5, 0.5, 0.94],
    // Bar 4
    [72, 12, 1, 0.95], [74, 13, 0.5, 0.92], [79, 13.5, 1, 1.0], [74, 14.5, 0.5, 0.92], [72, 15, 1, 0.94],
    // Bar 5
    [76, 16, 0.5, 0.96], [74, 16.5, 0.5, 0.9], [76, 17, 0.5, 0.94], [81, 17.5, 1, 1.02], [76, 18.5, 0.5, 0.94], [74, 19, 0.5, 0.9], [76, 19.5, 0.5, 0.94],
    // Bar 6
    [74, 20, 0.5, 0.95], [72, 20.5, 0.5, 0.9], [74, 21, 0.5, 0.94], [79, 21.5, 1, 1.0], [74, 22.5, 0.5, 0.94], [72, 23, 0.5, 0.9], [71, 23.5, 0.5, 0.9],
    // Bar 7
    [69, 24, 1, 0.96], [71, 25, 0.5, 0.92], [76, 25.5, 1, 1.0], [71, 26.5, 0.5, 0.92], [69, 27, 1, 0.94],
    // Bar 8
    [76, 28, 0.5, 0.96], [74, 28.5, 0.5, 0.9], [76, 29, 0.5, 0.94], [81, 29.5, 1, 1.02], [76, 30.5, 0.5, 0.94], [74, 31, 1, 0.94],
    // Bar 9
    [76, 32, 0.5, 0.96], [74, 32.5, 0.5, 0.9], [76, 33, 0.5, 0.94], [81, 33.5, 1, 1.02], [76, 34.5, 0.5, 0.94], [74, 35, 0.5, 0.9], [76, 35.5, 0.5, 0.94],
    // Bar 10
    [74, 36, 0.5, 0.95], [76, 36.5, 0.5, 0.94], [79, 37, 1, 1.0], [76, 38, 0.5, 0.94], [74, 38.5, 0.5, 0.9], [72, 39, 1, 0.94],
    // Bar 11
    [74, 40, 0.5, 0.95], [76, 40.5, 0.5, 0.94], [81, 41, 1, 1.02], [79, 42, 0.5, 0.98], [76, 42.5, 0.5, 0.94], [74, 43, 1, 0.94],
    // Bar 12
    [76, 44, 0.5, 0.96], [74, 44.5, 0.5, 0.92], [72, 45, 1, 0.95], [71, 46, 1, 0.92], [69, 47, 1, 0.94],
  ];

  return {
    id: 'song-lawrence',
    name: 'Merry Christmas, Mr. Lawrence',
    description: 'Ryuichi Sakamoto’s crystalline winter motif woven across three shimmering optical arcs.',
    category: 'song',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'pentatonic',
      rootMidi: 60,
      reverbMix: 0.56,
    },
    elements: [
      bassArc.emitter,
      glassArc.emitter,
      leadArc.emitter,
      ...bassArc.crystals,
      ...glassArc.crystals,
      ...leadArc.crystals,
      ...prisms,
    ],
    score: {
      title: 'Merry Christmas, Mr. Lawrence',
      composer: 'Ryuichi Sakamoto',
      bpm: 100,
      loopBeats: 48,
      tracks: [
        { emitterId: bassArc.emitter.id, gapBeats: 0.14, notes: mapNotes(bassArc.crystalMap, bassRaw) },
        { emitterId: glassArc.emitter.id, gapBeats: 0.1, notes: mapNotes(glassArc.crystalMap, glassRaw) },
        { emitterId: leadArc.emitter.id, gapBeats: 0.1, notes: mapNotes(leadArc.crystalMap, leadRaw) },
      ],
    },
  };
}

export const SONG_PRESETS: SceneState[] = [
  createCanonPreset(),
  createJasminePreset(),
  createElisePreset(),
  createMoonlightPreset(),
  createGymnopediePreset(),
  createLawrencePreset(),
];
