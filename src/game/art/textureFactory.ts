import type Phaser from 'phaser';
import { BRANDON_RAMP, MASTER_SWATCHES, PALETTE } from './palette.ts';

export const BOOT_TEXTURES = {
  floorTile: 'boot-floor-tile',
  panelFrame: 'boot-panel-frame',
  flameEmblem: 'boot-flame-emblem',
  paletteStrip: 'boot-palette-strip',
  brandonSwatchCard: 'boot-brandon-swatch-card',
} as const;

function createPixelCanvas(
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

/** Generate crisp pixel-art boot textures directly from the master palette. */
export function generateBootTextures(scene: Phaser.Scene): void {
  // 32x32 cool warehouse concrete floor tile with expansion seam & subtle aggregate.
  createPixelCanvas(scene, BOOT_TEXTURES.floorTile, 32, 32, (ctx) => {
    ctx.fillStyle = PALETTE.rackDeep;
    ctx.fillRect(0, 0, 32, 32);

    ctx.fillStyle = PALETTE.rackShadow;
    ctx.fillRect(1, 1, 30, 30);

    // Subtle concrete-muted corner rivets and tile bevels.
    ctx.fillStyle = PALETTE.rackBase;
    ctx.fillRect(1, 1, 30, 1);
    ctx.fillRect(1, 1, 1, 30);

    ctx.fillStyle = PALETTE.concreteShadow;
    ctx.fillRect(4, 4, 1, 1);
    ctx.fillRect(27, 4, 1, 1);
    ctx.fillRect(4, 27, 1, 1);
    ctx.fillRect(27, 27, 1, 1);
  });

  // 760x400 crisp double-bordered warehouse CRT/retro frame.
  createPixelCanvas(scene, BOOT_TEXTURES.panelFrame, 760, 400, (ctx) => {
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(0, 0, 760, 400);

    ctx.fillStyle = PALETTE.rackBase;
    ctx.fillRect(2, 2, 756, 396);

    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(6, 6, 748, 388);

    ctx.fillStyle = PALETTE.rackDeep;
    ctx.fillRect(8, 8, 744, 384);

    // Top hazard/CRT header accent bar.
    ctx.fillStyle = PALETTE.rackShadow;
    ctx.fillRect(8, 8, 744, 48);
    ctx.fillStyle = PALETTE.amberGold;
    ctx.fillRect(8, 54, 744, 2);

    // Corner screws.
    ctx.fillStyle = PALETTE.concreteBase;
    ctx.fillRect(14, 14, 4, 4);
    ctx.fillRect(742, 14, 4, 4);
    ctx.fillRect(14, 382, 4, 4);
    ctx.fillRect(742, 382, 4, 4);
  });

  // 16x16 pixel flame emblem.
  createPixelCanvas(scene, BOOT_TEXTURES.flameEmblem, 16, 16, (ctx) => {
    const px = (x: number, y: number, w: number, h: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    px(6, 1, 3, 2, PALETTE.outline);
    px(4, 3, 8, 3, PALETTE.outline);
    px(3, 6, 10, 6, PALETTE.outline);
    px(4, 12, 8, 3, PALETTE.outline);

    px(7, 2, 2, 2, PALETTE.flameGold);
    px(5, 4, 6, 3, PALETTE.flameOrange);
    px(4, 7, 8, 5, PALETTE.flameRedOrange);
    px(5, 12, 6, 2, PALETTE.flameRedOrange);

    px(6, 7, 4, 5, PALETTE.flameOrange);
    px(7, 9, 2, 4, PALETTE.flameGold);
    px(7, 11, 2, 2, PALETTE.flameCore);
  });

  // 48-color master palette strip: 48 swatches x 12x16 px = 576x16.
  const swatchW = 12;
  const swatchH = 16;
  createPixelCanvas(scene, BOOT_TEXTURES.paletteStrip, MASTER_SWATCHES.length * swatchW, swatchH, (ctx) => {
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(0, 0, MASTER_SWATCHES.length * swatchW, swatchH);
    MASTER_SWATCHES.forEach((swatch, index) => {
      ctx.fillStyle = swatch.hex;
      ctx.fillRect(index * swatchW + 1, 1, swatchW - 2, swatchH - 2);
    });
  });

  // Brandon v1.1 calibrated swatch strip (16x16 blocks with 1px dark outline).
  const brandonColors = [
    BRANDON_RAMP.skin.highlight,
    BRANDON_RAMP.skin.base,
    BRANDON_RAMP.skin.shadow,
    BRANDON_RAMP.hair.highlight,
    BRANDON_RAMP.hair.base,
    BRANDON_RAMP.hair.shadow,
    BRANDON_RAMP.henley.highlight,
    BRANDON_RAMP.henley.base,
    BRANDON_RAMP.henley.shadow,
    BRANDON_RAMP.henley.trim,
    BRANDON_RAMP.joggers.highlight,
    BRANDON_RAMP.joggers.base,
    BRANDON_RAMP.joggers.shadow,
    BRANDON_RAMP.sneakerLeft.highlight,
    BRANDON_RAMP.sneakerLeft.base,
    BRANDON_RAMP.sneakerLeft.shadow,
    BRANDON_RAMP.sneakerRight.highlight,
    BRANDON_RAMP.sneakerRight.base,
    BRANDON_RAMP.sneakerRight.shadow,
  ];
  const block = 16;
  createPixelCanvas(scene, BOOT_TEXTURES.brandonSwatchCard, brandonColors.length * block, block, (ctx) => {
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(0, 0, brandonColors.length * block, block);
    brandonColors.forEach((hex, index) => {
      ctx.fillStyle = hex;
      ctx.fillRect(index * block + 1, 1, block - 2, block - 2);
    });
  });
}
