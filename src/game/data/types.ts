import type { GridCoord, PlayerActionSnapshot } from '../world/types.ts';

export type LevelFailCause = 'fire' | 'cake_burned' | 'forklift';

export type EndSceneMode = 'victory' | 'toasted' | 'cashout';

export interface EndSceneData {
  readonly mode: EndSceneMode;
  readonly level: number;
  readonly cause?: LevelFailCause;
}

export type PauseMenuAction =
  | { readonly action: 'resume' }
  | { readonly action: 'restart_level' }
  | { readonly action: 'select_level'; readonly level: number }
  | { readonly action: 'cashout' }
  | { readonly action: 'title' };

export interface ShoppingListItem {
  readonly id: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly priceUsd: number;
  readonly levelAffinity: number;
}

export type SampleEffectId =
  | 'espresso_bite'
  | 'aloe_shield'
  | 'catnip_gouda'
  | 'foam_extinguisher'
  | 'wobbly_wheel'
  | 'sample_coma'
  | 'coupon_pursuit'
  | 'reversed_aisles';

export interface SampleEffectSpec {
  readonly id: SampleEffectId;
  readonly name: string;
  readonly kind: 'buff' | 'nerf';
  readonly durationSec: number;
  readonly shortTag: string;
  readonly quip: string;
}

export interface ComputedCartModifiers {
  readonly speedMultiplier: number;
  readonly invertInput: boolean;
  readonly lateralPullX: number;
  readonly isFireproof: boolean;
  readonly hasCatnipMagnet: boolean;
  readonly hasCaffeineJitter: boolean;
}

export type DialogueSpeaker = 'forty' | 'elder' | 'brandon';

export interface DialogueRequest {
  readonly speaker: DialogueSpeaker;
  readonly speakerName: string;
  readonly lines: readonly string[];
  readonly portraitKey?: string;
  readonly onComplete?: () => void;
}

export interface HudShoppingTargetView {
  readonly id: string;
  readonly shortLabel: string;
  readonly collected: boolean;
}

export interface MinimapCatPing {
  readonly col: number;
  readonly row: number;
  readonly alpha: number;
}

export interface MinimapSnapshot {
  readonly cols: number;
  readonly rows: number;
  readonly tiles: Uint8Array;
  readonly fireCodes: Uint8Array;
  readonly playerCol: number;
  readonly playerRow: number;
  readonly cakeCol: number;
  readonly cakeRow: number;
  readonly catPings: ReadonlyArray<MinimapCatPing>;
  /** Flat tile indices (`row * cols + col`) visited by the player. */
  readonly visitedTileIndices?: ReadonlyArray<number>;
  readonly department?: string;
  readonly shoppingTargets?: ReadonlyArray<HudShoppingTargetView>;
  readonly actionSnapshot?: PlayerActionSnapshot;
  readonly forklifts?: ReadonlyArray<GridCoord>;
}

export interface FloatingQuipPayload {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly accentHex: string;
}
