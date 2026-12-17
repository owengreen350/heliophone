import type {
  ChopperElement,
  CrystalElement,
  CrystalTimbre,
  CurvedMirrorElement,
  EmitterElement,
  MirrorElement,
  OpticalElement,
  PrismElement,
  SceneSettings,
  SceneState,
  ScoreNote,
} from '../types';

interface Point {
  x: number;
  y: number;
}

function initialMirrorAngle(
  emitter: Point,
  mirror: Point,
  target: Point,
): number {
  const ux = mirror.x - emitter.x;
  const uy = mirror.y - emitter.y;
  const uLen = Math.hypot(ux, uy) || 1;
  const vx = target.x - mirror.x;
  const vy = target.y - mirror.y;
  const vLen = Math.hypot(vx, vy) || 1;
  const nx = vx / vLen - ux / uLen;
  const ny = vy / vLen - uy / uLen;
  const nLen = Math.hypot(nx, ny);
  if (nLen < 1e-6) {
    return Math.atan2(ux / uLen, uy / uLen);
  }
  return Math.atan2(-nx / nLen, ny / nLen);
}

interface RelayTrackConfig {
  idPrefix: string;
  emitterId: string;
  emitterLabel: string;
  mirrorId: string;
  mirrorLabel: string;
  emitterPos: Point;
  mirrorPos: Point;
  mirrorLength?: number;
  spectrum: EmitterElement['spectrum'];
  wavelength: number;
  intensity: number;
  timbre: CrystalTimbre;
  crystalRadius?: number;
  midis: number[];
  /** Given sorted index i in [0..n-1] and normalized t in [0..1], return crystal position. */
  placeCrystal: (i: number, t: number, n: number) => Point;
}

function buildRelayTrack(cfg: RelayTrackConfig): {
  emitter: EmitterElement;
  mirror: MirrorElement;
  crystals: CrystalElement[];
  crystalMap: Map<number, string>;
} {
  const sorted = [...new Set(cfg.midis)].sort((a, b) => a - b);
  const n = sorted.length;
  const radius = cfg.crystalRadius ?? 19;
  const crystals: CrystalElement[] = [];
  const crystalMap = new Map<number, string>();

  for (let i = 0; i < n; i++) {
    const midi = sorted[i];
    const t = n === 1 ? 0.5 : i / (n - 1);
    const pos = cfg.placeCrystal(i, t, n);
    const id = `${cfg.idPrefix}-c-${midi}`;
    crystalMap.set(midi, id);
    const theta = Math.atan2(pos.y - cfg.mirrorPos.y, pos.x - cfg.mirrorPos.x);

    crystals.push({
      id,
      kind: 'crystal',
      x: Math.round(pos.x),
      y: Math.round(pos.y),
      angle: theta * 0.5,
      angularSpeed: 0,
      radius,
      facets: 6,
      octave: 0,
      pitchOffset: 0,
      fixedMidi: midi,
      timbre: cfg.timbre,
      absorb: false,
    });
  }

  const midTarget = crystals[Math.floor(crystals.length / 2)];
  const emitter: EmitterElement = {
    id: cfg.emitterId,
    kind: 'emitter',
    x: cfg.emitterPos.x,
    y: cfg.emitterPos.y,
    angle: Math.atan2(
      cfg.mirrorPos.y - cfg.emitterPos.y,
      cfg.mirrorPos.x - cfg.emitterPos.x,
    ),
    angularSpeed: 0,
    label: cfg.emitterLabel,
    spectrum: cfg.spectrum,
    wavelength: cfg.wavelength,
    intensity: cfg.intensity,
    spread: 0,
    rayCount: 1,
    beamWidth: 0,
    pulseHz: 0,
  };

  const mirror: MirrorElement = {
    id: cfg.mirrorId,
    kind: 'mirror',
    x: cfg.mirrorPos.x,
    y: cfg.mirrorPos.y,
    angle: initialMirrorAngle(cfg.emitterPos, cfg.mirrorPos, midTarget),
    angularSpeed: 0,
    label: cfg.mirrorLabel,
    length: cfg.mirrorLength ?? 70,
    doubleSided: true,
    reflectivity: 0.98,
  };

  return { emitter, mirror, crystals, crystalMap };
}

function buildPrismsBehindCrystals(
  idPrefix: string,
  mirrorPos: Point,
  crystals: CrystalElement[],
  crystalIndices: number[],
  extraDist: number,
  options?: {
    shape?: PrismElement['shape'] | PrismElement['shape'][];
    size?: number;
    angleOffset?: number;
    refractiveIndex?: number;
    dispersion?: number;
  },
): PrismElement[] {
  const shapes = options?.shape;
  const size = options?.size ?? 70;
  const angleOffset = options?.angleOffset ?? 0.38;

  return crystalIndices.map((ci, idx) => {
    const c = crystals[Math.min(crystals.length - 1, Math.max(0, ci))];
    const dx = c.x - mirrorPos.x;
    const dy = c.y - mirrorPos.y;
    const dist = Math.hypot(dx, dy) || 1;
    const theta = Math.atan2(dy, dx);
    const totalDist = dist + extraDist;
    const shape = Array.isArray(shapes)
      ? shapes[idx % shapes.length]
      : (shapes ?? 'equilateral');

    return {
      id: `${idPrefix}-prism-${idx + 1}`,
      kind: 'prism',
      x: Math.round(mirrorPos.x + totalDist * Math.cos(theta)),
      y: Math.round(mirrorPos.y + totalDist * Math.sin(theta)),
      angle: theta + angleOffset,
      angularSpeed: 0,
      label: `Dispersion Prism ${idx + 1}`,
      shape,
      size,
      refractiveIndex: options?.refractiveIndex ?? 1.48,
      dispersion: options?.dispersion ?? 0.16,
    };
  });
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
  maxBounces: 10,
};

// ---------------------------------------------------------------------------
// 1. Canon in D — Stained-Glass Cathedral Arch & Vertical Organ Column
// ---------------------------------------------------------------------------
function createCanonPreset(): SceneState {
  const bass = buildRelayTrack({
    idPrefix: 'can-b',
    emitterId: 'can-emit-bass',
    emitterLabel: 'Organ Pedals Emitter',
    mirrorId: 'can-mir-bass',
    mirrorLabel: 'Pedal Gimbal Mirror',
    emitterPos: { x: 340, y: 145 },
    mirrorPos: { x: 340, y: 390 },
    mirrorLength: 68,
    spectrum: 'warm',
    wavelength: 612,
    intensity: 1.12,
    timbre: 'bowl',
    crystalRadius: 19,
    midis: [38, 42, 43, 45, 47, 50],
    placeCrystal: (_i, t) => ({
      x: 145,
      y: 580 - t * 380,
    }),
  });

  const harm = buildRelayTrack({
    idPrefix: 'can-h',
    emitterId: 'can-emit-harm',
    emitterLabel: 'Choir Emitter',
    mirrorId: 'can-mir-harm',
    mirrorLabel: 'Choir Gimbal Mirror',
    emitterPos: { x: 470, y: 605 },
    mirrorPos: { x: 585, y: 555 },
    mirrorLength: 68,
    spectrum: 'cool',
    wavelength: 485,
    intensity: 1.08,
    timbre: 'glass',
    crystalRadius: 18,
    midis: [57, 59, 61, 62, 64, 66, 69],
    placeCrystal: (_i, t) => {
      // Sweeping diagonal choir curve in lower-right clear of (690, 605)->(690, 390)
      const angle = 0.25 - t * 0.72; // +0.25 down to -0.47 rad (all x >= 795)
      const r = 240 + t * 195;
      return {
        x: 585 + r * Math.cos(angle),
        y: 555 + r * Math.sin(angle),
      };
    },
  });

  const lead = buildRelayTrack({
    idPrefix: 'can-l',
    emitterId: 'can-emit-lead',
    emitterLabel: 'Altar Beam Emitter',
    mirrorId: 'can-mir-lead',
    mirrorLabel: 'Altar Gimbal Mirror',
    emitterPos: { x: 690, y: 605 },
    mirrorPos: { x: 690, y: 390 },
    mirrorLength: 72,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.18,
    timbre: 'celesta',
    crystalRadius: 19,
    midis: [69, 71, 73, 74, 76, 78, 79, 81],
    placeCrystal: (_i, t) => {
      // Upper Gothic arch spanning x=425..1015, y=195..275
      const x = 425 + t * 590;
      const arch = 4 * t * (1 - t);
      const y = 275 - arch * 80;
      return { x, y };
    },
  });

  // 3 Crown Prisms behind the Gothic arch at y=105..140
  const prisms = buildPrismsBehindCrystals(
    'can',
    lead.mirror,
    lead.crystals,
    [1, 4, 6],
    102,
    { shape: 'equilateral', size: 68, angleOffset: 0.38 },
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
    [69, 1, 1.5, 0.82],
    [64, 3, 1.5, 0.82],
    [66, 5, 1.5, 0.82],
    [61, 7, 1.5, 0.82],
    [62, 9, 1.5, 0.82],
    [57, 11, 1.5, 0.82],
    [59, 13, 1.5, 0.82],
    [61, 15, 1.5, 0.82],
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
    [78, 0, 2, 0.95],
    [76, 2, 2, 0.95],
    [74, 4, 2, 0.95],
    [73, 6, 2, 0.95],
    [71, 8, 2, 0.95],
    [69, 10, 2, 0.95],
    [71, 12, 2, 0.95],
    [73, 14, 2, 0.95],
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
    description: 'Stained-glass cathedral arch, vertical organ column, and diagonal choir driven by gimbal relays.',
    category: 'song',
    visualTheme: 'cathedral',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'lydian',
      rootMidi: 62,
      reverbMix: 0.52,
    },
    elements: [
      bass.emitter,
      harm.emitter,
      lead.emitter,
      bass.mirror,
      harm.mirror,
      lead.mirror,
      ...bass.crystals,
      ...harm.crystals,
      ...lead.crystals,
      ...prisms,
    ],
    score: {
      title: 'Canon in D (卡农)',
      composer: 'Johann Pachelbel',
      bpm: 84,
      loopBeats: 32,
      tracks: [
        {
          emitterId: bass.emitter.id,
          relayMirrorId: bass.mirror.id,
          gapBeats: 0.14,
          notes: mapNotes(bass.crystalMap, bassRaw),
        },
        {
          emitterId: harm.emitter.id,
          relayMirrorId: harm.mirror.id,
          gapBeats: 0.12,
          notes: mapNotes(harm.crystalMap, harmRaw),
        },
        {
          emitterId: lead.emitter.id,
          relayMirrorId: lead.mirror.id,
          gapBeats: 0.1,
          notes: mapNotes(lead.crystalMap, leadRaw),
        },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Jasmine Flower (茉莉花) — Moonlit Pond Lotus Curve & Horizontal Guzheng Zither
// ---------------------------------------------------------------------------
function createJasminePreset(): SceneState {
  const accomp = buildRelayTrack({
    idPrefix: 'jas-a',
    emitterId: 'jas-emit-accomp',
    emitterLabel: 'Guzheng Bridge Emitter',
    mirrorId: 'jas-mir-accomp',
    mirrorLabel: 'Bridge Gimbal Mirror',
    emitterPos: { x: 135, y: 455 },
    mirrorPos: { x: 565, y: 455 },
    mirrorLength: 72,
    spectrum: 'warm',
    wavelength: 590,
    intensity: 1.1,
    timbre: 'bowl',
    crystalRadius: 19,
    midis: [43, 45, 48, 50, 52, 55, 60, 62, 64],
    placeCrystal: (_i, t) => ({
      x: 190 + t * 755,
      y: 585,
    }),
  });

  const melody = buildRelayTrack({
    idPrefix: 'jas-m',
    emitterId: 'jas-emit-melody',
    emitterLabel: 'Lotus Pond Emitter',
    mirrorId: 'jas-mir-melody',
    mirrorLabel: 'Pond Gimbal Mirror',
    emitterPos: { x: 165, y: 365 },
    mirrorPos: { x: 465, y: 345 },
    mirrorLength: 70,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.18,
    timbre: 'celesta',
    crystalRadius: 19,
    midis: [72, 74, 76, 79, 81, 84],
    placeCrystal: (_i, t) => {
      // Blooming lotus petal curve in upper-right (x=675..1015, y=165..395)
      const angle = -0.68 + t * 0.84;
      const r = 275 + Math.sin(t * Math.PI) * 145 + t * 130;
      return {
        x: Math.min(1015, 465 + r * Math.cos(angle)),
        y: Math.max(165, Math.min(395, 345 + r * Math.sin(angle))),
      };
    },
  });

  const prisms = buildPrismsBehindCrystals(
    'jas',
    melody.mirror,
    melody.crystals,
    [1, 4],
    105,
    { shape: 'equilateral', size: 68, angleOffset: 0.38 },
  );

  // Decorative outer curved mirror on the far right garden frame (clear of crystal reflections)
  const decorCurvedMirror: CurvedMirrorElement = {
    id: 'jas-decor-arc',
    kind: 'curved-mirror',
    x: 1125,
    y: 470,
    angle: Math.PI,
    angularSpeed: 0,
    label: 'Moonlit Garden Arc',
    radius: 170,
    arcSpan: 0.72,
    concave: true,
    reflectivity: 0.92,
  };

  const melodyRaw: Array<[number, number, number, number]> = [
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
    [79, 16, 1, 0.95],
    [79, 17, 1, 0.95],
    [79, 18, 1, 0.98],
    [76, 19, 0.5, 0.9],
    [79, 19.5, 0.5, 0.94],
    [81, 20, 1, 1.0],
    [81, 21, 1, 0.96],
    [79, 22, 2, 0.98],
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
    48, 55, 64, 55,
    55, 62, 60, 55,
    45, 52, 60, 52,
    43, 50, 55, 50,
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
    description: 'Moonlit lotus curve and horizontal guzheng zither articulated through pond and bridge mirrors.',
    category: 'song',
    visualTheme: 'lotus',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'pentatonic',
      rootMidi: 60,
      reverbMix: 0.5,
    },
    elements: [
      accomp.emitter,
      melody.emitter,
      accomp.mirror,
      melody.mirror,
      decorCurvedMirror,
      ...accomp.crystals,
      ...melody.crystals,
      ...prisms,
    ],
    score: {
      title: 'Jasmine Flower (茉莉花)',
      composer: 'Traditional Chinese',
      bpm: 88,
      loopBeats: 32,
      tracks: [
        {
          emitterId: melody.emitter.id,
          relayMirrorId: melody.mirror.id,
          gapBeats: 0.1,
          notes: mapNotes(melody.crystalMap, melodyRaw),
        },
        {
          emitterId: accomp.emitter.id,
          relayMirrorId: accomp.mirror.id,
          gapBeats: 0.12,
          notes: mapNotes(accomp.crystalMap, accompRaw),
        },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 3. Für Elise — Clockwork Butterfly & Diagonal Music-Box Comb
// ---------------------------------------------------------------------------
function createElisePreset(): SceneState {
  const lh = buildRelayTrack({
    idPrefix: 'eli-l',
    emitterId: 'eli-emit-lh',
    emitterLabel: 'Left Wing Emitter',
    mirrorId: 'eli-mir-lh',
    mirrorLabel: 'Left Escapement Mirror',
    emitterPos: { x: 525, y: 575 },
    mirrorPos: { x: 430, y: 385 },
    mirrorLength: 68,
    spectrum: 'cool',
    wavelength: 470,
    intensity: 1.08,
    timbre: 'marimba',
    crystalRadius: 18,
    midis: [40, 43, 45, 48, 52, 55, 56, 57, 59, 60],
    placeCrystal: (_i, t) => {
      // Left butterfly wing in x=155..365, y=175..565
      const angle = Math.PI - 1.02 + t * 2.04;
      const wingScale = 195 + Math.abs(Math.cos((t - 0.5) * Math.PI)) * 75;
      return {
        x: Math.max(155, Math.min(365, 430 + wingScale * Math.cos(angle))),
        y: Math.max(175, Math.min(565, 385 + wingScale * Math.sin(angle))),
      };
    },
  });

  const mel = buildRelayTrack({
    idPrefix: 'eli-m',
    emitterId: 'eli-emit-mel',
    emitterLabel: 'Music-Box Emitter',
    mirrorId: 'eli-mir-mel',
    mirrorLabel: 'Central Escapement Mirror',
    emitterPos: { x: 460, y: 195 },
    mirrorPos: { x: 555, y: 365 },
    mirrorLength: 72,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.18,
    timbre: 'celesta',
    crystalRadius: 17,
    midis: [60, 64, 65, 67, 68, 69, 71, 72, 74, 75, 76, 77],
    placeCrystal: (_i, t) => {
      // Diagonal ascending music-box comb x=695..1045, y=555..160
      // Slightly bowed outward so all 12 rays from (555, 365) maintain generous angular spacing
      const x = 695 + t * 350 + Math.sin(t * Math.PI) * 55;
      const y = 555 - t * 395;
      return { x: Math.min(1045, x), y };
    },
  });

  const prisms = buildPrismsBehindCrystals(
    'eli',
    mel.mirror,
    mel.crystals,
    [2, 6, 10],
    92,
    { shape: ['diamond', 'right', 'diamond'], size: 64, angleOffset: 0.38 },
  );

  // Two decorative slow-spinning brass choppers tucked in bottom corners clear of all beams
  const decorChoppers: ChopperElement[] = [
    {
      id: 'eli-decor-chop-l',
      kind: 'chopper',
      x: 110,
      y: 625,
      angle: 0,
      angularSpeed: 0.38,
      label: 'Escapement Wheel W',
      radius: 38,
      slots: 6,
      dutyCycle: 0.5,
    },
    {
      id: 'eli-decor-chop-r',
      kind: 'chopper',
      x: 1095,
      y: 625,
      angle: 0.4,
      angularSpeed: -0.38,
      label: 'Escapement Wheel E',
      radius: 38,
      slots: 6,
      dutyCycle: 0.5,
    },
  ];

  const melRaw: Array<[number, number, number, number]> = [
    [76, 0, 0.5, 0.95], [75, 0.5, 0.5, 0.9], [76, 1, 0.5, 0.95], [75, 1.5, 0.5, 0.9],
    [76, 2, 0.5, 0.98], [71, 2.5, 0.5, 0.92], [74, 3, 0.5, 0.95], [72, 3.5, 0.5, 0.92],
    [69, 4, 1.0, 1.0], [60, 5.5, 0.5, 0.85], [64, 6, 0.5, 0.88], [69, 6.5, 0.5, 0.94],
    [71, 7, 1.0, 1.0], [64, 8.5, 0.5, 0.88], [68, 9, 0.5, 0.92], [71, 9.5, 0.5, 0.96],
    [72, 10, 1.0, 1.02], [64, 11.5, 0.5, 0.88], [76, 12, 0.5, 0.96], [75, 12.5, 0.5, 0.9],
    [76, 13, 0.5, 0.96], [75, 13.5, 0.5, 0.9], [76, 14, 0.5, 0.98], [71, 14.5, 0.5, 0.92],
    [74, 15, 0.5, 0.95], [72, 15.5, 0.5, 0.92], [69, 16, 1.0, 1.0], [60, 17.5, 0.5, 0.86],
    [64, 18, 0.5, 0.88], [69, 18.5, 0.5, 0.94], [71, 19, 1.0, 1.0], [64, 20.5, 0.5, 0.88],
    [72, 21, 0.5, 0.96], [71, 21.5, 0.5, 0.92], [69, 22, 1.5, 1.0], [71, 23.5, 0.5, 0.9],
    [72, 24, 0.5, 0.94], [74, 24.5, 0.5, 0.98], [76, 25, 1.5, 1.02], [67, 26.5, 0.5, 0.88],
    [77, 27, 0.5, 1.0], [76, 27.5, 0.5, 0.95], [74, 28, 1.5, 1.0], [65, 29.5, 0.5, 0.88],
    [76, 30, 0.5, 0.98], [74, 30.5, 0.5, 0.94], [72, 31, 1.5, 1.0], [64, 32.5, 0.5, 0.88],
    [74, 33, 0.5, 0.96], [72, 33.5, 0.5, 0.92], [71, 34, 1.0, 0.98],
  ];

  const lhRaw: Array<[number, number, number, number]> = [
    [45, 4, 0.5, 0.92], [52, 4.5, 0.5, 0.85], [57, 5, 0.5, 0.88],
    [40, 7, 0.5, 0.92], [52, 7.5, 0.5, 0.85], [56, 8, 0.5, 0.88],
    [45, 10, 0.5, 0.92], [52, 10.5, 0.5, 0.85], [57, 11, 0.5, 0.88],
    [45, 16, 0.5, 0.92], [52, 16.5, 0.5, 0.85], [57, 17, 0.5, 0.88],
    [40, 19, 0.5, 0.92], [52, 19.5, 0.5, 0.85], [56, 20, 0.5, 0.88],
    [45, 22, 0.5, 0.92], [52, 22.5, 0.5, 0.85], [57, 23, 0.5, 0.88],
    [48, 25, 0.5, 0.92], [55, 25.5, 0.5, 0.85], [60, 26, 0.5, 0.88],
    [43, 28, 0.5, 0.92], [55, 28.5, 0.5, 0.85], [59, 29, 0.5, 0.88],
    [45, 31, 0.5, 0.92], [52, 31.5, 0.5, 0.85], [57, 32, 0.5, 0.88],
    [40, 34, 0.5, 0.92], [52, 34.5, 0.5, 0.85], [56, 35, 0.5, 0.88],
  ];

  return {
    id: 'song-elise',
    name: 'Für Elise (致爱丽丝)',
    description: 'Clockwork butterfly wing and ascending music-box comb driven by dual escapement mirrors.',
    category: 'song',
    visualTheme: 'clockwork',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'harmonic',
      rootMidi: 57,
      reverbMix: 0.44,
    },
    elements: [
      lh.emitter,
      mel.emitter,
      lh.mirror,
      mel.mirror,
      ...decorChoppers,
      ...lh.crystals,
      ...mel.crystals,
      ...prisms,
    ],
    score: {
      title: 'Für Elise (致爱丽丝)',
      composer: 'Ludwig van Beethoven',
      bpm: 118,
      loopBeats: 36,
      tracks: [
        {
          emitterId: mel.emitter.id,
          relayMirrorId: mel.mirror.id,
          gapBeats: 0.08,
          notes: mapNotes(mel.crystalMap, melRaw),
        },
        {
          emitterId: lh.emitter.id,
          relayMirrorId: lh.mirror.id,
          gapBeats: 0.09,
          notes: mapNotes(lh.crystalMap, lhRaw),
        },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 4. Moonlight Sonata — Moonlit Lake Horizon, Celestial Wave & High Stars
// ---------------------------------------------------------------------------
function createMoonlightPreset(): SceneState {
  const bass = buildRelayTrack({
    idPrefix: 'moo-b',
    emitterId: 'moo-emit-bass',
    emitterLabel: 'Lake Horizon Emitter',
    mirrorId: 'moo-mir-bass',
    mirrorLabel: 'Lake Gimbal Mirror',
    emitterPos: { x: 135, y: 465 },
    mirrorPos: { x: 585, y: 465 },
    mirrorLength: 72,
    spectrum: 'cool',
    wavelength: 445,
    intensity: 1.12,
    timbre: 'bowl',
    crystalRadius: 20,
    midis: [42, 44, 45, 47, 49],
    placeCrystal: (_i, t) => ({
      x: 230 + t * 710,
      y: 605,
    }),
  });

  const arp = buildRelayTrack({
    idPrefix: 'moo-a',
    emitterId: 'moo-emit-arp',
    emitterLabel: 'Celestial Wave Emitter',
    mirrorId: 'moo-mir-arp',
    mirrorLabel: 'Wave Gimbal Mirror',
    emitterPos: { x: 625, y: 355 },
    mirrorPos: { x: 475, y: 355 },
    mirrorLength: 68,
    spectrum: 'cool',
    wavelength: 495,
    intensity: 1.04,
    timbre: 'glass',
    crystalRadius: 17,
    midis: [52, 56, 57, 59, 60, 61, 62, 63, 64, 66],
    placeCrystal: (_i, t) => {
      // Upper-left silver triplet wave x=165..510, y=155..335 (no boundary clamping)
      const angle = -3.06 + t * 1.66;
      const r = 310 - t * 105;
      return {
        x: 475 + r * Math.cos(angle),
        y: 355 + r * Math.sin(angle),
      };
    },
  });

  const mel = buildRelayTrack({
    idPrefix: 'moo-m',
    emitterId: 'moo-emit-mel',
    emitterLabel: 'Lunar Sky Emitter',
    mirrorId: 'moo-mir-mel',
    mirrorLabel: 'Lunar Gimbal Mirror',
    emitterPos: { x: 700, y: 340 },
    mirrorPos: { x: 765, y: 290 },
    mirrorLength: 68,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.18,
    timbre: 'celesta',
    crystalRadius: 20,
    midis: [66, 68, 69],
    placeCrystal: (i) => {
      // 3 solitary high moon stars (F#4, G#4, A4); G#4 aligned with diamond moon prism at (1075, 225)
      if (i === 0) return { x: 915, y: 300 };
      if (i === 1) return { x: 960, y: 249 };
      return { x: 1005, y: 170 };
    },
  });

  const moonPrism: PrismElement = {
    id: 'moo-prism-1',
    kind: 'prism',
    x: 1075,
    y: 225,
    angle: Math.atan2(225 - 290, 1075 - 765) + 0.38,
    angularSpeed: 0,
    label: 'Moon Prism',
    shape: 'diamond',
    size: 72,
    refractiveIndex: 1.48,
    dispersion: 0.16,
  };

  const bassRaw: Array<[number, number, number, number]> = [
    [49, 0, 4, 0.95], [47, 4, 4, 0.92], [45, 8, 2, 0.92], [42, 10, 2, 0.9],
    [44, 12, 2, 0.92], [44, 14, 2, 0.88], [49, 16, 4, 0.95], [44, 20, 4, 0.92],
    [49, 24, 2, 0.95], [42, 26, 2, 0.92], [44, 28, 4, 0.92],
  ];

  const barTriplets: Array<[number, number, number][]> = [
    [[56, 61, 64], [56, 61, 64], [56, 61, 64], [56, 61, 64]],
    [[56, 61, 64], [56, 61, 64], [56, 61, 64], [56, 61, 64]],
    [[57, 61, 64], [57, 61, 64], [57, 62, 66], [57, 62, 66]],
    [[56, 61, 64], [56, 61, 64], [56, 60, 63], [56, 60, 63]],
    [[52, 56, 61], [52, 56, 61], [52, 56, 61], [52, 56, 61]],
    [[56, 63, 66], [56, 63, 66], [56, 63, 66], [56, 63, 66]],
    [[56, 61, 64], [56, 61, 64], [57, 61, 66], [57, 61, 66]],
    [[56, 59, 64], [56, 59, 64], [56, 60, 63], [56, 60, 63]],
  ];

  const arpRaw: Array<[number, number, number, number]> = [];
  for (let bar = 0; bar < barTriplets.length; bar++) {
    for (let group = 0; group < 4; group++) {
      const triad = barTriplets[bar][group];
      for (let k = 0; k < 3; k++) {
        arpRaw.push([triad[k], bar * 4 + group + k / 3, 1 / 3, k === 0 ? 0.8 : 0.72]);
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
    description: 'Moonlit lake horizon, silver celestial wave, and three high stars reflected through a diamond moon prism.',
    category: 'song',
    visualTheme: 'moonlight',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'harmonic',
      rootMidi: 61,
      reverbMix: 0.62,
    },
    elements: [
      bass.emitter,
      arp.emitter,
      mel.emitter,
      bass.mirror,
      arp.mirror,
      mel.mirror,
      ...bass.crystals,
      ...arp.crystals,
      ...mel.crystals,
      moonPrism,
    ],
    score: {
      title: 'Moonlight Sonata (月光奏鸣曲)',
      composer: 'Ludwig van Beethoven',
      bpm: 56,
      loopBeats: 32,
      tracks: [
        {
          emitterId: bass.emitter.id,
          relayMirrorId: bass.mirror.id,
          gapBeats: 0.15,
          notes: mapNotes(bass.crystalMap, bassRaw),
        },
        {
          emitterId: arp.emitter.id,
          relayMirrorId: arp.mirror.id,
          gapBeats: 0.08,
          notes: mapNotes(arp.crystalMap, arpRaw),
        },
        {
          emitterId: mel.emitter.id,
          relayMirrorId: mel.mirror.id,
          gapBeats: 0.08,
          notes: mapNotes(mel.crystalMap, melRaw),
        },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 5. Gymnopédie No. 1 — Calder Mobile: Three Suspended Horizontal Chandelier Tiers
// ---------------------------------------------------------------------------
function createGymnopediePreset(): SceneState {
  const bass = buildRelayTrack({
    idPrefix: 'gym-b',
    emitterId: 'gym-emit-bass',
    emitterLabel: 'Pendulum Tier Emitter',
    mirrorId: 'gym-mir-bass',
    mirrorLabel: 'Pendulum Gimbal Mirror',
    emitterPos: { x: 1090, y: 435 },
    mirrorPos: { x: 870, y: 435 },
    mirrorLength: 68,
    spectrum: 'warm',
    wavelength: 620,
    intensity: 1.1,
    timbre: 'bowl',
    crystalRadius: 19,
    midis: [38, 40, 42, 43, 45, 47],
    placeCrystal: (_i, t) => ({
      x: 695 + t * 350,
      y: 585,
    }),
  });

  const chord = buildRelayTrack({
    idPrefix: 'gym-c',
    emitterId: 'gym-emit-chord',
    emitterLabel: 'Mid-Tier Emitter',
    mirrorId: 'gym-mir-chord',
    mirrorLabel: 'Mid-Tier Gimbal Mirror',
    emitterPos: { x: 730, y: 445 },
    mirrorPos: { x: 590, y: 445 },
    mirrorLength: 68,
    spectrum: 'cool',
    wavelength: 480,
    intensity: 1.05,
    timbre: 'glass',
    crystalRadius: 18,
    midis: [55, 57, 59, 61, 62, 64, 66],
    placeCrystal: (_i, t) => ({
      x: 150 + t * 295,
      y: 375 + t * 185,
    }),
  });

  const mel = buildRelayTrack({
    idPrefix: 'gym-m',
    emitterId: 'gym-emit-mel',
    emitterLabel: 'Chandelier Emitter',
    mirrorId: 'gym-mir-mel',
    mirrorLabel: 'Upper Gimbal Mirror',
    emitterPos: { x: 125, y: 305 },
    mirrorPos: { x: 600, y: 305 },
    mirrorLength: 72,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.18,
    timbre: 'celesta',
    crystalRadius: 19,
    midis: [66, 69, 71, 73, 74, 76, 78, 79, 81],
    placeCrystal: (_i, t) => ({
      x: 235 + t * 730,
      y: 160,
    }),
  });

  const prisms = buildPrismsBehindCrystals(
    'gym',
    mel.mirror,
    mel.crystals,
    [2, 6],
    76,
    { shape: 'equilateral', size: 64, angleOffset: 0.38 },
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
    [78, 13, 1, 0.94], [81, 14, 1, 0.98],
    [79, 15, 1, 0.95], [78, 16, 1, 0.92], [73, 17, 1, 0.9],
    [71, 18, 1, 0.9], [73, 19, 1, 0.92], [74, 20, 1, 0.95],
    [69, 21, 2.8, 0.96],
    [66, 24, 2.8, 0.92],
    [78, 28, 1, 0.94], [81, 29, 1, 0.98],
    [79, 30, 1, 0.95], [78, 31, 1, 0.92], [73, 32, 1, 0.9],
    [71, 33, 1, 0.9], [73, 34, 1, 0.92], [74, 35, 1, 0.95],
    [69, 36, 2.8, 0.96],
    [73, 39, 2.8, 0.95],
    [78, 42, 2.8, 0.98],
    [76, 45, 2.8, 0.96],
  ];

  return {
    id: 'song-gymnopedie',
    name: 'Gymnopédie No. 1 (裸体歌舞)',
    description: 'Calder-inspired suspended chandelier tiers floating across warm salon light.',
    category: 'song',
    visualTheme: 'salon',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'lydian',
      rootMidi: 62,
      reverbMix: 0.58,
    },
    elements: [
      bass.emitter,
      chord.emitter,
      mel.emitter,
      bass.mirror,
      chord.mirror,
      mel.mirror,
      ...bass.crystals,
      ...chord.crystals,
      ...mel.crystals,
      ...prisms,
    ],
    score: {
      title: 'Gymnopédie No. 1 (裸体歌舞)',
      composer: 'Erik Satie',
      bpm: 76,
      loopBeats: 48,
      tracks: [
        {
          emitterId: bass.emitter.id,
          relayMirrorId: bass.mirror.id,
          gapBeats: 0.15,
          notes: mapNotes(bass.crystalMap, bassRaw),
        },
        {
          emitterId: chord.emitter.id,
          relayMirrorId: chord.mirror.id,
          gapBeats: 0.09,
          notes: mapNotes(chord.crystalMap, chordRaw),
        },
        {
          emitterId: mel.emitter.id,
          relayMirrorId: mel.mirror.id,
          gapBeats: 0.12,
          notes: mapNotes(mel.crystalMap, melRaw),
        },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 6. Merry Christmas, Mr. Lawrence — Complete 28-Bar Concert Arrangement (112 beats)
//    "Six-Pointed Winter Snowflake & Aurora Crown"
// ---------------------------------------------------------------------------
function createLawrencePreset(): SceneState {
  const bass = buildRelayTrack({
    idPrefix: 'law-b',
    emitterId: 'law-emit-bass',
    emitterLabel: 'Hearth Emitter',
    mirrorId: 'law-mir-bass',
    mirrorLabel: 'Hearth Gimbal Mirror',
    emitterPos: { x: 665, y: 575 },
    mirrorPos: { x: 740, y: 455 },
    mirrorLength: 68,
    spectrum: 'monochrome',
    wavelength: 605,
    intensity: 1.12,
    timbre: 'bowl',
    crystalRadius: 19,
    midis: [40, 41, 43, 45, 47, 48, 50, 52],
    placeCrystal: (_i, t) => {
      // Lower-right hearth snowdrift x=790..1075, y=385..605
      const angle = -0.35 + t * 1.18;
      const r = 185 + Math.sin(t * Math.PI) * 145;
      return {
        x: Math.max(790, Math.min(1075, 740 + r * Math.cos(angle))),
        y: Math.max(385, Math.min(605, 455 + r * Math.sin(angle))),
      };
    },
  });

  const glass = buildRelayTrack({
    idPrefix: 'law-g',
    emitterId: 'law-emit-glass',
    emitterLabel: 'Frost Wing Emitter',
    mirrorId: 'law-mir-glass',
    mirrorLabel: 'Frost Gimbal Mirror',
    emitterPos: { x: 535, y: 575 },
    mirrorPos: { x: 460, y: 455 },
    mirrorLength: 68,
    spectrum: 'cool',
    wavelength: 485,
    intensity: 1.06,
    timbre: 'glass',
    crystalRadius: 19,
    midis: [59, 60, 62, 64, 67, 69, 71, 72],
    placeCrystal: (_i, t) => {
      // Symmetric lower-left frost wing x=125..410, y=385..605
      const angle = Math.PI + 0.35 - t * 1.18;
      const r = 185 + Math.sin(t * Math.PI) * 145;
      return {
        x: Math.max(125, Math.min(410, 460 + r * Math.cos(angle))),
        y: Math.max(385, Math.min(605, 455 + r * Math.sin(angle))),
      };
    },
  });

  const lead = buildRelayTrack({
    idPrefix: 'law-l',
    emitterId: 'law-emit-lead',
    emitterLabel: 'Arctic Crown Emitter',
    mirrorId: 'law-mir-lead',
    mirrorLabel: 'Ice-Core Gimbal Mirror',
    emitterPos: { x: 600, y: 520 },
    mirrorPos: { x: 600, y: 385 },
    mirrorLength: 74,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.2,
    timbre: 'celesta',
    crystalRadius: 17,
    midis: [62, 64, 67, 69, 71, 72, 74, 76, 79, 81, 83, 84],
    placeCrystal: (_i, t) => {
      // 128-degree Aurora Frost Crown centered on (600, 385) at radius 265..275
      const halfSpan = (128 * Math.PI) / 360; // 64 deg = 1.117 rad
      const theta = -Math.PI / 2 - halfSpan + t * (halfSpan * 2);
      const r = 270;
      return {
        x: 600 + r * Math.cos(theta),
        y: 385 + r * Math.sin(theta),
      };
    },
  });

  // 4 Outer Winter Prisms (2 diamond + 2 equilateral) behind the Aurora Crown
  const prisms = buildPrismsBehindCrystals(
    'law',
    lead.mirror,
    lead.crystals,
    [1, 4, 7, 10],
    96,
    { shape: ['diamond', 'equilateral', 'equilateral', 'diamond'], size: 64, angleOffset: 0.38 },
  );

  // Helpers for recurring Fmaj7 -> G6 -> Am7 -> Em7 chord ostinato
  const pushGlassBar = (
    out: Array<[number, number, number, number]>,
    bar: number,
  ): void => {
    const b = bar * 4;
    const kind = bar % 4;
    if (kind === 0) {
      out.push(
        [60, b + 0.5, 0.5, 0.8],
        [67, b + 1.0, 0.5, 0.84],
        [69, b + 1.5, 0.5, 0.88],
        [64, b + 2.5, 0.5, 0.8],
        [69, b + 3.0, 0.5, 0.88],
        [67, b + 3.5, 0.5, 0.84],
      );
    } else if (kind === 1) {
      out.push(
        [62, b + 0.5, 0.5, 0.8],
        [69, b + 1.0, 0.5, 0.84],
        [71, b + 1.5, 0.5, 0.88],
        [62, b + 2.5, 0.5, 0.8],
        [67, b + 3.0, 0.5, 0.84],
        [71, b + 3.5, 0.5, 0.88],
      );
    } else if (kind === 2) {
      out.push(
        [64, b + 0.5, 0.5, 0.8],
        [69, b + 1.0, 0.5, 0.84],
        [72, b + 1.5, 0.5, 0.88],
        [64, b + 2.5, 0.5, 0.8],
        [67, b + 3.0, 0.5, 0.84],
        [72, b + 3.5, 0.5, 0.88],
      );
    } else {
      out.push(
        [59, b + 0.5, 0.5, 0.8],
        [64, b + 1.0, 0.5, 0.84],
        [67, b + 1.5, 0.5, 0.88],
        [59, b + 2.5, 0.5, 0.8],
        [62, b + 3.0, 0.5, 0.84],
        [67, b + 3.5, 0.5, 0.88],
      );
    }
  };

  // Track 1 Bass (28 bars = 112 beats): Bars 0-1 silent, Bars 2-3 enter, Bars 4-25 full, Bars 26-27 pedal
  const bassRaw: Array<[number, number, number, number]> = [
    // Bars 2-3
    [45, 8, 2, 0.82], [52, 10, 2, 0.8],
    [40, 12, 2, 0.82], [43, 14, 2, 0.8],
  ];
  for (let bar = 4; bar <= 25; bar++) {
    const b = bar * 4;
    const kind = bar % 4;
    if (kind === 0) {
      bassRaw.push([41, b, 2, 0.94], [48, b + 2, 2, 0.9]);
    } else if (kind === 1) {
      bassRaw.push([43, b, 2, 0.94], [50, b + 2, 2, 0.9]);
    } else if (kind === 2) {
      bassRaw.push([45, b, 2, 0.94], [52, b + 2, 2, 0.9]);
    } else {
      const fifth = bar === 11 || bar === 19 ? 47 : 43;
      bassRaw.push([40, b, 2, 0.94], [fifth, b + 2, 2, 0.9]);
    }
  }
  bassRaw.push([45, 104, 4, 0.88], [40, 108, 3.5, 0.84]);

  // Track 2 Glass: Sparse Snow-Bell Intro (0-3), Full Pulse (4-23), Thinning Coda (24-27)
  const glassRaw: Array<[number, number, number, number]> = [
    // Bars 0-3 sparse intro
    [60, 0.5, 1.0, 0.72], [67, 2.5, 1.0, 0.74],
    [62, 4.5, 1.0, 0.72], [69, 6.5, 1.0, 0.74],
    [64, 8.5, 1.0, 0.74], [69, 10.5, 1.0, 0.76],
    [59, 12.5, 1.0, 0.72], [67, 14.5, 1.0, 0.74],
  ];
  for (let bar = 4; bar <= 23; bar++) {
    pushGlassBar(glassRaw, bar);
  }
  // Bars 24-27 tender coda
  glassRaw.push(
    [60, 96.5, 1.0, 0.76], [67, 98.5, 1.0, 0.74],
    [62, 100.5, 1.0, 0.74], [69, 102.5, 1.0, 0.72],
    [64, 104.5, 1.5, 0.7], [69, 106.5, 1.5, 0.68],
    [64, 108.5, 2.5, 0.66],
  );

  // Track 3 Lead Melody (28 bars = 112 beats)
  const leadRaw: Array<[number, number, number, number]> = [
    // Bars 0-3 (0-16): Snow-Bell Intro
    [76, 0, 0.5, 0.88], [74, 0.5, 0.5, 0.84], [76, 1, 0.5, 0.88], [81, 1.5, 1, 0.96], [76, 2.5, 0.5, 0.88], [74, 3, 0.5, 0.84], [76, 3.5, 0.5, 0.88],
    [74, 4, 1, 0.9], [76, 5, 0.5, 0.88], [81, 5.5, 1, 0.96], [76, 6.5, 0.5, 0.88], [74, 7, 1, 0.88],
    [74, 8, 0.5, 0.88], [72, 8.5, 0.5, 0.84], [74, 9, 0.5, 0.88], [79, 9.5, 1, 0.94], [74, 10.5, 0.5, 0.88], [72, 11, 0.5, 0.84], [74, 11.5, 0.5, 0.88],
    [72, 12, 1, 0.9], [74, 13, 0.5, 0.88], [79, 13.5, 1, 0.94], [74, 14.5, 0.5, 0.88], [72, 15, 1, 0.88],

    // Bars 4-11 (16-48): Main Theme A
    [76, 16, 0.5, 0.96], [74, 16.5, 0.5, 0.9], [76, 17, 0.5, 0.94], [81, 17.5, 1, 1.02], [76, 18.5, 0.5, 0.94], [74, 19, 0.5, 0.9], [76, 19.5, 0.5, 0.94],
    [74, 20, 0.5, 0.95], [72, 20.5, 0.5, 0.9], [74, 21, 0.5, 0.94], [79, 21.5, 1, 1.0], [74, 22.5, 0.5, 0.94], [72, 23, 0.5, 0.9], [71, 23.5, 0.5, 0.9],
    [69, 24, 1, 0.96], [71, 25, 0.5, 0.92], [76, 25.5, 1, 1.0], [71, 26.5, 0.5, 0.92], [69, 27, 1, 0.94],
    [76, 28, 0.5, 0.96], [74, 28.5, 0.5, 0.9], [76, 29, 0.5, 0.94], [81, 29.5, 1, 1.02], [76, 30.5, 0.5, 0.94], [74, 31, 1, 0.94],
    [76, 32, 0.5, 0.96], [74, 32.5, 0.5, 0.9], [76, 33, 0.5, 0.94], [81, 33.5, 1, 1.02], [76, 34.5, 0.5, 0.94], [74, 35, 0.5, 0.9], [76, 35.5, 0.5, 0.94],
    [74, 36, 0.5, 0.95], [76, 36.5, 0.5, 0.94], [79, 37, 1, 1.0], [76, 38, 0.5, 0.94], [74, 38.5, 0.5, 0.9], [72, 39, 1, 0.94],
    [74, 40, 0.5, 0.95], [76, 40.5, 0.5, 0.94], [81, 41, 1, 1.02], [79, 42, 0.5, 0.98], [76, 42.5, 0.5, 0.94], [74, 43, 1, 0.94],
    [76, 44, 0.5, 0.96], [74, 44.5, 0.5, 0.92], [72, 45, 1, 0.95], [71, 46, 1, 0.92], [69, 47, 1, 0.94],

    // Bars 12-19 (48-80): Soaring Chorus Climax B (up to B5=83, C6=84)
    [76, 48, 0.5, 1.0], [74, 48.5, 0.5, 0.94], [76, 49, 0.5, 0.98], [81, 49.5, 1, 1.04], [76, 50.5, 0.5, 0.96], [74, 51, 0.5, 0.92], [76, 51.5, 0.5, 0.96],
    [76, 52, 0.5, 1.0], [74, 52.5, 0.5, 0.94], [76, 53, 0.5, 0.98], [79, 53.5, 1, 1.02], [76, 54.5, 0.5, 0.96], [74, 55, 0.5, 0.92], [76, 55.5, 0.5, 0.96],
    [74, 56, 0.5, 0.98], [72, 56.5, 0.5, 0.94], [74, 57, 0.5, 0.98], [83, 57.5, 1, 1.06], [81, 58.5, 0.5, 1.0], [79, 59, 1, 1.0],
    [76, 60, 0.5, 0.98], [74, 60.5, 0.5, 0.94], [76, 61, 0.5, 0.98], [79, 61.5, 1, 1.02], [76, 62.5, 0.5, 0.96], [74, 63, 1, 0.94],
    // Bar 16 Peak
    [76, 64, 0.5, 1.0], [74, 64.5, 0.5, 0.96], [69, 65, 0.5, 0.94], [72, 65.5, 0.5, 0.98], [84, 66, 0.5, 1.08], [83, 66.5, 0.5, 1.04], [79, 67, 1, 1.0],
    [76, 68, 0.5, 0.98], [74, 68.5, 0.5, 0.94], [76, 69, 0.5, 0.98], [79, 69.5, 1, 1.02], [76, 70.5, 0.5, 0.96], [74, 71, 1, 0.94],
    [74, 72, 0.5, 0.98], [76, 72.5, 0.5, 0.96], [81, 73, 1, 1.04], [79, 74, 0.5, 1.0], [76, 74.5, 0.5, 0.96], [74, 75, 1, 0.94],
    [76, 76, 0.5, 0.96], [74, 76.5, 0.5, 0.92], [72, 77, 1, 0.95], [71, 78, 1, 0.92], [69, 79, 1, 0.94],

    // Bars 20-23 (80-96): Grand Reprise of Main Theme A
    [76, 80, 0.5, 0.96], [74, 80.5, 0.5, 0.9], [76, 81, 0.5, 0.94], [81, 81.5, 1, 1.02], [76, 82.5, 0.5, 0.94], [74, 83, 0.5, 0.9], [76, 83.5, 0.5, 0.94],
    [74, 84, 0.5, 0.95], [72, 84.5, 0.5, 0.9], [74, 85, 0.5, 0.94], [79, 85.5, 1, 1.0], [74, 86.5, 0.5, 0.94], [72, 87, 0.5, 0.9], [71, 87.5, 0.5, 0.9],
    [69, 88, 1, 0.96], [71, 89, 0.5, 0.92], [76, 89.5, 1, 1.0], [71, 90.5, 0.5, 0.92], [69, 91, 1, 0.94],
    [76, 92, 0.5, 0.96], [74, 92.5, 0.5, 0.9], [76, 93, 0.5, 0.94], [81, 93.5, 1, 1.02], [76, 94.5, 0.5, 0.94], [74, 95, 1, 0.94],

    // Bars 24-27 (96-112): Tender Winter Coda
    [76, 96, 0.5, 0.9], [74, 96.5, 0.5, 0.86], [76, 97, 0.5, 0.88], [74, 97.5, 0.5, 0.84], [72, 98, 1, 0.88], [69, 99, 1, 0.86],
    [72, 100, 1, 0.86], [69, 101, 1, 0.84], [67, 102, 1, 0.82], [64, 103, 1, 0.8],
    [62, 104, 1, 0.8], [64, 105, 1, 0.82], [69, 106, 2, 0.86],
    [72, 108, 1, 0.84], [71, 109, 1, 0.82], [69, 110, 2, 0.86],
  ];

  return {
    id: 'song-lawrence',
    name: 'Merry Christmas, Mr. Lawrence',
    description: 'Ryuichi Sakamoto’s full 28-bar concert arrangement arranged as a six-pointed winter snowflake and Aurora crown.',
    category: 'song',
    visualTheme: 'winter',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'pentatonic',
      rootMidi: 60,
      reverbMix: 0.56,
    },
    elements: [
      bass.emitter,
      glass.emitter,
      lead.emitter,
      bass.mirror,
      glass.mirror,
      lead.mirror,
      ...bass.crystals,
      ...glass.crystals,
      ...lead.crystals,
      ...prisms,
    ],
    score: {
      title: 'Merry Christmas, Mr. Lawrence',
      composer: 'Ryuichi Sakamoto',
      bpm: 100,
      loopBeats: 112,
      tracks: [
        {
          emitterId: bass.emitter.id,
          relayMirrorId: bass.mirror.id,
          gapBeats: 0.14,
          notes: mapNotes(bass.crystalMap, bassRaw),
        },
        {
          emitterId: glass.emitter.id,
          relayMirrorId: glass.mirror.id,
          gapBeats: 0.1,
          notes: mapNotes(glass.crystalMap, glassRaw),
        },
        {
          emitterId: lead.emitter.id,
          relayMirrorId: lead.mirror.id,
          gapBeats: 0.1,
          notes: mapNotes(lead.crystalMap, leadRaw),
        },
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
