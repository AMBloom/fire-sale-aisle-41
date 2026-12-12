import { expect, test, type Page } from '@playwright/test';
import { startLevel, waitForPlaying, waitForScene } from './helpers.ts';

// #105: the warehouse's own keys, pinned before they moved to bindMenuKeys. Enter on a cleared or
// failed level and Esc to pause are covered by soak and smoke; this covers R, C and P.

async function failLevel(page: Page): Promise<void> {
  await page.evaluate(() => window.__fireSale!.debug.endLevel('fail'));
  await page.waitForFunction(() => window.__fireSale!.status === 'failed');
}

test('R retries a failed level, C cashes out of one, and P pauses', async ({ page }) => {
  await startLevel(page, 1);

  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => window.__fireSale?.pauseActive === true);
  await page.waitForTimeout(100);
  await page.keyboard.press('KeyP');
  await page.waitForFunction(() => window.__fireSale?.pauseActive === false);

  await failLevel(page);
  await page.keyboard.press('KeyR');
  await waitForPlaying(page, 1);

  await failLevel(page);
  await page.keyboard.press('KeyC');
  await waitForScene(page, 'EndScene');
  expect(await page.evaluate(() => window.__fireSale!.endActive)).toBe(true);
});
