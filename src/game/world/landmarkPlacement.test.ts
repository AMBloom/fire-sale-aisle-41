import { describe, expect, it } from 'vitest';
import { Rng } from '../../util/Rng.ts';
import { LANDMARK_KEYS, resolveAisle41ZoneTheme } from '../art/assetKeys.ts';
import { LEVEL_BLUEPRINTS } from './LevelBlueprints.ts';
import { generateMaze, validateMazeSolvability } from './MazeGenerator.ts';
import { applyLandmarkPlacements, landmarkAt, selectLandmarkPlacements } from './landmarkPlacement.ts';
import { FIRE_PATTERN, TILE_CODE } from './types.ts';

function countWalkableNeighbors(
  tiles: Uint8Array,
  cols: number,
  rows: number,
  col: number,
  row: number,
): number {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;
  let count = 0;
  for (const [dc, dr] of dirs) {
    const nc = col + dc;
    const nr = row + dr;
    if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) {
      continue;
    }
    const code = tiles[nr * cols + nc];
    if (code === TILE_CODE.FLOOR || code === TILE_CODE.CLEARING) {
      count += 1;
    }
  }
  return count;
}

describe('landmarkPlacement', () => {
  it('selects deterministic placements and never mutates input maze tiles', () => {
    for (const blueprint of LEVEL_BLUEPRINTS) {
      const mazeA = generateMaze(blueprint, new Rng(41 + blueprint.level));
      const mazeB = generateMaze(blueprint, new Rng(41 + blueprint.level));
      const beforeTiles = Array.from(mazeA.tiles);

      const placementsA = selectLandmarkPlacements(mazeA, blueprint, new Rng(1000 + blueprint.level));
      const placementsB = selectLandmarkPlacements(mazeB, blueprint, new Rng(1000 + blueprint.level));

      expect(Array.from(mazeA.tiles)).toEqual(beforeTiles);
      expect(placementsA).toEqual(placementsB);
    }
  });

  it('places valid, non-blocking landmarks across all 7 blueprints and 20 seeds', () => {
    const seeds = Array.from({ length: 20 }, (_, idx) => 200 + idx * 53);

    for (const blueprint of LEVEL_BLUEPRINTS) {
      for (const seed of seeds) {
        const maze = generateMaze(blueprint, new Rng(seed));
        const placements = selectLandmarkPlacements(maze, blueprint, new Rng(seed ^ 0x9e3779b9));

        const stands = placements.filter((p) => p.widthTiles === 2);
        expect(stands.length).toBeGreaterThanOrEqual(1);
        if (blueprint.firePattern !== FIRE_PATTERN.SHRINKING_RING) {
          expect(stands.length).toBeLessThanOrEqual(2);
        } else {
          // Level 7 places aisle41HotDog first near the hub within <= 10 tiles of cake.
          const first = placements[0];
          expect(first.landmarkId).toBe(LANDMARK_KEYS.aisle41HotDog);
          expect(
            Math.abs(first.col - maze.cake.col) + Math.abs(first.row - maze.cake.row),
          ).toBeLessThanOrEqual(10);

          // At most 1 landmark per wing after the hub hot dog monolith.
          const seenWings = new Set<string>();
          for (let i = 1; i < placements.length; i += 1) {
            const p = placements[i];
            const wing = resolveAisle41ZoneTheme(p.col, p.row, maze.cols, maze.rows);
            expect(seenWings.has(wing)).toBe(false);
            seenWings.add(wing);
          }
        }

        // Verify footprint bounds, clearances, and inter-landmark spacing.
        for (let i = 0; i < placements.length; i += 1) {
          const p = placements[i];
          const single = blueprint.singleTileLandmarkIds?.includes(p.landmarkId) ?? false;
          expect(single || blueprint.landmarkIds.includes(p.landmarkId)).toBe(true);
          expect(p.widthTiles).toBe(single ? 1 : 2);
          expect(p.heightTiles).toBe(single ? 1 : 2);
          expect(p.col).toBeGreaterThanOrEqual(2);
          expect(p.col).toBeLessThanOrEqual(maze.cols - 2 - p.widthTiles);
          expect(p.row).toBeGreaterThanOrEqual(2);
          expect(p.row).toBeLessThanOrEqual(maze.rows - 2 - p.heightTiles);

          for (let dr = 0; dr < p.heightTiles; dr += 1) {
            for (let dc = 0; dc < p.widthTiles; dc += 1) {
              const x = p.col + dc;
              const y = p.row + dr;

              // Zero overlap or adjacency with spawn.
              expect(
                Math.max(Math.abs(x - maze.spawn.col), Math.abs(y - maze.spawn.row)),
              ).toBeGreaterThanOrEqual(2);

              // Outside cake's 5x5 plaza / 3x3 clearing buffer.
              expect(
                Math.max(Math.abs(x - maze.cake.col), Math.abs(y - maze.cake.row)),
              ).toBeGreaterThanOrEqual(3);

              // >= 1 tile clearance from every candidate anchor.
              for (const anchor of maze.candidateAnchors) {
                expect(Math.max(Math.abs(x - anchor.col), Math.abs(y - anchor.row))).toBeGreaterThanOrEqual(
                  2,
                );
              }
            }
          }

          // At least 2 clear tiles between any two footprints on some axis.
          for (let j = i + 1; j < placements.length; j += 1) {
            const other = placements[j];
            const gapX =
              Math.max(p.col, other.col) - Math.min(p.col + p.widthTiles, other.col + other.widthTiles);
            const gapY =
              Math.max(p.row, other.row) - Math.min(p.row + p.heightTiles, other.row + other.heightTiles);
            expect(gapX >= 2 || gapY >= 2).toBe(true);
          }
        }

        const occupied = applyLandmarkPlacements(maze, placements);
        expect(occupied.size).toBe(placements.reduce((sum, p) => sum + p.widthTiles * p.heightTiles, 0));

        for (const idx of occupied) {
          expect(maze.tiles[idx]).toBe(TILE_CODE.SHELF);
        }

        // Cake's 3x3 clearing must remain intact.
        for (let dr = -1; dr <= 1; dr += 1) {
          for (let dc = -1; dc <= 1; dc += 1) {
            const idx = (maze.cake.row + dr) * maze.cols + (maze.cake.col + dc);
            expect(maze.tiles[idx]).toBe(TILE_CODE.CLEARING);
          }
        }

        // Zero 1-tile dead-end pockets anywhere in the interior.
        for (let r = 1; r <= maze.rows - 2; r += 1) {
          for (let c = 1; c <= maze.cols - 2; c += 1) {
            if (maze.isSolid(c, r)) {
              continue;
            }
            expect(countWalkableNeighbors(maze.tiles, maze.cols, maze.rows, c, r)).toBeGreaterThanOrEqual(2);
          }
        }

        // 100% solvable & all candidate anchors reachable.
        const validation = validateMazeSolvability(maze);
        expect(validation.solvable).toBe(true);
        expect(validation.unreachableAnchors).toEqual([]);
      }
    }
  });
});

describe('landmarkAt', () => {
  const stand = { landmarkId: 'stand', col: 4, row: 6, widthTiles: 2, heightTiles: 2 } as const;
  const artichoke = { landmarkId: 'artichoke', col: 10, row: 3, widthTiles: 1, heightTiles: 1 };
  const placements = [stand, artichoke];

  it('finds a 2x2 landmark from any of its four tiles', () => {
    for (const [col, row] of [
      [4, 6],
      [5, 6],
      [4, 7],
      [5, 7],
    ]) {
      expect(landmarkAt(col, row, placements)).toBe(stand);
    }
  });

  it('misses the tiles just outside a footprint', () => {
    for (const [col, row] of [
      [3, 6],
      [6, 6],
      [4, 5],
      [4, 8],
      [11, 3],
    ]) {
      expect(landmarkAt(col, row, placements)).toBeNull();
    }
  });

  it('finds a 1x1 landmark', () => {
    expect(landmarkAt(10, 3, placements)).toBe(artichoke);
  });
});
