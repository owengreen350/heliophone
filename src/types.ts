export const BENCH_WIDTH = 1200;
export const BENCH_HEIGHT = 760;

export type ScaleId = 'lydian' | 'pentatonic' | 'hirajoshi' | 'dorian' | 'harmonic';
export type CrystalTimbre = 'glass' | 'bowl' | 'marimba' | 'celesta';
export type VisualTheme =
  | 'default'
  | 'cathedral'
  | 'lotus'
  | 'clockwork'
  | 'moonlight'
  | 'salon'
  | 'winter'
  | 'ember';
export type ElementKind =
  | 'emitter' | 'prism' | 'mirror' | 'curved-mirror'
  | 'lens' | 'splitter' | 'chopper' | 'crystal';

export interface BaseElement {
  id: string;
  kind: ElementKind;
  x: number;
  y: number;
  angle: number;
  angularSpeed: number;
  label?: string;
}
export interface EmitterElement extends BaseElement {
  kind: 'emitter';
  spectrum: 'white' | 'monochrome' | 'warm' | 'cool';
  wavelength: number;
  intensity: number;
  spread: number;
  rayCount: number;
  beamWidth: number;
  pulseHz: number;
  coherence?: number;
}
export interface PrismElement extends BaseElement {
  kind: 'prism';
  shape: 'equilateral' | 'right' | 'diamond';
  size: number;
  refractiveIndex: number;
  dispersion: number;
}
export interface MirrorElement extends BaseElement {
  kind: 'mirror';
  length: number;
  doubleSided: boolean;
  reflectivity: number;
}
export interface CurvedMirrorElement extends BaseElement {
  kind: 'curved-mirror';
  radius: number;
  arcSpan: number;
  concave: boolean;
  reflectivity: number;
}
export interface LensElement extends BaseElement {
  kind: 'lens';
  lensType: 'convex' | 'concave';
  height: number;
  curvature: number;
  refractiveIndex: number;
  dispersion: number;
}
export interface SplitterElement extends BaseElement {
  kind: 'splitter';
  length: number;
  ratio: number;
}
export interface ChopperElement extends BaseElement {
  kind: 'chopper';
  radius: number;
  slots: number;
  dutyCycle: number;
}
export interface CrystalElement extends BaseElement {
  kind: 'crystal';
  radius: number;
  facets: number;
  octave: number;
  pitchOffset: number;
  fixedMidi?: number;
  timbre: CrystalTimbre;
  absorb: boolean;
}
export type OpticalElement =
  | EmitterElement | PrismElement | MirrorElement | CurvedMirrorElement
  | LensElement | SplitterElement | ChopperElement | CrystalElement;

export interface ScoreNote {
  beat: number;
  duration: number;
  crystalId: string;
  velocity?: number;
  wavelength?: number;
}
export interface ScoreTrack {
  emitterId: string;
  relayMirrorId?: string;
  gapBeats?: number;
  notes: ScoreNote[];
}
export interface OpticalScore {
  title: string;
  composer: string;
  bpm: number;
  loopBeats: number;
  tracks: ScoreTrack[];
}

export interface SceneSettings {
  scale: ScaleId;
  rootMidi: number;
  reverbMix: number;
  bloomStrength: number;
  spectralBands: number;
  maxBounces: number;
}
export interface SceneState {
  id: string;
  name: string;
  description: string;
  category?: 'sandbox' | 'song';
  visualTheme?: VisualTheme;
  score?: OpticalScore;
  elements: OpticalElement[];
  settings: SceneSettings;
}
export interface RaySegment {
  x1: number; y1: number; x2: number; y2: number;
  wavelength: number; r: number; g: number; b: number;
  intensity: number; depth: number; insideGlass: boolean;
}
export interface CrystalIllumination {
  crystalId: string;
  energy: number;
  resonantEnergy?: number;
  dominantWavelength: number;
  hitCount: number;
  hitX: number;
  hitY: number;
}
export interface TraceResult {
  segments: RaySegment[];
  crystals: Record<string, CrystalIllumination>;
  totalRaysTraced: number;
}
export interface CrystalTriggerEvent {
  crystalId: string;
  x: number; y: number;
  wavelength: number; r: number; g: number; b: number;
  frequencyHz: number; noteName: string;
  intensity: number; timestampMs: number;
}
export interface BenchStats {
  fps: number;
  segmentCount: number;
  activeCrystals: number;
  activeVoices: number;
  songProgress?: {
    currentBeat: number;
    loopBeats: number;
    progress: number;
    effectiveBpm: number;
  } | null;
}
