import type Phaser from 'phaser';

/** Fills a `w`x`h` block at (`x`, `y`), relative to the drawer's origin, with `hex`. */
export type PixelDrawFn = (x: number, y: number, w: number, h: number, hex: string) => void;

/**
 * Returns a `PixelDrawFn` that draws into `ctx` offset by (`originX`, `originY`), the top-left of the
 * frame being drawn in a spritesheet (0, 0 for a single texture).
 */
export function makePixelDrawer(
  ctx: CanvasRenderingContext2D,
  originX: number,
  originY: number,
): PixelDrawFn {
  return (x: number, y: number, w: number, h: number, hex: string): void => {
    ctx.fillStyle = hex;
    ctx.fillRect(originX + x, originY + y, w, h);
  };
}

/**
 * Creates a crisp nearest-neighbor `CanvasTexture` if `key` does not already exist.
 */
export function createPixelTexture(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): void {
  if (scene.textures.exists(key)) {
    return;
  }
  const canvasTexture = scene.textures.createCanvas(key, width, height);
  if (!canvasTexture) {
    return;
  }
  const ctx = canvasTexture.getContext();
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  canvasTexture.refresh();
}

/**
 * Generates a uniform grid spritesheet procedurally on an offscreen HTML5 canvas
 * and registers it with Phaser's `SpriteSheet` parser (`frameWidth x frameHeight`).
 */
export function createPixelSpritesheet(
  scene: Phaser.Scene,
  key: string,
  frameWidth: number,
  frameHeight: number,
  columns: number,
  rows: number,
  drawFrame: (ctx: CanvasRenderingContext2D, frameIndex: number, originX: number, originY: number) => void,
): void {
  if (scene.textures.exists(key)) {
    return;
  }
  if (typeof document === 'undefined') {
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = frameWidth * columns;
  canvas.height = frameHeight * rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  ctx.imageSmoothingEnabled = false;

  const totalFrames = columns * rows;
  for (let frameIndex = 0; frameIndex < totalFrames; frameIndex += 1) {
    const col = frameIndex % columns;
    const row = Math.floor(frameIndex / columns);
    const originX = col * frameWidth;
    const originY = row * frameHeight;
    drawFrame(ctx, frameIndex, originX, originY);
  }

  scene.textures.addSpriteSheet(key, canvas as unknown as HTMLImageElement, {
    frameWidth,
    frameHeight,
  });
}
