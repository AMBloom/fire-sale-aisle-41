import type * as Tone from 'tone';

/**
 * Contract for lazily initialized procedural Tone.js synthesizers.
 * Implementations must allocate zero Tone.js nodes until `init(destination)` is called.
 */
export interface ProceduralSynth {
  readonly isInitialized: boolean;
  init(destination: Tone.ToneAudioNode): void;
  dispose(): void;
}

/**
 * Hands a monophonic Tone.js voice start times that stay strictly increasing, so rapid, jittered or
 * late steps never throw "Start time must be strictly greater than previous start time".
 *
 * Tone clamps a start time that is already in the past up to `context.currentTime` before checking it.
 * When Transport callbacks run late, consecutive triggers can all be in the past and would all clamp
 * to the same currentTime, so the guard floors each time at the current audio time itself and keeps
 * spacing from there.
 */
export class MonotonicTimeGuard {
  private static readonly MIN_SPACING_SEC = 1e-4;
  private readonly currentTime: () => number;
  private lastTime = -1;

  /** @param currentTime Reads the voice's audio clock, e.g. `() => Tone.getContext().currentTime`. */
  constructor(currentTime: () => number) {
    this.currentTime = currentTime;
  }

  nextSafeTime(time: number): number {
    const requested = Number.isFinite(time) ? Math.max(0, time) : 0;
    const now = this.currentTime();
    let safe = Number.isFinite(now) ? Math.max(requested, now) : requested;
    if (this.lastTime >= 0) {
      safe = Math.max(safe, this.lastTime + MonotonicTimeGuard.MIN_SPACING_SEC);
    }
    this.lastTime = safe;
    return safe;
  }

  reset(): void {
    this.lastTime = -1;
  }
}
