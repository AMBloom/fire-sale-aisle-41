import type * as Tone from 'tone';
import { tone } from '../tone.ts';
import { MonotonicTimeGuard, type ProceduralSynth } from './BaseSynth.ts';

/** The audio clock the time guards floor start times at. */
const audioClock = (): number => tone().getContext().currentTime;

export type ScratchVariant = 'intro' | 'retry' | 'clear';

interface ScratchStroke {
  readonly offsetSec: number;
  readonly note: string;
  readonly toneDuration: number;
  readonly noiseDuration: number;
  readonly velocity: number;
  readonly filterHz: number;
}

const SCRATCH_PATTERNS: Record<ScratchVariant, readonly ScratchStroke[]> = {
  intro: [
    {
      offsetSec: 0,
      note: 'G4',
      toneDuration: 0.05,
      noiseDuration: 0.055,
      velocity: 0.78,
      filterHz: 1450,
    },
    {
      offsetSec: 0.075,
      note: 'C5',
      toneDuration: 0.055,
      noiseDuration: 0.06,
      velocity: 0.88,
      filterHz: 2050,
    },
  ],
  retry: [
    {
      offsetSec: 0,
      note: 'A4',
      toneDuration: 0.08,
      noiseDuration: 0.085,
      velocity: 0.75,
      filterHz: 1900,
    },
    {
      offsetSec: 0.085,
      note: 'D4',
      toneDuration: 0.11,
      noiseDuration: 0.12,
      velocity: 0.7,
      filterHz: 1150,
    },
    {
      offsetSec: 0.195,
      note: 'G3',
      toneDuration: 0.14,
      noiseDuration: 0.14,
      velocity: 0.55,
      filterHz: 680,
    },
  ],
  clear: [
    {
      offsetSec: 0,
      note: 'C4',
      toneDuration: 0.045,
      noiseDuration: 0.05,
      velocity: 0.72,
      filterHz: 1350,
    },
    {
      offsetSec: 0.06,
      note: 'G4',
      toneDuration: 0.05,
      noiseDuration: 0.055,
      velocity: 0.84,
      filterHz: 1900,
    },
    {
      offsetSec: 0.12,
      note: 'C5',
      toneDuration: 0.07,
      noiseDuration: 0.075,
      velocity: 0.92,
      filterHz: 2650,
    },
  ],
};

/**
 * Procedural turntable scratch and tape-stop transition synth routed to the `sfx` bus.
 * Allocates zero Tone.js nodes until `init(sfxBus)` is invoked.
 */
export class VinylFx implements ProceduralSynth {
  private initialized = false;

  private bandpass: Tone.Filter | null = null;
  private noiseSynth: Tone.NoiseSynth | null = null;
  private toneSynth: Tone.MonoSynth | null = null;

  private readonly noiseGuard = new MonotonicTimeGuard(audioClock);
  private readonly toneGuard = new MonotonicTimeGuard(audioClock);
  private readonly filterGuard = new MonotonicTimeGuard(audioClock);

  get isInitialized(): boolean {
    return this.initialized;
  }

  init(sfxBus: Tone.ToneAudioNode): void {
    this.dispose();

    const bandpass = new (tone().Filter)({
      type: 'bandpass',
      frequency: 1600,
      Q: 2.2,
    });
    bandpass.connect(sfxBus);

    const noiseSynth = new (tone().NoiseSynth)({
      volume: -13,
      noise: { type: 'white' },
      envelope: { attack: 0.002, decay: 0.065, sustain: 0, release: 0.02 },
    });
    noiseSynth.connect(bandpass);

    const toneSynth = new (tone().MonoSynth)({
      volume: -13,
      portamento: 0.035,
      oscillator: { type: 'sawtooth' },
      filter: {
        type: 'bandpass',
        frequency: 1600,
        Q: 2.0,
      },
      envelope: { attack: 0.003, decay: 0.08, sustain: 0.05, release: 0.03 },
      filterEnvelope: {
        attack: 0.002,
        decay: 0.07,
        sustain: 0.1,
        release: 0.03,
        baseFrequency: 500,
        octaves: 2.2,
      },
    });
    toneSynth.connect(bandpass);

    this.bandpass = bandpass;
    this.noiseSynth = noiseSynth;
    this.toneSynth = toneSynth;
    this.initialized = true;
  }

  playScratch(variant: ScratchVariant = 'intro', delaySec: number = 0): void {
    if (!this.initialized || !this.bandpass || !this.noiseSynth || !this.toneSynth) {
      return;
    }

    const now = tone().now();
    const safeDelay = Number.isFinite(delaySec) ? Math.max(0, delaySec) : 0;
    const strokes = SCRATCH_PATTERNS[variant];

    for (const stroke of strokes) {
      const targetTime = now + safeDelay + stroke.offsetSec;
      const safeFilterTime = this.filterGuard.nextSafeTime(targetTime);
      const safeNoiseTime = this.noiseGuard.nextSafeTime(targetTime);
      const safeToneTime = this.toneGuard.nextSafeTime(targetTime);

      this.bandpass.frequency.setValueAtTime(stroke.filterHz, safeFilterTime);
      this.noiseSynth.triggerAttackRelease(stroke.noiseDuration, safeNoiseTime, stroke.velocity);
      this.toneSynth.triggerAttackRelease(
        stroke.note,
        stroke.toneDuration,
        safeToneTime,
        stroke.velocity * 0.85,
      );
    }
  }

  dispose(): void {
    this.initialized = false;
    this.noiseSynth?.dispose();
    this.toneSynth?.dispose();
    this.bandpass?.dispose();
    this.noiseSynth = null;
    this.toneSynth = null;
    this.bandpass = null;
    this.noiseGuard.reset();
    this.toneGuard.reset();
    this.filterGuard.reset();
  }
}
