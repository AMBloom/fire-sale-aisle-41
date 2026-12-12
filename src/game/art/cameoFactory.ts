import type Phaser from 'phaser';
import { ANIM_KEYS, SPRITE_KEYS } from './assetKeys.ts';
import { PALETTE, type PaletteHex } from './palette.ts';
import { createPixelSpritesheet } from './pixelCanvas.ts';

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: PaletteHex,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function box(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: PaletteHex,
  outline: PaletteHex = PALETTE.outline,
): void {
  px(ctx, x, y, w, h, outline);
  if (w > 2 && h > 2) {
    px(ctx, x + 1, y + 1, w - 2, h - 2, fill);
  }
}

function drawForegroundFlameTongue(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  baseX: number,
  baseY: number,
  height: number,
  halfW: number,
  leanX: number,
): void {
  const tipY = baseY - height;
  for (let y = tipY; y <= baseY; y += 1) {
    const t = (baseY - y) / Math.max(1, height);
    const cx = Math.round(baseX + leanX * t * t);
    const w = Math.max(1, Math.round(halfW * (1 - t * 0.78)));
    const outerLeft = cx - w;
    const outerRight = cx + w;
    for (let x = outerLeft; x <= outerRight; x += 1) {
      const dist = Math.abs(x - cx) / Math.max(1, w);
      let color: PaletteHex = PALETTE.flameCrimson;
      if (t < 0.16 && dist > 0.65) {
        color = PALETTE.brandonSneakerLeftShadow;
      } else if (dist < 0.25 && t < 0.52) {
        color = PALETTE.flameCore;
      } else if (dist < 0.5 && t < 0.7) {
        color = PALETTE.flameGold;
      } else if (dist < 0.74 && t < 0.85) {
        color = PALETTE.flameOrange;
      } else if (t < 0.9) {
        color = PALETTE.flameRedOrange;
      }
      px(ctx, ox + x, oy + y, 1, 1, color);
    }
  }
}

/**
 * Draws 1 of 4 frames (64x64, 2x2 tiles) of Sam seated calmly at his double-monitor dev console:
 * frames 0..1 = calm typing; frames 2..3 = fire-engulfed ("This is fine...").
 */
function drawSamCameoFrame(
  ctx: CanvasRenderingContext2D,
  frameIndex: number,
  originX: number,
  originY: number,
): void {
  const engulfed = frameIndex >= 2;
  const alt = frameIndex % 2 === 1;

  // Anti-static dark floor mat & shadow under the workstation (x = 5..59, y = 43..60).
  px(ctx, originX + 5, originY + 45, 54, 15, PALETTE.outline);
  px(ctx, originX + 7, originY + 46, 50, 12, PALETTE.voidBlack);

  // High-back ergonomic dev chair behind Sam (x = 22..42, y = 6..27).
  box(ctx, originX + 23, originY + 6, 18, 22, PALETTE.rackShadow);
  px(ctx, originX + 25, originY + 8, 14, 18, PALETTE.deepNavy);
  px(ctx, originX + 25, originY + 7, 14, 2, PALETTE.steelMid);

  // Sam's slate/teal dev hoodie & shoulders behind keyboard (y = 26..38).
  box(ctx, originX + 20, originY + 26, 24, 12, PALETTE.rackBase);
  px(ctx, originX + 22, originY + 27, 20, 4, PALETTE.crtTeal);
  px(ctx, originX + 29, originY + 27, 6, 9, PALETTE.rackShadow);

  // Head & dark hair (x = 24..40, y = 9..28) — pale complexion + crisp outline.
  box(ctx, originX + 24, originY + 10, 16, 18, PALETTE.paperWhite);
  px(ctx, originX + 25, originY + 11, 14, 15, PALETTE.brandonHenleyHighlight);
  px(ctx, originX + 25, originY + 24, 14, 3, PALETTE.brandonHenleyBase);
  px(ctx, originX + 24, originY + 15, 2, 7, PALETTE.brandonHenleyBase);
  px(ctx, originX + 38, originY + 15, 2, 7, PALETTE.brandonHenleyBase);
  // Ears.
  box(ctx, originX + 22, originY + 18, 3, 5, PALETTE.brandonHenleyBase);
  box(ctx, originX + 39, originY + 18, 3, 5, PALETTE.brandonHenleyBase);
  // Dark parted hair.
  box(ctx, originX + 24, originY + 8, 16, 7, PALETTE.brandonHairBase);
  px(ctx, originX + 26, originY + 9, 10, 2, PALETTE.brandonHairHighlight);
  px(ctx, originX + 25, originY + 14, 4, 2, PALETTE.brandonHairBase);
  px(ctx, originX + 36, originY + 14, 3, 2, PALETTE.brandonHairBase);

  // Thick dark-rimmed spectacles (y = 17..22) with CRT cyan or firelit orange lens glare.
  px(ctx, originX + 25, originY + 17, 6, 5, PALETTE.outline);
  px(ctx, originX + 33, originY + 17, 6, 5, PALETTE.outline);
  px(ctx, originX + 31, originY + 18, 2, 2, PALETTE.outline);
  const lensBg = engulfed ? PALETTE.flameCrimson : PALETTE.deepNavy;
  const lensGlint = engulfed
    ? alt
      ? PALETTE.flameCore
      : PALETTE.flameGold
    : PALETTE.brandonSneakerRightHighlight;
  px(ctx, originX + 26, originY + 18, 4, 3, lensBg);
  px(ctx, originX + 34, originY + 18, 4, 3, lensBg);
  px(ctx, originX + 26, originY + 18, 2, 1, lensGlint);
  px(ctx, originX + 34, originY + 18, 2, 1, lensGlint);
  px(ctx, originX + 28, originY + 19, 1, 1, PALETTE.paperWhite);
  px(ctx, originX + 36, originY + 19, 1, 1, PALETTE.paperWhite);

  // Neat prominent dark mustache & unfazed calm mouth below nose.
  px(ctx, originX + 31, originY + 21, 2, 2, PALETTE.brandonJoggersHighlight);
  px(ctx, originX + 27, originY + 23, 10, 2, PALETTE.brandonHairShadow);
  px(ctx, originX + 28, originY + 23, 8, 2, PALETTE.brandonHairBase);
  px(ctx, originX + 26, originY + 24, 2, 1, PALETTE.brandonHairBase);
  px(ctx, originX + 36, originY + 24, 2, 1, PALETTE.brandonHairBase);
  px(ctx, originX + 30, originY + 26, 4, 1, PALETTE.brandonJoggersShadow);

  // Wide charcoal dev desk in front of Sam (x = 4..60, y = 35..57).
  box(ctx, originX + 4, originY + 35, 56, 22, PALETTE.rackDeep);
  px(ctx, originX + 5, originY + 36, 54, 10, PALETTE.rackShadow);
  px(ctx, originX + 5, originY + 36, 54, 2, PALETTE.rackHighlight);
  px(ctx, originX + 5, originY + 46, 54, 2, PALETTE.outline);
  // Desk cable grommet & subtle bevels.
  px(ctx, originX + 7, originY + 49, 20, 6, PALETTE.deepNavy);
  px(ctx, originX + 37, originY + 49, 20, 6, PALETTE.deepNavy);

  // Mechanical keyboard (x = 24..40, y = 37..43) + pale typing hands alternating keys.
  box(ctx, originX + 24, originY + 37, 16, 6, PALETTE.outline);
  px(ctx, originX + 25, originY + 38, 14, 4, PALETTE.steelMid);
  px(ctx, originX + 26, originY + 39, 12, 1, engulfed ? PALETTE.flameOrange : PALETTE.crtMint);
  const leftHandX = alt ? 26 : 27;
  const rightHandX = alt ? 36 : 35;
  box(ctx, originX + leftHandX, originY + 35, 4, 4, PALETTE.brandonHenleyHighlight);
  box(ctx, originX + rightHandX, originY + 35, 4, 4, PALETTE.brandonHenleyHighlight);

  // Coffee mug beside keyboard ("Fine." mug).
  box(ctx, originX + 43, originY + 37, 5, 6, PALETTE.paperWhite);
  px(ctx, originX + 44, originY + 38, 3, 2, PALETTE.brandonSkinShadow);

  // Twin widescreen monitors mounted on left & right wings of the dev console (y = 20..36).
  // Left monitor: code editor.
  box(ctx, originX + 3, originY + 20, 19, 15, PALETTE.steelMid);
  px(ctx, originX + 4, originY + 21, 17, 11, engulfed ? PALETTE.deepNavy : PALETTE.voidBlack);
  px(ctx, originX + 11, originY + 35, 3, 3, PALETTE.outline);
  px(ctx, originX + 9, originY + 37, 7, 2, PALETTE.steelMid);
  px(ctx, originX + 5, originY + 22, 9, 1, engulfed ? PALETTE.flameGold : PALETTE.crtBrightGreen);
  px(ctx, originX + 5, originY + 24, 13, 1, engulfed ? PALETTE.flameOrange : PALETTE.crtMint);
  px(ctx, originX + 6, originY + 26, 10, 1, engulfed ? PALETTE.flameRedOrange : PALETTE.crtGreen);
  px(ctx, originX + 5, originY + 28, alt ? 12 : 8, 1, engulfed ? PALETTE.flameGold : PALETTE.amberGold);
  if (alt && !engulfed) {
    px(ctx, originX + 14, originY + 28, 2, 2, PALETTE.crtBrightGreen);
  }

  // Right monitor: build logs / terminal telemetry.
  box(ctx, originX + 42, originY + 20, 19, 15, PALETTE.steelMid);
  px(ctx, originX + 43, originY + 21, 17, 11, PALETTE.deepNavy);
  px(ctx, originX + 50, originY + 35, 3, 3, PALETTE.outline);
  px(ctx, originX + 48, originY + 37, 7, 2, PALETTE.steelMid);
  px(
    ctx,
    originX + 44,
    originY + 22,
    11,
    1,
    engulfed ? PALETTE.flameCore : PALETTE.brandonSneakerRightHighlight,
  );
  px(ctx, originX + 44, originY + 24, 14, 1, engulfed ? PALETTE.flameOrange : PALETTE.amberGold);
  px(ctx, originX + 44, originY + 26, 9, 1, engulfed ? PALETTE.flameCrimson : PALETTE.crtBrightGreen);
  px(ctx, originX + 44, originY + 28, 13, 2, engulfed ? PALETTE.flameRedOrange : PALETTE.crtTeal);
  if (alt) {
    px(ctx, originX + 45, originY + 30, 8, 1, engulfed ? PALETTE.flameGold : PALETTE.paperWhite);
  }

  // Engulfed frames (2 & 3): flickering foreground flame tongues licking across front & flanks of desk.
  if (engulfed) {
    const sway = alt ? 2 : -2;
    drawForegroundFlameTongue(ctx, originX, originY, 10, 59, alt ? 20 : 17, 5, sway);
    drawForegroundFlameTongue(ctx, originX, originY, 22, 60, alt ? 16 : 21, 5, -sway);
    drawForegroundFlameTongue(ctx, originX, originY, 33, 61, alt ? 22 : 18, 6, sway);
    drawForegroundFlameTongue(ctx, originX, originY, 44, 60, alt ? 17 : 20, 5, -sway);
    drawForegroundFlameTongue(ctx, originX, originY, 55, 59, alt ? 21 : 16, 5, sway);

    // Side flames curling beside monitors (Sam himself keeps calmly typing above the desk).
    drawForegroundFlameTongue(ctx, originX, originY, 5, 44, alt ? 15 : 12, 3, -1);
    drawForegroundFlameTongue(ctx, originX, originY, 59, 44, alt ? 12 : 15, 3, 1);

    // Detached rising glowing embers above monitors.
    px(ctx, originX + (alt ? 15 : 13), originY + (alt ? 13 : 16), 2, 2, PALETTE.flameCore);
    px(ctx, originX + (alt ? 49 : 51), originY + (alt ? 15 : 12), 2, 2, PALETTE.flameGold);
    px(ctx, originX + (alt ? 31 : 29), originY + 46, 2, 2, PALETTE.flameGold);
  }
}

/**
 * Generates crisp procedural spritesheets and animations for easter-egg cameo characters (#113).
 */
export function generateCameoTextures(scene: Phaser.Scene): void {
  createPixelSpritesheet(scene, SPRITE_KEYS.cameoSam, 64, 64, 4, 1, drawSamCameoFrame);

  if (scene.anims) {
    if (!scene.anims.exists(ANIM_KEYS.cameoSamCalm) && scene.textures.exists(SPRITE_KEYS.cameoSam)) {
      scene.anims.create({
        key: ANIM_KEYS.cameoSamCalm,
        frames: scene.anims.generateFrameNumbers(SPRITE_KEYS.cameoSam, { start: 0, end: 1 }),
        frameRate: 3,
        repeat: -1,
      });
    }
    if (!scene.anims.exists(ANIM_KEYS.cameoSamEngulfed) && scene.textures.exists(SPRITE_KEYS.cameoSam)) {
      scene.anims.create({
        key: ANIM_KEYS.cameoSamEngulfed,
        frames: scene.anims.generateFrameNumbers(SPRITE_KEYS.cameoSam, { start: 2, end: 3 }),
        frameRate: 8,
        repeat: -1,
      });
    }
  }
}
