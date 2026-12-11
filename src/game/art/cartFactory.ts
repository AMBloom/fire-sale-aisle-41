import type Phaser from 'phaser';
import {
  CARDINAL_DIRECTIONS,
  CART_ATLAS_COLS,
  CART_ATLAS_ROWS,
  CART_FRAME_SIZE,
  SPRITE_KEYS,
  type CardinalDirection,
} from './assetKeys.ts';
import { PALETTE } from './palette.ts';
import { createPixelSpritesheet } from './pixelCanvas.ts';

type PixelDrawFn = (x: number, y: number, w: number, h: number, hex: string) => void;
type BasketCatCoat = 'tuxedo' | 'tabby' | 'calico';

function makePixelDrawer(ctx: CanvasRenderingContext2D, originX: number, originY: number): PixelDrawFn {
  return (x: number, y: number, w: number, h: number, hex: string): void => {
    ctx.fillStyle = hex;
    ctx.fillRect(originX + x, originY + y, w, h);
  };
}

function drawBasketCatHead(
  px: PixelDrawFn,
  coat: BasketCatCoat,
  cx: number,
  cy: number,
  bobOffsetY: number,
): void {
  const x0 = cx - 4;
  const y0 = cy - 3 + bobOffsetY;

  // 1px dark outline silhouette for ears and rounded head.
  px(x0, y0, 3, 2, PALETTE.outline);
  px(x0 + 5, y0, 3, 2, PALETTE.outline);
  px(x0, y0 + 1, 8, 5, PALETTE.outline);

  if (coat === 'tuxedo') {
    px(x0 + 1, y0 + 1, 1, 1, PALETTE.brandonHairBase);
    px(x0 + 6, y0 + 1, 1, 1, PALETTE.brandonHairBase);
    px(x0 + 1, y0 + 2, 6, 3, PALETTE.brandonHairBase);
    px(x0 + 2, y0 + 4, 4, 1, PALETTE.paperWhite);
    px(x0 + 3, y0 + 3, 2, 1, PALETTE.paperWhite);
    px(x0 + 2, y0 + 3, 1, 1, PALETTE.crtMint);
    px(x0 + 5, y0 + 3, 1, 1, PALETTE.crtMint);
    return;
  }

  if (coat === 'tabby') {
    px(x0 + 1, y0 + 1, 1, 1, PALETTE.cardboardWarm);
    px(x0 + 6, y0 + 1, 1, 1, PALETTE.cardboardWarm);
    px(x0 + 1, y0 + 2, 6, 3, PALETTE.cardboardWarm);
    px(x0 + 2, y0 + 2, 1, 1, PALETTE.gingerCat);
    px(x0 + 3, y0 + 2, 2, 1, PALETTE.gingerCat);
    px(x0 + 5, y0 + 2, 1, 1, PALETTE.gingerCat);
    px(x0 + 3, y0 + 4, 2, 1, PALETTE.flameCore);
    px(x0 + 2, y0 + 3, 1, 1, PALETTE.crtBrightGreen);
    px(x0 + 5, y0 + 3, 1, 1, PALETTE.crtBrightGreen);
    return;
  }

  // Calico: crisp white base with dark left patch & ginger right patch.
  px(x0 + 1, y0 + 1, 1, 1, PALETTE.brandonHairBase);
  px(x0 + 6, y0 + 1, 1, 1, PALETTE.gingerCat);
  px(x0 + 1, y0 + 2, 6, 3, PALETTE.paperWhite);
  px(x0 + 1, y0 + 2, 2, 1, PALETTE.brandonHairBase);
  px(x0 + 5, y0 + 2, 2, 2, PALETTE.gingerCat);
  px(x0 + 2, y0 + 3, 1, 1, PALETTE.crtGreen);
  px(x0 + 5, y0 + 3, 1, 1, PALETTE.crtGreen);
  px(x0 + 3, y0 + 4, 2, 1, PALETTE.brandonSneakerLeftHighlight);
}

function drawVerticalBasketCats(
  px: PixelDrawFn,
  catsRescued: number,
  bobOffsetY: number,
  baseY: number,
): void {
  if (catsRescued <= 0) {
    return;
  }
  if (catsRescued === 1) {
    drawBasketCatHead(px, 'tuxedo', 16, baseY, bobOffsetY);
    return;
  }
  if (catsRescued === 2) {
    drawBasketCatHead(px, 'tuxedo', 12, baseY, bobOffsetY);
    drawBasketCatHead(px, 'tabby', 20, baseY, bobOffsetY);
    return;
  }
  drawBasketCatHead(px, 'calico', 16, baseY - 2, bobOffsetY);
  drawBasketCatHead(px, 'tuxedo', 11, baseY + 1, bobOffsetY);
  drawBasketCatHead(px, 'tabby', 21, baseY + 1, bobOffsetY);
}

function drawHorizontalBasketCats(
  px: PixelDrawFn,
  catsRescued: number,
  bobOffsetY: number,
  centerX: number,
): void {
  if (catsRescued <= 0) {
    return;
  }
  if (catsRescued === 1) {
    drawBasketCatHead(px, 'tuxedo', centerX, 12, bobOffsetY);
    return;
  }
  if (catsRescued === 2) {
    drawBasketCatHead(px, 'tuxedo', centerX - 4, 12, bobOffsetY);
    drawBasketCatHead(px, 'tabby', centerX + 4, 12, bobOffsetY);
    return;
  }
  drawBasketCatHead(px, 'calico', centerX, 10, bobOffsetY);
  drawBasketCatHead(px, 'tuxedo', centerX - 5, 13, bobOffsetY);
  drawBasketCatHead(px, 'tabby', centerX + 5, 13, bobOffsetY);
}

function drawCartDown(px: PixelDrawFn, catsRescued: number, bobPhase: 0 | 1): void {
  const bobOffsetY = bobPhase === 1 ? -1 : 0;

  // Rear push handle (north side, near Brandon's hands).
  px(6, 3, 20, 4, PALETTE.outline);
  px(7, 4, 18, 2, PALETTE.hazardRed);
  px(7, 5, 18, 1, PALETTE.flameCrimson);
  px(8, 6, 2, 2, PALETTE.outline);
  px(22, 6, 2, 2, PALETTE.outline);
  px(9, 6, 1, 2, PALETTE.steelMid);
  px(22, 6, 1, 2, PALETTE.steelMid);

  // Rear & front caster wheels.
  px(5, 8, 3, 4, PALETTE.outline);
  px(6, 9, 1, 2, PALETTE.voidBlack);
  px(24, 8, 3, 4, PALETTE.outline);
  px(25, 9, 1, 2, PALETTE.voidBlack);

  // Wire basket frame + interior.
  px(6, 7, 20, 19, PALETTE.outline);
  px(7, 8, 18, 17, PALETTE.steelMid);
  px(7, 8, 18, 1, PALETTE.steelLight);
  px(8, 10, 16, 13, PALETTE.deepNavy);
  px(9, 11, 14, 11, PALETTE.rackShadow);

  // Wire mesh grid lines across basket floor.
  for (const gx of [12, 16, 20]) {
    px(gx, 11, 1, 11, PALETTE.rackBase);
  }
  for (const gy of [14, 18]) {
    px(9, gy, 14, 1, PALETTE.rackBase);
  }

  // Wholesale grocery accents inside basket.
  px(9, 18, 5, 4, PALETTE.outline);
  px(10, 19, 3, 2, PALETTE.cardboardWarm);
  px(10, 19, 2, 1, PALETTE.flameCore);
  px(19, 18, 4, 4, PALETTE.outline);
  px(20, 19, 2, 2, PALETTE.crtMint);

  // Cats peeking inside the basket.
  drawVerticalBasketCats(px, catsRescued, bobOffsetY, 14);

  // Front steel wire rim drawn over lower basket contents.
  px(7, 23, 18, 1, PALETTE.steelLight);
  px(7, 24, 18, 1, PALETTE.steelMid);

  // Front caster wheels & amber safety bumper (south side).
  px(6, 25, 3, 4, PALETTE.outline);
  px(7, 26, 1, 2, PALETTE.voidBlack);
  px(23, 25, 3, 4, PALETTE.outline);
  px(24, 26, 1, 2, PALETTE.voidBlack);

  px(6, 25, 20, 4, PALETTE.outline);
  px(7, 26, 18, 2, PALETTE.amberGold);
  px(7, 27, 18, 1, PALETTE.amberDeep);
  px(8, 26, 1, 1, PALETTE.flameCore);
  px(23, 26, 1, 1, PALETTE.flameCore);

  if (bobPhase === 1) {
    px(11, 18, 1, 1, PALETTE.paperWhite);
    px(21, 19, 1, 1, PALETTE.crtBrightGreen);
    px(15, 26, 2, 1, PALETTE.flameCore);
  }
}

function drawCartUp(px: PixelDrawFn, catsRescued: number, bobPhase: 0 | 1): void {
  const bobOffsetY = bobPhase === 1 ? -1 : 0;

  // Front caster wheels & amber safety bumper (north side).
  px(5, 5, 3, 4, PALETTE.outline);
  px(6, 6, 1, 2, PALETTE.voidBlack);
  px(24, 5, 3, 4, PALETTE.outline);
  px(25, 6, 1, 2, PALETTE.voidBlack);

  px(6, 3, 20, 4, PALETTE.outline);
  px(7, 4, 18, 2, PALETTE.amberGold);
  px(7, 5, 18, 1, PALETTE.amberDeep);
  px(8, 4, 1, 1, PALETTE.flameCore);
  px(23, 4, 1, 1, PALETTE.flameCore);

  // Wire basket frame + interior.
  px(6, 6, 20, 19, PALETTE.outline);
  px(7, 7, 18, 17, PALETTE.steelMid);
  px(7, 7, 18, 1, PALETTE.steelLight);
  px(8, 9, 16, 13, PALETTE.deepNavy);
  px(9, 10, 14, 11, PALETTE.rackShadow);

  for (const gx of [12, 16, 20]) {
    px(gx, 10, 1, 11, PALETTE.rackBase);
  }
  for (const gy of [13, 17]) {
    px(9, gy, 14, 1, PALETTE.rackBase);
  }

  // Wholesale grocery accents tucked near front of basket.
  px(9, 10, 5, 4, PALETTE.outline);
  px(10, 11, 3, 2, PALETTE.cardboardWarm);
  px(19, 10, 4, 4, PALETTE.outline);
  px(20, 11, 2, 2, PALETTE.crtMint);

  // Cats peeking inside the basket.
  drawVerticalBasketCats(px, catsRescued, bobOffsetY, 16);

  // Rear steel rim & caster wheels.
  px(7, 22, 18, 1, PALETTE.steelLight);
  px(7, 23, 18, 1, PALETTE.steelMid);
  px(6, 23, 3, 4, PALETTE.outline);
  px(7, 24, 1, 2, PALETTE.voidBlack);
  px(23, 23, 3, 4, PALETTE.outline);
  px(24, 24, 1, 2, PALETTE.voidBlack);

  // Rear push handle (south side, near Brandon's hands).
  px(8, 24, 2, 2, PALETTE.outline);
  px(22, 24, 2, 2, PALETTE.outline);
  px(9, 24, 1, 2, PALETTE.steelMid);
  px(22, 24, 1, 2, PALETTE.steelMid);
  px(6, 25, 20, 4, PALETTE.outline);
  px(7, 26, 18, 2, PALETTE.hazardRed);
  px(7, 27, 18, 1, PALETTE.flameCrimson);

  if (bobPhase === 1) {
    px(11, 11, 1, 1, PALETTE.flameCore);
    px(21, 11, 1, 1, PALETTE.paperWhite);
    px(15, 4, 2, 1, PALETTE.flameCore);
  }
}

function drawCartSide(px: PixelDrawFn, facing: 'left' | 'right', catsRescued: number, bobPhase: 0 | 1): void {
  const bobOffsetY = bobPhase === 1 ? -1 : 0;
  const mirrorX = (x: number, w: number): number => (facing === 'left' ? x : 32 - x - w);
  const sPx: PixelDrawFn = (x, y, w, h, hex) => {
    px(mirrorX(x, w), y, w, h, hex);
  };

  // Front safety bumper (left when facing left).
  sPx(2, 11, 4, 12, PALETTE.outline);
  sPx(3, 12, 2, 10, PALETTE.amberGold);
  sPx(3, 19, 2, 3, PALETTE.amberDeep);
  sPx(3, 13, 1, 1, PALETTE.flameCore);

  // Rear push handle rising on opposite side.
  sPx(24, 8, 3, 11, PALETTE.outline);
  sPx(25, 9, 1, 9, PALETTE.steelLight);
  sPx(25, 6, 4, 5, PALETTE.outline);
  sPx(26, 7, 2, 3, PALETTE.hazardRed);
  sPx(26, 9, 2, 1, PALETTE.flameCrimson);

  // Wire basket upper rim & interior opening.
  sPx(5, 8, 20, 15, PALETTE.outline);
  sPx(6, 9, 18, 13, PALETTE.steelMid);
  sPx(6, 9, 18, 1, PALETTE.steelLight);
  sPx(7, 10, 16, 8, PALETTE.deepNavy);
  sPx(8, 11, 14, 6, PALETTE.rackShadow);

  // Grocery accents tucked inside front corner of basket.
  sPx(8, 13, 4, 4, PALETTE.outline);
  sPx(9, 14, 2, 2, PALETTE.cardboardWarm);
  sPx(12, 14, 3, 3, PALETTE.outline);
  sPx(13, 15, 1, 1, PALETTE.crtMint);

  // Cats peeking out above the side rail.
  drawHorizontalBasketCats(px, catsRescued, bobOffsetY, facing === 'left' ? 15 : 17);

  // Side wire-mesh wall (drawn over lower cat chests so they sit inside basket).
  sPx(6, 17, 18, 5, PALETTE.rackBase);
  sPx(6, 17, 18, 1, PALETTE.steelLight);
  sPx(6, 21, 18, 1, PALETTE.steelMid);
  for (const gx of [9, 13, 17, 21]) {
    sPx(gx, 18, 1, 3, PALETTE.steelMid);
    sPx(gx, 18, 1, 1, PALETTE.steelLight);
  }

  // Lower chassis rail & caster wheels.
  sPx(7, 23, 16, 2, PALETTE.outline);
  sPx(8, 23, 14, 1, PALETTE.rackShadow);
  sPx(6, 24, 5, 5, PALETTE.outline);
  sPx(7, 25, 3, 3, PALETTE.voidBlack);
  sPx(8, 26, 1, 1, PALETTE.steelMid);
  sPx(19, 24, 5, 5, PALETTE.outline);
  sPx(20, 25, 3, 3, PALETTE.voidBlack);
  sPx(21, 26, 1, 1, PALETTE.steelMid);

  if (bobPhase === 1) {
    sPx(9, 14, 1, 1, PALETTE.flameCore);
    sPx(13, 14, 1, 1, PALETTE.crtBrightGreen);
    sPx(3, 15, 1, 2, PALETTE.paperWhite);
  }
}

function drawCartFrame(px: PixelDrawFn, dir: CardinalDirection, catsRescued: number, bobPhase: 0 | 1): void {
  switch (dir) {
    case 'down':
      drawCartDown(px, catsRescued, bobPhase);
      break;
    case 'up':
      drawCartUp(px, catsRescued, bobPhase);
      break;
    case 'left':
    case 'right':
      drawCartSide(px, dir, catsRescued, bobPhase);
      break;
  }
}

/**
 * Generates the procedural 32-frame directional shopping cart spritesheet (`cart-atlas`)
 * matching `getCartFrameIndex(dir, catsRescued, bobPhase)` in `assetKeys.ts`.
 */
export function generateCartTextures(scene: Phaser.Scene): void {
  createPixelSpritesheet(
    scene,
    SPRITE_KEYS.cartAtlas,
    CART_FRAME_SIZE,
    CART_FRAME_SIZE,
    CART_ATLAS_COLS,
    CART_ATLAS_ROWS,
    (ctx, frameIndex, originX, originY) => {
      const bobPhase: 0 | 1 = frameIndex >= 16 ? 1 : 0;
      const localIndex = frameIndex % 16;
      const dirIndex = Math.floor(localIndex / 4);
      const catsRescued = localIndex % 4;
      const dir = CARDINAL_DIRECTIONS[dirIndex] ?? 'down';
      const px = makePixelDrawer(ctx, originX, originY);
      drawCartFrame(px, dir, catsRescued, bobPhase);
    },
  );
}
