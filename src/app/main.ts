import './base.css';
import { createAudioBridge } from './audioBridge.ts';
import { readFlags } from './flags.ts';
import { installTestBridge } from './testBridge.ts';
import { createGame } from '../game/engine.ts';
import { store } from '../state/store.ts';

function bootstrap(): void {
  const flags = readFlags();
  store.startLevel(flags.level, flags.seed ?? 41);

  const audioBridge = createAudioBridge();
  const container = document.getElementById('game-container');
  if (!container) {
    throw new Error('Missing #game-container element');
  }

  const game = createGame(container, { appFlags: flags, audioBridge });

  const handleFirstGesture = (): void => {
    void (async (): Promise<void> => {
      await audioBridge.unlock();
      if (audioBridge.isUnlocked()) {
        window.removeEventListener('keydown', handleFirstGesture);
        window.removeEventListener('pointerdown', handleFirstGesture);
      }
    })();
  };

  window.addEventListener('keydown', handleFirstGesture, { passive: true });
  window.addEventListener('pointerdown', handleFirstGesture, { passive: true });

  const handleGlobalKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (event.code === 'KeyM') {
      audioBridge.toggleMasterMute();
    }
  };
  window.addEventListener('keydown', handleGlobalKeyDown);

  if (flags.test) {
    installTestBridge(game, audioBridge);
  }
}

bootstrap();
