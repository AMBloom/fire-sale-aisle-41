import type { Rng } from '../../util/Rng.ts';
import {
  DEPARTMENT_THEME,
  LANDMARK_KEYS,
  resolveAisle41ZoneTheme,
  type DepartmentThemeId,
} from '../art/assetKeys.ts';
import { validateMazeSolvability } from './MazeGenerator.ts';
import { FIRE_PATTERN, TILE_CODE, type GridCoord, type LevelBlueprint, type MazeData } from './types.ts';

export interface LandmarkPlacement {
  readonly landmarkId: string;
  readonly col: number;
  readonly row: number;
  readonly widthTiles: 2;
  readonly heightTiles: 2;
}

const CARDINAL_DIRS: readonly GridCoord[] = [
  { col: 1, row: 0 },
  { col: -1, row: 0 },
  { col: 0, row: 1 },
  { col: 0, row: -1 },
];

const LANDMARK_TO_THEME: Readonly<Record<string, DepartmentThemeId>> = {
  [LANDMARK_KEYS.produceAvocados]: DEPARTMENT_THEME.PRODUCE,
  [LANDMARK_KEYS.produceBananas]: DEPARTMENT_THEME.PRODUCE,
  [LANDMARK_KEYS.bakeryRotisserie]: DEPARTMENT_THEME.BAKERY,
  [LANDMARK_KEYS.bakeryCroissants]: DEPARTMENT_THEME.BAKERY,
  [LANDMARK_KEYS.techTvWall]: DEPARTMENT_THEME.TECH,
  [LANDMARK_KEYS.techCableJungle]: DEPARTMENT_THEME.TECH,
  [LANDMARK_KEYS.apparelTables]: DEPARTMENT_THEME.APPAREL,
  [LANDMARK_KEYS.apparelSweatshirts]: DEPARTMENT_THEME.APPAREL,
  [LANDMARK_KEYS.petTpMonolith]: DEPARTMENT_THEME.PET,
  [LANDMARK_KEYS.petCatTree]: DEPARTMENT_THEME.PET,
  [LANDMARK_KEYS.butcherFreezer]: DEPARTMENT_THEME.BUTCHER,
  [LANDMARK_KEYS.butcherDeliSlicer]: DEPARTMENT_THEME.BUTCHER,
  [LANDMARK_KEYS.aisle41HotDog]: DEPARTMENT_THEME.AISLE41,
};

function isWalkableCode(code: number | undefined): boolean {
  return code === TILE_CODE.FLOOR || code === TILE_CODE.CLEARING;
}

function countWalkableNeighbors(
  tiles: Uint8Array,
  cols: number,
  rows: number,
  col: number,
  row: number,
): number {
  let count = 0;
  for (const dir of CARDINAL_DIRS) {
    const nc = col + dir.col;
    const nr = row + dir.row;
    if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) {
      continue;
    }
    if (isWalkableCode(tiles[nr * cols + nc])) {
      count += 1;
    }
  }
  return count;
}

function createScratchIsSolid(
  cols: number,
  rows: number,
  tiles: Uint8Array,
): (col: number, row: number) => boolean {
  return (col: number, row: number): boolean => {
    if (col < 0 || col >= cols || row < 0 || row >= rows) {
      return true;
    }
    const code = tiles[row * cols + col];
    return code === undefined || code === TILE_CODE.WALL || code === TILE_CODE.SHELF;
  };
}

function overlapsOrTouchesCoord(c: number, r: number, target: GridCoord, clearance: number): boolean {
  for (let dr = 0; dr < 2; dr += 1) {
    for (let dc = 0; dc < 2; dc += 1) {
      const x = c + dc;
      const y = r + dr;
      if (Math.abs(x - target.col) <= clearance && Math.abs(y - target.row) <= clearance) {
        return true;
      }
    }
  }
  return false;
}

function touchesClearingTile(tiles: Uint8Array, cols: number, rows: number, c: number, r: number): boolean {
  const minC = Math.max(0, c - 1);
  const maxC = Math.min(cols - 1, c + 2);
  const minR = Math.max(0, r - 1);
  const maxR = Math.min(rows - 1, r + 2);

  for (let row = minR; row <= maxR; row += 1) {
    for (let col = minC; col <= maxC; col += 1) {
      if (tiles[row * cols + col] === TILE_CODE.CLEARING) {
        return true;
      }
    }
  }
  return false;
}

function isNearExistingLandmark(c: number, r: number, chosen: readonly LandmarkPlacement[]): boolean {
  for (const existing of chosen) {
    // Require >= 2 clear tiles between 2x2 footprints on at least one axis.
    if (Math.abs(c - existing.col) < 4 && Math.abs(r - existing.row) < 4) {
      return true;
    }
  }
  return false;
}

function countShelfOverlap(tiles: Uint8Array, cols: number, c: number, r: number): number {
  let count = 0;
  for (let dr = 0; dr < 2; dr += 1) {
    for (let dc = 0; dc < 2; dc += 1) {
      if (tiles[(r + dr) * cols + (c + dc)] === TILE_CODE.SHELF) {
        count += 1;
      }
    }
  }
  return count;
}

function createsLocalDeadEnd(scratch: Uint8Array, cols: number, rows: number, c: number, r: number): boolean {
  const minC = Math.max(1, c - 1);
  const maxC = Math.min(cols - 2, c + 2);
  const minR = Math.max(1, r - 1);
  const maxR = Math.min(rows - 2, r + 2);

  for (let row = minR; row <= maxR; row += 1) {
    for (let col = minC; col <= maxC; col += 1) {
      if (!isWalkableCode(scratch[row * cols + col])) {
        continue;
      }
      if (countWalkableNeighbors(scratch, cols, rows, col, row) < 2) {
        return true;
      }
    }
  }
  return false;
}

interface CandidateCell {
  readonly col: number;
  readonly row: number;
  readonly shelfOverlap: number;
}

function isBaseCandidateValid(
  maze: MazeData,
  tiles: Uint8Array,
  c: number,
  r: number,
  chosen: readonly LandmarkPlacement[],
): boolean {
  const { cols, rows, spawn, cake, candidateAnchors } = maze;

  // Never overlap or touch spawn's 3x3 bay.
  if (overlapsOrTouchesCoord(c, r, spawn, 1)) {
    return false;
  }

  // Never overlap or touch cake's 3x3 clearing (and stay outside 5x5 cake box).
  if (overlapsOrTouchesCoord(c, r, cake, 2)) {
    return false;
  }
  if (touchesClearingTile(tiles, cols, rows, c, r)) {
    return false;
  }

  // Keep >= 1 tile clearance from every candidate anchor.
  for (const anchor of candidateAnchors) {
    if (overlapsOrTouchesCoord(c, r, anchor, 1)) {
      return false;
    }
  }

  // Keep >= 2 tiles separation from already-chosen landmarks.
  if (isNearExistingLandmark(c, r, chosen)) {
    return false;
  }

  // Never overwrite perimeter walls.
  for (let dr = 0; dr < 2; dr += 1) {
    for (let dc = 0; dc < 2; dc += 1) {
      if (tiles[(r + dr) * cols + (c + dc)] === TILE_CODE.WALL) {
        return false;
      }
    }
  }

  return true;
}

function tryAcceptCandidate(
  maze: MazeData,
  workingTiles: Uint8Array,
  candidate: CandidateCell,
  landmarkId: string,
): LandmarkPlacement | null {
  const { cols, rows } = maze;
  const { col, row } = candidate;

  const scratch = new Uint8Array(workingTiles);
  scratch[row * cols + col] = TILE_CODE.SHELF;
  scratch[row * cols + (col + 1)] = TILE_CODE.SHELF;
  scratch[(row + 1) * cols + col] = TILE_CODE.SHELF;
  scratch[(row + 1) * cols + (col + 1)] = TILE_CODE.SHELF;

  if (createsLocalDeadEnd(scratch, cols, rows, col, row)) {
    return null;
  }

  const validation = validateMazeSolvability({
    cols,
    rows,
    tiles: scratch,
    spawn: maze.spawn,
    cake: maze.cake,
    shortestPathLength: 0,
    candidateAnchors: maze.candidateAnchors,
    isSolid: createScratchIsSolid(cols, rows, scratch),
  });

  if (!validation.solvable || validation.unreachableAnchors.length > 0) {
    return null;
  }

  // Commit onto workingTiles (our internal copy, never input maze.tiles).
  workingTiles.set(scratch);

  return {
    landmarkId,
    col,
    row,
    widthTiles: 2,
    heightTiles: 2,
  };
}

function collectCandidates(
  maze: MazeData,
  workingTiles: Uint8Array,
  chosen: readonly LandmarkPlacement[],
  filter: (col: number, row: number) => boolean,
): CandidateCell[] {
  const { cols, rows } = maze;
  const result: CandidateCell[] = [];

  for (let r = 2; r <= rows - 4; r += 1) {
    for (let c = 2; c <= cols - 4; c += 1) {
      if (!filter(c, r)) {
        continue;
      }
      if (!isBaseCandidateValid(maze, workingTiles, c, r, chosen)) {
        continue;
      }
      result.push({
        col: c,
        row: r,
        shelfOverlap: countShelfOverlap(workingTiles, cols, c, r),
      });
    }
  }

  return result;
}

function pickAndCommitPlacement(
  maze: MazeData,
  workingTiles: Uint8Array,
  chosen: readonly LandmarkPlacement[],
  landmarkId: string,
  rng: Rng,
  filter: (col: number, row: number) => boolean,
): LandmarkPlacement | null {
  const all = collectCandidates(maze, workingTiles, chosen, filter);
  if (all.length === 0) {
    return null;
  }

  const shelfAnchored = rng.shuffle(all.filter((cand) => cand.shelfOverlap >= 1));
  const openFloor = rng.shuffle(all.filter((cand) => cand.shelfOverlap === 0));

  for (const cand of shelfAnchored) {
    const accepted = tryAcceptCandidate(maze, workingTiles, cand, landmarkId);
    if (accepted) {
      return accepted;
    }
  }

  for (const cand of openFloor) {
    const accepted = tryAcceptCandidate(maze, workingTiles, cand, landmarkId);
    if (accepted) {
      return accepted;
    }
  }

  return null;
}

/**
 * Purely selects deterministic `2x2` landmark placements for `maze` and `blueprint`.
 * Never mutates the input `maze`.
 */
export function selectLandmarkPlacements(
  maze: MazeData,
  blueprint: LevelBlueprint,
  rng: Rng,
): LandmarkPlacement[] {
  const workingTiles = new Uint8Array(maze.tiles);
  const placements: LandmarkPlacement[] = [];

  if (blueprint.landmarkIds.length === 0) {
    return placements;
  }

  if (blueprint.firePattern === FIRE_PATTERN.SHRINKING_RING) {
    const { cols, rows, cake } = maze;

    // 1. Place Food Court $1.50 Hot Dog Combo Monolith first near the hub
    //    (outside the 5x5 cake plaza, within <= 10 tiles of cake).
    const hotDogId = blueprint.landmarkIds.includes(LANDMARK_KEYS.aisle41HotDog)
      ? LANDMARK_KEYS.aisle41HotDog
      : blueprint.landmarkIds[0];

    const hotDogPlaced = pickAndCommitPlacement(maze, workingTiles, placements, hotDogId, rng, (c, r) => {
      const manhattanDist = Math.abs(c - cake.col) + Math.abs(r - cake.row);
      return manhattanDist <= 10;
    });
    if (hotDogPlaced) {
      placements.push(hotDogPlaced);
    }

    // 2. Place up to 1 landmark per outer department wing.
    const usedWings = new Set<DepartmentThemeId>([DEPARTMENT_THEME.AISLE41]);
    const wingLandmarks = rng.shuffle(blueprint.landmarkIds.filter((id) => id !== hotDogId));

    for (const landmarkId of wingLandmarks) {
      const targetWing = LANDMARK_TO_THEME[landmarkId];
      if (!targetWing || usedWings.has(targetWing)) {
        continue;
      }

      // Prefer footprints completely inside the target wing; fall back to top-left in wing.
      let placed = pickAndCommitPlacement(
        maze,
        workingTiles,
        placements,
        landmarkId,
        rng,
        (c, r) =>
          resolveAisle41ZoneTheme(c, r, cols, rows) === targetWing &&
          resolveAisle41ZoneTheme(c + 1, r + 1, cols, rows) === targetWing,
      );

      if (!placed) {
        placed = pickAndCommitPlacement(
          maze,
          workingTiles,
          placements,
          landmarkId,
          rng,
          (c, r) => resolveAisle41ZoneTheme(c, r, cols, rows) === targetWing,
        );
      }

      if (placed) {
        placements.push(placed);
        usedWings.add(targetWing);
      }
    }

    return placements;
  }

  // Levels 1-6: place 1..2 landmarks from blueprint.landmarkIds.
  const orderedIds = rng.shuffle(blueprint.landmarkIds);
  const maxLandmarks = Math.min(2, orderedIds.length);

  for (let i = 0; i < maxLandmarks; i += 1) {
    const landmarkId = orderedIds[i];
    const placed = pickAndCommitPlacement(maze, workingTiles, placements, landmarkId, rng, () => true);
    if (placed) {
      placements.push(placed);
    }
  }

  return placements;
}

/**
 * Writes `TILE_CODE.SHELF` onto the `2x2` footprint of each placed landmark in
 * `maze.tiles` and returns the set of flat `row * cols + col` indices occupied.
 */
export function applyLandmarkPlacements(
  maze: MazeData,
  placements: readonly LandmarkPlacement[],
): ReadonlySet<number> {
  const occupied = new Set<number>();
  const { cols, rows, tiles } = maze;

  for (const placement of placements) {
    for (let dr = 0; dr < placement.heightTiles; dr += 1) {
      for (let dc = 0; dc < placement.widthTiles; dc += 1) {
        const col = placement.col + dc;
        const row = placement.row + dr;
        if (col < 0 || col >= cols || row < 0 || row >= rows) {
          continue;
        }
        const idx = row * cols + col;
        tiles[idx] = TILE_CODE.SHELF;
        occupied.add(idx);
      }
    }
  }

  return occupied;
}

/** The footprint `landmarkAt` needs: any size, so #82's single-tile artichoke fits too. */
export interface LandmarkFootprint {
  readonly landmarkId: string;
  readonly col: number;
  readonly row: number;
  readonly widthTiles: number;
  readonly heightTiles: number;
}

/** The landmark covering tile (`col`, `row`), or null. */
export function landmarkAt<T extends LandmarkFootprint>(
  col: number,
  row: number,
  placements: readonly T[],
): T | null {
  for (const placement of placements) {
    if (
      col >= placement.col &&
      col < placement.col + placement.widthTiles &&
      row >= placement.row &&
      row < placement.row + placement.heightTiles
    ) {
      return placement;
    }
  }
  return null;
}
