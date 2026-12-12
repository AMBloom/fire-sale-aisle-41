import { expect, test, type Page } from '@playwright/test';

// #77: ground pickups fill a third slot from L2 on, and Q / F fires it with a ~10 s cooldown.

async function startLevel(page: Page, level: number): Promise<void> {
  await page.goto(`/?test=1&level=${level}&seed=41&nofire=1&motion=reduce`);
  await page.waitForFunction(() => window.__fireSale?.activeScene === 'TitleScene');
  await page.keyboard.press('Enter');
  await page.waitForFunction((n) => {
    const fs = window.__fireSale;
    return fs?.activeScene === 'WarehouseScene' && fs.level === n && fs.status === 'playing';
  }, level);
  // The first visit opens Forty's intercom; press Enter until it closes.
  for (let i = 0; i < 12; i += 1) {
    if (!(await page.evaluate(() => window.__fireSale!.dialogueActive))) {
      return;
    }
    await page.keyboard.press('Enter');
    await page.waitForTimeout(120);
  }
  throw new Error('intro dialogue did not close');
}

test('L1 drops no power-ups and the slot starts empty', async ({ page }) => {
  await startLevel(page, 1);
  expect(await page.evaluate(() => window.__fireSale!.powerUpPickups)).toEqual([]);
  expect(await page.evaluate(() => window.__fireSale!.powerUp.tool)).toBeNull();
});

test('L3: pick up a power-up, fire it with Q, and it cools down', async ({ page }) => {
  await startLevel(page, 3);

  const pickups = await page.evaluate(() => window.__fireSale!.powerUpPickups);
  expect(pickups.map((p) => p.id).sort()).toEqual(['mini_foam_spritz', 'rotisserie_decoy']);

  const target = pickups[0];
  await page.evaluate(({ col, row }) => window.__fireSale!.debug.placePlayerAt(col, row), target);
  await page.waitForFunction((id) => window.__fireSale!.powerUp.tool === id, target.id);
  expect(await page.evaluate(() => window.__fireSale!.powerUpPickups.length)).toBe(1);

  await page.keyboard.press('q');
  await page.waitForFunction(() => window.__fireSale!.powerUp.uses === 1);
  const afterUse = await page.evaluate(() => window.__fireSale!.powerUp);
  expect(afterUse.cooldownRemaining).toBeGreaterThan(8);

  // Still cooling down: F does nothing.
  await page.keyboard.press('f');
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__fireSale!.powerUp.uses)).toBe(1);
});
