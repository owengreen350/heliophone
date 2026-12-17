import { describe, expect, it } from 'vitest';
import type {
  ChopperElement,
  CrystalElement,
  CurvedMirrorElement,
  EmitterElement,
  LensElement,
  MirrorElement,
  OpticalScore,
  PrismElement,
  SceneSettings,
  SplitterElement,
} from '../types';
import {
  applyOpticalScore,
  cauchyIndex,
  getElementAngleAtTime,
  getPrismVertices,
  sampleSpectrum,
  traceScene,
  wavelengthToRgb,
} from './index';

const BASE_SETTINGS: SceneSettings = {
  scale: 'lydian',
  rootMidi: 60,
  reverbMix: 0.4,
  bloomStrength: 0.85,
  spectralBands: 7,
  maxBounces: 12,
};

function makeEmitter(overrides: Partial<EmitterElement> = {}): EmitterElement {
  return {
    id: 'emit-1',
    kind: 'emitter',
    x: 100,
    y: 380,
    angle: 0,
    angularSpeed: 0,
    spectrum: 'monochrome',
    wavelength: 550,
    intensity: 1,
    spread: 0,
    rayCount: 1,
    beamWidth: 0,
    pulseHz: 0,
    ...overrides,
  };
}

describe('spectrum utilities', () => {
  it('converts wavelengths to 0..255 sRGB and sums white bands to warm white', () => {
    const violet = wavelengthToRgb(410);
    const green = wavelengthToRgb(540);
    const red = wavelengthToRgb(660);

    expect(violet.b).toBeGreaterThan(violet.g);
    expect(green.g).toBeGreaterThan(green.b);
    expect(red.r).toBeGreaterThan(200);
    expect(red.g).toBe(0);

    const bands = sampleSpectrum('white', 550, 7);
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    for (const band of bands) {
      const c = wavelengthToRgb(band.wavelength);
      rSum += c.r * band.weight;
      gSum += c.g * band.weight;
      bSum += c.b * band.weight;
    }
    // Additive white-band mix should be luminous and balanced across R, G, B.
    expect(rSum).toBeGreaterThan(100);
    expect(gSum).toBeGreaterThan(100);
    expect(bSum).toBeGreaterThan(80);
  });

  it('computes Cauchy dispersion index monotonically with shorter wavelengths', () => {
    const nViolet = cauchyIndex(410, 1.54, 0.14);
    const nGreen = cauchyIndex(550, 1.54, 0.14);
    const nRed = cauchyIndex(670, 1.54, 0.14);

    expect(nGreen).toBeCloseTo(1.54, 6);
    expect(nViolet).toBeGreaterThan(nGreen);
    expect(nGreen).toBeGreaterThan(nRed);
  });

  it('samples spectrum ranges accurately', () => {
    const white = sampleSpectrum('white', 550, 7);
    expect(white).toHaveLength(7);
    expect(white[0].wavelength).toBeCloseTo(410, 5);
    expect(white[6].wavelength).toBeCloseTo(670, 5);

    const warm = sampleSpectrum('warm', 550, 5);
    expect(warm[0].wavelength).toBeCloseTo(540, 5);
    expect(warm[4].wavelength).toBeCloseTo(675, 5);

    const cool = sampleSpectrum('cool', 550, 5);
    expect(cool[0].wavelength).toBeCloseTo(405, 5);
    expect(cool[4].wavelength).toBeCloseTo(535, 5);

    const mono = sampleSpectrum('monochrome', 612, 9);
    expect(mono).toEqual([{ wavelength: 612, weight: 1 }]);
  });
});

describe('geometry and raytracer physics', () => {
  it('rotates element angles linearly with time and generates prism vertices', () => {
    const prism: PrismElement = {
      id: 'p1',
      kind: 'prism',
      x: 500,
      y: 380,
      angle: 0.25,
      angularSpeed: 0.5,
      shape: 'equilateral',
      size: 100,
      refractiveIndex: 1.54,
      dispersion: 0.12,
    };
    expect(getElementAngleAtTime(prism, 2)).toBeCloseTo(1.25, 6);
    expect(getPrismVertices(prism, 0)).toHaveLength(3);
    expect(getPrismVertices({ ...prism, shape: 'diamond' }, 0)).toHaveLength(4);
  });

  it('reflects rays at exact law of reflection angles and respects single-sided backing', () => {
    const emitter = makeEmitter({ x: 100, y: 380, angle: 0 });
    const mirror45: MirrorElement = {
      id: 'm1',
      kind: 'mirror',
      x: 400,
      y: 380,
      angle: Math.PI / 4,
      angularSpeed: 0,
      length: 140,
      doubleSided: true,
      reflectivity: 0.95,
    };

    const res = traceScene([emitter, mirror45], BASE_SETTINGS, 0);
    expect(res.segments.length).toBe(2);
    const reflected = res.segments[1];
    expect(reflected.x1).toBeCloseTo(400, 1);
    expect(reflected.y1).toBeCloseTo(380, 1);
    // Horizontal ray hitting 45° mirror reflects straight downward (+y).
    const dx = reflected.x2 - reflected.x1;
    const dy = reflected.y2 - reflected.y1;
    expect(Math.abs(dx)).toBeLessThan(1e-3);
    expect(dy).toBeGreaterThan(200);
    expect(reflected.intensity).toBeCloseTo(0.95, 4);

    // Single-sided mirror: front normal is (-sin(a), cos(a)).
    // With angle = -PI/2, front normal is (+1, 0), so ray traveling (+1, 0) hits the back side.
    const backMirror: MirrorElement = {
      ...mirror45,
      angle: -Math.PI / 2,
      doubleSided: false,
    };
    const backRes = traceScene([emitter, backMirror], BASE_SETTINGS, 0);
    expect(backRes.segments).toHaveLength(1);
    expect(backRes.segments[0].x2).toBeCloseTo(400, 1);
  });

  it('satisfies Snells law and disperses violet more strongly than red through a prism', () => {
    const prism: PrismElement = {
      id: 'p1',
      kind: 'prism',
      x: 420,
      y: 380,
      angle: 0.25,
      angularSpeed: 0,
      shape: 'equilateral',
      size: 130,
      refractiveIndex: 1.54,
      dispersion: 0.14,
    };

    const violetEmitter = makeEmitter({ wavelength: 410 });
    const redEmitter = makeEmitter({ wavelength: 670 });

    const resViolet = traceScene([violetEmitter, prism], BASE_SETTINGS, 0);
    const resRed = traceScene([redEmitter, prism], BASE_SETTINGS, 0);

    // Pick the interior refracted ray and final exiting air ray for Snell's law & dispersion checks.
    const insideViolet = resViolet.segments.find((s) => s.depth === 1 && s.insideGlass)!;
    const exitViolet = resViolet.segments.find((s) => s.depth === 2 && !s.insideGlass)!;
    const exitRed = resRed.segments.find((s) => s.depth === 2 && !s.insideGlass)!;

    expect(insideViolet).toBeDefined();
    expect(exitViolet).toBeDefined();
    expect(exitRed).toBeDefined();

    // Verify exact Snell's law on entry face: n1 * sin(theta1) = n2 * sin(theta2).
    const verts = getPrismVertices(prism, prism.angle);
    const edgeDx = verts[0].x - verts[2].x;
    const edgeDy = verts[0].y - verts[2].y;
    const edgeLen = Math.hypot(edgeDx, edgeDy);
    // Outward normal of left face (v2 -> v0)
    const nx = -edgeDy / edgeLen;
    const ny = edgeDx / edgeLen;
    const d1x = 1;
    const d1y = 0;
    const d2Len = Math.hypot(insideViolet.x2 - insideViolet.x1, insideViolet.y2 - insideViolet.y1);
    const d2x = (insideViolet.x2 - insideViolet.x1) / d2Len;
    const d2y = (insideViolet.y2 - insideViolet.y1) / d2Len;
    const sinTheta1 = Math.abs(d1x * ny - d1y * nx);
    const sinTheta2 = Math.abs(d2x * ny - d2y * nx);
    const nViolet = cauchyIndex(410, prism.refractiveIndex, prism.dispersion);
    expect(sinTheta1 / sinTheta2).toBeCloseTo(nViolet, 3);

    const angleViolet = Math.atan2(exitViolet.y2 - exitViolet.y1, exitViolet.x2 - exitViolet.x1);
    const angleRed = Math.atan2(exitRed.y2 - exitRed.y1, exitRed.x2 - exitRed.x1);

    // Upright equilateral prism bends horizontal rays downward (+angle), violet > red.
    expect(angleViolet).toBeGreaterThan(angleRed);
    expect(angleRed).toBeGreaterThan(0.1);
  });

  it('exhibits Total Internal Reflection inside a 45-45-90 right-angle prism', () => {
    const emitter = makeEmitter({ x: 100, y: 380, angle: 0 });
    const rightPrism: PrismElement = {
      id: 'p-tir',
      kind: 'prism',
      x: 400,
      y: 380,
      angle: 0,
      angularSpeed: 0,
      shape: 'right',
      size: 120,
      refractiveIndex: 1.6,
      dispersion: 0,
    };

    const res = traceScene([emitter, rightPrism], BASE_SETTINGS, 0);
    // Ray enters vertical leg straight, hits 45° hypotenuse (critical angle ~38.7° < 45°),
    // undergoes TIR upward, and exits the top horizontal leg straight up (-y).
    const exitRay = res.segments.find((s) => s.depth === 3 && !s.insideGlass);
    expect(exitRay).toBeDefined();
    const dx = exitRay!.x2 - exitRay!.x1;
    const dy = exitRay!.y2 - exitRay!.y1;
    expect(Math.abs(dx)).toBeLessThan(1e-2);
    expect(dy).toBeLessThan(-100);
  });

  it('converges off-axis parallel rays through a biconvex lens and diverges through biconcave', () => {
    const topEmitter = makeEmitter({ id: 'e-top', x: 100, y: 320, angle: 0 });
    const botEmitter = makeEmitter({ id: 'e-bot', x: 100, y: 440, angle: 0 });

    const convexLens: LensElement = {
      id: 'l-conv',
      kind: 'lens',
      x: 420,
      y: 380,
      angle: 0,
      angularSpeed: 0,
      lensType: 'convex',
      height: 200,
      curvature: 0.45,
      refractiveIndex: 1.54,
      dispersion: 0,
    };

    const convRes = traceScene([topEmitter, botEmitter, convexLens], BASE_SETTINGS, 0);
    const exitSegments = convRes.segments.filter((s) => s.depth === 2 && !s.insideGlass && s.intensity > 0.2);
    expect(exitSegments).toHaveLength(2);
    // Top ray (y < 380) should bend downward (+dy); bottom ray (y > 380) should bend upward (-dy).
    const topExit = exitSegments.find((s) => s.y1 < 380)!;
    const botExit = exitSegments.find((s) => s.y1 > 380)!;
    expect(topExit.y2 - topExit.y1).toBeGreaterThan(10);
    expect(botExit.y2 - botExit.y1).toBeLessThan(-10);

    const concaveLens: LensElement = { ...convexLens, id: 'l-conc', lensType: 'concave' };
    const concRes = traceScene([topEmitter, botEmitter, concaveLens], BASE_SETTINGS, 0);
    const concExits = concRes.segments.filter((s) => s.depth === 2 && !s.insideGlass && s.intensity > 0.2);
    expect(concExits).toHaveLength(2);
    const concTop = concExits.find((s) => s.y1 < 380)!;
    const concBot = concExits.find((s) => s.y1 > 380)!;
    // Concave diverges: top bends upward (-dy), bottom bends downward (+dy).
    expect(concTop.y2 - concTop.y1).toBeLessThan(-10);
    expect(concBot.y2 - concBot.y1).toBeGreaterThan(10);
  });

  it('focuses off-axis parallel rays with a curved concave mirror', () => {
    const topEmitter = makeEmitter({ id: 'e-top', x: 100, y: 310, angle: 0 });
    const botEmitter = makeEmitter({ id: 'e-bot', x: 100, y: 450, angle: 0 });
    const cmirror: CurvedMirrorElement = {
      id: 'cm-1',
      kind: 'curved-mirror',
      x: 900,
      y: 380,
      angle: Math.PI,
      angularSpeed: 0,
      radius: 220,
      arcSpan: 1.4,
      concave: true,
      reflectivity: 0.96,
    };

    const res = traceScene([topEmitter, botEmitter, cmirror], BASE_SETTINGS, 0);
    const reflections = res.segments.filter((s) => s.depth === 1);
    expect(reflections).toHaveLength(2);

    // Compute x where each reflected ray crosses the optical axis y = 380; should be near R/2 = 110 in front of x=900 (x ~ 790).
    for (const seg of reflections) {
      expect(seg.x2).toBeLessThan(seg.x1);
      const tAxis = (380 - seg.y1) / (seg.y2 - seg.y1);
      const xCross = seg.x1 + tAxis * (seg.x2 - seg.x1);
      expect(xCross).toBeGreaterThan(750);
      expect(xCross).toBeLessThan(820);
    }
  });

  it('passes open chopper slots and terminates beams on opaque chopper blades', () => {
    const emitter = makeEmitter({ x: 100, y: 380, angle: 0 });
    const chopper: ChopperElement = {
      id: 'chop-1',
      kind: 'chopper',
      x: 300,
      y: 380,
      angle: 0,
      angularSpeed: 0,
      radius: 60,
      slots: 4,
      dutyCycle: 0.5,
    };
    const crystal: CrystalElement = {
      id: 'crys-1',
      kind: 'crystal',
      x: 520,
      y: 380,
      angle: 0,
      angularSpeed: 0,
      radius: 28,
      facets: 6,
      octave: 0,
      pitchOffset: 0,
      timbre: 'glass',
      absorb: false,
    };

    // Entry point on left of wheel is at theta = PI.
    // With 4 slots (pitch = PI/2, duty = 0.5 -> open [0, PI/4) mod PI/2):
    // At angle = 0: theta_rel = PI, PI mod (PI/2) = 0 -> OPEN SLOT!
    const openRes = traceScene([emitter, chopper, crystal], BASE_SETTINGS, 0);
    expect(openRes.crystals['crys-1']?.energy).toBeGreaterThan(0.5);

    // Rotate chopper by -3*PI/8: theta_rel = PI + 3*PI/8 -> mod (PI/2) = 3*PI/8 > PI/4 -> OPAQUE BLADE!
    const blockedChopper: ChopperElement = { ...chopper, angle: -((3 * Math.PI) / 8) };
    const blockedRes = traceScene([emitter, blockedChopper, crystal], BASE_SETTINGS, 0);
    expect(blockedRes.crystals['crys-1']).toBeUndefined();
    expect(blockedRes.segments).toHaveLength(1);
    expect(blockedRes.segments[0].x2).toBeCloseTo(240, 1);
  });

  it('splits beam energy across splitter and accumulates crystal illumination', () => {
    const emitter = makeEmitter({ x: 100, y: 380, angle: 0 });
    const splitter: SplitterElement = {
      id: 'sp-1',
      kind: 'splitter',
      x: 350,
      y: 380,
      angle: Math.PI / 4,
      angularSpeed: 0,
      length: 120,
      ratio: 0.4,
    };
    const crysReflected: CrystalElement = {
      id: 'crys-refl',
      kind: 'crystal',
      x: 350,
      y: 580,
      angle: 0,
      angularSpeed: 0,
      radius: 28,
      facets: 6,
      octave: 0,
      pitchOffset: 0,
      timbre: 'glass',
      absorb: false,
    };
    const crysTransmitted: CrystalElement = {
      id: 'crys-trans',
      kind: 'crystal',
      x: 650,
      y: 380,
      angle: 0,
      angularSpeed: 0,
      radius: 28,
      facets: 6,
      octave: 0,
      pitchOffset: 0,
      timbre: 'bowl',
      absorb: true,
    };

    const res = traceScene([emitter, splitter, crysReflected, crysTransmitted], BASE_SETTINGS, 0);
    expect(res.crystals['crys-refl']?.energy).toBeCloseTo(0.4, 3);
    expect(res.crystals['crys-trans']?.energy).toBeCloseTo(0.6, 3);

    // Non-absorbing crystal transmits 0.78x energy onward; absorbing crystal stops it.
    const crysBehindAbsorb: CrystalElement = {
      ...crysTransmitted,
      id: 'crys-behind-abs',
      x: 820,
      y: 380,
    };
    const resAbsorb = traceScene(
      [emitter, splitter, crysTransmitted, crysBehindAbsorb],
      BASE_SETTINGS,
      0,
    );
    expect(resAbsorb.crystals['crys-behind-abs']).toBeUndefined();

    const crysPassThrough: CrystalElement = { ...crysTransmitted, absorb: false };
    const resPass = traceScene(
      [emitter, splitter, crysPassThrough, crysBehindAbsorb],
      BASE_SETTINGS,
      0,
    );
    expect(resPass.crystals['crys-behind-abs']?.energy).toBeCloseTo(0.6 * 0.78, 3);
  });

  it('modulates emitter intensity with pulseHz and fans multiple spatial rays across beamWidth', () => {
    const pulsed = makeEmitter({
      rayCount: 3,
      beamWidth: 20,
      spread: 0.1,
      pulseHz: 1,
    });

    const atZero = traceScene([pulsed], BASE_SETTINGS, 0);
    const atPeak = traceScene([pulsed], BASE_SETTINGS, 0.25);
    const atTrough = traceScene([pulsed], BASE_SETTINGS, 0.75);

    expect(atZero.segments).toHaveLength(3);
    expect(atPeak.segments).toHaveLength(3);
    expect(atTrough.segments).toHaveLength(0);
    expect(atPeak.segments[0].intensity).toBeGreaterThan(atZero.segments[0].intensity * 1.5);
    expect(atZero.segments[0].y1).toBeCloseTo(370, 5);
    expect(atZero.segments[1].y1).toBeCloseTo(380, 5);
    expect(atZero.segments[2].y1).toBeCloseTo(390, 5);
  });
});

describe('optical score choreography', () => {
  const emitter = makeEmitter({ id: 'score-emit', x: 200, y: 380, angularSpeed: 0.5 });
  const crysA: CrystalElement = {
    id: 'crys-a',
    kind: 'crystal',
    x: 600,
    y: 220,
    angle: 0,
    angularSpeed: 0,
    radius: 20,
    facets: 6,
    octave: 0,
    pitchOffset: 0,
    timbre: 'celesta',
    absorb: false,
    fixedMidi: 72,
  };
  const crysB: CrystalElement = {
    ...crysA,
    id: 'crys-b',
    x: 600,
    y: 540,
    fixedMidi: 76,
  };

  const score: OpticalScore = {
    title: 'Test Etude',
    composer: 'Test',
    bpm: 120, // 2 beats per second -> 0.5s per beat
    loopBeats: 4,
    tracks: [
      {
        emitterId: 'score-emit',
        gapBeats: 0.1,
        notes: [
          { beat: 0, duration: 0.5, crystalId: 'crys-a', velocity: 0.9, wavelength: 480 },
          { beat: 0.5, duration: 0.5, crystalId: 'crys-a', velocity: 0.8 },
          { beat: 2, duration: 1, crystalId: 'crys-b', velocity: 1.0 },
        ],
      },
    ],
  };

  it('passes through unchanged elements when no score is present', () => {
    const els = [emitter, crysA];
    const res = applyOpticalScore(els, undefined, 1.5);
    expect(res.elements).toBe(els);
    expect(res.currentBeat).toBe(0);
    expect(res.progress).toBe(0);
    expect(res.activeCrystalIds).toEqual([]);
  });

  it('aims accurately during beat focus and propagates coherence into CrystalIllumination.resonantEnergy', () => {
    // Beat 0.05 (t = 0.025s at 120 BPM) is inside focusBeats of note 1 on crys-a.
    const frame = applyOpticalScore([emitter, crysA, crysB], score, 0.025);
    expect(frame.currentBeat).toBeCloseTo(0.05, 6);
    expect(frame.progress).toBeCloseTo(0.0125, 6);
    expect(frame.activeCrystalIds).toEqual(['crys-a']);

    const patchedEmitter = frame.elements[0] as EmitterElement;
    expect(patchedEmitter.angularSpeed).toBe(0);
    expect(patchedEmitter.wavelength).toBe(480);
    expect(patchedEmitter.coherence).toBe(1);
    expect(patchedEmitter.intensity).toBeGreaterThan(0.8);

    const traced = traceScene(frame.elements, BASE_SETTINGS, 0.025);
    expect(traced.crystals['crys-a']?.energy).toBeGreaterThan(0.7);
    expect(traced.crystals['crys-a']?.resonantEnergy).toBeCloseTo(
      traced.crystals['crys-a']!.energy,
      6,
    );
    expect(traced.crystals['crys-b']).toBeUndefined();

    // Explicit coherence = 0 keeps visual energy > 0 while resonantEnergy stays 0.
    const incoherentEmitter = makeEmitter({ ...emitter, coherence: 0 });
    const crysDirect: CrystalElement = { ...crysA, x: 500, y: 380 };
    const tracedIncoh = traceScene([incoherentEmitter, crysDirect], BASE_SETTINGS, 0);
    expect(tracedIncoh.crystals['crys-a']?.energy).toBeGreaterThan(0.5);
    expect(tracedIncoh.crystals['crys-a']?.resonantEnergy).toBe(0);
  });

  it('performs continuous violin-bow oscillation across repeated identical notes with coherence=0 between beats', () => {
    // Note 1 (beat 0, dur 0.5) -> Note 2 (beat 0.5, dur 0.5) both target crys-a.
    // focusBeats = min(0.5*0.42=0.21, max(0.17, 0.13)=0.17, 0.5*0.55=0.275) = 0.17.
    // Midpoint of glide [0.17, 0.5] is beat 0.335 (uGlide = 0.5).
    const angleA = Math.atan2(crysA.y - emitter.y, crysA.x - emitter.x);

    const midBow1 = applyOpticalScore([emitter, crysA, crysB], score, (0.335 * 60) / score.bpm);
    const emBow1 = midBow1.elements[0] as EmitterElement;
    expect(midBow1.activeCrystalIds).toEqual([]);
    expect(emBow1.coherence).toBe(0);
    // Beam remains luminous (intensity > 0) during incoherent bow glide!
    expect(emBow1.intensity).toBeCloseTo(0.44, 2);
    expect(emBow1.angle).toBeCloseTo(angleA + 0.085, 5);
    expect(traceScene(midBow1.elements, BASE_SETTINGS, (0.335 * 60) / score.bpm).segments.length).toBeGreaterThan(0);

    // Note 2 starts at beat 0.5 -> dead-center coherent focus again!
    const reopen = applyOpticalScore([emitter, crysA, crysB], score, (0.501 * 60) / score.bpm);
    const emReopen = reopen.elements[0] as EmitterElement;
    expect(reopen.activeCrystalIds).toEqual(['crys-a']);
    expect(emReopen.coherence).toBe(1);
    expect(emReopen.angle).toBeCloseTo(angleA, 3);
  });

  it('sweeps continuously along s(u) across rests and loop wrap-around without black blinking', () => {
    const angleA = Math.atan2(crysA.y - emitter.y, crysA.x - emitter.x);
    const angleB = Math.atan2(crysB.y - emitter.y, crysB.x - emitter.x);

    // Note 2 (beat 0.5, dur 0.5, crys-a) -> Note 3 (beat 2.0, crys-b): span = 1.5, focusBeats = 0.17.
    const earlySweep = applyOpticalScore([emitter, crysA, crysB], score, (0.9 * 60) / score.bpm);
    const midSweep = applyOpticalScore([emitter, crysA, crysB], score, (1.25 * 60) / score.bpm);
    const lateSweep = applyOpticalScore([emitter, crysA, crysB], score, (1.85 * 60) / score.bpm);

    const earlyEm = earlySweep.elements[0] as EmitterElement;
    const midEm = midSweep.elements[0] as EmitterElement;
    const lateEm = lateSweep.elements[0] as EmitterElement;

    // Beam stays alive (intensity > 0) with coherence = 0 during transition.
    expect(earlyEm.coherence).toBe(0);
    expect(earlyEm.intensity).toBeGreaterThan(0.2);
    expect(midEm.intensity).toBeGreaterThan(0.2);
    expect(lateEm.intensity).toBeGreaterThan(0.2);

    // Verify exact s(uGlide) formula at beat = 1.25 (dtPrev = 0.75, uGlide = (0.75 - 0.17) / (1.5 - 0.17)).
    const uGlide = (0.75 - 0.17) / (1.5 - 0.17);
    const expectedS = 0.5 - 0.5 * Math.cos(Math.PI * Math.pow(uGlide, 1.35));
    expect(midEm.angle).toBeCloseTo(angleA + (angleB - angleA) * expectedS, 5);
    expect(earlyEm.angle).toBeGreaterThan(angleA);
    expect(lateEm.angle).toBeGreaterThan(midEm.angle);
    expect(lateEm.angle).toBeLessThan(angleB);

    // Tail rest across loop wrap-around (beat 3.5 -> wraps from crys-b back toward beat 0 crys-a).
    const tailEarly = applyOpticalScore([emitter, crysA, crysB], score, ((4 + 2.6) * 60) / score.bpm);
    const tailLate = applyOpticalScore([emitter, crysA, crysB], score, ((4 + 3.8) * 60) / score.bpm);
    const tailLateEm = tailLate.elements[0] as EmitterElement;
    expect(tailLate.currentBeat).toBeCloseTo(3.8, 6);
    expect(tailLateEm.intensity).toBeCloseTo(0.44, 2); // dtPrev=1.8 < duration(1)+1.5
    expect(tailLateEm.angle).toBeLessThan((tailEarly.elements[0] as EmitterElement).angle);
    expect(tailLateEm.angle).toBeGreaterThan(angleA);
  });

  it('steers relayMirrorId via law of reflection to hit target crystal and uses mod-pi glide', () => {
    const fixedEmitter = makeEmitter({ id: 'relay-emit', x: 300, y: 500, angle: 0 });
    const relayMirror: MirrorElement = {
      id: 'relay-mirror',
      kind: 'mirror',
      x: 500,
      y: 350,
      angle: 0,
      angularSpeed: 0.4,
      length: 72,
      doubleSided: true,
      reflectivity: 0.98,
    };
    const c1: CrystalElement = { ...crysA, id: 'rc-1', x: 760, y: 200 };
    const c2: CrystalElement = { ...crysA, id: 'rc-2', x: 780, y: 520 };

    const relayScore: OpticalScore = {
      title: 'Relay Etude',
      composer: 'Test',
      bpm: 120,
      loopBeats: 4,
      tracks: [
        {
          emitterId: 'relay-emit',
          relayMirrorId: 'relay-mirror',
          notes: [
            { beat: 0, duration: 1, crystalId: 'rc-1', velocity: 1 },
            { beat: 2, duration: 1, crystalId: 'rc-2', velocity: 1 },
          ],
        },
      ],
    };

    // Active note 1: emitter stays pointed at relay mirror, mirror reflects beam straight onto rc-1.
    const f1 = applyOpticalScore([fixedEmitter, relayMirror, c1, c2], relayScore, 0.01);
    const em1 = f1.elements[0] as EmitterElement;
    expect(em1.angle).toBeCloseTo(Math.atan2(relayMirror.y - fixedEmitter.y, relayMirror.x - fixedEmitter.x), 6);
    expect(em1.coherence).toBe(1);
    const t1 = traceScene(f1.elements, BASE_SETTINGS, 0.01);
    expect(t1.segments.length).toBeGreaterThanOrEqual(2);
    expect(t1.crystals['rc-1']?.resonantEnergy).toBeGreaterThan(0.5);
    expect(t1.crystals['rc-2']).toBeUndefined();

    // Active note 2: emitter still aims at mirror, mirror tilts to hit rc-2 cleanly.
    const f2 = applyOpticalScore([fixedEmitter, relayMirror, c1, c2], relayScore, (2.01 * 60) / 120);
    const t2 = traceScene(f2.elements, BASE_SETTINGS, (2.01 * 60) / 120);
    expect(t2.crystals['rc-2']?.resonantEnergy).toBeGreaterThan(0.5);
    expect(t2.crystals['rc-1']).toBeUndefined();

    // During transition between rc-1 and rc-2: beam stays alive (coherence=0) and mirror glides via mod-pi tilt.
    const m1Angle = (f1.elements[1] as MirrorElement).angle;
    const m2Angle = (f2.elements[1] as MirrorElement).angle;
    const fMid = applyOpticalScore([fixedEmitter, relayMirror, c1, c2], relayScore, (1.0 * 60) / 120);
    const midMirror = fMid.elements[1] as MirrorElement;
    expect((fMid.elements[0] as EmitterElement).intensity).toBeGreaterThan(0.2);
    expect((fMid.elements[0] as EmitterElement).coherence).toBe(0);
    expect(Math.abs(midMirror.angle - m1Angle)).toBeLessThanOrEqual(Math.PI / 2 + 1e-6);
    expect(midMirror.angle).not.toBeCloseTo(m1Angle, 3);
    expect(midMirror.angle).not.toBeCloseTo(m2Angle, 3);
  });
});
