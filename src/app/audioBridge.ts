import { AudioDirector } from '../audio/director.ts';
import { audioEngine } from '../audio/engine.ts';
import { StemMixer } from '../audio/mixer.ts';
import type { AudioBusControlState, MusicDirectorSnapshot } from '../audio/types.ts';
import { eventBus } from '../state/eventBus.ts';

export interface AudioBridge {
  readonly engine: typeof audioEngine;
  readonly mixer: StemMixer;
  readonly director: AudioDirector;
  unlock: () => Promise<void>;
  isUnlocked: () => boolean;
  toggleMasterMute: () => boolean;
  setMasterMute: (muted: boolean) => void;
  setMusicMute: (muted: boolean) => void;
  setSfxMute: (muted: boolean) => void;
  setMusicVolume: (db: number, rampTime?: number) => void;
  setSfxVolume: (db: number, rampTime?: number) => void;
  getBeatPulse: () => boolean;
  getDirectorSnapshot: () => MusicDirectorSnapshot;
  getControlState: () => AudioBusControlState;
}

/**
 * Coordinates lazy Web Audio unlock, StemMixer initialization, AudioDirector wiring,
 * and mute/volume controls without constructing any Tone.js nodes before user gesture.
 */
export function createAudioBridge(): AudioBridge {
  const mixer = new StemMixer();
  const director = new AudioDirector(audioEngine, mixer);
  let mixerInitialized = false;
  let unlockedEmitted = false;
  let unlockInFlight: Promise<void> | null = null;

  const emitMuteChanged = (): void => {
    const state = mixer.getControlState();
    eventBus.emit('AUDIO_MUTE_CHANGED', {
      masterMuted: state.masterMuted,
      musicMuted: state.musicMuted,
      sfxMuted: state.sfxMuted,
    });
  };

  /** Announces the unlock once the engine runs and the director can act on it. */
  const emitUnlockedOnceRunning = (): void => {
    if (!unlockedEmitted && director.isInitialized && audioEngine.state === 'running') {
      unlockedEmitted = true;
      eventBus.emit('AUDIO_UNLOCKED', { state: audioEngine.state });
    }
  };
  // The context can start running after unlock() has returned (Tone.start() resolved while it was
  // still suspended); announce it then, so the director's pending start is retried (#16).
  audioEngine.subscribe(() => emitUnlockedOnceRunning());

  const unlock = async (): Promise<void> => {
    if (unlockInFlight !== null) {
      return unlockInFlight;
    }

    unlockInFlight = (async (): Promise<void> => {
      await audioEngine.init();
      const masterBus = audioEngine.getMasterBus();
      if (!mixerInitialized && masterBus !== null) {
        mixer.init(masterBus);
        mixerInitialized = true;
      }
      if (mixerInitialized && !director.isInitialized) {
        director.init();
      }
      emitUnlockedOnceRunning();
    })();

    try {
      await unlockInFlight;
    } finally {
      unlockInFlight = null;
    }
  };

  const setMasterMute = (muted: boolean): void => {
    mixer.setMasterMute(muted);
    emitMuteChanged();
  };

  const toggleMasterMute = (): boolean => {
    const next = !mixer.isMasterMuted();
    setMasterMute(next);
    return next;
  };

  const setMusicMute = (muted: boolean): void => {
    mixer.setMusicMute(muted);
    emitMuteChanged();
  };

  const setSfxMute = (muted: boolean): void => {
    mixer.setSfxMute(muted);
    emitMuteChanged();
  };

  return {
    engine: audioEngine,
    mixer,
    director,
    unlock,
    isUnlocked: () => audioEngine.isReady,
    toggleMasterMute,
    setMasterMute,
    setMusicMute,
    setSfxMute,
    setMusicVolume: (db: number, rampTime?: number) => {
      mixer.setMusicVolume(db, rampTime);
    },
    setSfxVolume: (db: number, rampTime?: number) => {
      mixer.setSfxVolume(db, rampTime);
    },
    getBeatPulse: () => director.getBeatPulse(),
    getDirectorSnapshot: () => director.getSnapshot(),
    getControlState: () => mixer.getControlState(),
  };
}
