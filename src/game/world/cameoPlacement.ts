import type { Rng } from '../../util/Rng.ts';
import type { CameoSpec } from '../data/cameos.ts';
import { fireArrivalSteps, seedInitialFires } from './fireSeeding.ts';
import type { LandmarkPlacement } from './landmarkPlacement.ts';
import { validateMazeSolvability } from './MazeGenerator.ts';
import { FIRE_STATE, TILE_CODE, type GridCoord, type LevelBlueprint, type MazeData } from './types.ts';

export interface CameoPlacement {
  readonly cameoId: string;
  readonly spec: CameoSpec;
  readonly col: number;
  readonly row: number;
  readonly widthTiles: 1 | 2;
  readonly heightTiles: 1 | 2;
}

interface CandidateCell {
  readonly col: number;
  readonly row: number;
  readonly touchesInitialFlame: boolean;
  readonly touchesInitialSeed: boolean;
  readonly inCornerZone: boolean;
  readonly minArrival: number;
  readonly cornerDist: number;
  readonly northCornerDist: number;
  readonly adjacentShelves: number;
}

const CARDINAL_DIRS: readonly GridCoord[] = [
  { col: 1, row: 0 },
  { col: -1, row: 0 },
  { col: 0, row: 1 },
  { col: 0, row: -1 },
];

const SPAWN_CLEARANCE = 2;
const CAKE_CLEARANCE = 2;
const ANCHOR_CLEARANCE = 1;
const INITIAL_CAKE_FALLBACK_ARRIVAL = 999;

function isWalkableCode(code: number | undefined): boolean {
  return code === TILE_CODE.FLOOR || code === TILE_CODE.CLEARING;
}

function createCombinedIsSolid(
  cols: number,
  rows: number,
  scratchTiles: Uint8Array,
  baseIsSolid: (col: number, row: number) => boolean,
): (col: number, row: number) => boolean {
  return (col: number, row: number): boolean => {
    if (col < 0 || col >= cols || row < 0 || row >= rows) {
      return true;
    }
    if (baseIsSolid(col, row)) {
      return true;
    }
    const code = scratchTiles[row * cols + col];
    return code === undefined || code === TILE_CODE.WALL || code === TILE_CODE.SHELF;
  };
}

function overlapsOrTouchesCoord(
  c: number,
  r: number,
  w: number,
  h: number,
  target: GridCoord,
  clearance: number,
): boolean {
  for (let dr = 0; dr < h; dr += 1) {
    for (let dc = 0; dc < w; dc += 1) {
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
  w: number,
  h: number,
): boolean {
  const minC = Math.max(0, c - 1);
  const maxC = Math.min(cols - 1, c + w);
  const minR = Math.max(0, r - 1);
  const maxR = Math.min(rows - 1, r + h);
  for (let row = minR; row <= maxR; row += 1) {
    for (let col = minC; col <= maxC; col += 1) {
      if (tiles[row * cols + col] === TILE_CODE.CLEARING) {
        return true;
      }
    }
  }
  return false;
}

function rectsWithinGap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  minGap: number,
): boolean {
  return ax < bx + bw + minGap && ax + aw + minGap > bx && ay < by + bh + minGap && ay + ah + minGap > by;
}

function createsLocalDeadEnd(
  scratch: Uint8Array,
  cols: number,
  rows: number,
  c: number,
  r: number,
  w: number,
  h: number,
): boolean {
  const minC = Math.max(1, c - 1);
  const maxC = Math.min(cols - 2, c + w);
  const minR = Math.max(1, r - 1);
  const maxR = Math.min(rows - 2, r + h);

  for (let row = minR; row <= maxR; row += 1) {
    for (let col = minC; col <= maxC; col += 1) {
      if (!isWalkableCode(scratch[row * cols + col])) {
        continue;
      }
      let neighbors = 0;
      for (const dir of CARDINAL_DIRS) {
        const nc = col + dir.col;
        const nr = row + dir.row;
        if (nc >= 0 && nc < cols && nr >= 0 && nr < rows && isWalkableCode(scratch[nr * cols + nc])) {
          neighbors += 1;
        }
      }
      if (neighbors < 2) {
        return true;
      }
    }
  }
  return false;
}

function isFootprintClear(
  maze: MazeData,
  workingTiles: Uint8Array,
  landmarks: readonly LandmarkPlacement[],
  chosen: readonly CameoPlacement[],
  spec: CameoSpec,
  c: number,
  r: number,
): boolean {
  const { cols, rows, spawn, cake, candidateAnchors } = maze;
  const w = spec.widthTiles;
  const h = spec.heightTiles;

  // Cameo footprint sits strictly on clean interior floor tiles so FireEngine can burn onto it.
  for (let dr = 0; dr < h; dr += 1) {
    for (let dc = 0; dc < w; dc += 1) {
      const col = c + dc;
      const row = r + dr;
      if (workingTiles[row * cols + col] !== TILE_CODE.FLOOR || maze.isSolid(col, row)) {
        return false;
      }
    }
  }

  if (overlapsOrTouchesCoord(c, r, w, h, spawn, SPAWN_CLEARANCE)) {
    return false;
  }
  if (overlapsOrTouchesCoord(c, r, w, h, cake, CAKE_CLEARANCE)) {
    return false;
  }
  if (touchesClearingTile(workingTiles, cols, rows, c, r, w, h)) {
    return false;
  }

  for (const anchor of candidateAnchors) {
    if (overlapsOrTouchesCoord(c, r, w, h, anchor, ANCHOR_CLEARANCE)) {
      return false;
    }
  }

  for (const lm of landmarks) {
    if (rectsWithinGap(c, r, w, h, lm.col, lm.row, lm.widthTiles, lm.heightTiles, 1)) {
      return false;
    }
  }

  for (const existing of chosen) {
    if (
      rectsWithinGap(c, r, w, h, existing.col, existing.row, existing.widthTiles, existing.heightTiles, 1)
    ) {
      return false;
    }
  }

  return true;
}

function passesSolidValidation(
  maze: MazeData,
  workingTiles: Uint8Array,
  spec: CameoSpec,
  c: number,
  r: number,
): boolean {
  if (!spec.solid) {
    return true;
  }
  const { cols, rows, spawn, cake, candidateAnchors } = maze;
  const w = spec.widthTiles;
  const h = spec.heightTiles;
  const scratch = new Uint8Array(workingTiles);
  for (let dr = 0; dr < h; dr += 1) {
    for (let dc = 0; dc < w; dc += 1) {
      scratch[(r + dr) * cols + (c + dc)] = TILE_CODE.SHELF;
    }
  }
  if (createsLocalDeadEnd(scratch, cols, rows, c, r, w, h)) {
    return false;
  }
  const validation = validateMazeSolvability({
    cols,
    rows,
    tiles: scratch,
    spawn,
    cake,
    shortestPathLength: 0,
    candidateAnchors,
    isSolid: createCombinedIsSolid(cols, rows, scratch, (sc, sr) => maze.isSolid(sc, sr)),
  });
  return validation.solvable && validation.unreachableAnchors.length === 0;
}

function buildCandidateMetrics(
  maze: MazeData,
  c: number,
  r: number,
  spec: CameoSpec,
  initialFlameSet: ReadonlySet<number>,
  initialSeedSet: ReadonlySet<number>,
  arrivalSteps: Int32Array,
): CandidateCell {
  const { cols, rows, tiles } = maze;
  const w = spec.widthTiles;
  const h = spec.heightTiles;

  let touchesInitialFlame = false;
  let touchesInitialSeed = false;
  let adjacentShelves = 0;

  for (let row = Math.max(0, r - 1); row <= Math.min(rows - 1, r + h); row += 1) {
    for (let col = Math.max(0, c - 1); col <= Math.min(cols - 1, c + w); col += 1) {
      const idx = row * cols + col;
      if (initialFlameSet.has(idx)) {
        touchesInitialFlame = true;
      }
      if (initialSeedSet.has(idx)) {
        touchesInitialSeed = true;
      }
      const insideFootprint = col >= c && col < c + w && row >= r && row < r + h;
      if (!insideFootprint && tiles[idx] === TILE_CODE.SHELF) {
        adjacentShelves += 1;
      }
    }
  }

  let minArrival = INITIAL_CAKE_FALLBACK_ARRIVAL;
  for (let dr = 0; dr < h; dr += 1) {
    for (let dc = 0; dc < w; dc += 1) {
      const step = arrivalSteps[(r + dr) * cols + (c + dc)];
      if (step >= 0 && step < minArrival) {
        minArrival = step;
      }
    }
  }

  const nwDist = Math.abs(c - 1) + Math.abs(r - 1);
  const neDist = Math.abs(cols - 2 - (c + w - 1)) + Math.abs(r - 1);
  const swDist = Math.abs(c - 1) + Math.abs(rows - 2 - (r + h - 1));
  const seDist = Math.abs(cols - 2 - (c + w - 1)) + Math.abs(rows - 2 - (r + h - 1));

  const northCornerDist = Math.min(nwDist, neDist);
  const cornerDist = Math.min(northCornerDist, swDist, seDist);
  const inCornerZone =
    (c <= Math.floor(cols * 0.35) || c + w >= Math.ceil(cols * 0.65)) &&
    (r <= Math.floor(rows * 0.35) || r + h >= Math.ceil(rows * 0.65));

  return {
    col: c,
    row: r,
    touchesInitialFlame,
    touchesInitialSeed,
    inCornerZone,
    minArrival,
    cornerDist,
    northCornerDist,
    adjacentShelves,
  };
}

function orderCandidatesForStrategy(shuffled: readonly CandidateCell[], spec: CameoSpec): CandidateCell[] {
  if (shuffled.length === 0) {
    return [];
  }

  if (spec.placement === 'fast_burn_corner') {
    const tier1 = shuffled
      .filter(
        (cand) =>
          cand.inCornerZone && !cand.touchesInitialFlame && !cand.touchesInitialSeed && cand.minArrival >= 2,
      )
      .sort((a, b) => a.minArrival * 3 + a.cornerDist - (b.minArrival * 3 + b.cornerDist));
    const tier1Set = new Set(tier1);

    const tier2 = shuffled
      .filter((cand) => !tier1Set.has(cand) && !cand.touchesInitialFlame && cand.minArrival >= 1)
      .sort((a, b) => a.minArrival * 3 + a.cornerDist - (b.minArrival * 3 + b.cornerDist));
    const tier2Set = new Set(tier2);

    const tier3 = shuffled
      .filter((cand) => !tier1Set.has(cand) && !tier2Set.has(cand) && !cand.touchesInitialFlame)
      .sort((a, b) => a.cornerDist - b.cornerDist);
    const tier3Set = new Set(tier3);

    const rest = shuffled.filter((cand) => !tier1Set.has(cand) && !tier2Set.has(cand) && !tier3Set.has(cand));
    return [...tier1, ...tier2, ...tier3, ...rest];
  }

  if (spec.placement === 'north_corner') {
    const calm = shuffled
      .filter((cand) => !cand.touchesInitialFlame)
      .sort((a, b) => a.northCornerDist + a.row * 2 - (b.northCornerDist + b.row * 2));
    const calmSet = new Set(calm);
    return [...calm, ...shuffled.filter((cand) => !calmSet.has(cand))];
  }

  const alcoves = shuffled
    .filter((cand) => !cand.touchesInitialFlame)
    .sort((a, b) => b.adjacentShelves - a.adjacentShelves);
  const alcoveSet = new Set(alcoves);
  return [...alcoves, ...shuffled.filter((cand) => !alcoveSet.has(cand))];
}

/**
 * Purely selects deterministic cameo placements for a level without mutating `maze`.
 * Uses a dedicated cameo RNG stream so existing level entities stay seed-invariant.
 */
export function selectCameoPlacements(
  maze: MazeData,
  blueprint: LevelBlueprint,
  landmarks: readonly LandmarkPlacement[],
  specs: readonly CameoSpec[],
  rng: Rng,
): CameoPlacement[] {
  if (specs.length === 0) {
    return [];
  }

  const probeSeeds = seedInitialFires(maze, blueprint, rng.fork('fire-probe'));
  const arrivalSteps = fireArrivalSteps(maze, probeSeeds);
  const initialFlameSet = new Set<number>();
  const initialSeedSet = new Set<number>();
  for (const seed of probeSeeds) {
    initialSeedSet.add(seed.idx);
    if (seed.state === FIRE_STATE.FLAME) {
      initialFlameSet.add(seed.idx);
    }
  }

  const { cols, rows } = maze;
  const workingTiles = new Uint8Array(maze.tiles);
  const placements: CameoPlacement[] = [];

  for (const spec of specs) {
    const w = spec.widthTiles;
    const h = spec.heightTiles;
    const valid: CandidateCell[] = [];

    for (let r = 1; r <= rows - 1 - h; r += 1) {
      for (let c = 1; c <= cols - 1 - w; c += 1) {
        if (!isFootprintClear(maze, workingTiles, landmarks, placements, spec, c, r)) {
          continue;
        }
        valid.push(buildCandidateMetrics(maze, c, r, spec, initialFlameSet, initialSeedSet, arrivalSteps));
      }
    }

    const ranked = orderCandidatesForStrategy(rng.shuffle(valid), spec);
    const picked = ranked.find((cand) => passesSolidValidation(maze, workingTiles, spec, cand.col, cand.row));
    if (!picked) {
      continue;
    }

    const placement: CameoPlacement = {
      cameoId: spec.id,
      spec,
      col: picked.col,
      row: picked.row,
      widthTiles: w,
      heightTiles: h,
    };
    placements.push(placement);

    if (spec.solid) {
      for (let dr = 0; dr < h; dr += 1) {
        for (let dc = 0; dc < w; dc += 1) {
          workingTiles[(picked.row + dr) * cols + (picked.col + dc)] = TILE_CODE.SHELF;
        }
      }
    }
  }

  return placements;
}

/** True when any solid cameo covers grid tile `(col, row)`. */
export function isCameoSolidAt(col: number, row: number, placements: readonly CameoPlacement[]): boolean {
  for (const placement of placements) {
    if (!placement.spec.solid) {
      continue;
    }
    if (
      col >= placement.col &&
      col < placement.col + placement.widthTiles &&
      row >= placement.row &&
      row < placement.row + placement.heightTiles
    ) {
      return true;
    }
  }
  return false;
}

/** Returns the cameo placement covering grid tile `(col, row)`, or null. */
export function cameoAt(
  col: number,
  row: number,
  placements: readonly CameoPlacement[],
): CameoPlacement | null {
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
