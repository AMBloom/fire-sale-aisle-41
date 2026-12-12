import { expect, test } from '@playwright/test';

// Runs only in the chromium-real-autoplay project (playwright.config.ts), which launches Chromium
// without --autoplay-policy=no-user-gesture-required. That flag hid the bugs fixed in #14, #16 and
// #17, so here the browser's real policy applies and music has to start from one real keypress.

interface AudioSnapshot {
  state: string;
  transportState: string;
  directorRunning: boolean;
}

function readAudio(): AudioSnapshot | null {
  const win = window as unknown as { __fireSale?: { audio: AudioSnapshot } };
  const audio = win.__fireSale?.audio;
  return audio
    ? { state: audio.state, transportState: audio.transportState, directorRunning: audio.directorRunning }
    : null;
}

test('music really starts after one Enter under the real autoplay policy', async ({ page }) => {
  const audioContextWarnings: string[] = [];
  page.on('console', (msg) => {
    if ((msg.type() === 'warning' || msg.type() === 'error') && msg.text().includes('AudioContext')) {
      audioContextWarnings.push(msg.text());
    }
  });

  await page.goto('/?test=1&seed=41');
  await page.waitForFunction(() => {
    const win = window as unknown as { __fireSale?: { activeScene: string | null } };
    return win.__fireSale?.activeScene === 'TitleScene';
  });

  // Before any gesture: nothing has touched Web Audio, so the browser has had nothing to refuse (#17).
  expect((await page.evaluate(readAudio))?.state).toBe('uninitialized');
  expect(audioContextWarnings).toEqual([]);

  // One key both unlocks audio and starts level 1, which is what makes the director start music.
  // Intro dialogue only ducks the music (director.ts DIALOGUE_PAUSE), so it is left open.
  await page.keyboard.press('Enter');

  // directorRunning alone can read true while the page is silent (#14), so the context and the
  // transport must both be running too.
  await expect
    .poll(() => page.evaluate(readAudio), { timeout: 5_000 })
    .toEqual({ state: 'running', transportState: 'started', directorRunning: true });

  expect(audioContextWarnings).toEqual([]);
});
