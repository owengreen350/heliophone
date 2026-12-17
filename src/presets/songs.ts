import type {
  ChopperElement,
  CrystalElement,
  CrystalTimbre,
  CurvedMirrorElement,
  EmitterElement,
  LensElement,
  MirrorElement,
  PrismElement,
  SceneSettings,
  SceneState,
  ScoreNote,
  SplitterElement,
} from '../types';
import { LAWRENCE_SCORE_DATA, type RawScoreNote } from './scores/lawrenceData';
import { SILENCE_SCORE_DATA } from './scores/silenceData';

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

  // Signature functional centerpiece (coherence: 0): Rose-Window Nave Optics in open center-left nave
  const naveEmitter: EmitterElement = {
    id: 'can-sym-emit',
    kind: 'emitter',
    x: 390,
    y: 465,
    angle: 0,
    angularSpeed: 0,
    label: 'Rose Nave Beam',
    spectrum: 'white',
    wavelength: 550,
    intensity: 0.72,
    coherence: 0,
    spread: 0,
    rayCount: 2,
    beamWidth: 16,
    pulseHz: 0,
  };
  const naveChopper: ChopperElement = {
    id: 'can-sym-chop',
    kind: 'chopper',
    x: 448,
    y: 465,
    angle: 0.2,
    angularSpeed: 0.45,
    label: 'Rose Wheel',
    radius: 30,
    slots: 6,
    dutyCycle: 0.55,
  };
  const naveLens: LensElement = {
    id: 'can-sym-lens',
    kind: 'lens',
    x: 505,
    y: 465,
    angle: 0,
    angularSpeed: 0,
    label: 'Nave Focusing Lens',
    lensType: 'convex',
    height: 64,
    curvature: 0.4,
    refractiveIndex: 1.46,
    dispersion: 0.14,
  };
  const naveSplitter: SplitterElement = {
    id: 'can-sym-split',
    kind: 'splitter',
    x: 562,
    y: 465,
    angle: Math.PI / 4,
    angularSpeed: 0,
    label: 'Chancel Splitter',
    length: 62,
    ratio: 0.5,
  };
  const naveConcave: CurvedMirrorElement = {
    id: 'can-sym-arc',
    kind: 'curved-mirror',
    x: 562,
    y: 525,
    angle: -Math.PI / 2 - 0.35,
    angularSpeed: 0,
    label: 'Crypt Caustic Mirror',
    radius: 68,
    arcSpan: 0.88,
    concave: true,
    reflectivity: 0.88,
  };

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
      naveEmitter,
      bass.mirror,
      harm.mirror,
      lead.mirror,
      naveChopper,
      naveLens,
      naveSplitter,
      naveConcave,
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

  // Signature functional centerpiece (coherence: 0): Moonlit Pond Lens & Splitter in open upper-left sky
  const pondEmitter: EmitterElement = {
    id: 'jas-sym-emit',
    kind: 'emitter',
    x: 135,
    y: 205,
    angle: 0,
    angularSpeed: 0,
    label: 'Moonbeam Ripple Source',
    spectrum: 'cool',
    wavelength: 490,
    intensity: 0.74,
    coherence: 0,
    spread: 0,
    rayCount: 2,
    beamWidth: 18,
    pulseHz: 0,
  };
  const pondLens: LensElement = {
    id: 'jas-sym-lens',
    kind: 'lens',
    x: 215,
    y: 205,
    angle: 0,
    angularSpeed: 0,
    label: 'Dewdrop Lens',
    lensType: 'convex',
    height: 66,
    curvature: 0.42,
    refractiveIndex: 1.46,
    dispersion: 0.16,
  };
  const pondSplitter: SplitterElement = {
    id: 'jas-sym-split',
    kind: 'splitter',
    x: 295,
    y: 205,
    angle: -Math.PI / 4,
    angularSpeed: 0,
    label: 'Pond Surface Splitter',
    length: 62,
    ratio: 0.5,
  };
  const pondPrism: PrismElement = {
    id: 'jas-sym-prism',
    kind: 'prism',
    x: 370,
    y: 205,
    angle: -0.35,
    angularSpeed: 0,
    label: 'Jade Water Prism',
    shape: 'equilateral',
    size: 52,
    refractiveIndex: 1.46,
    dispersion: 0.18,
  };
  const pondConcave: CurvedMirrorElement = {
    id: 'jas-sym-arc',
    kind: 'curved-mirror',
    x: 295,
    y: 125,
    angle: Math.PI / 2 - 0.3,
    angularSpeed: 0,
    label: 'Lotus Halo Reflector',
    radius: 68,
    arcSpan: 0.9,
    concave: true,
    reflectivity: 0.88,
  };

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
      pondEmitter,
      accomp.mirror,
      melody.mirror,
      pondLens,
      pondSplitter,
      pondPrism,
      pondConcave,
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

  // Signature functional centerpiece (coherence: 0): Clockwork Escapement Train along open bottom floor
  const clockEmitter: EmitterElement = {
    id: 'eli-sym-emit',
    kind: 'emitter',
    x: 565,
    y: 660,
    angle: 0,
    angularSpeed: 0,
    label: 'Mainspring Beam',
    spectrum: 'warm',
    wavelength: 585,
    intensity: 0.72,
    coherence: 0,
    spread: 0,
    rayCount: 2,
    beamWidth: 16,
    pulseHz: 0,
  };
  const clockChopper: ChopperElement = {
    id: 'eli-sym-chop',
    kind: 'chopper',
    x: 635,
    y: 660,
    angle: 0,
    angularSpeed: 0.72,
    label: 'Balance Wheel',
    radius: 34,
    slots: 6,
    dutyCycle: 0.55,
  };
  const clockLens: LensElement = {
    id: 'eli-sym-lens',
    kind: 'lens',
    x: 705,
    y: 660,
    angle: 0,
    angularSpeed: 0,
    label: 'Horology Lens',
    lensType: 'convex',
    height: 62,
    curvature: 0.42,
    refractiveIndex: 1.46,
    dispersion: 0.14,
  };
  const clockSplitter: SplitterElement = {
    id: 'eli-sym-split',
    kind: 'splitter',
    x: 775,
    y: 660,
    angle: Math.PI / 4,
    angularSpeed: 0,
    label: 'Escapement Splitter',
    length: 58,
    ratio: 0.5,
  };
  const clockConcave: CurvedMirrorElement = {
    id: 'eli-sym-arc',
    kind: 'curved-mirror',
    x: 845,
    y: 660,
    angle: Math.PI + 0.35,
    angularSpeed: 0,
    label: 'Brass Pendulum Dish',
    radius: 66,
    arcSpan: 0.88,
    concave: true,
    reflectivity: 0.88,
  };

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
      clockEmitter,
      lh.mirror,
      mel.mirror,
      clockChopper,
      clockLens,
      clockSplitter,
      clockConcave,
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

  // Signature functional centerpiece (coherence: 0): Lunar Telescope rising cleanly in open center-top bay
  const lunarEmitter: EmitterElement = {
    id: 'moo-sym-emit',
    kind: 'emitter',
    x: 615,
    y: 280,
    angle: -Math.PI / 2,
    angularSpeed: 0,
    label: 'Starlight Telescope Beam',
    spectrum: 'cool',
    wavelength: 475,
    intensity: 0.72,
    coherence: 0,
    spread: 0,
    rayCount: 2,
    beamWidth: 16,
    pulseHz: 0,
  };
  const lunarLens: LensElement = {
    id: 'moo-sym-lens',
    kind: 'lens',
    x: 615,
    y: 215,
    angle: -Math.PI / 2,
    angularSpeed: 0,
    label: 'Telescope Objective',
    lensType: 'concave',
    height: 62,
    curvature: 0.34,
    refractiveIndex: 1.46,
    dispersion: 0.14,
  };
  const lunarSplitter: SplitterElement = {
    id: 'moo-sym-split',
    kind: 'splitter',
    x: 615,
    y: 150,
    angle: -Math.PI / 4,
    angularSpeed: 0,
    label: 'Starlight Splitter',
    length: 58,
    ratio: 0.5,
  };
  const lunarConcave: CurvedMirrorElement = {
    id: 'moo-sym-arc',
    kind: 'curved-mirror',
    x: 690,
    y: 150,
    angle: Math.PI - 0.35,
    angularSpeed: 0,
    label: 'Lunar Primary Mirror',
    radius: 66,
    arcSpan: 0.88,
    concave: true,
    reflectivity: 0.88,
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
      lunarEmitter,
      bass.mirror,
      arp.mirror,
      mel.mirror,
      lunarLens,
      lunarSplitter,
      lunarConcave,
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

  // Signature functional centerpiece (coherence: 0): Calder Pendulum Optical Mobile along lower-left floor
  const calderEmitter: EmitterElement = {
    id: 'gym-sym-emit',
    kind: 'emitter',
    x: 190,
    y: 660,
    angle: 0,
    angularSpeed: 0,
    label: 'Salon Candle Beam',
    spectrum: 'warm',
    wavelength: 600,
    intensity: 0.72,
    coherence: 0,
    spread: 0,
    rayCount: 2,
    beamWidth: 16,
    pulseHz: 0,
  };
  const calderChopper: ChopperElement = {
    id: 'gym-sym-chop',
    kind: 'chopper',
    x: 260,
    y: 660,
    angle: 0.1,
    angularSpeed: 0.42,
    label: 'Mobile Escapement',
    radius: 32,
    slots: 5,
    dutyCycle: 0.55,
  };
  const calderLens: LensElement = {
    id: 'gym-sym-lens',
    kind: 'lens',
    x: 330,
    y: 660,
    angle: 0,
    angularSpeed: 0,
    label: 'Salon Glass Lens',
    lensType: 'convex',
    height: 62,
    curvature: 0.42,
    refractiveIndex: 1.46,
    dispersion: 0.15,
  };
  const calderSplitter: SplitterElement = {
    id: 'gym-sym-split',
    kind: 'splitter',
    x: 400,
    y: 660,
    angle: Math.PI / 4,
    angularSpeed: 0,
    label: 'Mobile Splitter',
    length: 58,
    ratio: 0.5,
  };
  const calderPrism: PrismElement = {
    id: 'gym-sym-prism',
    kind: 'prism',
    x: 475,
    y: 660,
    angle: 0.35,
    angularSpeed: 0,
    label: 'Salon Amber Prism',
    shape: 'diamond',
    size: 50,
    refractiveIndex: 1.46,
    dispersion: 0.18,
  };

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
      calderEmitter,
      bass.mirror,
      chord.mirror,
      mel.mirror,
      calderChopper,
      calderLens,
      calderSplitter,
      calderPrism,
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
// 6. Merry Christmas, Mr. Lawrence — Verbatim Db Major / Bb Minor (96 BPM, 468 beats)
//    "Four-Walled Polar Observatory & Horizontal Snow-Star Engine"
// ---------------------------------------------------------------------------
function createLawrencePreset(): SceneState {
  const [leadData, harmData, midData, bassData] = [
    LAWRENCE_SCORE_DATA.tracks[0],
    LAWRENCE_SCORE_DATA.tracks[1],
    LAWRENCE_SCORE_DATA.tracks[2],
    LAWRENCE_SCORE_DATA.tracks[3],
  ];

  // Top Sky: Horizontal Aurora Keyboard (Track 1 Lead, celesta, 12 crystals)
  const lead = buildRelayTrack({
    idPrefix: 'law-l',
    emitterId: 'law-emit-lead',
    emitterLabel: 'Aurora Sky Emitter',
    mirrorId: 'law-mir-lead',
    mirrorLabel: 'Upper Aurora Gimbal',
    emitterPos: { x: 110, y: 275 },
    mirrorPos: { x: 585, y: 275 },
    mirrorLength: 72,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.2,
    timbre: 'celesta',
    crystalRadius: 16,
    midis: leadData.midis,
    placeCrystal: (_i, t) => ({
      x: 165 + t * 870,
      y: 202 - 26 * 4 * t * (1 - t),
    }),
  });

  // Left Wall: Vertical Hanging Icicle Column (Track 2 Harmony, glass, 8 crystals)
  const harm = buildRelayTrack({
    idPrefix: 'law-h',
    emitterId: 'law-emit-harm',
    emitterLabel: 'Icicle Column Emitter',
    mirrorId: 'law-mir-harm',
    mirrorLabel: 'Mid-Left Icicle Gimbal',
    emitterPos: { x: 315, y: 585 },
    mirrorPos: { x: 315, y: 425 },
    mirrorLength: 68,
    spectrum: 'cool',
    wavelength: 485,
    intensity: 1.08,
    timbre: 'glass',
    crystalRadius: 16,
    midis: harmData.midis,
    placeCrystal: (_i, t) => ({
      x: 122 + Math.sin(t * Math.PI) * 26,
      y: 310 + t * 290,
    }),
  });

  // Right Wall: Vertical Frost-Chime Waterfall (Track 3 Mid-Chord, glass, 8 crystals)
  const mid = buildRelayTrack({
    idPrefix: 'law-m',
    emitterId: 'law-emit-mid',
    emitterLabel: 'Frost Waterfall Emitter',
    mirrorId: 'law-mir-mid',
    mirrorLabel: 'Mid-Right Frost Gimbal',
    emitterPos: { x: 885, y: 585 },
    mirrorPos: { x: 885, y: 415 },
    mirrorLength: 68,
    spectrum: 'cool',
    wavelength: 515,
    intensity: 1.06,
    timbre: 'glass',
    crystalRadius: 16,
    midis: midData.midis,
    placeCrystal: (_i, t) => ({
      x: 1072 - Math.sin(t * Math.PI) * 38,
      y: 265 + t * 305,
    }),
  });

  // Bottom Floor: Horizontal Glacier Bass Organ (Track 4 Bass, bowl, 10 crystals)
  const bass = buildRelayTrack({
    idPrefix: 'law-b',
    emitterId: 'law-emit-bass',
    emitterLabel: 'Glacier Bass Emitter',
    mirrorId: 'law-mir-bass',
    mirrorLabel: 'Lower Glacier Gimbal',
    emitterPos: { x: 430, y: 505 },
    mirrorPos: { x: 600, y: 505 },
    mirrorLength: 68,
    spectrum: 'monochrome',
    wavelength: 605,
    intensity: 1.12,
    timbre: 'bowl',
    crystalRadius: 16,
    midis: bassData.midis,
    placeCrystal: (_i, t) => ({
      x: 245 + t * 700,
      y: 635,
    }),
  });

  // Outer dispersion prisms behind Top Sky, Left Wall, and Right Wall (angled strictly outward, zero sideways reflection)
  const topPrisms = buildPrismsBehindCrystals(
    'law-tp',
    lead.mirror,
    lead.crystals,
    [3, 5, 8],
    88,
    { shape: 'equilateral', size: 48, angleOffset: -0.55, refractiveIndex: 1.42 },
  );
  const leftPrisms = buildPrismsBehindCrystals(
    'law-lp',
    harm.mirror,
    harm.crystals,
    [2, 5],
    78,
    { shape: 'equilateral', size: 48, angleOffset: -0.38, refractiveIndex: 1.42 },
  );
  const rightPrisms = buildPrismsBehindCrystals(
    'law-rp',
    mid.mirror,
    mid.crystals,
    [2, 5],
    78,
    { shape: 'equilateral', size: 48, angleOffset: 0.58, refractiveIndex: 1.42 },
  );

  // Central Horizontal Snow-Star Optical Engine (coherence: 0 — puts all 8 kinds to work!)
  const snowEmitter: EmitterElement = {
    id: 'law-sym-emit',
    kind: 'emitter',
    x: 425,
    y: 388,
    angle: 0,
    angularSpeed: 0,
    label: 'Snow-Star Core Beam',
    spectrum: 'white',
    wavelength: 550,
    intensity: 0.66,
    coherence: 0,
    spread: 0,
    rayCount: 2,
    beamWidth: 22,
    pulseHz: 0,
  };
  const snowChopper: ChopperElement = {
    id: 'law-sym-chop',
    kind: 'chopper',
    x: 492,
    y: 388,
    angle: 0,
    angularSpeed: 0.84,
    label: 'Polar Chopper Wheel',
    radius: 42,
    slots: 6,
    dutyCycle: 0.52,
  };
  const snowLens: LensElement = {
    id: 'law-sym-lens',
    kind: 'lens',
    x: 562,
    y: 388,
    angle: 0,
    angularSpeed: 0,
    label: 'Snow-Star Focusing Lens',
    lensType: 'convex',
    height: 92,
    curvature: 0.42,
    refractiveIndex: 1.46,
    dispersion: 0.16,
  };
  const snowSplitter: SplitterElement = {
    id: 'law-sym-split',
    kind: 'splitter',
    x: 638,
    y: 388,
    angle: -Math.PI / 4,
    angularSpeed: 0,
    label: 'Snow-Star 50/50 Splitter',
    length: 82,
    ratio: 0.5,
  };
  const snowPrism: PrismElement = {
    id: 'law-sym-prism',
    kind: 'prism',
    x: 718,
    y: 388,
    angle: -0.22,
    angularSpeed: 0,
    label: 'Ice-Rainbow Right Prism',
    shape: 'right',
    size: 52,
    refractiveIndex: 1.44,
    dispersion: 0.2,
  };
  const snowCurvedMirror: CurvedMirrorElement = {
    id: 'law-sym-arc',
    kind: 'curved-mirror',
    x: 638,
    y: 326,
    angle: Math.PI / 2 + 0.54,
    angularSpeed: 0,
    label: 'Caustic Snow-Star Dish',
    radius: 68,
    arcSpan: 0.9,
    concave: true,
    reflectivity: 0.88,
  };

  return {
    id: 'song-lawrence',
    name: 'Merry Christmas, Mr. Lawrence',
    description: 'Four-walled Polar Observatory framing a central Horizontal Snow-Star Engine across all 8 optical instruments (~4:52).',
    category: 'song',
    visualTheme: 'winter',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'pentatonic',
      rootMidi: 61,
      reverbMix: 0.56,
    },
    elements: [
      bass.emitter,
      mid.emitter,
      harm.emitter,
      lead.emitter,
      snowEmitter,
      bass.mirror,
      mid.mirror,
      harm.mirror,
      lead.mirror,
      snowChopper,
      snowLens,
      snowSplitter,
      snowPrism,
      snowCurvedMirror,
      ...bass.crystals,
      ...mid.crystals,
      ...harm.crystals,
      ...lead.crystals,
      ...topPrisms,
      ...leftPrisms,
      ...rightPrisms,
    ],
    score: {
      title: 'Merry Christmas, Mr. Lawrence',
      composer: 'Ryuichi Sakamoto',
      bpm: LAWRENCE_SCORE_DATA.bpm,
      loopBeats: LAWRENCE_SCORE_DATA.loopBeats,
      tracks: [
        {
          emitterId: bass.emitter.id,
          relayMirrorId: bass.mirror.id,
          gapBeats: 0.12,
          notes: mapNotes(bass.crystalMap, bassData.notes as RawScoreNote[]),
        },
        {
          emitterId: mid.emitter.id,
          relayMirrorId: mid.mirror.id,
          gapBeats: 0.1,
          notes: mapNotes(mid.crystalMap, midData.notes as RawScoreNote[]),
        },
        {
          emitterId: harm.emitter.id,
          relayMirrorId: harm.mirror.id,
          gapBeats: 0.1,
          notes: mapNotes(harm.crystalMap, harmData.notes as RawScoreNote[]),
        },
        {
          emitterId: lead.emitter.id,
          relayMirrorId: lead.mirror.id,
          gapBeats: 0.1,
          notes: mapNotes(lead.crystalMap, leadData.notes as RawScoreNote[]),
        },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// 7. Call of Silence — Verbatim F# Minor / D Major (66 BPM, 138 beats, ~2:05)
//    "Diagonal Phoenix Wings & Rising Solar Crucible"
// ---------------------------------------------------------------------------
function createCallOfSilencePreset(): SceneState {
  const [leadData, harmData, midData, bassData] = [
    SILENCE_SCORE_DATA.tracks[0],
    SILENCE_SCORE_DATA.tracks[1],
    SILENCE_SCORE_DATA.tracks[2],
    SILENCE_SCORE_DATA.tracks[3],
  ];

  // Upper-Right: Soaring Vocal Phoenix Wing (Track 1 Lead, celesta, 14 crystals)
  const lead = buildRelayTrack({
    idPrefix: 'sil-v',
    emitterId: 'sil-emit-lead',
    emitterLabel: 'Phoenix Wing Emitter',
    mirrorId: 'sil-mir-lead',
    mirrorLabel: 'Upper-Right Wing Gimbal',
    emitterPos: { x: 660, y: 485 },
    mirrorPos: { x: 770, y: 395 },
    mirrorLength: 72,
    spectrum: 'white',
    wavelength: 550,
    intensity: 1.2,
    timbre: 'celesta',
    crystalRadius: 14,
    midis: leadData.midis,
    placeCrystal: (_i, t) => ({
      x: 635 + t * 450,
      y: 252 - t * 124 - Math.sin(t * Math.PI) * 30,
    }),
  });

  // Upper-Left: Counter-Sweeping Ember Plume (Track 2 Harmony, glass, 14 crystals)
  const harm = buildRelayTrack({
    idPrefix: 'sil-h',
    emitterId: 'sil-emit-harm',
    emitterLabel: 'Ember Plume Emitter',
    mirrorId: 'sil-mir-harm',
    mirrorLabel: 'Left-Upper Plume Gimbal',
    emitterPos: { x: 435, y: 455 },
    mirrorPos: { x: 350, y: 360 },
    mirrorLength: 70,
    spectrum: 'cool',
    wavelength: 490,
    intensity: 1.08,
    timbre: 'glass',
    crystalRadius: 14,
    midis: harmData.midis,
    placeCrystal: (_i, t) => ({
      x: 115 + t * 380 - Math.sin(t * Math.PI) * 26,
      y: 305 - t * 140 - Math.sin(t * Math.PI) * 40,
    }),
  });

  // Lower-Left: Steep Descending Ember Staircase (Track 3 Mid-Arpeggio, marimba, 11 crystals)
  const mid = buildRelayTrack({
    idPrefix: 'sil-m',
    emitterId: 'sil-emit-mid',
    emitterLabel: 'Ember Staircase Emitter',
    mirrorId: 'sil-mir-mid',
    mirrorLabel: 'Lower-Left Staircase Gimbal',
    emitterPos: { x: 460, y: 555 },
    mirrorPos: { x: 355, y: 465 },
    mirrorLength: 68,
    spectrum: 'warm',
    wavelength: 580,
    intensity: 1.06,
    timbre: 'marimba',
    crystalRadius: 14,
    midis: midData.midis,
    placeCrystal: (_i, t) => ({
      x: 108 + t * 307 - Math.sin(t * Math.PI) * 46,
      y: 415 + t * 213 + Math.sin(t * Math.PI) * 42,
    }),
  });

  // Lower-Right: Broad Volcanic Bass Ridge (Track 4 Bass, bowl, 12 crystals)
  const bass = buildRelayTrack({
    idPrefix: 'sil-b',
    emitterId: 'sil-emit-bass',
    emitterLabel: 'Volcanic Ridge Emitter',
    mirrorId: 'sil-mir-bass',
    mirrorLabel: 'Lower-Right Ridge Gimbal',
    emitterPos: { x: 680, y: 525 },
    mirrorPos: { x: 800, y: 460 },
    mirrorLength: 68,
    spectrum: 'warm',
    wavelength: 616,
    intensity: 1.14,
    timbre: 'bowl',
    crystalRadius: 14,
    midis: bassData.midis,
    placeCrystal: (_i, t) => ({
      x: 655 + t * 430 + Math.sin(t * Math.PI) * 48,
      y: 628 - t * 223 + Math.sin(t * Math.PI) * 44,
    }),
  });

  // 5 outer sunset prisms behind both ascending wings (angled strictly outward, zero sideways reflection)
  const rightPrisms = buildPrismsBehindCrystals(
    'sil-rp',
    lead.mirror,
    lead.crystals,
    [2, 6, 11],
    84,
    { shape: 'equilateral', size: 48, angleOffset: -0.58, refractiveIndex: 1.42 },
  );
  const leftPrisms = buildPrismsBehindCrystals(
    'sil-lp',
    harm.mirror,
    harm.crystals,
    [3, 9],
    84,
    { shape: 'equilateral', size: 48, angleOffset: 0.58, refractiveIndex: 1.42 },
  );

  // Vertical Solar Crucible (coherence: 0 — bottom-to-top optical spine using all 8 kinds!)
  const solarEmitter: EmitterElement = {
    id: 'sil-sym-emit',
    kind: 'emitter',
    x: 545,
    y: 635,
    angle: -Math.PI / 2,
    angularSpeed: 0,
    label: 'Solar Crucible Core',
    spectrum: 'warm',
    wavelength: 590,
    intensity: 0.66,
    coherence: 0,
    spread: 0,
    rayCount: 2,
    beamWidth: 22,
    pulseHz: 0,
  };
  const solarChopper: ChopperElement = {
    id: 'sil-sym-chop',
    kind: 'chopper',
    x: 545,
    y: 568,
    angle: 0,
    angularSpeed: 0.69,
    label: 'Crucible Chopper Wheel',
    radius: 40,
    slots: 5,
    dutyCycle: 0.52,
  };
  const solarConcaveLens: LensElement = {
    id: 'sil-sym-lens-div',
    kind: 'lens',
    x: 545,
    y: 498,
    angle: -Math.PI / 2,
    angularSpeed: 0,
    label: 'Sunrise Diverging Lens',
    lensType: 'concave',
    height: 84,
    curvature: 0.34,
    refractiveIndex: 1.46,
    dispersion: 0.16,
  };
  const solarSplitter: SplitterElement = {
    id: 'sil-sym-split',
    kind: 'splitter',
    x: 545,
    y: 425,
    angle: -Math.PI / 4,
    angularSpeed: 0,
    label: 'Crucible 50/50 Splitter',
    length: 80,
    ratio: 0.5,
  };
  const solarConvexLens: LensElement = {
    id: 'sil-sym-lens-foc',
    kind: 'lens',
    x: 545,
    y: 358,
    angle: -Math.PI / 2,
    angularSpeed: 0,
    label: 'Crucible Focusing Lens',
    lensType: 'convex',
    height: 78,
    curvature: 0.44,
    refractiveIndex: 1.46,
    dispersion: 0.16,
  };
  const solarPrism: PrismElement = {
    id: 'sil-sym-prism',
    kind: 'prism',
    x: 604,
    y: 425,
    angle: 0.22,
    angularSpeed: 0,
    label: 'Sunset Crucible Diamond',
    shape: 'diamond',
    size: 46,
    refractiveIndex: 1.42,
    dispersion: 0.2,
  };
  const solarCurvedMirror: CurvedMirrorElement = {
    id: 'sil-sym-arc',
    kind: 'curved-mirror',
    x: 672,
    y: 416,
    angle: Math.PI + 0.45,
    angularSpeed: 0,
    label: 'Sunset Caustic Dish',
    radius: 68,
    arcSpan: 0.95,
    concave: true,
    reflectivity: 0.88,
  };

  return {
    id: 'song-silence',
    name: 'Call of Silence',
    description: 'Diagonal Phoenix Wings framing a rising Vertical Solar Crucible across all 8 optical instruments (~2:05).',
    category: 'song',
    visualTheme: 'ember',
    settings: {
      ...BASE_SONG_SETTINGS,
      scale: 'harmonic',
      rootMidi: 54,
      reverbMix: 0.6,
    },
    elements: [
      bass.emitter,
      mid.emitter,
      harm.emitter,
      lead.emitter,
      solarEmitter,
      bass.mirror,
      mid.mirror,
      harm.mirror,
      lead.mirror,
      solarChopper,
      solarConcaveLens,
      solarSplitter,
      solarConvexLens,
      solarPrism,
      solarCurvedMirror,
      ...bass.crystals,
      ...mid.crystals,
      ...harm.crystals,
      ...lead.crystals,
      ...rightPrisms,
      ...leftPrisms,
    ],
    score: {
      title: 'Call of Silence',
      composer: 'Hiroyuki Sawano',
      bpm: SILENCE_SCORE_DATA.bpm,
      loopBeats: SILENCE_SCORE_DATA.loopBeats,
      tracks: [
        {
          emitterId: bass.emitter.id,
          relayMirrorId: bass.mirror.id,
          gapBeats: 0.12,
          notes: mapNotes(bass.crystalMap, bassData.notes as RawScoreNote[]),
        },
        {
          emitterId: mid.emitter.id,
          relayMirrorId: mid.mirror.id,
          gapBeats: 0.1,
          notes: mapNotes(mid.crystalMap, midData.notes as RawScoreNote[]),
        },
        {
          emitterId: harm.emitter.id,
          relayMirrorId: harm.mirror.id,
          gapBeats: 0.1,
          notes: mapNotes(harm.crystalMap, harmData.notes as RawScoreNote[]),
        },
        {
          emitterId: lead.emitter.id,
          relayMirrorId: lead.mirror.id,
          gapBeats: 0.1,
          notes: mapNotes(lead.crystalMap, leadData.notes as RawScoreNote[]),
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
