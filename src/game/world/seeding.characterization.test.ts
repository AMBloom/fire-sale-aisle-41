import { describe, expect, it } from 'vitest';
import { Rng } from '../../util/Rng.ts';
import { buildLevelEnvironment } from './environmentBuilder.ts';
import { FireEngine } from './FireEngine.ts';
import { applyLandmarkPlacements, selectLandmarkPlacements } from './landmarkPlacement.ts';
import { LEVEL_BLUEPRINTS } from './LevelBlueprints.ts';
import { generateMaze } from './MazeGenerator.ts';
import { FIRE_CODE, type LevelBlueprint } from './types.ts';

/**
 * Characterization test (#9): pins today's spawn, cake and initial fire placement for every level so
 * the fire-seeding refactor (#10) can prove it changes nothing, and the cake fix (#11) shows exactly
 * what it changes.
 *
 * It does not say the current placement is right. It says it is unchanged. When a change to placement
 * or seeding is intended, regenerate the hashes and say so in the PR.
 */

const SEEDS_PER_LEVEL = 200;

/**
 * Mirrors the RNG fork order in WarehouseScene.buildLevel. Rng.fork draws from its parent, so the
 * order and the unused 'tiles' fork both matter. Landmarks are applied before the environment is
 * built because they turn floor into shelf, and the fire engine reads walkability and surfaces.
 */
function buildSeededLevel(blueprint: LevelBlueprint, seed: number) {
  const rootRng = new Rng(seed >>> 0).fork(`level-${blueprint.level}`);
  const maze = generateMaze(blueprint, rootRng.fork('maze'));
  const placements = selectLandmarkPlacements(maze, blueprint, rootRng.fork('landmarks'));
  applyLandmarkPlacements(maze, placements);
  const environment = buildLevelEnvironment(maze, blueprint, placements, rootRng.fork('env'));
  rootRng.fork('tiles');
  const fire = new FireEngine(maze, blueprint, rootRng.fork('fire'), { environment });
  return { maze, fire };
}

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function fnv1a(hash: number, value: number): number {
  let h = hash;
  // Fold all four bytes of the value so values above 255 (columns, seeds) are not truncated.
  for (let shift = 0; shift < 32; shift += 8) {
    h = Math.imul(h ^ ((value >>> shift) & 0xff), FNV_PRIME) >>> 0;
  }
  return h;
}

function hashLevel(blueprint: LevelBlueprint): string {
  let h = FNV_OFFSET;
  for (let seed = 0; seed < SEEDS_PER_LEVEL; seed += 1) {
    const { maze, fire } = buildSeededLevel(blueprint, seed);
    h = fnv1a(h, seed);
    h = fnv1a(h, maze.spawn.col);
    h = fnv1a(h, maze.spawn.row);
    h = fnv1a(h, maze.cake.col);
    h = fnv1a(h, maze.cake.row);
    for (let row = 0; row < maze.rows; row += 1) {
      for (let col = 0; col < maze.cols; col += 1) {
        const code = fire.getTileCode(col, row);
        if (code !== FIRE_CODE.CLEAR) {
          h = fnv1a(h, col);
          h = fnv1a(h, row);
          h = fnv1a(h, code);
        }
      }
    }
  }
  return h.toString(16).padStart(8, '0');
}

const EXPECTED_HASHES: Readonly<Record<number, string>> = {
  1: '729983e3',
  2: 'bc363eaa',
  3: 'db83b246',
  4: 'd191ce9c',
  5: '4a15fe39',
  6: 'd2ce6403',
  7: '0c681c8b',
};

describe('maze and fire seeding (characterization)', () => {
  it('covers all seven levels', () => {
    expect(LEVEL_BLUEPRINTS.map((bp) => bp.level)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  for (const blueprint of LEVEL_BLUEPRINTS) {
    it(`level ${blueprint.level}: spawn, cake and initial fire are unchanged over ${SEEDS_PER_LEVEL} seeds`, () => {
      expect(hashLevel(blueprint)).toBe(EXPECTED_HASHES[blueprint.level]);
    });
  }
});
