import { expect, test } from '@playwright/test';
import { CAMEO_SPECS } from '../../src/game/data/cameos.ts';
import { dismissIntro, startLevel, waitForPlaying, waitForScene, watchPageErrors } from './helpers.ts';

// #113: Sam dev-console cameo in Level 3 (Tech & TV Wall) — calm quips, solid collision, and rapid
// fire engulfment ("This is fine...").

test('Level 3 Sam cameo blocks movement, starts calm, and emits an encounter quip', async ({ page }) => {
  const { consoleErrors, pageErrors, failedRequests } = watchPageErrors(page);

  await startLevel(page, 3, 'nofire=1&motion=reduce');

  const cameos = await page.evaluate(() => window.__fireSale!.cameos);
  expect(cameos).toHaveLength(1);
  const sam = cameos[0];
  expect(sam.id).toBe('sam_reeves');
  expect(sam.state).toBe('calm');
  expect(sam.w).toBe(2);
  expect(sam.h).toBe(2);

  const spec = CAMEO_SPECS.find((entry) => entry.id === 'sam_reeves');
  if (!spec) {
    throw new Error('Expected sam_reeves in CAMEO_SPECS');
  }

  // Park Brandon beside Sam's 2x2 console and push toward his desk to verify encounter quip + collision.
  const sides = [
    { col: sam.col - 1, row: sam.row, key: 'ArrowRight' },
    { col: sam.col + sam.w, row: sam.row, key: 'ArrowLeft' },
    { col: sam.col, row: sam.row - 1, key: 'ArrowDown' },
    { col: sam.col, row: sam.row + sam.h, key: 'ArrowUp' },
  ];

  let triggered = false;
  for (const side of sides) {
    await page.evaluate(({ col, row }) => window.__fireSale!.debug.placePlayerAt(col, row), side);
    await page.keyboard.down(side.key);
    await page.waitForTimeout(350);
    await page.keyboard.up(side.key);

    const updated = await page.evaluate(() => window.__fireSale!.cameos[0]);
    const player = await page.evaluate(() => window.__fireSale!.player);
    // Solid desk keeps Brandon out of Sam's 2x2 tile footprint.
    const insideDesk =
      player.col >= sam.col &&
      player.col < sam.col + sam.w &&
      player.row >= sam.row &&
      player.row < sam.row + sam.h;
    expect(insideDesk).toBe(false);

    if (updated.quipCount > 0) {
      expect(spec.encounterQuips).toContain(updated.lastQuip);
      triggered = true;
      break;
    }
  }

  expect(triggered).toBe(true);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
});

test('Level 3 Sam cameo transitions from calm to engulfed with "This is fine..." as fire reaches his corner', async ({
  page,
}) => {
  const { consoleErrors, pageErrors, failedRequests } = watchPageErrors(page);

  await page.goto('/?test=1&level=3&seed=41&godmode=1&motion=reduce');
  await waitForScene(page, 'TitleScene');
  await page.keyboard.press('Enter');
  await waitForPlaying(page, 3);
  await dismissIntro(page);

  const initial = await page.evaluate(() => window.__fireSale!.cameos[0]);
  expect(initial.state).toBe('calm');

  await page.waitForFunction(() => window.__fireSale?.cameos[0]?.state === 'engulfed', null, {
    timeout: 15_000,
  });

  const engulfed = await page.evaluate(() => window.__fireSale!.cameos[0]);
  expect(engulfed.state).toBe('engulfed');
  expect(engulfed.lastQuip).toBe('This is fine...');

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
});

test('Level 5 Andrew cameo grants palette_invert and E toggles .palette-inverted on canvas', async ({
  page,
}) => {
  const { consoleErrors, pageErrors, failedRequests } = watchPageErrors(page);

  await startLevel(page, 5, 'nofire=1&motion=reduce');
  const cameos = await page.evaluate(() => window.__fireSale!.cameos);
  expect(cameos).toHaveLength(1);
  const andrew = cameos[0];
  expect(andrew.id).toBe('andrew');
  expect(andrew.state).toBe('calm');

  // Move Brandon adjacent to Andrew to receive the Palette Inverter reward.
  await page.evaluate(({ col, row }) => window.__fireSale!.debug.placePlayerAt(col, row), {
    col: andrew.col - 1,
    row: andrew.row,
  });
  await page.waitForFunction(() => window.__fireSale?.powerUp?.tool === 'palette_invert', null, {
    timeout: 5_000,
  });

  const canvas = page.locator('#game-container canvas');
  await expect(canvas).not.toHaveClass(/palette-inverted/);

  await page.keyboard.press('e');
  await expect(canvas).toHaveClass(/palette-inverted/);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
});
