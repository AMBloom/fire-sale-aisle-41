import { describe, expect, it } from 'vitest';
import { Rng } from '../../util/Rng.ts';
import { getLevelBlueprint, LEVEL_BLUEPRINTS } from './LevelBlueprints.ts';
import { generateMaze, validateMazeSolvability } from './MazeGenerator.ts';
import { FIRE_PATTERN, TILE_CODE, type GridCoord, type MazeData } from './types.ts';

function manhattan(a: GridCoord, b: GridCoord): number {
  return Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
}

describe('MazeGenerator', () => {
  it('generates byte-for-byte identical mazes for identical seeds', () => {
    for (const blueprint of LEVEL_BLUEPRINTS) {
      const a = generateMaze(blueprint, new Rng(41));
      const b = generateMaze(blueprint, new Rng(41));

      expect(Array.from(a.tiles)).toEqual(Array.from(b.tiles));
      expect(a.spawn).toEqual(b.spawn);
      expect(a.cake).toEqual(b.cake);
      expect(a.shortestPathLength).toBe(b.shortestPathLength);
      expect(a.candidateAnchors).toEqual(b.candidateAnchors);
    }
  });

  it('produces distinct layouts for different seeds (41 vs 42 vs 999)', () => {
    const blueprint = getLevelBlueprint(1);
    const m41 = generateMaze(blueprint, new Rng(41));
    const m42 = generateMaze(blueprint, new Rng(42));
    const m999 = generateMaze(blueprint, new Rng(999));

    const t41 = Array.from(m41.tiles);
    const t42 = Array.from(m42.tiles);
    const t999 = Array.from(m999.tiles);

    expect(t41).not.toEqual(t42);
    expect(t41).not.toEqual(t999);
    expect(t42).not.toEqual(t999);
  });

  it('satisfies solvability, perimeter walls, bays, anchors, and braiding across 30 seeds and all 7 blueprints', () => {
    const seeds = Array.from({ length: 30 }, (_, idx) => 100 + idx * 37);

    for (const blueprint of LEVEL_BLUEPRINTS) {
      for (const seed of seeds) {
        const maze = generateMaze(blueprint, new Rng(seed));
        const { cols, rows, tiles, spawn, cake, candidateAnchors } = maze;

        expect(cols).toBe(blueprint.cols);
        expect(rows).toBe(blueprint.rows);
        expect(tiles.length).toBe(cols * rows);

        // Solid outer perimeter walls
        for (let c = 0; c < cols; c += 1) {
          expect(tiles[c]).toBe(TILE_CODE.WALL);
          expect(tiles[(rows - 1) * cols + c]).toBe(TILE_CODE.WALL);
          expect(maze.isSolid(c, 0)).toBe(true);
          expect(maze.isSolid(c, rows - 1)).toBe(true);
        }
        for (let r = 0; r < rows; r += 1) {
          expect(tiles[r * cols]).toBe(TILE_CODE.WALL);
          expect(tiles[r * cols + (cols - 1)]).toBe(TILE_CODE.WALL);
          expect(maze.isSolid(0, r)).toBe(true);
          expect(maze.isSolid(cols - 1, r)).toBe(true);
        }

        // Out-of-bounds isSolid check
        expect(maze.isSolid(-1, 0)).toBe(true);
        expect(maze.isSolid(cols, 0)).toBe(true);
        expect(maze.isSolid(0, -1)).toBe(true);
        expect(maze.isSolid(0, rows)).toBe(true);

        // 3x3 walkable FLOOR bay centered on spawn
        for (let dr = -1; dr <= 1; dr += 1) {
          for (let dc = -1; dc <= 1; dc += 1) {
            const c = spawn.col + dc;
            const r = spawn.row + dr;
            expect(tiles[r * cols + c]).toBe(TILE_CODE.FLOOR);
            expect(maze.isSolid(c, r)).toBe(false);
          }
        }

        // 3x3 CLEARING bay centered on cake
        for (let dr = -1; dr <= 1; dr += 1) {
          for (let dc = -1; dc <= 1; dc += 1) {
            const c = cake.col + dc;
            const r = cake.row + dr;
            expect(tiles[r * cols + c]).toBe(TILE_CODE.CLEARING);
            expect(maze.isSolid(c, r)).toBe(false);
          }
        }

        // Spawn/cake placement rules
        if (blueprint.firePattern === FIRE_PATTERN.SHRINKING_RING) {
          expect(cake).toEqual({
            col: Math.floor(cols / 2),
            row: Math.floor(rows / 2),
          });
          // 5x5 open plaza around Level 7 central hub cake
          for (let dr = -2; dr <= 2; dr += 1) {
            for (let dc = -2; dc <= 2; dc += 1) {
              expect(maze.isSolid(cake.col + dc, cake.row + dr)).toBe(false);
            }
          }
          // Spawn in outer wing ~7..10 tiles inside outer wall
          const distFromLeftOrRight = Math.min(spawn.col, cols - 1 - spawn.col);
          const distFromTopOrBottom = Math.min(spawn.row, rows - 1 - spawn.row);
          expect(distFromLeftOrRight).toBeGreaterThanOrEqual(7);
          expect(distFromLeftOrRight).toBeLessThanOrEqual(10);
          expect(distFromTopOrBottom).toBeGreaterThanOrEqual(7);
          expect(distFromTopOrBottom).toBeLessThanOrEqual(10);
        } else {
          expect(manhattan(spawn, cake)).toBeGreaterThanOrEqual(Math.floor((cols + rows) * 0.5));
          expect(spawn.col).toBeGreaterThanOrEqual(4);
          expect(spawn.col).toBeLessThanOrEqual(cols - 5);
          expect(spawn.row).toBeGreaterThanOrEqual(4);
          expect(spawn.row).toBeLessThanOrEqual(rows - 5);
          expect(cake.col).toBeGreaterThanOrEqual(4);
          expect(cake.col).toBeLessThanOrEqual(cols - 5);
          expect(cake.row).toBeGreaterThanOrEqual(4);
          expect(cake.row).toBeLessThanOrEqual(rows - 5);

          if (blueprint.firePattern === FIRE_PATTERN.WEST_WALL) {
            expect(spawn.col).toBeLessThan(cols / 2);
            expect(cake.col).toBeGreaterThanOrEqual(cols / 2);
          }
          if (blueprint.firePattern === FIRE_PATTERN.NORTH_SPARKS) {
            expect(spawn.row).toBeGreaterThanOrEqual(rows / 2);
            // The cake used to be pinned to the north half, where this fire starts (QA-001). It now
            // goes where the fire arrives last (#11); cakeSurvival.invariant.test.ts guards that.
          }
        }

        // Candidate anchors count and spacing invariants
        expect(candidateAnchors.length).toBeGreaterThanOrEqual(6);
        if (blueprint.level === 1) {
          expect(candidateAnchors.length).toBeGreaterThanOrEqual(8);
        }
        for (let i = 0; i < candidateAnchors.length; i += 1) {
          const anchor = candidateAnchors[i];
          expect(tiles[anchor.row * cols + anchor.col]).toBe(TILE_CODE.FLOOR);
          expect(manhattan(anchor, spawn)).toBeGreaterThanOrEqual(5);
          expect(manhattan(anchor, cake)).toBeGreaterThanOrEqual(4);
          for (let j = i + 1; j < candidateAnchors.length; j += 1) {
            expect(manhattan(anchor, candidateAnchors[j])).toBeGreaterThanOrEqual(4);
          }
        }

        // No 1-tile dead-end pockets (every walkable interior cell has >= 2 walkable neighbors)
        for (let r = 1; r <= rows - 2; r += 1) {
          for (let c = 1; c <= cols - 2; c += 1) {
            if (maze.isSolid(c, r)) {
              continue;
            }
            let walkableNeighbors = 0;
            if (!maze.isSolid(c + 1, r)) walkableNeighbors += 1;
            if (!maze.isSolid(c - 1, r)) walkableNeighbors += 1;
            if (!maze.isSolid(c, r + 1)) walkableNeighbors += 1;
            if (!maze.isSolid(c, r - 1)) walkableNeighbors += 1;
            expect(walkableNeighbors).toBeGreaterThanOrEqual(2);
          }
        }

        // BFS solvability check
        const validation = validateMazeSolvability(maze);
        expect(validation.solvable).toBe(true);
        expect(validation.unreachableAnchors).toEqual([]);
        expect(validation.shortestPathLength).toBeGreaterThan(0);
        expect(maze.shortestPathLength).toBe(validation.shortestPathLength);
      }
    }
  });

  it('detects deliberately blocked cake and unreachable anchors in validateMazeSolvability', () => {
    const blueprint = getLevelBlueprint(1);
    const base = generateMaze(blueprint, new Rng(41));

    // Block a ring of WALL tiles around the cake so cake is completely isolated
    const blockedCakeTiles = new Uint8Array(base.tiles);
    for (let dr = -2; dr <= 2; dr += 1) {
      for (let dc = -2; dc <= 2; dc += 1) {
        if (Math.abs(dr) === 2 || Math.abs(dc) === 2) {
          const c = base.cake.col + dc;
          const r = base.cake.row + dr;
          if (c > 0 && c < base.cols - 1 && r > 0 && r < base.rows - 1) {
            blockedCakeTiles[r * base.cols + c] = TILE_CODE.WALL;
          }
        }
      }
    }

    const blockedCakeMaze: MazeData = {
      ...base,
      tiles: blockedCakeTiles,
      isSolid(col: number, row: number): boolean {
        if (col < 0 || col >= base.cols || row < 0 || row >= base.rows) {
          return true;
        }
        const code = blockedCakeTiles[row * base.cols + col];
        return code === TILE_CODE.WALL || code === TILE_CODE.SHELF;
      },
    };

    const cakeBlockedResult = validateMazeSolvability(blockedCakeMaze);
    expect(cakeBlockedResult.solvable).toBe(false);
    expect(cakeBlockedResult.shortestPathLength).toBe(-1);

    // Block only the first candidate anchor with a 1-tile shelf ring
    const targetAnchor = base.candidateAnchors[0];
    const blockedAnchorTiles = new Uint8Array(base.tiles);
    blockedAnchorTiles[targetAnchor.row * base.cols + (targetAnchor.col + 1)] = TILE_CODE.SHELF;
    blockedAnchorTiles[targetAnchor.row * base.cols + (targetAnchor.col - 1)] = TILE_CODE.SHELF;
    blockedAnchorTiles[(targetAnchor.row + 1) * base.cols + targetAnchor.col] = TILE_CODE.SHELF;
    blockedAnchorTiles[(targetAnchor.row - 1) * base.cols + targetAnchor.col] = TILE_CODE.SHELF;

    const blockedAnchorMaze: MazeData = {
      ...base,
      tiles: blockedAnchorTiles,
      isSolid(col: number, row: number): boolean {
        if (col < 0 || col >= base.cols || row < 0 || row >= base.rows) {
          return true;
        }
        const code = blockedAnchorTiles[row * base.cols + col];
        return code === TILE_CODE.WALL || code === TILE_CODE.SHELF;
      },
    };

    const anchorBlockedResult = validateMazeSolvability(blockedAnchorMaze);
    expect(anchorBlockedResult.solvable).toBe(true);
    expect(anchorBlockedResult.unreachableAnchors).toContainEqual(targetAnchor);
  });
});
