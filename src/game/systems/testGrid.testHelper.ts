import type { SolidTileLookup } from './cartPhysics.ts';

/** A solid-tile lookup where exactly the listed [col, row] cells are walls. */
export function makeGridSolidLookup(solidCells: ReadonlyArray<readonly [number, number]>): SolidTileLookup {
  const keys = new Set(solidCells.map(([c, r]) => `${c},${r}`));
  return (col: number, row: number) => keys.has(`${col},${row}`);
}
