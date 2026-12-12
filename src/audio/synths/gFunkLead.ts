import type * as Tone from 'tone';
import { tone } from '../tone.ts';
import type { DrumStyle } from '../grooves/types.ts';
import { MonotonicTimeGuard, type ProceduralSynth } from './BaseSynth.ts';

/** The audio clock the time guards floor start times at. */
const audioClock = (): number => tone().getContext().currentTime;

interface LeadStylePreset {
  readonly oscType: 'sine' | 'triangle';
  readonly portamento: number;
  readonly filterHz: number;
  readonly attack: number;
  readonly decay: number;
  readonly sustain: number;
  readonly release: number;
  readonly filterBaseHz: number;
  readonly filterOctaves: number;
}

const LEAD_STYLE_PRESETS: Record<DrumStyle, LeadStylePreset> = {
  gfunk: {
    oscType: 'sine',
    portamento: 0.055,
    filterHz: 4600,
    attack: 0.02,
    decay: 0.18,
    sustain: 0.72,
    release: 0.16,
    filterBaseHz: 900,
    filterOctaves: 2.2,
  },
  boombap: {
    oscType: 'triangle',
    portamento: 0.055,
    filterHz: 3900,
    attack: 0.016,
    decay: 0.2,
    sustain: 0.65,
    release: 0.14,
    filterBaseHz: 750,
    filterOctaves: 2.0,
  },
  mobb: {
    oscType: 'sine',
    portamento: 0.055,
    filterHz: 3600,
    attack: 0.022,
    decay: 0.22,
    sustain: 0.7,
    release: 0.18,
    filterBaseHz: 700,
    filterOctaves: 2.0,
  },
  hyphy: {
    oscType: 'triangle',
    portamento: 0.055,
    filterHz: 5200,
    attack: 0.012,
    decay: 0.16,
    sustain: 0.62,
    release: 0.12,
    filterBaseHz: 1100,
    filterOctaves: 2.4,
  },
  lofi: {
    oscType: 'triangle',
    portamento: 0.01,
    filterHz: 3100,
    attack: 0.004,
    decay: 0.14,
    sustain: 0.15,
    release: 0.12,
    filterBaseHz: 600,
    filterOctaves: 2.1,
  },
  trap808: {
    oscType: 'triangle',
    portamento: 0.01,
    filterHz: 4800,
    attack: 0.003,
    decay: 0.12,
    sustain: 0.12,
    release: 0.1,
    filterBaseHz: 850,
    filterOctaves: 2.6,
  },
};

/**
 * Monophonic G-Funk portamento whistle & plucked bell/clavinet lead routed to the `lead` bus.
 * Allocates zero Tone.js nodes until `init(leadBus)` is invoked.
 */
export class GFunkLead implements ProceduralSynth {
  private initialized = false;
  private currentStyle: DrumStyle = 'gfunk';

  private leadFilter: Tone.Filter | null = null;
  private synth: Tone.MonoSynth | null = null;
  private readonly guard = new MonotonicTimeGuard(audioClock);

  get isInitialized(): boolean {
    return this.initialized;
  }

  init(leadBus: Tone.ToneAudioNode): void {
    this.dispose();

    const preset = LEAD_STYLE_PRESETS[this.currentStyle];

    const leadFilter = new (tone().Filter)({
      type: 'lowpass',
      frequency: preset.filterHz,
      rolloff: -12,
      Q: 1.0,
    });
    leadFilter.connect(leadBus);

    const synth = new (tone().MonoSynth)({
      volume: -11,
      portamento: preset.portamento,
      oscillator: { type: preset.oscType },
      filter: {
        type: 'lowpass',
        rolloff: -12,
        frequency: preset.filterHz,
        Q: 1.2,
      },
      envelope: {
        attack: preset.attack,
        decay: preset.decay,
        sustain: preset.sustain,
        release: preset.release,
      },
      filterEnvelope: {
        attack: 0.008,
        decay: preset.decay,
        sustain: preset.sustain,
        release: preset.release,
        baseFrequency: preset.filterBaseHz,
        octaves: preset.filterOctaves,
      },
    });
    synth.connect(leadFilter);

    this.leadFilter = leadFilter;
    this.synth = synth;
    this.initialized = true;
  }

  setStyle(style: DrumStyle): void {
    this.currentStyle = style;
    if (!this.initialized || !this.synth) {
      return;
    }

    const preset = LEAD_STYLE_PRESETS[style];
    if (this.leadFilter) {
      this.leadFilter.frequency.value = preset.filterHz;
    }
    this.synth.set({
      portamento: preset.portamento,
      oscillator: { type: preset.oscType },
      filter: { frequency: preset.filterHz },
      envelope: {
        attack: preset.attack,
        decay: preset.decay,
        sustain: preset.sustain,
        release: preset.release,
      },
      filterEnvelope: {
        decay: preset.decay,
        sustain: preset.sustain,
        release: preset.release,
        baseFrequency: preset.filterBaseHz,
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
    this.leadFilter?.dispose();
    this.synth = null;
    this.leadFilter = null;
    this.guard.reset();
  }
}
