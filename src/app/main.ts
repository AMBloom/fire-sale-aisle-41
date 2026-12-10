import './base.css';
import { createAudioBridge } from './audioBridge.ts';
import { readFlags } from './flags.ts';
import { createGame } from '../game/engine.ts';
import { store } from '../state/store.ts';

export interface FireSaleTestBridge {
  readonly activeScene: string | null;
  readonly audio: {
    readonly state: string;
    readonly masterMuted: boolean;
  };
  readonly canvas: {
    readonly width: number;
    readonly height: number;
  };
}

declare global {
  interface Window {
    __fireSale?: FireSaleTestBridge;
  }
}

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

  if (flags.test) {
    window.__fireSale = {
      get activeScene(): string | null {
        const activeScenes = game.scene.getScenes(true);
        return activeScenes[0]?.scene.key ?? null;
      },
      audio: {
        get state(): string {
          return audioBridge.engine.state;
        },
        get masterMuted(): boolean {
          return audioBridge.mixer.isMasterMuted();
        },
      },
      canvas: {
        get width(): number {
          return game.canvas?.width ?? 0;
        },
        get height(): number {
          return game.canvas?.height ?? 0;
        },
      },
    };
  }
}

bootstrap();
