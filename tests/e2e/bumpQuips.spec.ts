import { expect, test } from '@playwright/test';
import { LANDMARK_QUIPS } from '../../src/game/data/landmarkQuips.ts';
import { startLevel } from './helpers.ts';

// #83: running the cart into a featured stand floats one of its quips, then that stand rests 4.5 s.

test('bumping a landmark floats one quip, then that landmark cools down', async ({ page }) => {
  await startLevel(page, 1);
  const landmarks = await page.evaluate(() => window.__fireSale!.landmarks);
  expect(landmarks.length).toBeGreaterThan(0);

  // Park beside a stand and push into it. A neighbouring tile may be shelving, so try each side
  // until a push produces a quip.
  let bumped: { id: string } | null = null;
  outer: for (const lm of landmarks) {
    const sides = [
      { col: lm.col - 1, row: lm.row, key: 'ArrowRight' },
      { col: lm.col + lm.w, row: lm.row, key: 'ArrowLeft' },
      { col: lm.col, row: lm.row - 1, key: 'ArrowDown' },
      { col: lm.col, row: lm.row + lm.h, key: 'ArrowUp' },
    ];
    for (const side of sides) {
      await page.evaluate(({ col, row }) => window.__fireSale!.debug.placePlayerAt(col, row), side);
      await page.keyboard.down(side.key);
      const fired = await page
        .waitForFunction(() => window.__fireSale!.bumpQuipCount > 0, null, { timeout: 1000 })
        .then(() => true)
        .catch(() => false);
      if (fired) {
        // Keep pushing well inside the 4.5 s cooldown: no second quip.
        await page.waitForTimeout(1500);
        await page.keyboard.up(side.key);
        bumped = lm;
        break outer;
      }
      await page.keyboard.up(side.key);
    }
  }

  expect(bumped).not.toBeNull();
  expect(await page.evaluate(() => window.__fireSale!.bumpQuipCount)).toBe(1);
  const last = await page.evaluate(() => window.__fireSale!.lastBumpQuip);
  expect(last?.landmarkId).toBe(bumped!.id);
  expect(LANDMARK_QUIPS[bumped!.id as keyof typeof LANDMARK_QUIPS]).toContain(last?.text);
});
