import { expect, test, type Page } from '@playwright/test';

/**
 * #24: the COPY SCORE RECEIPT toast only says COPIED when a copy really happened.
 * navigator.clipboard is removed (as on an insecure origin or an old browser), so the copy goes through
 * the execCommand fallback, which is stubbed to succeed or fail.
 */

interface Bridge {
  activeScene: string | null;
  status: string;
  dialogueActive: boolean;
  pauseActive: boolean;
  endActive: boolean;
  endToast: string | null;
}

declare global {
  interface Window {
    __copied?: string[];
  }
}

type FireSaleWindow = Window & { __fireSale?: Bridge };

async function snapshot(page: Page): Promise<Bridge> {
  return page.evaluate(() => {
    const b = (window as FireSaleWindow).__fireSale;
    if (!b) {
      throw new Error('test bridge missing');
    }
    return {
      activeScene: b.activeScene,
      status: b.status,
      dialogueActive: b.dialogueActive,
      pauseActive: b.pauseActive,
      endActive: b.endActive,
      endToast: b.endToast,
    };
  });
}

async function waitForScene(page: Page, scene: string): Promise<void> {
  await page.waitForFunction((s) => (window as FireSaleWindow).__fireSale?.activeScene === s, scene);
}

async function cashOutToEndScene(page: Page): Promise<void> {
  await page.goto('/?test=1&seed=41&nofire=1');
  await waitForScene(page, 'TitleScene');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as FireSaleWindow).__fireSale?.dialogueActive === true);
  for (let i = 0; i < 8 && (await snapshot(page)).dialogueActive; i += 1) {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(120);
  }
  await page.waitForFunction(() => {
    const b = (window as FireSaleWindow).__fireSale;
    return b?.status === 'playing' && !b.dialogueActive;
  });

  // Pause, then CASH OUT RECEIPT (two steps up from RESUME).
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as FireSaleWindow).__fireSale?.pauseActive === true);
  await page.waitForTimeout(80);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(40);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(40);
  await page.keyboard.press('Enter');
  await waitForScene(page, 'EndScene');
}

async function copyReceipt(page: Page): Promise<string | null> {
  await page.waitForTimeout(150);
  await page.keyboard.press('Enter'); // finish the receipt roll-out
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowLeft'); // cash-out opens on RETRY; COPY is to its left
  await page.waitForTimeout(80);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as FireSaleWindow).__fireSale?.endToast != null);
  return (await snapshot(page)).endToast;
}

for (const execCommandResult of [true, false]) {
  test(`without navigator.clipboard, execCommand ${execCommandResult ? 'succeeding' : 'failing'} shows an honest toast`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript((result: boolean) => {
      delete (Navigator.prototype as unknown as { clipboard?: unknown }).clipboard;
      window.__copied = [];
      document.execCommand = (command: string): boolean => {
        const active = document.activeElement;
        if (command === 'copy' && active instanceof HTMLTextAreaElement) {
          window.__copied?.push(active.value);
        }
        return result;
      };
    }, execCommandResult);

    await cashOutToEndScene(page);
    expect(await page.evaluate(() => navigator.clipboard)).toBeUndefined();

    const toast = await copyReceipt(page);
    const copied = await page.evaluate(() => window.__copied ?? []);

    // The fallback was attempted with the receipt text either way.
    expect(copied).toHaveLength(1);
    expect(copied[0]?.length ?? 0).toBeGreaterThan(20);
    expect(toast).toBe(
      execCommandResult ? 'COPIED TO CLIPBOARD!' : "COULDN'T COPY — CHECK BROWSER PERMISSIONS",
    );
    // The hidden textarea is cleaned up.
    expect(await page.locator('textarea').count()).toBe(0);
    expect(pageErrors).toEqual([]);
  });
}
