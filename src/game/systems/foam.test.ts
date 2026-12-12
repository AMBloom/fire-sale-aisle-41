import { describe, expect, it } from 'vitest';
import type { GridCoord, WorldPoint } from '../world/types.ts';
import { coneCells, douseArea, radiusCells } from './foam.ts';

const key = ({ col, row }: GridCoord): string => `${col},${row}`;
const keySet = (cells: readonly GridCoord[]): Set<string> => new Set(cells.map(key));

/** The Free Sample blast exactly as SampleElder.applyFoamBlast computed it before foam.ts. */
function legacyFreeSampleCells(origin: GridCoord, facing: WorldPoint): Set<string> {
  const out = new Set<string>();
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      out.add(key({ col: origin.col + dc, row: origin.row + dr }));
    }
  }
  const fMag = Math.hypot(facing.x, facing.y);
  const fx = fMag > 1e-5 ? facing.x / fMag : 0;
  const fy = fMag > 1e-5 ? facing.y / fMag : 1;
  for (let step = 0; step <= 5; step += 1) {
    for (let spread = -1; spread <= 1; spread += 1) {
      out.add(
        key({
          col: Math.round(origin.col + fx * step + -fy * spread),
          row: Math.round(origin.row + fy * step + fx * spread),
        }),
      );
    }
  }
  return out;
}

describe('radiusCells', () => {
  it('returns the (2r+1)^2 square around the origin', () => {
    const cells = radiusCells({ col: 4, row: 7 }, 1);
    expect(cells).toHaveLength(9);
    expect(keySet(cells)).toEqual(new Set(['3,6', '4,6', '5,6', '3,7', '4,7', '5,7', '3,8', '4,8', '5,8']));
  });

  it('is just the origin at radius 0', () => {
    expect(radiusCells({ col: 2, row: 2 }, 0)).toEqual([{ col: 2, row: 2 }]);
  });
});

describe('coneCells', () => {
  it('widens a facing-right spritz cone: 1 wide at steps 0-1, 3 wide at steps 2-3', () => {
    const cells = coneCells({ col: 10, row: 10 }, { x: 1, y: 0 }, 3, (s) => (s >= 2 ? 1 : 0));
    expect(keySet(cells)).toEqual(
      new Set(['10,10', '11,10', '12,9', '12,10', '12,11', '13,9', '13,10', '13,11']),
    );
  });

  it('points down when facing is zero', () => {
    const cells = coneCells({ col: 0, row: 0 }, { x: 0, y: 0 }, 2, () => 0);
    expect(cells).toEqual([
      { col: 0, row: 0 },
      { col: 0, row: 1 },
      { col: 0, row: 2 },
    ]);
  });

  it('keeps the Free Sample blast identical to the old SampleElder code', () => {
    const origin = { col: 12, row: 9 };
    const facings: WorldPoint[] = [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 },
      { x: 0.7, y: 0.7 },
      { x: -0.3, y: 0.9 },
      { x: 0, y: 0 },
    ];
    for (const facing of facings) {
      const now = keySet([...radiusCells(origin, 1), ...coneCells(origin, facing, 5, () => 1)]);
      expect(now).toEqual(legacyFreeSampleCells(origin, facing));
    }
  });
});

describe('douseArea', () => {
  it('wets each distinct cell once', () => {
    const wet: string[] = [];
    douseArea({ setWet: (col, row) => (wet.push(`${col},${row}`), true) }, [
      { col: 1, row: 1 },
      { col: 2, row: 1 },
      { col: 1, row: 1 },
    ]);
    expect(wet).toEqual(['1,1', '2,1']);
  });
});
