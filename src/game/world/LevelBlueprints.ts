import { FIRE_PATTERN, type LevelBlueprint } from './types.ts';

export const LEVEL_BLUEPRINTS: readonly LevelBlueprint[] = [
  {
    level: 1,
    department: 'Produce & Entry',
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
    cols: 88,
    rows: 66,
    targetClearSec: 165,
    firePattern: FIRE_PATTERN.SHRINKING_RING,
    smolderDurationSec: 1.7,
    baseFireTickSec: 1.2,
    crossAisleRate: 0.35,
  },
];

export function getLevelBlueprint(level: number): LevelBlueprint {
  const clamped = Number.isFinite(level)
    ? Math.max(1, Math.min(LEVEL_BLUEPRINTS.length, Math.trunc(level)))
    : 1;
  return LEVEL_BLUEPRINTS[clamped - 1];
}
