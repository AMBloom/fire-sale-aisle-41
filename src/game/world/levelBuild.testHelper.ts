import { Rng } from '../../util/Rng.ts';
import { buildLevelEnvironment } from './environmentBuilder.ts';
import { FireEngine } from './FireEngine.ts';
import { applyLandmarkPlacements, selectLandmarkPlacements } from './landmarkPlacement.ts';
import { generateMaze } from './MazeGenerator.ts';
import type { LevelBlueprint } from './types.ts';

/**
 * Test-only: builds a level's maze and fire exactly as WarehouseScene.buildLevel does.
 *
 * Mirrors its RNG fork order. Rng.fork draws from its parent, so the order and the unused 'tiles'
 * fork both matter. Landmarks are applied before the environment is built because they turn floor
 * into shelf, and the fire engine reads walkability and surfaces.
 */
export function buildSeededLevel(blueprint: LevelBlueprint, seed: number) {
  const rootRng = new Rng(seed >>> 0).fork(`level-${blueprint.level}`);
  const maze = generateMaze(blueprint, rootRng.fork('maze'));
  const placements = selectLandmarkPlacements(maze, blueprint, rootRng.fork('landmarks'));
  applyLandmarkPlacements(maze, placements);
  const environment = buildLevelEnvironment(maze, blueprint, placements, rootRng.fork('env'));
  rootRng.fork('tiles');
  const fire = new FireEngine(maze, blueprint, rootRng.fork('fire'), { environment });
  return { maze, fire };
}
