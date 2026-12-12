import type * as Tone from 'tone';
import { tone } from '../tone.ts';
import type { DrumStyle } from '../grooves/types.ts';
import { MonotonicTimeGuard } from './BaseSynth.ts';

/** The audio clock the time guards floor start times at. */
const audioClock = (): number => tone().getContext().currentTime;

interface DrumStylePreset {
  readonly kickPitch: string;
  readonly kickDuration: number;
  readonly kickDecay: number;
  readonly kickPitchDecay: number;
  readonly kickOctaves: number;
  readonly snareBodyPitch: string;
  readonly snareBodyDecay: number;
  readonly snareNoiseDecay: number;
  readonly snareFilterType: 'bandpass' | 'highpass';
  readonly snareFilterHz: number;
  readonly clapDecay: number;
  readonly clapFilterHz: number;
  readonly hatClosedDecay: number;
  readonly hatOpenDecay: number;
  readonly hatFilterHz: number;
}

const DRUM_STYLE_PRESETS: Record<DrumStyle, DrumStylePreset> = {
  boombap: {
    kickPitch: 'D1',
    kickDuration: 0.22,
    kickDecay: 0.22,
    kickPitchDecay: 0.045,
    kickOctaves: 5.5,
    snareBodyPitch: 'E2',
    snareBodyDecay: 0.12,
    snareNoiseDecay: 0.15,
    snareFilterType: 'bandpass',
    snareFilterHz: 2100,
    clapDecay: 0.13,
    clapFilterHz: 1350,
    hatClosedDecay: 0.045,
    hatOpenDecay: 0.22,
    hatFilterHz: 7800,
  },
  lofi: {
    kickPitch: 'C#1',
    kickDuration: 0.24,
    kickDecay: 0.24,
    kickPitchDecay: 0.05,
    kickOctaves: 4.5,
    snareBodyPitch: 'D2',
    snareBodyDecay: 0.11,
    snareNoiseDecay: 0.13,
    snareFilterType: 'bandpass',
    snareFilterHz: 1550,
    clapDecay: 0.11,
    clapFilterHz: 1120,
    hatClosedDecay: 0.038,
    hatOpenDecay: 0.18,
    hatFilterHz: 5600,
  },
  gfunk: {
    kickPitch: 'D1',
    kickDuration: 0.28,
    kickDecay: 0.28,
    kickPitchDecay: 0.055,
    kickOctaves: 6,
    snareBodyPitch: 'F2',
    snareBodyDecay: 0.12,
    snareNoiseDecay: 0.16,
    snareFilterType: 'highpass',
    snareFilterHz: 1850,
    clapDecay: 0.15,
    clapFilterHz: 1450,
    hatClosedDecay: 0.042,
    hatOpenDecay: 0.26,
    hatFilterHz: 8200,
  },
  mobb: {
    kickPitch: 'C#1',
    kickDuration: 0.34,
    kickDecay: 0.34,
    kickPitchDecay: 0.06,
    kickOctaves: 6.5,
    snareBodyPitch: 'E2',
    snareBodyDecay: 0.14,
    snareNoiseDecay: 0.17,
    snareFilterType: 'highpass',
    snareFilterHz: 1700,
    clapDecay: 0.16,
    clapFilterHz: 1320,
    hatClosedDecay: 0.04,
    hatOpenDecay: 0.24,
    hatFilterHz: 7600,
  },
  hyphy: {
    kickPitch: 'D#1',
    kickDuration: 0.24,
    kickDecay: 0.24,
    kickPitchDecay: 0.04,
    kickOctaves: 6,
    snareBodyPitch: 'F#2',
    snareBodyDecay: 0.1,
    snareNoiseDecay: 0.14,
    snareFilterType: 'highpass',
    snareFilterHz: 2250,
    clapDecay: 0.14,
    clapFilterHz: 1620,
    hatClosedDecay: 0.035,
    hatOpenDecay: 0.2,
    hatFilterHz: 8600,
  },
  trap808: {
    kickPitch: 'C1',
    kickDuration: 0.55,
    kickDecay: 0.55,
    kickPitchDecay: 0.075,
    kickOctaves: 7,
    snareBodyPitch: 'F2',
    snareBodyDecay: 0.11,
    snareNoiseDecay: 0.15,
    snareFilterType: 'highpass',
    snareFilterHz: 2300,
    clapDecay: 0.15,
    clapFilterHz: 1500,
    hatClosedDecay: 0.032,
    hatOpenDecay: 0.25,
    hatFilterHz: 8800,
  },
};

function clampVelocity(velocity: number): number | null {
  if (!Number.isFinite(velocity) || velocity <= 0) {
    return null;
  }
  return Math.min(1, velocity);
}

/**
 * Multi-voice procedural hip-hop drum kit routed to dedicated `drums` and `hats` mixer buses.
 * Allocates zero Tone.js nodes until `init(drumsBus, hatsBus)` is invoked.
 */
export class HiphopDrums {
  private initialized = false;
  private currentStyle: DrumStyle = 'boombap';
  private crackleToggle = false;

  private kick: Tone.MembraneSynth | null = null;
  private snareBody: Tone.MembraneSynth | null = null;
  private snareNoise: Tone.NoiseSynth | null = null;
  private snareFilter: Tone.Filter | null = null;
  private clapNoise: Tone.NoiseSynth | null = null;
  private clapFilter: Tone.Filter | null = null;
  private hatClosed: Tone.NoiseSynth | null = null;
  private hatOpen: Tone.NoiseSynth | null = null;
  private hatFilter: Tone.Filter | null = null;
  private lofiCrackle: Tone.NoiseSynth | null = null;
  private crackleFilter: Tone.Filter | null = null;

  private readonly kickGuard = new MonotonicTimeGuard(audioClock);
  private readonly snareBodyGuard = new MonotonicTimeGuard(audioClock);
  private readonly snareNoiseGuard = new MonotonicTimeGuard(audioClock);
  private readonly clapGuard = new MonotonicTimeGuard(audioClock);
  private readonly hatClosedGuard = new MonotonicTimeGuard(audioClock);
  private readonly hatOpenGuard = new MonotonicTimeGuard(audioClock);
  private readonly crackleGuard = new MonotonicTimeGuard(audioClock);

  get isInitialized(): boolean {
    return this.initialized;
  }

  init(drumsBus: Tone.ToneAudioNode, hatsBus: Tone.ToneAudioNode): void {
    this.dispose();

    const preset = DRUM_STYLE_PRESETS[this.currentStyle];

    const kick = new (tone().MembraneSynth)({
      volume: -7,
      pitchDecay: preset.kickPitchDecay,
      octaves: preset.kickOctaves,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.002, decay: preset.kickDecay, sustain: 0.01, release: 0.08 },
    });
    kick.connect(drumsBus);

    const snareBody = new (tone().MembraneSynth)({
      volume: -13,
      pitchDecay: 0.025,
      octaves: 3,
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.002, decay: preset.snareBodyDecay, sustain: 0, release: 0.04 },
    });
    snareBody.connect(drumsBus);

    const snareFilter = new (tone().Filter)({
      type: preset.snareFilterType,
      frequency: preset.snareFilterHz,
      Q: 1.1,
    });
    snareFilter.connect(drumsBus);

    const snareNoise = new (tone().NoiseSynth)({
      volume: -10,
      noise: { type: 'white' },
      envelope: { attack: 0.002, decay: preset.snareNoiseDecay, sustain: 0, release: 0.04 },
    });
    snareNoise.connect(snareFilter);

    const clapFilter = new (tone().Filter)({
      type: 'bandpass',
      frequency: preset.clapFilterHz,
      Q: 1.6,
    });
    clapFilter.connect(drumsBus);

    const clapNoise = new (tone().NoiseSynth)({
      volume: -11,
      noise: { type: 'white' },
      envelope: { attack: 0.003, decay: preset.clapDecay, sustain: 0, release: 0.05 },
    });
    clapNoise.connect(clapFilter);

    const hatFilter = new (tone().Filter)({
      type: 'highpass',
      frequency: preset.hatFilterHz,
      Q: 0.8,
    });
    hatFilter.connect(hatsBus);

    const hatClosed = new (tone().NoiseSynth)({
      volume: -14,
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: preset.hatClosedDecay, sustain: 0, release: 0.02 },
    });
    hatClosed.connect(hatFilter);

    const hatOpen = new (tone().NoiseSynth)({
      volume: -14,
      noise: { type: 'white' },
      envelope: { attack: 0.002, decay: preset.hatOpenDecay, sustain: 0, release: 0.06 },
    });
    hatOpen.connect(hatFilter);

    const crackleFilter = new (tone().Filter)({
      type: 'bandpass',
      frequency: 2600,
      Q: 1.8,
    });
    crackleFilter.connect(hatsBus);

    const lofiCrackle = new (tone().NoiseSynth)({
      volume: -28,
      noise: { type: 'pink' },
      envelope: { attack: 0.002, decay: 0.018, sustain: 0, release: 0.01 },
    });
    lofiCrackle.connect(crackleFilter);

    this.kick = kick;
    this.snareBody = snareBody;
    this.snareFilter = snareFilter;
    this.snareNoise = snareNoise;
    this.clapFilter = clapFilter;
    this.clapNoise = clapNoise;
    this.hatFilter = hatFilter;
    this.hatClosed = hatClosed;
    this.hatOpen = hatOpen;
    this.crackleFilter = crackleFilter;
    this.lofiCrackle = lofiCrackle;
    this.initialized = true;
  }

  setStyle(style: DrumStyle): void {
    this.currentStyle = style;
    if (!this.initialized) {
      return;
    }

    const preset = DRUM_STYLE_PRESETS[style];
    this.kick?.set({
      pitchDecay: preset.kickPitchDecay,
      octaves: preset.kickOctaves,
      envelope: { decay: preset.kickDecay },
    });
    this.snareBody?.set({
      envelope: { decay: preset.snareBodyDecay },
    });
    if (this.snareFilter) {
      this.snareFilter.type = preset.snareFilterType;
      this.snareFilter.frequency.value = preset.snareFilterHz;
    }
    this.snareNoise?.set({
      envelope: { decay: preset.snareNoiseDecay },
    });
    if (this.clapFilter) {
      this.clapFilter.frequency.value = preset.clapFilterHz;
    }
    this.clapNoise?.set({
      envelope: { decay: preset.clapDecay },
    });
    if (this.hatFilter) {
      this.hatFilter.frequency.value = preset.hatFilterHz;
    }
    this.hatClosed?.set({
      envelope: { decay: preset.hatClosedDecay },
    });
    this.hatOpen?.set({
      envelope: { decay: preset.hatOpenDecay },
    });
  }

  triggerKick(time: number, velocity = 1): void {
    if (!this.initialized || !this.kick) {
      return;
    }
    const safeVel = clampVelocity(velocity);
    if (safeVel === null) {
      return;
    }
    const preset = DRUM_STYLE_PRESETS[this.currentStyle];
    const safeTime = this.kickGuard.nextSafeTime(time);
    this.kick.triggerAttackRelease(preset.kickPitch, preset.kickDuration, safeTime, safeVel);
  }

  triggerSnare(time: number, velocity = 1): void {
    if (!this.initialized || !this.snareBody || !this.snareNoise) {
      return;
    }
    const safeVel = clampVelocity(velocity);
    if (safeVel === null) {
      return;
    }
    const preset = DRUM_STYLE_PRESETS[this.currentStyle];
    const safeBodyTime = this.snareBodyGuard.nextSafeTime(time);
    const safeNoiseTime = this.snareNoiseGuard.nextSafeTime(time);
    this.snareBody.triggerAttackRelease(preset.snareBodyPitch, 0.1, safeBodyTime, safeVel * 0.85);
    this.snareNoise.triggerAttackRelease(preset.snareNoiseDecay, safeNoiseTime, safeVel);
  }

  triggerClap(time: number, velocity = 1): void {
    if (!this.initialized || !this.clapNoise) {
      return;
    }
    const safeVel = clampVelocity(velocity);
    if (safeVel === null) {
      return;
    }
    const preset = DRUM_STYLE_PRESETS[this.currentStyle];
    const safeTime = this.clapGuard.nextSafeTime(time);
    this.clapNoise.triggerAttackRelease(preset.clapDecay, safeTime, safeVel);
  }

  triggerHatClosed(time: number, velocity = 1): void {
    if (!this.initialized || !this.hatClosed) {
      return;
    }
    const safeVel = clampVelocity(velocity);
    if (safeVel === null) {
      return;
    }
    const preset = DRUM_STYLE_PRESETS[this.currentStyle];
    const safeTime = this.hatClosedGuard.nextSafeTime(time);
    this.hatClosed.triggerAttackRelease(preset.hatClosedDecay, safeTime, safeVel);
    this.maybeTriggerLofiCrackle(time, safeVel);
  }

  triggerHatOpen(time: number, velocity = 1): void {
    if (!this.initialized || !this.hatOpen) {
      return;
    }
    const safeVel = clampVelocity(velocity);
    if (safeVel === null) {
      return;
    }
    const preset = DRUM_STYLE_PRESETS[this.currentStyle];
    const safeTime = this.hatOpenGuard.nextSafeTime(time);
    this.hatOpen.triggerAttackRelease(preset.hatOpenDecay, safeTime, safeVel);
    this.maybeTriggerLofiCrackle(time, safeVel);
  }

  dispose(): void {
    this.initialized = false;
    this.crackleToggle = false;

    this.kick?.dispose();
    this.snareBody?.dispose();
    this.snareNoise?.dispose();
    this.snareFilter?.dispose();
    this.clapNoise?.dispose();
    this.clapFilter?.dispose();
    this.hatClosed?.dispose();
    this.hatOpen?.dispose();
    this.hatFilter?.dispose();
    this.lofiCrackle?.dispose();
    this.crackleFilter?.dispose();

    this.kick = null;
    this.snareBody = null;
    this.snareNoise = null;
    this.snareFilter = null;
    this.clapNoise = null;
    this.clapFilter = null;
    this.hatClosed = null;
    this.hatOpen = null;
    this.hatFilter = null;
    this.lofiCrackle = null;
    this.crackleFilter = null;

    this.kickGuard.reset();
    this.snareBodyGuard.reset();
    this.snareNoiseGuard.reset();
    this.clapGuard.reset();
    this.hatClosedGuard.reset();
    this.hatOpenGuard.reset();
    this.crackleGuard.reset();
  }

  private maybeTriggerLofiCrackle(time: number, velocity: number): void {
    if (this.currentStyle !== 'lofi' || !this.lofiCrackle) {
      return;
    }
    this.crackleToggle = !this.crackleToggle;
    if (!this.crackleToggle) {
      return;
    }
    const safeTime = this.crackleGuard.nextSafeTime(time);
    this.lofiCrackle.triggerAttackRelease(0.02, safeTime, Math.min(0.45, velocity * 0.45));
  }
}
