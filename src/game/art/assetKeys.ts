export const DEPARTMENT_THEME = {
  PRODUCE: 'produce',
  BAKERY: 'bakery',
  TECH: 'tech',
  APPAREL: 'apparel',
  PET: 'pet',
  BUTCHER: 'butcher',
  AISLE41: 'aisle41',
} as const;

export type DepartmentThemeId = (typeof DEPARTMENT_THEME)[keyof typeof DEPARTMENT_THEME];

export const ALL_DEPARTMENT_THEMES: readonly DepartmentThemeId[] = [
  DEPARTMENT_THEME.PRODUCE,
  DEPARTMENT_THEME.BAKERY,
  DEPARTMENT_THEME.TECH,
  DEPARTMENT_THEME.APPAREL,
  DEPARTMENT_THEME.PET,
  DEPARTMENT_THEME.BUTCHER,
  DEPARTMENT_THEME.AISLE41,
] as const;

export const CARDINAL_DIRECTIONS = ['down', 'up', 'left', 'right'] as const;
export type CardinalDirection = (typeof CARDINAL_DIRECTIONS)[number];

export const SPRITE_KEYS = {
  brandonAtlas: 'brandon-atlas',
  brandonFinal: 'brandon-final',
  brandonSpotlight: 'brandon-spotlight',
  cartAtlas: 'cart-atlas',
  forkliftAtlas: 'forklift-atlas',
  catsSheet: 'cats-sheet',
  sampleElderSheet: 'sample-elder-sheet',
  portraitBrandon: 'portrait-brandon',
  portraitForty: 'portrait-forty',
  portraitElder: 'portrait-elder',
  vfxSmolder: 'vfx-smolder',
  vfxFlame: 'vfx-flame',
  vfxWet: 'vfx-wet',
  vfxDriftSpark: 'vfx-drift-spark',
  vfxStatusIcons: 'vfx-status-icons',
  cakeMega41: 'cake-mega-41',
  cameoSam: 'cameo-sam',
} as const;

/** Relative static sprite paths (never leading `/`) compatible with `base: './'` deployments. */
export const ASSET_PATHS = {
  brandonAtlas: 'assets/sprites/brandon-atlas.png',
  brandonFinal: 'assets/sprites/brandon-final.png',
  brandonSpotlight: 'assets/sprites/brandon-spotlight.png',
  catsSheet: 'assets/sprites/cats-sheet.png',
  sampleElderSheet: 'assets/sprites/sample-elder-sheet.png',
  portraitBrandon: 'assets/sprites/portrait-brandon.png',
  portraitForty: 'assets/sprites/portrait-forty.png',
  portraitElder: 'assets/sprites/portrait-elder.png',
} as const;

export const BRANDON_FRAME_SIZE = 48;
export const BRANDON_ATLAS_COLS = 10;
export const BRANDON_ATLAS_ROWS = 5;

export interface FrameRange {
  readonly start: number;
  readonly end: number;
}

export const BRANDON_FRAMES = {
  idleDown: { start: 0, end: 1 },
  idleUp: { start: 2, end: 3 },
  idleLeft: { start: 4, end: 5 },
  idleRight: { start: 6, end: 7 },
  pushDown: { start: 10, end: 13 },
  pushUp: { start: 14, end: 17 },
  pushLeft: { start: 20, end: 23 },
  pushRight: { start: 24, end: 27 },
  driftDown: { start: 30, end: 31 },
  driftUp: { start: 32, end: 33 },
  driftLeft: { start: 34, end: 35 },
  driftRight: { start: 36, end: 37 },
  toasted: { start: 40, end: 42 },
  victoryCake: { start: 43, end: 46 },
  idleSpecial: { start: 47, end: 49 },
} as const satisfies Record<string, FrameRange>;

export const CART_FRAME_SIZE = 32;
export const CART_ATLAS_COLS = 4;
export const CART_ATLAS_ROWS = 8;

/**
 * Returns the exact frame index inside `cart-atlas` (4 cols x 8 rows of 32x32)
 * for the given cardinal facing direction, rescued cat count (`0..3`), and bob phase (`0 | 1`).
 */
export function getCartFrameIndex(dir: CardinalDirection, catsRescued: number, bobPhase: 0 | 1 = 0): number {
  const dirIndex = CARDINAL_DIRECTIONS.indexOf(dir);
  const clampedDir = dirIndex >= 0 ? dirIndex : 0;
  const clampedCats = Math.max(0, Math.min(3, Math.trunc(catsRescued)));
  const phaseOffset = bobPhase === 1 ? 16 : 0;
  return phaseOffset + clampedDir * 4 + clampedCats;
}

export const CATS_FRAME_SIZE = 32;
export const CATS_SHEET_COLS = 3;
export const CATS_SHEET_ROWS = 4;

export const CAT_COAT_ROW = {
  tuxedo: 0,
  tabby: 1,
  calico: 2,
  void: 3,
} as const;

export const ELDER_FRAME_WIDTH = 32;
export const ELDER_FRAME_HEIGHT = 48;
export const ELDER_SHEET_COLS = 4;
export const ELDER_SHEET_ROWS = 1;

export const VFX_STATUS_ICON_FRAME = {
  dizzyStarA: 0,
  dizzyStarB: 1,
  aloeGlintA: 2,
  aloeGlintB: 3,
  espressoSpark: 4,
  comaZzz: 5,
} as const;

export const ANIM_KEYS = {
  brandonIdleDown: 'anim-brandon-idle-down',
  brandonIdleUp: 'anim-brandon-idle-up',
  brandonIdleLeft: 'anim-brandon-idle-left',
  brandonIdleRight: 'anim-brandon-idle-right',
  brandonPushDown: 'anim-brandon-push-down',
  brandonPushUp: 'anim-brandon-push-up',
  brandonPushLeft: 'anim-brandon-push-left',
  brandonPushRight: 'anim-brandon-push-right',
  brandonDriftDown: 'anim-brandon-drift-down',
  brandonDriftUp: 'anim-brandon-drift-up',
  brandonDriftLeft: 'anim-brandon-drift-left',
  brandonDriftRight: 'anim-brandon-drift-right',
  brandonToasted: 'anim-brandon-toasted',
  brandonVictory: 'anim-brandon-victory',
  brandonIdleSpecial: 'anim-brandon-idle-special',
  catWalkTuxedo: 'anim-cat-walk-tuxedo',
  catWalkTabby: 'anim-cat-walk-tabby',
  catWalkCalico: 'anim-cat-walk-calico',
  catWalkVoid: 'anim-cat-walk-void',
  catLoafTuxedo: 'anim-cat-loaf-tuxedo',
  catLoafTabby: 'anim-cat-loaf-tabby',
  catLoafCalico: 'anim-cat-loaf-calico',
  catLoafVoid: 'anim-cat-loaf-void',
  elderIdle: 'anim-elder-idle',
  elderChase: 'anim-elder-chase',
  vfxSmolder: 'anim-vfx-smolder',
  vfxFlame: 'anim-vfx-flame',
  vfxWet: 'anim-vfx-wet',
  vfxDriftSpark: 'anim-vfx-drift-spark',
  cakeFlicker: 'anim-cake-mega-41-flicker',
  landmarkTvFlicker: 'anim-landmark-tech-tv-flicker',
  cameoSamCalm: 'anim-cameo-sam-calm',
  cameoSamEngulfed: 'anim-cameo-sam-engulfed',
} as const;

export interface DepartmentTileKeys {
  readonly floor: string;
  readonly shelf: string;
  readonly shelfAlt: string;
  readonly wall: string;
  readonly clearing: string;
  readonly ice: string;
  readonly sprinkler: string;
}

export function getDepartmentTileKeys(themeId: DepartmentThemeId): DepartmentTileKeys {
  return {
    floor: `tile-${themeId}-floor`,
    shelf: `tile-${themeId}-shelf`,
    shelfAlt: `tile-${themeId}-shelf-alt`,
    wall: `tile-${themeId}-wall`,
    clearing: `tile-${themeId}-clearing`,
    ice: `tile-${themeId}-ice`,
    sprinkler: `tile-${themeId}-sprinkler`,
  };
}

/**
 * Resolves the Level 7 Aisle 41 wing theme for any `(col, row)` coordinate:
 * Central Food Court hub (`aisle41`) surrounded by the 6 department wings
 * (`NW=produce`, `NE=bakery`, `W=tech`, `E=apparel`, `SW=pet`, `SE=butcher`).
 */
export function resolveAisle41ZoneTheme(
  col: number,
  row: number,
  cols: number,
  rows: number,
): DepartmentThemeId {
  const cx = cols / 2;
  const cy = rows / 2;
  const hubHalfW = Math.max(6, Math.floor(cols * 0.14));
  const hubHalfH = Math.max(5, Math.floor(rows * 0.15));

  if (Math.abs(col - cx) <= hubHalfW && Math.abs(row - cy) <= hubHalfH) {
    return DEPARTMENT_THEME.AISLE41;
  }

  const isWest = col < cx;
  const topBand = rows * 0.34;
  const bottomBand = rows * 0.66;

  if (row < topBand) {
    return isWest ? DEPARTMENT_THEME.PRODUCE : DEPARTMENT_THEME.BAKERY;
  }
  if (row > bottomBand) {
    return isWest ? DEPARTMENT_THEME.PET : DEPARTMENT_THEME.BUTCHER;
  }
  return isWest ? DEPARTMENT_THEME.TECH : DEPARTMENT_THEME.APPAREL;
}

export const LANDMARK_KEYS = {
  produceAvocados: 'landmark-produce-avocados',
  produceBananas: 'landmark-produce-bananas',
  /** #82: a single-tile (32x32) easter egg, unlike the 64x64 stands. */
  produceArtichoke: 'landmark-produce-artichoke',
  bakeryRotisserie: 'landmark-bakery-rotisserie',
  bakeryCroissants: 'landmark-bakery-croissants',
  techTvWall: 'landmark-tech-tv-wall',
  techCableJungle: 'landmark-tech-cable-jungle',
  apparelTables: 'landmark-apparel-tables',
  apparelSweatshirts: 'landmark-apparel-sweatshirts',
  petTpMonolith: 'landmark-pet-tp-monolith',
  petCatTree: 'landmark-pet-cat-tree',
  butcherFreezer: 'landmark-butcher-freezer',
  butcherDeliSlicer: 'landmark-butcher-deli-slicer',
  aisle41HotDog: 'landmark-aisle41-hotdog',
} as const;

export type LandmarkId = (typeof LANDMARK_KEYS)[keyof typeof LANDMARK_KEYS];
