import {
  BENCH_HEIGHT,
  BENCH_WIDTH,
  type CrystalIllumination,
  type OpticalElement,
  type RaySegment,
  type SceneSettings,
  type TraceResult,
} from '../types';
import { findNearestHit, getElementAngleAtTime } from './geometry';
import { cauchyIndex, sampleSpectrum, wavelengthToRgb } from './spectrum';

const EPS = 1e-3;
const INTENSITY_CUTOFF = 0.018;
const MAX_SEGMENTS = 2200;
const BOUND_PAD = 200;
const MIN_X = -BOUND_PAD;
const MAX_X = BENCH_WIDTH + BOUND_PAD;
const MIN_Y = -BOUND_PAD;
const MAX_Y = BENCH_HEIGHT + BOUND_PAD;

interface QueuedRay {
  ox: number;
  oy: number;
  dx: number;
  dy: number;
  wavelength: number;
  r: number;
  g: number;
  b: number;
  intensity: number;
  coherence: number;
  depth: number;
  insideGlass: boolean;
}

interface CrystalAcc {
  crystalId: string;
  energy: number;
  resonantEnergy: number;
  weightedWavelengthSum: number;
  hitCount: number;
  strongestIntensity: number;
  hitX: number;
  hitY: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function normalize(x: number, y: number): [number, number] {
  const len = Math.hypot(x, y);
  if (len < 1e-12) return [1, 0];
  return [x / len, y / len];
}

function reflectDir(dx: number, dy: number, nx: number, ny: number): [number, number] {
  const dot = dx * nx + dy * ny;
  return normalize(dx - 2 * dot * nx, dy - 2 * dot * ny);
}

/**
 * Compute distance along ray (ox, oy) + t * (dx, dy) to exit the expanded bench bounds.
 */
function clipRayToBounds(ox: number, oy: number, dx: number, dy: number): number {
  let tMin = 0;
  let tMax = Infinity;

  if (Math.abs(dx) < 1e-10) {
    if (ox < MIN_X || ox > MAX_X) return 0;
  } else {
    const invDx = 1 / dx;
    let t1 = (MIN_X - ox) * invDx;
    let t2 = (MAX_X - ox) * invDx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
  }

  if (Math.abs(dy) < 1e-10) {
    if (oy < MIN_Y || oy > MAX_Y) return 0;
  } else {
    const invDy = 1 / dy;
    let t1 = (MIN_Y - oy) * invDy;
    let t2 = (MAX_Y - oy) * invDy;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
  }

  if (tMax < tMin || tMax <= 0) return 0;
  return tMax;
}

/**
 * Trace all emitters in an optical bench scene at simulation time `timeSec`.
 */
export function traceScene(
  elements: OpticalElement[],
  settings: SceneSettings,
  timeSec: number,
): TraceResult {
  const maxBounces = Math.max(1, Math.round(settings.maxBounces ?? 12));
  const spectralBands = Math.max(1, Math.round(settings.spectralBands ?? 7));

  const angles = new Map<string, number>();
  for (const el of elements) {
    angles.set(el.id, getElementAngleAtTime(el, timeSec));
  }

  const queue: QueuedRay[] = [];
  const segments: RaySegment[] = [];
  const crystalAccs = new Map<string, CrystalAcc>();
  let totalRaysTraced = 0;

  // Spawn initial rays from every emitter.
  for (const el of elements) {
    if (el.kind !== 'emitter') continue;

    const pulseMod =
      el.pulseHz > 0 ? 0.5 + 0.5 * Math.sin(2 * Math.PI * el.pulseHz * timeSec) : 1;
    const baseIntensity = el.intensity * pulseMod;
    if (baseIntensity < INTENSITY_CUTOFF) continue;

    const angle = angles.get(el.id) ?? el.angle;
    const fx = Math.cos(angle);
    const fy = Math.sin(angle);
    const px = -fy;
    const py = fx;

    const rayCount = Math.max(1, Math.round(el.rayCount));
    const bands = sampleSpectrum(el.spectrum, el.wavelength, spectralBands);
    const spatialScale = 1 / Math.pow(rayCount, 0.35);
    const bandBoost = Math.sqrt(bands.length);
    const coherence = clamp(el.coherence ?? 1, 0, 1);

    for (let rIdx = 0; rIdx < rayCount; rIdx++) {
      const frac = rayCount === 1 ? 0 : rIdx / (rayCount - 1) - 0.5;
      const ox = el.x + px * (frac * el.beamWidth);
      const oy = el.y + py * (frac * el.beamWidth);
      const rayAngle = angle + frac * el.spread;
      const [dx, dy] = normalize(Math.cos(rayAngle), Math.sin(rayAngle));

      for (const band of bands) {
        const intensity = baseIntensity * spatialScale * band.weight * bandBoost;
        if (intensity < INTENSITY_CUTOFF) continue;

        const rgb = wavelengthToRgb(band.wavelength);
        queue.push({
          ox,
          oy,
          dx,
          dy,
          wavelength: band.wavelength,
          r: rgb.r,
          g: rgb.g,
          b: rgb.b,
          intensity,
          coherence,
          depth: 0,
          insideGlass: false,
        });
      }
    }
  }

  // Breadth-first work queue keeps primary beams ahead of weak secondary Fresnel ghosts.
  let head = 0;
  while (head < queue.length && segments.length < MAX_SEGMENTS) {
    const ray = queue[head++];
    if (ray.intensity < INTENSITY_CUTOFF || ray.depth > maxBounces) continue;

    totalRaysTraced++;
    const tBounds = clipRayToBounds(ray.ox, ray.oy, ray.dx, ray.dy);
    if (tBounds <= EPS) continue;

    const hit = findNearestHit(ray.ox, ray.oy, ray.dx, ray.dy, elements, angles);
    if (!hit || hit.t > tBounds) {
      segments.push({
        x1: ray.ox,
        y1: ray.oy,
        x2: ray.ox + ray.dx * tBounds,
        y2: ray.oy + ray.dy * tBounds,
        wavelength: ray.wavelength,
        r: ray.r,
        g: ray.g,
        b: ray.b,
        intensity: ray.intensity,
        depth: ray.depth,
        insideGlass: ray.insideGlass,
      });
      continue;
    }

    segments.push({
      x1: ray.ox,
      y1: ray.oy,
      x2: hit.x,
      y2: hit.y,
      wavelength: ray.wavelength,
      r: ray.r,
      g: ray.g,
      b: ray.b,
      intensity: ray.intensity,
      depth: ray.depth,
      insideGlass: ray.insideGlass,
    });

    if (hit.terminateOnly || ray.depth >= maxBounces) continue;

    const el = hit.element;
    switch (el.kind) {
      case 'mirror':
      case 'curved-mirror': {
        const refl = clamp(el.reflectivity, 0, 1);
        const nextIntensity = ray.intensity * refl;
        if (nextIntensity >= INTENSITY_CUTOFF) {
          const [rx, ry] = reflectDir(ray.dx, ray.dy, hit.nx, hit.ny);
          queue.push({
            ox: hit.x + rx * EPS,
            oy: hit.y + ry * EPS,
            dx: rx,
            dy: ry,
            wavelength: ray.wavelength,
            r: ray.r,
            g: ray.g,
            b: ray.b,
            intensity: nextIntensity,
            coherence: ray.coherence,
            depth: ray.depth + 1,
            insideGlass: false,
          });
        }
        break;
      }

      case 'splitter': {
        const ratio = clamp(el.ratio, 0.05, 0.95);
        const reflIntensity = ray.intensity * ratio;
        const transIntensity = ray.intensity * (1 - ratio);

        if (transIntensity >= INTENSITY_CUTOFF) {
          queue.push({
            ox: hit.x + ray.dx * EPS,
            oy: hit.y + ray.dy * EPS,
            dx: ray.dx,
            dy: ray.dy,
            wavelength: ray.wavelength,
            r: ray.r,
            g: ray.g,
            b: ray.b,
            intensity: transIntensity,
            coherence: ray.coherence,
            depth: ray.depth + 1,
            insideGlass: ray.insideGlass,
          });
        }
        if (reflIntensity >= INTENSITY_CUTOFF) {
          const [rx, ry] = reflectDir(ray.dx, ray.dy, hit.nx, hit.ny);
          queue.push({
            ox: hit.x + rx * EPS,
            oy: hit.y + ry * EPS,
            dx: rx,
            dy: ry,
            wavelength: ray.wavelength,
            r: ray.r,
            g: ray.g,
            b: ray.b,
            intensity: reflIntensity,
            coherence: ray.coherence,
            depth: ray.depth + 1,
            insideGlass: ray.insideGlass,
          });
        }
        break;
      }

      case 'prism':
      case 'lens': {
        const nGlass = cauchyIndex(ray.wavelength, el.refractiveIndex, el.dispersion);
        const entering = ray.dx * hit.nx + ray.dy * hit.ny < 0;
        const n1 = entering ? 1.0 : nGlass;
        const n2 = entering ? nGlass : 1.0;
        const nx = entering ? hit.nx : -hit.nx;
        const ny = entering ? hit.ny : -hit.ny;

        const cosI = clamp(-(ray.dx * nx + ray.dy * ny), 0, 1);
        const eta = n1 / n2;
        const sin2T = eta * eta * (1 - cosI * cosI);

        if (sin2T > 1) {
          // Total Internal Reflection
          const tirIntensity = ray.intensity * 0.99;
          if (tirIntensity >= INTENSITY_CUTOFF) {
            const [rx, ry] = reflectDir(ray.dx, ray.dy, nx, ny);
            queue.push({
              ox: hit.x + rx * EPS,
              oy: hit.y + ry * EPS,
              dx: rx,
              dy: ry,
              wavelength: ray.wavelength,
              r: ray.r,
              g: ray.g,
              b: ray.b,
              intensity: tirIntensity,
              coherence: ray.coherence,
              depth: ray.depth + 1,
              insideGlass: !entering,
            });
          }
        } else {
          const cosT = Math.sqrt(Math.max(0, 1 - sin2T));
          const [tx, ty] = normalize(
            eta * ray.dx + (eta * cosI - cosT) * nx,
            eta * ray.dy + (eta * cosI - cosT) * ny,
          );

          const r0 = ((n1 - n2) / (n1 + n2)) ** 2;
          const cosX = n1 <= n2 ? cosI : cosT;
          const fresnel = clamp(r0 + (1 - r0) * Math.pow(1 - cosX, 5), 0, 1);

          const transIntensity = ray.intensity * (1 - fresnel);
          if (transIntensity >= INTENSITY_CUTOFF) {
            queue.push({
              ox: hit.x + tx * EPS,
              oy: hit.y + ty * EPS,
              dx: tx,
              dy: ty,
              wavelength: ray.wavelength,
              r: ray.r,
              g: ray.g,
              b: ray.b,
              intensity: transIntensity,
              coherence: ray.coherence,
              depth: ray.depth + 1,
              insideGlass: entering,
            });
          }

          const reflIntensity = ray.intensity * fresnel;
          if (reflIntensity >= INTENSITY_CUTOFF) {
            const [rx, ry] = reflectDir(ray.dx, ray.dy, nx, ny);
            queue.push({
              ox: hit.x + rx * EPS,
              oy: hit.y + ry * EPS,
              dx: rx,
              dy: ry,
              wavelength: ray.wavelength,
              r: ray.r,
              g: ray.g,
              b: ray.b,
              intensity: reflIntensity,
              coherence: ray.coherence,
              depth: ray.depth + 1,
              insideGlass: !entering,
            });
          }
        }
        break;
      }

      case 'crystal': {
        let acc = crystalAccs.get(el.id);
        if (!acc) {
          acc = {
            crystalId: el.id,
            energy: 0,
            resonantEnergy: 0,
            weightedWavelengthSum: 0,
            hitCount: 0,
            strongestIntensity: -1,
            hitX: hit.x,
            hitY: hit.y,
          };
          crystalAccs.set(el.id, acc);
        }
        acc.energy += ray.intensity;
        acc.resonantEnergy += ray.intensity * ray.coherence;
        acc.weightedWavelengthSum += ray.wavelength * ray.intensity;
        acc.hitCount += 1;
        if (ray.intensity > acc.strongestIntensity) {
          acc.strongestIntensity = ray.intensity;
          acc.hitX = hit.x;
          acc.hitY = hit.y;
        }

        if (!el.absorb) {
          const transIntensity = ray.intensity * 0.78;
          if (transIntensity >= INTENSITY_CUTOFF) {
            queue.push({
              ox: hit.x + ray.dx * EPS,
              oy: hit.y + ray.dy * EPS,
              dx: ray.dx,
              dy: ray.dy,
              wavelength: ray.wavelength,
              r: ray.r,
              g: ray.g,
              b: ray.b,
              intensity: transIntensity,
              coherence: ray.coherence,
              depth: ray.depth + 1,
              insideGlass: ray.insideGlass,
            });
          }
        }
        break;
      }

      case 'chopper':
        // Blade hits set terminateOnly = true above; open slots return null in findNearestHit.
        break;
    }
  }

  const crystals: Record<string, CrystalIllumination> = {};
  for (const [id, acc] of crystalAccs.entries()) {
    crystals[id] = {
      crystalId: id,
      energy: acc.energy,
      resonantEnergy: acc.resonantEnergy,
      dominantWavelength:
        acc.energy > 0 ? acc.weightedWavelengthSum / acc.energy : 550,
      hitCount: acc.hitCount,
      hitX: acc.hitX,
      hitY: acc.hitY,
    };
  }

  return {
    segments,
    crystals,
    totalRaysTraced,
  };
}
