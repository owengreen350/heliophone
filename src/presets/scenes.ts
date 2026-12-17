import {
  BENCH_HEIGHT,
  BENCH_WIDTH,
  type ChopperElement,
  type CrystalElement,
  type CurvedMirrorElement,
  type ElementKind,
  type EmitterElement,
  type LensElement,
  type MirrorElement,
  type OpticalElement,
  type PrismElement,
  type SceneSettings,
  type SceneState,
  type SplitterElement,
} from '../types';
import { SONG_PRESETS } from './songs';

export { SONG_PRESETS };

function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${rand}`;
}

export function createDefaultElement(
  kind: ElementKind,
  x: number = BENCH_WIDTH / 2,
  y: number = BENCH_HEIGHT / 2,
): OpticalElement {
  const cx = Math.max(40, Math.min(BENCH_WIDTH - 40, x));
  const cy = Math.max(40, Math.min(BENCH_HEIGHT - 40, y));

  switch (kind) {
    case 'emitter': {
      const el: EmitterElement = {
        id: createId('emit'),
        kind: 'emitter',
        x: cx,
        y: cy,
        angle: 0,
        angularSpeed: 0,
        label: 'Emitter',
        spectrum: 'white',
        wavelength: 550,
        intensity: 1.0,
        spread: 0.03,
        rayCount: 3,
        beamWidth: 16,
        pulseHz: 0,
      };
      return el;
    }
    case 'prism': {
      const el: PrismElement = {
        id: createId('prism'),
        kind: 'prism',
        x: cx,
        y: cy,
        angle: 0,
        angularSpeed: 0,
        label: 'Prism',
        shape: 'equilateral',
        size: 92,
        refractiveIndex: 1.54,
        dispersion: 0.12,
      };
      return el;
    }
    case 'mirror': {
      const el: MirrorElement = {
        id: createId('mirror'),
        kind: 'mirror',
        x: cx,
        y: cy,
        angle: Math.PI / 4,
        angularSpeed: 0,
        label: 'Mirror',
        length: 140,
        doubleSided: true,
        reflectivity: 0.96,
      };
      return el;
    }
    case 'curved-mirror': {
      const el: CurvedMirrorElement = {
        id: createId('cmirror'),
        kind: 'curved-mirror',
        x: cx,
        y: cy,
        angle: Math.PI,
        angularSpeed: 0,
        label: 'Curved Mirror',
        radius: 150,
        arcSpan: 1.15,
        concave: true,
        reflectivity: 0.95,
      };
      return el;
    }
    case 'lens': {
      const el: LensElement = {
        id: createId('lens'),
        kind: 'lens',
        x: cx,
        y: cy,
        angle: 0,
        angularSpeed: 0,
        label: 'Lens',
        lensType: 'convex',
        height: 130,
        curvature: 0.45,
        refractiveIndex: 1.52,
        dispersion: 0.06,
      };
      return el;
    }
    case 'splitter': {
      const el: SplitterElement = {
        id: createId('split'),
        kind: 'splitter',
        x: cx,
        y: cy,
        angle: Math.PI / 4,
        angularSpeed: 0,
        label: 'Splitter',
        length: 120,
        ratio: 0.5,
      };
      return el;
    }
    case 'chopper': {
      const el: ChopperElement = {
        id: createId('chop'),
        kind: 'chopper',
        x: cx,
        y: cy,
        angle: 0,
        angularSpeed: 1.1,
        label: 'Chopper',
        radius: 58,
        slots: 4,
        dutyCycle: 0.5,
      };
      return el;
    }
    case 'crystal': {
      const el: CrystalElement = {
        id: createId('crys'),
        kind: 'crystal',
        x: cx,
        y: cy,
        angle: 0,
        angularSpeed: 0.2,
        label: 'Crystal',
        radius: 26,
        facets: 6,
        octave: 0,
        pitchOffset: 0,
        timbre: 'glass',
        absorb: false,
      };
      return el;
    }
  }
}

const DEFAULT_SETTINGS: SceneSettings = {
  scale: 'lydian',
  rootMidi: 60,
  reverbMix: 0.42,
  bloomStrength: 0.85,
  spectralBands: 7,
  maxBounces: 12,
};

export const PRESETS: SceneState[] = [
  {
    id: 'cathedral',
    name: 'Cathedral Prism',
    description: 'A central prism splits white light across rotating mirrors into a resonant crystal choir.',
    settings: {
      ...DEFAULT_SETTINGS,
      scale: 'lydian',
      rootMidi: 60,
      reverbMix: 0.52,
      bloomStrength: 0.9,
      spectralBands: 9,
      maxBounces: 14,
    },
    elements: [
      {
        id: 'cat-emit-1',
        kind: 'emitter',
        x: 120,
        y: 380,
        angle: 0,
        angularSpeed: 0.04,
        label: 'Sunbeam',
        spectrum: 'white',
        wavelength: 550,
        intensity: 1.15,
        spread: 0.02,
        rayCount: 3,
        beamWidth: 20,
        pulseHz: 0,
      },
      {
        id: 'cat-chop-1',
        kind: 'chopper',
        x: 245,
        y: 380,
        angle: 0.25,
        angularSpeed: 0.85,
        label: 'Rose Wheel',
        radius: 56,
        slots: 5,
        dutyCycle: 0.65,
      },
      {
        id: 'cat-prism-1',
        kind: 'prism',
        x: 410,
        y: 380,
        angle: 0.16,
        angularSpeed: 0.06,
        label: 'Cathedral Prism',
        shape: 'equilateral',
        size: 112,
        refractiveIndex: 1.44,
        dispersion: 0.16,
      },
      {
        id: 'cat-mirror-1',
        kind: 'mirror',
        x: 820,
        y: 190,
        angle: -0.35,
        angularSpeed: 0.12,
        label: 'North Mirror',
        length: 185,
        doubleSided: true,
        reflectivity: 0.96,
      },
      {
        id: 'cat-mirror-2',
        kind: 'mirror',
        x: 685,
        y: 555,
        angle: -0.38,
        angularSpeed: -0.09,
        label: 'South Mirror',
        length: 190,
        doubleSided: true,
        reflectivity: 0.96,
      },
      {
        id: 'cat-crys-1',
        kind: 'crystal',
        x: 930,
        y: 165,
        angle: 0,
        angularSpeed: 0.25,
        label: 'Ruby Bell',
        radius: 30,
        facets: 6,
        octave: 1,
        pitchOffset: 0,
        timbre: 'celesta',
        absorb: false,
      },
      {
        id: 'cat-crys-2',
        kind: 'crystal',
        x: 865,
        y: 350,
        angle: 0.3,
        angularSpeed: -0.2,
        label: 'Amber Glass',
        radius: 30,
        facets: 7,
        octave: 0,
        pitchOffset: 2,
        timbre: 'glass',
        absorb: false,
      },
      {
        id: 'cat-crys-3',
        kind: 'crystal',
        x: 960,
        y: 455,
        angle: 0.6,
        angularSpeed: 0.2,
        label: 'Emerald Bowl',
        radius: 30,
        facets: 8,
        octave: 0,
        pitchOffset: 4,
        timbre: 'bowl',
        absorb: false,
      },
      {
        id: 'cat-crys-4',
        kind: 'crystal',
        x: 890,
        y: 565,
        angle: 0.9,
        angularSpeed: -0.25,
        label: 'Sapphire Chime',
        radius: 30,
        facets: 6,
        octave: 1,
        pitchOffset: 6,
        timbre: 'glass',
        absorb: false,
      },
      {
        id: 'cat-crys-5',
        kind: 'crystal',
        x: 610,
        y: 170,
        angle: 0.2,
        angularSpeed: 0.15,
        label: 'Clerestory',
        radius: 28,
        facets: 5,
        octave: 1,
        pitchOffset: 4,
        timbre: 'celesta',
        absorb: false,
      },
    ],
  },
  {
    id: 'pendulum',
    name: 'Chromatic Pendulum',
    description: 'A rotating emitter sweeps twin curved mirrors and a central lens across singing crystals.',
    settings: {
      ...DEFAULT_SETTINGS,
      scale: 'pentatonic',
      rootMidi: 57,
      reverbMix: 0.48,
      bloomStrength: 0.85,
      spectralBands: 7,
      maxBounces: 12,
    },
    elements: [
      {
        id: 'pen-emit-1',
        kind: 'emitter',
        x: 160,
        y: 380,
        angle: 0,
        angularSpeed: 0.35,
        label: 'Pendulum Beam',
        spectrum: 'white',
        wavelength: 520,
        intensity: 1.15,
        spread: 0.04,
        rayCount: 4,
        beamWidth: 18,
        pulseHz: 0,
      },
      {
        id: 'pen-lens-1',
        kind: 'lens',
        x: 420,
        y: 380,
        angle: 0,
        angularSpeed: 0,
        label: 'Focal Lens',
        lensType: 'convex',
        height: 220,
        curvature: 0.45,
        refractiveIndex: 1.56,
        dispersion: 0.12,
      },
      {
        id: 'pen-cmirror-1',
        kind: 'curved-mirror',
        x: 960,
        y: 380,
        angle: Math.PI,
        angularSpeed: 0.12,
        label: 'Collector Arc',
        radius: 220,
        arcSpan: 1.5,
        concave: true,
        reflectivity: 0.96,
      },
      {
        id: 'pen-mirror-top',
        kind: 'mirror',
        x: 560,
        y: 130,
        angle: 0.18,
        angularSpeed: 0.08,
        label: 'Upper Reflector',
        length: 200,
        doubleSided: true,
        reflectivity: 0.95,
      },
      {
        id: 'pen-mirror-bot',
        kind: 'mirror',
        x: 560,
        y: 630,
        angle: -0.18,
        angularSpeed: -0.08,
        label: 'Lower Reflector',
        length: 200,
        doubleSided: true,
        reflectivity: 0.95,
      },
      {
        id: 'pen-crys-1',
        kind: 'crystal',
        x: 680,
        y: 260,
        angle: 0,
        angularSpeed: 0.2,
        label: 'Harmonic 1',
        radius: 28,
        facets: 6,
        octave: 0,
        pitchOffset: 0,
        timbre: 'bowl',
        absorb: false,
      },
      {
        id: 'pen-crys-2',
        kind: 'crystal',
        x: 720,
        y: 380,
        angle: 0.4,
        angularSpeed: -0.2,
        label: 'Harmonic 2',
        radius: 30,
        facets: 8,
        octave: 0,
        pitchOffset: 2,
        timbre: 'glass',
        absorb: false,
      },
      {
        id: 'pen-crys-3',
        kind: 'crystal',
        x: 680,
        y: 500,
        angle: 0.8,
        angularSpeed: 0.2,
        label: 'Harmonic 3',
        radius: 28,
        facets: 6,
        octave: 1,
        pitchOffset: 4,
        timbre: 'marimba',
        absorb: false,
      },
      {
        id: 'pen-crys-4',
        kind: 'crystal',
        x: 340,
        y: 220,
        angle: 0.2,
        angularSpeed: 0.15,
        label: 'Echo High',
        radius: 26,
        facets: 5,
        octave: 1,
        pitchOffset: 3,
        timbre: 'celesta',
        absorb: false,
      },
      {
        id: 'pen-crys-5',
        kind: 'crystal',
        x: 340,
        y: 540,
        angle: 0.5,
        angularSpeed: -0.15,
        label: 'Echo Low',
        radius: 26,
        facets: 5,
        octave: -1,
        pitchOffset: 1,
        timbre: 'bowl',
        absorb: false,
      },
    ],
  },
  {
    id: 'diamond',
    name: 'Diamond Cavern',
    description: 'A rotating diamond prism scatters spectral shards inside a ring of mirrors and crystals.',
    settings: {
      ...DEFAULT_SETTINGS,
      scale: 'hirajoshi',
      rootMidi: 62,
      reverbMix: 0.58,
      bloomStrength: 0.92,
      spectralBands: 8,
      maxBounces: 14,
    },
    elements: [
      {
        id: 'dia-emit-1',
        kind: 'emitter',
        x: 130,
        y: 250,
        angle: 0.24,
        angularSpeed: 0,
        label: 'Top Lance',
        spectrum: 'cool',
        wavelength: 470,
        intensity: 1.1,
        spread: 0.02,
        rayCount: 3,
        beamWidth: 16,
        pulseHz: 0,
      },
      {
        id: 'dia-emit-2',
        kind: 'emitter',
        x: 130,
        y: 510,
        angle: -0.24,
        angularSpeed: 0,
        label: 'Bottom Lance',
        spectrum: 'warm',
        wavelength: 610,
        intensity: 1.1,
        spread: 0.02,
        rayCount: 3,
        beamWidth: 16,
        pulseHz: 0,
      },
      {
        id: 'dia-prism-1',
        kind: 'prism',
        x: 560,
        y: 380,
        angle: 0.15,
        angularSpeed: 0.28,
        label: 'Diamond Core',
        shape: 'diamond',
        size: 108,
        refractiveIndex: 1.72,
        dispersion: 0.18,
      },
      {
        id: 'dia-mirror-1',
        kind: 'mirror',
        x: 860,
        y: 190,
        angle: -0.65,
        angularSpeed: 0.1,
        label: 'Facet Mirror NE',
        length: 160,
        doubleSided: true,
        reflectivity: 0.95,
      },
      {
        id: 'dia-mirror-2',
        kind: 'mirror',
        x: 860,
        y: 570,
        angle: 0.65,
        angularSpeed: -0.1,
        label: 'Facet Mirror SE',
        length: 160,
        doubleSided: true,
        reflectivity: 0.95,
      },
      {
        id: 'dia-crys-1',
        kind: 'crystal',
        x: 780,
        y: 380,
        angle: 0,
        angularSpeed: 0.3,
        label: 'Heart Quartz',
        radius: 30,
        facets: 8,
        octave: 0,
        pitchOffset: 0,
        timbre: 'glass',
        absorb: false,
      },
      {
        id: 'dia-crys-2',
        kind: 'crystal',
        x: 640,
        y: 160,
        angle: 0.2,
        angularSpeed: -0.2,
        label: 'North Stalactite',
        radius: 28,
        facets: 6,
        octave: 1,
        pitchOffset: 2,
        timbre: 'celesta',
        absorb: false,
      },
      {
        id: 'dia-crys-3',
        kind: 'crystal',
        x: 640,
        y: 600,
        angle: 0.5,
        angularSpeed: 0.2,
        label: 'South Stalagmite',
        radius: 28,
        facets: 6,
        octave: -1,
        pitchOffset: 3,
        timbre: 'bowl',
        absorb: false,
      },
      {
        id: 'dia-crys-4',
        kind: 'crystal',
        x: 980,
        y: 320,
        angle: 0.8,
        angularSpeed: -0.25,
        label: 'Cavern East A',
        radius: 26,
        facets: 6,
        octave: 1,
        pitchOffset: 4,
        timbre: 'glass',
        absorb: false,
      },
      {
        id: 'dia-crys-5',
        kind: 'crystal',
        x: 980,
        y: 440,
        angle: 1.1,
        angularSpeed: 0.25,
        label: 'Cavern East B',
        radius: 26,
        facets: 6,
        octave: 0,
        pitchOffset: 5,
        timbre: 'marimba',
        absorb: false,
      },
    ],
  },
  {
    id: 'galaxies',
    name: 'Twin Galaxies',
    description: 'Counter-rotating choppers and crossed beam splitters weave polyrhythmic crystal orbits.',
    settings: {
      ...DEFAULT_SETTINGS,
      scale: 'dorian',
      rootMidi: 58,
      reverbMix: 0.45,
      bloomStrength: 0.88,
      spectralBands: 7,
      maxBounces: 12,
    },
    elements: [
      {
        id: 'gal-emit-1',
        kind: 'emitter',
        x: 110,
        y: 230,
        angle: 0.08,
        angularSpeed: 0.06,
        label: 'Nebula Warm',
        spectrum: 'warm',
        wavelength: 600,
        intensity: 1.1,
        spread: 0.03,
        rayCount: 3,
        beamWidth: 16,
        pulseHz: 0,
      },
      {
        id: 'gal-emit-2',
        kind: 'emitter',
        x: 110,
        y: 530,
        angle: -0.08,
        angularSpeed: -0.06,
        label: 'Nebula Cool',
        spectrum: 'cool',
        wavelength: 465,
        intensity: 1.1,
        spread: 0.03,
        rayCount: 3,
        beamWidth: 16,
        pulseHz: 0,
      },
      {
        id: 'gal-chop-1',
        kind: 'chopper',
        x: 280,
        y: 245,
        angle: 0,
        angularSpeed: 1.4,
        label: 'Pulsar Alpha',
        radius: 58,
        slots: 4,
        dutyCycle: 0.58,
      },
      {
        id: 'gal-chop-2',
        kind: 'chopper',
        x: 280,
        y: 515,
        angle: 0.5,
        angularSpeed: -1.1,
        label: 'Pulsar Beta',
        radius: 58,
        slots: 5,
        dutyCycle: 0.58,
      },
      {
        id: 'gal-split-1',
        kind: 'splitter',
        x: 520,
        y: 265,
        angle: 0.72,
        angularSpeed: 0.12,
        label: 'Orbital Splitter A',
        length: 145,
        ratio: 0.5,
      },
      {
        id: 'gal-split-2',
        kind: 'splitter',
        x: 520,
        y: 495,
        angle: -0.72,
        angularSpeed: -0.12,
        label: 'Orbital Splitter B',
        length: 145,
        ratio: 0.5,
      },
      {
        id: 'gal-prism-1',
        kind: 'prism',
        x: 740,
        y: 380,
        angle: 0.3,
        angularSpeed: 0.22,
        label: 'Singularity Prism',
        shape: 'right',
        size: 96,
        refractiveIndex: 1.58,
        dispersion: 0.14,
      },
      {
        id: 'gal-crys-1',
        kind: 'crystal',
        x: 520,
        y: 380,
        angle: 0,
        angularSpeed: 0.35,
        label: 'Barycenter',
        radius: 28,
        facets: 6,
        octave: 0,
        pitchOffset: 0,
        timbre: 'bowl',
        absorb: false,
      },
      {
        id: 'gal-crys-2',
        kind: 'crystal',
        x: 920,
        y: 230,
        angle: 0.2,
        angularSpeed: 0.2,
        label: 'Vega',
        radius: 28,
        facets: 6,
        octave: 1,
        pitchOffset: 2,
        timbre: 'celesta',
        absorb: false,
      },
      {
        id: 'gal-crys-3',
        kind: 'crystal',
        x: 920,
        y: 530,
        angle: 0.4,
        angularSpeed: -0.2,
        label: 'Altair',
        radius: 28,
        facets: 6,
        octave: 0,
        pitchOffset: 4,
        timbre: 'marimba',
        absorb: false,
      },
      {
        id: 'gal-crys-4',
        kind: 'crystal',
        x: 760,
        y: 160,
        angle: 0.6,
        angularSpeed: 0.25,
        label: 'Cygnus',
        radius: 26,
        facets: 7,
        octave: 1,
        pitchOffset: 5,
        timbre: 'glass',
        absorb: false,
      },
      {
        id: 'gal-crys-5',
        kind: 'crystal',
        x: 760,
        y: 600,
        angle: 0.9,
        angularSpeed: -0.25,
        label: 'Orion',
        radius: 26,
        facets: 7,
        octave: -1,
        pitchOffset: 3,
        timbre: 'bowl',
        absorb: false,
      },
    ],
  },
  {
    id: 'waterfall',
    name: 'Prism Waterfall',
    description: 'Cascading beam splitters pour white light through prisms down a staircase of crystals.',
    settings: {
      ...DEFAULT_SETTINGS,
      scale: 'harmonic',
      rootMidi: 60,
      reverbMix: 0.5,
      bloomStrength: 0.9,
      spectralBands: 8,
      maxBounces: 13,
    },
    elements: [
      {
        id: 'wat-emit-1',
        kind: 'emitter',
        x: 150,
        y: 130,
        angle: 0,
        angularSpeed: 0,
        label: 'Headwaters',
        spectrum: 'white',
        wavelength: 550,
        intensity: 1.2,
        spread: 0.02,
        rayCount: 3,
        beamWidth: 18,
        pulseHz: 0,
      },
      {
        id: 'wat-chop-1',
        kind: 'chopper',
        x: 270,
        y: 130,
        angle: 0,
        angularSpeed: 0.95,
        label: 'Waterwheel',
        radius: 50,
        slots: 6,
        dutyCycle: 0.6,
      },
      {
        id: 'wat-split-1',
        kind: 'splitter',
        x: 410,
        y: 130,
        angle: Math.PI / 4,
        angularSpeed: 0.05,
        label: 'Upper Weir',
        length: 130,
        ratio: 0.5,
      },
      {
        id: 'wat-split-2',
        kind: 'splitter',
        x: 680,
        y: 130,
        angle: Math.PI / 4,
        angularSpeed: -0.05,
        label: 'East Weir',
        length: 130,
        ratio: 0.5,
      },
      {
        id: 'wat-prism-1',
        kind: 'prism',
        x: 410,
        y: 320,
        angle: 1.1,
        angularSpeed: 0.14,
        label: 'Cascade Prism A',
        shape: 'equilateral',
        size: 92,
        refractiveIndex: 1.56,
        dispersion: 0.15,
      },
      {
        id: 'wat-prism-2',
        kind: 'prism',
        x: 680,
        y: 360,
        angle: 0.9,
        angularSpeed: -0.12,
        label: 'Cascade Prism B',
        shape: 'equilateral',
        size: 92,
        refractiveIndex: 1.56,
        dispersion: 0.15,
      },
      {
        id: 'wat-mirror-1',
        kind: 'mirror',
        x: 960,
        y: 130,
        angle: Math.PI / 4,
        angularSpeed: 0.08,
        label: 'Cliff Mirror',
        length: 150,
        doubleSided: true,
        reflectivity: 0.96,
      },
      {
        id: 'wat-crys-1',
        kind: 'crystal',
        x: 410,
        y: 540,
        angle: 0,
        angularSpeed: 0.2,
        label: 'Pool 1',
        radius: 28,
        facets: 6,
        octave: -1,
        pitchOffset: 0,
        timbre: 'marimba',
        absorb: false,
      },
      {
        id: 'wat-crys-2',
        kind: 'crystal',
        x: 560,
        y: 580,
        angle: 0.3,
        angularSpeed: -0.2,
        label: 'Pool 2',
        radius: 28,
        facets: 6,
        octave: 0,
        pitchOffset: 2,
        timbre: 'bowl',
        absorb: false,
      },
      {
        id: 'wat-crys-3',
        kind: 'crystal',
        x: 700,
        y: 560,
        angle: 0.6,
        angularSpeed: 0.2,
        label: 'Pool 3',
        radius: 28,
        facets: 7,
        octave: 0,
        pitchOffset: 4,
        timbre: 'glass',
        absorb: false,
      },
      {
        id: 'wat-crys-4',
        kind: 'crystal',
        x: 960,
        y: 420,
        angle: 0.9,
        angularSpeed: -0.25,
        label: 'Mist Bell',
        radius: 28,
        facets: 8,
        octave: 1,
        pitchOffset: 5,
        timbre: 'celesta',
        absorb: false,
      },
      {
        id: 'wat-crys-5',
        kind: 'crystal',
        x: 960,
        y: 600,
        angle: 1.2,
        angularSpeed: 0.25,
        label: 'Basin Chime',
        radius: 28,
        facets: 6,
        octave: 1,
        pitchOffset: 7,
        timbre: 'glass',
        absorb: false,
      },
    ],
  },
  {
    id: 'studio',
    name: 'Empty Studio',
    description: 'A clean optical bench with a single white emitter and crystal—ready to sculpt your own instrument.',
    settings: {
      ...DEFAULT_SETTINGS,
      scale: 'lydian',
      rootMidi: 60,
      reverbMix: 0.38,
      bloomStrength: 0.85,
      spectralBands: 7,
      maxBounces: 12,
    },
    elements: [
      {
        id: 'stu-emit-1',
        kind: 'emitter',
        x: 220,
        y: 380,
        angle: 0,
        angularSpeed: 0,
        label: 'Studio Beam',
        spectrum: 'white',
        wavelength: 550,
        intensity: 1.0,
        spread: 0.02,
        rayCount: 3,
        beamWidth: 16,
        pulseHz: 0,
      },
      {
        id: 'stu-crys-1',
        kind: 'crystal',
        x: 860,
        y: 380,
        angle: 0,
        angularSpeed: 0.2,
        label: 'Center Crystal',
        radius: 28,
        facets: 6,
        octave: 0,
        pitchOffset: 0,
        timbre: 'glass',
        absorb: false,
      },
    ],
  },
];

export const ALL_SCENES: SceneState[] = [...SONG_PRESETS, ...PRESETS];

export function getPresetById(id: string): SceneState {
  const found =
    ALL_SCENES.find((p) => p.id === id) ??
    PRESETS.find((p) => p.id === 'cathedral') ??
    PRESETS[0];
  return structuredClone(found);
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const has1 = i + 1 < bytes.length;
    const has2 = i + 2 < bytes.length;
    const b1 = has1 ? bytes[i + 1] : 0;
    const b2 = has2 ? bytes[i + 2] : 0;
    out += B64_CHARS[b0 >> 2];
    out += B64_CHARS[((b0 & 0x03) << 4) | (b1 >> 4)];
    if (has1) out += B64_CHARS[((b1 & 0x0f) << 2) | (b2 >> 6)];
    if (has2) out += B64_CHARS[b2 & 0x3f];
  }
  return out;
}

function fromBase64Url(str: string): Uint8Array {
  const clean = str.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let ptr = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_CHARS.indexOf(clean[i]);
    const c1 = i + 1 < clean.length ? B64_CHARS.indexOf(clean[i + 1]) : -1;
    const c2 = i + 2 < clean.length ? B64_CHARS.indexOf(clean[i + 2]) : -1;
    const c3 = i + 3 < clean.length ? B64_CHARS.indexOf(clean[i + 3]) : -1;
    if (c0 < 0 || c1 < 0) throw new Error('Invalid base64url');
    out[ptr++] = (c0 << 2) | (c1 >> 4);
    if (c2 >= 0) {
      out[ptr++] = ((c1 & 0x0f) << 4) | (c2 >> 2);
      if (c3 >= 0) {
        out[ptr++] = ((c2 & 0x03) << 6) | c3;
      }
    }
  }
  return out.subarray(0, ptr);
}

export function encodeSceneToHash(scene: SceneState): string {
  const json = JSON.stringify(scene);
  const bytes = new TextEncoder().encode(json);
  return `#scene=${toBase64Url(bytes)}`;
}

export function decodeSceneFromHash(hash: string): SceneState | null {
  try {
    const raw = hash.trim();
    if (!raw) return null;
    const stripped = raw.replace(/^#/, '').replace(/^scene=/, '');
    if (!stripped) return null;
    const bytes = fromBase64Url(stripped);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<SceneState>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.id !== 'string' ||
      typeof parsed.name !== 'string' ||
      !Array.isArray(parsed.elements) ||
      !parsed.settings ||
      typeof parsed.settings !== 'object'
    ) {
      return null;
    }
    const result: SceneState = {
      id: parsed.id,
      name: parsed.name,
      description: typeof parsed.description === 'string' ? parsed.description : '',
      elements: parsed.elements,
      settings: {
        ...DEFAULT_SETTINGS,
        ...parsed.settings,
      },
    };
    if (parsed.category === 'song' || parsed.category === 'sandbox') {
      result.category = parsed.category;
    }
    if (typeof parsed.visualTheme === 'string') {
      result.visualTheme = parsed.visualTheme;
    }
    if (
      parsed.score &&
      typeof parsed.score === 'object' &&
      typeof parsed.score.title === 'string' &&
      typeof parsed.score.bpm === 'number' &&
      typeof parsed.score.loopBeats === 'number' &&
      Array.isArray(parsed.score.tracks)
    ) {
      result.score = parsed.score;
    }
    return result;
  } catch {
    return null;
  }
}
