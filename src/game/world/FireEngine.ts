import type { Rng } from '../../util/Rng.ts';
import { clamp } from '../../util/math.ts';
import { seedInitialFires } from './fireSeeding.ts';
import {
  FIRE_CODE,
  FIRE_PATTERN,
  FIRE_STATE,
  SURFACE_CODE,
  TILE_CODE,
  fireCodeToState,
  type FireCode,
  type FireState,
  type LevelBlueprint,
  type LevelEnvironmentData,
  type MazeData,
  type SprinklerHead,
} from './types.ts';

export interface FireEngineOptions {
  readonly nofire?: boolean;
  readonly environment?: LevelEnvironmentData;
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
const SPRINKLER_ACTIVE_SEC = 5.0;
const SPRINKLER_DRY_SEC = 8.0;
const SPRINKLER_CYCLE_SEC = SPRINKLER_ACTIVE_SEC + SPRINKLER_DRY_SEC;
const SPRINKLER_PHASE_EPSILON = 1e-7;
const PAPER_SMOLDER_SCALE = 0.45;
const PAPER_SHELF_SPARK_CHANCE = 0.65;
const ICE_SMOLDER_SCALE = 2.4;
const NORTH_SPARK_INTERVAL_TICKS = 5;

const CARDINAL_DELTAS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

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

  private environment: LevelEnvironmentData | undefined;
  private nofire: boolean;
  private elapsedSec: number;
  private spreadAccumulatorSec: number;
  private spreadTickCount: number;
  private smolderCount: number;
  private flameCount: number;
  private wetCount: number;
  private ringTickCounter: number;
  private currentRingDepth: number;
  private sprinklerActive: boolean[];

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

    this.environment = options?.environment;
    this.nofire = options?.nofire ?? false;
    this.elapsedSec = 0;
    this.spreadAccumulatorSec = 0;
    this.spreadTickCount = 0;
    this.smolderCount = 0;
    this.flameCount = 0;
    this.wetCount = 0;
    this.ringTickCounter = 0;
    this.currentRingDepth = 2;
    this.sprinklerActive = new Array<boolean>(this.environment?.sprinklers.length ?? 0).fill(false);

    if (!this.nofire) {
      this.seedInitialFronts();
      this.updateSprinklers();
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

      this.elapsedSec += step;
      this.updateSprinklers();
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

  /** Clear a WET tile back to CLEAR so fire may reclaim it. */
  clearWet(col: number, row: number): boolean {
    if (!this.isInBounds(col, row)) {
      return false;
    }
    const idx = row * this.cols + col;
    if (this.states[idx] !== FIRE_CODE.WET) {
      return false;
    }
    this.transitionTile(idx, FIRE_CODE.CLEAR);
    return true;
  }

  /** Returns the currently active Level 7 sprinkler heads. */
  getActiveSprinklerHeads(): readonly SprinklerHead[] {
    if (!this.environment || this.environment.sprinklers.length === 0) {
      return [];
    }
    const active: SprinklerHead[] = [];
    for (let i = 0; i < this.environment.sprinklers.length; i += 1) {
      if (this.sprinklerActive[i]) {
        active.push(this.environment.sprinklers[i]);
      }
    }
    return active;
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

  /** Reset fire state to frame 0, preserving or updating `nofire` and `environment`. */
  reset(options?: FireEngineOptions): void {
    if (options?.nofire !== undefined) {
      this.nofire = options.nofire;
    }
    if (options?.environment !== undefined) {
      this.environment = options.environment;
    }

    const total = this.states.length;
    for (let i = 0; i < total; i += 1) {
      if (this.states[i] !== FIRE_CODE.CLEAR) {
        this.dirtyTiles.add(i);
      }
      this.states[i] = FIRE_CODE.CLEAR;
      this.smolderTimers[i] = 0;
    }

    this.elapsedSec = 0;
    this.spreadAccumulatorSec = 0;
    this.spreadTickCount = 0;
    this.smolderCount = 0;
    this.flameCount = 0;
    this.wetCount = 0;
    this.ringTickCounter = 0;
    this.currentRingDepth = 2;
    this.sprinklerActive = new Array<boolean>(this.environment?.sprinklers.length ?? 0).fill(false);

    if (!this.nofire) {
      this.seedInitialFronts();
      this.updateSprinklers();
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

  private getSurfaceCode(idx: number): number {
    return this.environment?.surfaces[idx] ?? SURFACE_CODE.NORMAL;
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
      const surface = this.getSurfaceCode(idx);
      let duration = this.smolderDurationSec;
      if (surface === SURFACE_CODE.FLAMMABLE_PAPER) {
        duration *= PAPER_SMOLDER_SCALE;
      } else if (surface === SURFACE_CODE.ICE) {
        duration *= ICE_SMOLDER_SCALE;
      }
      this.smolderTimers[idx] = duration;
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

  private updateSprinklers(): void {
    const sprinklers = this.environment?.sprinklers;
    if (!sprinklers || sprinklers.length === 0) {
      return;
    }

    const nextActive = new Array<boolean>(sprinklers.length);
    const coveredByActive = new Set<number>();

    for (let i = 0; i < sprinklers.length; i += 1) {
      const head = sprinklers[i];
      const raw = (this.elapsedSec + head.phaseOffsetSec + SPRINKLER_PHASE_EPSILON) % SPRINKLER_CYCLE_SEC;
      const cyclePos = raw < 0 ? raw + SPRINKLER_CYCLE_SEC : raw;
      const isNowActive = cyclePos < SPRINKLER_ACTIVE_SEC;
      nextActive[i] = isNowActive;

      if (isNowActive) {
        for (let dr = -1; dr <= 1; dr += 1) {
          for (let dc = -1; dc <= 1; dc += 1) {
            const c = head.col + dc;
            const r = head.row + dr;
            if (this.isWalkable(c, r)) {
              coveredByActive.add(r * this.cols + c);
            }
          }
        }
      }
    }

    // Dry tiles for sprinklers that transitioned from active -> dry and aren't covered by another active head.
    for (let i = 0; i < sprinklers.length; i += 1) {
      if (this.sprinklerActive[i] && !nextActive[i]) {
        const head = sprinklers[i];
        for (let dr = -1; dr <= 1; dr += 1) {
          for (let dc = -1; dc <= 1; dc += 1) {
            const c = head.col + dc;
            const r = head.row + dr;
            if (!this.isWalkable(c, r)) {
              continue;
            }
            if (!coveredByActive.has(r * this.cols + c)) {
              this.clearWet(c, r);
            }
          }
        }
      }
    }

    // Wet all walkable tiles in active sprinkler 3x3 footprints.
    for (const idx of coveredByActive) {
      const c = idx % this.cols;
      const r = (idx - c) / this.cols;
      this.setWet(c, r);
    }

    this.sprinklerActive = nextActive;
  }

  private performSpreadTick(): void {
    this.spreadTickCount += 1;

    const flameIndices: number[] = [];
    const total = this.states.length;
    let maxFlameRow = 2;
    for (let i = 0; i < total; i += 1) {
      if (this.states[i] === FIRE_CODE.FLAME) {
        flameIndices.push(i);
        const r = Math.floor(i / this.cols);
        if (r > maxFlameRow) {
          maxFlameRow = r;
        }
      }
    }

    for (let k = 0; k < flameIndices.length; k += 1) {
      const idx = flameIndices[k];
      const col = idx % this.cols;
      const row = Math.floor(idx / this.cols);
      const sparkChance =
        this.getSurfaceCode(idx) === SURFACE_CODE.FLAMMABLE_PAPER
          ? PAPER_SHELF_SPARK_CHANCE
          : this.shelfSparkChance;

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
            this.rng.chance(sparkChance)
          ) {
            this.igniteTile(farCol, farRow, FIRE_STATE.SMOLDER);
          }
        }
      }
    }

    if (
      this.blueprint.firePattern === FIRE_PATTERN.NORTH_SPARKS &&
      this.spreadTickCount % NORTH_SPARK_INTERVAL_TICKS === 0
    ) {
      this.spawnNorthSparkBurst(maxFlameRow);
    }

    if (this.blueprint.firePattern === FIRE_PATTERN.SHRINKING_RING) {
      this.advanceShrinkingRingWave();
    }
  }

  private spawnNorthSparkBurst(maxFlameRow: number): void {
    const minRow = Math.min(this.rows - 2, 3);
    const maxRow = Math.min(this.rows - 2, Math.max(minRow, Math.floor(this.rows * 0.72)));
    const protectSpawn = this.spreadTickCount <= 15;

    const frontCandidates: number[] = [];
    const fallbackCandidates: number[] = [];
    const bandMin = Math.max(minRow, maxFlameRow - 1);
    const bandMax = Math.min(maxRow, maxFlameRow + 6);

    for (let r = minRow; r <= maxRow; r += 1) {
      for (let c = 1; c < this.cols - 1; c += 1) {
        if (!this.isWalkable(c, r)) {
          continue;
        }
        const idx = r * this.cols + c;
        if (this.states[idx] !== FIRE_CODE.CLEAR) {
          continue;
        }
        const distCake = Math.abs(c - this.maze.cake.col) + Math.abs(r - this.maze.cake.row);
        if (distCake < 3) {
          continue;
        }
        if (protectSpawn) {
          const distSpawn = Math.abs(c - this.maze.spawn.col) + Math.abs(r - this.maze.spawn.row);
          if (distSpawn < 3) {
            continue;
          }
        }
        fallbackCandidates.push(idx);
        if (r >= bandMin && r <= bandMax) {
          frontCandidates.push(idx);
        }
      }
    }

    const pool = frontCandidates.length > 0 ? frontCandidates : fallbackCandidates;
    if (pool.length === 0) {
      return;
    }

    const sparkCount = Math.min(pool.length, this.rng.int(1, 2));
    const ordered = this.rng.shuffle(pool);
    for (let i = 0; i < sparkCount; i += 1) {
      const idx = ordered[i];
      const c = idx % this.cols;
      const r = (idx - c) / this.cols;
      this.igniteTile(c, r, FIRE_STATE.SMOLDER);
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

  /** Replays the level's initial ignitions (see `seedInitialFires`) through the normal ignite path. */
  private seedInitialFronts(): void {
    for (const seed of seedInitialFires(this.maze, this.blueprint, this.rng)) {
      this.igniteTile(seed.idx % this.cols, Math.floor(seed.idx / this.cols), seed.state);
    }
  }
}
