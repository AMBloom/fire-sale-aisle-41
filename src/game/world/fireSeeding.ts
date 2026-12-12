import type { Rng } from '../../util/Rng.ts';
import {
  FIRE_CODE,
  FIRE_PATTERN,
  FIRE_STATE,
  TILE_CODE,
  type GridCoord,
  type LevelBlueprint,
  type MazeData,
} from './types.ts';

/** One successful ignition, in the order the seeding performed it. */
export interface FireSeed {
  /** Tile index, `row * cols + col`. */
  readonly idx: number;
  readonly state: typeof FIRE_STATE.SMOLDER | typeof FIRE_STATE.FLAME;
}

/** Tiles near these points are never seeded, so the player and the cake start with some room. */
export interface SeedingSafeZone {
  readonly spawn: GridCoord;
  /** Omit to seed as if no cake had been placed yet (cake placement asks where fire starts). */
  readonly cake?: GridCoord;
}

const SPAWN_SAFE_RADIUS = 4;
const CAKE_SAFE_RADIUS = 3;

/**
 * Where a level's fire starts: the ordered ignitions `FireEngine` replays at frame 0.
 *
 * Pure: reads the maze and blueprint, draws from `rng` (the same calls in the same order as the
 * engine always has), and writes nothing outside itself. Ignition follows the engine's rules on a
 * fresh grid: only walkable tiles, flame may upgrade smolder, nothing re-ignites to the same state.
 */
export function seedInitialFires(
  maze: MazeData,
  blueprint: LevelBlueprint,
  rng: Rng,
  safeZone: SeedingSafeZone = { spawn: maze.spawn, cake: maze.cake },
): FireSeed[] {
  const { cols, rows } = maze;
  const states = new Uint8Array(cols * rows);
  const seeds: FireSeed[] = [];

  const isWalkable = (col: number, row: number): boolean => {
    if (
      !Number.isInteger(col) ||
      !Number.isInteger(row) ||
      col < 0 ||
      col >= cols ||
      row < 0 ||
      row >= rows
    ) {
      return false;
    }
    if (maze.isSolid(col, row)) {
      return false;
    }
    const tile = maze.tiles[row * cols + col];
    return tile !== TILE_CODE.WALL && tile !== TILE_CODE.SHELF;
  };

  const isSafeZoneBlocked = (col: number, row: number): boolean => {
    const { spawn, cake } = safeZone;
    if (Math.abs(col - spawn.col) + Math.abs(row - spawn.row) < SPAWN_SAFE_RADIUS) {
      return true;
    }
    return cake !== undefined && Math.abs(col - cake.col) + Math.abs(row - cake.row) < CAKE_SAFE_RADIUS;
  };

  /** Mirrors FireEngine.igniteTile on a grid that has no wet tiles yet. */
  const ignite = (col: number, row: number, state: FireSeed['state']): boolean => {
    if (!isWalkable(col, row)) {
      return false;
    }
    const idx = row * cols + col;
    const current = states[idx];
    if (state === FIRE_STATE.FLAME) {
      if (current === FIRE_CODE.FLAME) {
        return false;
      }
      states[idx] = FIRE_CODE.FLAME;
    } else {
      if (current === FIRE_CODE.SMOLDER || current === FIRE_CODE.FLAME) {
        return false;
      }
      states[idx] = FIRE_CODE.SMOLDER;
    }
    seeds.push({ idx, state });
    return true;
  };

  const trySeed = (col: number, row: number, state: FireSeed['state']): boolean =>
    !isSafeZoneBlocked(col, row) && ignite(col, row, state);

  const fallbackNearestWestColumn = (): void => {
    for (let c = 0; c < cols; c += 1) {
      let seededInCol = false;
      for (let r = 0; r < rows; r += 1) {
        if (trySeed(c, r, FIRE_STATE.SMOLDER)) {
          seededInCol = true;
        }
      }
      if (seededInCol) {
        return;
      }
    }
  };

  const fallbackCorner = (corner: 'nw' | 'se'): void => {
    let bestCol = -1;
    let bestRow = -1;
    let bestScore = Infinity;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (!isWalkable(c, r) || isSafeZoneBlocked(c, r)) {
          continue;
        }
        const score = corner === 'nw' ? c + r : cols - 1 - c + (rows - 1 - r);
        if (score < bestScore) {
          bestScore = score;
          bestCol = c;
          bestRow = r;
        }
      }
    }
    if (bestCol >= 0 && bestRow >= 0) {
      trySeed(bestCol, bestRow, FIRE_STATE.SMOLDER);
    }
  };

  /** Seeds `count` smolder (or random) pockets from shuffled walkable candidates. */
  const seedPockets = (candidates: number[], count: number, pickState: () => FireSeed['state']): void => {
    const shuffled = rng.shuffle(candidates);
    for (let i = 0; i < count; i += 1) {
      const idx = shuffled[i];
      trySeed(idx % cols, Math.floor(idx / cols), pickState());
    }
  };

  switch (blueprint.firePattern) {
    case FIRE_PATTERN.WEST_WALL: {
      let seeded = 0;
      const maxCol = Math.min(2, cols - 1);
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c <= maxCol; c += 1) {
          if (trySeed(c, r, c <= 1 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER)) {
            seeded += 1;
          }
        }
      }
      if (seeded === 0) {
        fallbackNearestWestColumn();
      }
      break;
    }

    case FIRE_PATTERN.DUAL_CORNER: {
      const spanC = Math.max(3, Math.floor(cols * 0.14));
      const spanR = Math.max(3, Math.floor(rows * 0.14));

      let nwSeeded = 0;
      for (let r = 0; r <= Math.min(rows - 1, spanR); r += 1) {
        for (let c = 0; c <= Math.min(cols - 1, spanC); c += 1) {
          const cornerDist = c + r;
          if (cornerDist > spanC + 1) {
            continue;
          }
          if (trySeed(c, r, cornerDist <= 3 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER)) {
            nwSeeded += 1;
          }
        }
      }

      let seSeeded = 0;
      for (let r = Math.max(0, rows - 1 - spanR); r < rows; r += 1) {
        for (let c = Math.max(0, cols - 1 - spanC); c < cols; c += 1) {
          const cornerDist = cols - 1 - c + (rows - 1 - r);
          if (cornerDist > spanC + 1) {
            continue;
          }
          if (trySeed(c, r, cornerDist <= 3 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER)) {
            seSeeded += 1;
          }
        }
      }

      if (nwSeeded === 0) {
        fallbackCorner('nw');
      }
      if (seSeeded === 0) {
        fallbackCorner('se');
      }
      break;
    }

    case FIRE_PATTERN.NORTH_SPARKS: {
      const maxRow = Math.min(2, rows - 1);
      for (let r = 0; r <= maxRow; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          trySeed(c, r, r <= 1 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER);
        }
      }
      // Small spark pockets ahead of the northern front.
      const candidates: number[] = [];
      const maxSparkRow = Math.min(rows - 1, Math.max(4, Math.floor(rows * 0.45)));
      for (let r = maxRow + 1; r <= maxSparkRow; r += 1) {
        for (let c = 1; c < cols - 1; c += 1) {
          if (isWalkable(c, r) && !isSafeZoneBlocked(c, r)) {
            candidates.push(r * cols + c);
          }
        }
      }
      const pocketCount = Math.min(candidates.length, Math.max(2, Math.floor(cols / 12)));
      seedPockets(candidates, pocketCount, () => FIRE_STATE.SMOLDER);
      break;
    }

    case FIRE_PATTERN.EAST_WEST_PINCER: {
      const westMax = Math.min(2, cols - 1);
      const eastMin = Math.max(0, cols - 3);
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c <= westMax; c += 1) {
          trySeed(c, r, c <= 1 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER);
        }
        for (let c = eastMin; c < cols; c += 1) {
          trySeed(c, r, c >= cols - 2 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER);
        }
      }
      break;
    }

    case FIRE_PATTERN.THREE_SIDED: {
      const westMax = Math.min(2, cols - 1);
      const northMax = Math.min(2, rows - 1);
      const southMin = Math.max(0, rows - 3);
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          if (c > westMax && r > northMax && r < southMin) {
            continue;
          }
          const isOuterRim = c <= 1 || r <= 1 || r >= rows - 2;
          trySeed(c, r, isOuterRim ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER);
        }
      }
      break;
    }

    case FIRE_PATTERN.GREASE_WAVE: {
      const nwColMax = Math.min(cols - 1, Math.max(3, Math.floor(cols * 0.28)));
      const nwRowMax = Math.min(rows - 1, Math.max(3, Math.floor(rows * 0.28)));
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c <= Math.min(2, cols - 1); c += 1) {
          trySeed(c, r, c <= 1 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER);
        }
      }
      for (let r = 0; r <= Math.min(2, rows - 1); r += 1) {
        for (let c = 0; c <= nwColMax; c += 1) {
          trySeed(c, r, r <= 1 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER);
        }
      }
      // Forward grease splash pockets in the NW quadrant.
      const candidates: number[] = [];
      for (let r = 3; r <= nwRowMax; r += 1) {
        for (let c = 3; c <= nwColMax; c += 1) {
          if (isWalkable(c, r) && !isSafeZoneBlocked(c, r)) {
            candidates.push(r * cols + c);
          }
        }
      }
      seedPockets(candidates, Math.min(candidates.length, 4), () =>
        rng.chance(0.4) ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER,
      );
      break;
    }

    case FIRE_PATTERN.SHRINKING_RING: {
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const depth = Math.min(c, cols - 1 - c, r, rows - 1 - r);
          if (depth <= 2) {
            trySeed(c, r, depth <= 1 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER);
          }
        }
      }
      break;
    }
  }

  return seeds;
}
