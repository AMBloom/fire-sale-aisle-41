import { describe, expect, it } from 'vitest';
import { Rng } from '../../util/Rng.ts';
import { FireEngine } from './FireEngine.ts';
import { LEVEL_BLUEPRINTS, getLevelBlueprint } from './LevelBlueprints.ts';
import {
  FIRE_CODE,
  FIRE_PATTERN,
  FIRE_STATE,
  TILE_CODE,
  type GridCoord,
  type LevelBlueprint,
  type MazeData,
} from './types.ts';

function createOpenMaze(
  cols: number,
  rows: number,
  options?: {
    spawn?: GridCoord;
    cake?: GridCoord;
    shortestPathLength?: number;
    wallsOnBorder?: boolean;
  },
): MazeData {
  const tiles = new Uint8Array(cols * rows);
  const wallsOnBorder = options?.wallsOnBorder ?? true;

  if (wallsOnBorder) {
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (c === 0 || c === cols - 1 || r === 0 || r === rows - 1) {
          tiles[r * cols + c] = TILE_CODE.WALL;
        }
      }
    }
  }

  const spawn = options?.spawn ?? {
    col: Math.min(cols - 2, 3),
    row: Math.floor(rows / 2),
  };
  const cake = options?.cake ?? {
    col: Math.max(1, cols - 4),
    row: Math.floor(rows / 2),
  };

  return {
    cols,
    rows,
    tiles,
    spawn,
    cake,
    shortestPathLength: options?.shortestPathLength ?? cols + rows,
    candidateAnchors: [],
    isSolid(col: number, row: number): boolean {
      if (col < 0 || col >= cols || row < 0 || row >= rows) {
        return true;
      }
      const code = tiles[row * cols + col];
      return code === TILE_CODE.WALL || code === TILE_CODE.SHELF;
    },
  };
}

describe('FireEngine', () => {
  it('transitions clear -> smolder -> flame at smolderDurationSec and only marks flame lethal', () => {
    const blueprint: LevelBlueprint = {
      ...getLevelBlueprint(1),
      smolderDurationSec: 2.0,
      baseFireTickSec: 2.0,
    };
    const maze = createOpenMaze(20, 12);
    const engine = new FireEngine(maze, blueprint, new Rng(101));

    expect(engine.getTileState(10, 6)).toBe(FIRE_STATE.CLEAR);
    expect(engine.isTileLethal(10, 6)).toBe(false);

    expect(engine.igniteTile(10, 6, FIRE_STATE.SMOLDER)).toBe(true);
    expect(engine.getTileState(10, 6)).toBe(FIRE_STATE.SMOLDER);
    expect(engine.getTileCode(10, 6)).toBe(FIRE_CODE.SMOLDER);
    expect(engine.isTileLethal(10, 6)).toBe(false);

    engine.update(1.0);
    expect(engine.getTileState(10, 6)).toBe(FIRE_STATE.SMOLDER);
    expect(engine.isTileLethal(10, 6)).toBe(false);

    engine.update(0.95);
    expect(engine.getTileState(10, 6)).toBe(FIRE_STATE.SMOLDER);
    expect(engine.isTileLethal(10, 6)).toBe(false);

    engine.update(0.05);
    expect(engine.getTileState(10, 6)).toBe(FIRE_STATE.FLAME);
    expect(engine.getTileCode(10, 6)).toBe(FIRE_CODE.FLAME);
    expect(engine.isTileLethal(10, 6)).toBe(true);
  });

  it('prevents initial seeding and freezes update() when nofire is true', () => {
    const blueprint = getLevelBlueprint(1);
    const maze = createOpenMaze(26, 20);
    const engine = new FireEngine(maze, blueprint, new Rng(202), {
      nofire: true,
    });

    expect(engine.getCounts()).toEqual({
      smolderCount: 0,
      flameCount: 0,
      wetCount: 0,
    });
    expect(engine.getDirtyTiles()).toEqual([]);

    // Even if a tile is manually ignited, update() remains a no-op while nofire is true.
    engine.igniteTile(5, 5, FIRE_STATE.SMOLDER);
    engine.update(10);
    expect(engine.getTileState(5, 5)).toBe(FIRE_STATE.SMOLDER);
    expect(engine.getCounts().flameCount).toBe(0);

    engine.reset({ nofire: false });
    const countsAfterActiveReset = engine.getCounts();
    expect(countsAfterActiveReset.smolderCount + countsAfterActiveReset.flameCount).toBeGreaterThan(0);

    engine.reset({ nofire: true });
    expect(engine.getCounts()).toEqual({
      smolderCount: 0,
      flameCount: 0,
      wetCount: 0,
    });
  });

  it('prevents ignition and fire spread on wet tiles', () => {
    const blueprint: LevelBlueprint = {
      ...getLevelBlueprint(1),
      smolderDurationSec: 1.0,
      baseFireTickSec: 0.8,
    };
    const maze = createOpenMaze(20, 12);
    const engine = new FireEngine(maze, blueprint, new Rng(303));

    expect(engine.setWet(11, 6)).toBe(true);
    expect(engine.getTileState(11, 6)).toBe(FIRE_STATE.WET);
    expect(engine.igniteTile(11, 6, FIRE_STATE.SMOLDER)).toBe(false);
    expect(engine.igniteTile(11, 6, FIRE_STATE.FLAME)).toBe(false);
    expect(engine.getTileState(11, 6)).toBe(FIRE_STATE.WET);

    // Ignite adjacent tile directly into flame and advance past spread ticks.
    expect(engine.igniteTile(10, 6, FIRE_STATE.FLAME)).toBe(true);
    engine.update(engine.getSpreadTickSec() * 1.5);

    expect(engine.getTileState(11, 6)).toBe(FIRE_STATE.WET);
    expect(engine.getTileState(9, 6)).toBe(FIRE_STATE.SMOLDER);
  });

  it('advances west_wall eastward over time without instant-locking spawn', () => {
    const blueprint = getLevelBlueprint(1);
    const maze = createOpenMaze(blueprint.cols, blueprint.rows, {
      spawn: { col: 3, row: 10 },
      cake: { col: 22, row: 10 },
      shortestPathLength: 24,
    });
    const engine = new FireEngine(maze, blueprint, new Rng(404));

    // Spawn and Manhattan < 4 safety zone must not be seeded on frame 0.
    for (let r = 0; r < maze.rows; r += 1) {
      for (let c = 0; c < maze.cols; c += 1) {
        const distSpawn = Math.abs(c - maze.spawn.col) + Math.abs(r - maze.spawn.row);
        if (distSpawn < 4) {
          expect(engine.getTileState(c, r)).toBe(FIRE_STATE.CLEAR);
        }
      }
    }

    expect(engine.getTileState(1, 2)).toBe(FIRE_STATE.FLAME);
    expect(engine.getTileState(2, 2)).toBe(FIRE_STATE.SMOLDER);
    expect(engine.getTileState(4, 2)).toBe(FIRE_STATE.CLEAR);

    // Advance enough time for col 2 to ignite and spread to col 3 -> col 4.
    const stepTime = blueprint.smolderDurationSec + engine.getSpreadTickSec() * 3;
    engine.update(stepTime);

    expect(engine.getTileState(2, 2)).toBe(FIRE_STATE.FLAME);
    expect(engine.getTileState(3, 2)).not.toBe(FIRE_STATE.CLEAR);
    expect(engine.getTileState(4, 2)).not.toBe(FIRE_STATE.CLEAR);
  });

  it('seeds Level 7 shrinking_ring perimeter and progresses inward without frame-0 lock', () => {
    const blueprint = getLevelBlueprint(7);
    const maze = createOpenMaze(blueprint.cols, blueprint.rows, {
      spawn: { col: 8, row: 33 },
      cake: { col: 44, row: 33 },
      shortestPathLength: 72,
    });
    const engine = new FireEngine(maze, blueprint, new Rng(707));

    expect(blueprint.firePattern).toBe(FIRE_PATTERN.SHRINKING_RING);
    expect(engine.isTileLethal(maze.spawn.col, maze.spawn.row)).toBe(false);
    expect(engine.isCakeConsumed()).toBe(false);

    // Outer walkable ring seeded; interior center clear at frame 0.
    expect(engine.getTileState(1, 1)).toBe(FIRE_STATE.FLAME);
    expect(engine.getTileState(2, 2)).toBe(FIRE_STATE.SMOLDER);
    expect(engine.getTileState(blueprint.cols - 2, blueprint.rows - 2)).toBe(FIRE_STATE.FLAME);
    expect(engine.getTileState(4, 10)).toBe(FIRE_STATE.CLEAR);
    expect(engine.getTileState(44, 33)).toBe(FIRE_STATE.CLEAR);

    // Advance simulation inward past multiple spread ticks.
    engine.update(12);

    expect(engine.getTileState(4, 10)).not.toBe(FIRE_STATE.CLEAR);
    expect(engine.getTileState(blueprint.cols - 5, 10)).not.toBe(FIRE_STATE.CLEAR);
    expect(engine.isCakeConsumed()).toBe(false);
  });

  it('flips isCakeConsumed() to true only when cake tile reaches flame', () => {
    const blueprint: LevelBlueprint = {
      ...getLevelBlueprint(1),
      smolderDurationSec: 2.0,
    };
    const maze = createOpenMaze(20, 12, {
      spawn: { col: 2, row: 6 },
      cake: { col: 15, row: 6 },
    });
    const engine = new FireEngine(maze, blueprint, new Rng(505));

    expect(engine.isCakeConsumed()).toBe(false);

    engine.igniteTile(maze.cake.col, maze.cake.row, FIRE_STATE.SMOLDER);
    expect(engine.isCakeConsumed()).toBe(false);

    engine.update(1.5);
    expect(engine.isCakeConsumed()).toBe(false);

    engine.update(0.6);
    expect(engine.getTileState(maze.cake.col, maze.cake.row)).toBe(FIRE_STATE.FLAME);
    expect(engine.isCakeConsumed()).toBe(true);
  });

  it('computes exact minTileDistance and normalized urgency in [0, 1]', () => {
    const blueprint = getLevelBlueprint(1);
    const maze = createOpenMaze(24, 20);
    const engine = new FireEngine(maze, blueprint, new Rng(606), {
      nofire: true,
    });

    expect(engine.getMinFlameDistance(10, 10)).toEqual({
      minTileDistance: Infinity,
      urgency: 0,
    });

    // Smolder alone does not count as active FLAME distance.
    engine.igniteTile(10, 10, FIRE_STATE.SMOLDER);
    expect(engine.getMinFlameDistance(10, 10)).toEqual({
      minTileDistance: Infinity,
      urgency: 0,
    });

    engine.igniteTile(10, 10, FIRE_STATE.FLAME);

    const onFlame = engine.getMinFlameDistance(10, 10);
    expect(onFlame.minTileDistance).toBe(0);
    expect(onFlame.urgency).toBe(1);

    const adjacent = engine.getMinFlameDistance(11, 10);
    expect(adjacent.minTileDistance).toBe(1);
    expect(adjacent.urgency).toBe(1);

    const mid = engine.getMinFlameDistance(16, 10);
    expect(mid.minTileDistance).toBe(6);
    expect(mid.urgency).toBeGreaterThan(0);
    expect(mid.urgency).toBeLessThan(1);

    const closer = engine.getMinFlameDistance(13, 10);
    expect(closer.minTileDistance).toBe(3);
    expect(closer.urgency).toBeGreaterThan(mid.urgency);

    const far = engine.getMinFlameDistance(10 + 14, 10);
    expect(far.minTileDistance).toBe(14);
    expect(far.urgency).toBe(0);
  });

  it('tracks dirty tile indices and clears buffer on consumeDirtyTiles()', () => {
    const blueprint: LevelBlueprint = {
      ...getLevelBlueprint(1),
      smolderDurationSec: 1.0,
      baseFireTickSec: 2.0,
    };
    const maze = createOpenMaze(20, 12);
    const engine = new FireEngine(maze, blueprint, new Rng(808));

    // Initial seeded fronts should be present in dirty buffer before first consume.
    expect(engine.getDirtyTiles().length).toBeGreaterThan(0);
    const initialDirty = engine.consumeDirtyTiles();
    expect(initialDirty.length).toBeGreaterThan(0);
    expect(engine.getDirtyTiles()).toEqual([]);
    expect(engine.consumeDirtyTiles()).toEqual([]);

    engine.igniteTile(10, 6, FIRE_STATE.SMOLDER);
    engine.setWet(12, 6);

    const expectedIdxA = 6 * 20 + 10;
    const expectedIdxB = 6 * 20 + 12;

    const snapshot = engine.getDirtyTiles();
    expect(snapshot).toContain(expectedIdxA);
    expect(snapshot).toContain(expectedIdxB);
    expect(snapshot.length).toBe(2);

    const consumed = engine.consumeDirtyTiles();
    expect(consumed.sort((a, b) => a - b)).toEqual([expectedIdxA, expectedIdxB].sort((a, b) => a - b));
    expect(engine.getDirtyTiles()).toEqual([]);
    expect(engine.consumeDirtyTiles()).toEqual([]);

    // Transitioning smolder -> flame marks the tile dirty again.
    engine.update(1.0);
    expect(engine.consumeDirtyTiles()).toContain(expectedIdxA);
    expect(engine.consumeDirtyTiles()).toEqual([]);
  });

  it('never ignites walls or shelves, while allowing controlled sparks across 1-tile shelves', () => {
    const blueprint: LevelBlueprint = {
      ...getLevelBlueprint(1),
      smolderDurationSec: 0.5,
      baseFireTickSec: 0.6,
      crossAisleRate: 0.8,
    };
    const maze = createOpenMaze(16, 10, {
      spawn: { col: 14, row: 5 },
      cake: { col: 14, row: 2 },
    });
    // Place a 1-tile shelf column at col = 7.
    for (let r = 1; r < 9; r += 1) {
      maze.tiles[r * 16 + 7] = TILE_CODE.SHELF;
    }

    const engine = new FireEngine(maze, blueprint, new Rng(909));

    expect(engine.igniteTile(0, 0, FIRE_STATE.FLAME)).toBe(false);
    expect(engine.igniteTile(7, 4, FIRE_STATE.FLAME)).toBe(false);

    // Ignite the entire col 6 aisle directly adjacent to the shelf wall.
    for (let r = 1; r < 9; r += 1) {
      engine.igniteTile(6, r, FIRE_STATE.FLAME);
    }

    // Advance several spread ticks so shelf sparks fire deterministically.
    for (let t = 0; t < 15; t += 1) {
      engine.update(engine.getSpreadTickSec());
    }

    // Shelves themselves must stay CLEAR.
    for (let r = 1; r < 9; r += 1) {
      expect(engine.getTileState(7, r)).toBe(FIRE_STATE.CLEAR);
    }

    // At least one tile on the far aisle (col 8) should have caught a spark.
    let farAisleIgnited = false;
    for (let r = 1; r < 9; r += 1) {
      if (engine.getTileState(8, r) !== FIRE_STATE.CLEAR) {
        farAisleIgnited = true;
        break;
      }
    }
    expect(farAisleIgnited).toBe(true);
  });

  it('seeds all 7 level blueprints safely and clamps spread tick duration', () => {
    for (const blueprint of LEVEL_BLUEPRINTS) {
      const maze = createOpenMaze(blueprint.cols, blueprint.rows, {
        spawn: { col: 3, row: Math.floor(blueprint.rows / 2) },
        cake: {
          col: Math.floor(blueprint.cols * 0.7),
          row: Math.floor(blueprint.rows / 2),
        },
        shortestPathLength: Math.round((blueprint.cols + blueprint.rows) * 0.7),
      });
      const engine = new FireEngine(maze, blueprint, new Rng(1000 + blueprint.level));
      const counts = engine.getCounts();

      expect(counts.smolderCount + counts.flameCount).toBeGreaterThan(0);
      expect(engine.isTileLethal(maze.spawn.col, maze.spawn.row)).toBe(false);
      expect(engine.isCakeConsumed()).toBe(false);
      expect(engine.getSpreadTickSec()).toBeGreaterThanOrEqual(0.55);
      expect(engine.getSpreadTickSec()).toBeLessThanOrEqual(2.2);
    }
  });
});
