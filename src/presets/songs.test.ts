import { describe, expect, it } from 'vitest';
import { HeliophoneAudio, midiToFreq } from '../audio';
import { applyOpticalScore, traceScene } from '../optics';
import type { CrystalElement, ElementKind, MirrorElement } from '../types';
import {
  ALL_SCENES,
  PRESETS,
  SONG_PRESETS,
  decodeSceneFromHash,
  encodeSceneToHash,
  getPresetById,
} from './scenes';

describe('Optical Songbook 7-song continuous relay sculptures & 60fps simulation', () => {
  it('exports all 7 songs with unique visual themes and 13 total scenes', () => {
    expect(SONG_PRESETS.map((s) => s.id)).toEqual([
      'song-canon',
      'song-jasmine',
      'song-elise',
      'song-moonlight',
      'song-gymnopedie',
      'song-lawrence',
      'song-silence',
    ]);
    const themes = SONG_PRESETS.map((s) => s.visualTheme);
    expect(themes).toEqual([
      'cathedral',
      'lotus',
      'clockwork',
      'moonlight',
      'salon',
      'winter',
      'ember',
    ]);
    expect(new Set(themes).size).toBe(7);
    expect(PRESETS).toHaveLength(6);
    expect(ALL_SCENES).toHaveLength(13);
    expect(getPresetById('song-lawrence').score?.loopBeats).toBe(468);
    expect(getPresetById('song-lawrence').score?.tracks).toHaveLength(4);
    expect(getPresetById('song-silence').score?.loopBeats).toBe(138);
    expect(getPresetById('song-silence').score?.tracks).toHaveLength(4);
  });

  it('uses all 8 ElementKinds in Lawrence & Call of Silence with widely spread relay mirrors (> 350px)', () => {
    const ALL_KINDS: ElementKind[] = [
      'emitter',
      'prism',
      'mirror',
      'curved-mirror',
      'lens',
      'splitter',
      'chopper',
      'crystal',
    ];

    for (const songId of ['song-lawrence', 'song-silence']) {
      const song = getPresetById(songId);
      const kinds = new Set(song.elements.map((e) => e.kind));
      for (const kind of ALL_KINDS) {
        expect(kinds.has(kind)).toBe(true);
      }

      const relayMirrors = song.score!.tracks.map((tr) =>
        song.elements.find((e): e is MirrorElement => e.kind === 'mirror' && e.id === tr.relayMirrorId),
      );
      let maxDist = 0;
      for (let i = 0; i < relayMirrors.length; i++) {
        for (let j = i + 1; j < relayMirrors.length; j++) {
          const d = Math.hypot(
            relayMirrors[i]!.x - relayMirrors[j]!.x,
            relayMirrors[i]!.y - relayMirrors[j]!.y,
          );
          if (d > maxDist) maxDist = d;
        }
      }
      expect(maxDist).toBeGreaterThan(350);
    }

    for (const songId of [
      'song-canon',
      'song-jasmine',
      'song-elise',
      'song-moonlight',
      'song-gymnopedie',
    ]) {
      const song = getPresetById(songId);
      const kinds = new Set(song.elements.map((e) => e.kind));
      expect(kinds.has('lens')).toBe(true);
      expect(kinds.has('splitter')).toBe(true);
    }
  });

  it.each(SONG_PRESETS.map((s) => s.id))(
    'song "%s" has >= 5 outer prisms/curved mirrors, valid relay mirrors, non-overlapping crystals, and hash round-trip',
    (id) => {
      const song = getPresetById(id);
      expect(song.category).toBe('song');
      expect(song.score).toBeDefined();

      const crystals = song.elements.filter((e): e is CrystalElement => e.kind === 'crystal');
      const outerOptics = song.elements.filter(
        (e) => e.kind === 'prism' || e.kind === 'curved-mirror',
      );
      expect(crystals.length).toBeGreaterThanOrEqual(10);
      expect(outerOptics.length).toBeGreaterThanOrEqual(5);

      for (const c of crystals) {
        expect(c.x).toBeGreaterThanOrEqual(80);
        expect(c.x).toBeLessThanOrEqual(1120);
        expect(c.y).toBeGreaterThanOrEqual(100);
        expect(c.y).toBeLessThanOrEqual(650);
        expect(c.absorb).toBe(false);
        expect(typeof c.fixedMidi).toBe('number');
      }

      for (let i = 0; i < crystals.length; i++) {
        for (let j = i + 1; j < crystals.length; j++) {
          const dist = Math.hypot(crystals[i].x - crystals[j].x, crystals[i].y - crystals[j].y);
          expect(dist).toBeGreaterThan(crystals[i].radius + crystals[j].radius + 2);
        }
      }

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

      const hash = encodeSceneToHash(song);
      const decoded = decodeSceneFromHash(hash);
      expect(decoded).toEqual(song);
      expect(decoded?.visualTheme).toBe(song.visualTheme);
    },
  );

  it.each(SONG_PRESETS.map((s) => s.id))(
    'simulates "%s" at 60fps: continuous always-on beams, 100% note accuracy, 0 stray triggers, >= 2 bounces, prism dispersion',
    async (id) => {
      const song = getPresetById(id);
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

      let minSegments = Infinity;
      let maxSegments = 0;
      let maxDepth = 0;
      let dispersedSpectralFrames = 0;

      for (let frame = 0; frame < totalFrames; frame++) {
        if (frame > 0 && frame % 2000 === 0) {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
        const t = frame * dt;
        const frameRes = applyOpticalScore(song.elements, score, t);
        const trace = traceScene(frameRes.elements, song.settings, t);
        minSegments = Math.min(minSegments, trace.segments.length);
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

      const diffs: string[] = [];
      for (const [cid, expCount] of expectedCounts.entries()) {
        const got = triggeredCounts.get(cid) ?? 0;
        if (got !== expCount) diffs.push(`${cid}: got ${got}, exp ${expCount}`);
      }
      for (const cid of triggeredCounts.keys()) {
        if (!expectedCounts.has(cid)) diffs.push(`stray ${cid}: got ${triggeredCounts.get(cid)}`);
      }
      expect({ maxSegments, diffs }).toEqual({
        maxSegments: expect.any(Number),
        diffs: [],
      });

      // Beams stay continuously alive across all frames (no black blinking) and stay < 350 segs/frame
      expect(minSegments).toBeGreaterThanOrEqual(score.tracks.length);
      expect(maxSegments).toBeGreaterThanOrEqual(20);
      expect(maxSegments).toBeLessThan(350);
      expect(maxDepth).toBeGreaterThanOrEqual(2);
      expect(dispersedSpectralFrames).toBeGreaterThan(10);

      audio.dispose();
    },
    60_000,
  );
});
