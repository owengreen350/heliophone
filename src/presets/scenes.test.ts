import { describe, expect, it } from 'vitest';
import { traceScene } from '../optics';
import { BENCH_HEIGHT, BENCH_WIDTH, type ElementKind } from '../types';
import {
  PRESETS,
  createDefaultElement,
  decodeSceneFromHash,
  encodeSceneToHash,
  getPresetById,
} from './scenes';

const MUSICAL_PRESET_IDS = ['cathedral', 'pendulum', 'diamond', 'galaxies', 'waterfall'];

describe('presets & scene utilities', () => {
  it('contains all 6 presets within 1200x760 virtual bench bounds', () => {
    const ids = PRESETS.map((p) => p.id);
    expect(ids).toEqual(['cathedral', 'pendulum', 'diamond', 'galaxies', 'waterfall', 'studio']);

    for (const preset of PRESETS) {
      expect(preset.elements.length).toBeGreaterThanOrEqual(2);
      for (const el of preset.elements) {
        expect(el.x).toBeGreaterThanOrEqual(0);
        expect(el.x).toBeLessThanOrEqual(BENCH_WIDTH);
        expect(el.y).toBeGreaterThanOrEqual(0);
        expect(el.y).toBeLessThanOrEqual(BENCH_HEIGHT);
      }
    }
  });

  it('returns cloned presets via getPresetById and falls back cleanly', () => {
    const c1 = getPresetById('cathedral');
    const c2 = getPresetById('cathedral');
    expect(c1.id).toBe('cathedral');
    c1.elements[0].x = 999;
    expect(c2.elements[0].x).not.toBe(999);

    const fallback = getPresetById('nonexistent');
    expect(fallback.id).toBe('cathedral');
  });

  it('creates valid default elements for all 8 optical kinds', () => {
    const kinds: ElementKind[] = [
      'emitter',
      'prism',
      'mirror',
      'curved-mirror',
      'lens',
      'splitter',
      'chopper',
      'crystal',
    ];
    for (const kind of kinds) {
      const el = createDefaultElement(kind, 600, 380);
      expect(el.kind).toBe(kind);
      expect(el.x).toBe(600);
      expect(el.y).toBe(380);
    }
  });

  it('roundtrips scenes cleanly through URL-safe hash encoding', () => {
    const original = getPresetById('diamond');
    const hash = encodeSceneToHash(original);
    expect(hash.startsWith('#scene=')).toBe(true);
    expect(hash.slice('#scene='.length)).not.toMatch(/[+/=]/);
    const decoded = decodeSceneFromHash(hash);
    expect(decoded).toEqual(original);
    expect(decodeSceneFromHash('')).toBeNull();
    expect(decodeSceneFromHash('#scene=invalid!!!')).toBeNull();
  });

  it.each(MUSICAL_PRESET_IDS)(
    'musical preset "%s" traces >= 20 segments and illuminates >= 3 distinct crystals over t=0..8s',
    (presetId) => {
      const scene = getPresetById(presetId);
      const illuminatedCrystals = new Set<string>();
      let maxSegments = 0;

      for (let t = 0; t <= 8.0 + 1e-6; t += 0.25) {
        const res = traceScene(scene.elements, scene.settings, t);
        if (res.segments.length > maxSegments) {
          maxSegments = res.segments.length;
        }
        for (const [crystalId, info] of Object.entries(res.crystals)) {
          if (info.energy >= 0.08) {
            illuminatedCrystals.add(crystalId);
          }
        }
      }

      expect(maxSegments).toBeGreaterThanOrEqual(20);
      expect(illuminatedCrystals.size).toBeGreaterThanOrEqual(3);
    },
  );
});
