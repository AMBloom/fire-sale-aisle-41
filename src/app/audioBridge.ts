import { audioEngine } from '../audio/engine.ts';
import { StemMixer } from '../audio/mixer.ts';
import { eventBus } from '../state/eventBus.ts';

export interface AudioBridge {
  readonly engine: typeof audioEngine;
  readonly mixer: StemMixer;
  unlock: () => Promise<void>;
  isUnlocked: () => boolean;
}

/**
 * Coordinates lazy Web Audio unlock and one-time StemMixer initialization
 * without constructing any Tone.js nodes before the first user gesture.
 */
export function createAudioBridge(): AudioBridge {
  const mixer = new StemMixer();
  let mixerInitialized = false;
  let unlockedEmitted = false;
  let unlockInFlight: Promise<void> | null = null;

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
      if (!unlockedEmitted && audioEngine.state === 'running') {
        unlockedEmitted = true;
        eventBus.emit('AUDIO_UNLOCKED', { state: audioEngine.state });
      }
    })();

    try {
      await unlockInFlight;
    } finally {
      unlockInFlight = null;
    }
  };

  return {
    engine: audioEngine,
    mixer,
    unlock,
    isUnlocked: () => audioEngine.isReady,
  };
}
