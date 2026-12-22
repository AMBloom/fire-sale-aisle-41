import type * as Tone from 'tone';
import { tone } from '../tone.ts';
import { MonotonicTimeGuard } from './BaseSynth.ts';

/** The audio clock the PA time guards floor start times at. */
const audioClock = (): number => tone().getContext().currentTime;

export const DIALOGUE_BLIP_MIN_INTERVAL_MS = 45;

export type DialogueSpeaker = 'forty' | 'elder' | 'brandon';
export type SampleEffectKind = 'buff' | 'nerf';

export const SPEAKER_BLIP_PITCH_HZ: Readonly<Record<DialogueSpeaker, number>> = {
  forty: 290,
  brandon: 420,
  elder: 640,
};

const FIRE_MIN_URGENCY = 0.1;
const FIRE_MIN_DB = -44;
const FIRE_MAX_DB = -22;
const TIME_EPSILON_SEC = 1e-4;

/**
 * Pure throttle check for typewriter dialogue blips.
 * Zero Tone.js dependency so it can be unit-tested directly in Node.
 */
export function shouldTriggerBlip(
  nowMs: number,
  lastBlipMs: number,
  minIntervalMs: number = DIALOGUE_BLIP_MIN_INTERVAL_MS,
): boolean {
  if (!Number.isFinite(nowMs) || Number.isNaN(lastBlipMs)) {
    return false;
  }
  const interval = Number.isFinite(minIntervalMs)
    ? Math.max(0, minIntervalMs)
    : DIALOGUE_BLIP_MIN_INTERVAL_MS;
  return nowMs - lastBlipMs >= interval;
}

/**
 * Maps fire proximity urgency onto a gentle ambient volume in [-44, -22] dB,
 * or returns `null` when urgency is non-finite or <= 0.1 (ambience silenced).
 */
export function computeFireAmbienceDb(urgency: number): number | null {
  if (!Number.isFinite(urgency) || urgency <= FIRE_MIN_URGENCY) {
    return null;
  }
  const clamped = Math.min(1, urgency);
  const t = (clamped - FIRE_MIN_URGENCY) / (1 - FIRE_MIN_URGENCY);
  const db = FIRE_MIN_DB + t * (FIRE_MAX_DB - FIRE_MIN_DB);
  return Math.min(FIRE_MAX_DB, db);
}

/**
 * Per-voice monotonic timestamp guard preventing Tone.js errors when
 * multiple triggers land within the same audio render quantum.
 */
class SfxTimeGuard {
  private lastTime = -Infinity;

  nextSafeTime(time: number): number {
    const base = Number.isFinite(time) ? Math.max(0, time) : 0;
    const safe = Math.max(base, this.lastTime + TIME_EPSILON_SEC);
    this.lastTime = safe;
    return safe;
  }

  reset(): void {
    this.lastTime = -Infinity;
  }
}

function transposeHz(baseHz: number, semitones: number): number {
  return baseHz * Math.pow(2, semitones / 12);
}

/**
 * Retro 8-bit / wholesale-arcade SFX engine.
 * Allocates ZERO Tone.js nodes in its constructor; all nodes are lazily created in `init(sfxBus)`.
 * Every trigger/control method returns immediately before touching `Tone.now()` if uninitialized.
 */
export class SfxEngine {
  private initialized = false;
  private lastBlipMs = -Infinity;
  private fireStarted = false;

  private driftSynth: Tone.MonoSynth | null = null;
  private driftNoise: Tone.NoiseSynth | null = null;
  private driftNoiseFilter: Tone.Filter | null = null;

  private pspspsNoise: Tone.NoiseSynth | null = null;
  private pspspsFilter: Tone.Filter | null = null;

  private meowSynth: Tone.Synth | null = null;
  private chimeSynth: Tone.Synth | null = null;
  private fanfareSynth: Tone.Synth | null = null;
  private tromboneSynth: Tone.MonoSynth | null = null;
  private blipSynth: Tone.Synth | null = null;
  private utilitySynth: Tone.Synth | null = null;

  private printerNoise: Tone.NoiseSynth | null = null;
  private printerFilter: Tone.Filter | null = null;
  private printerClickSynth: Tone.MembraneSynth | null = null;

  private whooshNoise: Tone.NoiseSynth | null = null;
  private whooshFilter: Tone.Filter | null = null;

  private paFilter: Tone.Filter | null = null;
  private paNoise: Tone.NoiseSynth | null = null;
  private paSquawkSynth: Tone.MonoSynth | null = null;

  private foamFilter: Tone.Filter | null = null;
  private foamNoise: Tone.NoiseSynth | null = null;

  private fireNoise: Tone.Noise | null = null;
  private fireFilter: Tone.Filter | null = null;
  private fireVolume: Tone.Volume | null = null;

  private readonly driftSynthGuard = new SfxTimeGuard();
  private readonly driftNoiseGuard = new SfxTimeGuard();
  private readonly pspspsNoiseGuard = new SfxTimeGuard();
  private readonly meowSynthGuard = new SfxTimeGuard();
  private readonly chimeSynthGuard = new SfxTimeGuard();
  private readonly fanfareSynthGuard = new SfxTimeGuard();
  private readonly tromboneSynthGuard = new SfxTimeGuard();
  private readonly blipSynthGuard = new SfxTimeGuard();
  private readonly utilitySynthGuard = new SfxTimeGuard();
  private readonly printerNoiseGuard = new SfxTimeGuard();
  private readonly printerClickGuard = new SfxTimeGuard();
  private readonly whooshNoiseGuard = new SfxTimeGuard();
  private readonly paNoiseGuard = new MonotonicTimeGuard(audioClock);
  private readonly paSquawkGuard = new MonotonicTimeGuard(audioClock);
  private readonly foamFilterGuard = new MonotonicTimeGuard(audioClock);
  private readonly foamNoiseGuard = new MonotonicTimeGuard(audioClock);
  private readonly fireGuard = new SfxTimeGuard();

  get isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Lazily allocates conservative (-9 dB to -16 dB) Tone.js voices routed into `sfxBus`.
   */
  init(sfxBus: Tone.ToneAudioNode): void {
    this.dispose();

    const driftSynth = new (tone().MonoSynth)({
      oscillator: { type: 'square' },
      filter: { Q: 2, type: 'bandpass', rolloff: -12 },
      envelope: { attack: 0.004, decay: 0.07, sustain: 0.05, release: 0.03 },
      filterEnvelope: {
        attack: 0.004,
        decay: 0.07,
        sustain: 0.2,
        release: 0.03,
        baseFrequency: 900,
        octaves: 1.5,
      },
      volume: -13,
    }).connect(sfxBus);

    const driftNoiseFilter = new (tone().Filter)({
      type: 'bandpass',
      frequency: 1850,
      Q: 1.2,
    }).connect(sfxBus);
    const driftNoise = new (tone().NoiseSynth)({
      noise: { type: 'white' },
      envelope: { attack: 0.002, decay: 0.055, sustain: 0, release: 0.02 },
      volume: -15,
    }).connect(driftNoiseFilter);

    const pspspsFilter = new (tone().Filter)({
      type: 'highpass',
      frequency: 3800,
      Q: 1.4,
    }).connect(sfxBus);
    const pspspsNoise = new (tone().NoiseSynth)({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.028, sustain: 0, release: 0.01 },
      volume: -12,
    }).connect(pspspsFilter);

    const meowSynth = new (tone().Synth)({
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.012, decay: 0.11, sustain: 0.25, release: 0.06 },
      volume: -11,
    }).connect(sfxBus);

    const chimeSynth = new (tone().Synth)({
      oscillator: { type: 'square' },
      envelope: { attack: 0.004, decay: 0.09, sustain: 0.12, release: 0.06 },
      volume: -12,
    }).connect(sfxBus);

    const fanfareSynth = new (tone().Synth)({
      oscillator: { type: 'square' },
      envelope: { attack: 0.006, decay: 0.14, sustain: 0.28, release: 0.12 },
      volume: -10,
    }).connect(sfxBus);

    const tromboneSynth = new (tone().MonoSynth)({
      oscillator: { type: 'sawtooth' },
      filter: { Q: 2.5, type: 'lowpass', rolloff: -12 },
      envelope: { attack: 0.015, decay: 0.16, sustain: 0.3, release: 0.1 },
      filterEnvelope: {
        attack: 0.02,
        decay: 0.14,
        sustain: 0.25,
        release: 0.08,
        baseFrequency: 420,
        octaves: 1.8,
      },
      volume: -11,
    }).connect(sfxBus);

    const blipSynth = new (tone().Synth)({
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.002, decay: 0.026, sustain: 0, release: 0.01 },
      volume: -14,
    }).connect(sfxBus);

    const utilitySynth = new (tone().Synth)({
      oscillator: { type: 'square' },
      envelope: { attack: 0.004, decay: 0.07, sustain: 0.2, release: 0.03 },
      volume: -12,
    }).connect(sfxBus);

    const printerFilter = new (tone().Filter)({
      type: 'highpass',
      frequency: 2800,
      Q: 1.2,
    }).connect(sfxBus);
    const printerNoise = new (tone().NoiseSynth)({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.014, sustain: 0, release: 0.006 },
      volume: -14,
    }).connect(printerFilter);
    const printerClickSynth = new (tone().MembraneSynth)({
      pitchDecay: 0.008,
      octaves: 3,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.001, decay: 0.018, sustain: 0, release: 0.008 },
      volume: -15,
    }).connect(sfxBus);

    const whooshFilter = new (tone().Filter)({
      type: 'bandpass',
      frequency: 950,
      Q: 1.1,
    }).connect(sfxBus);
    const whooshNoise = new (tone().NoiseSynth)({
      noise: { type: 'pink' },
      envelope: { attack: 0.02, decay: 0.24, sustain: 0.08, release: 0.12 },
      volume: -11,
    }).connect(whooshFilter);

    const paFilter = new (tone().Filter)({
      type: 'bandpass',
      frequency: 1950,
      Q: 3.2,
    }).connect(sfxBus);
    const paNoise = new (tone().NoiseSynth)({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.036, sustain: 0, release: 0.012 },
      volume: -13,
    }).connect(paFilter);
    const paSquawkSynth = new (tone().MonoSynth)({
      oscillator: { type: 'square' },
      filter: { Q: 3.0, type: 'bandpass', rolloff: -12 },
      envelope: { attack: 0.003, decay: 0.072, sustain: 0.08, release: 0.024 },
      filterEnvelope: {
        attack: 0.003,
        decay: 0.068,
        sustain: 0.15,
        release: 0.02,
        baseFrequency: 1250,
        octaves: 1.2,
      },
      volume: -12,
    }).connect(paFilter);

    const foamFilter = new (tone().Filter)({
      type: 'bandpass',
      frequency: 2400,
      Q: 1.8,
    }).connect(sfxBus);
    const foamNoise = new (tone().NoiseSynth)({
      noise: { type: 'white' },
      envelope: { attack: 0.005, decay: 0.16, sustain: 0.04, release: 0.04 },
      volume: -12,
    }).connect(foamFilter);

    const fireVolume = new (tone().Volume)(-60);
    fireVolume.mute = true;
    const fireFilter = new (tone().Filter)({
      type: 'bandpass',
      frequency: 1200,
      Q: 1.4,
    });
    const fireNoise = new (tone().Noise)('pink');
    fireNoise.chain(fireFilter, fireVolume, sfxBus);

    this.driftSynth = driftSynth;
    this.driftNoise = driftNoise;
    this.driftNoiseFilter = driftNoiseFilter;

    this.pspspsNoise = pspspsNoise;
    this.pspspsFilter = pspspsFilter;

    this.meowSynth = meowSynth;
    this.chimeSynth = chimeSynth;
    this.fanfareSynth = fanfareSynth;
    this.tromboneSynth = tromboneSynth;
    this.blipSynth = blipSynth;
    this.utilitySynth = utilitySynth;

    this.printerNoise = printerNoise;
    this.printerFilter = printerFilter;
    this.printerClickSynth = printerClickSynth;

    this.whooshNoise = whooshNoise;
    this.whooshFilter = whooshFilter;

    this.paFilter = paFilter;
    this.paNoise = paNoise;
    this.paSquawkSynth = paSquawkSynth;

    this.foamFilter = foamFilter;
    this.foamNoise = foamNoise;

    this.fireNoise = fireNoise;
    this.fireFilter = fireFilter;
    this.fireVolume = fireVolume;
    this.fireStarted = false;

    this.initialized = true;
  }

  /**
   * 8-bit squeaky front-left wheel pitch-sweep chirp + brief skid noise burst.
   */
  playCartDrift(): void {
    if (!this.initialized) {
      return;
    }
    const now = tone().now();

    if (this.driftSynth) {
      const t = this.driftSynthGuard.nextSafeTime(now);
      this.driftSynth.frequency.cancelScheduledValues(t);
      this.driftSynth.triggerAttackRelease(760, 0.075, t, 0.55);
      this.driftSynth.frequency.setValueAtTime(760, t);
      this.driftSynth.frequency.exponentialRampToValueAtTime(1380, t + 0.065);
    }

    if (this.driftNoise) {
      const nt = this.driftNoiseGuard.nextSafeTime(now + 0.005);
      this.driftNoise.triggerAttackRelease(0.05, nt, 0.45);
    }
  }

  /**
   * Triple rapid high-passed noise "ps-ps-ps" chirp.
   */
  playPspsps(): void {
    if (!this.initialized) {
      return;
    }
    if (!this.pspspsNoise) {
      return;
    }
    const now = tone().now();
    const offsets = [0, 0.065, 0.13];
    const velocities = [0.6, 0.72, 0.8];

    for (let i = 0; i < offsets.length; i += 1) {
      const t = this.pspspsNoiseGuard.nextSafeTime(now + offsets[i]);
      this.pspspsNoise.triggerAttackRelease(0.028, t, velocities[i]);
    }
  }

  /**
   * Ascending 8-bit meow glide + cheerful 3-note arpeggio pitched slightly higher per cat (1..3).
   */
  playCatRescue(totalRescued: number): void {
    if (!this.initialized) {
      return;
    }
    const now = tone().now();
    const clampedIndex = Math.max(
      0,
      Math.min(2, (Number.isFinite(totalRescued) ? Math.floor(totalRescued) : 1) - 1),
    );
    const semitones = clampedIndex * 2;

    if (this.meowSynth) {
      const mt = this.meowSynthGuard.nextSafeTime(now);
      const startHz = transposeHz(440, semitones);
      const peakHz = transposeHz(784, semitones);
      this.meowSynth.frequency.cancelScheduledValues(mt);
      this.meowSynth.triggerAttackRelease(startHz, 0.13, mt, 0.75);
      this.meowSynth.frequency.setValueAtTime(startHz, mt);
      this.meowSynth.frequency.exponentialRampToValueAtTime(peakHz, mt + 0.11);
    }

    if (this.chimeSynth) {
      const notesHz = [523.25, 659.25, 783.99];
      for (let i = 0; i < notesHz.length; i += 1) {
        const ct = this.chimeSynthGuard.nextSafeTime(now + 0.13 + i * 0.065);
        this.chimeSynth.triggerAttackRelease(transposeHz(notesHz[i], semitones), 0.075, ct, 0.65);
      }
    }
  }

  /**
   * Wholesale barcode scanner beep (~1760 Hz) followed by a 2-note retro register chime.
   */
  playShoppingPickup(): void {
    if (!this.initialized) {
      return;
    }
    if (!this.chimeSynth) {
      return;
    }
    const now = tone().now();

    const scanTime = this.chimeSynthGuard.nextSafeTime(now);
    this.chimeSynth.triggerAttackRelease(1760, 0.042, scanTime, 0.6);

    const chimeOne = this.chimeSynthGuard.nextSafeTime(now + 0.065);
    this.chimeSynth.triggerAttackRelease(987.77, 0.06, chimeOne, 0.65);

    const chimeTwo = this.chimeSynthGuard.nextSafeTime(now + 0.135);
    this.chimeSynth.triggerAttackRelease(1318.51, 0.11, chimeTwo, 0.75);
  }

  /**
   * Bright ascending power-up arpeggio ('buff') vs. comedic descending wah-trombone pitch bend ('nerf').
   */
  playSampleEffect(kind: SampleEffectKind): void {
    if (!this.initialized) {
      return;
    }
    const now = tone().now();

    if (kind === 'buff') {
      if (!this.chimeSynth) {
        return;
      }
      const arpHz = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < arpHz.length; i += 1) {
        const t = this.chimeSynthGuard.nextSafeTime(now + i * 0.055);
        this.chimeSynth.triggerAttackRelease(arpHz[i], i === 3 ? 0.16 : 0.065, t, 0.72);
      }
      return;
    }

    if (!this.tromboneSynth) {
      return;
    }
    const notes: ReadonlyArray<{ startHz: number; endHz: number; offset: number; dur: number }> = [
      { startHz: 311.13, endHz: 293.66, offset: 0, dur: 0.12 },
      { startHz: 293.66, endHz: 277.18, offset: 0.14, dur: 0.12 },
      { startHz: 261.63, endHz: 155.56, offset: 0.28, dur: 0.26 },
    ];
    for (const step of notes) {
      const t = this.tromboneSynthGuard.nextSafeTime(now + step.offset);
      this.tromboneSynth.frequency.cancelScheduledValues(t);
      this.tromboneSynth.triggerAttackRelease(step.startHz, step.dur, t, 0.72);
      this.tromboneSynth.frequency.setValueAtTime(step.startHz, t);
      this.tromboneSynth.frequency.exponentialRampToValueAtTime(step.endHz, t + step.dur * 0.88);
    }
  }

  /**
   * Speaker-tuned retro typewriter blip throttled to >= 45ms.
   */
  playDialogueBlip(speaker: DialogueSpeaker): void {
    if (!this.initialized) {
      return;
    }
    const nowMs = performance.now();
    if (!shouldTriggerBlip(nowMs, this.lastBlipMs, DIALOGUE_BLIP_MIN_INTERVAL_MS)) {
      return;
    }
    this.lastBlipMs = nowMs;

    if (!this.blipSynth) {
      return;
    }
    const baseHz = SPEAKER_BLIP_PITCH_HZ[speaker];
    const t = this.blipSynthGuard.nextSafeTime(tone().now());
    this.blipSynth.triggerAttackRelease(baseHz, 0.028, t, 0.52);
  }

  /**
   * Retro warehouse PA mic-key static burst (~36ms) + nasal feedback squawk (~72ms).
   */
  playPaSquawk(): void {
    if (!this.initialized) {
      return;
    }
    const now = tone().now();

    if (this.paNoise) {
      const nt = this.paNoiseGuard.nextSafeTime(now);
      this.paNoise.triggerAttackRelease(0.036, nt, 0.68);
    }

    if (this.paSquawkSynth) {
      const st = this.paSquawkGuard.nextSafeTime(now + 0.034);
      this.paSquawkSynth.frequency.cancelScheduledValues(st);
      this.paSquawkSynth.triggerAttackRelease(1280, 0.072, st, 0.72);
      this.paSquawkSynth.frequency.setValueAtTime(1280, st);
      this.paSquawkSynth.frequency.exponentialRampToValueAtTime(1780, st + 0.034);
      this.paSquawkSynth.frequency.exponentialRampToValueAtTime(1420, st + 0.064);
    }
  }

  /**
   * Pressurized Mini Foam Spritz hiss sweeping bandpass cutoff 2600 -> 950 Hz over 180ms.
   */
  playFoamSpritz(): void {
    if (!this.initialized || !this.foamFilter || !this.foamNoise) {
      return;
    }
    const now = tone().now();
    const ft = this.foamFilterGuard.nextSafeTime(now);
    const nt = this.foamNoiseGuard.nextSafeTime(now);
    this.foamFilter.frequency.cancelScheduledValues(ft);
    this.foamFilter.frequency.setValueAtTime(2600, ft);
    this.foamFilter.frequency.exponentialRampToValueAtTime(950, ft + 0.18);
    this.foamNoise.triggerAttackRelease(0.18, nt, 0.72);
  }

  /**
   * Playful retro DJ flick + ascending arpeggio flourish when clicking Spotlight Brandon on TitleScreen.
   */
  playTitleSpinFlourish(): void {
    if (!this.initialized) {
      return;
    }
    const now = tone().now();
    if (this.driftNoise) {
      const nt = this.driftNoiseGuard.nextSafeTime(now);
      this.driftNoise.triggerAttackRelease(0.04, nt, 0.52);
    }
    if (this.chimeSynth) {
      const notesHz = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < notesHz.length; i += 1) {
        const ct = this.chimeSynthGuard.nextSafeTime(now + 0.03 + i * 0.045);
        this.chimeSynth.triggerAttackRelease(notesHz[i], i === 3 ? 0.12 : 0.055, ct, 0.65);
      }
    }
  }

  /**
   * Warm 2-note pop when dropping a Rotisserie Decoy on the floor.
   */
  playDecoyDrop(): void {
    if (!this.initialized || !this.utilitySynth) {
      return;
    }
    const now = tone().now();
    const t1 = this.utilitySynthGuard.nextSafeTime(now);
    this.utilitySynth.triggerAttackRelease(587.33, 0.055, t1, 0.68);
    const t2 = this.utilitySynthGuard.nextSafeTime(now + 0.065);
    this.utilitySynth.triggerAttackRelease(880, 0.085, t2, 0.74);
  }

  /**
   * Sci-fi frequency-sweep warp bleep when toggling the Palette Inverter power-up.
   */
  playPaletteInvert(): void {
    if (!this.initialized || !this.utilitySynth) {
      return;
    }
    const now = tone().now();
    const t1 = this.utilitySynthGuard.nextSafeTime(now);
    this.utilitySynth.frequency.cancelScheduledValues(t1);
    this.utilitySynth.triggerAttackRelease(330, 0.09, t1, 0.65);
    this.utilitySynth.frequency.setValueAtTime(330, t1);
    this.utilitySynth.frequency.exponentialRampToValueAtTime(1320, t1 + 0.08);
    const t2 = this.utilitySynthGuard.nextSafeTime(now + 0.095);
    this.utilitySynth.frequency.cancelScheduledValues(t2);
    this.utilitySynth.triggerAttackRelease(1320, 0.11, t2, 0.6);
    this.utilitySynth.frequency.setValueAtTime(1320, t2);
    this.utilitySynth.frequency.exponentialRampToValueAtTime(440, t2 + 0.1);
  }

  /**
   * Candle-blowout filtered-noise whoosh + joyful 4-note retro fanfare.
   */
  playLevelClear(): void {
    if (!this.initialized) {
      return;
    }
    const now = tone().now();

    if (this.whooshFilter && this.whooshNoise) {
      const wt = this.whooshNoiseGuard.nextSafeTime(now);
      this.whooshFilter.frequency.cancelScheduledValues(wt);
      this.whooshFilter.frequency.setValueAtTime(1400, wt);
      this.whooshFilter.frequency.exponentialRampToValueAtTime(340, wt + 0.26);
      this.whooshNoise.triggerAttackRelease(0.24, wt, 0.65);
    }

    if (this.fanfareSynth) {
      const fanfare: ReadonlyArray<{ hz: number; offset: number; dur: number }> = [
        { hz: 523.25, offset: 0.08, dur: 0.09 },
        { hz: 659.25, offset: 0.18, dur: 0.09 },
        { hz: 783.99, offset: 0.28, dur: 0.09 },
        { hz: 1046.5, offset: 0.39, dur: 0.28 },
      ];
      for (const note of fanfare) {
        const ft = this.fanfareSynthGuard.nextSafeTime(now + note.offset);
        this.fanfareSynth.triggerAttackRelease(note.hz, note.dur, ft, 0.78);
      }
    }
  }

  /**
   * Cartoon flame sizzle + descending arcade defeat cadence.
   */
  playLevelFailed(): void {
    if (!this.initialized) {
      return;
    }
    const now = tone().now();

    if (this.whooshFilter && this.whooshNoise) {
      const wt = this.whooshNoiseGuard.nextSafeTime(now);
      this.whooshFilter.frequency.cancelScheduledValues(wt);
      this.whooshFilter.frequency.setValueAtTime(2400, wt);
      this.whooshFilter.frequency.exponentialRampToValueAtTime(620, wt + 0.24);
      this.whooshNoise.triggerAttackRelease(0.22, wt, 0.65);
    }

    if (this.fanfareSynth) {
      const descent: ReadonlyArray<{ hz: number; offset: number; dur: number }> = [
        { hz: 392.0, offset: 0.06, dur: 0.12 },
        { hz: 369.99, offset: 0.2, dur: 0.12 },
        { hz: 349.23, offset: 0.34, dur: 0.12 },
        { hz: 261.63, offset: 0.48, dur: 0.3 },
      ];
      for (const note of descent) {
        const ft = this.fanfareSynthGuard.nextSafeTime(now + note.offset);
        this.fanfareSynth.triggerAttackRelease(note.hz, note.dur, ft, 0.72);
      }
    }
  }

  /**
   * Reversing amber-beacon double-beep (~1100 Hz, ready for Sprint 5).
   */
  playForkliftBeep(): void {
    if (!this.initialized) {
      return;
    }
    if (!this.utilitySynth) {
      return;
    }
    const now = tone().now();
    const first = this.utilitySynthGuard.nextSafeTime(now);
    this.utilitySynth.triggerAttackRelease(1100, 0.08, first, 0.65);

    const second = this.utilitySynthGuard.nextSafeTime(now + 0.15);
    this.utilitySynth.triggerAttackRelease(1100, 0.08, second, 0.65);
  }

  /**
   * Crisp dot-matrix thermal printer mechanical tick (ready for Sprint 5).
   */
  playReceiptPrintTick(): void {
    if (!this.initialized) {
      return;
    }
    const now = tone().now();

    if (this.printerNoise) {
      const nt = this.printerNoiseGuard.nextSafeTime(now);
      this.printerNoise.triggerAttackRelease(0.014, nt, 0.55);
    }
    if (this.printerClickSynth) {
      const ct = this.printerClickGuard.nextSafeTime(now);
      this.printerClickSynth.triggerAttackRelease('C5', 0.015, ct, 0.45);
    }
  }

  /**
   * Updates continuous filtered pink-noise fire ambience based on urgency in [0, 1].
   * Lazily starts the noise source only when urgency > 0.1, ramping up to max -22 dB.
   */
  setFireProximity(urgency: number): void {
    if (!this.initialized) {
      return;
    }
    if (!this.fireVolume || !this.fireNoise) {
      return;
    }

    const targetDb = computeFireAmbienceDb(urgency);
    if (targetDb === null) {
      this.fireVolume.volume.rampTo(-60, 0.08);
      this.fireVolume.mute = true;
      return;
    }

    if (!this.fireStarted) {
      const startTime = this.fireGuard.nextSafeTime(tone().now());
      this.fireNoise.start(startTime);
      this.fireStarted = true;
    }

    this.fireVolume.mute = false;
    this.fireVolume.volume.rampTo(targetDb, 0.1);
  }

  /**
   * Mutes continuous fire ambience cleanly without throwing.
   */
  silenceAmbience(): void {
    if (!this.initialized) {
      return;
    }
    if (!this.fireVolume) {
      return;
    }
    this.fireVolume.mute = true;
    this.fireVolume.volume.value = -60;
  }

  /**
   * Stops and disposes all allocated Tone.js nodes and resets initialization state.
   */
  dispose(): void {
    if (this.fireNoise && this.fireStarted) {
      try {
        this.fireNoise.stop();
      } catch {
        // Ignore stop errors if the underlying AudioContext is already closed.
      }
    }

    this.driftSynth?.dispose();
    this.driftNoise?.dispose();
    this.driftNoiseFilter?.dispose();
    this.pspspsNoise?.dispose();
    this.pspspsFilter?.dispose();
    this.meowSynth?.dispose();
    this.chimeSynth?.dispose();
    this.fanfareSynth?.dispose();
    this.tromboneSynth?.dispose();
    this.blipSynth?.dispose();
    this.utilitySynth?.dispose();
    this.printerNoise?.dispose();
    this.printerFilter?.dispose();
    this.printerClickSynth?.dispose();
    this.whooshNoise?.dispose();
    this.whooshFilter?.dispose();
    this.paNoise?.dispose();
    this.paSquawkSynth?.dispose();
    this.paFilter?.dispose();
    this.foamNoise?.dispose();
    this.foamFilter?.dispose();
    this.fireNoise?.dispose();
    this.fireFilter?.dispose();
    this.fireVolume?.dispose();

    this.driftSynth = null;
    this.driftNoise = null;
    this.driftNoiseFilter = null;
    this.pspspsNoise = null;
    this.pspspsFilter = null;
    this.meowSynth = null;
    this.chimeSynth = null;
    this.fanfareSynth = null;
    this.tromboneSynth = null;
    this.blipSynth = null;
    this.utilitySynth = null;
    this.printerNoise = null;
    this.printerFilter = null;
    this.printerClickSynth = null;
    this.whooshNoise = null;
    this.whooshFilter = null;
    this.paNoise = null;
    this.paSquawkSynth = null;
    this.paFilter = null;
    this.foamNoise = null;
    this.foamFilter = null;
    this.fireNoise = null;
    this.fireFilter = null;
    this.fireVolume = null;

    this.driftSynthGuard.reset();
    this.driftNoiseGuard.reset();
    this.pspspsNoiseGuard.reset();
    this.meowSynthGuard.reset();
    this.chimeSynthGuard.reset();
    this.fanfareSynthGuard.reset();
    this.tromboneSynthGuard.reset();
    this.blipSynthGuard.reset();
    this.utilitySynthGuard.reset();
    this.printerNoiseGuard.reset();
    this.printerClickGuard.reset();
    this.whooshNoiseGuard.reset();
    this.paNoiseGuard.reset();
    this.paSquawkGuard.reset();
    this.foamFilterGuard.reset();
    this.foamNoiseGuard.reset();
    this.fireGuard.reset();

    this.fireStarted = false;
    this.lastBlipMs = -Infinity;
    this.initialized = false;
  }
}
