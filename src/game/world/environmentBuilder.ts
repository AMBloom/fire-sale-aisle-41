import type { Rng } from '../../util/Rng.ts';
import { DEPARTMENT_THEME, LANDMARK_KEYS, resolveAisle41ZoneTheme } from '../art/assetKeys.ts';
import type { LandmarkPlacement } from './landmarkPlacement.ts';
import {
  SURFACE_CODE,
  TILE_CODE,
  type ForkliftPatrolSpec,
  type GridCoord,
  type LevelBlueprint,
  type LevelEnvironmentData,
  type MazeData,
  type SprinklerHead,
} from './types.ts';
import { isFinalLevel } from './LevelBlueprints.ts';

const SPRINKLER_CYCLE_SEC = 13.0;
const FORKLIFT_SPEED_PX_SEC = 124;

const CARDINAL_DIRS: readonly GridCoord[] = [
  { col: 1, row: 0 },
  { col: -1, row: 0 },
  { col: 0, row: 1 },
  { col: 0, row: -1 },
];

function isInsideInterior(col: number, row: number, cols: number, rows: number): boolean {
  return col >= 1 && col <= cols - 2 && row >= 1 && row <= rows - 2;
}

function isOutsideSpawnAndCake(maze: MazeData, col: number, row: number): boolean {
  const spawnChebyshev = Math.max(Math.abs(col - maze.spawn.col), Math.abs(row - maze.spawn.row));
  if (spawnChebyshev <= 1) {
    return false;
  }
  const cakeChebyshev = Math.max(Math.abs(col - maze.cake.col), Math.abs(row - maze.cake.row));
  return cakeChebyshev > 1;
}

function isSafeFloorTile(maze: MazeData, col: number, row: number): boolean {
  if (!isInsideInterior(col, row, maze.cols, maze.rows)) {
    return false;
  }
  if (maze.isSolid(col, row)) {
    return false;
  }
  if (maze.tiles[row * maze.cols + col] !== TILE_CODE.FLOOR) {
    return false;
  }
  return isOutsideSpawnAndCake(maze, col, row);
}

function manhattanToFootprint(col: number, row: number, placement: LandmarkPlacement): number {
  const minC = placement.col;
  const maxC = placement.col + placement.widthTiles - 1;
  const minR = placement.row;
  const maxR = placement.row + placement.heightTiles - 1;
  const dx = col < minC ? minC - col : col > maxC ? col - maxC : 0;
  const dy = row < minR ? minR - row : row > maxR ? row - maxR : 0;
  return dx + dy;
}

function hasAdjacentShelf(maze: MazeData, col: number, row: number): boolean {
  for (const dir of CARDINAL_DIRS) {
    const nc = col + dir.col;
    const nr = row + dir.row;
    if (nc < 0 || nc >= maze.cols || nr < 0 || nr >= maze.rows) {
      continue;
    }
    if (maze.tiles[nr * maze.cols + nc] === TILE_CODE.SHELF) {
      return true;
    }
  }
  return false;
}

function buildLevel5PaperSurfaces(
  maze: MazeData,
  placements: readonly LandmarkPlacement[],
  surfaces: Uint8Array,
  rng: Rng,
): void {
  const { cols, rows } = maze;
  const tpMonolith = placements.find((p) => p.landmarkId === LANDMARK_KEYS.petTpMonolith);

  if (tpMonolith) {
    const minC = Math.max(1, tpMonolith.col - 2);
    const maxC = Math.min(cols - 2, tpMonolith.col + tpMonolith.widthTiles + 1);
    const minR = Math.max(1, tpMonolith.row - 2);
    const maxR = Math.min(rows - 2, tpMonolith.row + tpMonolith.heightTiles + 1);

    for (let r = minR; r <= maxR; r += 1) {
      for (let c = minC; c <= maxC; c += 1) {
        if (manhattanToFootprint(c, r, tpMonolith) <= 2 && isSafeFloorTile(maze, c, r)) {
          surfaces[r * cols + c] = SURFACE_CODE.FLAMMABLE_PAPER;
        }
      }
    }
  }

  // Deterministically place 3..5 small paper-aisle floor patches adjacent to shelves.
  const shelfAdjacent: GridCoord[] = [];
  const fallbackSafe: GridCoord[] = [];
  for (let r = 1; r <= rows - 2; r += 1) {
    for (let c = 1; c <= cols - 2; c += 1) {
      if (!isSafeFloorTile(maze, c, r)) {
        continue;
      }
      if (surfaces[r * cols + c] !== SURFACE_CODE.NORMAL) {
        continue;
      }
      fallbackSafe.push({ col: c, row: r });
      if (hasAdjacentShelf(maze, c, r)) {
        shelfAdjacent.push({ col: c, row: r });
      }
    }
  }

  const targetPatches = rng.int(3, 5);
  const candidates = rng.shuffle(shelfAdjacent.length > 0 ? shelfAdjacent : fallbackSafe);
  const anchors: GridCoord[] = [];

  for (const cand of candidates) {
    const tooClose = anchors.some((a) => Math.abs(a.col - cand.col) + Math.abs(a.row - cand.row) < 6);
    if (tooClose) {
      continue;
    }
    anchors.push(cand);
    markSmallPaperPatch(maze, surfaces, cand, rng);
    if (anchors.length >= targetPatches) {
      break;
    }
  }

  if (anchors.length < targetPatches) {
    for (const cand of candidates) {
      if (surfaces[cand.row * cols + cand.col] === SURFACE_CODE.FLAMMABLE_PAPER) {
        continue;
      }
      anchors.push(cand);
      markSmallPaperPatch(maze, surfaces, cand, rng);
      if (anchors.length >= targetPatches) {
        break;
      }
    }
  }
}

function markSmallPaperPatch(maze: MazeData, surfaces: Uint8Array, anchor: GridCoord, rng: Rng): void {
  const { cols } = maze;
  surfaces[anchor.row * cols + anchor.col] = SURFACE_CODE.FLAMMABLE_PAPER;

  // Grow patch to 2..4 contiguous safe floor tiles.
  const patchSize = rng.int(2, 4);
  const queue: GridCoord[] = [anchor];
  let marked = 1;

  while (queue.length > 0 && marked < patchSize) {
    const cur = queue.shift();
    if (!cur) {
      break;
    }
    for (const dir of rng.shuffle(CARDINAL_DIRS)) {
      const nc = cur.col + dir.col;
      const nr = cur.row + dir.row;
      if (!isSafeFloorTile(maze, nc, nr)) {
        continue;
      }
      const idx = nr * cols + nc;
      if (surfaces[idx] === SURFACE_CODE.FLAMMABLE_PAPER) {
        continue;
      }
      surfaces[idx] = SURFACE_CODE.FLAMMABLE_PAPER;
      queue.push({ col: nc, row: nr });
      marked += 1;
      if (marked >= patchSize) {
        break;
      }
    }
  }
}

interface IcePatchRect {
  readonly col: number;
  readonly row: number;
  readonly width: number;
  readonly height: number;
  readonly safeCount: number;
}

function countSafeTilesInRect(
  maze: MazeData,
  col: number,
  row: number,
  width: number,
  height: number,
): number {
  let count = 0;
  for (let dr = 0; dr < height; dr += 1) {
    for (let dc = 0; dc < width; dc += 1) {
      if (isSafeFloorTile(maze, col + dc, row + dr)) {
        count += 1;
      }
    }
  }
  return count;
}

function stampIceRect(maze: MazeData, surfaces: Uint8Array, rect: IcePatchRect): number {
  let stamped = 0;
  for (let dr = 0; dr < rect.height; dr += 1) {
    for (let dc = 0; dc < rect.width; dc += 1) {
      const c = rect.col + dc;
      const r = rect.row + dr;
      if (!isSafeFloorTile(maze, c, r)) {
        continue;
      }
      const idx = r * maze.cols + c;
      if (surfaces[idx] !== SURFACE_CODE.ICE) {
        surfaces[idx] = SURFACE_CODE.ICE;
        stamped += 1;
      }
    }
  }
  return stamped;
}

function buildLevel6IceSurfaces(
  maze: MazeData,
  placements: readonly LandmarkPlacement[],
  surfaces: Uint8Array,
  rng: Rng,
): void {
  const { cols, rows } = maze;
  const targetClusters = rng.int(3, 5);
  const placedCenters: GridCoord[] = [];

  const freezer = placements.find((p) => p.landmarkId === LANDMARK_KEYS.butcherFreezer);
  if (freezer) {
    const freezerCandidates: IcePatchRect[] = [];
    const minC = Math.max(1, freezer.col - 4);
    const maxC = Math.min(cols - 4, freezer.col + 4);
    const minR = Math.max(1, freezer.row - 4);
    const maxR = Math.min(rows - 3, freezer.row + 4);

    for (let r = minR; r <= maxR; r += 1) {
      for (let c = minC; c <= maxC; c += 1) {
        const w = rng.int(3, 4);
        const h = rng.int(2, 3);
        if (c + w > cols - 1 || r + h > rows - 1) {
          continue;
        }
        const safeCount = countSafeTilesInRect(maze, c, r, w, h);
        if (safeCount >= 2) {
          freezerCandidates.push({ col: c, row: r, width: w, height: h, safeCount });
        }
      }
    }

    if (freezerCandidates.length > 0) {
      freezerCandidates.sort((a, b) => b.safeCount - a.safeCount);
      const best = freezerCandidates[0];
      stampIceRect(maze, surfaces, best);
      placedCenters.push({
        col: best.col + Math.floor(best.width / 2),
        row: best.row + Math.floor(best.height / 2),
      });
    }
  }

  // Collect candidate rectangular patches across walkable cross-aisles.
  const patchCandidates: IcePatchRect[] = [];
  for (let r = 1; r <= rows - 4; r += 2) {
    for (let c = 1; c <= cols - 5; c += 2) {
      const w = rng.int(3, 4);
      const h = rng.int(2, 3);
      const safeCount = countSafeTilesInRect(maze, c, r, w, h);
      if (safeCount >= 3) {
        patchCandidates.push({ col: c, row: r, width: w, height: h, safeCount });
      }
    }
  }

  const ordered = rng.shuffle(patchCandidates);
  for (const cand of ordered) {
    if (placedCenters.length >= targetClusters) {
      break;
    }
    const centerCol = cand.col + Math.floor(cand.width / 2);
    const centerRow = cand.row + Math.floor(cand.height / 2);
    const tooClose = placedCenters.some((p) => Math.abs(p.col - centerCol) + Math.abs(p.row - centerRow) < 7);
    if (tooClose) {
      continue;
    }
    if (stampIceRect(maze, surfaces, cand) > 0) {
      placedCenters.push({ col: centerCol, row: centerRow });
    }
  }

  // Guarantee non-empty ice patches on any seed/maze.
  if (placedCenters.length === 0) {
    for (let r = 1; r <= rows - 2; r += 1) {
      for (let c = 1; c <= cols - 2; c += 1) {
        if (isSafeFloorTile(maze, c, r)) {
          surfaces[r * cols + c] = SURFACE_CODE.ICE;
          return;
        }
      }
    }
  }
}

function buildLevel7Sprinklers(maze: MazeData, surfaces: Uint8Array, rng: Rng): SprinklerHead[] {
  const { cols, rows } = maze;
  const cx = cols / 2;
  const cy = rows / 2;
  const hubHalfW = Math.max(6, Math.floor(cols * 0.14));
  const hubHalfH = Math.max(5, Math.floor(rows * 0.15));

  const targetCount = rng.int(6, 8);
  const perimeterCandidates: GridCoord[] = [];
  const crossAisleCandidates: GridCoord[] = [];

  for (let r = 1; r <= rows - 2; r += 1) {
    for (let c = 1; c <= cols - 2; c += 1) {
      if (!isSafeFloorTile(maze, c, r)) {
        continue;
      }
      const normDist = Math.max(Math.abs(c - cx) / hubHalfW, Math.abs(r - cy) / hubHalfH);
      const zone = resolveAisle41ZoneTheme(c, r, cols, rows);
      if (zone === DEPARTMENT_THEME.AISLE41 && normDist >= 0.65) {
        perimeterCandidates.push({ col: c, row: r });
      } else if (normDist > 1.0 && normDist <= 2.1) {
        crossAisleCandidates.push({ col: c, row: r });
      }
    }
  }

  const chosen: GridCoord[] = [];
  const pickInSector = (pool: readonly GridCoord[], sectorCount: number, minSpacing: number): void => {
    const buckets: GridCoord[][] = Array.from({ length: sectorCount }, () => []);
    for (const coord of pool) {
      const angle = Math.atan2(coord.row - cy, coord.col - cx) + Math.PI;
      const sector = Math.min(sectorCount - 1, Math.floor((angle / (Math.PI * 2)) * sectorCount));
      buckets[sector].push(coord);
    }

    const sectorOrder = rng.shuffle(Array.from({ length: sectorCount }, (_, i) => i));
    for (const s of sectorOrder) {
      if (chosen.length >= targetCount) {
        break;
      }
      const options = rng.shuffle(buckets[s]);
      for (const cand of options) {
        const farEnough = chosen.every(
          (p) => Math.abs(p.col - cand.col) + Math.abs(p.row - cand.row) >= minSpacing,
        );
        if (farEnough) {
          chosen.push(cand);
          break;
        }
      }
    }
  };

  // Place roughly half around the central Food Court perimeter and the rest on key cross-aisles.
  pickInSector(perimeterCandidates, 4, 6);
  pickInSector(crossAisleCandidates, targetCount, 7);

  // Top up to targetCount if any sectors lacked safe floor tiles.
  if (chosen.length < targetCount) {
    const combined = rng.shuffle([...perimeterCandidates, ...crossAisleCandidates]);
    for (const minSpacing of [5, 3, 1]) {
      if (chosen.length >= targetCount) {
        break;
      }
      for (const cand of combined) {
        if (chosen.length >= targetCount) {
          break;
        }
        const farEnough = chosen.every(
          (p) => Math.abs(p.col - cand.col) + Math.abs(p.row - cand.row) >= minSpacing,
        );
        if (farEnough) {
          chosen.push(cand);
        }
      }
    }
  }

  // Final fallback across all safe interior floor tiles if needed to guarantee >= 6.
  if (chosen.length < 6) {
    const allSafe: GridCoord[] = [];
    for (let r = 1; r <= rows - 2; r += 1) {
      for (let c = 1; c <= cols - 2; c += 1) {
        if (isSafeFloorTile(maze, c, r)) {
          allSafe.push({ col: c, row: r });
        }
      }
    }
    for (const cand of rng.shuffle(allSafe)) {
      if (chosen.length >= targetCount) {
        break;
      }
      if (!chosen.some((p) => p.col === cand.col && p.row === cand.row)) {
        chosen.push(cand);
      }
    }
  }

  const heads: SprinklerHead[] = [];
  const total = chosen.length;
  for (let i = 0; i < total; i += 1) {
    const pos = chosen[i];
    surfaces[pos.row * cols + pos.col] = SURFACE_CODE.SPRINKLER;
    heads.push({
      col: pos.col,
      row: pos.row,
      phaseOffsetSec: Number(((i / total) * SPRINKLER_CYCLE_SEC).toFixed(3)),
    });
  }

  return heads;
}

function bfsPathOnSafeGrid(
  cols: number,
  rows: number,
  safeMask: Uint8Array,
  blockedMask: Uint8Array,
  start: GridCoord,
  goal: GridCoord,
  forbidDirectEdge: boolean,
): GridCoord[] | null {
  const total = cols * rows;
  const startIdx = start.row * cols + start.col;
  const goalIdx = goal.row * cols + goal.col;

  if (safeMask[startIdx] === 0 || safeMask[goalIdx] === 0) {
    return null;
  }

  const parent = new Int32Array(total).fill(-1);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  visited[startIdx] = 1;
  queue[tail] = startIdx;
  tail += 1;

  let found = false;
  while (head < tail) {
    const cur = queue[head];
    head += 1;
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const c = cur % cols;
    const r = (cur - c) / cols;

    for (const dir of CARDINAL_DIRS) {
      const nc = c + dir.col;
      const nr = r + dir.row;
      if (!isInsideInterior(nc, nr, cols, rows)) {
        continue;
      }
      const nextIdx = nr * cols + nc;
      if (visited[nextIdx] !== 0 || safeMask[nextIdx] === 0) {
        continue;
      }
      if (nextIdx !== goalIdx && blockedMask[nextIdx] !== 0) {
        continue;
      }
      if (forbidDirectEdge && cur === startIdx && nextIdx === goalIdx) {
        continue;
      }
      visited[nextIdx] = 1;
      parent[nextIdx] = cur;
      queue[tail] = nextIdx;
      tail += 1;
    }
  }

  if (!found) {
    return null;
  }

  const reversed: GridCoord[] = [];
  let trace = goalIdx;
  while (trace !== -1) {
    const c = trace % cols;
    const r = (trace - c) / cols;
    reversed.push({ col: c, row: r });
    if (trace === startIdx) {
      break;
    }
    trace = parent[trace];
  }

  reversed.reverse();
  return reversed;
}

function simplifyCycleToWaypoints(cycle: readonly GridCoord[]): GridCoord[] {
  const len = cycle.length;
  if (len <= 4) {
    return [...cycle];
  }

  const corners: GridCoord[] = [];
  for (let i = 0; i < len; i += 1) {
    const prev = cycle[(i - 1 + len) % len];
    const curr = cycle[i];
    const next = cycle[(i + 1) % len];

    const dx1 = Math.sign(curr.col - prev.col);
    const dy1 = Math.sign(curr.row - prev.row);
    const dx2 = Math.sign(next.col - curr.col);
    const dy2 = Math.sign(next.row - curr.row);

    if (dx1 !== dx2 || dy1 !== dy2) {
      corners.push(curr);
    }
  }

  return corners;
}

interface CycleCandidateResult {
  readonly cycle: GridCoord[];
  readonly waypoints: GridCoord[];
}

function findSimpleCycle(
  cols: number,
  rows: number,
  safeMask: Uint8Array,
  unavailableMask: Uint8Array,
  endpointsPool: readonly GridCoord[],
  rng: Rng,
): CycleCandidateResult | null {
  if (endpointsPool.length < 2) {
    return null;
  }

  const shuffled = rng.shuffle(endpointsPool);
  const maxSeeds = Math.min(shuffled.length, 48);
  const tempBlocked = new Uint8Array(cols * rows);

  for (let i = 0; i < maxSeeds; i += 1) {
    const a = shuffled[i];
    const aIdx = a.row * cols + a.col;
    if (unavailableMask[aIdx] !== 0) {
      continue;
    }

    for (let j = i + 1; j < shuffled.length; j += 1) {
      const b = shuffled[j];
      const bIdx = b.row * cols + b.col;
      if (unavailableMask[bIdx] !== 0) {
        continue;
      }
      const dist = Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
      if (dist < 6 || dist > 20) {
        continue;
      }

      const p1 = bfsPathOnSafeGrid(cols, rows, safeMask, unavailableMask, a, b, false);
      if (!p1 || p1.length < 4) {
        continue;
      }

      tempBlocked.set(unavailableMask);
      for (let k = 1; k < p1.length - 1; k += 1) {
        tempBlocked[p1[k].row * cols + p1[k].col] = 1;
      }

      const p2 = bfsPathOnSafeGrid(cols, rows, safeMask, tempBlocked, b, a, p1.length === 2);
      if (!p2 || p2.length < 4) {
        continue;
      }

      const cycle = [...p1.slice(0, -1), ...p2.slice(0, -1)];
      if (cycle.length < 8) {
        continue;
      }

      const waypoints = simplifyCycleToWaypoints(cycle);
      if (waypoints.length >= 4) {
        return { cycle, waypoints };
      }
    }
  }

  return null;
}

function buildLevel7ForkliftRoutes(maze: MazeData, rng: Rng): ForkliftPatrolSpec[] {
  const { cols, rows } = maze;
  const total = cols * rows;
  const safeMask = new Uint8Array(total);
  const ringCells: GridCoord[] = [];
  const allSafeCells: GridCoord[] = [];

  const cx = cols / 2;
  const cy = rows / 2;
  const hubHalfW = Math.max(6, Math.floor(cols * 0.14));
  const hubHalfH = Math.max(5, Math.floor(rows * 0.15));

  for (let r = 1; r <= rows - 2; r += 1) {
    for (let c = 1; c <= cols - 2; c += 1) {
      if (!isSafeFloorTile(maze, c, r)) {
        continue;
      }
      safeMask[r * cols + c] = 1;
      const coord: GridCoord = { col: c, row: r };
      allSafeCells.push(coord);

      const normDist = Math.max(Math.abs(c - cx) / hubHalfW, Math.abs(r - cy) / hubHalfH);
      if (normDist >= 0.75 && normDist <= 1.85) {
        ringCells.push(coord);
      }
    }
  }

  const emptyUnavailable = new Uint8Array(total);

  // Route 1: prefer cells on one side of the hub (e.g., West or North half) first.
  const preferWestFirst = rng.chance(0.5);
  const route1Ring = ringCells.filter((p) => (preferWestFirst ? p.col <= cx : p.row <= cy));
  const route1Pool =
    findSimpleCycle(cols, rows, safeMask, emptyUnavailable, route1Ring, rng) ??
    findSimpleCycle(cols, rows, safeMask, emptyUnavailable, ringCells, rng) ??
    findSimpleCycle(cols, rows, safeMask, emptyUnavailable, allSafeCells, rng);

  if (!route1Pool) {
    return [];
  }

  // Mark Route 1 cycle (and 4-neighbors first for generous clearance) unavailable for Route 2.
  const paddedBlocked = new Uint8Array(total);
  const exactBlocked = new Uint8Array(total);
  for (const cell of route1Pool.cycle) {
    const idx = cell.row * cols + cell.col;
    exactBlocked[idx] = 1;
    paddedBlocked[idx] = 1;
    for (const dir of CARDINAL_DIRS) {
      const nc = cell.col + dir.col;
      const nr = cell.row + dir.row;
      if (isInsideInterior(nc, nr, cols, rows)) {
        paddedBlocked[nr * cols + nc] = 1;
      }
    }
  }

  const route2Ring = ringCells.filter((p) => (preferWestFirst ? p.col >= cx : p.row >= cy));
  const route2Pool =
    findSimpleCycle(cols, rows, safeMask, paddedBlocked, route2Ring, rng) ??
    findSimpleCycle(cols, rows, safeMask, paddedBlocked, ringCells, rng) ??
    findSimpleCycle(cols, rows, safeMask, paddedBlocked, allSafeCells, rng) ??
    findSimpleCycle(cols, rows, safeMask, exactBlocked, route2Ring, rng) ??
    findSimpleCycle(cols, rows, safeMask, exactBlocked, allSafeCells, rng);

  const specs: ForkliftPatrolSpec[] = [
    {
      id: 'forklift-1',
      waypoints: route1Pool.waypoints,
      speedPxSec: FORKLIFT_SPEED_PX_SEC,
      startIndex: 0,
    },
  ];

  if (route2Pool) {
    specs.push({
      id: 'forklift-2',
      waypoints: route2Pool.waypoints,
      speedPxSec: FORKLIFT_SPEED_PX_SEC,
      startIndex: 0,
    });
  }

  return specs;
}

/**
 * Deterministically builds level-specific floor surfaces (`FLAMMABLE_PAPER`, `ICE`,
 * `SPRINKLER`), Level 7 sprinkler heads, and non-overlapping Level 7 forklift patrol loops.
 */
export function buildLevelEnvironment(
  maze: MazeData,
  blueprint: LevelBlueprint,
  placements: readonly LandmarkPlacement[],
  rng: Rng,
): LevelEnvironmentData {
  const surfaces = new Uint8Array(maze.cols * maze.rows);

  if (blueprint.level === 5) {
    buildLevel5PaperSurfaces(maze, placements, surfaces, rng);
    return {
      surfaces,
      sprinklers: [],
      forkliftSpecs: [],
    };
  }

  if (blueprint.level === 6) {
    buildLevel6IceSurfaces(maze, placements, surfaces, rng);
    return {
      surfaces,
      sprinklers: [],
      forkliftSpecs: [],
    };
  }

  if (isFinalLevel(blueprint.level)) {
    const sprinklers = buildLevel7Sprinklers(maze, surfaces, rng);
    const forkliftSpecs = buildLevel7ForkliftRoutes(maze, rng);
    return {
      surfaces,
      sprinklers,
      forkliftSpecs,
    };
  }

  return {
    surfaces,
    sprinklers: [],
    forkliftSpecs: [],
  };
}
