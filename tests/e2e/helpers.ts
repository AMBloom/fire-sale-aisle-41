import type { Page } from '@playwright/test';

/** Shared steps for the e2e specs. Every page is driven through the `?test=1` bridge. */

export async function waitForScene(page: Page, scene: string): Promise<void> {
  await page.waitForFunction((key) => window.__fireSale?.activeScene === key, scene);
}

export async function waitForPlaying(page: Page, level: number): Promise<void> {
  await page.waitForFunction((n) => {
    const fs = window.__fireSale;
    return fs?.activeScene === 'WarehouseScene' && fs.level === n && fs.status === 'playing';
  }, level);
}

/** Presses Enter until no dialogue is open; throws if 12 presses don't close it. */
export async function dismissAnyDialogue(page: Page): Promise<void> {
  for (let i = 0; i < 12; i += 1) {
    const open = await page.evaluate(() => window.__fireSale!.dialogueActive);
    if (!open) {
      return;
    }
    await page.keyboard.press('Enter');
    await page.waitForTimeout(120);
  }
  throw new Error('dialogue did not close after 12 Enter presses');
}

/** A level's first visit opens Forty's intercom: wait for it, then press Enter until it closes. */
export async function dismissIntro(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__fireSale!.dialogueActive);
  await dismissAnyDialogue(page);
}

/**
 * Loads the game at `level` (seed 41, plus `params`), starts the run from the title and closes
 * Forty's intro, leaving the level playing.
 */
export async function startLevel(
  page: Page,
  level: number,
  params = 'nofire=1&motion=reduce',
): Promise<void> {
  await page.goto(`/?test=1&level=${level}&seed=41&${params}`);
  await waitForScene(page, 'TitleScene');
  await page.keyboard.press('Enter');
  await waitForPlaying(page, level);
  await dismissAnyDialogue(page);
}

export interface PageErrors {
  readonly consoleErrors: string[];
  readonly pageErrors: string[];
  readonly failedRequests: string[];
}

/** Collects console errors, uncaught page errors and failed or 4xx/5xx requests from now on. */
export function watchPageErrors(page: Page): PageErrors {
  const errors: PageErrors = { consoleErrors: [], pageErrors: [], failedRequests: [] };
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    errors.pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      errors.failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on('requestfailed', (req) => {
    errors.failedRequests.push(`FAILED ${req.url()}`);
  });
  return errors;
}
