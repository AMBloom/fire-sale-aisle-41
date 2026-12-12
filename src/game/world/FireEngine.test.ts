import { describe, expect, it } from 'vitest';
import { Rng } from '../../util/Rng.ts';
import { FireEngine } from './FireEngine.ts';
import { LEVEL_BLUEPRINTS, getLevelBlueprint } from './LevelBlueprints.ts';
import {
  FIRE_CODE,
  FIRE_PATTERN,
  FIRE_STATE,
  SURFACE_CODE,
  TILE_CODE,
  type GridCoord,
  type LevelBlueprint,
  type LevelEnvironmentData,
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

  it('clearWet() resets WET -> CLEAR, updates wetCount and dirtyTiles, and returns false on non-wet tiles', () => {
    const blueprint = getLevelBlueprint(1);
    const maze = createOpenMaze(16, 12);
    const engine = new FireEngine(maze, blueprint, new Rng(1111), { nofire: true });

    expect(engine.clearWet(6, 6)).toBe(false);
    expect(engine.clearWet(-1, 0)).toBe(false);

    engine.igniteTile(7, 6, FIRE_STATE.SMOLDER);
    expect(engine.clearWet(7, 6)).toBe(false);

    expect(engine.setWet(6, 6)).toBe(true);
    expect(engine.getCounts().wetCount).toBe(1);
    engine.consumeDirtyTiles();

    expect(engine.clearWet(6, 6)).toBe(true);
    expect(engine.getTileState(6, 6)).toBe(FIRE_STATE.CLEAR);
    expect(engine.getCounts().wetCount).toBe(0);
    expect(engine.consumeDirtyTiles()).toEqual([6 * 16 + 6]);
    expect(engine.clearWet(6, 6)).toBe(false);
  });

  it('spawns periodic Level 3 electrical sparks every 5 spread ticks, respecting cake safety and WET tiles', () => {
    const blueprint: LevelBlueprint = {
      ...getLevelBlueprint(3),
      cols: 20,
      rows: 16,
      smolderDurationSec: 5.0,
      baseFireTickSec: 0.6,
    };
    const maze = createOpenMaze(20, 16, {
      spawn: { col: 3, row: 13 },
      cake: { col: 15, row: 10 },
      shortestPathLength: 20,
    });
    const engine = new FireEngine(maze, blueprint, new Rng(3030));

    // Mark a wet tile in the spark band to confirm sparks never ignite WET tiles.
    engine.setWet(10, 8);

    // Advance 4 spread ticks (no periodic 5-tick spark burst yet).
    const tickSec = engine.getSpreadTickSec();
    for (let t = 0; t < 4; t += 1) {
      engine.update(tickSec);
    }

    // Snapshot all FLAME positions and CLEAR tiles before the 5th spread tick.
    const flamesBefore: GridCoord[] = [];
    const clearBefore = new Set<number>();
    for (let r = 0; r < 16; r += 1) {
      for (let c = 0; c < 20; c += 1) {
        const state = engine.getTileState(c, r);
        if (state === FIRE_STATE.FLAME) {
          flamesBefore.push({ col: c, row: r });
        } else if (state === FIRE_STATE.CLEAR) {
          clearBefore.add(r * 20 + c);
        }
      }
    }

    // 5th spread tick triggers NORTH_SPARKS burst (1..2 non-adjacent CLEAR -> SMOLDER sparks).
    engine.update(tickSec);

    let farSparkCount = 0;
    for (const idx of clearBefore) {
      const c = idx % 20;
      const r = Math.floor(idx / 20);
      if (engine.getTileState(c, r) !== FIRE_STATE.SMOLDER) {
        continue;
      }
      const minDistToFlame = flamesBefore.reduce(
        (best, f) => Math.min(best, Math.abs(f.col - c) + Math.abs(f.row - r)),
        Infinity,
      );
      if (minDistToFlame > 1) {
        farSparkCount += 1;
        expect(r).toBeGreaterThanOrEqual(3);
        expect(r).toBeLessThanOrEqual(Math.floor(16 * 0.72));
      }
    }
    expect(farSparkCount).toBeGreaterThanOrEqual(1);
    expect(farSparkCount).toBeLessThanOrEqual(2);

    // Cake safety zone (Manhattan < 3) must remain CLEAR, and wet tile stays WET.
    for (let r = 0; r < 16; r += 1) {
      for (let c = 0; c < 20; c += 1) {
        if (Math.abs(c - maze.cake.col) + Math.abs(r - maze.cake.row) < 3) {
          expect(engine.getTileState(c, r)).toBe(FIRE_STATE.CLEAR);
        }
      }
    }
    expect(engine.getTileState(10, 8)).toBe(FIRE_STATE.WET);
  });

  it('ignites Level 5 FLAMMABLE_PAPER tiles 2.2x faster and sparks across shelves at 0.65 probability', () => {
    const blueprint: LevelBlueprint = {
      ...getLevelBlueprint(5),
      cols: 24,
      rows: 16,
      smolderDurationSec: 2.0,
      baseFireTickSec: 0.6,
      crossAisleRate: 0.1,
    };
    const maze = createOpenMaze(24, 16, {
      spawn: { col: 12, row: 8 },
      cake: { col: 19, row: 8 },
    });
    // Place a 1-tile shelf column at col = 15 separating col 14 and col 16.
    for (let r = 4; r <= 11; r += 1) {
      maze.tiles[r * 24 + 15] = TILE_CODE.SHELF;
    }

    const surfaces = new Uint8Array(24 * 16);
    surfaces[8 * 24 + 10] = SURFACE_CODE.FLAMMABLE_PAPER;
    for (let r = 4; r <= 11; r += 1) {
      surfaces[r * 24 + 14] = SURFACE_CODE.FLAMMABLE_PAPER;
    }
    const env: LevelEnvironmentData = { surfaces, sprinklers: [], forkliftSpecs: [] };

    const engine = new FireEngine(maze, blueprint, new Rng(5050), { environment: env });

    // Normal tile (8, 8) vs FLAMMABLE_PAPER tile (10, 8): 2.0s vs 2.0 * 0.45 = 0.9s.
    engine.igniteTile(8, 8, FIRE_STATE.SMOLDER);
    engine.igniteTile(10, 8, FIRE_STATE.SMOLDER);

    engine.update(0.85);
    expect(engine.getTileState(8, 8)).toBe(FIRE_STATE.SMOLDER);
    expect(engine.getTileState(10, 8)).toBe(FIRE_STATE.SMOLDER);

    engine.update(0.1);
    expect(engine.getTileState(10, 8)).toBe(FIRE_STATE.FLAME);
    expect(engine.getTileState(8, 8)).toBe(FIRE_STATE.SMOLDER);

    // Measure cross-shelf spark rate from FLAMMABLE_PAPER tiles across col 15 shelf.
    for (let r = 4; r <= 11; r += 1) {
      engine.igniteTile(14, r, FIRE_STATE.FLAME);
    }
    engine.update(engine.getSpreadTickSec());
    let ignitedFarCount = 0;
    for (let r = 4; r <= 11; r += 1) {
      if (engine.getTileState(16, r) !== FIRE_STATE.CLEAR) {
        ignitedFarCount += 1;
      }
    }
    // With 0.65 chance across 8 rows, expected ~5.2 (far above base shelfSparkChance 0.04 -> ~0.32).
    expect(ignitedFarCount).toBeGreaterThanOrEqual(3);
  });

  it('slows Level 6 ICE tiles to 2.4x smolder duration before transitioning to FLAME', () => {
    const blueprint: LevelBlueprint = {
      ...getLevelBlueprint(6),
      cols: 20,
      rows: 14,
      smolderDurationSec: 1.5,
      baseFireTickSec: 2.0,
    };
    const maze = createOpenMaze(20, 14, {
      spawn: { col: 10, row: 7 },
      cake: { col: 16, row: 7 },
    });
    const surfaces = new Uint8Array(20 * 14);
    surfaces[8 * 20 + 12] = SURFACE_CODE.ICE;
    const env: LevelEnvironmentData = { surfaces, sprinklers: [], forkliftSpecs: [] };

    const engine = new FireEngine(maze, blueprint, new Rng(6060), { environment: env });

    engine.igniteTile(9, 8, FIRE_STATE.SMOLDER);
    engine.igniteTile(12, 8, FIRE_STATE.SMOLDER);

    // Normal tile ignites at 1.5s; ICE tile needs 1.5 * 2.4 = 3.6s.
    engine.update(1.5);
    expect(engine.getTileState(9, 8)).toBe(FIRE_STATE.FLAME);
    expect(engine.getTileState(12, 8)).toBe(FIRE_STATE.SMOLDER);

    engine.update(2.0);
    expect(engine.getTileState(12, 8)).toBe(FIRE_STATE.SMOLDER);

    engine.update(0.15);
    expect(engine.getTileState(12, 8)).toBe(FIRE_STATE.FLAME);
  });

  it('cycles Level 7 sprinklers 5.0s wet -> 8.0s dry, protects 3x3 puddles while active, and allows reclaim when dry', () => {
    const blueprint: LevelBlueprint = {
      ...getLevelBlueprint(7),
      cols: 20,
      rows: 16,
      smolderDurationSec: 0.8,
      baseFireTickSec: 0.7,
    };
    const maze = createOpenMaze(20, 16, {
      spawn: { col: 3, row: 8 },
      cake: { col: 10, row: 8 },
      shortestPathLength: 20,
    });
    const surfaces = new Uint8Array(20 * 16);
    surfaces[8 * 20 + 6] = SURFACE_CODE.SPRINKLER;
    surfaces[8 * 20 + 14] = SURFACE_CODE.SPRINKLER;
    const env: LevelEnvironmentData = {
      surfaces,
      sprinklers: [
        { col: 6, row: 8, phaseOffsetSec: 0 },
        { col: 14, row: 8, phaseOffsetSec: 5.0 },
      ],
      forkliftSpecs: [],
    };

    const engine = new FireEngine(maze, blueprint, new Rng(7070), { environment: env });

    // At t = 0: head 0 (offset 0) is active (0 < 5.0); head 1 (offset 5.0) is dry.
    expect(engine.getActiveSprinklerHeads()).toEqual([{ col: 6, row: 8, phaseOffsetSec: 0 }]);
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        expect(engine.getTileState(6 + dc, 8 + dr)).toBe(FIRE_STATE.WET);
      }
    }
    expect(engine.igniteTile(6, 8, FIRE_STATE.FLAME)).toBe(false);

    // Advance 4.9s: head 0 still active, head 1 still dry (9.9 in [5, 13)).
    engine.update(4.9);
    expect(engine.getActiveSprinklerHeads()).toEqual([{ col: 6, row: 8, phaseOffsetSec: 0 }]);
    expect(engine.getTileState(6, 8)).toBe(FIRE_STATE.WET);

    // Cross t = 5.0s: head 0 becomes dry (3x3 clears), head 1 has cyclePos 10.0 (still dry).
    engine.update(0.15);
    expect(engine.getActiveSprinklerHeads()).toEqual([]);
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        expect(engine.getTileState(6 + dc, 8 + dr)).not.toBe(FIRE_STATE.WET);
      }
    }

    // Now fire can ignite head 0's dried footprint.
    expect(engine.igniteTile(6, 8, FIRE_STATE.FLAME)).toBe(true);
    expect(engine.getTileState(6, 8)).toBe(FIRE_STATE.FLAME);

    // Advance 8.0s (to t = 13.05s): head 0 cycles back on and extinguishes the flame in its 3x3!
    engine.update(8.0);
    expect(engine.getActiveSprinklerHeads()).toContainEqual({ col: 6, row: 8, phaseOffsetSec: 0 });
    expect(engine.getTileState(6, 8)).toBe(FIRE_STATE.WET);
    expect(engine.isTileLethal(6, 8)).toBe(false);
  });
});
