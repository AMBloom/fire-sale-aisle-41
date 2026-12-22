import type * as Tone from 'tone';
import { loadTone, tone } from './tone.ts';
import { clamp } from '../util/math.ts';
import type { AudioEngineListener, AudioEngineState } from './types.ts';

const MIN_BPM = 40;
const MAX_BPM = 240;
const MIN_DB = -60;
const MAX_DB = 6;

function mapContextState(rawState: AudioContextState): AudioEngineState {
  if (rawState === 'running') {
    return 'running';
  }
  if (rawState === 'closed') {
    return 'closed';
  }
  return 'suspended';
}

/**
 * Lazy-initialized Tone.js master audio engine singleton.
 * Allocates zero Web Audio / Tone.js nodes until `init()` is invoked by a user gesture.
 */
export class AudioEngine {
  private static instance: AudioEngine | null = null;

  private _state: AudioEngineState = 'uninitialized';
  private nativeContext: AudioContext | null = null;
  private contextAttached = false;
  private masterGain: Tone.Gain | null = null;
  private masterVolume: Tone.Volume | null = null;
  private masterLimiter: Tone.Limiter | null = null;
  private initPromise: Promise<void> | null = null;
  private currentBpm = 88;
  private currentMasterDb = 0;
  private readonly listeners = new Set<AudioEngineListener>();

  private constructor() {}

  static getInstance(): AudioEngine {
    if (!AudioEngine.instance) {
      AudioEngine.instance = new AudioEngine();
    }
    return AudioEngine.instance;
  }

  get state(): AudioEngineState {
    return this._state;
  }

  /**
   * The Tone transport's real state, for the e2e bridge. Guarded like getBpm(): it never touches
   * tone() before init(), so it cannot force the Tone.js load that waits for the first gesture.
   */
  get transportState(): 'uninitialized' | Tone.PlaybackState {
    if (this._state === 'uninitialized' || this._state === 'closed') {
      return 'uninitialized';
    }
    return tone().getTransport().state;
  }

  get isReady(): boolean {
    return this._state === 'running' && this.masterGain !== null;
  }

  private ensureAndResumeNativeContextSync(): void {
    if (typeof window === 'undefined') {
      return;
    }
    if (this.nativeContext === null) {
      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtor) {
        this.nativeContext = new AudioCtor();
      }
    }
    if (this.nativeContext && this.nativeContext.state === 'suspended') {
      void this.nativeContext.resume().catch(() => {});
    }
  }

  /**
   * Unlocks the browser AudioContext on user gesture and lazily builds the master limiter bus.
   */
  async init(): Promise<void> {
    // Create and resume the native AudioContext synchronously inside the gesture before any await
    // so cold-load dynamic import('tone') never expires transient user activation (#127).
    this.ensureAndResumeNativeContextSync();

    if (this._state === 'running' && this.masterGain !== null) {
      return;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      try {
        // Tone is loaded here, inside the unlocking gesture, not at page load (#17).
        await loadTone();
        if (this.nativeContext !== null && !this.contextAttached) {
          tone().setContext(new (tone().Context)(this.nativeContext), true);
          this.contextAttached = true;
        }
        await tone().start();
        if (this.nativeContext && this.nativeContext.state === 'suspended') {
          await this.nativeContext.resume().catch(() => {});
        }

        if (this.masterGain === null) {
          // Follow the context from here on: Tone.start() can resolve while it is still suspended,
          // and it may only start running a moment later (or be suspended again by the browser).
          tone()
            .getContext()
            .on('statechange', () => {
              this.setState(mapContextState(tone().getContext().state));
            });
          this.masterGain = new (tone().Gain)(1);
          this.masterVolume = new (tone().Volume)(this.currentMasterDb);
          this.masterLimiter = new (tone().Limiter)(-1);
          this.masterGain.chain(this.masterVolume, this.masterLimiter, tone().getDestination());
        }

        const transport = tone().getTransport();
        transport.bpm.value = this.currentBpm;

        const nextState = mapContextState(tone().getContext().state);
        this.setState(nextState);
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  getMasterBus(): Tone.ToneAudioNode | null {
    return this.masterGain;
  }

  /**
   * Starts the transport if the engine is running. Returns whether the transport is now started, so a
   * caller can keep its start request when the AudioContext is still suspended and retry later.
   */
  startTransport(): boolean {
    if (this._state !== 'running') {
      return false;
    }
    const transport = tone().getTransport();
    if (transport.state !== 'started') {
      transport.start();
    }
    return true;
  }

  pauseTransport(): void {
    if (this._state === 'uninitialized' || this._state === 'closed') {
      return;
    }
    tone().getTransport().pause();
  }

  stopTransport(): void {
    if (this._state === 'uninitialized' || this._state === 'closed') {
      return;
    }
    tone().getTransport().stop();
  }

  setBpm(bpm: number, rampTime?: number): void {
    const nextBpm = clamp(bpm, MIN_BPM, MAX_BPM);
    this.currentBpm = nextBpm;

    if (this._state === 'uninitialized' || this._state === 'closed') {
      return;
    }

    const transport = tone().getTransport();
    if (rampTime !== undefined && rampTime > 0) {
      transport.bpm.rampTo(nextBpm, rampTime);
    } else {
      transport.bpm.value = nextBpm;
    }
  }

  getBpm(): number {
    if (this._state !== 'uninitialized' && this._state !== 'closed') {
      return tone().getTransport().bpm.value;
    }
    return this.currentBpm;
  }

  setMasterVolume(db: number, rampTime?: number): void {
    const clampedDb = clamp(db, MIN_DB, MAX_DB);
    this.currentMasterDb = clampedDb;

    if (!this.masterVolume) {
      return;
    }

    if (rampTime !== undefined && rampTime > 0) {
      this.masterVolume.volume.rampTo(clampedDb, rampTime);
    } else {
      this.masterVolume.volume.value = clampedDb;
    }
  }

  subscribe(listener: AudioEngineListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setState(nextState: AudioEngineState): void {
    if (this._state === nextState) {
      return;
    }
    this._state = nextState;
    for (const listener of [...this.listeners]) {
      listener(nextState);
    }
  }
}

export const audioEngine = AudioEngine.getInstance();
