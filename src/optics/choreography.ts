import type { EmitterElement, OpticalElement, OpticalScore, ScoreNote } from '../types';

export interface ScoreFrameResult {
  elements: OpticalElement[];
  currentBeat: number;
  progress: number;
  activeCrystalIds: string[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function findNextUpcomingNote(
  notes: ScoreNote[],
  currentBeat: number,
  loopBeats: number,
  elementsById: Map<string, OpticalElement>,
): { note: ScoreNote; target: OpticalElement } | null {
  let bestNote: ScoreNote | null = null;
  let bestTarget: OpticalElement | null = null;
  let bestDelta = Infinity;

  for (const note of notes) {
    const target = elementsById.get(note.crystalId);
    if (!target) continue;

    let delta = note.beat - currentBeat;
    if (delta <= 0) {
      delta += loopBeats;
    }

    if (delta < bestDelta) {
      bestDelta = delta;
      bestNote = note;
      bestTarget = target;
    }
  }

  return bestNote && bestTarget ? { note: bestNote, target: bestTarget } : null;
}

/**
 * Evaluate an OpticalScore at simulation time `timeSec` and return updated
 * emitter orientations and shutter intensities without mutating input elements.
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
  const rawBeat = (timeSec * score.bpm) / 60;
  const currentBeat = ((rawBeat % loopBeats) + loopBeats) % loopBeats;
  const progress = currentBeat / loopBeats;

  const elementsById = new Map<string, OpticalElement>();
  for (const el of elements) {
    elementsById.set(el.id, el);
  }

  const minGapBeats = (0.068 * score.bpm) / 60;
  const patchedEmitters = new Map<string, EmitterElement>();
  const activeSet = new Set<string>();

  for (const track of score.tracks) {
    const emitterEl = elementsById.get(track.emitterId);
    if (!emitterEl || emitterEl.kind !== 'emitter') continue;

    let activeNote: ScoreNote | null = null;
    let activeTarget: OpticalElement | null = null;
    let activeEnd = 0;

    for (const note of track.notes) {
      const target = elementsById.get(note.crystalId);
      if (!target) continue;

      const gap = Math.min(Math.max(track.gapBeats ?? 0.1, minGapBeats), note.duration * 0.42);
      const end = note.beat + Math.max(0.05, note.duration - gap);

      if (currentBeat >= note.beat && currentBeat < end) {
        if (!activeNote || note.beat >= activeNote.beat) {
          activeNote = note;
          activeTarget = target;
          activeEnd = end;
        }
      }
    }

    if (activeNote && activeTarget) {
      const span = Math.max(1e-6, activeEnd - activeNote.beat);
      const u = clamp((currentBeat - activeNote.beat) / span, 0, 1);
      const angle = Math.atan2(activeTarget.y - emitterEl.y, activeTarget.x - emitterEl.x);
      const intensity =
        emitterEl.intensity * (activeNote.velocity ?? 1) * (0.78 + 0.22 * (1 - u));

      const updated: EmitterElement = {
        ...emitterEl,
        angle,
        angularSpeed: 0,
        intensity,
        ...(activeNote.wavelength !== undefined ? { wavelength: activeNote.wavelength } : {}),
      };
      patchedEmitters.set(emitterEl.id, updated);
      activeSet.add(activeTarget.id);
    } else {
      const upcoming = findNextUpcomingNote(track.notes, currentBeat, loopBeats, elementsById);
      const angle = upcoming
        ? Math.atan2(upcoming.target.y - emitterEl.y, upcoming.target.x - emitterEl.x)
        : emitterEl.angle;

      const updated: EmitterElement = {
        ...emitterEl,
        angle,
        angularSpeed: 0,
        intensity: 0,
      };
      patchedEmitters.set(emitterEl.id, updated);
    }
  }

  if (patchedEmitters.size === 0) {
    return {
      elements,
      currentBeat,
      progress,
      activeCrystalIds: [],
    };
  }

  const nextElements = elements.map((el) => patchedEmitters.get(el.id) ?? el);

  return {
    elements: nextElements,
    currentBeat,
    progress,
    activeCrystalIds: Array.from(activeSet),
  };
}
