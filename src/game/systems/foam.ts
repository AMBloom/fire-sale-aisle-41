import type { GridCoord, WorldPoint } from '../world/types.ts';

/** Anything foam can soak: `FireEngine` in the game, a stub in tests. */
export interface Wettable {
  setWet(col: number, row: number): boolean;
}

/** The square of cells within `r` tiles of `origin` (Chebyshev distance), row by row. */
export function radiusCells(origin: GridCoord, r: number): GridCoord[] {
  const cells: GridCoord[] = [];
  for (let dr = -r; dr <= r; dr += 1) {
    for (let dc = -r; dc <= r; dc += 1) {
      cells.push({ col: origin.col + dc, row: origin.row + dr });
    }
  }
  return cells;
}

/**
 * Cells along `facing` from `origin`, steps 0 to `length` inclusive, spread sideways by
 * `halfWidthAt(step)` tiles on each side. A zero facing points down, like Brandon's default.
 */
export function coneCells(
  origin: GridCoord,
  facing: WorldPoint,
  length: number,
  halfWidthAt: (step: number) => number,
): GridCoord[] {
  const mag = Math.hypot(facing.x, facing.y);
  const fx = mag > 1e-5 ? facing.x / mag : 0;
  const fy = mag > 1e-5 ? facing.y / mag : 1;
  const perpX = -fy;
  const perpY = fx;

  const cells: GridCoord[] = [];
  for (let step = 0; step <= length; step += 1) {
    const centerCol = origin.col + fx * step;
    const centerRow = origin.row + fy * step;
    const half = halfWidthAt(step);
    for (let spread = -half; spread <= half; spread += 1) {
      cells.push({
        col: Math.round(centerCol + perpX * spread),
        row: Math.round(centerRow + perpY * spread),
      });
    }
  }
  return cells;
}

/** Wets every cell once, skipping repeats. */
export function douseArea(target: Wettable, cells: readonly GridCoord[]): void {
  const seen = new Set<string>();
  for (const { col, row } of cells) {
    const key = `${col},${row}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    target.setWet(col, row);
  }
}
