import { expect, test } from '@playwright/test';
import { computePaddedCameraBounds } from '../../src/game/scenes/hudLayout.ts';
import { LEVEL_BLUEPRINTS } from '../../src/game/world/LevelBlueprints.ts';
import { TILE_SIZE } from '../../src/game/world/types.ts';

// #20: the warehouse camera scrolls past the maze's edge by the HUD's depth, so the outer fire lanes
// can always be brought out from under the badge, minimap and cooldowns. The logical canvas is
// 960x540 on every screen; these two are the screens the issue names.
for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`level 1 camera is padded for the HUD at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/?test=1&seed=41&nofire=1&motion=reduce');
    await page.waitForFunction(() => window.__fireSale?.activeScene === 'TitleScene');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => {
      const fs = window.__fireSale;
      return fs?.activeScene === 'WarehouseScene' && fs.level === 1 && fs.status === 'playing';
    });

    const bounds = await page.evaluate(() => window.__fireSale!.cameraBounds);
    const { cols, rows } = LEVEL_BLUEPRINTS[0];
    expect(bounds).toEqual(computePaddedCameraBounds(cols * TILE_SIZE, rows * TILE_SIZE));
    // The padding is real: the camera may scroll above the maze's top row.
    expect(bounds!.y).toBeLessThan(0);
  });
}
