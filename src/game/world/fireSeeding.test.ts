import { describe, expect, it } from 'vitest';
import { Rng } from '../../util/Rng.ts';
import { seedInitialFires } from './fireSeeding.ts';
import { LEVEL_BLUEPRINTS } from './LevelBlueprints.ts';
import { generateMaze } from './MazeGenerator.ts';
import { FIRE_PATTERN } from './types.ts';

// These two also seed random pockets: dropping the cake's safe zone changes the candidate list, so
// the shuffle can pick different pockets. Only the deterministic patterns are a strict superset.
const RANDOM_POCKET_PATTERNS: ReadonlySet<string> = new Set([
  FIRE_PATTERN.NORTH_SPARKS,
  FIRE_PATTERN.GREASE_WAVE,
]);

// Same-seed equality with the engine is pinned by seeding.characterization.test.ts.
describe('seedInitialFires', () => {
  for (const blueprint of LEVEL_BLUEPRINTS) {
    it(`level ${blueprint.level}: is pure, and the cake only adds a safe zone on deterministic patterns`, () => {
      const maze = generateMaze(blueprint, new Rng(41));
      const tilesBefore = Uint8Array.from(maze.tiles);
      const spawnBefore = { ...maze.spawn };

      const withCake = seedInitialFires(maze, blueprint, new Rng(7));
      const again = seedInitialFires(maze, blueprint, new Rng(7));
      const withoutCake = seedInitialFires(maze, blueprint, new Rng(7), { spawn: maze.spawn });

      expect(maze.tiles).toEqual(tilesBefore);
      expect(maze.spawn).toEqual(spawnBefore);
      expect(withCake.length).toBeGreaterThan(0);
      expect(again).toEqual(withCake);

      if (RANDOM_POCKET_PATTERNS.has(blueprint.firePattern)) {
        return;
      }
      // Without the cake's safe zone nothing seeded before is lost; only tiles near the cake can appear.
      const lit = new Set(withCake.map((s) => s.idx));
      const litWithoutCake = new Set(withoutCake.map((s) => s.idx));
      for (const idx of lit) {
        expect(litWithoutCake.has(idx)).toBe(true);
      }
      for (const idx of litWithoutCake) {
        if (!lit.has(idx)) {
          const col = idx % maze.cols;
          const row = Math.floor(idx / maze.cols);
          expect(Math.abs(col - maze.cake.col) + Math.abs(row - maze.cake.row)).toBeLessThan(3);
        }
      }
    });
  }
});
