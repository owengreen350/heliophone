import type { EmitterElement } from '../types';

export interface RgbColor {
  /** Red channel in [0, 255]. */
  r: number;
  /** Green channel in [0, 255]. */
  g: number;
  /** Blue channel in [0, 255]. */
  b: number;
}

export interface SpectralSample {
  wavelength: number;
  weight: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Convert a visible wavelength in nanometers (roughly 380..750 nm) to
 * gamma-corrected sRGB channels in the 0..255 range.
 *
 * Designed so evenly spaced white-spectrum bands (410..670 nm) sum cleanly
 * to luminous warm white under additive canvas blending.
 */
export function wavelengthToRgb(wavelengthNm: number): RgbColor {
  const wl = clamp(wavelengthNm, 380, 750);

  let r = 0;
  let g = 0;
  let b = 0;

  if (wl >= 380 && wl < 440) {
    r = -(wl - 440) / (440 - 380);
    g = 0;
    b = 1;
  } else if (wl >= 440 && wl < 490) {
    r = 0;
    g = (wl - 440) / (490 - 440);
    b = 1;
  } else if (wl >= 490 && wl < 510) {
    r = 0;
    g = 1;
    b = -(wl - 510) / (510 - 490);
  } else if (wl >= 510 && wl < 580) {
    r = (wl - 510) / (580 - 510);
    g = 1;
    b = 0;
  } else if (wl >= 580 && wl < 645) {
    r = 1;
    g = -(wl - 645) / (645 - 580);
    b = 0;
  } else {
    r = 1;
    g = 0;
    b = 0;
  }

  // Smooth perceptual falloff at extreme violet and deep red edges while
  // keeping 405..675 nm vivid for dispersive audio-visual beams.
  let factor = 1;
  if (wl < 415) {
    factor = 0.35 + 0.65 * ((wl - 380) / (415 - 380));
  } else if (wl > 670) {
    factor = 0.25 + 0.75 * ((750 - wl) / (750 - 670));
  }

  const gamma = 0.8;
  const toByte = (c: number): number => {
    if (c <= 0) return 0;
    return clamp(Math.round(255 * Math.pow(c * factor, gamma)), 0, 255);
  };

  return {
    r: toByte(r),
    g: toByte(g),
    b: toByte(b),
  };
}

/**
 * Compute glass refractive index at a given wavelength using Cauchy's
 * dispersion relation anchored at 550 nm.
 */
export function cauchyIndex(
  wavelengthNm: number,
  nBase: number,
  dispersion: number,
): number {
  const wl = Math.max(250, wavelengthNm);
  return Math.max(1.05, nBase + dispersion * (((550 / wl) ** 2 - 1) / 0.75));
}

const SPECTRUM_RANGES: Record<Exclude<EmitterElement['spectrum'], 'monochrome'>, [number, number]> = {
  white: [410, 670],
  warm: [540, 675],
  cool: [405, 535],
};

/**
 * Sample discrete spectral bands for an emitter's spectrum preset.
 * Weights across returned samples sum to 1.0.
 */
export function sampleSpectrum(
  spectrum: EmitterElement['spectrum'],
  wavelength: number,
  bands: number,
): SpectralSample[] {
  if (spectrum === 'monochrome') {
    return [{ wavelength: clamp(wavelength, 380, 720), weight: 1 }];
  }

  const [minWl, maxWl] = SPECTRUM_RANGES[spectrum];
  const count = Math.max(1, Math.round(bands));

  if (count === 1) {
    return [{ wavelength: (minWl + maxWl) * 0.5, weight: 1 }];
  }

  const weight = 1 / count;
  const samples: SpectralSample[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    samples.push({
      wavelength: minWl + (maxWl - minWl) * t,
      weight,
    });
  }
  return samples;
}
