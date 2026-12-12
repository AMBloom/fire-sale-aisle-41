import type { WarehousePlayStatus } from '../game/scenes/WarehouseScene.ts';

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
