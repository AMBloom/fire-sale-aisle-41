import { describe, expect, it } from 'vitest';
import { GAME_HEIGHT, GAME_WIDTH } from '../viewport.ts';
import { LEVEL_BLUEPRINTS } from '../world/LevelBlueprints.ts';
import { TILE_SIZE } from '../world/types.ts';
import {
  computePaddedCameraBounds,
  HUD_PANELS,
  HUD_SAFE_INSETS,
  type CameraBounds,
  type HudPanelRect,
} from './hudLayout.ts';

const SAMPLE_STEP_PX = 8;

function overlapsAnyPanel(x: number, y: number, size: number, panels: readonly HudPanelRect[]): boolean {
  return panels.some((p) => x < p.x + p.w && x + size > p.x && y < p.y + p.h && y + size > p.y);
}

/** Screen positions a world coordinate can take as the camera scrolls within `[min, max]`. */
function reachableScreen(world: number, scrollMin: number, scrollMax: number, viewport: number): number[] {
  const lo = Math.max(0, world - scrollMax);
  const hi = Math.min(viewport - TILE_SIZE, world - scrollMin);
  const out: number[] = [];
  for (let s = lo; s <= hi; s += SAMPLE_STEP_PX) {
    out.push(s);
  }
  if (hi >= lo) {
    out.push(hi);
  }
  return out;
}

/** True when some camera position inside `bounds` shows the tile fully on screen and clear of the HUD. */
function tileCanBeUncovered(col: number, row: number, bounds: CameraBounds): boolean {
  const xs = reachableScreen(col * TILE_SIZE, bounds.x, bounds.x + bounds.width - GAME_WIDTH, GAME_WIDTH);
  const ys = reachableScreen(row * TILE_SIZE, bounds.y, bounds.y + bounds.height - GAME_HEIGHT, GAME_HEIGHT);
  return xs.some((sx) => ys.some((sy) => !overlapsAnyPanel(sx, sy, TILE_SIZE, HUD_PANELS)));
}

function edgeTiles(cols: number, rows: number): Array<[number, number]> {
  const tiles: Array<[number, number]> = [];
  for (let c = 0; c < cols; c += 1) {
    tiles.push([c, 0], [c, rows - 1]);
  }
  for (let r = 1; r < rows - 1; r += 1) {
    tiles.push([0, r], [cols - 1, r]);
  }
  return tiles;
}

describe('HUD safe insets (#20)', () => {
  it('every always-on panel sits on screen and within its edge inset', () => {
    for (const p of HUD_PANELS) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x + p.w).toBeLessThanOrEqual(GAME_WIDTH);
      expect(p.y + p.h).toBeLessThanOrEqual(GAME_HEIGHT);
      const reach = {
        top: p.y + p.h,
        bottom: GAME_HEIGHT - p.y,
        left: p.x + p.w,
        right: GAME_WIDTH - p.x,
      }[p.edge];
      expect(reach, p.id).toBeLessThanOrEqual(HUD_SAFE_INSETS[p.edge]);
    }
  });

  it('keeps the current numbers: badge on top, minimap column on the right, cooldowns below', () => {
    expect(HUD_SAFE_INSETS).toEqual({ top: 80, right: 194, bottom: 72, left: 0 });
  });

  it('pads the camera by the insets and stays integer', () => {
    const b = computePaddedCameraBounds(2000, 1500);
    expect(b).toEqual({ x: 0, y: -80, width: 2000 + 194, height: 1500 + 80 + 72 });
    for (const v of Object.values(b)) {
      expect(Number.isInteger(v)).toBe(true);
    }
  });

  it('centres a padded world smaller than the viewport', () => {
    const b = computePaddedCameraBounds(400, 300);
    expect(b.width).toBe(GAME_WIDTH);
    expect(b.height).toBe(GAME_HEIGHT);
    expect(b.x).toBe(-Math.round((GAME_WIDTH - (400 + 194)) / 2));
    expect(b.y).toBe(-80 - Math.round((GAME_HEIGHT - (300 + 80 + 72)) / 2));
  });

  it.each(LEVEL_BLUEPRINTS.map((bp, i) => [i + 1, bp.cols, bp.rows] as const))(
    'level %i: every edge tile can be scrolled out from under the HUD',
    (_level, cols, rows) => {
      const bounds = computePaddedCameraBounds(cols * TILE_SIZE, rows * TILE_SIZE);
      const hidden = edgeTiles(cols, rows).filter(([c, r]) => !tileCanBeUncovered(c, r, bounds));
      expect(hidden).toEqual([]);
    },
  );

  it('the old unpadded bounds did hide edge tiles (the bug this pins)', () => {
    const { cols, rows } = LEVEL_BLUEPRINTS[3];
    const unpadded = computePaddedCameraBounds(cols * TILE_SIZE, rows * TILE_SIZE, {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    });
    const hidden = edgeTiles(cols, rows).filter(([c, r]) => !tileCanBeUncovered(c, r, unpadded));
    expect(hidden.length).toBeGreaterThan(0);
  });
});
