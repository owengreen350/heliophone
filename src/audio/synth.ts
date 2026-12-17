import {
  BENCH_WIDTH,
  type CrystalElement,
  type CrystalIllumination,
  type CrystalTimbre,
  type CrystalTriggerEvent,
  type OpticalElement,
  type ScaleId,
  type SceneSettings,
} from '../types';
import { createHallImpulseResponse } from './reverb';
import {
  midiToFreq,
  midiToNoteName,
  midiToWavelength,
  wavelengthToMidi,
  wavelengthToRgb,
} from './scales';

const MAX_POLYPHONY = 24;
const TRIGGER_ENERGY_THRESHOLD = 0.08;
const RISING_PREV_THRESHOLD = 0.05;
const RISING_RATIO = 1.35;
const DARK_RISING_COOLDOWN_MS = 70;
const LIT_SPIKE_COOLDOWN_MS = 200;
const SUSTAINED_COOLDOWN_MS = 1400;
const DEFAULT_PLUCK_WAVELENGTH_NM = 525;

export interface UpdateCrystalsOptions {
  sustainedRetrigger?: boolean;
}

interface CrystalTracker {
  energy: number;
  lastTriggerMs: number;
  lastWavelength: number;
}

interface ActiveVoice {
  stopTimeSec: number;
  voiceGain: GainNode;
  oscillators: OscillatorNode[];
  panner: StereoPannerNode;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function getAudioContextCtor(): (new () => AudioContext) | null {
  if (typeof globalThis === 'undefined') {
    return null;
  }
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

export class HeliophoneAudio {
  private scale: ScaleId;
  private rootMidi: number;
  private reverbMix: number;
  private masterVolume = 0.72;
  private muted = false;
  private unlocked = false;

  private ctx: AudioContext | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private reverbBus: GainNode | null = null;

  private trackers = new Map<string, CrystalTracker>();
  private activeVoices: ActiveVoice[] = [];

  constructor(initialSettings?: Partial<SceneSettings>) {
    this.scale = initialSettings?.scale ?? 'lydian';
    this.rootMidi = initialSettings?.rootMidi ?? 60;
    this.reverbMix = clamp(initialSettings?.reverbMix ?? 0.36, 0, 1);
  }

  async unlock(): Promise<boolean> {
    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) {
      this.unlocked = false;
      return false;
    }

    if (!this.ctx) {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.muted ? 0 : this.masterVolume;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.knee.value = 12;
      limiter.ratio.value = 6;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.18;

      const dryGain = ctx.createGain();
      const wetGain = ctx.createGain();
      const reverbBus = ctx.createGain();
      const convolver = ctx.createConvolver();
      convolver.buffer = createHallImpulseResponse(ctx, 2.6);

      dryGain.connect(masterGain);
      reverbBus.connect(convolver);
      convolver.connect(wetGain);
      wetGain.connect(masterGain);
      masterGain.connect(limiter);
      limiter.connect(ctx.destination);

      this.masterGain = masterGain;
      this.limiter = limiter;
      this.dryGain = dryGain;
      this.wetGain = wetGain;
      this.convolver = convolver;
      this.reverbBus = reverbBus;

      this.applyReverbMix();
    }

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        this.unlocked = false;
        return false;
      }
    }

    this.unlocked = this.ctx.state === 'running';
    return this.unlocked;
  }

  isUnlocked(): boolean {
    if (!this.ctx) {
      return false;
    }
    return this.unlocked && this.ctx.state === 'running';
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : this.masterVolume,
        now,
        0.015
      );
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMasterVolume(vol: number): void {
    this.masterVolume = clamp(vol, 0, 1);
    if (this.ctx && this.masterGain && !this.muted) {
      this.masterGain.gain.setTargetAtTime(
        this.masterVolume,
        this.ctx.currentTime,
        0.015
      );
    }
  }

  setReverbMix(mix: number): void {
    this.reverbMix = clamp(mix, 0, 1);
    this.applyReverbMix();
  }

  setScale(scale: ScaleId, rootMidi: number): void {
    this.scale = scale;
    this.rootMidi = rootMidi;
  }

  updateCrystals(
    crystals: Record<string, CrystalIllumination>,
    elements: OpticalElement[],
    nowMs: number,
    options?: UpdateCrystalsOptions
  ): CrystalTriggerEvent[] {
    const sustainedRetrigger = options?.sustainedRetrigger ?? true;
    const events: CrystalTriggerEvent[] = [];
    const crystalElements = elements.filter(
      (el): el is CrystalElement => el.kind === 'crystal'
    );
    const activeIds = new Set(crystalElements.map((c) => c.id));

    for (const id of this.trackers.keys()) {
      if (!activeIds.has(id)) {
        this.trackers.delete(id);
      }
    }

    for (const crystal of crystalElements) {
      const illum = crystals[crystal.id];
      const rawEnergy = illum
        ? clamp(illum.resonantEnergy ?? illum.energy, 0, 2)
        : 0;

      let tracker = this.trackers.get(crystal.id);
      if (!tracker) {
        tracker = {
          energy: 0,
          lastTriggerMs: Number.NEGATIVE_INFINITY,
          lastWavelength: DEFAULT_PLUCK_WAVELENGTH_NM,
        };
        this.trackers.set(crystal.id, tracker);
      }

      const prevEnergy = tracker.energy;
      // Fast attack so valid first-frame hits register immediately; fast dark decay for shutter gaps.
      let smoothedEnergy: number;
      if (rawEnergy >= prevEnergy) {
        smoothedEnergy = rawEnergy;
      } else if (rawEnergy === 0) {
        smoothedEnergy = prevEnergy * 0.22;
        if (smoothedEnergy < 0.01) {
          smoothedEnergy = 0;
        }
      } else {
        smoothedEnergy = prevEnergy * 0.6 + rawEnergy * 0.4;
        if (smoothedEnergy < 0.005) {
          smoothedEnergy = 0;
        }
      }
      tracker.energy = smoothedEnergy;

      if (illum && illum.dominantWavelength > 0) {
        tracker.lastWavelength = illum.dominantWavelength;
      }

      if (smoothedEnergy < TRIGGER_ENERGY_THRESHOLD) {
        continue;
      }

      const fromDark = prevEnergy < RISING_PREV_THRESHOLD;
      const isRising = fromDark || smoothedEnergy > prevEnergy * RISING_RATIO;
      if (!isRising && !sustainedRetrigger) {
        continue;
      }

      const elapsedMs = nowMs - tracker.lastTriggerMs;
      const cooldownMs = isRising
        ? fromDark
          ? DARK_RISING_COOLDOWN_MS
          : LIT_SPIKE_COOLDOWN_MS
        : SUSTAINED_COOLDOWN_MS;

      if (elapsedMs < cooldownMs) {
        continue;
      }

      tracker.lastTriggerMs = nowMs;
      const wavelength =
        illum && illum.dominantWavelength > 0
          ? illum.dominantWavelength
          : tracker.lastWavelength;
      const intensity = clamp(smoothedEnergy, 0, 1);

      const event = this.createTriggerEvent(crystal, wavelength, intensity, nowMs);
      events.push(event);
      this.playCrystalVoice(crystal, event.frequencyHz, intensity);
    }

    return events;
  }

  pluckCrystal(crystal: CrystalElement, nowMs = Date.now()): CrystalTriggerEvent {
    const tracker = this.trackers.get(crystal.id);
    const wavelength = tracker?.lastWavelength ?? DEFAULT_PLUCK_WAVELENGTH_NM;
    const intensity = 0.85;

    if (tracker) {
      tracker.lastTriggerMs = nowMs;
    } else {
      this.trackers.set(crystal.id, {
        energy: 0,
        lastTriggerMs: nowMs,
        lastWavelength: wavelength,
      });
    }

    const event = this.createTriggerEvent(crystal, wavelength, intensity, nowMs);
    this.playCrystalVoice(crystal, event.frequencyHz, intensity);
    return event;
  }

  getActiveVoiceCount(): number {
    this.pruneVoices();
    return this.activeVoices.length;
  }

  resetState(): void {
    this.trackers.clear();
    if (this.ctx) {
      const now = this.ctx.currentTime;
      for (const voice of this.activeVoices) {
        this.releaseVoice(voice, now);
      }
    }
    this.activeVoices = [];
  }

  dispose(): void {
    this.resetState();
    this.dryGain?.disconnect();
    this.wetGain?.disconnect();
    this.reverbBus?.disconnect();
    this.convolver?.disconnect();
    this.masterGain?.disconnect();
    this.limiter?.disconnect();

    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
    }

    this.ctx = null;
    this.limiter = null;
    this.masterGain = null;
    this.dryGain = null;
    this.wetGain = null;
    this.convolver = null;
    this.reverbBus = null;
    this.unlocked = false;
  }

  private applyReverbMix(): void {
    if (!this.ctx || !this.dryGain || !this.wetGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const dry = 1 - this.reverbMix * 0.34;
    const wet = this.reverbMix * 0.92;
    this.dryGain.gain.setTargetAtTime(dry, now, 0.02);
    this.wetGain.gain.setTargetAtTime(wet, now, 0.02);
  }

  private createTriggerEvent(
    crystal: CrystalElement,
    wavelength: number,
    intensity: number,
    timestampMs: number
  ): CrystalTriggerEvent {
    const hasFixedMidi = typeof crystal.fixedMidi === 'number';
    const midi = hasFixedMidi
      ? clamp(Math.round(crystal.fixedMidi as number), 24, 108)
      : wavelengthToMidi(
          wavelength,
          this.scale,
          this.rootMidi,
          crystal.octave,
          crystal.pitchOffset
        );
    const displayWavelength = hasFixedMidi ? midiToWavelength(midi) : wavelength;
    const frequencyHz = midiToFreq(midi);
    const noteName = midiToNoteName(midi);
    const { r, g, b } = wavelengthToRgb(displayWavelength);

    return {
      crystalId: crystal.id,
      x: crystal.x,
      y: crystal.y,
      wavelength: displayWavelength,
      r,
      g,
      b,
      frequencyHz,
      noteName,
      intensity,
      timestampMs,
    };
  }

  private pruneVoices(): void {
    if (!this.ctx) {
      this.activeVoices = [];
      return;
    }
    const now = this.ctx.currentTime;
    this.activeVoices = this.activeVoices.filter((voice) => voice.stopTimeSec > now);
  }

  private releaseVoice(voice: ActiveVoice, nowSec: number): void {
    try {
      voice.voiceGain.gain.cancelScheduledValues(nowSec);
      voice.voiceGain.gain.setTargetAtTime(0.0001, nowSec, 0.015);
      const stopAt = nowSec + 0.08;
      for (const osc of voice.oscillators) {
        try {
          osc.stop(stopAt);
        } catch {
          // Oscillator may have already stopped.
        }
      }
      voice.stopTimeSec = Math.min(voice.stopTimeSec, stopAt);
    } catch {
      // Ignore WebAudio teardown races.
    }
  }

  private playCrystalVoice(
    crystal: CrystalElement,
    frequencyHz: number,
    intensity: number
  ): void {
    if (!this.isUnlocked() || this.muted || !this.ctx || !this.dryGain || !this.reverbBus) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.pruneVoices();

    while (this.activeVoices.length >= MAX_POLYPHONY) {
      const oldest = this.activeVoices.shift();
      if (oldest) {
        this.releaseVoice(oldest, now);
      }
    }

    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp((crystal.x / BENCH_WIDTH) * 1.2 - 0.6, -0.75, 0.75);
    panner.connect(this.dryGain);
    panner.connect(this.reverbBus);

    const voiceGain = ctx.createGain();
    voiceGain.connect(panner);

    const highTame =
      frequencyHz > 900
        ? Math.max(0.48, 1 - ((frequencyHz - 900) / 1400) * 0.42)
        : 1;
    const bassPresence = frequencyHz < 220 ? 1.15 : 1;
    const amp = (0.08 + clamp(intensity, 0.08, 1) * 0.16) * highTame * bassPresence;
    const oscillators: OscillatorNode[] = [];
    const timbre: CrystalTimbre = crystal.timbre ?? 'glass';

    let durationSec = 1.9;

    if (timbre === 'glass') {
      durationSec = 2.35;
      voiceGain.gain.setValueAtTime(0.0001, now);
      voiceGain.gain.linearRampToValueAtTime(amp, now + 0.008);
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      const fund = ctx.createOscillator();
      fund.type = 'sine';
      fund.frequency.setValueAtTime(frequencyHz, now);
      fund.connect(voiceGain);
      fund.start(now);
      fund.stop(now + durationSec + 0.05);
      oscillators.push(fund);

      // 2.756x bell inharmonic partial
      const partialGain = ctx.createGain();
      partialGain.gain.setValueAtTime(0.21 * highTame, now);
      partialGain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
      partialGain.connect(voiceGain);

      const partial = ctx.createOscillator();
      partial.type = 'sine';
      partial.frequency.setValueAtTime(frequencyHz * 2.756, now);
      partial.connect(partialGain);
      partial.start(now);
      partial.stop(now + 1.15);
      oscillators.push(partial);

      // Crisp chime transient
      const transientGain = ctx.createGain();
      transientGain.gain.setValueAtTime(0.13 * highTame, now);
      transientGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      transientGain.connect(voiceGain);

      const transient = ctx.createOscillator();
      transient.type = 'triangle';
      transient.frequency.setValueAtTime(frequencyHz * 4.0, now);
      transient.connect(transientGain);
      transient.start(now);
      transient.stop(now + 0.065);
      oscillators.push(transient);
    } else if (timbre === 'bowl') {
      durationSec = 3.8;
      voiceGain.gain.setValueAtTime(0.0001, now);
      voiceGain.gain.linearRampToValueAtTime(amp * 0.9, now + 0.05);
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      const oscA = ctx.createOscillator();
      oscA.type = 'sine';
      oscA.frequency.setValueAtTime(frequencyHz, now);
      oscA.connect(voiceGain);
      oscA.start(now);
      oscA.stop(now + durationSec + 0.05);
      oscillators.push(oscA);

      // Warm detuned pair
      const oscBGain = ctx.createGain();
      oscBGain.gain.value = 0.75;
      oscBGain.connect(voiceGain);

      const oscB = ctx.createOscillator();
      oscB.type = 'sine';
      oscB.frequency.setValueAtTime(frequencyHz * 1.0035, now);
      oscB.connect(oscBGain);
      oscB.start(now);
      oscB.stop(now + durationSec + 0.05);
      oscillators.push(oscB);

      const isBass = frequencyHz < 220;
      const overtoneGain = ctx.createGain();
      overtoneGain.gain.setValueAtTime(isBass ? 0.28 : 0.16, now);
      overtoneGain.gain.exponentialRampToValueAtTime(0.0008, now + 2.2);
      overtoneGain.connect(voiceGain);

      const overtone = ctx.createOscillator();
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(frequencyHz * 2.0, now);
      overtone.connect(overtoneGain);
      overtone.start(now);
      overtone.stop(now + 2.25);
      oscillators.push(overtone);

      if (isBass) {
        const thirdGain = ctx.createGain();
        thirdGain.gain.setValueAtTime(0.11, now);
        thirdGain.gain.exponentialRampToValueAtTime(0.0006, now + 1.4);
        thirdGain.connect(voiceGain);

        const third = ctx.createOscillator();
        third.type = 'sine';
        third.frequency.setValueAtTime(frequencyHz * 3.0, now);
        third.connect(thirdGain);
        third.start(now);
        third.stop(now + 1.45);
        oscillators.push(third);
      }
    } else if (timbre === 'marimba') {
      durationSec = 0.85;
      voiceGain.gain.setValueAtTime(0.0001, now);
      voiceGain.gain.linearRampToValueAtTime(amp * 1.15, now + 0.004);
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      const body = ctx.createOscillator();
      body.type = 'sine';
      body.frequency.setValueAtTime(frequencyHz, now);
      body.connect(voiceGain);
      body.start(now);
      body.stop(now + durationSec + 0.04);
      oscillators.push(body);

      const woodGain = ctx.createGain();
      woodGain.gain.setValueAtTime(0.22, now);
      woodGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.35);
      woodGain.connect(voiceGain);

      const wood = ctx.createOscillator();
      wood.type = 'triangle';
      wood.frequency.setValueAtTime(frequencyHz, now);
      wood.connect(woodGain);
      wood.start(now);
      wood.stop(now + 0.38);
      oscillators.push(wood);

      // Characteristic 4x bar harmonic with short decay
      const barGain = ctx.createGain();
      barGain.gain.setValueAtTime(0.32 * highTame, now);
      barGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.14);
      barGain.connect(voiceGain);

      const bar = ctx.createOscillator();
      bar.type = 'sine';
      bar.frequency.setValueAtTime(frequencyHz * 4.0, now);
      bar.connect(barGain);
      bar.start(now);
      bar.stop(now + 0.16);
      oscillators.push(bar);

      if (frequencyHz < 220) {
        const secondGain = ctx.createGain();
        secondGain.gain.setValueAtTime(0.24, now);
        secondGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.45);
        secondGain.connect(voiceGain);

        const second = ctx.createOscillator();
        second.type = 'sine';
        second.frequency.setValueAtTime(frequencyHz * 2.0, now);
        second.connect(secondGain);
        second.start(now);
        second.stop(now + 0.48);
        oscillators.push(second);

        const thirdGain = ctx.createGain();
        thirdGain.gain.setValueAtTime(0.09, now);
        thirdGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.25);
        thirdGain.connect(voiceGain);

        const third = ctx.createOscillator();
        third.type = 'sine';
        third.frequency.setValueAtTime(frequencyHz * 3.0, now);
        third.connect(thirdGain);
        third.start(now);
        third.stop(now + 0.28);
        oscillators.push(third);
      }
    } else {
      // celesta: pure sparkling bell + octave shimmer
      durationSec = 1.95;
      voiceGain.gain.setValueAtTime(0.0001, now);
      voiceGain.gain.linearRampToValueAtTime(amp * 0.95, now + 0.006);
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      const core = ctx.createOscillator();
      core.type = 'sine';
      core.frequency.setValueAtTime(frequencyHz, now);
      core.connect(voiceGain);
      core.start(now);
      core.stop(now + durationSec + 0.04);
      oscillators.push(core);

      const octaveGain = ctx.createGain();
      octaveGain.gain.setValueAtTime(0.36 * highTame, now);
      octaveGain.gain.exponentialRampToValueAtTime(0.0008, now + 1.15);
      octaveGain.connect(voiceGain);

      const octave = ctx.createOscillator();
      octave.type = 'sine';
      octave.frequency.setValueAtTime(frequencyHz * 2.0, now);
      octave.connect(octaveGain);
      octave.start(now);
      octave.stop(now + 1.2);
      oscillators.push(octave);

      const shimmerGain = ctx.createGain();
      shimmerGain.gain.setValueAtTime(0.14 * highTame, now);
      shimmerGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.65);
      shimmerGain.connect(voiceGain);

      const shimmer = ctx.createOscillator();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(frequencyHz * 3.0, now);
      shimmer.connect(shimmerGain);
      shimmer.start(now);
      shimmer.stop(now + 0.7);
      oscillators.push(shimmer);
    }

    this.activeVoices.push({
      stopTimeSec: now + durationSec + 0.06,
      voiceGain,
      oscillators,
      panner,
    });
  }
}
