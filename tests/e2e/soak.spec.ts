import { expect, test, type Page } from '@playwright/test';

// Memory soak (#38): play every level with retries through the ?test=1 bridge and check that event
// listeners, textures and WarehouseScene display objects never grow. Counts are not bytes: this
// cannot see JS heap size, GPU memory, Tone nodes, or leaks that need real play (pickups, cats,
// samples). ?motion=reduce makes the receipt print at once so its menu takes keys immediately.

interface Memory {
  listeners: number;
  textures: number;
  warehouseObjects: number;
}

interface SoakBridge {
  activeScene: string | null;
  level: number;
  status: string;
  dialogueActive: boolean;
  endActive: boolean;
  audio: { state: string };
  memory: Memory;
  debug: { endLevel(outcome: 'clear' | 'fail'): void };
}

const LEVEL_COUNT = 7;
// Long enough for a retry's floating quip (2.1 s) to expire and be destroyed.
const SETTLE_TIMEOUT_MS = 6_000;

async function readMemory(page: Page): Promise<Memory> {
  return page.evaluate(() => {
    const m = (window as unknown as { __fireSale: SoakBridge }).__fireSale.memory;
    return { listeners: m.listeners, textures: m.textures, warehouseObjects: m.warehouseObjects };
  });
}

async function waitForScene(page: Page, scene: string): Promise<void> {
  await page.waitForFunction(
    (key) => (window as unknown as { __fireSale?: SoakBridge }).__fireSale?.activeScene === key,
    scene,
  );
}

async function waitForPlaying(page: Page, level: number): Promise<void> {
  await page.waitForFunction((n) => {
    const fs = (window as unknown as { __fireSale?: SoakBridge }).__fireSale;
    return fs?.activeScene === 'WarehouseScene' && fs.level === n && fs.status === 'playing';
  }, level);
}

/** A level's first visit opens Forty's intercom: wait for it, then press Enter until it closes. */
async function dismissIntro(page: Page): Promise<void> {
  await page.waitForFunction(
    () => (window as unknown as { __fireSale: SoakBridge }).__fireSale.dialogueActive,
  );
  await dismissAnyDialogue(page);
}

async function dismissAnyDialogue(page: Page): Promise<void> {
  for (let i = 0; i < 12; i += 1) {
    const open = await page.evaluate(
      () => (window as unknown as { __fireSale: SoakBridge }).__fireSale.dialogueActive,
    );
    if (!open) {
      return;
    }
    await page.keyboard.press('Enter');
    await page.waitForTimeout(120);
  }
  throw new Error('dialogue did not close after 12 Enter presses');
}

/** Counts once two reads 400 ms apart agree, so a snapshot never lands mid-transition. */
async function settledMemory(page: Page): Promise<Memory> {
  let previous = await readMemory(page);
  for (let i = 0; i < 20; i += 1) {
    await page.waitForTimeout(400);
    const current = await readMemory(page);
    if (JSON.stringify(current) === JSON.stringify(previous)) {
      return current;
    }
    previous = current;
  }
  throw new Error(`memory counts never settled: ${JSON.stringify(previous)}`);
}

/** Retrying the same level must bring every count back exactly to where it was. */
async function expectBackTo(page: Page, expected: Memory, label: string): Promise<void> {
  await expect.poll(() => readMemory(page), { message: label, timeout: SETTLE_TIMEOUT_MS }).toEqual(expected);
}

async function endLevel(page: Page, outcome: 'clear' | 'fail'): Promise<void> {
  const wanted = outcome === 'clear' ? 'cleared' : 'failed';
  await page.evaluate(
    (o) => (window as unknown as { __fireSale: SoakBridge }).__fireSale.debug.endLevel(o),
    outcome,
  );
  await page.waitForFunction(
    (s) => (window as unknown as { __fireSale: SoakBridge }).__fireSale.status === s,
    wanted,
  );
}

test('7 levels with retries, then levels 1-3 again, leave listeners, textures and objects flat', async ({
  page,
}) => {
  test.setTimeout(180_000);

  await page.goto('/?test=1&seed=41&nofire=1&motion=reduce');
  await waitForScene(page, 'TitleScene');

  // Unlock audio with a key the title ignores, so the baseline already holds the audio director's
  // listeners, which register once on unlock and stay for the page's lifetime.
  const listenersBeforeUnlock = (await readMemory(page)).listeners;
  await page.keyboard.press('Shift');
  await page.waitForFunction(
    () => (window as unknown as { __fireSale: SoakBridge }).__fireSale.audio.state === 'running',
  );
  const titleBaseline = await settledMemory(page);
  test.info().annotations.push({
    type: 'audio-director-listeners',
    description: String(titleBaseline.listeners - listenersBeforeUnlock),
  });

  // Pass 1: every level, failed and retried twice, then cleared.
  const firstVisit: Memory[] = [];
  await page.keyboard.press('Enter');
  for (let level = 1; level <= LEVEL_COUNT; level += 1) {
    await waitForPlaying(page, level);
    await dismissIntro(page);
    const a = await settledMemory(page);
    firstVisit.push(a);

    for (const label of ['B', 'C']) {
      await endLevel(page, 'fail');
      await page.keyboard.press('Enter');
      await waitForPlaying(page, level);
      await dismissAnyDialogue(page);
      await expectBackTo(page, a, `level ${level} retry ${label} vs first build`);
    }

    await endLevel(page, 'clear');
    await page.keyboard.press('Enter');
  }

  // Level 7's clear prints the victory receipt. Its menu is COPY / PLAY AGAIN / TITLE SCREEN with
  // COPY selected, so one step left wraps to TITLE SCREEN.
  await page.waitForFunction(() => (window as unknown as { __fireSale: SoakBridge }).__fireSale.endActive);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await waitForScene(page, 'TitleScene');

  // Every level's subscriptions must have gone with it.
  expect((await settledMemory(page)).listeners).toBe(titleBaseline.listeners);

  // Pass 2: levels 1-3 again must match their first visit. Textures generated on a level's first
  // visit are cached, so they count in its first snapshot and must not grow after.
  await page.keyboard.press('Enter');
  for (let level = 1; level <= 3; level += 1) {
    await waitForPlaying(page, level);
    await dismissIntro(page);
    await expectBackTo(page, firstVisit[level - 1], `level ${level} second pass vs first pass`);
    await endLevel(page, 'clear');
    await page.keyboard.press('Enter');
  }
});
