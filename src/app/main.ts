import './base.css';
import { createAudioBridge } from './audioBridge.ts';
import { readFlags } from './flags.ts';
import { createGame } from '../game/engine.ts';
import { SCENE_KEYS } from '../game/scenes/keys.ts';
import type { WarehousePlayStatus, WarehouseScene } from '../game/scenes/WarehouseScene.ts';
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
  readonly level: number;
  readonly status: 'title' | WarehousePlayStatus;
  readonly player: {
    readonly x: number;
    readonly y: number;
    readonly col: number;
    readonly row: number;
  };
  readonly fire: {
    readonly smolderCount: number;
    readonly flameCount: number;
  };
  readonly driftCount: number;
  readonly pspspsCount: number;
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
    const getWarehouseScene = (): WarehouseScene | null => {
      const active = game.scene.getScenes(true)[0];
      if (active && active.scene.key === SCENE_KEYS.WAREHOUSE) {
        return active as WarehouseScene;
      }
      return null;
    };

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
      get level(): number {
        return getWarehouseScene()?.getTelemetrySnapshot().level ?? store.levelIndex;
      },
      get status(): 'title' | WarehousePlayStatus {
        return getWarehouseScene()?.getTelemetrySnapshot().status ?? 'title';
      },
      get player() {
        return (
          getWarehouseScene()?.getTelemetrySnapshot().player ?? {
            x: 0,
            y: 0,
            col: 0,
            row: 0,
          }
        );
      },
      get fire() {
        return (
          getWarehouseScene()?.getTelemetrySnapshot().fire ?? {
            smolderCount: 0,
            flameCount: 0,
          }
        );
      },
      get driftCount(): number {
        return getWarehouseScene()?.getTelemetrySnapshot().driftCount ?? 0;
      },
      get pspspsCount(): number {
        return getWarehouseScene()?.getTelemetrySnapshot().pspspsCount ?? 0;
      },
    };
  }
}

bootstrap();
