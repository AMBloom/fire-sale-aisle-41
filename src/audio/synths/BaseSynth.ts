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
 * Ensures strictly non-decreasing, monotonically increasing trigger timestamps
 * for monophonic Tone.js voices so rapid or jittered steps never throw scheduling errors.
 */
export class MonotonicTimeGuard {
  private lastTime = -1;

  nextSafeTime(time: number): number {
    const base = Number.isFinite(time) ? Math.max(0, time) : 0;
    const safe = this.lastTime < 0 ? base : Math.max(base, this.lastTime + 1e-4);
    this.lastTime = safe;
    return safe;
  }

  reset(): void {
    this.lastTime = -1;
  }
}
