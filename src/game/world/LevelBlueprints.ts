import { DEPARTMENT_THEME, LANDMARK_KEYS } from '../art/assetKeys.ts';
import { FIRE_PATTERN, type LevelBlueprint } from './types.ts';

export const LEVEL_BLUEPRINTS: readonly LevelBlueprint[] = [
  {
    level: 1,
    department: 'Produce & Entry',
    themeId: DEPARTMENT_THEME.PRODUCE,
    landmarkIds: [LANDMARK_KEYS.produceAvocados, LANDMARK_KEYS.produceBananas],
    singleTileLandmarkIds: [LANDMARK_KEYS.produceArtichoke],
    cols: 26,
    rows: 20,
    targetClearSec: 38,
    firePattern: FIRE_PATTERN.WEST_WALL,
    smolderDurationSec: 2.0,
    baseFireTickSec: 1.65,
    crossAisleRate: 0.45,
  },
  {
    level: 2,
    department: 'Bakery & Rotisserie',
    themeId: DEPARTMENT_THEME.BAKERY,
    landmarkIds: [LANDMARK_KEYS.bakeryRotisserie, LANDMARK_KEYS.bakeryCroissants],
    cols: 34,
    rows: 26,
    targetClearSec: 65,
    firePattern: FIRE_PATTERN.DUAL_CORNER,
    smolderDurationSec: 2.0,
    baseFireTickSec: 1.55,
    crossAisleRate: 0.36,
  },
  {
    level: 3,
    department: 'Tech & TV Wall',
    themeId: DEPARTMENT_THEME.TECH,
    landmarkIds: [LANDMARK_KEYS.techTvWall, LANDMARK_KEYS.techCableJungle],
    cols: 42,
    rows: 32,
    targetClearSec: 90,
    firePattern: FIRE_PATTERN.NORTH_SPARKS,
    smolderDurationSec: 2.0,
    baseFireTickSec: 1.45,
    crossAisleRate: 0.34,
  },
  {
    level: 4,
    department: 'Apparel & Home',
    themeId: DEPARTMENT_THEME.APPAREL,
    landmarkIds: [LANDMARK_KEYS.apparelTables, LANDMARK_KEYS.apparelSweatshirts],
    cols: 50,
    rows: 38,
    targetClearSec: 115,
    firePattern: FIRE_PATTERN.EAST_WEST_PINCER,
    smolderDurationSec: 1.9,
    baseFireTickSec: 1.35,
    crossAisleRate: 0.32,
  },
  {
    level: 5,
    department: 'Pet Supplies & Paper',
    themeId: DEPARTMENT_THEME.PET,
    landmarkIds: [LANDMARK_KEYS.petTpMonolith, LANDMARK_KEYS.petCatTree],
    cols: 58,
    rows: 44,
    targetClearSec: 135,
    firePattern: FIRE_PATTERN.THREE_SIDED,
    smolderDurationSec: 1.85,
    baseFireTickSec: 1.3,
    crossAisleRate: 0.3,
  },
  {
    level: 6,
    department: 'Butcher & Cold Storage',
    themeId: DEPARTMENT_THEME.BUTCHER,
    landmarkIds: [LANDMARK_KEYS.butcherFreezer, LANDMARK_KEYS.butcherDeliSlicer],
    cols: 66,
    rows: 50,
    targetClearSec: 152,
    firePattern: FIRE_PATTERN.GREASE_WAVE,
    smolderDurationSec: 1.75,
    baseFireTickSec: 1.15,
    crossAisleRate: 0.3,
  },
  {
    level: 7,
    department: 'Aisle 41 — Full Complex Meltdown',
    themeId: DEPARTMENT_THEME.AISLE41,
    landmarkIds: [
      LANDMARK_KEYS.aisle41HotDog,
      LANDMARK_KEYS.produceAvocados,
      LANDMARK_KEYS.bakeryRotisserie,
      LANDMARK_KEYS.techTvWall,
      LANDMARK_KEYS.apparelTables,
      LANDMARK_KEYS.petTpMonolith,
      LANDMARK_KEYS.butcherFreezer,
    ],
    cols: 88,
    rows: 66,
    targetClearSec: 165,
    firePattern: FIRE_PATTERN.SHRINKING_RING,
    smolderDurationSec: 1.7,
    baseFireTickSec: 1.2,
    crossAisleRate: 0.35,
  },
];

export const MIN_LEVEL = 1;
/** The last level, Aisle 41. Adding a blueprint above moves it. */
export const FINAL_LEVEL = LEVEL_BLUEPRINTS.length;

/** Truncates and clamps to MIN_LEVEL..FINAL_LEVEL; non-finite input becomes MIN_LEVEL. */
export function clampLevel(level: number): number {
  if (!Number.isFinite(level)) {
    return MIN_LEVEL;
  }
  return Math.max(MIN_LEVEL, Math.min(FINAL_LEVEL, Math.trunc(level)));
}

export function isFinalLevel(level: number): boolean {
  return level === FINAL_LEVEL;
}

export function getLevelBlueprint(level: number): LevelBlueprint {
  return LEVEL_BLUEPRINTS[clampLevel(level) - 1];
}
