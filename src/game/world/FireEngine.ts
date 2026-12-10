import type { Rng } from '../../util/Rng.ts';
import {
  FIRE_CODE,
  FIRE_PATTERN,
  FIRE_STATE,
  TILE_CODE,
  fireCodeToState,
  type FireCode,
  type FireState,
  type LevelBlueprint,
  type MazeData,
} from './types.ts';

export interface FireEngineOptions {
  readonly nofire?: boolean;
}

export interface FlameDistanceResult {
  readonly minTileDistance: number;
  readonly urgency: number;
}

export interface FireCounts {
  readonly smolderCount: number;
  readonly flameCount: number;
  readonly wetCount: number;
}

const DEFAULT_SMOLDER_DURATION_SEC = 2.0;
const MIN_SPREAD_TICK_SEC = 0.55;
const MAX_SPREAD_TICK_SEC = 2.2;
const URGENCY_MAX_DISTANCE_TILES = 14;
const SMOLDER_EPSILON = 1e-4;

const CARDINAL_DELTAS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function computeSpreadTickSec(maze: MazeData, blueprint: LevelBlueprint): number {
  const base = Number.isFinite(blueprint.baseFireTickSec) ? blueprint.baseFireTickSec : 1.35;
  const targetClearSec = Math.max(
    10,
    Number.isFinite(blueprint.targetClearSec) ? blueprint.targetClearSec : 60,
  );
  const fallbackPath = Math.max(8, Math.round((maze.cols + maze.rows) * 0.5));
  const pathLength =
    Number.isFinite(maze.shortestPathLength) && maze.shortestPathLength > 0
      ? maze.shortestPathLength
      : fallbackPath;
  const expectedPath = Math.max(8, targetClearSec * 0.65);
  const pathScale = clamp(pathLength / expectedPath, 0.75, 1.35);
  return clamp(base * pathScale, MIN_SPREAD_TICK_SEC, MAX_SPREAD_TICK_SEC);
}

/**
 * Deterministic grid-based fire simulation backed by typed arrays and a dirty-tile set.
 * Zero Phaser runtime dependencies so it can be unit-tested directly in Node/Vitest.
 */
export class FireEngine {
  readonly cols: number;
  readonly rows: number;

  private readonly maze: MazeData;
  private readonly blueprint: LevelBlueprint;
  private readonly rng: Rng;
  private readonly states: Uint8Array;
  private readonly smolderTimers: Float32Array;
  private readonly dirtyTiles: Set<number>;
  private readonly smolderDurationSec: number;
  private readonly spreadTickSec: number;
  private readonly shelfSparkChance: number;

  private nofire: boolean;
  private spreadAccumulatorSec: number;
  private smolderCount: number;
  private flameCount: number;
  private wetCount: number;
  private ringTickCounter: number;
  private currentRingDepth: number;

  constructor(maze: MazeData, blueprint: LevelBlueprint, rng: Rng, options?: FireEngineOptions) {
    this.maze = maze;
    this.blueprint = blueprint;
    this.rng = rng;
    this.cols = maze.cols;
    this.rows = maze.rows;

    const totalTiles = this.cols * this.rows;
    this.states = new Uint8Array(totalTiles);
    this.smolderTimers = new Float32Array(totalTiles);
    this.dirtyTiles = new Set<number>();

    this.smolderDurationSec =
      Number.isFinite(blueprint.smolderDurationSec) && blueprint.smolderDurationSec > 0
        ? blueprint.smolderDurationSec
        : DEFAULT_SMOLDER_DURATION_SEC;
    this.spreadTickSec = computeSpreadTickSec(maze, blueprint);
    const crossRate = Number.isFinite(blueprint.crossAisleRate) ? blueprint.crossAisleRate : 0.3;
    this.shelfSparkChance = clamp(crossRate * 0.25, 0.04, 0.2);

    this.nofire = options?.nofire ?? false;
    this.spreadAccumulatorSec = 0;
    this.smolderCount = 0;
    this.flameCount = 0;
    this.wetCount = 0;
    this.ringTickCounter = 0;
    this.currentRingDepth = 2;

    if (!this.nofire) {
      this.seedInitialFronts();
    }
  }

  /** Advance smolder timers and fire spread ticks by `dtSec` seconds. */
  update(dtSec: number): void {
    if (this.nofire || !Number.isFinite(dtSec) || dtSec <= 0) {
      return;
    }

    let remaining = dtSec;
    while (remaining > 1e-9) {
      const timeToNextSpread = Math.max(1e-6, this.spreadTickSec - this.spreadAccumulatorSec);
      const step = Math.min(remaining, timeToNextSpread);

      this.advanceSmolderTimers(step);
      this.spreadAccumulatorSec += step;

      if (this.spreadAccumulatorSec >= this.spreadTickSec - 1e-7) {
        this.spreadAccumulatorSec = 0;
        this.performSpreadTick();
      }

      remaining -= step;
    }
  }

  getTileState(col: number, row: number): FireState {
    return fireCodeToState(this.getTileCode(col, row));
  }

  getTileCode(col: number, row: number): FireCode {
    if (!this.isInBounds(col, row)) {
      return FIRE_CODE.CLEAR;
    }
    const code = this.states[row * this.cols + col];
    switch (code) {
      case FIRE_CODE.SMOLDER:
        return FIRE_CODE.SMOLDER;
      case FIRE_CODE.FLAME:
        return FIRE_CODE.FLAME;
      case FIRE_CODE.WET:
        return FIRE_CODE.WET;
      case FIRE_CODE.CLEAR:
      default:
        return FIRE_CODE.CLEAR;
    }
  }

  /**
   * Ignite a walkable, non-wet tile into `'smolder'` (default) or `'flame'`.
   * Returns true if the tile state changed.
   */
  igniteTile(col: number, row: number, targetState: 'smolder' | 'flame' = FIRE_STATE.SMOLDER): boolean {
    if (!this.isWalkable(col, row)) {
      return false;
    }
    const idx = row * this.cols + col;
    const current = this.states[idx];
    if (current === FIRE_CODE.WET) {
      return false;
    }

    if (targetState === FIRE_STATE.FLAME) {
      if (current === FIRE_CODE.FLAME) {
        return false;
      }
      this.transitionTile(idx, FIRE_CODE.FLAME);
      return true;
    }

    if (current === FIRE_CODE.SMOLDER || current === FIRE_CODE.FLAME) {
      return false;
    }
    this.transitionTile(idx, FIRE_CODE.SMOLDER);
    return true;
  }

  /** Mark a walkable tile as wet so it resists ignition and fire spread. */
  setWet(col: number, row: number): boolean {
    if (!this.isWalkable(col, row)) {
      return false;
    }
    const idx = row * this.cols + col;
    if (this.states[idx] === FIRE_CODE.WET) {
      return false;
    }
    this.transitionTile(idx, FIRE_CODE.WET);
    return true;
  }

  /** True ONLY when the tile is in active FLAME state. */
  isTileLethal(col: number, row: number): boolean {
    if (!this.isInBounds(col, row)) {
      return false;
    }
    return this.states[row * this.cols + col] === FIRE_CODE.FLAME;
  }

  /** True when the objective cake tile has reached active FLAME. */
  isCakeConsumed(): boolean {
    return this.isTileLethal(this.maze.cake.col, this.maze.cake.row);
  }

  /**
   * Computes minimum Manhattan tile distance from `(col, row)` to any active FLAME tile
   * and normalized urgency in `[0, 1]`.
   */
  getMinFlameDistance(col: number, row: number): FlameDistanceResult {
    if (this.flameCount === 0) {
      return { minTileDistance: Infinity, urgency: 0 };
    }

    let minDist = Infinity;
    for (let r = 0; r < this.rows; r += 1) {
      const rowOffset = r * this.cols;
      const dr = Math.abs(r - row);
      if (dr >= minDist) {
        continue;
      }
      for (let c = 0; c < this.cols; c += 1) {
        if (this.states[rowOffset + c] !== FIRE_CODE.FLAME) {
          continue;
        }
        const dist = dr + Math.abs(c - col);
        if (dist < minDist) {
          minDist = dist;
          if (minDist === 0) {
            return { minTileDistance: 0, urgency: 1 };
          }
        }
      }
    }

    if (!Number.isFinite(minDist)) {
      return { minTileDistance: Infinity, urgency: 0 };
    }

    if (minDist <= 1) {
      return { minTileDistance: minDist, urgency: 1 };
    }
    if (minDist >= URGENCY_MAX_DISTANCE_TILES) {
      return { minTileDistance: minDist, urgency: 0 };
    }

    const urgency = (URGENCY_MAX_DISTANCE_TILES - minDist) / (URGENCY_MAX_DISTANCE_TILES - 1);
    return { minTileDistance: minDist, urgency };
  }

  getCounts(): FireCounts {
    return {
      smolderCount: this.smolderCount,
      flameCount: this.flameCount,
      wetCount: this.wetCount,
    };
  }

  getSpreadTickSec(): number {
    return this.spreadTickSec;
  }

  /** Direct read access to internal fire state codes (`Uint8Array` of length `cols * rows`). */
  getFireCodes(): Uint8Array {
    return this.states;
  }

  /** Non-consuming snapshot of tile indices (`row * cols + col`) modified since last consume. */
  getDirtyTiles(): readonly number[] {
    return Array.from(this.dirtyTiles);
  }

  /** Returns changed tile indices (`row * cols + col`) and clears the internal dirty set. */
  consumeDirtyTiles(): number[] {
    const dirty = Array.from(this.dirtyTiles);
    this.dirtyTiles.clear();
    return dirty;
  }

  /** Reset fire state to frame 0, preserving or updating `nofire`. */
  reset(options?: FireEngineOptions): void {
    if (options?.nofire !== undefined) {
      this.nofire = options.nofire;
    }

    const total = this.states.length;
    for (let i = 0; i < total; i += 1) {
      if (this.states[i] !== FIRE_CODE.CLEAR) {
        this.dirtyTiles.add(i);
      }
      this.states[i] = FIRE_CODE.CLEAR;
      this.smolderTimers[i] = 0;
    }

    this.spreadAccumulatorSec = 0;
    this.smolderCount = 0;
    this.flameCount = 0;
    this.wetCount = 0;
    this.ringTickCounter = 0;
    this.currentRingDepth = 2;

    if (!this.nofire) {
      this.seedInitialFronts();
    }
  }

  private isInBounds(col: number, row: number): boolean {
    return (
      Number.isInteger(col) &&
      Number.isInteger(row) &&
      col >= 0 &&
      col < this.cols &&
      row >= 0 &&
      row < this.rows
    );
  }

  private isWalkable(col: number, row: number): boolean {
    if (!this.isInBounds(col, row)) {
      return false;
    }
    if (this.maze.isSolid(col, row)) {
      return false;
    }
    const tile = this.maze.tiles[row * this.cols + col];
    return tile !== TILE_CODE.WALL && tile !== TILE_CODE.SHELF;
  }

  private isInitialSafeZoneBlocked(col: number, row: number): boolean {
    const distSpawn = Math.abs(col - this.maze.spawn.col) + Math.abs(row - this.maze.spawn.row);
    if (distSpawn < 4) {
      return true;
    }
    const distCake = Math.abs(col - this.maze.cake.col) + Math.abs(row - this.maze.cake.row);
    return distCake < 3;
  }

  private trySeedTile(col: number, row: number, targetState: 'smolder' | 'flame'): boolean {
    if (this.isInitialSafeZoneBlocked(col, row)) {
      return false;
    }
    return this.igniteTile(col, row, targetState);
  }

  private transitionTile(idx: number, nextCode: FireCode): void {
    const prevCode = this.states[idx];
    if (prevCode === nextCode) {
      return;
    }

    if (prevCode === FIRE_CODE.SMOLDER) {
      this.smolderCount -= 1;
    } else if (prevCode === FIRE_CODE.FLAME) {
      this.flameCount -= 1;
    } else if (prevCode === FIRE_CODE.WET) {
      this.wetCount -= 1;
    }

    this.states[idx] = nextCode;
    if (nextCode === FIRE_CODE.SMOLDER) {
      this.smolderTimers[idx] = this.smolderDurationSec;
      this.smolderCount += 1;
    } else if (nextCode === FIRE_CODE.FLAME) {
      this.smolderTimers[idx] = 0;
      this.flameCount += 1;
    } else if (nextCode === FIRE_CODE.WET) {
      this.smolderTimers[idx] = 0;
      this.wetCount += 1;
    } else {
      this.smolderTimers[idx] = 0;
    }

    this.dirtyTiles.add(idx);
  }

  private advanceSmolderTimers(dtSec: number): void {
    if (this.smolderCount === 0) {
      return;
    }
    const total = this.states.length;
    for (let i = 0; i < total; i += 1) {
      if (this.states[i] !== FIRE_CODE.SMOLDER) {
        continue;
      }
      const remaining = this.smolderTimers[i] - dtSec;
      if (remaining <= SMOLDER_EPSILON) {
        this.transitionTile(i, FIRE_CODE.FLAME);
      } else {
        this.smolderTimers[i] = remaining;
      }
    }
  }

  private performSpreadTick(): void {
    const flameIndices: number[] = [];
    const total = this.states.length;
    for (let i = 0; i < total; i += 1) {
      if (this.states[i] === FIRE_CODE.FLAME) {
        flameIndices.push(i);
      }
    }

    for (let k = 0; k < flameIndices.length; k += 1) {
      const idx = flameIndices[k];
      const col = idx % this.cols;
      const row = Math.floor(idx / this.cols);

      for (let d = 0; d < CARDINAL_DELTAS.length; d += 1) {
        const [dx, dy] = CARDINAL_DELTAS[d];
        const nc = col + dx;
        const nr = row + dy;
        if (!this.isInBounds(nc, nr)) {
          continue;
        }

        if (this.isWalkable(nc, nr)) {
          this.igniteTile(nc, nr, FIRE_STATE.SMOLDER);
          continue;
        }

        // Controlled cross-aisle spark across a 1-tile SHELF (never across WALL).
        const neighborTile = this.maze.tiles[nr * this.cols + nc];
        if (neighborTile === TILE_CODE.SHELF) {
          const farCol = nc + dx;
          const farRow = nr + dy;
          if (
            this.isWalkable(farCol, farRow) &&
            this.states[farRow * this.cols + farCol] === FIRE_CODE.CLEAR &&
            this.rng.chance(this.shelfSparkChance)
          ) {
            this.igniteTile(farCol, farRow, FIRE_STATE.SMOLDER);
          }
        }
      }
    }

    if (this.blueprint.firePattern === FIRE_PATTERN.SHRINKING_RING) {
      this.advanceShrinkingRingWave();
    }
  }

  private getRingDepth(col: number, row: number): number {
    return Math.min(col, this.cols - 1 - col, row, this.rows - 1 - row);
  }

  private advanceShrinkingRingWave(): void {
    const maxRingDepth = Math.floor(Math.min(this.cols, this.rows) / 2);
    if (this.currentRingDepth >= maxRingDepth) {
      return;
    }

    const totalTicksEstimate = Math.max(10, Math.round(this.blueprint.targetClearSec / this.spreadTickSec));
    const ticksPerRing = Math.max(2, Math.floor(totalTicksEstimate / Math.max(1, maxRingDepth - 2)));

    this.ringTickCounter += 1;
    if (this.ringTickCounter < ticksPerRing) {
      return;
    }
    this.ringTickCounter = 0;
    this.currentRingDepth += 1;

    const targetDepth = this.currentRingDepth;
    for (let r = 0; r < this.rows; r += 1) {
      for (let c = 0; c < this.cols; c += 1) {
        if (this.getRingDepth(c, r) === targetDepth) {
          this.igniteTile(c, r, FIRE_STATE.SMOLDER);
        }
      }
    }
  }

  private seedInitialFronts(): void {
    switch (this.blueprint.firePattern) {
      case FIRE_PATTERN.WEST_WALL:
        this.seedWestWall();
        break;
      case FIRE_PATTERN.DUAL_CORNER:
        this.seedDualCorner();
        break;
      case FIRE_PATTERN.NORTH_SPARKS:
        this.seedNorthSparks();
        break;
      case FIRE_PATTERN.EAST_WEST_PINCER:
        this.seedEastWestPincer();
        break;
      case FIRE_PATTERN.THREE_SIDED:
        this.seedThreeSided();
        break;
      case FIRE_PATTERN.GREASE_WAVE:
        this.seedGreaseWave();
        break;
      case FIRE_PATTERN.SHRINKING_RING:
        this.seedShrinkingRing();
        break;
    }
  }

  private seedWestWall(): void {
    let seeded = 0;
    const maxCol = Math.min(2, this.cols - 1);
    for (let r = 0; r < this.rows; r += 1) {
      for (let c = 0; c <= maxCol; c += 1) {
        const state = c <= 1 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER;
        if (this.trySeedTile(c, r, state)) {
          seeded += 1;
        }
      }
    }
    if (seeded === 0) {
      this.seedFallbackNearestEdge('west');
    }
  }

  private seedDualCorner(): void {
    const cornerSpanC = Math.max(3, Math.floor(this.cols * 0.14));
    const cornerSpanR = Math.max(3, Math.floor(this.rows * 0.14));

    let nwSeeded = 0;
    for (let r = 0; r <= Math.min(this.rows - 1, cornerSpanR); r += 1) {
      for (let c = 0; c <= Math.min(this.cols - 1, cornerSpanC); c += 1) {
        const cornerDist = c + r;
        if (cornerDist > cornerSpanC + 1) {
          continue;
        }
        const state = cornerDist <= 3 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER;
        if (this.trySeedTile(c, r, state)) {
          nwSeeded += 1;
        }
      }
    }

    let seSeeded = 0;
    const minSeC = Math.max(0, this.cols - 1 - cornerSpanC);
    const minSeR = Math.max(0, this.rows - 1 - cornerSpanR);
    for (let r = minSeR; r < this.rows; r += 1) {
      for (let c = minSeC; c < this.cols; c += 1) {
        const cornerDist = this.cols - 1 - c + (this.rows - 1 - r);
        if (cornerDist > cornerSpanC + 1) {
          continue;
        }
        const state = cornerDist <= 3 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER;
        if (this.trySeedTile(c, r, state)) {
          seSeeded += 1;
        }
      }
    }

    if (nwSeeded === 0) {
      this.seedFallbackCorner('nw');
    }
    if (seSeeded === 0) {
      this.seedFallbackCorner('se');
    }
  }

  private seedNorthSparks(): void {
    const maxRow = Math.min(2, this.rows - 1);
    for (let r = 0; r <= maxRow; r += 1) {
      for (let c = 0; c < this.cols; c += 1) {
        const state = r <= 1 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER;
        this.trySeedTile(c, r, state);
      }
    }

    // Add small spark pockets ahead of the northern front.
    const sparkCandidates: number[] = [];
    const maxSparkRow = Math.min(this.rows - 1, Math.max(4, Math.floor(this.rows * 0.45)));
    for (let r = maxRow + 1; r <= maxSparkRow; r += 1) {
      for (let c = 1; c < this.cols - 1; c += 1) {
        if (this.isWalkable(c, r) && !this.isInitialSafeZoneBlocked(c, r)) {
          sparkCandidates.push(r * this.cols + c);
        }
      }
    }

    const pocketCount = Math.min(sparkCandidates.length, Math.max(2, Math.floor(this.cols / 12)));
    const shuffled = this.rng.shuffle(sparkCandidates);
    for (let i = 0; i < pocketCount; i += 1) {
      const idx = shuffled[i];
      const c = idx % this.cols;
      const r = Math.floor(idx / this.cols);
      this.trySeedTile(c, r, FIRE_STATE.SMOLDER);
    }
  }

  private seedEastWestPincer(): void {
    const westMax = Math.min(2, this.cols - 1);
    const eastMin = Math.max(0, this.cols - 3);
    for (let r = 0; r < this.rows; r += 1) {
      for (let c = 0; c <= westMax; c += 1) {
        this.trySeedTile(c, r, c <= 1 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER);
      }
      for (let c = eastMin; c < this.cols; c += 1) {
        this.trySeedTile(c, r, c >= this.cols - 2 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER);
      }
    }
  }

  private seedThreeSided(): void {
    const westMax = Math.min(2, this.cols - 1);
    const northMax = Math.min(2, this.rows - 1);
    const southMin = Math.max(0, this.rows - 3);

    for (let r = 0; r < this.rows; r += 1) {
      for (let c = 0; c < this.cols; c += 1) {
        const isWest = c <= westMax;
        const isNorth = r <= northMax;
        const isSouth = r >= southMin;
        if (!isWest && !isNorth && !isSouth) {
          continue;
        }
        const isOuterRim = c <= 1 || r <= 1 || r >= this.rows - 2;
        this.trySeedTile(c, r, isOuterRim ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER);
      }
    }
  }

  private seedGreaseWave(): void {
    const nwColMax = Math.min(this.cols - 1, Math.max(3, Math.floor(this.cols * 0.28)));
    const nwRowMax = Math.min(this.rows - 1, Math.max(3, Math.floor(this.rows * 0.28)));

    for (let r = 0; r < this.rows; r += 1) {
      for (let c = 0; c <= Math.min(2, this.cols - 1); c += 1) {
        this.trySeedTile(c, r, c <= 1 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER);
      }
    }

    for (let r = 0; r <= Math.min(2, this.rows - 1); r += 1) {
      for (let c = 0; c <= nwColMax; c += 1) {
        this.trySeedTile(c, r, r <= 1 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER);
      }
    }

    // Forward grease splash pockets in the NW quadrant.
    const candidates: number[] = [];
    for (let r = 3; r <= nwRowMax; r += 1) {
      for (let c = 3; c <= nwColMax; c += 1) {
        if (this.isWalkable(c, r) && !this.isInitialSafeZoneBlocked(c, r)) {
          candidates.push(r * this.cols + c);
        }
      }
    }
    const splashCount = Math.min(candidates.length, 4);
    const shuffled = this.rng.shuffle(candidates);
    for (let i = 0; i < splashCount; i += 1) {
      const idx = shuffled[i];
      const c = idx % this.cols;
      const r = Math.floor(idx / this.cols);
      this.trySeedTile(c, r, this.rng.chance(0.4) ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER);
    }
  }

  private seedShrinkingRing(): void {
    for (let r = 0; r < this.rows; r += 1) {
      for (let c = 0; c < this.cols; c += 1) {
        const depth = this.getRingDepth(c, r);
        if (depth > 2) {
          continue;
        }
        const state = depth <= 1 ? FIRE_STATE.FLAME : FIRE_STATE.SMOLDER;
        this.trySeedTile(c, r, state);
      }
    }
  }

  private seedFallbackNearestEdge(edge: 'west'): void {
    if (edge === 'west') {
      for (let c = 0; c < this.cols; c += 1) {
        let seededInCol = false;
        for (let r = 0; r < this.rows; r += 1) {
          if (this.trySeedTile(c, r, FIRE_STATE.SMOLDER)) {
            seededInCol = true;
          }
        }
        if (seededInCol) {
          return;
        }
      }
    }
  }

  private seedFallbackCorner(corner: 'nw' | 'se'): void {
    let bestCol = -1;
    let bestRow = -1;
    let bestScore = Infinity;

    for (let r = 0; r < this.rows; r += 1) {
      for (let c = 0; c < this.cols; c += 1) {
        if (!this.isWalkable(c, r) || this.isInitialSafeZoneBlocked(c, r)) {
          continue;
        }
        const score = corner === 'nw' ? c + r : this.cols - 1 - c + (this.rows - 1 - r);
        if (score < bestScore) {
          bestScore = score;
          bestCol = c;
          bestRow = r;
        }
      }
    }

    if (bestCol >= 0 && bestRow >= 0) {
      this.trySeedTile(bestCol, bestRow, FIRE_STATE.SMOLDER);
    }
  }
}
