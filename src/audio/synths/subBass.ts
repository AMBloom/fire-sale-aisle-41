import type * as Tone from 'tone';
import { tone } from '../tone.ts';
import type { DrumStyle } from '../grooves/types.ts';
import { MonotonicTimeGuard, type ProceduralSynth } from './BaseSynth.ts';

/** The audio clock the time guards floor start times at. */
const audioClock = (): number => tone().getContext().currentTime;

interface SubBassPreset {
  readonly oscType: 'sine' | 'triangle' | 'sawtooth';
  readonly portamento: number;
  readonly filterFrequency: number;
  readonly filterBaseFrequency: number;
  readonly filterOctaves: number;
  readonly filterDecay: number;
  readonly decay: number;
  readonly sustain: number;
  readonly release: number;
}

const SUB_BASS_PRESETS: Record<DrumStyle, SubBassPreset> = {
  boombap: {
    oscType: 'triangle',
    portamento: 0.018,
    filterFrequency: 320,
    filterBaseFrequency: 95,
    filterOctaves: 1.6,
    filterDecay: 0.14,
    decay: 0.24,
    sustain: 0.35,
    release: 0.08,
  },
  lofi: {
    oscType: 'sine',
    portamento: 0.02,
    filterFrequency: 260,
    filterBaseFrequency: 80,
    filterOctaves: 1.2,
    filterDecay: 0.16,
    decay: 0.28,
    sustain: 0.3,
    release: 0.1,
  },
  gfunk: {
    oscType: 'sawtooth',
    portamento: 0.04,
    filterFrequency: 480,
    filterBaseFrequency: 110,
    filterOctaves: 2.3,
    filterDecay: 0.18,
    decay: 0.26,
    sustain: 0.48,
    release: 0.09,
  },
  mobb: {
    oscType: 'triangle',
    portamento: 0.052,
    filterFrequency: 300,
    filterBaseFrequency: 85,
    filterOctaves: 1.8,
    filterDecay: 0.22,
    decay: 0.35,
    sustain: 0.62,
    release: 0.14,
  },
  hyphy: {
    oscType: 'sawtooth',
    portamento: 0.026,
    filterFrequency: 560,
    filterBaseFrequency: 120,
    filterOctaves: 2.5,
    filterDecay: 0.14,
    decay: 0.2,
    sustain: 0.36,
    release: 0.07,
  },
  trap808: {
    oscType: 'sine',
    portamento: 0.068,
    filterFrequency: 240,
    filterBaseFrequency: 70,
    filterOctaves: 1.5,
    filterDecay: 0.26,
    decay: 0.48,
    sustain: 0.72,
    release: 0.2,
  },
};

/**
 * Procedural sub-bass and synth-bass voice routed to the `bass` mixer bus.
 * Allocates zero Tone.js nodes until `init(bassBus)` is called.
 */
export class SubBass implements ProceduralSynth {
  private initialized = false;
  private currentStyle: DrumStyle = 'boombap';
  private synth: Tone.MonoSynth | null = null;
  private readonly guard = new MonotonicTimeGuard(audioClock);

  get isInitialized(): boolean {
    return this.initialized;
  }

  init(bassBus: Tone.ToneAudioNode): void {
    this.dispose();

    const preset = SUB_BASS_PRESETS[this.currentStyle];
    const synth = new (tone().MonoSynth)({
      volume: -8,
      portamento: preset.portamento,
      oscillator: { type: preset.oscType },
      filter: {
        type: 'lowpass',
        rolloff: -24,
        frequency: preset.filterFrequency,
        Q: 1.2,
      },
      envelope: {
        attack: 0.005,
        decay: preset.decay,
        sustain: preset.sustain,
        release: preset.release,
      },
      filterEnvelope: {
        attack: 0.004,
        decay: preset.filterDecay,
        sustain: 0.25,
        release: preset.release,
        baseFrequency: preset.filterBaseFrequency,
        octaves: preset.filterOctaves,
      },
    });
    synth.connect(bassBus);

    this.synth = synth;
    this.initialized = true;
  }

  setStyle(style: DrumStyle): void {
    this.currentStyle = style;
    if (!this.initialized || !this.synth) {
      return;
    }

    const preset = SUB_BASS_PRESETS[style];
    this.synth.set({
      portamento: preset.portamento,
      oscillator: { type: preset.oscType },
      filter: { frequency: preset.filterFrequency },
      envelope: {
        decay: preset.decay,
        sustain: preset.sustain,
        release: preset.release,
      },
      filterEnvelope: {
        decay: preset.filterDecay,
        release: preset.release,
        baseFrequency: preset.filterBaseFrequency,
        octaves: preset.filterOctaves,
      },
    });
  }

  triggerNote(note: string, duration: Tone.Unit.Time, time: number, velocity = 1): void {
    if (!this.initialized || !this.synth) {
      return;
    }
    if (!Number.isFinite(velocity) || velocity <= 0) {
      return;
    }
    const safeTime = this.guard.nextSafeTime(time);
    this.synth.triggerAttackRelease(note, duration, safeTime, Math.min(1, velocity));
  }

  dispose(): void {
    this.initialized = false;
    this.synth?.dispose();
    this.synth = null;
    this.guard.reset();
  }
}
