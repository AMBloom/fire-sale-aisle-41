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
  readonly widthTiles: number;
  readonly heightTiles: number;
}

/** A landmark's size in tiles: the stands are 2x2, single-tile ones (#82) are 1x1. */
interface Footprint {
  readonly w: number;
  readonly h: number;
}

const STAND: Footprint = { w: 2, h: 2 };
const SINGLE_TILE: Footprint = { w: 1, h: 1 };

const CARDINAL_DIRS: readonly GridCoord[] = [
  { col: 1, row: 0 },
  { col: -1, row: 0 },
  { col: 0, row: 1 },
  { col: 0, row: -1 },
];

const LANDMARK_TO_THEME: Readonly<Record<string, DepartmentThemeId>> = {
  [LANDMARK_KEYS.produceAvocados]: DEPARTMENT_THEME.PRODUCE,
  [LANDMARK_KEYS.produceBananas]: DEPARTMENT_THEME.PRODUCE,
  [LANDMARK_KEYS.produceArtichoke]: DEPARTMENT_THEME.PRODUCE,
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

function overlapsOrTouchesCoord(
  c: number,
  r: number,
  size: Footprint,
  target: GridCoord,
  clearance: number,
): boolean {
  for (let dr = 0; dr < size.h; dr += 1) {
    for (let dc = 0; dc < size.w; dc += 1) {
      const x = c + dc;
      const y = r + dr;
      if (Math.abs(x - target.col) <= clearance && Math.abs(y - target.row) <= clearance) {
        return true;
      }
    }
  }
  return false;
}

function touchesClearingTile(
  tiles: Uint8Array,
  cols: number,
  rows: number,
  c: number,
  r: number,
  size: Footprint,
): boolean {
  const minC = Math.max(0, c - 1);
  const maxC = Math.min(cols - 1, c + size.w);
  const minR = Math.max(0, r - 1);
  const maxR = Math.min(rows - 1, r + size.h);

  for (let row = minR; row <= maxR; row += 1) {
    for (let col = minC; col <= maxC; col += 1) {
      if (tiles[row * cols + col] === TILE_CODE.CLEARING) {
        return true;
      }
    }
  }
  return false;
}

function isNearExistingLandmark(
  c: number,
  r: number,
  size: Footprint,
  chosen: readonly LandmarkPlacement[],
): boolean {
  for (const existing of chosen) {
    // Require >= 2 clear tiles between footprints on at least one axis.
    const gapX = Math.max(c, existing.col) - Math.min(c + size.w, existing.col + existing.widthTiles);
    const gapY = Math.max(r, existing.row) - Math.min(r + size.h, existing.row + existing.heightTiles);
    if (gapX < 2 && gapY < 2) {
      return true;
    }
  }
  return false;
}

/**
 * True for a plain floor tile at the end of an aisle: a shelf on one side and open floor on the
 * opposite side, so a landmark there extends the shelf run by one tile.
 */
export function isAisleEnd(tiles: Uint8Array, cols: number, c: number, r: number): boolean {
  if (tiles[r * cols + c] !== TILE_CODE.FLOOR) {
    return false;
  }
  for (const dir of CARDINAL_DIRS) {
    const behind = tiles[(r - dir.row) * cols + (c - dir.col)];
    const ahead = tiles[(r + dir.row) * cols + (c + dir.col)];
    if (behind === TILE_CODE.SHELF && isWalkableCode(ahead)) {
      return true;
    }
  }
  return false;
}

function countShelfOverlap(tiles: Uint8Array, cols: number, c: number, r: number, size: Footprint): number {
  let count = 0;
  for (let dr = 0; dr < size.h; dr += 1) {
    for (let dc = 0; dc < size.w; dc += 1) {
      if (tiles[(r + dr) * cols + (c + dc)] === TILE_CODE.SHELF) {
        count += 1;
      }
    }
  }
  return count;
}

function createsLocalDeadEnd(
  scratch: Uint8Array,
  cols: number,
  rows: number,
  c: number,
  r: number,
  size: Footprint,
): boolean {
  const minC = Math.max(1, c - 1);
  const maxC = Math.min(cols - 2, c + size.w);
  const minR = Math.max(1, r - 1);
  const maxR = Math.min(rows - 2, r + size.h);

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
  size: Footprint,
  chosen: readonly LandmarkPlacement[],
): boolean {
  const { cols, rows, spawn, cake, candidateAnchors } = maze;

  // Never overlap or touch spawn's 3x3 bay.
  if (overlapsOrTouchesCoord(c, r, size, spawn, 1)) {
    return false;
  }

  // Never overlap or touch cake's 3x3 clearing (and stay outside 5x5 cake box).
  if (overlapsOrTouchesCoord(c, r, size, cake, 2)) {
    return false;
  }
  if (touchesClearingTile(tiles, cols, rows, c, r, size)) {
    return false;
  }

  // Keep >= 1 tile clearance from every candidate anchor.
  for (const anchor of candidateAnchors) {
    if (overlapsOrTouchesCoord(c, r, size, anchor, 1)) {
      return false;
    }
  }

  // Keep >= 2 tiles separation from already-chosen landmarks.
  if (isNearExistingLandmark(c, r, size, chosen)) {
    return false;
  }

  // Never overwrite perimeter walls.
  for (let dr = 0; dr < size.h; dr += 1) {
    for (let dc = 0; dc < size.w; dc += 1) {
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
  size: Footprint,
): LandmarkPlacement | null {
  const { cols, rows } = maze;
  const { col, row } = candidate;

  const scratch = new Uint8Array(workingTiles);
  for (let dr = 0; dr < size.h; dr += 1) {
    for (let dc = 0; dc < size.w; dc += 1) {
      scratch[(row + dr) * cols + (col + dc)] = TILE_CODE.SHELF;
    }
  }

  if (createsLocalDeadEnd(scratch, cols, rows, col, row, size)) {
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
    widthTiles: size.w,
    heightTiles: size.h,
  };
}

function collectCandidates(
  maze: MazeData,
  workingTiles: Uint8Array,
  chosen: readonly LandmarkPlacement[],
  size: Footprint,
  filter: (col: number, row: number) => boolean,
): CandidateCell[] {
  const { cols, rows } = maze;
  const result: CandidateCell[] = [];

  // Keep the footprint one tile in from the perimeter wall's inner ring.
  for (let r = 2; r <= rows - 2 - size.h; r += 1) {
    for (let c = 2; c <= cols - 2 - size.w; c += 1) {
      if (!filter(c, r)) {
        continue;
      }
      if (!isBaseCandidateValid(maze, workingTiles, c, r, size, chosen)) {
        continue;
      }
      result.push({
        col: c,
        row: r,
        shelfOverlap: countShelfOverlap(workingTiles, cols, c, r, size),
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
  size: Footprint = STAND,
): LandmarkPlacement | null {
  const all = collectCandidates(maze, workingTiles, chosen, size, filter);
  if (all.length === 0) {
    return null;
  }

  const shelfAnchored = rng.shuffle(all.filter((cand) => cand.shelfOverlap >= 1));
  const openFloor = rng.shuffle(all.filter((cand) => cand.shelfOverlap === 0));

  for (const cand of shelfAnchored) {
    const accepted = tryAcceptCandidate(maze, workingTiles, cand, landmarkId, size);
    if (accepted) {
      return accepted;
    }
  }

  for (const cand of openFloor) {
    const accepted = tryAcceptCandidate(maze, workingTiles, cand, landmarkId, size);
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

  // Then any single-tile landmarks, each capping the end of a shelf run (#82). They draw from the
  // rng only after the stands, so the stands land exactly where they did before.
  for (const landmarkId of blueprint.singleTileLandmarkIds ?? []) {
    const placed = pickAndCommitPlacement(
      maze,
      workingTiles,
      placements,
      landmarkId,
      rng,
      (c, r) => isAisleEnd(workingTiles, maze.cols, c, r),
      SINGLE_TILE,
    );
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
