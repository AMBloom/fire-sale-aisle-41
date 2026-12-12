import { describe, expect, it } from 'vitest';
import { buildSeededLevel } from './levelBuild.testHelper.ts';
import { LEVEL_BLUEPRINTS } from './LevelBlueprints.ts';
import { FIRE_CODE, type LevelBlueprint } from './types.ts';

/**
 * Invariant (#12): with nobody playing, the fire should not reach the cake too soon on any level.
 * Times are fractions of the level's targetClearSec.
 *
 * The margins are a first guess, set between what the old quadrant placement gave and what #11's
 * placement gives; Andrew tunes them in #13 after playing levels 2–6.
 */
const SEEDS_PER_LEVEL = 40;
const STEP_SEC = 0.5;
/** No seed may lose its cake sooner than this. */
const MIN_CAKE_SURVIVAL = 0.075;
/** On levels 2–6 the typical (median) seed must keep its cake at least this long. */
const MEDIAN_CAKE_SURVIVAL = 0.2;
/** Level 7 took up to 5.1 s on CI against vitest's 5 s default; four times that leaves room (#70). */
const LEVEL_TIMEOUT_MS = 20_000;

function cakeSurvival(blueprint: LevelBlueprint, seed: number): number {
  const { maze, fire } = buildSeededLevel(blueprint, seed);
  const limitSec = blueprint.targetClearSec * 2;
  let t = 0;
  while (t < limitSec && fire.getTileCode(maze.cake.col, maze.cake.row) === FIRE_CODE.CLEAR) {
    fire.update(STEP_SEC);
    t += STEP_SEC;
  }
  return t / blueprint.targetClearSec;
}

describe('the cake outlasts a minimum time (invariant)', () => {
  for (const blueprint of LEVEL_BLUEPRINTS) {
    it(`level ${blueprint.level}: over ${SEEDS_PER_LEVEL} seeds`, { timeout: LEVEL_TIMEOUT_MS }, () => {
      const survival = Array.from({ length: SEEDS_PER_LEVEL }, (_, seed) =>
        cakeSurvival(blueprint, seed),
      ).sort((a, b) => a - b);
      const worst = survival[0] ?? 0;
      const median = survival[Math.floor(SEEDS_PER_LEVEL / 2)] ?? 0;

      expect(worst, 'worst seed').toBeGreaterThanOrEqual(MIN_CAKE_SURVIVAL);
      if (blueprint.level >= 2 && blueprint.level <= 6) {
        expect(median, 'median seed').toBeGreaterThanOrEqual(MEDIAN_CAKE_SURVIVAL);
      }
    });
  }
});
