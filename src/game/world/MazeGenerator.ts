import type { Rng } from '../../util/Rng.ts';
import { fireArrivalSteps, seedInitialFires } from './fireSeeding.ts';
import { FIRE_PATTERN, TILE_CODE, type GridCoord, type LevelBlueprint, type MazeData } from './types.ts';
import { isFinalLevel } from './LevelBlueprints.ts';

export interface MazeValidationResult {
  readonly solvable: boolean;
  readonly shortestPathLength: number;
  readonly unreachableAnchors: GridCoord[];
}

const CARDINAL_DIRS: readonly GridCoord[] = [
  { col: 1, row: 0 },
  { col: -1, row: 0 },
  { col: 0, row: 1 },
  { col: 0, row: -1 },
];

type QuadrantKey = 'NW' | 'NE' | 'SW' | 'SE';

interface RectBounds {
  readonly minCol: number;
  readonly maxCol: number;
  readonly minRow: number;
  readonly maxRow: number;
}

function manhattan(a: GridCoord, b: GridCoord): number {
  return Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
}

function isInsideGrid(col: number, row: number, cols: number, rows: number): boolean {
  return col >= 0 && col < cols && row >= 0 && row < rows;
}

function isInsideInterior(col: number, row: number, cols: number, rows: number): boolean {
  return col >= 1 && col <= cols - 2 && row >= 1 && row <= rows - 2;
}

function createIsSolid(cols: number, rows: number, tiles: Uint8Array): (col: number, row: number) => boolean {
  return (col: number, row: number): boolean => {
    if (!isInsideGrid(col, row, cols, rows)) {
      return true;
    }
    const code = tiles[row * cols + col];
    return code === undefined || code === TILE_CODE.WALL || code === TILE_CODE.SHELF;
  };
}

/**
 * Validates that `cake` and all `candidateAnchors` are reachable from `spawn`
 * using 4-connected BFS over non-solid tiles.
 */
export function validateMazeSolvability(maze: MazeData): MazeValidationResult {
  const { cols, rows, spawn, cake, candidateAnchors } = maze;

  if (!isInsideGrid(spawn.col, spawn.row, cols, rows) || maze.isSolid(spawn.col, spawn.row)) {
    return {
      solvable: false,
      shortestPathLength: -1,
      unreachableAnchors: [...candidateAnchors],
    };
  }

  const total = cols * rows;
  const dist = new Int32Array(total).fill(-1);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const startIdx = spawn.row * cols + spawn.col;
  dist[startIdx] = 0;
  queue[tail] = startIdx;
  tail += 1;

  while (head < tail) {
    const currentIdx = queue[head];
    head += 1;
    const col = currentIdx % cols;
    const row = (currentIdx - col) / cols;
    const nextDist = dist[currentIdx] + 1;

    for (const dir of CARDINAL_DIRS) {
      const nc = col + dir.col;
      const nr = row + dir.row;
      if (!isInsideGrid(nc, nr, cols, rows) || maze.isSolid(nc, nr)) {
        continue;
      }
      const nextIdx = nr * cols + nc;
      if (dist[nextIdx] !== -1) {
        continue;
      }
      dist[nextIdx] = nextDist;
      queue[tail] = nextIdx;
      tail += 1;
    }
  }

  const cakeDist = isInsideGrid(cake.col, cake.row, cols, rows) ? dist[cake.row * cols + cake.col] : -1;

  const unreachableAnchors: GridCoord[] = [];
  for (const anchor of candidateAnchors) {
    if (!isInsideGrid(anchor.col, anchor.row, cols, rows)) {
      unreachableAnchors.push(anchor);
      continue;
    }
    if (dist[anchor.row * cols + anchor.col] === -1) {
      unreachableAnchors.push(anchor);
    }
  }

  return {
    solvable: cakeDist >= 0,
    shortestPathLength: cakeDist,
    unreachableAnchors,
  };
}

function populateRackZone(
  tiles: Uint8Array,
  cols: number,
  zone: RectBounds,
  horizontal: boolean,
  crossAisleRate: number,
  rng: Rng,
): void {
  const width = zone.maxCol - zone.minCol + 1;
  const height = zone.maxRow - zone.minRow + 1;
  if (width < 3 || height < 3) {
    return;
  }

  const gapChance = Math.min(0.9, Math.max(0.35, crossAisleRate * 1.75));
  const maxSegLen = Math.max(4, Math.round(9 - crossAisleRate * 7));
  const minSegLen = 3;
  const phase = rng.int(0, 1);

  if (horizontal) {
    // Pick 1..2 shared north-south cross-aisle columns to keep aisles interconnected.
    const sharedCuts = new Set<number>();
    if (width >= 10) {
      const midCut = zone.minCol + Math.floor(width / 2) + rng.int(-2, 2);
      sharedCuts.add(Math.max(zone.minCol + 2, Math.min(zone.maxCol - 3, midCut)));
    }

    for (let r = zone.minRow + phase; r <= zone.maxRow; r += 3) {
      let c = zone.minCol;
      while (c <= zone.maxCol) {
        if (sharedCuts.has(c) || sharedCuts.has(c - 1)) {
          c += 1;
          continue;
        }

        const segLen = rng.int(minSegLen, maxSegLen);
        const segEnd = Math.min(zone.maxCol, c + segLen - 1);
        for (let sc = c; sc <= segEnd; sc += 1) {
          if (sharedCuts.has(sc) || sharedCuts.has(sc - 1)) {
            break;
          }
          tiles[r * cols + sc] = TILE_CODE.SHELF;
          c = sc + 1;
        }

        if (c <= zone.maxCol) {
          if (rng.chance(gapChance)) {
            const gapWidth = rng.chance(0.8) ? 2 : 1;
            c += gapWidth;
          } else {
            c += 1;
          }
        }
      }
    }
  } else {
    // Vertical racks with 2-tile navigable aisles and horizontal cross-aisles.
    const sharedCuts = new Set<number>();
    if (height >= 10) {
      const midCut = zone.minRow + Math.floor(height / 2) + rng.int(-2, 2);
      sharedCuts.add(Math.max(zone.minRow + 2, Math.min(zone.maxRow - 3, midCut)));
    }

    for (let c = zone.minCol + phase; c <= zone.maxCol; c += 3) {
      let r = zone.minRow;
      while (r <= zone.maxRow) {
        if (sharedCuts.has(r) || sharedCuts.has(r - 1)) {
          r += 1;
          continue;
        }

        const segLen = rng.int(minSegLen, maxSegLen);
        const segEnd = Math.min(zone.maxRow, r + segLen - 1);
        for (let sr = r; sr <= segEnd; sr += 1) {
          if (sharedCuts.has(sr) || sharedCuts.has(sr - 1)) {
            break;
          }
          tiles[sr * cols + c] = TILE_CODE.SHELF;
          r = sr + 1;
        }

        if (r <= zone.maxRow) {
          if (rng.chance(gapChance)) {
            const gapWidth = rng.chance(0.8) ? 2 : 1;
            r += gapWidth;
          } else {
            r += 1;
          }
        }
      }
    }
  }
}

function buildWarehouseRacks(tiles: Uint8Array, blueprint: LevelBlueprint, rng: Rng): void {
  const { cols, rows, crossAisleRate } = blueprint;
  // Leave a 2-tile outer perimeter raceway around the warehouse walls.
  const minCol = 3;
  const maxCol = cols - 4;
  const minRow = 3;
  const maxRow = rows - 4;
  const innerWidth = maxCol - minCol + 1;
  const innerHeight = maxRow - minRow + 1;

  const colSplits: RectBounds[] = [];
  if (innerWidth >= 28) {
    const splitCol = minCol + Math.floor(innerWidth / 2) + rng.int(-2, 2);
    colSplits.push({ minCol, maxCol: splitCol - 1, minRow, maxRow });
    colSplits.push({ minCol: splitCol + 2, maxCol, minRow, maxRow });
  } else {
    colSplits.push({ minCol, maxCol, minRow, maxRow });
  }

  const zones: RectBounds[] = [];
  for (const band of colSplits) {
    if (innerHeight >= 22) {
      const splitRow = band.minRow + Math.floor(innerHeight / 2) + rng.int(-2, 2);
      zones.push({
        minCol: band.minCol,
        maxCol: band.maxCol,
        minRow: band.minRow,
        maxRow: splitRow - 1,
      });
      zones.push({
        minCol: band.minCol,
        maxCol: band.maxCol,
        minRow: splitRow + 2,
        maxRow: band.maxRow,
      });
    } else {
      zones.push(band);
    }
  }

  for (let i = 0; i < zones.length; i += 1) {
    const zone = zones[i];
    const zoneW = zone.maxCol - zone.minCol + 1;
    const zoneH = zone.maxRow - zone.minRow + 1;
    const baseHorizProb = zoneW >= zoneH ? 0.65 : 0.35;
    const horizontal =
      zones.length > 1 && i % 2 === 1 ? rng.chance(1 - baseHorizProb) : rng.chance(baseHorizProb);
    populateRackZone(tiles, cols, zone, horizontal, crossAisleRate, rng);
  }
}

function getQuadrantBounds(
  quadrant: QuadrantKey,
  safeBounds: RectBounds,
  marginCol: number,
  marginRow: number,
): RectBounds {
  const { minCol, maxCol, minRow, maxRow } = safeBounds;
  switch (quadrant) {
    case 'NW':
      return {
        minCol,
        maxCol: Math.min(maxCol, minCol + marginCol),
        minRow,
        maxRow: Math.min(maxRow, minRow + marginRow),
      };
    case 'NE':
      return {
        minCol: Math.max(minCol, maxCol - marginCol),
        maxCol,
        minRow,
        maxRow: Math.min(maxRow, minRow + marginRow),
      };
    case 'SW':
      return {
        minCol,
        maxCol: Math.min(maxCol, minCol + marginCol),
        minRow: Math.max(minRow, maxRow - marginRow),
        maxRow,
      };
    case 'SE':
      return {
        minCol: Math.max(minCol, maxCol - marginCol),
        maxCol,
        minRow: Math.max(minRow, maxRow - marginRow),
        maxRow,
      };
  }
}

function getQuadrantCorner(quadrant: QuadrantKey, safeBounds: RectBounds): GridCoord {
  switch (quadrant) {
    case 'NW':
      return { col: safeBounds.minCol, row: safeBounds.minRow };
    case 'NE':
      return { col: safeBounds.maxCol, row: safeBounds.minRow };
    case 'SW':
      return { col: safeBounds.minCol, row: safeBounds.maxRow };
    case 'SE':
      return { col: safeBounds.maxCol, row: safeBounds.maxRow };
  }
}

interface SpawnPick {
  readonly spawn: GridCoord;
  /** Region a cake may occupy: inset from the walls so its clearing bay fits. */
  readonly safeBounds: RectBounds;
  readonly minSpawnToCake: number;
}

/** Level 7's shrinking ring: the cake sits in the centre and the spawn in a random wing. */
function pickRingSpawnAndCake(
  blueprint: LevelBlueprint,
  rng: Rng,
): { readonly spawn: GridCoord; readonly cake: GridCoord } {
  const { cols, rows } = blueprint;
  const cake: GridCoord = {
    col: Math.floor(cols / 2),
    row: Math.floor(rows / 2),
  };
  const wing = rng.pick<QuadrantKey>(['NW', 'NE', 'SW', 'SE']);
  const spawnCol = wing === 'NW' || wing === 'SW' ? rng.int(7, 10) : rng.int(cols - 11, cols - 8);
  const spawnRow = wing === 'NW' || wing === 'NE' ? rng.int(7, 10) : rng.int(rows - 11, rows - 8);
  return {
    spawn: { col: spawnCol, row: spawnRow },
    cake,
  };
}

/** Picks the spawn in the quadrant the fire pattern allows, as before the cake followed the fire. */
function pickSpawn(blueprint: LevelBlueprint, rng: Rng): SpawnPick {
  const { cols, rows, firePattern } = blueprint;

  const colInset = firePattern === FIRE_PATTERN.EAST_WEST_PINCER && cols >= 30 ? 5 : 4;
  const safeBounds: RectBounds = {
    minCol: colInset,
    maxCol: cols - 1 - colInset,
    minRow: 4,
    maxRow: rows - 5,
  };

  let spawnQuadrants: readonly QuadrantKey[];
  if (firePattern === FIRE_PATTERN.WEST_WALL) {
    spawnQuadrants = ['NW', 'SW'];
  } else if (firePattern === FIRE_PATTERN.NORTH_SPARKS) {
    spawnQuadrants = ['SW', 'SE'];
  } else {
    spawnQuadrants = ['NW', 'SW', 'NE', 'SE'];
  }

  const spawnQuad = rng.pick(spawnQuadrants);
  const marginCol = Math.max(1, Math.floor((safeBounds.maxCol - safeBounds.minCol) * 0.22));
  const marginRow = Math.max(1, Math.floor((safeBounds.maxRow - safeBounds.minRow) * 0.22));
  const spawnBox = getQuadrantBounds(spawnQuad, safeBounds, marginCol, marginRow);
  const spawn: GridCoord = {
    col: rng.int(spawnBox.minCol, spawnBox.maxCol),
    row: rng.int(spawnBox.minRow, spawnBox.maxRow),
  };
  return { spawn, safeBounds, minSpawnToCake: Math.floor((cols + rows) * 0.5) };
}

/**
 * Puts the cake where the starting fire arrives last (#11): a multi-source BFS from the tiles
 * `seedInitialFires` lights (spawn protected, no cake yet), over walkable tiles. Prefers tiles at
 * least `minSpawnToCake` from the spawn; ties go to the lowest row, then column.
 *
 * The maze is not final here (dead ends are braided and landmarks placed later) and fire also jumps
 * shelves, so this is the fire's likely course, not its exact one. Running the real engine instead
 * placed the cake no better and cost 8x the time. The cake-time invariant test checks the result on
 * the finished level.
 */
function pickCakeFarthestFromFire(
  tiles: Uint8Array,
  blueprint: LevelBlueprint,
  pick: SpawnPick,
  rng: Rng,
): GridCoord {
  const { cols, rows } = blueprint;
  const { spawn, safeBounds, minSpawnToCake } = pick;
  const draft: MazeData = {
    cols,
    rows,
    tiles,
    spawn,
    cake: spawn,
    shortestPathLength: 0,
    candidateAnchors: [],
    isSolid: createIsSolid(cols, rows, tiles),
  };
  const arrival = fireArrivalSteps(draft, seedInitialFires(draft, blueprint, rng, { spawn }));

  let best: GridCoord | null = null;
  let bestSteps = -1;
  let bestFar: GridCoord | null = null;
  let bestFarSteps = -1;
  for (let r = safeBounds.minRow; r <= safeBounds.maxRow; r += 1) {
    for (let c = safeBounds.minCol; c <= safeBounds.maxCol; c += 1) {
      const steps = arrival[r * cols + c];
      if (steps < 0) {
        continue;
      }
      if (steps > bestSteps) {
        bestSteps = steps;
        best = { col: c, row: r };
      }
      if (steps > bestFarSteps && manhattan(spawn, { col: c, row: r }) >= minSpawnToCake) {
        bestFarSteps = steps;
        bestFar = { col: c, row: r };
      }
    }
  }

  return bestFar ?? best ?? getQuadrantCorner(oppositeQuadrant(spawn, safeBounds), safeBounds);
}

function oppositeQuadrant(point: GridCoord, bounds: RectBounds): QuadrantKey {
  const west = point.col < (bounds.minCol + bounds.maxCol) / 2;
  const north = point.row < (bounds.minRow + bounds.maxRow) / 2;
  if (north) {
    return west ? 'SE' : 'SW';
  }
  return west ? 'NE' : 'NW';
}

function fillSquareBay(
  tiles: Uint8Array,
  cols: number,
  rows: number,
  center: GridCoord,
  radius: number,
  tileCode: number,
): void {
  for (let dr = -radius; dr <= radius; dr += 1) {
    for (let dc = -radius; dc <= radius; dc += 1) {
      const c = center.col + dc;
      const r = center.row + dr;
      if (isInsideInterior(c, r, cols, rows)) {
        tiles[r * cols + c] = tileCode;
      }
    }
  }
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
    if (!isInsideGrid(nc, nr, cols, rows)) {
      continue;
    }
    const code = tiles[nr * cols + nc];
    if (code === TILE_CODE.FLOOR || code === TILE_CODE.CLEARING) {
      count += 1;
    }
  }
  return count;
}

/**
 * Eliminates 1-tile dead-end pockets by opening an adjacent interior shelf
 * tile into a loop (never touching outer walls or clearing tiles).
 */
function braidDeadEnds(tiles: Uint8Array, cols: number, rows: number, rng: Rng): void {
  const maxPasses = cols * rows;
  for (let pass = 0; pass < maxPasses; pass += 1) {
    const deadEnds: GridCoord[] = [];
    for (let r = 1; r <= rows - 2; r += 1) {
      for (let c = 1; c <= cols - 2; c += 1) {
        const code = tiles[r * cols + c];
        if (code !== TILE_CODE.FLOOR && code !== TILE_CODE.CLEARING) {
          continue;
        }
        if (countWalkableNeighbors(tiles, cols, rows, c, r) < 2) {
          deadEnds.push({ col: c, row: r });
        }
      }
    }

    if (deadEnds.length === 0) {
      break;
    }

    const ordered = rng.shuffle(deadEnds);
    let modified = false;
    for (const cell of ordered) {
      if (countWalkableNeighbors(tiles, cols, rows, cell.col, cell.row) >= 2) {
        continue;
      }

      const shelfCandidates: GridCoord[] = [];
      const loopCandidates: GridCoord[] = [];
      for (const dir of CARDINAL_DIRS) {
        const nc = cell.col + dir.col;
        const nr = cell.row + dir.row;
        if (!isInsideInterior(nc, nr, cols, rows)) {
          continue;
        }
        if (tiles[nr * cols + nc] !== TILE_CODE.SHELF) {
          continue;
        }
        shelfCandidates.push({ col: nc, row: nr });
        // Prefer opening a shelf that already touches another walkable cell.
        if (countWalkableNeighbors(tiles, cols, rows, nc, nr) >= 2) {
          loopCandidates.push({ col: nc, row: nr });
        }
      }

      const pool = loopCandidates.length > 0 ? loopCandidates : shelfCandidates;
      if (pool.length > 0) {
        const chosen = rng.pick(pool);
        tiles[chosen.row * cols + chosen.col] = TILE_CODE.FLOOR;
        modified = true;
      }
    }

    if (!modified) {
      break;
    }
  }
}

function selectCandidateAnchors(
  tiles: Uint8Array,
  blueprint: LevelBlueprint,
  spawn: GridCoord,
  cake: GridCoord,
  rng: Rng,
): GridCoord[] {
  const { cols, rows, level } = blueprint;
  const eligible: GridCoord[] = [];

  for (let r = 1; r <= rows - 2; r += 1) {
    for (let c = 1; c <= cols - 2; c += 1) {
      if (tiles[r * cols + c] !== TILE_CODE.FLOOR) {
        continue;
      }
      const coord: GridCoord = { col: c, row: r };
      if (manhattan(coord, spawn) < 5) {
        continue;
      }
      if (manhattan(coord, cake) < 4) {
        continue;
      }
      eligible.push(coord);
    }
  }

  const targetCount = Math.min(24, 8 + (level - 1) * 2 + (isFinalLevel(level) ? 4 : 0));

  let best: GridCoord[] = [];
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const shuffled = rng.shuffle(eligible);
    const chosen: GridCoord[] = [];
    for (const candidate of shuffled) {
      let tooClose = false;
      for (const existing of chosen) {
        if (manhattan(candidate, existing) < 4) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        chosen.push(candidate);
        if (chosen.length >= targetCount) {
          return chosen;
        }
      }
    }
    if (chosen.length > best.length) {
      best = chosen;
    }
    if (best.length >= 8) {
      break;
    }
  }

  return best;
}

/**
 * Carves a minimum-shelf-break 1-tile FLOOR corridor from `spawn` to `target`
 * via 0-1 BFS (FLOOR/CLEARING cost 0, interior SHELF cost 1, WALL impassable).
 */
function carveMinimalCorridor(
  tiles: Uint8Array,
  cols: number,
  rows: number,
  spawn: GridCoord,
  target: GridCoord,
): boolean {
  const total = cols * rows;
  const cost = new Int32Array(total).fill(0x3f3f3f3f);
  const parent = new Int32Array(total).fill(-1);
  // 0-1 BFS deque backed by circular buffer
  const deque = new Int32Array(total * 2);
  let head = total;
  let tail = total;

  const startIdx = spawn.row * cols + spawn.col;
  const targetIdx = target.row * cols + target.col;
  cost[startIdx] = 0;
  deque[tail] = startIdx;
  tail += 1;

  while (head < tail) {
    const cur = deque[head];
    head += 1;
    if (cur === targetIdx) {
      break;
    }

    const col = cur % cols;
    const row = (cur - col) / cols;
    const curCost = cost[cur];

    for (const dir of CARDINAL_DIRS) {
      const nc = col + dir.col;
      const nr = row + dir.row;
      if (!isInsideInterior(nc, nr, cols, rows)) {
        continue;
      }
      const nextIdx = nr * cols + nc;
      const tile = tiles[nextIdx];
      if (tile === TILE_CODE.WALL) {
        continue;
      }
      const stepCost = tile === TILE_CODE.SHELF ? 1 : 0;
      const nextCost = curCost + stepCost;
      if (nextCost < cost[nextIdx]) {
        cost[nextIdx] = nextCost;
        parent[nextIdx] = cur;
        if (stepCost === 0) {
          head -= 1;
          deque[head] = nextIdx;
        } else {
          deque[tail] = nextIdx;
          tail += 1;
        }
      }
    }
  }

  if (parent[targetIdx] === -1 && targetIdx !== startIdx) {
    return false;
  }

  let carved = false;
  let trace = targetIdx;
  while (trace !== -1 && trace !== startIdx) {
    if (tiles[trace] === TILE_CODE.SHELF) {
      tiles[trace] = TILE_CODE.FLOOR;
      carved = true;
    }
    trace = parent[trace];
  }
  return carved;
}

/**
 * Generates a deterministic wholesale-club warehouse maze for the given
 * `LevelBlueprint` and seeded `Rng`, guaranteeing solvability and braided loops.
 */
export function generateMaze(blueprint: LevelBlueprint, rng: Rng): MazeData {
  const { cols, rows, firePattern } = blueprint;
  const tiles = new Uint8Array(cols * rows);

  // 1. Perimeter walls and walkable interior floor.
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const isPerimeter = c === 0 || c === cols - 1 || r === 0 || r === rows - 1;
      tiles[r * cols + c] = isPerimeter ? TILE_CODE.WALL : TILE_CODE.FLOOR;
    }
  }

  // 2. Parallel shelving racks with 2-tile aisles and cross-aisles.
  buildWarehouseRacks(tiles, blueprint, rng);

  // 3. Place spawn and cake, then clear their guaranteed bays. Outside the shrinking ring the cake
  //    goes where the starting fire arrives last, so it is the last thing to burn (#11).
  let spawn: GridCoord;
  let cake: GridCoord;
  if (firePattern === FIRE_PATTERN.SHRINKING_RING) {
    ({ spawn, cake } = pickRingSpawnAndCake(blueprint, rng));
    fillSquareBay(tiles, cols, rows, cake, 2, TILE_CODE.FLOOR);
    fillSquareBay(tiles, cols, rows, spawn, 1, TILE_CODE.FLOOR);
  } else {
    const pick = pickSpawn(blueprint, rng);
    spawn = pick.spawn;
    fillSquareBay(tiles, cols, rows, spawn, 1, TILE_CODE.FLOOR);
    cake = pickCakeFarthestFromFire(tiles, blueprint, pick, rng.fork('cake-fire'));
  }
  fillSquareBay(tiles, cols, rows, cake, 1, TILE_CODE.CLEARING);

  // 4. Braid 1-tile dead-end pockets into loops.
  braidDeadEnds(tiles, cols, rows, rng);

  // 5. Select spaced walkable candidate anchors for stray cats / pickups.
  const candidateAnchors = selectCandidateAnchors(tiles, blueprint, spawn, cake, rng);

  const isSolid = createIsSolid(cols, rows, tiles);

  // 6. Validate solvability via BFS; carve minimal shelf corridors if needed.
  let validation = validateMazeSolvability({
    cols,
    rows,
    tiles,
    spawn,
    cake,
    shortestPathLength: 0,
    candidateAnchors,
    isSolid,
  });

  let repairBudget = cols * rows;
  while ((!validation.solvable || validation.unreachableAnchors.length > 0) && repairBudget > 0) {
    repairBudget -= 1;
    const target = !validation.solvable ? cake : validation.unreachableAnchors[0];
    const carved = carveMinimalCorridor(tiles, cols, rows, spawn, target);
    if (!carved) {
      break;
    }
    braidDeadEnds(tiles, cols, rows, rng);
    validation = validateMazeSolvability({
      cols,
      rows,
      tiles,
      spawn,
      cake,
      shortestPathLength: 0,
      candidateAnchors,
      isSolid,
    });
  }

  return {
    cols,
    rows,
    tiles,
    spawn,
    cake,
    shortestPathLength: validation.shortestPathLength,
    candidateAnchors,
    isSolid,
  };
}
