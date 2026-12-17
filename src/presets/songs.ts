import type {
  ChopperElement,
  CrystalElement,
  CrystalTimbre,
  CurvedMirrorElement,
  EmitterElement,
  MirrorElement,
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
  const size = options?.size ?? 68;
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

function buildOuterCurvedReflector(
  id: string,
  label: string,
  x: number,
  y: number,
  angle: number,
  radius: number = 140,
  arcSpan: number = 0.72,
  concave: boolean = false,
): CurvedMirrorElement {
  return {
    id,
    kind: 'curved-mirror',
    x,
    y,
    angle,
    angularSpeed: 0,
    label,
    radius,
    arcSpan,
    concave,
    reflectivity: 0.92,
  };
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
  reverbMix: 0.5,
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
      const angle = 0.25 - t * 0.72;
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
      const x = 425 + t * 590;
      const arch = 4 * t * (1 - t);
      const y = 275 - arch * 80;
      return { x, y };
    },
  });

  // 5 outer Crown Prisms arcing behind the Gothic arch (indices 2..7 keep rainbows clear of left organ column)
  const prisms = buildPrismsBehindCrystals(
    'can',
    lead.mirror,
    lead.crystals,
    [2, 3, 4, 5, 7],
    96,
    { shape: ['equilateral', 'diamond', 'equilateral', 'diamond', 'equilateral'], size: 66, angleOffset: 0.6 },
  );
  const outerCurved = buildOuterCurvedReflector(
    'can-decor-arc',
    'Clerestory Halo',
    1145,
    255,
    0.45,
    155,
    0.72,
    false,
  );

  const bassPattern: Array<[number, number, number]> = [
    [50, 0, 2], [45, 2, 2], [47, 4, 2], [42, 6, 2],
    [43, 8, 2], [38, 10, 2], [43, 12, 2], [45, 14, 2],
  ];
  const bassRaw: Array<[number, number, number, number]> = [
    ...bassPattern.map(([m, b, d]): [number, number, number, number] => [m, b, d, 0.95]),
    ...bassPattern.map(([m, b, d]): [number, number, number, number] => [m, b + 16, d, 1.0]),
  ];

  const harmRaw: Array<[number, number, number, number]> = [
    [69, 1, 1.5, 0.82], [64, 3, 1.5, 0.82], [66, 5, 1.5, 0.82], [61, 7, 1.5, 0.82],
    [62, 9, 1.5, 0.82], [57, 11, 1.5, 0.82], [59, 13, 1.5, 0.82], [61, 15, 1.5, 0.82],
    [66, 16, 1, 0.88], [69, 17, 1, 0.85], [64, 18, 1, 0.88], [69, 19, 1, 0.85],
    [62, 20, 1, 0.88], [66, 21, 1, 0.85], [61, 22, 1, 0.88], [66, 23, 1, 0.85],
    [59, 24, 1, 0.88], [62, 25, 1, 0.85], [57, 26, 1, 0.88], [62, 27, 1, 0.85],
    [59, 28, 1, 0.88], [62, 29, 1, 0.85], [61, 30, 1, 0.88], [64, 31, 1, 0.85],
  ];

  const leadRaw: Array<[number, number, number, number]> = [
    [78, 0, 2, 0.95], [76, 2, 2, 0.95], [74, 4, 2, 0.95], [73, 6, 2, 0.95],
    [71, 8, 2, 0.95], [69, 10, 2, 0.95], [71, 12, 2, 0.95], [73, 14, 2, 0.95],
    [74, 16, 0.5, 1.0], [78, 16.5, 0.5, 0.92], [81, 17, 0.5, 1.0], [78, 17.5, 0.5, 0.92],
    [76, 18, 0.5, 1.0], [81, 18.5, 0.5, 0.92], [73, 19, 0.5, 0.95], [76, 19.5, 0.5, 0.92],
    [74, 20, 0.5, 1.0], [78, 20.5, 0.5, 0.92], [71, 21, 0.5, 0.95], [74, 21.5, 0.5, 0.92],
    [73, 22, 0.5, 1.0], [78, 22.5, 0.5, 0.92], [69, 23, 0.5, 0.95], [73, 23.5, 0.5, 0.92],
    [71, 24, 0.5, 1.0], [74, 24.5, 0.5, 0.92], [79, 25, 0.5, 1.0], [74, 25.5, 0.5, 0.92],
    [69, 26, 0.5, 0.95], [74, 26.5, 0.5, 0.92], [78, 27, 0.5, 1.0], [74, 27.5, 0.5, 0.92],
    [71, 28, 0.5, 0.95], [79, 28.5, 0.5, 1.0], [78, 29, 0.5, 0.95], [79, 29.5, 0.5, 0.92],
    [81, 30, 0.5, 1.05], [79, 30.5, 0.5, 0.98], [78, 31, 0.5, 0.95], [76, 31.5, 0.5, 0.92],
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
      outerCurved,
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
      const angle = -0.68 + t * 0.84;
      const r = 275 + Math.sin(t * Math.PI) * 145 + t * 130;
      return {
        x: Math.min(1015, 465 + r * Math.cos(angle)),
        y: Math.max(165, Math.min(395, 345 + r * Math.sin(angle))),
      };
    },
  });

  // 4 outer Jade Prisms behind the lotus curve + 2 outer decorative curved mirrors
  const prisms = buildPrismsBehindCrystals(
    'jas',
    melody.mirror,
    melody.crystals,
    [0, 2, 3, 5],
    102,
    { shape: ['equilateral', 'diamond', 'equilateral', 'right'], size: 64, angleOffset: 0.38 },
  );
  const decorCurvedMirrors: CurvedMirrorElement[] = [
    buildOuterCurvedReflector('jas-decor-arc-r', 'Moonlit Garden Arc E', 1142, 470, 0, 165, 0.72, false),
    buildOuterCurvedReflector('jas-decor-arc-l', 'Moonlit Garden Arc W', 65, 310, Math.PI, 155, 0.68, false),
  ];

  const melodyRaw: Array<[number, number, number, number]> = [
    [76, 0, 1, 0.95], [76, 1, 0.5, 0.9], [79, 1.5, 0.5, 0.95], [81, 2, 0.5, 1.0],
    [84, 2.5, 0.5, 1.02], [84, 3, 0.5, 0.98], [81, 3.5, 0.5, 0.92], [79, 4, 1, 0.95],
    [79, 5, 0.5, 0.9], [81, 5.5, 0.5, 0.95], [79, 6, 2, 1.0],
    [76, 8, 1, 0.95], [76, 9, 0.5, 0.9], [79, 9.5, 0.5, 0.95], [81, 10, 0.5, 1.0],
    [84, 10.5, 0.5, 1.02], [84, 11, 0.5, 0.98], [81, 11.5, 0.5, 0.92], [79, 12, 1, 0.95],
    [79, 13, 0.5, 0.9], [81, 13.5, 0.5, 0.95], [79, 14, 2, 1.0],
    [79, 16, 1, 0.95], [79, 17, 1, 0.95], [79, 18, 1, 0.98], [76, 19, 0.5, 0.9],
    [79, 19.5, 0.5, 0.94], [81, 20, 1, 1.0], [81, 21, 1, 0.96], [79, 22, 2, 0.98],
    [76, 24, 1, 0.95], [74, 25, 0.5, 0.9], [76, 25.5, 0.5, 0.92], [79, 26, 1, 0.98],
    [76, 27, 0.5, 0.9], [74, 27.5, 0.5, 0.88], [72, 28, 1, 0.95], [74, 29, 0.5, 0.9],
    [76, 29.5, 0.5, 0.92], [72, 30, 2, 1.0],
  ];

  const accompMidis = [
    48, 55, 64, 55, 55, 62, 60, 55,
    45, 52, 60, 52, 43, 50, 55, 50,
    48, 55, 64, 55, 45, 52, 43, 50,
    48, 55, 43, 50, 48, 55, 60, 55,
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
      ...decorCurvedMirrors,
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
      const x = 695 + t * 350 + Math.sin(t * Math.PI) * 55;
      const y = 555 - t * 395;
      return { x: Math.min(1045, x), y };
    },
  });

  // 5 outer prisms behind the diagonal comb + 1 outer curved mirror + 2 corner choppers
  const prisms = buildPrismsBehindCrystals(
    'eli',
    mel.mirror,
    mel.crystals,
    [1, 3, 5, 8, 10],
    92,
    { shape: ['diamond', 'right', 'diamond', 'equilateral', 'diamond'], size: 62, angleOffset: 0.6 },
  );
  const outerCurved = buildOuterCurvedReflector(
    'eli-decor-arc',
    'Escapement Rim',
    72,
    385,
    Math.PI,
    145,
    0.72,
    false,
  );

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
      outerCurved,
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
      if (i === 0) return { x: 915, y: 300 };
      if (i === 1) return { x: 960, y: 249 };
      return { x: 1005, y: 170 };
    },
  });

  // 3 outer lunar prisms behind the 3 moon stars + 2 outer silver prisms behind the wave + 1 outer curved mirror
  const melPrisms = buildPrismsBehindCrystals(
    'moo-m',
    mel.mirror,
    mel.crystals,
    [0, 1, 2],
    115,
    { shape: ['equilateral', 'diamond', 'equilateral'], size: 68, angleOffset: 0.6 },
  );
  const arpPrisms = buildPrismsBehindCrystals(
    'moo-a',
    arp.mirror,
    arp.crystals,
    [1, 6],
    88,
    { shape: 'diamond', size: 60, angleOffset: 0.38 },
  );
  const outerCurved = buildOuterCurvedReflector(
    'moo-decor-arc',
    'Horizon Shimmer Arc',
    600,
    705,
    Math.PI / 2,
    240,
    0.7,
    false,
  );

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
    description: 'Moonlit lake horizon, silver celestial wave, and three high stars reflected through lunar prisms.',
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
      outerCurved,
      ...bass.crystals,
      ...arp.crystals,
      ...mel.crystals,
      ...melPrisms,
      ...arpPrisms,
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

  // 4 outer sunset prisms behind top chandelier + 1 outer curved mirror
  const prisms = buildPrismsBehindCrystals(
    'gym',
    mel.mirror,
    mel.crystals,
    [1, 3, 5, 7],
    78,
    { shape: ['equilateral', 'diamond', 'equilateral', 'diamond'], size: 62, angleOffset: 0.38 },
  );
  const outerCurved = buildOuterCurvedReflector(
    'gym-decor-arc',
    'Salon Skylight Arc',
    68,
    500,
    Math.PI,
    140,
    0.72,
    false,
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
      outerCurved,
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
// 6. Merry Christmas, Mr. Lawrence — Complete 52-Bar / 208-Beat 6-Mvt (~2m10s)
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
      const halfSpan = (128 * Math.PI) / 360;
      const theta = -Math.PI / 2 - halfSpan + t * (halfSpan * 2);
      const r = 270;
      return {
        x: 600 + r * Math.cos(theta),
        y: 385 + r * Math.sin(theta),
      };
    },
  });

  // 5 Outer Winter Prisms behind the Aurora Crown + 2 frosted outer curved mirrors
  const prisms = buildPrismsBehindCrystals(
    'law',
    lead.mirror,
    lead.crystals,
    [1, 3, 5, 8, 10],
    96,
    { shape: ['diamond', 'equilateral', 'diamond', 'equilateral', 'diamond'], size: 62, angleOffset: 0.6 },
  );
  const outerCurved: CurvedMirrorElement[] = [
    buildOuterCurvedReflector('law-decor-arc-l', 'Glacier Wing W', 65, 290, Math.PI, 150, 0.72, false),
    buildOuterCurvedReflector('law-decor-arc-r', 'Glacier Wing E', 1135, 290, 0, 150, 0.72, false),
  ];

  const pushGlassEighthsBar = (
    out: Array<[number, number, number, number]>,
    bar: number,
    velScale: number = 1,
  ): void => {
    const b = bar * 4;
    const kind = bar % 4;
    if (kind === 0) {
      out.push(
        [60, b + 0.5, 0.5, 0.8 * velScale], [67, b + 1.0, 0.5, 0.84 * velScale], [69, b + 1.5, 0.5, 0.88 * velScale],
        [64, b + 2.5, 0.5, 0.8 * velScale], [69, b + 3.0, 0.5, 0.88 * velScale], [67, b + 3.5, 0.5, 0.84 * velScale],
      );
    } else if (kind === 1) {
      out.push(
        [62, b + 0.5, 0.5, 0.8 * velScale], [69, b + 1.0, 0.5, 0.84 * velScale], [71, b + 1.5, 0.5, 0.88 * velScale],
        [62, b + 2.5, 0.5, 0.8 * velScale], [67, b + 3.0, 0.5, 0.84 * velScale], [71, b + 3.5, 0.5, 0.88 * velScale],
      );
    } else if (kind === 2) {
      out.push(
        [64, b + 0.5, 0.5, 0.8 * velScale], [69, b + 1.0, 0.5, 0.84 * velScale], [72, b + 1.5, 0.5, 0.88 * velScale],
        [64, b + 2.5, 0.5, 0.8 * velScale], [67, b + 3.0, 0.5, 0.84 * velScale], [72, b + 3.5, 0.5, 0.88 * velScale],
      );
    } else {
      out.push(
        [59, b + 0.5, 0.5, 0.8 * velScale], [64, b + 1.0, 0.5, 0.84 * velScale], [67, b + 1.5, 0.5, 0.88 * velScale],
        [59, b + 2.5, 0.5, 0.8 * velScale], [62, b + 3.0, 0.5, 0.84 * velScale], [67, b + 3.5, 0.5, 0.88 * velScale],
      );
    }
  };

  const pushDrivingGlassBar = (
    out: Array<[number, number, number, number]>,
    bar: number,
  ): void => {
    const b = bar * 4;
    const kind = bar % 4;
    const pattern: number[] =
      kind === 0
        ? [60, 67, 69, 64, 60, 67, 69, 67]
        : kind === 1
          ? [62, 69, 71, 67, 62, 67, 71, 69]
          : kind === 2
            ? [64, 69, 72, 67, 64, 69, 72, 69]
            : [59, 64, 67, 62, 59, 62, 67, 64];
    for (let k = 0; k < 8; k++) {
      out.push([pattern[k], b + k * 0.5, 0.5, k % 2 === 0 ? 0.86 : 0.78]);
    }
  };

  // --- Track 1 Bass (52 bars = 208 beats) ---
  const bassRaw: Array<[number, number, number, number]> = [];
  // Mvt I: Bars 0-5 silent; Bars 6-7 gentle bass entrance (24..32)
  bassRaw.push([45, 24, 2, 0.8], [52, 26, 2, 0.78], [40, 28, 2, 0.8], [43, 30, 2, 0.78]);

  // Mvt II: Bars 8-15 Main Theme A (2 statements, 32..64)
  for (let bar = 8; bar <= 15; bar++) {
    const b = bar * 4;
    const k = bar % 4;
    if (k === 0) bassRaw.push([41, b, 2, 0.92], [48, b + 2, 2, 0.88]);
    else if (k === 1) bassRaw.push([43, b, 2, 0.92], [50, b + 2, 2, 0.88]);
    else if (k === 2) bassRaw.push([45, b, 2, 0.92], [52, b + 2, 2, 0.88]);
    else bassRaw.push([40, b, 2, 0.92], [bar === 15 ? 47 : 43, b + 2, 2, 0.88]);
  }

  // Mvt III: Bars 16-23 Driving Counterpoint Build (64..96): F2-C3-E3 / G2-D3-E3 / A2-E3-C3 / E2-B2-E3
  for (let bar = 16; bar <= 23; bar++) {
    const b = bar * 4;
    const k = bar % 4;
    if (k === 0) bassRaw.push([41, b, 1.5, 0.95], [48, b + 1.5, 1.5, 0.9], [52, b + 3, 1, 0.88]);
    else if (k === 1) bassRaw.push([43, b, 1.5, 0.95], [50, b + 1.5, 1.5, 0.9], [52, b + 3, 1, 0.88]);
    else if (k === 2) bassRaw.push([45, b, 1.5, 0.95], [52, b + 1.5, 1.5, 0.9], [48, b + 3, 1, 0.88]);
    else bassRaw.push([40, b, 1.5, 0.95], [47, b + 1.5, 1.5, 0.9], [52, b + 3, 1, 0.88]);
  }

  // Mvt IV: Bars 24-31 Soaring Chorus Climax B (96..128)
  for (let bar = 24; bar <= 31; bar++) {
    const b = bar * 4;
    const k = bar % 4;
    if (k === 0) bassRaw.push([41, b, 2, 0.98], [48, b + 2, 2, 0.94]);
    else if (k === 1) bassRaw.push([43, b, 2, 0.98], [50, b + 2, 2, 0.94]);
    else if (k === 2) bassRaw.push([45, b, 2, 0.98], [52, b + 2, 2, 0.94]);
    else bassRaw.push([40, b, 2, 0.98], [bar === 31 ? 47 : 43, b + 2, 2, 0.94]);
  }

  // Mvt V: Bars 32-35 Quiet Interlude (128..144, deep sustained bowls) + Bars 36-43 Grand Swell (144..176)
  bassRaw.push([41, 128, 4, 0.84], [43, 132, 4, 0.84], [45, 136, 4, 0.84], [40, 140, 4, 0.82]);
  for (let bar = 36; bar <= 43; bar++) {
    const b = bar * 4;
    const k = bar % 4;
    if (k === 0) bassRaw.push([41, b, 1.5, 0.98], [48, b + 1.5, 1.5, 0.94], [52, b + 3, 1, 0.9]);
    else if (k === 1) bassRaw.push([43, b, 1.5, 0.98], [50, b + 1.5, 1.5, 0.94], [52, b + 3, 1, 0.9]);
    else if (k === 2) bassRaw.push([45, b, 1.5, 0.98], [52, b + 1.5, 1.5, 0.94], [48, b + 3, 1, 0.9]);
    else bassRaw.push([40, b, 1.5, 0.98], [47, b + 1.5, 1.5, 0.94], [52, b + 3, 1, 0.9]);
  }

  // Mvt VI: Bars 44-47 Grand Reprise (176..192) + Bars 48-51 Tender Coda (192..208)
  for (let bar = 44; bar <= 49; bar++) {
    const b = bar * 4;
    const k = bar % 4;
    const scale = bar >= 48 ? 0.85 : 0.94;
    if (k === 0) bassRaw.push([41, b, 2, scale], [48, b + 2, 2, scale * 0.94]);
    else if (k === 1) bassRaw.push([43, b, 2, scale], [50, b + 2, 2, scale * 0.94]);
    else if (k === 2) bassRaw.push([45, b, 2, scale], [52, b + 2, 2, scale * 0.94]);
    else bassRaw.push([40, b, 2, scale], [43, b + 2, 2, scale * 0.94]);
  }
  bassRaw.push([45, 200, 4, 0.84], [40, 204, 3.5, 0.8]);

  // --- Track 2 Glass (52 bars = 208 beats) ---
  const glassRaw: Array<[number, number, number, number]> = [];
  // Mvt I: Bars 0-3 silent; Bars 4-7 soft glass fifths (16..32)
  glassRaw.push(
    [60, 16.5, 1.0, 0.7], [67, 18.5, 1.0, 0.72],
    [62, 20.5, 1.0, 0.7], [69, 22.5, 1.0, 0.72],
    [64, 24.5, 1.0, 0.72], [69, 26.5, 1.0, 0.74],
    [59, 28.5, 1.0, 0.7], [67, 30.5, 1.0, 0.72],
  );
  // Mvt II: Bars 8-15 Main Theme A (32..64)
  for (let bar = 8; bar <= 15; bar++) {
    pushGlassEighthsBar(glassRaw, bar, 0.96);
  }
  // Mvt III: Bars 16-23 Driving 8th-note suspended fifths (64..96)
  for (let bar = 16; bar <= 23; bar++) {
    pushDrivingGlassBar(glassRaw, bar);
  }
  // Mvt IV: Bars 24-31 Chorus Climax B (96..128)
  for (let bar = 24; bar <= 31; bar++) {
    pushDrivingGlassBar(glassRaw, bar);
  }
  // Mvt V: Bars 32-35 Quiet Reflective Interlude (128..144)
  glassRaw.push(
    [60, 128.5, 1.5, 0.7], [67, 130.5, 1.5, 0.72],
    [62, 132.5, 1.5, 0.7], [69, 134.5, 1.5, 0.72],
    [64, 136.5, 1.5, 0.72], [69, 138.5, 1.5, 0.74],
    [59, 140.5, 1.5, 0.7], [67, 142.5, 1.5, 0.72],
  );
  // Mvt V cont: Bars 36-43 Second Grand Swell (144..176)
  for (let bar = 36; bar <= 43; bar++) {
    pushDrivingGlassBar(glassRaw, bar);
  }
  // Mvt VI: Bars 44-47 Grand Reprise (176..192) + Bars 48-51 Coda (192..208)
  for (let bar = 44; bar <= 47; bar++) {
    pushGlassEighthsBar(glassRaw, bar, 0.94);
  }
  glassRaw.push(
    [60, 192.5, 1.0, 0.76], [67, 194.5, 1.0, 0.74],
    [62, 196.5, 1.0, 0.74], [69, 198.5, 1.0, 0.72],
    [64, 200.5, 1.5, 0.7], [69, 202.5, 1.5, 0.68],
    [64, 204.5, 2.5, 0.66],
  );

  // --- Track 3 Lead Melody (52 bars = 208 beats) ---
  const pushIntroMotif = (out: Array<[number, number, number, number]>, startBar: number, vel: number): void => {
    const o = startBar * 4;
    out.push(
      [76, o + 0, 0.5, vel], [74, o + 0.5, 0.5, vel * 0.94], [76, o + 1, 0.5, vel], [81, o + 1.5, 1, vel * 1.06], [76, o + 2.5, 0.5, vel], [74, o + 3, 0.5, vel * 0.94], [76, o + 3.5, 0.5, vel],
      [74, o + 4, 1, vel], [76, o + 5, 0.5, vel], [81, o + 5.5, 1, vel * 1.06], [76, o + 6.5, 0.5, vel], [74, o + 7, 1, vel],
      [74, o + 8, 0.5, vel], [72, o + 8.5, 0.5, vel * 0.94], [74, o + 9, 0.5, vel], [79, o + 9.5, 1, vel * 1.04], [74, o + 10.5, 0.5, vel], [72, o + 11, 0.5, vel * 0.94], [74, o + 11.5, 0.5, vel],
      [72, o + 12, 1, vel], [74, o + 13, 0.5, vel], [79, o + 13.5, 1, vel * 1.04], [74, o + 14.5, 0.5, vel], [72, o + 15, 1, vel],
    );
  };

  const pushThemeA = (out: Array<[number, number, number, number]>, startBar: number): void => {
    const o = startBar * 4;
    out.push(
      [76, o + 0, 0.5, 0.96], [74, o + 0.5, 0.5, 0.9], [76, o + 1, 0.5, 0.94], [81, o + 1.5, 1, 1.02], [76, o + 2.5, 0.5, 0.94], [74, o + 3, 0.5, 0.9], [76, o + 3.5, 0.5, 0.94],
      [74, o + 4, 0.5, 0.95], [72, o + 4.5, 0.5, 0.9], [74, o + 5, 0.5, 0.94], [79, o + 5.5, 1, 1.0], [74, o + 6.5, 0.5, 0.94], [72, o + 7, 0.5, 0.9], [71, o + 7.5, 0.5, 0.9],
      [69, o + 8, 1, 0.96], [71, o + 9, 0.5, 0.92], [76, o + 9.5, 1, 1.0], [71, o + 10.5, 0.5, 0.92], [69, o + 11, 1, 0.94],
      [76, o + 12, 0.5, 0.96], [74, o + 12.5, 0.5, 0.9], [76, o + 13, 0.5, 0.94], [81, o + 13.5, 1, 1.02], [76, o + 14.5, 0.5, 0.94], [74, o + 15, 1, 0.94],
      [76, o + 16, 0.5, 0.96], [74, o + 16.5, 0.5, 0.9], [76, o + 17, 0.5, 0.94], [81, o + 17.5, 1, 1.02], [76, o + 18.5, 0.5, 0.94], [74, o + 19, 0.5, 0.9], [76, o + 19.5, 0.5, 0.94],
      [74, o + 20, 0.5, 0.95], [76, o + 20.5, 0.5, 0.94], [79, o + 21, 1, 1.0], [76, o + 22, 0.5, 0.94], [74, o + 22.5, 0.5, 0.9], [72, o + 23, 1, 0.94],
      [74, o + 24, 0.5, 0.95], [76, o + 24.5, 0.5, 0.94], [81, o + 25, 1, 1.02], [79, o + 26, 0.5, 0.98], [76, o + 26.5, 0.5, 0.94], [74, o + 27, 1, 0.94],
      [76, o + 28, 0.5, 0.96], [74, o + 28.5, 0.5, 0.92], [72, o + 29, 1, 0.95], [71, o + 30, 1, 0.92], [69, o + 31, 1, 0.94],
    );
  };

  const pushChorusClimaxB = (out: Array<[number, number, number, number]>, startBar: number): void => {
    const o = startBar * 4;
    out.push(
      [76, o + 0, 0.5, 1.0], [74, o + 0.5, 0.5, 0.94], [76, o + 1, 0.5, 0.98], [81, o + 1.5, 1, 1.04], [76, o + 2.5, 0.5, 0.96], [74, o + 3, 0.5, 0.92], [76, o + 3.5, 0.5, 0.96],
      [76, o + 4, 0.5, 1.0], [74, o + 4.5, 0.5, 0.94], [76, o + 5, 0.5, 0.98], [79, o + 5.5, 1, 1.02], [76, o + 6.5, 0.5, 0.96], [74, o + 7, 0.5, 0.92], [76, o + 7.5, 0.5, 0.96],
      [74, o + 8, 0.5, 0.98], [72, o + 8.5, 0.5, 0.94], [74, o + 9, 0.5, 0.98], [83, o + 9.5, 1, 1.06], [81, o + 10.5, 0.5, 1.0], [79, o + 11, 1, 1.0],
      [76, o + 12, 0.5, 0.98], [74, o + 12.5, 0.5, 0.94], [76, o + 13, 0.5, 0.98], [79, o + 13.5, 1, 1.02], [76, o + 14.5, 0.5, 0.96], [74, o + 15, 1, 0.94],
      [76, o + 16, 0.5, 1.0], [74, o + 16.5, 0.5, 0.96], [69, o + 17, 0.5, 0.94], [72, o + 17.5, 0.5, 0.98], [84, o + 18, 0.5, 1.08], [83, o + 18.5, 0.5, 1.04], [79, o + 19, 1, 1.0],
      [76, o + 20, 0.5, 0.98], [74, o + 20.5, 0.5, 0.94], [76, o + 21, 0.5, 0.98], [79, o + 21.5, 1, 1.02], [76, o + 22.5, 0.5, 0.96], [74, o + 23, 1, 0.94],
      [74, o + 24, 0.5, 0.98], [76, o + 24.5, 0.5, 0.96], [81, o + 25, 1, 1.04], [79, o + 26, 0.5, 1.0], [76, o + 26.5, 0.5, 0.96], [74, o + 27, 1, 0.94],
      [76, o + 28, 0.5, 0.96], [74, o + 28.5, 0.5, 0.92], [72, o + 29, 1, 0.95], [71, o + 30, 1, 0.92], [69, o + 31, 1, 0.94],
    );
  };

  const leadRaw: Array<[number, number, number, number]> = [];
  // Mvt I: Bars 0-3 + Bars 4-7 (0..32)
  pushIntroMotif(leadRaw, 0, 0.85);
  pushIntroMotif(leadRaw, 4, 0.92);
  // Mvt II: Bars 8-15 Main Theme A (32..64)
  pushThemeA(leadRaw, 8);
  // Mvt III: Bars 16-23 Driving Counterpoint Build (64..96)
  pushThemeA(leadRaw, 16);
  // Mvt IV: Bars 24-31 Soaring Chorus Climax B (96..128)
  pushChorusClimaxB(leadRaw, 24);
  // Mvt V: Bars 32-35 Quiet Reflective Interlude (128..144)
  leadRaw.push(
    [69, 128, 1.5, 0.82], [76, 129.5, 1.5, 0.86], [74, 131, 1, 0.82],
    [72, 132, 1.5, 0.84], [71, 133.5, 1.5, 0.82], [69, 135, 1, 0.8],
    [76, 136, 1.5, 0.86], [81, 137.5, 1.5, 0.9], [79, 139, 1, 0.86],
    [76, 140, 1.5, 0.84], [74, 141.5, 1.5, 0.82], [72, 143, 1, 0.8],
  );
  // Mvt V cont: Bars 36-43 Second Grand High-Octave Climax Swell (144..176)
  pushChorusClimaxB(leadRaw, 36);
  // Mvt VI: Bars 44-47 Grand Reprise (176..192)
  leadRaw.push(
    [76, 176, 0.5, 0.96], [74, 176.5, 0.5, 0.9], [76, 177, 0.5, 0.94], [81, 177.5, 1, 1.02], [76, 178.5, 0.5, 0.94], [74, 179, 0.5, 0.9], [76, 179.5, 0.5, 0.94],
    [74, 180, 0.5, 0.95], [72, 180.5, 0.5, 0.9], [74, 181, 0.5, 0.94], [79, 181.5, 1, 1.0], [74, 182.5, 0.5, 0.94], [72, 183, 0.5, 0.9], [71, 183.5, 0.5, 0.9],
    [69, 184, 1, 0.96], [71, 185, 0.5, 0.92], [76, 185.5, 1, 1.0], [71, 186.5, 0.5, 0.92], [69, 187, 1, 0.94],
    [76, 188, 0.5, 0.96], [74, 188.5, 0.5, 0.9], [76, 189, 0.5, 0.94], [81, 189.5, 1, 1.02], [76, 190.5, 0.5, 0.94], [74, 191, 1, 0.94],
  );
  // Mvt VI cont: Bars 48-51 Tender Descending Winter Coda (192..208)
  leadRaw.push(
    [76, 192, 0.5, 0.9], [74, 192.5, 0.5, 0.86], [76, 193, 0.5, 0.88], [74, 193.5, 0.5, 0.84], [72, 194, 1, 0.88], [69, 195, 1, 0.86],
    [72, 196, 1, 0.86], [69, 197, 1, 0.84], [67, 198, 1, 0.82], [64, 199, 1, 0.8],
    [62, 200, 1, 0.8], [64, 201, 1, 0.82], [69, 202, 2, 0.86],
    [72, 204, 1, 0.84], [71, 205, 1, 0.82], [69, 206, 2, 0.86],
  );

  return {
    id: 'song-lawrence',
    name: 'Merry Christmas, Mr. Lawrence',
    description: 'Ryuichi Sakamoto’s complete 52-bar concert work (~2m10s) sculpted as a six-pointed winter snowflake and Aurora crown.',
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
      ...outerCurved,
      ...bass.crystals,
      ...glass.crystals,
      ...lead.crystals,
      ...prisms,
    ],
    score: {
      title: 'Merry Christmas, Mr. Lawrence',
      composer: 'Ryuichi Sakamoto',
      bpm: 96,
      loopBeats: 208,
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

// ---------------------------------------------------------------------------
// 7. Call of Silence — Hiroyuki Sawano (bpm: 74, loopBeats: 128 = 32 bars, ~1m44s)
//    "Dual Rising Wings of Freedom"
// ---------------------------------------------------------------------------
function createCallOfSilencePreset(): SceneState {
  const bass = buildRelayTrack({
    idPrefix: 'sil-b',
    emitterId: 'sil-emit-bass',
    emitterLabel: 'Sun-Horizon Emitter',
    mirrorId: 'sil-mir-bass',
    mirrorLabel: 'Sun-Core Gimbal Mirror',
    emitterPos: { x: 140, y: 485 },
    mirrorPos: { x: 600, y: 485 },
    mirrorLength: 72,
    spectrum: 'warm',
    wavelength: 616,
    intensity: 1.14,
    timbre: 'bowl',
    crystalRadius: 19,
    midis: [40, 41, 43, 45, 47, 48, 50],
    placeCrystal: (_i, t) => ({
      x: 340 + t * 520,
      y: 618 - Math.sin(t * Math.PI) * 24,
    }),
  });

  const leftWing = buildRelayTrack({
    idPrefix: 'sil-g',
    emitterId: 'sil-emit-wing-l',
    emitterLabel: 'Left Feather Emitter',
    mirrorId: 'sil-mir-wing-l',
    mirrorLabel: 'Left Wing Gimbal Mirror',
    emitterPos: { x: 520, y: 415 },
    mirrorPos: { x: 445, y: 360 },
    mirrorLength: 68,
    spectrum: 'warm',
    wavelength: 575,
    intensity: 1.08,
    timbre: 'glass',
    crystalRadius: 18,
    midis: [52, 53, 55, 57, 59, 60, 62, 64, 67],
    placeCrystal: (_i, t) => {
      // Ascending Left Feather Wing x=115..420, y=445 -> 155
      const angle = 2.89 + t * 1.62; // wraps past PI to -1.77
      const r = 330 - t * 120;
      return {
        x: Math.max(115, 445 + r * Math.cos(angle)),
        y: Math.min(445, Math.max(155, 360 + r * Math.sin(angle))),
      };
    },
  });

  const rightWing = buildRelayTrack({
    idPrefix: 'sil-v',
    emitterId: 'sil-emit-wing-r',
    emitterLabel: 'Right Vocal Wing Emitter',
    mirrorId: 'sil-mir-wing-r',
    mirrorLabel: 'Right Wing Gimbal Mirror',
    emitterPos: { x: 680, y: 415 },
    mirrorPos: { x: 755, y: 360 },
    mirrorLength: 72,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.2,
    timbre: 'celesta',
    crystalRadius: 17,
    midis: [64, 65, 67, 69, 71, 72, 74, 76, 79, 81, 83],
    placeCrystal: (_i, t) => {
      // Ascending Right Vocal Wing x=780..1085, y=445 -> 150
      const angle = 0.25 - t * 1.68;
      const r = 335 - t * 120;
      return {
        x: Math.min(1085, 755 + r * Math.cos(angle)),
        y: Math.min(445, Math.max(150, 360 + r * Math.sin(angle))),
      };
    },
  });

  // 3 left-edge crimson/gold prisms behind left wing + 3 right-edge prisms behind right wing + 1 outer curved reflector
  const leftPrisms = buildPrismsBehindCrystals(
    'sil-lp',
    leftWing.mirror,
    leftWing.crystals,
    [1, 4, 7],
    86,
    { shape: ['equilateral', 'diamond', 'equilateral'], size: 62, angleOffset: 0.38 },
  );
  const rightPrisms = buildPrismsBehindCrystals(
    'sil-rp',
    rightWing.mirror,
    rightWing.crystals,
    [1, 5, 9],
    86,
    { shape: ['diamond', 'equilateral', 'diamond'], size: 62, angleOffset: 0.38 },
  );
  const outerCurved = buildOuterCurvedReflector(
    'sil-decor-arc',
    'Horizon Ember Arc',
    1135,
    375,
    0,
    165,
    0.76,
    false,
  );

  // --- Track 1 Bass (32 bars = 128 beats) ---
  const bassRaw: Array<[number, number, number, number]> = [
    // Bars 0-3 Intro swell
    [45, 0, 4, 0.78], [40, 4, 4, 0.76], [41, 8, 4, 0.78], [43, 12, 4, 0.78],
    // Bars 4-11 Verse 1
    [45, 16, 2, 0.9], [48, 18, 2, 0.86], [43, 20, 2, 0.9], [47, 22, 2, 0.86],
    [41, 24, 2, 0.9], [48, 26, 2, 0.86], [48, 28, 2, 0.9], [43, 30, 2, 0.86],
    [45, 32, 2, 0.92], [48, 34, 2, 0.88], [43, 36, 2, 0.92], [47, 38, 2, 0.88],
    [41, 40, 2, 0.92], [48, 42, 2, 0.88], [48, 44, 2, 0.92], [43, 46, 2, 0.88],
    // Bars 12-19 Chorus 1
    [41, 48, 2, 0.96], [48, 50, 2, 0.92], [43, 52, 2, 0.96], [50, 54, 2, 0.92],
    [45, 56, 2, 0.96], [40, 58, 2, 0.92], [48, 60, 2, 0.96], [43, 62, 2, 0.92],
    [41, 64, 2, 0.98], [48, 66, 2, 0.94], [43, 68, 2, 0.98], [50, 70, 2, 0.94],
    [45, 72, 2, 0.98], [40, 74, 2, 0.94], [45, 76, 4, 0.96],
    // Bars 20-27 Epic Climax Chorus 2
    [41, 80, 2, 1.0], [48, 82, 1, 0.95], [41, 83, 1, 0.94],
    [43, 84, 2, 1.0], [50, 86, 1, 0.95], [43, 87, 1, 0.94],
    [45, 88, 2, 1.0], [40, 90, 1, 0.95], [45, 91, 1, 0.94],
    [43, 92, 2, 1.0], [47, 94, 1, 0.95], [43, 95, 1, 0.94],
    [41, 96, 2, 1.02], [48, 98, 1, 0.96], [41, 99, 1, 0.95],
    [43, 100, 2, 1.02], [50, 102, 1, 0.96], [43, 103, 1, 0.95],
    [45, 104, 2, 1.0], [48, 106, 2, 0.96],
    [40, 108, 2, 0.98], [47, 110, 2, 0.94],
    // Bars 28-31 Quiet Outro
    [45, 112, 4, 0.84], [43, 116, 4, 0.82], [41, 120, 4, 0.8], [45, 124, 3.5, 0.78],
  ];

  // --- Track 2 Left Wing Glass (32 bars = 128 beats) ---
  const wingRaw: Array<[number, number, number, number]> = [];
  const pushQuarterArp = (bar: number, notes: [number, number, number, number], vel: number): void => {
    const b = bar * 4;
    for (let i = 0; i < 4; i++) wingRaw.push([notes[i], b + i, 1, vel]);
  };
  const pushEighthArp = (bar: number, notes: [number, number, number, number], vel: number): void => {
    const b = bar * 4;
    const seq = [notes[0], notes[1], notes[2], notes[3], notes[0], notes[2], notes[3], notes[1]];
    for (let i = 0; i < 8; i++) wingRaw.push([seq[i], b + i * 0.5, 0.5, i % 2 === 0 ? vel : vel * 0.92]);
  };

  // Bars 0-3 Intro: Am -> Em -> F -> G
  pushQuarterArp(0, [57, 60, 64, 60], 0.74);
  pushQuarterArp(1, [52, 59, 64, 59], 0.74);
  pushQuarterArp(2, [53, 57, 60, 64], 0.76);
  pushQuarterArp(3, [55, 59, 62, 67], 0.76);

  // Bars 4-11 Verse 1: Am -> G -> F -> C/G (x2)
  for (let rep = 0; rep < 2; rep++) {
    const base = 4 + rep * 4;
    pushQuarterArp(base, [57, 60, 64, 60], 0.82);
    pushQuarterArp(base + 1, [55, 59, 62, 67], 0.82);
    pushQuarterArp(base + 2, [53, 57, 60, 64], 0.82);
    pushQuarterArp(base + 3, [60, 64, 67, 59], 0.82);
  }

  // Bars 12-19 Chorus 1: F -> G -> Am -> C/G -> F -> G -> Am
  pushQuarterArp(12, [53, 57, 60, 64], 0.88);
  pushQuarterArp(13, [55, 59, 62, 67], 0.88);
  pushQuarterArp(14, [57, 60, 64, 67], 0.9);
  pushQuarterArp(15, [60, 64, 67, 62], 0.88);
  pushQuarterArp(16, [53, 57, 60, 64], 0.9);
  pushQuarterArp(17, [55, 59, 62, 67], 0.9);
  pushQuarterArp(18, [57, 60, 64, 67], 0.9);
  pushQuarterArp(19, [57, 60, 64, 60], 0.86);

  // Bars 20-27 Epic Climax Chorus 2: driving 8th-note left-wing glass arpeggios
  pushEighthArp(20, [53, 57, 60, 64], 0.92);
  pushEighthArp(21, [55, 59, 62, 67], 0.92);
  pushEighthArp(22, [57, 60, 64, 67], 0.94);
  pushEighthArp(23, [55, 59, 62, 67], 0.94);
  pushEighthArp(24, [53, 57, 60, 64], 0.96);
  pushEighthArp(25, [55, 59, 62, 67], 0.96);
  pushEighthArp(26, [57, 60, 64, 67], 0.94);
  pushEighthArp(27, [52, 59, 64, 67], 0.9);

  // Bars 28-31 Quiet Outro
  pushQuarterArp(28, [57, 60, 64, 60], 0.78);
  pushQuarterArp(29, [55, 59, 62, 59], 0.76);
  pushQuarterArp(30, [53, 57, 60, 57], 0.74);
  pushQuarterArp(31, [57, 60, 64, 60], 0.72);

  // --- Track 3 Right Vocal Wing (32 bars = 128 beats) ---
  const vocalRaw: Array<[number, number, number, number]> = [
    // Bars 2-3 Intro echoes
    [64, 8, 2, 0.78], [65, 10, 2, 0.78], [67, 12, 4, 0.8],
    // Bars 4-7 Verse 1a
    [69, 16, 1, 0.92], [72, 17, 1, 0.94], [76, 18, 1, 0.98], [74, 19, 1, 0.95],
    [71, 20, 0.5, 0.9], [72, 20.5, 0.5, 0.92], [74, 21, 1.5, 0.96], [79, 22.5, 1, 1.0], [71, 23.5, 0.5, 0.9],
    [69, 24, 1, 0.92], [71, 25, 1, 0.92], [69, 26, 0.5, 0.9], [74, 26.5, 1, 0.96], [69, 27.5, 0.5, 0.9],
    [72, 28, 3.5, 0.96],
    // Bars 8-11 Verse 1b
    [69, 32, 1, 0.92], [72, 33, 1, 0.94], [76, 34, 1, 0.98], [74, 35, 1, 0.95],
    [71, 36, 0.5, 0.9], [72, 36.5, 0.5, 0.92], [74, 37, 1, 0.96], [72, 38, 0.5, 0.92], [79, 38.5, 1, 1.0], [74, 39.5, 0.5, 0.92],
    [72, 40, 1, 0.94], [71, 41, 1, 0.92], [69, 42, 0.5, 0.9], [74, 42.5, 1, 0.96], [69, 43.5, 0.5, 0.9],
    [72, 44, 3.5, 0.96],
    // Bars 12-19 Chorus 1
    [69, 48, 0.5, 0.96], [76, 48.5, 1.5, 1.02], [76, 50, 1, 1.0], [74, 51, 1, 0.96],
    [72, 52, 1, 0.95], [71, 53, 1, 0.94], [69, 54, 1, 0.94], [72, 55, 1, 0.96],
    [69, 56, 0.5, 0.96], [76, 56.5, 1.5, 1.02], [76, 58, 1, 1.0], [79, 59, 1, 1.04],
    [76, 60, 1.5, 1.0], [74, 61.5, 1, 0.96], [72, 62.5, 1.5, 0.96],
    [69, 64, 0.5, 0.96], [76, 64.5, 1.5, 1.02], [76, 66, 1, 1.0], [79, 67, 1, 1.04],
    [81, 68, 1.5, 1.08], [79, 69.5, 1, 1.02], [76, 70.5, 1.5, 1.0],
    [74, 72, 1, 0.96], [76, 73, 1, 0.98], [72, 74, 1, 0.95], [71, 75, 1, 0.92],
    [69, 76, 3.5, 0.98],
    // Bars 20-27 Epic Climax Chorus 2
    [69, 80, 0.5, 0.98], [76, 80.5, 1.5, 1.04], [81, 82, 1, 1.08], [79, 83, 1, 1.04],
    [76, 84, 1.5, 1.02], [74, 85.5, 1, 0.98], [76, 86.5, 1.5, 1.0],
    [69, 88, 1, 0.98], [76, 89, 1, 1.02], [79, 90, 1, 1.04], [81, 91, 1, 1.08],
    [83, 92, 1.5, 1.1], [81, 93.5, 1, 1.06], [79, 94.5, 1.5, 1.04],
    [76, 96, 1.5, 1.02], [74, 97.5, 1, 0.98], [76, 98.5, 1.5, 1.0],
    [69, 100, 1, 0.98], [76, 101, 1, 1.02], [79, 102, 1, 1.04], [81, 103, 1, 1.08],
    [83, 104, 1.5, 1.1], [81, 105.5, 1, 1.06], [79, 106.5, 1, 1.02], [76, 107.5, 0.5, 0.98],
    [74, 108, 1, 0.96], [72, 109, 1, 0.94], [71, 110, 1, 0.92], [69, 111, 1, 0.94],
    // Bars 28-31 Quiet Outro
    [69, 112, 1, 0.88], [72, 113, 1, 0.88], [76, 114, 1, 0.9], [74, 115, 1, 0.88],
    [71, 116, 1, 0.86], [72, 117, 1, 0.86], [74, 118, 1, 0.88], [72, 119, 1, 0.86],
    [69, 120, 1.5, 0.86], [71, 121.5, 1.5, 0.84], [69, 123, 1, 0.82],
    [69, 124, 3.5, 0.84],
  ];

  return {
    id: 'song-silence',
    name: 'Call of Silence',
    description: 'Hiroyuki Sawano’s soaring anthem sculpted as twin ascending crimson-and-white optical wings.',
    category: 'song',
    visualTheme: 'ember',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'harmonic',
      rootMidi: 57,
      reverbMix: 0.6,
    },
    elements: [
      bass.emitter,
      leftWing.emitter,
      rightWing.emitter,
      bass.mirror,
      leftWing.mirror,
      rightWing.mirror,
      outerCurved,
      ...bass.crystals,
      ...leftWing.crystals,
      ...rightWing.crystals,
      ...leftPrisms,
      ...rightPrisms,
    ],
    score: {
      title: 'Call of Silence',
      composer: 'Hiroyuki Sawano',
      bpm: 74,
      loopBeats: 128,
      tracks: [
        {
          emitterId: bass.emitter.id,
          relayMirrorId: bass.mirror.id,
          gapBeats: 0.14,
          notes: mapNotes(bass.crystalMap, bassRaw),
        },
        {
          emitterId: leftWing.emitter.id,
          relayMirrorId: leftWing.mirror.id,
          gapBeats: 0.1,
          notes: mapNotes(leftWing.crystalMap, wingRaw),
        },
        {
          emitterId: rightWing.emitter.id,
          relayMirrorId: rightWing.mirror.id,
          gapBeats: 0.1,
          notes: mapNotes(rightWing.crystalMap, vocalRaw),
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
  createCallOfSilencePreset(),
];
