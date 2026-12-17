import type { ScaleId } from '../types';

export interface ScaleDefinition {
  id: ScaleId;
  name: string;
  intervals: number[];
}

export const SCALES: Record<ScaleId, ScaleDefinition> = {
  lydian: {
    id: 'lydian',
    name: 'Lydian',
    intervals: [0, 2, 4, 6, 7, 9, 11],
  },
  pentatonic: {
    id: 'pentatonic',
    name: 'Pentatonic',
    intervals: [0, 2, 4, 7, 9],
  },
  hirajoshi: {
    id: 'hirajoshi',
    name: 'Hirajoshi',
    intervals: [0, 2, 3, 7, 8],
  },
  dorian: {
    id: 'dorian',
    name: 'Dorian',
    intervals: [0, 2, 3, 5, 7, 9, 10],
  },
  harmonic: {
    id: 'harmonic',
    name: 'Harmonic',
    intervals: [0, 7, 12, 16, 19, 22, 24],
  },
};

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

const MIN_WAVELENGTH_NM = 400;
const MAX_WAVELENGTH_NM = 680;
const MIDI_COLOR_MIN = 36;
const MIDI_COLOR_MAX = 86;
const MIDI_WAVELENGTH_WARM = 665;
const MIDI_WAVELENGTH_COOL = 410;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function buildTwoOctaveIntervals(scale: ScaleId): number[] {
  const def = SCALES[scale] ?? SCALES.lydian;
  const maxInterval = def.intervals[def.intervals.length - 1] ?? 0;
  if (maxInterval > 12) {
    return [...def.intervals];
  }
  const secondOctave = def.intervals.map((step) => step + 12);
  const pool = [...def.intervals, ...secondOctave];
  if (pool[pool.length - 1] < 24) {
    pool.push(24);
  }
  return pool;
}

/**
 * Maps an optical wavelength (400..680 nm) inversely onto 2 octaves of the selected scale.
 * Longer red wavelengths produce warmer lower notes; shorter violet wavelengths produce higher notes.
 */
export function wavelengthToMidi(
  wavelengthNm: number,
  scale: ScaleId,
  rootMidi: number,
  octaveOffset = 0,
  pitchOffset = 0
): number {
  const clampedWl = clamp(wavelengthNm, MIN_WAVELENGTH_NM, MAX_WAVELENGTH_NM);
  const t = (MAX_WAVELENGTH_NM - clampedWl) / (MAX_WAVELENGTH_NM - MIN_WAVELENGTH_NM);
  const pool = buildTwoOctaveIntervals(scale);
  const index = Math.round(t * (pool.length - 1));
  const semitone = pool[clamp(index, 0, pool.length - 1)];
  const rawMidi = rootMidi + octaveOffset * 12 + pitchOffset + semitone;
  return clamp(Math.round(rawMidi), 0, 127);
}

/**
 * Converts a MIDI note number to frequency in Hz (A4 = 69 = 440 Hz).
 */
export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Formats a MIDI note number as scientific pitch notation (e.g., 66 -> "F#4").
 */
export function midiToNoteName(midi: number): string {
  const rounded = Math.round(midi);
  const octave = Math.floor(rounded / 12) - 1;
  const noteIndex = ((rounded % 12) + 12) % 12;
  return `${NOTE_NAMES[noteIndex]}${octave}`;
}

/**
 * Maps MIDI note numbers (36..86) smoothly across 665nm (warm ruby-amber) down to 410nm (luminous violet).
 */
export function midiToWavelength(midi: number): number {
  const t = clamp((midi - MIDI_COLOR_MIN) / (MIDI_COLOR_MAX - MIDI_COLOR_MIN), 0, 1);
  return MIDI_WAVELENGTH_WARM - t * (MIDI_WAVELENGTH_WARM - MIDI_WAVELENGTH_COOL);
}

/**
 * Converts optical wavelength in nm (380..700) to perceptual sRGB channels in 0..255.
 */
export function wavelengthToRgb(wavelengthNm: number): { r: number; g: number; b: number } {
  const wl = clamp(wavelengthNm, 380, 700);
  let r = 0;
  let g = 0;
  let b = 0;

  if (wl < 440) {
    r = -(wl - 440) / (440 - 380);
    g = 0;
    b = 1;
  } else if (wl < 490) {
    r = 0;
    g = (wl - 440) / (490 - 440);
    b = 1;
  } else if (wl < 510) {
    r = 0;
    g = 1;
    b = -(wl - 510) / (510 - 490);
  } else if (wl < 580) {
    r = (wl - 510) / (580 - 510);
    g = 1;
    b = 0;
  } else if (wl < 645) {
    r = 1;
    g = -(wl - 645) / (645 - 580);
    b = 0;
  } else {
    r = 1;
    g = 0;
    b = 0;
  }

  let factor = 1;
  if (wl < 420) {
    factor = 0.35 + (0.65 * (wl - 380)) / (420 - 380);
  } else if (wl > 660) {
    factor = 0.35 + (0.65 * (700 - wl)) / (700 - 660);
  }

  const gamma = 0.8;
  const to255 = (channel: number): number =>
    channel <= 0 ? 0 : Math.round(255 * Math.pow(clamp(channel * factor, 0, 1), gamma));

  return {
    r: to255(r),
    g: to255(g),
    b: to255(b),
  };
}
