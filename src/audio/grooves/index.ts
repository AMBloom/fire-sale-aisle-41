import type { GroovePreset } from './types.ts';
import { LEVEL1_PRODUCE_GROOVE } from './level1-produce.groove.ts';
import { LEVEL2_BAKERY_GROOVE } from './level2-bakery.groove.ts';
import { LEVEL3_TECH_GROOVE } from './level3-tech.groove.ts';
import { LEVEL4_APPAREL_GROOVE } from './level4-apparel.groove.ts';
import { LEVEL5_PET_GROOVE } from './level5-pet.groove.ts';
import { LEVEL6_BUTCHER_GROOVE } from './level6-butcher.groove.ts';
import { LEVEL7_AISLE41_GROOVE } from './level7-aisle41.groove.ts';

export {
  LEVEL1_PRODUCE_GROOVE,
  LEVEL2_BAKERY_GROOVE,
  LEVEL3_TECH_GROOVE,
  LEVEL4_APPAREL_GROOVE,
  LEVEL5_PET_GROOVE,
  LEVEL6_BUTCHER_GROOVE,
  LEVEL7_AISLE41_GROOVE,
};

export const ALL_GROOVES: readonly GroovePreset[] = [
  LEVEL1_PRODUCE_GROOVE,
  LEVEL2_BAKERY_GROOVE,
  LEVEL3_TECH_GROOVE,
  LEVEL4_APPAREL_GROOVE,
  LEVEL5_PET_GROOVE,
  LEVEL6_BUTCHER_GROOVE,
  LEVEL7_AISLE41_GROOVE,
];

/**
 * Returns the groove preset for a department level, clamped to [1..7].
 */
export function getGrooveForLevel(level: number): GroovePreset {
  if (!Number.isFinite(level)) {
    return LEVEL1_PRODUCE_GROOVE;
  }
  const clamped = Math.min(ALL_GROOVES.length, Math.max(1, Math.trunc(level)));
  return ALL_GROOVES[clamped - 1] ?? LEVEL1_PRODUCE_GROOVE;
}
