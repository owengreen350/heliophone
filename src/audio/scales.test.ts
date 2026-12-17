import { describe, expect, it } from 'vitest';
import type { CrystalElement, CrystalIllumination, ScaleId } from '../types';
import {
  HeliophoneAudio,
  SCALES,
  midiToFreq,
  midiToNoteName,
  midiToWavelength,
  wavelengthToMidi,
} from './index';

function makeCrystal(overrides: Partial<CrystalElement> = {}): CrystalElement {
  return {
    id: 'crystal-1',
    kind: 'crystal',
    x: 600,
    y: 380,
    angle: 0,
    angularSpeed: 0,
    radius: 26,
    facets: 6,
    octave: 0,
    pitchOffset: 0,
    timbre: 'glass',
    absorb: false,
    ...overrides,
  };
}

function makeIllum(
  crystalId: string,
  energy: number,
  dominantWavelength = 520
): CrystalIllumination {
  return {
    crystalId,
    energy,
    dominantWavelength,
    hitCount: energy > 0 ? 1 : 0,
    hitX: 600,
    hitY: 380,
  };
}

describe('SCALES', () => {
  it('defines all 5 expected scales with exact intervals', () => {
    expect(SCALES.lydian.intervals).toEqual([0, 2, 4, 6, 7, 9, 11]);
    expect(SCALES.pentatonic.intervals).toEqual([0, 2, 4, 7, 9]);
    expect(SCALES.hirajoshi.intervals).toEqual([0, 2, 3, 7, 8]);
    expect(SCALES.dorian.intervals).toEqual([0, 2, 3, 5, 7, 9, 10]);
    expect(SCALES.harmonic.intervals).toEqual([0, 7, 12, 16, 19, 22, 24]);
  });
});

describe('wavelengthToMidi', () => {
  const allScales: ScaleId[] = [
    'lydian',
    'pentatonic',
    'hirajoshi',
    'dorian',
    'harmonic',
  ];

  it('maps shorter wavelengths to higher MIDI pitches monotonically across all 5 scales', () => {
    const wavelengths = [680, 640, 600, 560, 520, 480, 440, 400];
    for (const scale of allScales) {
      const notes = wavelengths.map((wl) => wavelengthToMidi(wl, scale, 60));
      for (let i = 1; i < notes.length; i++) {
        expect(notes[i]).toBeGreaterThanOrEqual(notes[i - 1]);
      }
      // Red (680nm) should be rootMidi, violet (400nm) should reach 2 octaves above rootMidi.
      expect(notes[0]).toBe(60);
      expect(notes[notes.length - 1]).toBe(84);
    }
  });

  it('applies octaveOffset and pitchOffset cleanly', () => {
    const base = wavelengthToMidi(680, 'lydian', 60, 0, 0);
    const upOctave = wavelengthToMidi(680, 'lydian', 60, 1, 0);
    const downPitch = wavelengthToMidi(680, 'lydian', 60, 0, -3);
    expect(upOctave - base).toBe(12);
    expect(downPitch - base).toBe(-3);
  });
});

describe('midiToFreq & midiToNoteName', () => {
  it('computes A4 = 69 = 440 Hz and octave doublings', () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 6);
    expect(midiToFreq(81)).toBeCloseTo(880, 6);
    expect(midiToFreq(57)).toBeCloseTo(220, 6);
  });

  it('formats MIDI notes with sharps and octaves', () => {
    expect(midiToNoteName(69)).toBe('A4');
    expect(midiToNoteName(60)).toBe('C4');
    expect(midiToNoteName(66)).toBe('F#4');
    expect(midiToNoteName(48)).toBe('C3');
  });
});

describe('HeliophoneAudio in Node (without AudioContext)', () => {
  it('handles unlock and audio controls safely when AudioContext is absent', async () => {
    const audio = new HeliophoneAudio({ scale: 'lydian', rootMidi: 60 });
    expect(audio.isUnlocked()).toBe(false);
    await expect(audio.unlock()).resolves.toBe(false);
    expect(audio.isUnlocked()).toBe(false);
    expect(audio.getActiveVoiceCount()).toBe(0);

    audio.setMuted(true);
    expect(audio.isMuted()).toBe(true);
    audio.setMasterVolume(0.5);
    audio.setReverbMix(0.6);
    audio.dispose();
  });

  it('triggers on rising edge and enforces 210ms rising vs 1400ms steady cooldowns', () => {
    const audio = new HeliophoneAudio({ scale: 'lydian', rootMidi: 60 });
    const crystal = makeCrystal({ id: 'c1' });
    const elements = [crystal];

    // Below threshold (0.08): no trigger
    const low = audio.updateCrystals({ c1: makeIllum('c1', 0.04, 520) }, elements, 100);
    expect(low).toHaveLength(0);

    // Rising edge above 0.08: triggers immediately and populates RGB 0..255 + note info
    const first = audio.updateCrystals({ c1: makeIllum('c1', 0.25, 450) }, elements, 200);
    expect(first).toHaveLength(1);
    expect(first[0].crystalId).toBe('c1');
    expect(first[0].frequencyHz).toBeGreaterThan(440);
    expect(first[0].noteName).toMatch(/^[A-G]#?-?\d+$/);
    expect(first[0].r).toBeGreaterThanOrEqual(0);
    expect(first[0].r).toBeLessThanOrEqual(255);
    expect(first[0].g).toBeGreaterThanOrEqual(0);
    expect(first[0].g).toBeLessThanOrEqual(255);
    expect(first[0].b).toBeGreaterThanOrEqual(0);
    expect(first[0].b).toBeLessThanOrEqual(255);

    // Large rising jump (> 1.35x) BEFORE 210ms cooldown should NOT trigger
    const tooSoon = audio.updateCrystals({ c1: makeIllum('c1', 0.5, 450) }, elements, 350);
    expect(tooSoon).toHaveLength(0);

    // Large rising jump (> 1.35x) AFTER 210ms cooldown (from t=200 -> t=450) SHOULD trigger
    const rising = audio.updateCrystals({ c1: makeIllum('c1', 0.85, 450) }, elements, 450);
    expect(rising).toHaveLength(1);

    // Steady beam before 1400ms cooldown should NOT trigger
    const steadyEarly = audio.updateCrystals({ c1: makeIllum('c1', 0.85, 450) }, elements, 1200);
    expect(steadyEarly).toHaveLength(0);

    // Steady beam at >= 1400ms after last trigger (450 + 1400 = 1850) SHOULD trigger
    const steadyPulse = audio.updateCrystals({ c1: makeIllum('c1', 0.85, 450) }, elements, 1860);
    expect(steadyPulse).toHaveLength(1);
  });

  it('re-triggers when beam drops out and returns after rising cooldown', () => {
    const audio = new HeliophoneAudio({ scale: 'pentatonic', rootMidi: 60 });
    const crystal = makeCrystal({ id: 'c2' });
    const elements = [crystal];

    expect(
      audio.updateCrystals({ c2: makeIllum('c2', 0.5, 620) }, elements, 100)
    ).toHaveLength(1);

    // Beam chopped off across several frames
    for (let t = 120; t <= 300; t += 20) {
      expect(audio.updateCrystals({}, elements, t)).toHaveLength(0);
    }

    // Beam returns after >210ms
    const retrigger = audio.updateCrystals(
      { c2: makeIllum('c2', 0.45, 620) },
      elements,
      340
    );
    expect(retrigger).toHaveLength(1);
  });

  it('computes pluckCrystal event and respects setScale & resetState', () => {
    const audio = new HeliophoneAudio({ scale: 'dorian', rootMidi: 60 });
    const crystal = makeCrystal({ id: 'c3', octave: 1, pitchOffset: 2 });

    const plucked = audio.pluckCrystal(crystal, 500);
    expect(plucked.crystalId).toBe('c3');
    expect(plucked.frequencyHz).toBeGreaterThan(440);
    expect(plucked.noteName).toMatch(/^[A-G]#?-?\d+$/);

    audio.setScale('hirajoshi', 48);
    const lowerPluck = audio.pluckCrystal(crystal, 600);
    expect(lowerPluck.frequencyHz).toBeLessThan(plucked.frequencyHz);

    // Steady beam before 1400ms would be blocked, unless resetState() is called
    audio.updateCrystals({ c3: makeIllum('c3', 0.6, 550) }, [crystal], 700);
    expect(
      audio.updateCrystals({ c3: makeIllum('c3', 0.6, 550) }, [crystal], 900)
    ).toHaveLength(0);

    audio.resetState();
    expect(
      audio.updateCrystals({ c3: makeIllum('c3', 0.6, 550) }, [crystal], 950)
    ).toHaveLength(1);
  });
});

describe('Optical Songbook fixedMidi & rapid shutter retriggering', () => {
  it('maps midiToWavelength smoothly from 665nm (MIDI 36) down to 410nm (MIDI 86)', () => {
    expect(midiToWavelength(36)).toBeCloseTo(665, 5);
    expect(midiToWavelength(24)).toBeCloseTo(665, 5);
    expect(midiToWavelength(86)).toBeCloseTo(410, 5);
    expect(midiToWavelength(100)).toBeCloseTo(410, 5);
    expect(midiToWavelength(61)).toBeCloseTo(537.5, 5);
    expect(midiToWavelength(72)).toBeLessThan(midiToWavelength(60));
  });

  it('uses fixedMidi pitch and midiToWavelength display color regardless of incoming wavelength or scale', () => {
    const audio = new HeliophoneAudio({ scale: 'hirajoshi', rootMidi: 48 });
    const crystal = makeCrystal({
      id: 'fixed-c',
      fixedMidi: 78, // F#5
      octave: -1,
      pitchOffset: 5,
    });

    const events = audio.updateCrystals(
      { 'fixed-c': makeIllum('fixed-c', 0.85, 650) },
      [crystal],
      100
    );
    expect(events).toHaveLength(1);
    expect(events[0].noteName).toBe('F#5');
    expect(events[0].frequencyHz).toBeCloseTo(midiToFreq(78), 6);
    expect(events[0].wavelength).toBeCloseTo(midiToWavelength(78), 5);
  });

  it('retriggers rapid repeated notes 140ms apart across a ~68ms dark shutter gap', () => {
    const audio = new HeliophoneAudio({ scale: 'lydian', rootMidi: 60 });
    const crystal = makeCrystal({ id: 'rapid-1', fixedMidi: 76 });
    const elements = [crystal];

    // Note 1: t = 0..70ms
    expect(
      audio.updateCrystals({ 'rapid-1': makeIllum('rapid-1', 0.9, 500) }, elements, 0)
    ).toHaveLength(1);
    expect(
      audio.updateCrystals({ 'rapid-1': makeIllum('rapid-1', 0.8, 500) }, elements, 50)
    ).toHaveLength(0);

    // 68ms dark shutter gap at 60fps: fast decay (0.22x per frame) drops below 0.05 within 3 frames
    for (const t of [72, 90, 108, 126]) {
      expect(audio.updateCrystals({}, elements, t)).toHaveLength(0);
    }

    // Note 2 at t = 140ms (140ms after note 1, >= 70ms dark rising cooldown)
    const second = audio.updateCrystals(
      { 'rapid-1': makeIllum('rapid-1', 0.9, 500) },
      elements,
      140
    );
    expect(second).toHaveLength(1);
    expect(second[0].noteName).toBe('E5');
  });

  it('blocks spurious mid-hold retriggers when sustainedRetrigger is false', () => {
    const audio = new HeliophoneAudio({ scale: 'lydian', rootMidi: 60 });
    const crystal = makeCrystal({ id: 'hold-1', fixedMidi: 69 });
    const elements = [crystal];

    expect(
      audio.updateCrystals(
        { 'hold-1': makeIllum('hold-1', 0.9, 500) },
        elements,
        0,
        { sustainedRetrigger: false }
      )
    ).toHaveLength(1);

    // Sustained hold for 2.5 seconds should NOT double-trigger
    for (let t = 500; t <= 2500; t += 500) {
      expect(
        audio.updateCrystals(
          { 'hold-1': makeIllum('hold-1', 0.82, 500) },
          elements,
          t,
          { sustainedRetrigger: false }
        )
      ).toHaveLength(0);
    }
  });

  it('uses resonantEnergy when provided so incoherent sweeping glides shimmer silently without false triggers', () => {
    const audio = new HeliophoneAudio({ scale: 'lydian', rootMidi: 60 });
    const crystal = makeCrystal({ id: 'glide-1', fixedMidi: 72 });
    const elements = [crystal];

    // Sweeping beam passes over crystal with visual energy 0.45 but resonantEnergy 0 -> 0 triggers
    const glideEvents = audio.updateCrystals(
      {
        'glide-1': {
          ...makeIllum('glide-1', 0.45, 520),
          resonantEnergy: 0,
        },
      },
      elements,
      100,
      { sustainedRetrigger: false }
    );
    expect(glideEvents).toHaveLength(0);

    // Coherent focused beat with resonantEnergy 0.9 triggers cleanly
    const hitEvents = audio.updateCrystals(
      {
        'glide-1': {
          ...makeIllum('glide-1', 0.9, 520),
          resonantEnergy: 0.9,
        },
      },
      elements,
      140,
      { sustainedRetrigger: false }
    );
    expect(hitEvents).toHaveLength(1);
    expect(hitEvents[0].noteName).toBe('C5');

    // Subsequent incoherent glide decays resonant energy rapidly so the next note can retrigger cleanly
    for (const t of [160, 180, 200, 220]) {
      expect(
        audio.updateCrystals(
          {
            'glide-1': {
              ...makeIllum('glide-1', 0.45, 520),
              resonantEnergy: 0,
            },
          },
          elements,
          t,
          { sustainedRetrigger: false }
        )
      ).toHaveLength(0);
    }

    const retrigger = audio.updateCrystals(
      {
        'glide-1': {
          ...makeIllum('glide-1', 0.9, 520),
          resonantEnergy: 0.9,
        },
      },
      elements,
      240,
      { sustainedRetrigger: false }
    );
    expect(retrigger).toHaveLength(1);
  });
});
