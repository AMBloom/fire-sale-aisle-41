import { expect, test } from '@playwright/test';

test('boots TitleScene cleanly at 960x540 16:9 and unlocks Web Audio on Space', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on('requestfailed', (req) => {
    failedRequests.push(`FAILED ${req.url()}`);
  });

  await page.goto('/?test=1');

  const canvas = page.locator('#game-container canvas');
  await expect(canvas).toBeVisible();

  await page.waitForFunction(() => {
    return window.__fireSale?.activeScene === 'TitleScene';
  });

  const logical = await page.evaluate(() => {
    const canvasInfo = window.__fireSale?.canvas;
    return canvasInfo ? { width: canvasInfo.width, height: canvasInfo.height } : null;
  });
  expect(logical).toEqual({ width: 960, height: 540 });

  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    expect(box.width).toBeGreaterThan(0);
    expect(box.height).toBeGreaterThan(0);
    const aspect = box.width / box.height;
    expect(Math.abs(aspect - 960 / 540)).toBeLessThan(0.02);
  }

  // Verify the rendered canvas screenshot is non-empty and contains multiple colors (non-blank).
  const screenshotBuffer = await canvas.screenshot();
  expect(screenshotBuffer.byteLength).toBeGreaterThan(2000);

  const distinctSampleColors = await page.evaluate(async (base64Png: string) => {
    const img = new Image();
    img.src = `data:image/png;base64,${base64Png}`;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to decode canvas screenshot'));
    });

    const probe = document.createElement('canvas');
    probe.width = img.width;
    probe.height = img.height;
    const ctx = probe.getContext('2d');
    if (!ctx) {
      return 0;
    }
    ctx.drawImage(img, 0, 0);
    const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
    const seen = new Set<string>();
    for (let i = 0; i < data.length; i += 4 * 17) {
      seen.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
      if (seen.size >= 8) {
        break;
      }
    }
    return seen.size;
  }, screenshotBuffer.toString('base64'));
  expect(distinctSampleColors).toBeGreaterThanOrEqual(4);

  // Press Space to trigger gesture-gated Web Audio unlock.
  await page.keyboard.press('Space');

  await page.waitForFunction(() => {
    return window.__fireSale?.audio.state === 'running';
  });

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
});

test('enters WarehouseScene with HudScene & Forty DialogueScene, dismisses intercom cleanly, moves, and triggers Drift/Pspsps', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on('requestfailed', (req) => {
    failedRequests.push(`FAILED ${req.url()}`);
  });

  await page.goto('/?test=1&seed=41');

  const canvas = page.locator('#game-container canvas');
  await expect(canvas).toBeVisible();

  await page.waitForFunction(() => {
    return window.__fireSale?.activeScene === 'TitleScene';
  });

  await page.keyboard.press('Enter');

  // Verify WarehouseScene launches with HudScene and Forty's intro DialogueScene active.
  await page.waitForFunction(() => {
    return (
      window.__fireSale?.activeScene === 'WarehouseScene' &&
      window.__fireSale?.hudActive === true &&
      window.__fireSale?.dialogueActive === true
    );
  });

  const startPos = await page.evaluate(() => {
    return window.__fireSale?.player ?? { x: 0, y: 0, col: 0, row: 0 };
  });

  // While dialogue is active, movement input must stay paused.
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(150);
  await page.keyboard.up('ArrowRight');
  const pausedPos = await page.evaluate(() => {
    return window.__fireSale?.player ?? { x: 0, y: 0, col: 0, row: 0 };
  });
  expect(pausedPos).toEqual(startPos);

  // Dismiss Forty's multi-line intercom dialogue cleanly with Enter.
  for (let i = 0; i < 8; i += 1) {
    const stillOpen = await page.evaluate(() => {
      return Boolean(window.__fireSale?.dialogueActive);
    });
    if (!stillOpen) {
      break;
    }
    await page.keyboard.press('Enter');
    await page.waitForTimeout(120);
  }

  await page.waitForFunction(() => {
    return (
      window.__fireSale?.activeScene === 'WarehouseScene' &&
      window.__fireSale?.status === 'playing' &&
      window.__fireSale?.dialogueActive === false &&
      window.__fireSale?.audio.state === 'running' &&
      window.__fireSale?.audio.directorRunning === true
    );
  });

  const audioBeforeMute = await page.evaluate(() => {
    return window.__fireSale?.audio;
  });
  expect(audioBeforeMute?.state).toBe('running');
  expect(audioBeforeMute?.directorRunning).toBe(true);
  expect(audioBeforeMute?.bpm).toBe(88);
  expect(audioBeforeMute?.activeStems).toEqual(['drums', 'bass']);
  expect(audioBeforeMute?.masterMuted).toBe(false);

  // Verify global KeyM mute toggle and un-toggle.
  await page.keyboard.press('KeyM');
  await page.waitForFunction(() => {
    return window.__fireSale?.audio.masterMuted === true;
  });
  await page.keyboard.press('KeyM');
  await page.waitForFunction(() => {
    return window.__fireSale?.audio.masterMuted === false;
  });

  const preActionTelemetry = await page.evaluate(() => {
    return window.__fireSale;
  });
  expect(preActionTelemetry?.driftCount).toBe(0);

  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(350);
  await page.keyboard.up('ArrowRight');

  await page.keyboard.down('ArrowDown');
  await page.waitForTimeout(350);
  await page.keyboard.up('ArrowDown');

  const movedPos = await page.evaluate(() => {
    return window.__fireSale?.player ?? { x: 0, y: 0, col: 0, row: 0 };
  });

  const movedDistance = Math.hypot(movedPos.x - startPos.x, movedPos.y - startPos.y);
  expect(movedDistance).toBeGreaterThan(10);

  await page.keyboard.press('Space');
  await page.keyboard.press('KeyE');

  await page.waitForFunction(() => {
    return (window.__fireSale?.driftCount ?? 0) >= 1 && (window.__fireSale?.pspspsCount ?? 0) >= 1;
  });

  const telemetry = await page.evaluate(() => {
    return window.__fireSale;
  });

  expect(telemetry?.level).toBe(1);
  expect(telemetry?.hudActive).toBe(true);
  expect(telemetry?.dialogueActive).toBe(false);
  expect(telemetry?.driftCount).toBe(1);
  expect(telemetry?.pspspsCount).toBe(1);
  expect(typeof telemetry?.catsRescued).toBe('number');
  expect(typeof telemetry?.score).toBe('number');
  expect(Array.isArray(telemetry?.shoppingCollected)).toBe(true);
  expect(Array.isArray(telemetry?.activeSampleIds)).toBe(true);

  const warehouseScreenshot = await canvas.screenshot();
  expect(warehouseScreenshot.byteLength).toBeGreaterThan(2000);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
});

test('supports Escape pause/resume toggle and Cash Out transition to EndScene thermal receipt', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on('requestfailed', (req) => {
    failedRequests.push(`FAILED ${req.url()}`);
  });

  await page.goto('/?test=1&seed=41');

  const canvas = page.locator('#game-container canvas');
  await expect(canvas).toBeVisible();

  await page.waitForFunction(() => {
    return window.__fireSale?.activeScene === 'TitleScene';
  });

  await page.keyboard.press('Enter');

  await page.waitForFunction(() => {
    return window.__fireSale?.activeScene === 'WarehouseScene' && window.__fireSale?.dialogueActive === true;
  });

  for (let i = 0; i < 8; i += 1) {
    const stillOpen = await page.evaluate(() => {
      return Boolean(window.__fireSale?.dialogueActive);
    });
    if (!stillOpen) {
      break;
    }
    await page.keyboard.press('Enter');
    await page.waitForTimeout(120);
  }

  await page.waitForFunction(() => {
    return window.__fireSale?.status === 'playing' && window.__fireSale?.dialogueActive === false;
  });

  // Escape opens PauseScene, and Escape again resumes cleanly.
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => {
    return window.__fireSale?.pauseActive === true;
  });

  await page.waitForTimeout(80);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => {
    return window.__fireSale?.pauseActive === false && window.__fireSale?.status === 'playing';
  });

  // Re-open PauseScene and select "CASH OUT RECEIPT" (index 6, two steps up from index 0).
  await page.waitForTimeout(80);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => {
    return window.__fireSale?.pauseActive === true;
  });

  await page.waitForTimeout(80);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(40);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(40);
  await page.keyboard.press('Enter');

  await page.waitForFunction(() => {
    return window.__fireSale?.endActive === true && window.__fireSale?.activeScene === 'EndScene';
  });

  await page.waitForTimeout(200);
  const receiptScreenshot = await canvas.screenshot();
  expect(receiptScreenshot.byteLength).toBeGreaterThan(2000);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
});

test('boots Level 7 Aisle 41 with 2 patrolling forklifts and clean runtime', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on('requestfailed', (req) => {
    failedRequests.push(`FAILED ${req.url()}`);
  });

  await page.goto('/?test=1&level=7&seed=41');

  const canvas = page.locator('#game-container canvas');
  await expect(canvas).toBeVisible();

  await page.waitForFunction(() => {
    return window.__fireSale?.activeScene === 'TitleScene';
  });

  await page.keyboard.press('Enter');

  await page.waitForFunction(() => {
    return (
      window.__fireSale?.activeScene === 'WarehouseScene' &&
      window.__fireSale?.level === 7 &&
      window.__fireSale?.dialogueActive === true
    );
  });

  for (let i = 0; i < 8; i += 1) {
    const stillOpen = await page.evaluate(() => {
      return Boolean(window.__fireSale?.dialogueActive);
    });
    if (!stillOpen) {
      break;
    }
    await page.keyboard.press('Enter');
    await page.waitForTimeout(120);
  }

  await page.waitForFunction(() => {
    return (
      window.__fireSale?.status === 'playing' &&
      window.__fireSale?.dialogueActive === false &&
      window.__fireSale?.forkliftCount === 2
    );
  });

  await page.waitForTimeout(250);
  const level7Shot = await canvas.screenshot();
  expect(level7Shot.byteLength).toBeGreaterThan(2000);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedRequests).toEqual([]);
});
