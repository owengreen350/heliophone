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

interface ResolvedNote {
  note: ScoreNote;
  target: OpticalElement;
}

interface BracketResult {
  prev: ResolvedNote;
  next: ResolvedNote;
  prevIndex: number;
  dtPrev: number;
  span: number;
}

function findBracketingNotes(
  resolved: ResolvedNote[],
  currentBeat: number,
  loopBeats: number,
): BracketResult {
  const count = resolved.length;
  let prevIndex = -1;

  for (let i = 0; i < count; i++) {
    if (resolved[i].note.beat <= currentBeat) {
      prevIndex = i;
    } else {
      break;
    }
  }

  if (prevIndex === -1) {
    // Before the first note in the loop: bracket from the last note wrapped backward.
    prevIndex = count - 1;
    const prev = resolved[prevIndex];
    const next = resolved[0];
    const prevBeat = prev.note.beat - loopBeats;
    const dtPrev = Math.max(0, currentBeat - prevBeat);
    const span = Math.max(0.05, next.note.beat - prevBeat);
    return { prev, next, prevIndex, dtPrev, span };
  }

  const prev = resolved[prevIndex];
  const next = prevIndex + 1 < count ? resolved[prevIndex + 1] : resolved[0];
  const nextBeat = prevIndex + 1 < count ? next.note.beat : next.note.beat + loopBeats;
  const dtPrev = Math.max(0, currentBeat - prev.note.beat);
  const span = Math.max(0.05, nextBeat - prev.note.beat);

  return { prev, next, prevIndex, dtPrev, span };
}

/**
 * Evaluate an OpticalScore at simulation time `timeSec` and return continuously
 * sweeping emitter and relay-mirror states without mutating input elements.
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

  const patchedElements = new Map<string, OpticalElement>();
  const activeSet = new Set<string>();

  for (const track of score.tracks) {
    const emitterEl = elementsById.get(track.emitterId);
    if (!emitterEl || emitterEl.kind !== 'emitter') continue;

    const relayCandidate = track.relayMirrorId ? elementsById.get(track.relayMirrorId) : undefined;
    const relayMirror: MirrorElement | null =
      relayCandidate && relayCandidate.kind === 'mirror' ? relayCandidate : null;

    const resolved: ResolvedNote[] = [];
    for (const note of track.notes) {
      const target = elementsById.get(note.crystalId);
      if (target) {
        resolved.push({ note, target });
      }
    }
    resolved.sort((a, b) => a.note.beat - b.note.beat);

    if (resolved.length === 0) {
      patchedElements.set(emitterEl.id, {
        ...emitterEl,
        angularSpeed: 0,
        intensity: 0,
        coherence: 0,
      });
      continue;
    }

    const { prev, next, prevIndex, dtPrev, span } = findBracketingNotes(
      resolved,
      currentBeat,
      loopBeats,
    );

    const aimForTarget = (target: OpticalElement): number => {
      if (relayMirror) {
        return computeMirrorAngleForTarget(emitterEl, relayMirror, target);
      }
      return Math.atan2(target.y - emitterEl.y, target.x - emitterEl.x);
    };

    const prevAngle = aimForTarget(prev.target);
    const nextAngle = aimForTarget(next.target);
    const delta = relayMirror
      ? relayMirror.doubleSided
        ? shortestDeltaModPi(prevAngle, nextAngle)
        : shortestDelta2Pi(prevAngle, nextAngle)
      : shortestDelta2Pi(prevAngle, nextAngle);

    // Coherent beat focus guarantees >= 45 ms of incoherent glide between consecutive notes
    // while keeping the optical beam alive and luminous across the entire sweep.
    const focusBeats = Math.min(
      prev.note.duration * 0.42,
      Math.max((0.085 * score.bpm) / 60, 0.13),
      span * 0.55,
    );
    const isFocused = dtPrev < focusBeats;
    const coherence = isFocused ? 1.0 : 0.0;

    // Dwell dead-center on prev.target throughout coherent beat focus, then glide smoothly
    // along a C1 trajectory across [focusBeats, span] so adjacent crystals never trigger falsely.
    const uGlide = clamp((dtPrev - focusBeats) / Math.max(1e-4, span - focusBeats), 0, 1);
    let sweptAngle: number;
    if (Math.abs(delta) >= 0.012) {
      const s = 0.5 - 0.5 * Math.cos(Math.PI * Math.pow(uGlide, 1.35));
      sweptAngle = prevAngle + delta * s;
    } else {
      const bowAmp = relayMirror ? 0.042 : 0.085;
      const sign = prevIndex % 2 === 0 ? 1 : -1;
      sweptAngle = prevAngle + Math.sin(Math.PI * uGlide) * bowAmp * sign;
    }

    let intensity: number;
    if (isFocused) {
      const phase = Math.min(1, (dtPrev / Math.max(1e-6, focusBeats)) * 0.8 + 0.2);
      intensity =
        emitterEl.intensity *
        (prev.note.velocity ?? 1) *
        (0.95 + 0.35 * Math.sin(Math.PI * phase));
      activeSet.add(prev.target.id);
    } else {
      intensity = emitterEl.intensity * (dtPrev < prev.note.duration + 1.5 ? 0.44 : 0.22);
    }

    if (relayMirror) {
      const emitterAngle = Math.atan2(relayMirror.y - emitterEl.y, relayMirror.x - emitterEl.x);
      patchedElements.set(relayMirror.id, {
        ...relayMirror,
        angle: sweptAngle,
        angularSpeed: 0,
      });
      patchedElements.set(emitterEl.id, {
        ...emitterEl,
        angle: emitterAngle,
        angularSpeed: 0,
        intensity,
        coherence,
        ...(prev.note.wavelength !== undefined ? { wavelength: prev.note.wavelength } : {}),
      });
    } else {
      patchedElements.set(emitterEl.id, {
        ...emitterEl,
        angle: sweptAngle,
        angularSpeed: 0,
        intensity,
        coherence,
        ...(prev.note.wavelength !== undefined ? { wavelength: prev.note.wavelength } : {}),
      });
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
