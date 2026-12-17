import { describe, expect, it } from 'vitest';
import { HeliophoneAudio, midiToFreq } from '../audio';
import { applyOpticalScore, traceScene } from '../optics';
import type { CrystalElement, PrismElement } from '../types';
import {
  ALL_SCENES,
  PRESETS,
  SONG_PRESETS,
  decodeSceneFromHash,
  encodeSceneToHash,
  getPresetById,
} from './scenes';

describe('Optical Songbook presets & 60fps score simulation', () => {
  it('exports all 6 songs and combines them cleanly with 6 sandboxes in ALL_SCENES', () => {
    expect(SONG_PRESETS.map((s) => s.id)).toEqual([
      'song-canon',
      'song-jasmine',
      'song-elise',
      'song-moonlight',
      'song-gymnopedie',
      'song-lawrence',
    ]);
    expect(PRESETS).toHaveLength(6);
    expect(ALL_SCENES).toHaveLength(12);
    expect(getPresetById('song-canon').id).toBe('song-canon');
    expect(getPresetById('song-lawrence').id).toBe('song-lawrence');
    expect(getPresetById('does-not-exist').id).toBe('cathedral');
  });

  it.each(SONG_PRESETS.map((s) => [s.id, s] as const))(
    'song "%s" satisfies crystal spacing, bounds, and URL hash round-trip',
    (_id, song) => {
      expect(song.category).toBe('song');
      expect(song.score).toBeDefined();

      const crystals = song.elements.filter((e): e is CrystalElement => e.kind === 'crystal');
      const prisms = song.elements.filter((e): e is PrismElement => e.kind === 'prism');
      expect(crystals.length).toBeGreaterThanOrEqual(10);
      expect(prisms.length).toBeGreaterThanOrEqual(2);

      for (const c of crystals) {
        expect(c.x).toBeGreaterThanOrEqual(70);
        expect(c.x).toBeLessThanOrEqual(1130);
        expect(c.y).toBeGreaterThanOrEqual(90);
        expect(c.y).toBeLessThanOrEqual(660);
        expect(c.radius).toBeGreaterThanOrEqual(19);
        expect(c.radius).toBeLessThanOrEqual(21);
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

      // Verify angular spacing >= 0.16 rad per track
      const score = song.score!;
      for (const track of score.tracks) {
        const emitter = song.elements.find((e) => e.id === track.emitterId)!;
        expect(emitter.kind).toBe('emitter');
        if (emitter.kind === 'emitter') {
          expect(emitter.rayCount).toBe(1);
          expect(emitter.spread).toBe(0);
          expect(emitter.beamWidth).toBe(0);
        }
        const trackCrystalIds = [...new Set(track.notes.map((n) => n.crystalId))];
        const angles = trackCrystalIds
          .map((cid) => {
            const c = crystals.find((el) => el.id === cid)!;
            return Math.atan2(c.y - emitter.y, c.x - emitter.x);
          })
          .sort((a, b) => a - b);

        for (let i = 1; i < angles.length; i++) {
          expect(angles[i] - angles[i - 1]).toBeGreaterThanOrEqual(0.159);
        }
      }

      // Hash round-trip preserves category, score, and fixedMidi
      const hash = encodeSceneToHash(song);
      const decoded = decodeSceneFromHash(hash);
      expect(decoded).toEqual(song);
      expect(decoded?.category).toBe('song');
      expect(decoded?.score?.title).toBe(song.score?.title);
    },
  );

  it.each(SONG_PRESETS.map((s) => [s.id, s] as const))(
    'simulates "%s" at 60fps: exact crystal triggers, exact frequencies, zero stray triggers, rich prism dispersion',
    (_id, song) => {
      const score = song.score!;
      const audio = new HeliophoneAudio(song.settings);
      const crystalsById = new Map(
        song.elements
          .filter((e): e is CrystalElement => e.kind === 'crystal')
          .map((c) => [c.id, c]),
      );

      // Build expected sequence of scheduled notes (ordered by beat, then track index)
      const scheduledNotes: Array<{ beat: number; crystalId: string; expectedFreq: number }> = [];
      for (const track of score.tracks) {
        for (const n of track.notes) {
          const c = crystalsById.get(n.crystalId)!;
          scheduledNotes.push({
            beat: n.beat,
            crystalId: n.crystalId,
            expectedFreq: midiToFreq(c.fixedMidi!),
          });
        }
      }

      const loopSec = (score.loopBeats * 60) / score.bpm;
      const dt = 1 / 60;
      const triggeredCounts = new Map<string, number>();
      const expectedCounts = new Map<string, number>();
      for (const sn of scheduledNotes) {
        expectedCounts.set(sn.crystalId, (expectedCounts.get(sn.crystalId) ?? 0) + 1);
      }

      let maxSegments = 0;
      let dispersedSpectralCount = 0;

      // Simulate one full loop cleanly starting from t = 0
      const totalFrames = Math.ceil(loopSec / dt);
      for (let frame = 0; frame < totalFrames; frame++) {
        const t = frame * dt;
        const frameRes = applyOpticalScore(song.elements, score, t);
        const trace = traceScene(frameRes.elements, song.settings, t);
        maxSegments = Math.max(maxSegments, trace.segments.length);

        // Count refracted spectral rays (depth >= 2, distinct wavelengths)
        if (trace.segments.some((s) => s.depth >= 2 && s.wavelength !== 550)) {
          dispersedSpectralCount++;
        }

        const events = audio.updateCrystals(trace.crystals, frameRes.elements, t * 1000, {
          sustainedRetrigger: false,
        });

        for (const ev of events) {
          const crystal = crystalsById.get(ev.crystalId);
          expect(crystal).toBeDefined();
          // Exact pitch frequency verification
          expect(ev.frequencyHz).toBeCloseTo(midiToFreq(crystal!.fixedMidi!), 4);
          // Zero stray triggers: triggered crystal must be scheduled in this song
          expect(expectedCounts.has(ev.crystalId)).toBe(true);
          triggeredCounts.set(ev.crystalId, (triggeredCounts.get(ev.crystalId) ?? 0) + 1);
        }
      }

      // Every scheduled note count matches actual triggered count per crystal
      for (const [cid, expCount] of expectedCounts.entries()) {
        expect(triggeredCounts.get(cid) ?? 0).toBe(expCount);
      }

      // No unscheduled crystal ever triggered
      for (const cid of triggeredCounts.keys()) {
        expect(expectedCounts.has(cid)).toBe(true);
      }

      // Rich dispersed prism beams observed
      expect(maxSegments).toBeGreaterThanOrEqual(20);
      expect(dispersedSpectralCount).toBeGreaterThan(10);

      audio.dispose();
    },
  );
});
