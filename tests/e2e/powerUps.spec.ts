import { expect, test } from '@playwright/test';
import { startLevel } from './helpers.ts';

// #77, #110: ground pickups fill a third slot from L2 on, and E / F fires it with a ~10 s cooldown.

test('L1 drops no power-ups and the slot starts empty', async ({ page }) => {
  await startLevel(page, 1);
  expect(await page.evaluate(() => window.__fireSale!.powerUpPickups)).toEqual([]);
  expect(await page.evaluate(() => window.__fireSale!.powerUp.tool)).toBeNull();
});

test('L3: pick up a power-up, fire it with E, and it cools down', async ({ page }) => {
  await startLevel(page, 3);

  const pickups = await page.evaluate(() => window.__fireSale!.powerUpPickups);
  expect(pickups.map((p) => p.id).sort()).toEqual(['mini_foam_spritz', 'rotisserie_decoy']);

  const target = pickups[0];
  await page.evaluate(({ col, row }) => window.__fireSale!.debug.placePlayerAt(col, row), target);
  await page.waitForFunction((id) => window.__fireSale!.powerUp.tool === id, target.id);
  expect(await page.evaluate(() => window.__fireSale!.powerUpPickups.length)).toBe(1);

  await page.keyboard.press('e');
  await page.waitForFunction(() => window.__fireSale!.powerUp.uses === 1);
  const afterUse = await page.evaluate(() => window.__fireSale!.powerUp);
  expect(afterUse.cooldownRemaining).toBeGreaterThan(8);

  // Still cooling down: F does nothing.
  await page.keyboard.press('f');
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__fireSale!.powerUp.uses)).toBe(1);
});
