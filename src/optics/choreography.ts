import type {
  EmitterElement,
  MirrorElement,
  OpticalElement,
  OpticalScore,
  ScoreNote,
} from '../types';

export interface ScoreFrameResult {
  elements: OpticalElement[];
  currentBeat: number;
  progress: number;
  activeCrystalIds: string[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function positiveMod(value: number, modulus: number): number {
  const m = value % modulus;
  return m < 0 ? m + modulus : m;
}

function shortestDelta2Pi(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function shortestDeltaModPi(from: number, to: number): number {
  let d = (to - from) % Math.PI;
  if (d > Math.PI / 2) d -= Math.PI;
  if (d < -Math.PI / 2) d += Math.PI;
  return d;
}

function normalizeVec(x: number, y: number): { x: number; y: number; len: number } {
  const len = Math.hypot(x, y);
  if (len < 1e-9) return { x: 1, y: 0, len: 0 };
  return { x: x / len, y: y / len, len };
}

/**
 * Compute the flat mirror angle (in radians) that reflects an incoming beam
 * from `emitter` off `mirror` directly toward `target`.
 */
export function computeMirrorAngleForTarget(
  emitter: { x: number; y: number },
  mirror: { x: number; y: number },
  target: { x: number; y: number },
): number {
  const u = normalizeVec(mirror.x - emitter.x, mirror.y - emitter.y);
  const v = normalizeVec(target.x - mirror.x, target.y - mirror.y);
  const bisector = normalizeVec(v.x - u.x, v.y - u.y);

  const nx = bisector.len < 1e-6 ? -u.y : bisector.x;
  const ny = bisector.len < 1e-6 ? u.x : bisector.y;

  // Flat mirror front normal in geometry.ts is (-sin(a), cos(a)).
  return Math.atan2(-nx, ny);
}

interface NoteWindow {
  note: ScoreNote;
  target: OpticalElement;
  endBeat: number;
}

function findGapNeighbors(
  windows: NoteWindow[],
  currentBeat: number,
  loopBeats: number,
): { prev: NoteWindow; next: NoteWindow; glideFraction: number } | null {
  if (windows.length === 0) return null;

  let prev: NoteWindow = windows[0];
  let bestSincePrev = Infinity;

  let next: NoteWindow = windows[0];
  let bestUntilNext = Infinity;

  for (const win of windows) {
    const endWrapped = positiveMod(win.endBeat, loopBeats);
    const sincePrev = positiveMod(currentBeat - endWrapped, loopBeats);
    if (sincePrev < bestSincePrev) {
      bestSincePrev = sincePrev;
      prev = win;
    }

    const startWrapped = positiveMod(win.note.beat, loopBeats);
    let untilNext = positiveMod(startWrapped - currentBeat, loopBeats);
    if (untilNext === 0) {
      untilNext = loopBeats;
    }
    if (untilNext < bestUntilNext) {
      bestUntilNext = untilNext;
      next = win;
    }
  }

  const totalGap = bestSincePrev + bestUntilNext;
  const glideFraction = totalGap > 1e-6 ? clamp(bestSincePrev / totalGap, 0, 1) : 1;
  return { prev, next, glideFraction };
}

/**
 * Evaluate an OpticalScore at simulation time `timeSec` and return updated
 * emitter and relay-mirror states without mutating input elements.
 */
export function applyOpticalScore(
  elements: OpticalElement[],
  score: OpticalScore | undefined,
  timeSec: number,
): ScoreFrameResult {
  if (!score || score.bpm <= 0 || score.loopBeats <= 0) {
    return {
      elements,
      currentBeat: 0,
      progress: 0,
      activeCrystalIds: [],
    };
  }

  const loopBeats = score.loopBeats;
  const currentBeat = positiveMod((timeSec * score.bpm) / 60, loopBeats);
  const progress = currentBeat / loopBeats;

  const elementsById = new Map<string, OpticalElement>();
  for (const el of elements) {
    elementsById.set(el.id, el);
  }

  const minGapBeats = (0.068 * score.bpm) / 60;
  const patchedElements = new Map<string, OpticalElement>();
  const activeSet = new Set<string>();

  for (const track of score.tracks) {
    const emitterEl = elementsById.get(track.emitterId);
    if (!emitterEl || emitterEl.kind !== 'emitter') continue;

    const relayCandidate = track.relayMirrorId ? elementsById.get(track.relayMirrorId) : undefined;
    const relayMirror: MirrorElement | null =
      relayCandidate && relayCandidate.kind === 'mirror' ? relayCandidate : null;

    const windows: NoteWindow[] = [];
    let activeWin: NoteWindow | null = null;

    for (const note of track.notes) {
      const target = elementsById.get(note.crystalId);
      if (!target) continue;

      const gap = Math.min(Math.max(track.gapBeats ?? 0.1, minGapBeats), note.duration * 0.42);
      const endBeat = note.beat + Math.max(0.05, note.duration - gap);
      const win: NoteWindow = { note, target, endBeat };
      windows.push(win);

      if (currentBeat >= note.beat && currentBeat < endBeat) {
        if (!activeWin || note.beat >= activeWin.note.beat) {
          activeWin = win;
        }
      }
    }

    const aimForTarget = (target: OpticalElement): number => {
      if (relayMirror) {
        return computeMirrorAngleForTarget(emitterEl, relayMirror, target);
      }
      return Math.atan2(target.y - emitterEl.y, target.x - emitterEl.x);
    };

    if (activeWin) {
      const { note, target, endBeat } = activeWin;
      const span = Math.max(1e-6, endBeat - note.beat);
      const u = clamp((currentBeat - note.beat) / span, 0, 1);

      // Soft rapid bloom attack (0.65 -> 1.0) followed by gentle breathing sustain taper (1.0 -> 0.68).
      const envelope =
        u < 0.06 ? 0.65 + 0.35 * (u / 0.06) : 1.0 - 0.32 * ((u - 0.06) / 0.94);
      const intensity = emitterEl.intensity * (note.velocity ?? 1) * envelope;

      if (relayMirror) {
        const mirrorAngle = computeMirrorAngleForTarget(emitterEl, relayMirror, target);
        const emitterAngle = Math.atan2(relayMirror.y - emitterEl.y, relayMirror.x - emitterEl.x);

        patchedElements.set(relayMirror.id, {
          ...relayMirror,
          angle: mirrorAngle,
          angularSpeed: 0,
        });
        patchedElements.set(emitterEl.id, {
          ...emitterEl,
          angle: emitterAngle,
          angularSpeed: 0,
          intensity,
          ...(note.wavelength !== undefined ? { wavelength: note.wavelength } : {}),
        });
      } else {
        const emitterAngle = Math.atan2(target.y - emitterEl.y, target.x - emitterEl.x);
        patchedElements.set(emitterEl.id, {
          ...emitterEl,
          angle: emitterAngle,
          angularSpeed: 0,
          intensity,
          ...(note.wavelength !== undefined ? { wavelength: note.wavelength } : {}),
        });
      }

      activeSet.add(target.id);
    } else {
      const neighbors = findGapNeighbors(windows, currentBeat, loopBeats);

      if (relayMirror) {
        let mirrorAngle = relayMirror.angle;
        if (neighbors) {
          const prevAngle = aimForTarget(neighbors.prev.target);
          const nextAngle = aimForTarget(neighbors.next.target);
          const s = smoothstep(neighbors.glideFraction);
          const delta = relayMirror.doubleSided
            ? shortestDeltaModPi(prevAngle, nextAngle)
            : shortestDelta2Pi(prevAngle, nextAngle);
          mirrorAngle = prevAngle + s * delta;
        }

        const emitterAngle = Math.atan2(relayMirror.y - emitterEl.y, relayMirror.x - emitterEl.x);
        patchedElements.set(relayMirror.id, {
          ...relayMirror,
          angle: mirrorAngle,
          angularSpeed: 0,
        });
        patchedElements.set(emitterEl.id, {
          ...emitterEl,
          angle: emitterAngle,
          angularSpeed: 0,
          intensity: 0,
        });
      } else {
        let emitterAngle = emitterEl.angle;
        if (neighbors) {
          const prevAngle = aimForTarget(neighbors.prev.target);
          const nextAngle = aimForTarget(neighbors.next.target);
          const s = smoothstep(neighbors.glideFraction);
          emitterAngle = prevAngle + s * shortestDelta2Pi(prevAngle, nextAngle);
        }

        patchedElements.set(emitterEl.id, {
          ...emitterEl,
          angle: emitterAngle,
          angularSpeed: 0,
          intensity: 0,
        });
      }
    }
  }

  if (patchedElements.size === 0) {
    return {
      elements,
      currentBeat,
      progress,
      activeCrystalIds: [],
    };
  }

  const nextElements = elements.map((el) => patchedElements.get(el.id) ?? el);

  return {
    elements: nextElements,
    currentBeat,
    progress,
    activeCrystalIds: Array.from(activeSet),
  };
}
