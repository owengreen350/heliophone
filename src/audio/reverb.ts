/**
 * Generates a procedural stereo algorithmic hall impulse response for ConvolverNode.
 * Combines subtle early reflection taps with a warm exponentially decaying filtered noise tail.
 */
export function createHallImpulseResponse(
  ctx: BaseAudioContext,
  durationSec = 2.6
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  // Deterministic LCG PRNG for clean reproducible hall diffusion.
  let seed = 0x5f3759df;
  const nextRand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  // Subtle early reflection taps (delayMs, leftGain, rightGain).
  const earlyTaps: ReadonlyArray<[number, number, number]> = [
    [11, 0.34, 0.16],
    [19, 0.14, 0.31],
    [29, 0.25, 0.19],
    [41, 0.12, 0.22],
    [57, 0.18, 0.11],
    [73, 0.09, 0.15],
  ];

  for (const [delayMs, lGain, rGain] of earlyTaps) {
    const idx = Math.floor((delayMs / 1000) * sampleRate);
    if (idx >= 0 && idx < length) {
      left[idx] += lGain;
      right[idx] += rGain;
    }
  }

  let lpL = 0;
  let lpR = 0;
  const attackSamples = Math.max(1, Math.floor(sampleRate * 0.014));

  for (let i = 0; i < length; i++) {
    const progress = i / length;
    const attack = i < attackSamples ? i / attackSamples : 1;
    // Smooth two-stage decay envelope with natural air absorption (progressive low-pass).
    const decay = Math.exp(-progress * 5.2) * Math.pow(1 - progress, 1.35);
    const brightness = 0.42 * (1 - progress * 0.65);

    const whiteL = nextRand();
    const whiteR = nextRand();
    lpL = lpL * (1 - brightness) + whiteL * brightness;
    lpR = lpR * (1 - brightness) + whiteR * brightness;

    const env = attack * decay * 0.28;
    left[i] += lpL * env;
    right[i] += lpR * env;
  }

  return buffer;
}
