import './base.css';
import { createAudioBridge } from './audioBridge.ts';
import { readFlags } from './flags.ts';
import { createGame } from '../game/engine.ts';
import { SCENE_KEYS } from '../game/scenes/keys.ts';
import type { EndScene } from '../game/scenes/EndScene.ts';
import type { WarehousePlayStatus, WarehouseScene } from '../game/scenes/WarehouseScene.ts';
import { eventBus } from '../state/eventBus.ts';
import { store } from '../state/store.ts';

export interface FireSaleTestBridge {
  readonly activeScene: string | null;
  readonly audio: {
    readonly state: string;
    readonly transportState: string;
    readonly masterMuted: boolean;
    readonly musicMuted: boolean;
    readonly sfxMuted: boolean;
    readonly bpm: number;
    readonly directorRunning: boolean;
    readonly activeStems: readonly string[];
    readonly urgency: number;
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
  readonly forkliftCount: number;
  readonly catsRescued: number;
  readonly score: number;
  readonly highestUnlockedLevel: number;
  readonly shoppingCollected: readonly string[];
  readonly activeSampleIds: readonly string[];
  readonly dialogueActive: boolean;
  readonly hudActive: boolean;
  readonly pauseActive: boolean;
  readonly endActive: boolean;
  readonly endToast: string | null;
  readonly memory: {
    readonly listeners: number;
    readonly textures: number;
    readonly warehouseObjects: number;
  };
  readonly debug: {
    endLevel(outcome: 'clear' | 'fail'): void;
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
    const getWarehouseScene = (): WarehouseScene | null => {
      const candidate = game.scene.getScene(SCENE_KEYS.WAREHOUSE);
      if (candidate && game.scene.isActive(SCENE_KEYS.WAREHOUSE)) {
        return candidate as WarehouseScene;
      }
      return null;
    };

    window.__fireSale = {
      get activeScene(): string | null {
        if (game.scene.isActive(SCENE_KEYS.END)) {
          return SCENE_KEYS.END;
        }
        if (game.scene.isActive(SCENE_KEYS.WAREHOUSE)) {
          return SCENE_KEYS.WAREHOUSE;
        }
        const activeScenes = game.scene.getScenes(true);
        return activeScenes[0]?.scene.key ?? null;
      },
      audio: {
        get state(): string {
          return audioBridge.engine.state;
        },
        get transportState(): string {
          return audioBridge.engine.transportState;
        },
        get masterMuted(): boolean {
          return audioBridge.getControlState().masterMuted;
        },
        get musicMuted(): boolean {
          return audioBridge.getControlState().musicMuted;
        },
        get sfxMuted(): boolean {
          return audioBridge.getControlState().sfxMuted;
        },
        get bpm(): number {
          return audioBridge.getDirectorSnapshot().bpm;
        },
        get directorRunning(): boolean {
          return audioBridge.getDirectorSnapshot().isRunning;
        },
        get activeStems(): readonly string[] {
          return audioBridge.getDirectorSnapshot().activeStems;
        },
        get urgency(): number {
          return audioBridge.getDirectorSnapshot().urgency;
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
      get forkliftCount(): number {
        return getWarehouseScene()?.getTelemetrySnapshot().forkliftCount ?? 0;
      },
      get catsRescued(): number {
        return store.catsRescued;
      },
      get score(): number {
        return store.score;
      },
      get highestUnlockedLevel(): number {
        return store.highestUnlockedLevel;
      },
      get shoppingCollected(): readonly string[] {
        return store.shoppingListCollectedIds;
      },
      get activeSampleIds(): readonly string[] {
        return store.activeSampleModifiers.map((m) => m.effectId);
      },
      get dialogueActive(): boolean {
        return game.scene.isActive(SCENE_KEYS.DIALOGUE);
      },
      get hudActive(): boolean {
        return game.scene.isActive(SCENE_KEYS.HUD);
      },
      get pauseActive(): boolean {
        return game.scene.isActive(SCENE_KEYS.PAUSE);
      },
      get endActive(): boolean {
        return game.scene.isActive(SCENE_KEYS.END);
      },
      get endToast(): string | null {
        if (!game.scene.isActive(SCENE_KEYS.END)) {
          return null;
        }
        return (game.scene.getScene(SCENE_KEYS.END) as EndScene).getVisibleToast();
      },
      memory: {
        get listeners(): number {
          return eventBus.listenerCount();
        },
        get textures(): number {
          return game.textures.getTextureKeys().length;
        },
        get warehouseObjects(): number {
          return getWarehouseScene()?.children.length ?? 0;
        },
      },
      debug: {
        endLevel(outcome: 'clear' | 'fail'): void {
          getWarehouseScene()?.debugEndLevel(outcome);
        },
      },
    };
  }
}

bootstrap();
