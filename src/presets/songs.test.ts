import { describe, expect, it } from 'vitest';
import { HeliophoneAudio, midiToFreq } from '../audio';
import { applyOpticalScore, traceScene } from '../optics';
import type { CrystalElement, MirrorElement, PrismElement } from '../types';
import {
  ALL_SCENES,
  PRESETS,
  SONG_PRESETS,
  decodeSceneFromHash,
  encodeSceneToHash,
  getPresetById,
} from './scenes';

describe('Optical Songbook relay sculptures & 60fps simulation', () => {
  it('exports all 6 songs with unique visual themes and 12 total scenes', () => {
    expect(SONG_PRESETS.map((s) => s.id)).toEqual([
      'song-canon',
      'song-jasmine',
      'song-elise',
      'song-moonlight',
      'song-gymnopedie',
      'song-lawrence',
    ]);
    const themes = SONG_PRESETS.map((s) => s.visualTheme);
    expect(themes).toEqual([
      'cathedral',
      'lotus',
      'clockwork',
      'moonlight',
      'salon',
      'winter',
    ]);
    expect(new Set(themes).size).toBe(6);
    expect(PRESETS).toHaveLength(6);
    expect(ALL_SCENES).toHaveLength(12);
    expect(getPresetById('song-lawrence').score?.loopBeats).toBe(112);
  });

  it.each(SONG_PRESETS.map((s) => [s.id, s] as const))(
    'song "%s" satisfies relay-mirror geometry, bounds, crystal spacing, and URL hash round-trip',
    (_id, song) => {
      expect(song.category).toBe('song');
      expect(song.score).toBeDefined();

      const crystals = song.elements.filter((e): e is CrystalElement => e.kind === 'crystal');
      const prisms = song.elements.filter((e): e is PrismElement => e.kind === 'prism');
      expect(crystals.length).toBeGreaterThanOrEqual(10);
      expect(prisms.length).toBeGreaterThanOrEqual(1);

      for (const c of crystals) {
        expect(c.x).toBeGreaterThanOrEqual(80);
        expect(c.x).toBeLessThanOrEqual(1120);
        expect(c.y).toBeGreaterThanOrEqual(100);
        expect(c.y).toBeLessThanOrEqual(650);
        expect(c.absorb).toBe(false);
        expect(typeof c.fixedMidi).toBe('number');
      }

      // No overlapping crystals
      for (let i = 0; i < crystals.length; i++) {
        for (let j = i + 1; j < crystals.length; j++) {
          const dist = Math.hypot(crystals[i].x - crystals[j].x, crystals[i].y - crystals[j].y);
          expect(dist).toBeGreaterThan(crystals[i].radius + crystals[j].radius + 2);
        }
      }

      // Verify every track uses a gimbal relay mirror and distinct crystal angles from mirror
      const score = song.score!;
      for (const track of score.tracks) {
        const emitter = song.elements.find((e) => e.id === track.emitterId);
        expect(emitter?.kind).toBe('emitter');
        if (emitter?.kind === 'emitter') {
          expect(emitter.rayCount).toBe(1);
          expect(emitter.spread).toBe(0);
          expect(emitter.beamWidth).toBe(0);
        }

        expect(track.relayMirrorId).toBeDefined();
        const mirror = song.elements.find(
          (e): e is MirrorElement => e.kind === 'mirror' && e.id === track.relayMirrorId,
        );
        expect(mirror).toBeDefined();
        expect(mirror!.length).toBeGreaterThanOrEqual(64);
        expect(mirror!.length).toBeLessThanOrEqual(76);
        expect(mirror!.doubleSided).toBe(true);
        expect(mirror!.reflectivity).toBeCloseTo(0.98, 2);
      }

      // Hash round-trip preserves category, visualTheme, score, and fixedMidi
      const hash = encodeSceneToHash(song);
      const decoded = decodeSceneFromHash(hash);
      expect(decoded).toEqual(song);
      expect(decoded?.visualTheme).toBe(song.visualTheme);
    },
  );

  it.each(SONG_PRESETS.map((s) => [s.id, s] as const))(
    'simulates "%s" at 60fps via gimbal mirror relays: 100% note accuracy, 0 stray triggers, >= 2 bounces, prism dispersion',
    (_id, song) => {
      const score = song.score!;
      const audio = new HeliophoneAudio(song.settings);
      const crystalsById = new Map(
        song.elements
          .filter((e): e is CrystalElement => e.kind === 'crystal')
          .map((c) => [c.id, c]),
      );

      const expectedCounts = new Map<string, number>();
      for (const track of score.tracks) {
        for (const n of track.notes) {
          expectedCounts.set(n.crystalId, (expectedCounts.get(n.crystalId) ?? 0) + 1);
        }
      }

      const triggeredCounts = new Map<string, number>();
      const loopSec = (score.loopBeats * 60) / score.bpm;
      const dt = 1 / 60;
      const totalFrames = Math.ceil(loopSec / dt);

      let maxSegments = 0;
      let maxDepth = 0;
      let dispersedSpectralFrames = 0;

      for (let frame = 0; frame < totalFrames; frame++) {
        const t = frame * dt;
        const frameRes = applyOpticalScore(song.elements, score, t);
        const trace = traceScene(frameRes.elements, song.settings, t);
        maxSegments = Math.max(maxSegments, trace.segments.length);
        for (const seg of trace.segments) {
          if (seg.depth > maxDepth) maxDepth = seg.depth;
        }
        if (trace.segments.some((s) => s.depth >= 2 && s.wavelength !== 550)) {
          dispersedSpectralFrames++;
        }

        const events = audio.updateCrystals(trace.crystals, frameRes.elements, t * 1000, {
          sustainedRetrigger: false,
        });

        for (const ev of events) {
          const crystal = crystalsById.get(ev.crystalId);
          expect(crystal).toBeDefined();
          expect(ev.frequencyHz).toBeCloseTo(midiToFreq(crystal!.fixedMidi!), 4);
          expect(expectedCounts.has(ev.crystalId)).toBe(true);
          triggeredCounts.set(ev.crystalId, (triggeredCounts.get(ev.crystalId) ?? 0) + 1);
        }
      }

      for (const [cid, expCount] of expectedCounts.entries()) {
        expect(triggeredCounts.get(cid) ?? 0).toBe(expCount);
      }
      for (const cid of triggeredCounts.keys()) {
        expect(expectedCounts.has(cid)).toBe(true);
      }

      expect(maxDepth).toBeGreaterThanOrEqual(2);
      expect(maxSegments).toBeGreaterThanOrEqual(20);
      expect(dispersedSpectralFrames).toBeGreaterThan(10);

      audio.dispose();
    },
  );
});
