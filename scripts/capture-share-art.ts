/**
 * Captures the title screen as share art (#71):
 *   public/og.png         1600x840, the link preview (og:image), an integer 2x of the crop
 *   .tmp/fire-sale.webp    800x420, the WhaleGames index card
 *
 * Usage: node scripts/capture-share-art.ts
 *
 * It builds the game, serves dist with vite preview, and opens the title screen in Playwright's
 * Chromium at the game's native 960x540, so one canvas pixel is one screenshot pixel. The page
 * then crops 800x420, centred across and anchored to the top so the game's title stays in, and
 * encodes it. The canvas is screenshotted rather than read with toDataURL, because a WebGL canvas without preserveDrawingBuffer can read back blank.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';
import { GAME_HEIGHT, GAME_WIDTH } from '../src/game/viewport.ts';

const CROP_WIDTH = 800;
const CROP_HEIGHT = 420;
const OG_SCALE = 2;
const PORT = 4175;
const root = resolve(import.meta.dirname, '..');
const outputs = {
  og: resolve(root, 'public/og.png'),
  card: resolve(root, '.tmp/fire-sale.webp'),
};

interface Encoded {
  og: string;
  card: string;
}

async function main(): Promise<void> {
  await build({ root, logLevel: 'warn' });
  const server = await preview({ root, preview: { port: PORT, strictPort: true } });
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
  try {
    const page = await browser.newPage({
      viewport: { width: GAME_WIDTH, height: GAME_HEIGHT },
      deviceScaleFactor: 1,
    });
    await page.goto(`http://localhost:${PORT}/?test=1&seed=41`);
    await page.waitForFunction(() => window.__fireSale?.activeScene === 'TitleScene');
    // Let the title's first frames settle before the shot.
    await page.waitForTimeout(500);
    const shot = await page.locator('#game-container canvas').screenshot();

    const encoded = await page.evaluate(
      async ({ pngBase64, cropWidth, cropHeight, scale }): Promise<Encoded> => {
        const image = new Image();
        image.src = `data:image/png;base64,${pngBase64}`;
        await image.decode();
        const sx = Math.round((image.naturalWidth - cropWidth) / 2);
        // y: 8..428 keeps top margin above the y = 10 header while clearing
        // TITLE: ASPIRING CAT FARMER and the bottom menu border at y = 426.
        const sy = 8;
        const draw = (factor: number, type: string, quality?: number): string => {
          const canvas = document.createElement('canvas');
          canvas.width = cropWidth * factor;
          canvas.height = cropHeight * factor;
          const context = canvas.getContext('2d');
          if (!context) {
            throw new Error('No 2D context');
          }
          context.imageSmoothingEnabled = false;
          context.drawImage(image, sx, sy, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL(type, quality);
        };
        return { og: draw(scale, 'image/png'), card: draw(1, 'image/webp', 1) };
      },
      {
        pngBase64: shot.toString('base64'),
        cropWidth: CROP_WIDTH,
        cropHeight: CROP_HEIGHT,
        scale: OG_SCALE,
      },
    );

    writeDataUrl(outputs.og, encoded.og, 'image/png');
    writeDataUrl(outputs.card, encoded.card, 'image/webp');
  } finally {
    await browser.close();
    await new Promise<void>((done) => server.httpServer.close(() => done()));
  }
}

function writeDataUrl(path: string, dataUrl: string, type: string): void {
  const prefix = `data:${type};base64,`;
  if (!dataUrl.startsWith(prefix)) {
    throw new Error(`The browser did not encode ${type} for ${path}`);
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.from(dataUrl.slice(prefix.length), 'base64'));
  process.stdout.write(`wrote ${path}\n`);
}

await main();
