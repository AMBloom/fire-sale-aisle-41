import type Phaser from 'phaser';
import {
  CAMEO_SPECS,
  getCameoFrameDimensions,
  resolveCameoCalmAnimKey,
  resolveCameoEngulfedAnimKey,
  resolveCameoTextureKey,
  type CameoColorRamp,
  type CameoProceduralAppearance,
  type CameoSkinPreset,
  type CameoSpec,
} from '../data/cameos.ts';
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

interface FramePainter {
  px(x: number, y: number, w: number, h: number, color: PaletteHex): void;
  box(x: number, y: number, w: number, h: number, fill: PaletteHex, outline?: PaletteHex): void;
  flame(baseX: number, baseY: number, height: number, halfW: number, leanX: number): void;
}

function makeClippedPainter(
  ctx: CanvasRenderingContext2D,
  originX: number,
  originY: number,
  frameW: number,
  frameH: number,
): FramePainter {
  const drawPx = (x: number, y: number, w: number, h: number, color: PaletteHex): void => {
    const x0 = Math.max(0, Math.trunc(x));
    const y0 = Math.max(0, Math.trunc(y));
    const x1 = Math.min(frameW, Math.trunc(x + w));
    const y1 = Math.min(frameH, Math.trunc(y + h));
    if (x1 <= x0 || y1 <= y0) {
      return;
    }
    ctx.fillStyle = color;
    ctx.fillRect(originX + x0, originY + y0, x1 - x0, y1 - y0);
  };

  const drawBox = (
    x: number,
    y: number,
    w: number,
    h: number,
    fill: PaletteHex,
    outline: PaletteHex = PALETTE.outline,
  ): void => {
    drawPx(x, y, w, h, outline);
    if (w > 2 && h > 2) {
      drawPx(x + 1, y + 1, w - 2, h - 2, fill);
    }
  };

  const drawFlame = (baseX: number, baseY: number, height: number, halfW: number, leanX: number): void => {
    const tipY = baseY - height;
    for (let y = tipY; y <= baseY; y += 1) {
      if (y < 0 || y >= frameH) {
        continue;
      }
      const t = (baseY - y) / Math.max(1, height);
      const cx = Math.round(baseX + leanX * t * t);
      const w = Math.max(1, Math.round(halfW * (1 - t * 0.78)));
      for (let x = cx - w; x <= cx + w; x += 1) {
        if (x < 0 || x >= frameW) {
          continue;
        }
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
        drawPx(x, y, 1, 1, color);
      }
    }
  };

  return { px: drawPx, box: drawBox, flame: drawFlame };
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

const SKIN_PRESET_RAMPS: Readonly<Record<CameoSkinPreset, CameoColorRamp>> = {
  light: {
    highlight: PALETTE.paperWhite,
    base: PALETTE.brandonHenleyHighlight,
    shadow: PALETTE.brandonHenleyBase,
  },
  warm: {
    highlight: PALETTE.brandonSkinHighlight,
    base: PALETTE.cardboardWarm,
    shadow: PALETTE.brandonSkinBase,
  },
  medium: {
    highlight: PALETTE.brandonSkinHighlight,
    base: PALETTE.brandonSkinBase,
    shadow: PALETTE.brandonSkinShadow,
  },
  deep: {
    highlight: PALETTE.brandonSkinBase,
    base: PALETTE.brandonSkinShadow,
    shadow: PALETTE.brandonJoggersShadow,
  },
};

function resolveSkinRamp(skin: CameoSkinPreset | CameoColorRamp): CameoColorRamp {
  return typeof skin === 'string' ? SKIN_PRESET_RAMPS[skin] : skin;
}

function resolveHairRamp(hairColor: PaletteHex | CameoColorRamp): CameoColorRamp {
  if (typeof hairColor !== 'string') {
    return hairColor;
  }
  return {
    highlight: hairColor,
    base: hairColor,
    shadow: PALETTE.outline,
  };
}

function drawHair(
  p: FramePainter,
  style: CameoProceduralAppearance['hairStyle'],
  ramp: CameoColorRamp,
  hx: number,
  hy: number,
  hw: number,
  hh: number,
): void {
  if (style === 'bald') {
    return;
  }
  const topH = Math.max(4, Math.floor(hh * 0.36));
  if (style === 'short') {
    p.box(hx, hy - 1, hw, topH, ramp.base);
    p.px(hx + 2, hy, Math.max(2, hw - 4), 1, ramp.highlight);
    return;
  }
  if (style === 'parted') {
    p.box(hx, hy - 1, hw, topH + 1, ramp.base);
    p.px(hx + 2, hy, Math.max(2, hw - 6), 2, ramp.highlight);
    p.px(hx + 1, hy + topH - 1, 3, 2, ramp.base);
    p.px(hx + hw - 4, hy + topH - 1, 3, 2, ramp.base);
    return;
  }
  if (style === 'curly') {
    p.box(hx - 1, hy - 2, hw + 2, topH + 2, ramp.base);
    p.px(hx + 1, hy - 1, 2, 2, ramp.highlight);
    p.px(hx + Math.floor(hw / 2), hy - 1, 2, 2, ramp.highlight);
    p.px(hx + hw - 3, hy, 2, 2, ramp.highlight);
    p.box(hx - 2, hy + 2, 3, 6, ramp.base);
    p.box(hx + hw - 1, hy + 2, 3, 6, ramp.base);
    return;
  }
  if (style === 'bun') {
    p.box(hx + Math.floor(hw / 2) - 3, hy - 5, 6, 5, ramp.base);
    p.px(hx + Math.floor(hw / 2) - 1, hy - 4, 2, 2, ramp.highlight);
    p.box(hx, hy - 1, hw, topH, ramp.base);
    p.px(hx + 2, hy, Math.max(2, hw - 4), 1, ramp.highlight);
    return;
  }
  // Long hair frames both sides of the face and drapes behind the shoulders.
  p.box(hx - 1, hy - 1, hw + 2, topH + 1, ramp.base);
  p.box(hx - 2, hy + 2, 4, hh + 3, ramp.base);
  p.box(hx + hw - 2, hy + 2, 4, hh + 3, ramp.base);
  p.px(hx + 2, hy, Math.max(2, hw - 4), 2, ramp.highlight);
}

function drawHat(
  p: FramePainter,
  style: NonNullable<CameoProceduralAppearance['hat']>,
  hatColor: PaletteHex,
  hx: number,
  hy: number,
  hw: number,
): void {
  if (style === 'none') {
    return;
  }
  if (style === 'cap') {
    p.box(hx - 1, hy - 3, hw + 2, 6, hatColor);
    p.box(hx + 1, hy + 2, hw + 1, 3, hatColor);
    p.px(hx + 2, hy - 2, Math.max(2, hw - 4), 1, PALETTE.paperWhite);
    return;
  }
  if (style === 'beanie') {
    p.box(hx - 1, hy - 4, hw + 2, 7, hatColor);
    p.px(hx, hy + 1, hw, 2, PALETTE.outline);
    p.px(hx + 2, hy - 3, Math.max(2, hw - 4), 1, PALETTE.paperWhite);
    return;
  }
  if (style === 'headband') {
    p.box(hx, hy + 1, hw, 3, hatColor);
    p.px(hx + 2, hy + 2, Math.max(2, hw - 4), 1, PALETTE.paperWhite);
    return;
  }
  // Chef toque.
  p.box(hx - 1, hy - 6, hw + 2, 7, PALETTE.paperWhite);
  p.box(hx, hy - 1, hw, 3, hatColor);
}

function drawEyesAndGlasses(
  p: FramePainter,
  style: NonNullable<CameoProceduralAppearance['glasses']>,
  hx: number,
  ey: number,
  hw: number,
  engulfed: boolean,
  alt: boolean,
): void {
  const leftEyeX = hx + 2;
  const rightEyeX = hx + hw - 6;
  const glint = engulfed ? (alt ? PALETTE.flameCore : PALETTE.flameGold) : PALETTE.paperWhite;

  if (style === 'none') {
    p.px(leftEyeX + 1, ey, 2, 2, PALETTE.outline);
    p.px(rightEyeX + 1, ey, 2, 2, PALETTE.outline);
    p.px(leftEyeX + 1, ey, 1, 1, glint);
    p.px(rightEyeX + 1, ey, 1, 1, glint);
    return;
  }

  const lensFill = engulfed
    ? PALETTE.flameCrimson
    : style === 'shades'
      ? PALETTE.voidBlack
      : PALETTE.deepNavy;
  const rimH = style === 'round' ? 4 : 5;
  p.px(leftEyeX - 1, ey - 1, 5, rimH, PALETTE.outline);
  p.px(rightEyeX - 1, ey - 1, 5, rimH, PALETTE.outline);
  p.px(leftEyeX + 4, ey, Math.max(1, rightEyeX - leftEyeX - 5), 1, PALETTE.outline);
  p.px(leftEyeX, ey, 3, rimH - 2, lensFill);
  p.px(rightEyeX, ey, 3, rimH - 2, lensFill);
  p.px(leftEyeX, ey, style === 'thick' ? 2 : 1, 1, engulfed ? glint : PALETTE.brandonSneakerRightHighlight);
  p.px(rightEyeX, ey, style === 'thick' ? 2 : 1, 1, engulfed ? glint : PALETTE.brandonSneakerRightHighlight);
}

function drawFacialHair(
  p: FramePainter,
  style: NonNullable<CameoProceduralAppearance['facialHair']>,
  hairRamp: CameoColorRamp,
  hx: number,
  hy: number,
  hw: number,
  hh: number,
): void {
  if (style === 'none') {
    return;
  }
  const mouthY = hy + hh - 5;
  if (style === 'mustache') {
    p.px(hx + 3, mouthY, Math.max(4, hw - 6), 2, hairRamp.base);
    return;
  }
  if (style === 'stubble') {
    p.px(hx + 2, mouthY + 1, hw - 4, 3, hairRamp.shadow);
    p.px(hx + 3, mouthY + 2, hw - 6, 1, hairRamp.base);
    return;
  }
  // Full beard.
  p.box(hx + 1, mouthY, hw - 2, 6, hairRamp.base);
  p.px(hx + 3, mouthY + 2, Math.max(2, hw - 6), 2, hairRamp.shadow);
}

function drawProp(
  p: FramePainter,
  prop: NonNullable<CameoProceduralAppearance['prop']>,
  px0: number,
  py0: number,
  engulfed: boolean,
  alt: boolean,
): void {
  if (prop === 'none') {
    return;
  }
  const bob = alt ? -1 : 0;
  const y = py0 + bob;
  switch (prop) {
    case 'coffee': {
      p.box(px0, y, 5, 6, PALETTE.paperWhite);
      p.px(px0 + 1, y + 1, 3, 2, PALETTE.brandonSkinShadow);
      if (!engulfed) {
        p.px(px0 + (alt ? 2 : 1), y - 2, 1, 2, PALETTE.steelLight);
      }
      return;
    }
    case 'clipboard': {
      p.box(px0, y - 1, 6, 8, PALETTE.cardboardWarm);
      p.px(px0 + 1, y + 1, 4, 5, PALETTE.paperWhite);
      p.px(px0 + 2, y - 1, 2, 1, PALETTE.steelMid);
      p.px(px0 + 2, y + 2, 2, 1, PALETTE.rackShadow);
      return;
    }
    case 'synth': {
      p.box(px0 - 2, y + 1, 12, 6, PALETTE.rackDeep);
      p.px(px0 - 1, y + 3, 10, 3, PALETTE.paperWhite);
      p.px(px0, y + 3, 2, 2, PALETTE.outline);
      p.px(px0 + 4, y + 3, 2, 2, PALETTE.outline);
      p.px(px0 + 7, y + 2, 2, 1, engulfed ? PALETTE.flameGold : PALETTE.crtBrightGreen);
      return;
    }
    case 'guitar': {
      p.box(px0 - 1, y + 2, 7, 6, PALETTE.amberDeep);
      p.px(px0 + 1, y + 4, 3, 2, PALETTE.outline);
      p.box(px0 + 4, y - 3, 2, 7, PALETTE.brandonSkinShadow);
      return;
    }
    case 'cat_plush': {
      p.box(px0, y + 1, 6, 5, PALETTE.gingerCat);
      p.px(px0, y, 2, 2, PALETTE.gingerCat);
      p.px(px0 + 4, y, 2, 2, PALETTE.gingerCat);
      p.px(px0 + 1, y + 3, 1, 1, PALETTE.outline);
      p.px(px0 + 4, y + 3, 1, 1, PALETTE.outline);
      return;
    }
    case 'wine': {
      p.box(px0 + 1, y - 2, 4, 4, PALETTE.paperWhite);
      p.px(px0 + 2, y - 1, 2, 2, PALETTE.flameCrimson);
      p.px(px0 + 2, y + 2, 2, 3, PALETTE.steelLight);
      p.px(px0 + 1, y + 5, 4, 1, PALETTE.steelLight);
      return;
    }
    case 'camera': {
      p.box(px0, y + 1, 7, 5, PALETTE.rackShadow);
      p.box(px0 + 2, y + 2, 3, 3, PALETTE.brandonSneakerRightBase);
      p.px(px0 + 5, y, 2, 1, PALETTE.paperWhite);
      return;
    }
    case 'book': {
      p.box(px0, y, 6, 7, PALETTE.crtTeal);
      p.px(px0 + 1, y + 1, 1, 5, PALETTE.paperWhite);
      p.px(px0 + 3, y + 2, 2, 1, PALETTE.amberGold);
      return;
    }
  }
}

function drawStand(
  p: FramePainter,
  style: NonNullable<CameoProceduralAppearance['stand']>,
  standColor: PaletteHex,
  x: number,
  y: number,
  w: number,
  h: number,
  engulfed: boolean,
  alt: boolean,
): void {
  if (style === 'none') {
    return;
  }
  p.box(x, y, w, h, standColor);
  p.px(x + 1, y + 1, w - 2, 2, PALETTE.steelLight);
  if (style === 'desk') {
    p.px(x + 1, y + 3, w - 2, Math.max(2, h - 10), PALETTE.rackShadow);
    p.px(x + 3, y + h - 5, Math.floor(w * 0.35), 3, PALETTE.deepNavy);
    p.px(x + w - Math.floor(w * 0.35) - 3, y + h - 5, Math.floor(w * 0.35), 3, PALETTE.deepNavy);
    return;
  }
  if (style === 'booth') {
    p.px(x + 2, y + 4, w - 4, Math.max(2, h - 6), PALETTE.deepNavy);
    p.px(x + 4, y + 6, w - 8, 2, engulfed ? PALETTE.flameOrange : alt ? PALETTE.crtMint : PALETTE.crtTeal);
    return;
  }
  // Table.
  p.px(x + 2, y + 3, w - 4, Math.max(2, h - 5), PALETTE.rackShadow);
}

/**
 * Shared procedural trait-composer rendering a crisp 4-frame spritesheet cell:
 * frames 0..1 = calm idle with subtle bob; frames 2..3 = engulfed with flickering foreground flames.
 */
function drawProceduralCameoFrame(
  ctx: CanvasRenderingContext2D,
  appearance: CameoProceduralAppearance,
  frameW: number,
  frameH: number,
  frameIndex: number,
  originX: number,
  originY: number,
): void {
  const p = makeClippedPainter(ctx, originX, originY, frameW, frameH);
  const engulfed = frameIndex >= 2;
  const alt = frameIndex % 2 === 1;
  const bob = alt ? 1 : 0;
  const isLarge = frameW >= 64;

  const skin = resolveSkinRamp(appearance.skin);
  const hair = resolveHairRamp(appearance.hairColor);
  const stand = appearance.stand ?? (isLarge ? 'table' : 'none');
  const standColor = appearance.standColor ?? PALETTE.rackDeep;
  const hatColor = appearance.hatColor ?? appearance.topAccentColor ?? PALETTE.amberGold;
  const shoeColor = appearance.shoeColor ?? PALETTE.rackDeep;
  const accent = appearance.topAccentColor ?? PALETTE.crtMint;

  // Ground shadow.
  if (isLarge) {
    p.px(8, 46, 48, 13, PALETTE.outline);
    p.px(10, 48, 44, 9, PALETTE.voidBlack);
  } else {
    p.px(6, 42, 20, 4, PALETTE.outline);
    p.px(8, 43, 16, 2, PALETTE.voidBlack);
  }

  const headW = isLarge ? 16 : 14;
  const headH = isLarge ? 16 : 14;
  const headX = Math.floor((frameW - headW) / 2);
  const headY = (isLarge ? 10 : 8) + bob;

  // Torso, legs, shoes.
  const torsoW = isLarge ? 22 : 16;
  const torsoH = isLarge ? 14 : 11;
  const torsoX = Math.floor((frameW - torsoW) / 2);
  const torsoY = headY + headH - 1;

  p.box(torsoX, torsoY, torsoW, torsoH, appearance.topColor);
  p.px(torsoX + 2, torsoY + 1, torsoW - 4, 3, accent);

  if (stand === 'none' || !isLarge) {
    const legsY = torsoY + torsoH - 1;
    const legW = isLarge ? 7 : 5;
    const legH = isLarge ? 14 : 11;
    p.box(torsoX + 2, legsY, legW, legH, appearance.bottomColor);
    p.box(torsoX + torsoW - 2 - legW, legsY, legW, legH, appearance.bottomColor);
    p.box(torsoX + 1, legsY + legH - 2, legW + 1, 4, shoeColor);
    p.box(torsoX + torsoW - 2 - legW, legsY + legH - 2, legW + 1, 4, shoeColor);
  }

  // Arms & hands.
  p.box(torsoX - 3, torsoY + 2, 4, isLarge ? 10 : 8, appearance.topColor);
  p.box(torsoX + torsoW - 1, torsoY + 2, 4, isLarge ? 10 : 8, appearance.topColor);
  p.box(torsoX - 3, torsoY + (isLarge ? 10 : 8), 4, 3, skin.base);
  p.box(torsoX + torsoW - 1, torsoY + (isLarge ? 10 : 8), 4, 3, skin.base);

  // Head + ears + hair + hat + face features.
  p.box(headX - 2, headY + 6, 3, 4, skin.shadow);
  p.box(headX + headW - 1, headY + 6, 3, 4, skin.shadow);
  p.box(headX, headY, headW, headH, skin.highlight);
  p.px(headX + 1, headY + 2, headW - 2, headH - 5, skin.base);
  p.px(headX + 1, headY + headH - 3, headW - 2, 2, skin.shadow);

  drawHair(p, appearance.hairStyle, hair, headX, headY, headW, headH);
  if (appearance.hat && appearance.hat !== 'none') {
    drawHat(p, appearance.hat, hatColor, headX, headY, headW);
  }
  drawEyesAndGlasses(p, appearance.glasses ?? 'none', headX, headY + 7, headW, engulfed, alt);
  if (appearance.facialHair && appearance.facialHair !== 'none') {
    drawFacialHair(p, appearance.facialHair, hair, headX, headY, headW, headH);
  } else {
    p.px(headX + Math.floor(headW / 2) - 2, headY + headH - 3, 4, 1, skin.shadow);
  }

  // Optional stand/table/booth/desk in front.
  if (stand !== 'none') {
    if (isLarge) {
      drawStand(p, stand, standColor, 8, 36, 48, 20, engulfed, alt);
    } else {
      drawStand(p, stand, standColor, 2, 31, 28, 13, engulfed, alt);
    }
  }

  // Held or desk-mounted prop.
  if (appearance.prop && appearance.prop !== 'none') {
    if (isLarge) {
      drawProp(p, appearance.prop, stand !== 'none' ? 38 : torsoX + torsoW - 2, 32, engulfed, alt);
    } else {
      drawProp(p, appearance.prop, stand !== 'none' ? 18 : torsoX + torsoW - 4, 28, engulfed, alt);
    }
  }

  // Engulfed frames (2 & 3): flickering foreground flame tongues + rising embers.
  if (engulfed) {
    const sway = alt ? 2 : -2;
    if (isLarge) {
      p.flame(12, 59, alt ? 20 : 17, 5, sway);
      p.flame(23, 60, alt ? 16 : 21, 5, -sway);
      p.flame(33, 61, alt ? 21 : 17, 6, sway);
      p.flame(44, 60, alt ? 17 : 20, 5, -sway);
      p.flame(54, 59, alt ? 20 : 16, 5, sway);
      p.flame(6, 44, alt ? 14 : 11, 3, -1);
      p.flame(58, 44, alt ? 11 : 14, 3, 1);
      p.px(alt ? 15 : 13, alt ? 13 : 16, 2, 2, PALETTE.flameCore);
      p.px(alt ? 49 : 51, alt ? 15 : 12, 2, 2, PALETTE.flameGold);
    } else {
      p.flame(7, 45, alt ? 14 : 11, 3, sway > 0 ? 1 : -1);
      p.flame(16, 46, alt ? 13 : 16, 4, sway > 0 ? -1 : 1);
      p.flame(25, 45, alt ? 15 : 12, 3, sway > 0 ? 1 : -1);
      p.px(alt ? 9 : 7, alt ? 11 : 14, 1, 2, PALETTE.flameCore);
      p.px(alt ? 23 : 24, alt ? 13 : 10, 1, 2, PALETTE.flameGold);
    }
  }
}

interface BespokeCameoDrawer {
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly drawFrame: (
    ctx: CanvasRenderingContext2D,
    frameIndex: number,
    originX: number,
    originY: number,
  ) => void;
}

const BESPOKE_CAMEO_DRAWERS: Readonly<Record<string, BespokeCameoDrawer>> = {
  sam_reeves: {
    frameWidth: 64,
    frameHeight: 64,
    drawFrame: drawSamCameoFrame,
  },
};

function registerCameoAnimations(
  scene: Phaser.Scene,
  textureKey: string,
  calmAnimKey: string,
  engulfedAnimKey: string,
): void {
  if (!scene.anims || !scene.textures.exists(textureKey)) {
    return;
  }
  if (!scene.anims.exists(calmAnimKey)) {
    scene.anims.create({
      key: calmAnimKey,
      frames: scene.anims.generateFrameNumbers(textureKey, { start: 0, end: 1 }),
      frameRate: 3,
      repeat: -1,
    });
  }
  if (!scene.anims.exists(engulfedAnimKey)) {
    scene.anims.create({
      key: engulfedAnimKey,
      frames: scene.anims.generateFrameNumbers(textureKey, { start: 2, end: 3 }),
      frameRate: 8,
      repeat: -1,
    });
  }
}

/**
 * Generates procedural spritesheets and registers calm/engulfed animations for every cameo spec.
 * Dispatches bespoke drawers (e.g., `sam_reeves`) first, then `proceduralAppearance` recipes.
 */
export function generateCameoTextures(scene: Phaser.Scene, specs: readonly CameoSpec[] = CAMEO_SPECS): void {
  for (const spec of specs) {
    const textureKey = resolveCameoTextureKey(spec);
    const calmAnimKey = resolveCameoCalmAnimKey(spec);
    const engulfedAnimKey = resolveCameoEngulfedAnimKey(spec);

    const bespoke = BESPOKE_CAMEO_DRAWERS[spec.id];
    if (bespoke) {
      createPixelSpritesheet(
        scene,
        textureKey,
        bespoke.frameWidth,
        bespoke.frameHeight,
        4,
        1,
        bespoke.drawFrame,
      );
    } else if (spec.proceduralAppearance) {
      const appearance = spec.proceduralAppearance;
      const { width, height } = getCameoFrameDimensions(spec);
      createPixelSpritesheet(scene, textureKey, width, height, 4, 1, (ctx, frameIndex, ox, oy) => {
        drawProceduralCameoFrame(ctx, appearance, width, height, frameIndex, ox, oy);
      });
    }

    registerCameoAnimations(scene, textureKey, calmAnimKey, engulfedAnimKey);
  }
}
