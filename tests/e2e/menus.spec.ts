import { expect, test, type Page } from '@playwright/test';
import type { FireSaleTestBridge } from '../../src/app/testBridge.ts';
import { PALETTE } from '../../src/game/art/palette.ts';
import { LEVEL_BLUEPRINTS } from '../../src/game/world/LevelBlueprints.ts';
import { startLevel, waitForPlaying, waitForScene } from './helpers.ts';

// #103: every row of the title and pause menus, what it shows (text, colour, arrows) and what it
// does. Written against the index-based menus before they became tables of rows, so it pins what
// players saw then. ?debug=1 unlocks every level, so level select can wrap from 1 to 7.

type Menu = NonNullable<FireSaleTestBridge['menu']>;

const SELECTED = PALETTE.flameGold;
const PLAIN = PALETTE.paperWhite;
const dept = (level: number): string => LEVEL_BLUEPRINTS[level - 1].department.toUpperCase();

async function menu(page: Page): Promise<Menu> {
  const m = await page.evaluate(() => window.__fireSale!.menu);
  if (!m) {
    throw new Error('no menu open');
  }
  return m;
}

/** One press per frame or more: the menus ignore a second press until they've seen the release. */
async function press(page: Page, key: string, times = 1): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    await page.keyboard.press(key);
    await page.waitForTimeout(60);
  }
}

async function audio(page: Page): Promise<FireSaleTestBridge['audio']> {
  return page.evaluate(() => window.__fireSale!.audio);
}

async function openTitle(page: Page): Promise<void> {
  await page.goto('/?test=1&seed=41&debug=1&nofire=1&motion=reduce');
  await waitForScene(page, 'TitleScene');
  await page.waitForTimeout(100);
}

async function openPause(page: Page): Promise<void> {
  await startLevel(page, 1, 'nofire=1&motion=reduce&debug=1');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__fireSale?.pauseActive === true);
  // The pause menu takes input from its first update on.
  await page.waitForTimeout(100);
}

/** Clicks a point given in the game's 960x540 logical pixels. */
async function clickGame(page: Page, x: number, y: number): Promise<void> {
  const box = await page.locator('#game-container canvas').boundingBox();
  if (!box) {
    throw new Error('canvas not visible');
  }
  await page.mouse.click(box.x + (x * box.width) / 960, box.y + (y * box.height) / 540);
  await page.waitForTimeout(60);
}

test.describe('title menu', () => {
  test('rows, level select wrap-around and HOW TO PLAY', async ({ page }) => {
    await openTitle(page);
    const levelArrows = { visible: true, leftX: 376, rightX: 824, y: 296 };
    expect(await menu(page)).toEqual({
      scene: 'TitleScene',
      selected: 0,
      howToPlayOpen: false,
      rows: [
        { text: '> START RUN <', color: SELECTED, y: 234, arrows: null },
        { text: `LEVEL SELECT: < LVL 1: ${dept(1)} >`, color: PLAIN, y: 296, arrows: levelArrows },
        { text: '  HOW TO PLAY  ', color: PLAIN, y: 358, arrows: null },
      ],
    });

    // Level select keeps its own arrows and never takes the "> <" brackets.
    await press(page, 'ArrowDown');
    let m = await menu(page);
    expect(m.selected).toBe(1);
    expect(m.rows[0]).toMatchObject({ text: '  START RUN  ', color: PLAIN });
    expect(m.rows[1]).toMatchObject({ text: `LEVEL SELECT: < LVL 1: ${dept(1)} >`, color: SELECTED });

    await press(page, 'ArrowRight');
    expect((await menu(page)).rows[1].text).toBe(`LEVEL SELECT: < LVL 2: ${dept(2)} >`);
    await press(page, 'ArrowLeft', 2);
    expect((await menu(page)).rows[1].text).toBe(`LEVEL SELECT: < LVL 7: ${dept(7)} >`);

    // HOW TO PLAY opens on Enter; while it is open the arrows do nothing; Esc closes it.
    await press(page, 'ArrowDown');
    m = await menu(page);
    expect(m.selected).toBe(2);
    expect(m.rows[2]).toMatchObject({ text: '> HOW TO PLAY <', color: SELECTED });
    await press(page, 'Enter');
    expect((await menu(page)).howToPlayOpen).toBe(true);
    const layout = await page.evaluate(() => window.__fireSale!.howToPlayLayout);
    expect(layout).not.toBeNull();
    if (layout) {
      expect(layout.body.left).toBeGreaterThanOrEqual(layout.box.left + 8);
      expect(layout.body.right).toBeLessThanOrEqual(layout.box.right - 8);
      expect(layout.body.bottom).toBeLessThan(layout.dismiss.top - 8);
      expect(layout.dismiss.bottom).toBeLessThanOrEqual(layout.box.bottom - 8);
    }
    await press(page, 'ArrowDown');
    expect((await menu(page)).selected).toBe(2);
    await press(page, 'Escape');
    expect((await menu(page)).howToPlayOpen).toBe(false);

    // Selection wraps; Enter on level select starts the selected level.
    await press(page, 'ArrowDown');
    expect((await menu(page)).selected).toBe(0);
    await press(page, 'ArrowUp');
    expect((await menu(page)).selected).toBe(2);
    await press(page, 'ArrowUp');
    await press(page, 'Enter');
    await waitForPlaying(page, 7);
  });

  test('START RUN starts the level chosen on level select', async ({ page }) => {
    await openTitle(page);
    await press(page, 'ArrowDown');
    await press(page, 'ArrowRight');
    await press(page, 'ArrowUp');
    await press(page, 'Enter');
    await waitForPlaying(page, 2);
  });

  test('clicking the level arrows and a row', async ({ page }) => {
    await openTitle(page);
    await clickGame(page, 824, 296);
    let m = await menu(page);
    expect(m.selected).toBe(1);
    expect(m.rows[1].text).toBe(`LEVEL SELECT: < LVL 2: ${dept(2)} >`);
    await clickGame(page, 376, 296);
    m = await menu(page);
    expect(m.rows[1].text).toBe(`LEVEL SELECT: < LVL 1: ${dept(1)} >`);
    await clickGame(page, 480, 358);
    expect((await menu(page)).howToPlayOpen).toBe(true);
  });
});

test.describe('pause menu', () => {
  test('rows as drawn, with each one selected in turn', async ({ page }) => {
    await openPause(page);
    const arrowsAt = (y: number) => ({ visible: true, leftX: 196, rightX: 764, y });
    expect(await menu(page)).toEqual({
      scene: 'PauseScene',
      selected: 0,
      rows: [
        { text: '> RESUME <', color: SELECTED, y: 136, arrows: null },
        { text: 'RESTART LEVEL', color: PLAIN, y: 174, arrows: null },
        { text: `LEVEL SELECT: LVL 1: ${dept(1)}`, color: PLAIN, y: 212, arrows: arrowsAt(212) },
        { text: 'MASTER AUDIO: ON', color: PLAIN, y: 250, arrows: null },
        { text: 'MUSIC MIX: VOL 0 dB | MUTE', color: PLAIN, y: 288, arrows: arrowsAt(288) },
        { text: 'SFX MIX: VOL 0 dB | MUTE', color: PLAIN, y: 326, arrows: arrowsAt(326) },
        { text: 'CASH OUT RECEIPT', color: PLAIN, y: 364, arrows: null },
        { text: 'TITLE SCREEN', color: PLAIN, y: 402, arrows: null },
      ],
    });

    // Rows with their own < > arrows (level, music, sfx) never take the "> <" brackets.
    const selectedText = [
      '> RESUME <',
      '> RESTART LEVEL <',
      `LEVEL SELECT: LVL 1: ${dept(1)}`,
      '> MASTER AUDIO: ON <',
      'MUSIC MIX: VOL 0 dB | MUTE',
      'SFX MIX: VOL 0 dB | MUTE',
      '> CASH OUT RECEIPT <',
      '> TITLE SCREEN <',
    ];
    for (let i = 1; i < 8; i += 1) {
      await press(page, 'ArrowDown');
      const m = await menu(page);
      expect(m.selected).toBe(i);
      expect(m.rows[i]).toMatchObject({ text: selectedText[i], color: SELECTED });
      expect(m.rows[i - 1].color).toBe(PLAIN);
    }
    await press(page, 'ArrowDown');
    expect((await menu(page)).selected).toBe(0);
  });

  test('left/right and Enter on the level, master, music and sfx rows', async ({ page }) => {
    await openPause(page);

    // Level select: steps and wraps; Enter goes there.
    await press(page, 'ArrowDown', 2);
    await press(page, 'ArrowRight');
    expect((await menu(page)).rows[2].text).toBe(`LEVEL SELECT: LVL 2: ${dept(2)}`);
    await press(page, 'ArrowLeft', 2);
    expect((await menu(page)).rows[2].text).toBe(`LEVEL SELECT: LVL 7: ${dept(7)}`);

    // Master: left/right and Enter all toggle; muted shows red.
    await press(page, 'ArrowDown');
    await press(page, 'ArrowRight');
    expect((await audio(page)).masterMuted).toBe(true);
    expect((await menu(page)).rows[3]).toMatchObject({
      text: '> MASTER AUDIO: MUTED <',
      color: PALETTE.hazardRed,
    });
    await press(page, 'ArrowLeft');
    expect((await audio(page)).masterMuted).toBe(false);
    await press(page, 'Enter');
    expect((await audio(page)).masterMuted).toBe(true);
    await press(page, 'Enter');
    expect((await audio(page)).masterMuted).toBe(false);

    // Music: 5 dB steps, clamped to -30..0; Enter mutes.
    await press(page, 'ArrowDown');
    await press(page, 'ArrowLeft');
    expect((await audio(page)).musicVolumeDb).toBe(-5);
    expect((await menu(page)).rows[4].text).toBe('MUSIC MIX: VOL -5 dB | MUTE');
    await press(page, 'ArrowLeft', 7);
    expect((await audio(page)).musicVolumeDb).toBe(-30);
    await press(page, 'ArrowRight', 7);
    expect((await audio(page)).musicVolumeDb).toBe(0);
    await press(page, 'Enter');
    expect((await audio(page)).musicMuted).toBe(true);
    expect((await menu(page)).rows[4]).toMatchObject({
      text: 'MUSIC MIX: VOL 0 dB | MUTED',
      color: PALETTE.amberGold,
    });

    // Sfx likewise; a muted row shows grey when not selected.
    await press(page, 'ArrowDown');
    expect((await menu(page)).rows[4].color).toBe(PALETTE.steelMid);
    await press(page, 'ArrowLeft');
    expect((await audio(page)).sfxVolumeDb).toBe(-5);
    await press(page, 'ArrowRight', 2);
    expect((await audio(page)).sfxVolumeDb).toBe(0);
    await press(page, 'Enter');
    expect((await audio(page)).sfxMuted).toBe(true);
    expect((await menu(page)).rows[5].color).toBe(PALETTE.amberGold);
    await press(page, 'Enter');
    await press(page, 'ArrowUp');
    await press(page, 'Enter');
    expect(await audio(page)).toMatchObject({ musicMuted: false, sfxMuted: false });

    // Back to level select (still on 7): Enter rebuilds the warehouse there.
    await press(page, 'ArrowUp', 2);
    await press(page, 'Enter');
    await waitForPlaying(page, 7);
    expect(await page.evaluate(() => window.__fireSale!.pauseActive)).toBe(false);
  });

  test('RESUME closes the menu and play goes on', async ({ page }) => {
    await openPause(page);
    await press(page, 'Enter');
    await page.waitForFunction(() => window.__fireSale?.pauseActive === false);
    expect(await page.evaluate(() => window.__fireSale!.status)).toBe('playing');
  });

  test('RESTART LEVEL puts Brandon back at the start', async ({ page }) => {
    await startLevel(page, 1, 'nofire=1&motion=reduce&debug=1');
    const start = await page.evaluate(() => window.__fireSale!.player);
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(350);
    await page.keyboard.up('ArrowRight');
    const moved = await page.evaluate(() => window.__fireSale!.player);
    expect(moved.x).not.toBe(start.x);

    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__fireSale?.pauseActive === true);
    await page.waitForTimeout(100);
    await press(page, 'ArrowDown');
    await press(page, 'Enter');
    await waitForPlaying(page, 1);
    await expect.poll(() => page.evaluate(() => window.__fireSale!.player)).toEqual(start);
  });

  test('CASH OUT RECEIPT opens the receipt', async ({ page }) => {
    await openPause(page);
    await press(page, 'ArrowUp', 2);
    await press(page, 'Enter');
    await waitForScene(page, 'EndScene');
  });

  test('TITLE SCREEN goes back to the title', async ({ page }) => {
    await openPause(page);
    await press(page, 'ArrowUp');
    await press(page, 'Enter');
    await waitForScene(page, 'TitleScene');
  });

  test('clicking a row arrow and a row', async ({ page }) => {
    await openPause(page);
    await clickGame(page, 196, 326);
    expect((await menu(page)).selected).toBe(5);
    expect((await audio(page)).sfxVolumeDb).toBe(-5);
    await clickGame(page, 764, 326);
    expect((await audio(page)).sfxVolumeDb).toBe(0);
    await clickGame(page, 480, 402);
    await waitForScene(page, 'TitleScene');
  });
});
