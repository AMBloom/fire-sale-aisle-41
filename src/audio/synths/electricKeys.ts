import type * as Tone from 'tone';
import { tone } from '../tone.ts';
import type { DrumStyle } from '../grooves/types.ts';
import { MonotonicTimeGuard, type ProceduralSynth } from './BaseSynth.ts';

/** The audio clock the time guards floor start times at. */
const audioClock = (): number => tone().getContext().currentTime;

type KeysVoiceMode = 'rhodes' | 'brass';

interface KeysStylePreset {
  readonly mode: KeysVoiceMode;
  readonly filterHz: number;
  readonly modulationIndex: number;
  readonly release: number;
}

const KEYS_STYLE_PRESETS: Record<DrumStyle, KeysStylePreset> = {
  boombap: {
    mode: 'rhodes',
    filterHz: 3100,
    modulationIndex: 2.2,
    release: 0.35,
  },
  lofi: {
    mode: 'rhodes',
    filterHz: 2100,
    modulationIndex: 1.6,
    release: 0.45,
  },
  gfunk: {
    mode: 'rhodes',
    filterHz: 3700,
    modulationIndex: 2.8,
    release: 0.32,
  },
  mobb: {
    mode: 'rhodes',
    filterHz: 2900,
    modulationIndex: 2.4,
    release: 0.38,
  },
  hyphy: {
    mode: 'brass',
    filterHz: 4200,
    modulationIndex: 2.0,
    release: 0.18,
  },
  trap808: {
    mode: 'brass',
    filterHz: 3200,
    modulationIndex: 2.0,
    release: 0.24,
  },
};

/**
 * Polyphonic electric piano (Rhodes FM) and synth-brass chord voice routed to the `keys` bus.
 * Allocates zero Tone.js nodes until `init(keysBus)` is invoked.
 */
export class ElectricKeys implements ProceduralSynth {
  private initialized = false;
  private currentStyle: DrumStyle = 'boombap';

  private keysFilter: Tone.Filter | null = null;
  private rhodesSynth: Tone.PolySynth<Tone.FMSynth> | null = null;
  private brassSynth: Tone.PolySynth<Tone.Synth> | null = null;
  private readonly guard = new MonotonicTimeGuard(audioClock);

  get isInitialized(): boolean {
    return this.initialized;
  }

  init(keysBus: Tone.ToneAudioNode): void {
    this.dispose();

    const preset = KEYS_STYLE_PRESETS[this.currentStyle];

    const keysFilter = new (tone().Filter)({
      type: 'lowpass',
      frequency: preset.filterHz,
      rolloff: -12,
      Q: 0.7,
    });
    keysFilter.connect(keysBus);

    const rhodesSynth = new (tone().PolySynth)(tone().FMSynth, {
      volume: -12,
      harmonicity: 2,
      modulationIndex: preset.modulationIndex,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.008, decay: 0.38, sustain: 0.25, release: preset.release },
      modulation: { type: 'triangle' },
      modulationEnvelope: { attack: 0.004, decay: 0.18, sustain: 0.05, release: 0.15 },
    });
    rhodesSynth.maxPolyphony = 6;
    rhodesSynth.connect(keysFilter);

    const brassSynth = new (tone().PolySynth)(tone().Synth, {
      volume: -13,
      oscillator: { type: 'fatsawtooth', count: 2, spread: 14 },
      envelope: { attack: 0.015, decay: 0.18, sustain: 0.42, release: preset.release },
    });
    brassSynth.maxPolyphony = 6;
    brassSynth.connect(keysFilter);

    this.keysFilter = keysFilter;
    this.rhodesSynth = rhodesSynth;
    this.brassSynth = brassSynth;
    this.initialized = true;
  }

  setStyle(style: DrumStyle): void {
    this.currentStyle = style;
    if (!this.initialized) {
      return;
    }

    const preset = KEYS_STYLE_PRESETS[style];
    if (this.keysFilter) {
      this.keysFilter.frequency.value = preset.filterHz;
    }
    this.rhodesSynth?.set({
      modulationIndex: preset.modulationIndex,
      envelope: { release: preset.release },
    });
    this.brassSynth?.set({
      envelope: { release: preset.release },
    });
  }

  triggerChord(
    notes: string | readonly string[],
    duration: Tone.Unit.Time,
    time: number,
    velocity = 1,
  ): void {
    if (!this.initialized) {
      return;
    }
    if (!Number.isFinite(velocity) || velocity <= 0) {
      return;
    }

    const chordNotes: string[] = typeof notes === 'string' ? [notes] : [...notes];
    if (chordNotes.length === 0) {
      return;
    }

    const preset = KEYS_STYLE_PRESETS[this.currentStyle];
    const safeTime = this.guard.nextSafeTime(time);
    const safeVel = Math.min(1, velocity);

    if (preset.mode === 'brass') {
      this.brassSynth?.triggerAttackRelease(chordNotes, duration, safeTime, safeVel);
    } else {
      this.rhodesSynth?.triggerAttackRelease(chordNotes, duration, safeTime, safeVel);
    }
  }

  dispose(): void {
    this.initialized = false;
    this.rhodesSynth?.dispose();
    this.brassSynth?.dispose();
    this.keysFilter?.dispose();
    this.rhodesSynth = null;
    this.brassSynth = null;
    this.keysFilter = null;
    this.guard.reset();
  }
}
