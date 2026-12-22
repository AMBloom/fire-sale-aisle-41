import type Phaser from 'phaser';
import type { AudioBridge } from './audioBridge.ts';
import { SCENE_KEYS } from '../game/scenes/keys.ts';
import type { EndScene } from '../game/scenes/EndScene.ts';
import type { MenuDebug } from '../game/scenes/menuDebug.ts';
import type { PauseScene } from '../game/scenes/PauseScene.ts';
import type { TitleScene } from '../game/scenes/TitleScene.ts';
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
    readonly musicVolumeDb: number;
    readonly sfxVolumeDb: number;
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
  /** The warehouse camera's scroll bounds in world px, or null outside a level (#20). */
  readonly cameraBounds: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  } | null;
  readonly pauseActive: boolean;
  /** The open menu (pause over title), row by row, or null if neither is active. */
  readonly menu: (MenuDebug & { readonly scene: string; readonly howToPlayOpen?: boolean }) | null;
  /** Bounds of the open HOW TO PLAY modal on TitleScene, or null if closed (#126). */
  readonly howToPlayLayout: {
    readonly box: {
      readonly left: number;
      readonly right: number;
      readonly top: number;
      readonly bottom: number;
    };
    readonly body: {
      readonly left: number;
      readonly right: number;
      readonly top: number;
      readonly bottom: number;
    };
    readonly dismiss: {
      readonly left: number;
      readonly right: number;
      readonly top: number;
      readonly bottom: number;
    };
  } | null;
  readonly endActive: boolean;
  readonly endToast: string | null;
  readonly memory: {
    readonly listeners: number;
    readonly textures: number;
    readonly warehouseObjects: number;
  };
  /** The third-slot power-up and the pickups still on the floor (#77). */
  readonly powerUp: {
    readonly tool: string | null;
    readonly cooldownRemaining: number;
    readonly uses: number;
  };
  readonly powerUpPickups: readonly { readonly id: string; readonly col: number; readonly row: number }[];
  /** Bump quips (#83): how many fired this level, the latest, and the level's landmarks. */
  readonly bumpQuipCount: number;
  readonly lastBumpQuip: { readonly landmarkId: string; readonly text: string } | null;
  readonly landmarks: readonly {
    readonly id: string;
    readonly col: number;
    readonly row: number;
    readonly w: number;
    readonly h: number;
  }[];
  readonly cameos: readonly {
    readonly id: string;
    readonly col: number;
    readonly row: number;
    readonly w: number;
    readonly h: number;
    readonly state: 'calm' | 'rescued' | 'engulfed';
    readonly quipCount: number;
    readonly lastQuip: string | null;
  }[];
  readonly debug: {
    endLevel(outcome: 'clear' | 'fail'): void;
    /** Moves Brandon onto the centre of a tile, so specs can reach pickups without steering. */
    placePlayerAt(col: number, row: number): void;
  };
}

declare global {
  interface Window {
    __fireSale?: FireSaleTestBridge;
  }
}

export function installTestBridge(game: Phaser.Game, audioBridge: AudioBridge): void {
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
      get musicVolumeDb(): number {
        return audioBridge.getControlState().musicVolumeDb;
      },
      get sfxVolumeDb(): number {
        return audioBridge.getControlState().sfxVolumeDb;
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
    get cameraBounds() {
      const scene = getWarehouseScene();
      if (!scene) {
        return null;
      }
      const b = scene.cameras.main.getBounds();
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    },
    get pauseActive(): boolean {
      return game.scene.isActive(SCENE_KEYS.PAUSE);
    },
    get menu() {
      if (game.scene.isActive(SCENE_KEYS.PAUSE)) {
        return {
          scene: SCENE_KEYS.PAUSE,
          ...(game.scene.getScene(SCENE_KEYS.PAUSE) as PauseScene).debugMenu(),
        };
      }
      if (game.scene.isActive(SCENE_KEYS.TITLE)) {
        return {
          scene: SCENE_KEYS.TITLE,
          ...(game.scene.getScene(SCENE_KEYS.TITLE) as TitleScene).debugMenu(),
        };
      }
      return null;
    },
    get howToPlayLayout() {
      if (!game.scene.isActive(SCENE_KEYS.TITLE)) {
        return null;
      }
      return (game.scene.getScene(SCENE_KEYS.TITLE) as TitleScene).debugHowToPlayLayout();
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
    get powerUp() {
      return (
        getWarehouseScene()?.getTelemetrySnapshot().powerUp ?? { tool: null, cooldownRemaining: 0, uses: 0 }
      );
    },
    get powerUpPickups() {
      return getWarehouseScene()?.getTelemetrySnapshot().powerUpPickups ?? [];
    },
    get bumpQuipCount() {
      return getWarehouseScene()?.getTelemetrySnapshot().bumpQuipCount ?? 0;
    },
    get lastBumpQuip() {
      return getWarehouseScene()?.getTelemetrySnapshot().lastBumpQuip ?? null;
    },
    get landmarks() {
      return getWarehouseScene()?.getTelemetrySnapshot().landmarks ?? [];
    },
    get cameos() {
      return getWarehouseScene()?.getTelemetrySnapshot().cameos ?? [];
    },
    debug: {
      endLevel(outcome: 'clear' | 'fail'): void {
        getWarehouseScene()?.debugEndLevel(outcome);
      },
      placePlayerAt(col: number, row: number): void {
        getWarehouseScene()?.debugPlacePlayerAt(col, row);
      },
    },
  };
}
