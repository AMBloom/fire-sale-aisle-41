import type { DepartmentThemeId } from '../art/assetKeys.ts';

export const TILE_SIZE = 32 as const;

export const TILE_KIND = {
  FLOOR: 'floor',
  SHELF: 'shelf',
  WALL: 'wall',
  CLEARING: 'clearing',
} as const;

export type TileKind = (typeof TILE_KIND)[keyof typeof TILE_KIND];

export const TILE_CODE = {
  FLOOR: 0,
  SHELF: 1,
  WALL: 2,
  CLEARING: 3,
} as const;

export type TileCode = (typeof TILE_CODE)[keyof typeof TILE_CODE];

export function tileCodeToKind(code: number): TileKind {
  switch (code) {
    case TILE_CODE.SHELF:
      return TILE_KIND.SHELF;
    case TILE_CODE.WALL:
      return TILE_KIND.WALL;
    case TILE_CODE.CLEARING:
      return TILE_KIND.CLEARING;
    case TILE_CODE.FLOOR:
    default:
      return TILE_KIND.FLOOR;
  }
}

export function tileKindToCode(kind: TileKind): TileCode {
  switch (kind) {
    case TILE_KIND.SHELF:
      return TILE_CODE.SHELF;
    case TILE_KIND.WALL:
      return TILE_CODE.WALL;
    case TILE_KIND.CLEARING:
      return TILE_CODE.CLEARING;
    case TILE_KIND.FLOOR:
      return TILE_CODE.FLOOR;
  }
}

export const FIRE_STATE = {
  CLEAR: 'clear',
  SMOLDER: 'smolder',
  FLAME: 'flame',
  WET: 'wet',
} as const;

export type FireState = (typeof FIRE_STATE)[keyof typeof FIRE_STATE];

export const FIRE_CODE = {
  CLEAR: 0,
  SMOLDER: 1,
  FLAME: 2,
  WET: 3,
} as const;

export type FireCode = (typeof FIRE_CODE)[keyof typeof FIRE_CODE];

export function fireCodeToState(code: number): FireState {
  switch (code) {
    case FIRE_CODE.SMOLDER:
      return FIRE_STATE.SMOLDER;
    case FIRE_CODE.FLAME:
      return FIRE_STATE.FLAME;
    case FIRE_CODE.WET:
      return FIRE_STATE.WET;
    case FIRE_CODE.CLEAR:
    default:
      return FIRE_STATE.CLEAR;
  }
}

export const FIRE_PATTERN = {
  WEST_WALL: 'west_wall',
  DUAL_CORNER: 'dual_corner',
  NORTH_SPARKS: 'north_sparks',
  EAST_WEST_PINCER: 'east_west_pincer',
  THREE_SIDED: 'three_sided',
  GREASE_WAVE: 'grease_wave',
  SHRINKING_RING: 'shrinking_ring',
} as const;

export type FirePattern = (typeof FIRE_PATTERN)[keyof typeof FIRE_PATTERN];

export interface GridCoord {
  readonly col: number;
  readonly row: number;
}

export interface WorldPoint {
  readonly x: number;
  readonly y: number;
}

export function gridToWorldCenter(coord: GridCoord): WorldPoint {
  return {
    x: coord.col * TILE_SIZE + TILE_SIZE / 2,
    y: coord.row * TILE_SIZE + TILE_SIZE / 2,
  };
}

export function worldToGrid(point: WorldPoint): GridCoord {
  return {
    col: Math.floor(point.x / TILE_SIZE),
    row: Math.floor(point.y / TILE_SIZE),
  };
}

export interface LevelBlueprint {
  readonly level: number;
  readonly department: string;
  readonly themeId: DepartmentThemeId;
  readonly landmarkIds: readonly string[];
  readonly cols: number;
  readonly rows: number;
  readonly targetClearSec: number;
  readonly firePattern: FirePattern;
  readonly smolderDurationSec: number;
  readonly baseFireTickSec: number;
  readonly crossAisleRate: number;
}

export interface MazeData {
  readonly cols: number;
  readonly rows: number;
  readonly tiles: Uint8Array;
  readonly spawn: GridCoord;
  readonly cake: GridCoord;
  readonly shortestPathLength: number;
  readonly candidateAnchors: GridCoord[];
  isSolid(col: number, row: number): boolean;
}

export const SURFACE_CODE = {
  NORMAL: 0,
  ICE: 1,
  FLAMMABLE_PAPER: 2,
  SPRINKLER: 3,
} as const;

export type SurfaceCode = (typeof SURFACE_CODE)[keyof typeof SURFACE_CODE];

export interface SprinklerHead {
  readonly col: number;
  readonly row: number;
  readonly phaseOffsetSec: number;
}

export interface ForkliftPatrolSpec {
  readonly id: string;
  readonly waypoints: readonly GridCoord[];
  readonly speedPxSec: number;
  readonly startIndex: number;
}

export interface LevelEnvironmentData {
  readonly surfaces: Uint8Array;
  readonly sprinklers: readonly SprinklerHead[];
  readonly forkliftSpecs: readonly ForkliftPatrolSpec[];
}

export interface PlayerActionSnapshot {
  readonly driftCooldownRemaining: number;
  readonly driftCooldownTotal: number;
  readonly isDrifting: boolean;
  readonly pspspsCooldownRemaining: number;
  readonly pspspsCooldownTotal: number;
}

export const GREYBOX_TEXTURES = {
  floor: 'warehouse-floor',
  shelf: 'warehouse-shelf',
  wall: 'warehouse-wall',
  clearing: 'warehouse-clearing',
  cake: 'cake-placeholder',
  trackWheel: 'track-wheel',
  trackPaw: 'track-paw',
  fireSmolder: 'fire-smolder',
  fireFlame: 'fire-flame',
  brandon: 'brandon-greybox',
  cart: 'cart-greybox',
  catTuxedo: 'cat-tuxedo',
  catTabby: 'cat-tabby',
  catCalico: 'cat-calico',
  catVoid: 'cat-void',
  sampleElder: 'sample-elder',
  sampleTable: 'sample-table',
  shoppingItem: 'shopping-item',
  portraitBrandon: 'portrait-brandon',
  portraitForty: 'portrait-forty',
  portraitElder: 'portrait-elder',
} as const;
