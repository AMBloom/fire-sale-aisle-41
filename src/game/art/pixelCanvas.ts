import type Phaser from 'phaser';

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
