import type Phaser from 'phaser';
import { ANIM_KEYS, LANDMARK_KEYS, SPRITE_KEYS } from './assetKeys.ts';
import { PALETTE, type PaletteHex } from './palette.ts';
import { createPixelSpritesheet, createPixelTexture } from './pixelCanvas.ts';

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

/** Draws a crisp 1px-outlined filled rectangle (`PALETTE.outline` border). */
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

function drawWoodenPalletBase(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): void {
  box(ctx, x, y, w, 9, PALETTE.brandonSkinShadow);
  px(ctx, x + 1, y + 1, w - 2, 3, PALETTE.cardboardWarm);
  px(ctx, x + 4, y + 5, 8, 3, PALETTE.outline);
  px(ctx, x + Math.floor(w / 2) - 4, y + 5, 8, 3, PALETTE.outline);
  px(ctx, x + w - 12, y + 5, 8, 3, PALETTE.outline);
}

function drawProduceAvocados(ctx: CanvasRenderingContext2D): void {
  // Ground shadow + large wholesale wooden crate bin.
  px(ctx, 4, 57, 56, 4, PALETTE.outline);
  drawWoodenPalletBase(ctx, 4, 50, 56);
  box(ctx, 6, 30, 52, 22, PALETTE.brandonSkinBase);
  px(ctx, 7, 31, 50, 3, PALETTE.cardboardWarm);
  // Horizontal crate slats.
  px(ctx, 7, 38, 50, 1, PALETTE.outline);
  px(ctx, 7, 45, 50, 1, PALETTE.outline);
  px(ctx, 18, 31, 2, 20, PALETTE.brandonSkinShadow);
  px(ctx, 44, 31, 2, 20, PALETTE.brandonSkinShadow);

  // Front green/gold price placard.
  box(ctx, 21, 35, 22, 11, PALETTE.crtTeal);
  px(ctx, 22, 36, 20, 3, PALETTE.crtBrightGreen);
  px(ctx, 24, 41, 16, 2, PALETTE.flameGold);

  // Pyramid of loose plump avocados rising from y=8..31.
  const rows: ReadonlyArray<{ y: number; startX: number; count: number }> = [
    { y: 24, startX: 9, count: 6 },
    { y: 18, startX: 13, count: 5 },
    { y: 13, startX: 17, count: 4 },
    { y: 8, startX: 22, count: 3 },
  ];
  for (const row of rows) {
    for (let i = 0; i < row.count; i += 1) {
      const ax = row.startX + i * 7;
      const ay = row.y;
      box(ctx, ax, ay, 8, 8, PALETTE.crtGreen);
      px(ctx, ax + 1, ay + 1, 5, 2, PALETTE.crtBrightGreen);
      px(ctx, ax + 2, ay + 4, 4, 2, PALETTE.crtTeal);
      px(ctx, ax + 3, ay + 1, 2, 1, PALETTE.brandonSkinShadow);
    }
  }
}

/** #82: one enormous globe artichoke filling a single 32x32 tile. */
function drawProduceArtichoke(ctx: CanvasRenderingContext2D): void {
  // Ground contact shadow.
  px(ctx, 5, 29, 22, 2, PALETTE.outline);
  px(ctx, 8, 28, 16, 3, PALETTE.outline);

  // Ribbed fibrous stem.
  box(ctx, 12, 23, 8, 7, PALETTE.crtTeal);
  px(ctx, 13, 24, 4, 5, PALETTE.crtGreen);
  px(ctx, 14, 24, 2, 4, PALETTE.crtBrightGreen);

  // Overlapping pointed artichoke bract scales layered bottom-to-crown.
  const drawBract = (x: number, y: number, w: number, h: number, crownTip = false): void => {
    box(ctx, x, y, w, h, PALETTE.crtGreen);
    if (w > 4 && h > 4) {
      px(ctx, x + 1, y + h - 2, w - 2, 1, PALETTE.crtTeal);
      px(ctx, x + 2, y + 1, w - 4, 2, PALETTE.crtBrightGreen);
      px(ctx, x + Math.floor(w / 2) - 1, y + 1, 2, 1, PALETTE.paperWhite);
    } else if (w > 2 && h > 2) {
      px(ctx, x + 1, y + 1, w - 2, 1, PALETTE.crtBrightGreen);
    }
    if (crownTip && w > 2) {
      px(ctx, x + Math.floor(w / 2) - 1, y, 2, 1, PALETTE.brandonSneakerLeftShadow);
    }
  };

  // Tier 1: widest lower outer bracts (y = 18..25).
  drawBract(3, 18, 9, 7);
  drawBract(20, 18, 9, 7);
  drawBract(10, 19, 12, 7);

  // Tier 2: lush mid-lower bracts (y = 13..20).
  drawBract(5, 13, 8, 7);
  drawBract(19, 13, 8, 7);
  drawBract(11, 14, 10, 7);

  // Tier 3: upper cupped bracts (y = 8..15).
  drawBract(7, 8, 7, 7);
  drawBract(18, 8, 7, 7);
  drawBract(12, 9, 8, 7);

  // Tier 4: tight crown bud + purple choke-tip accents (y = 1..9).
  drawBract(10, 4, 6, 6, true);
  drawBract(16, 4, 6, 6, true);
  drawBract(13, 1, 6, 6, true);

  // Wholesale yellow produce tag clipped at lower-right.
  box(ctx, 21, 22, 8, 6, PALETTE.flameGold);
  px(ctx, 23, 24, 4, 2, PALETTE.hazardRed);
}

function drawProduceBananas(ctx: CanvasRenderingContext2D): void {
  px(ctx, 4, 57, 56, 4, PALETTE.outline);
  drawWoodenPalletBase(ctx, 5, 50, 54);

  // Lower stacked banana crates.
  box(ctx, 7, 34, 24, 17, PALETTE.crtTeal);
  px(ctx, 8, 35, 22, 3, PALETTE.crtBrightGreen);
  box(ctx, 33, 34, 24, 17, PALETTE.crtTeal);
  px(ctx, 34, 35, 22, 3, PALETTE.crtBrightGreen);
  // Banana sticker badges on crates.
  px(ctx, 14, 40, 10, 6, PALETTE.flameGold);
  px(ctx, 40, 40, 10, 6, PALETTE.flameGold);

  // Giant piled banana bunches stacked high (y=6..36).
  const drawBanana = (bx: number, by: number, flip: boolean): void => {
    const dir = flip ? -1 : 1;
    px(ctx, bx, by, 13, 6, PALETTE.outline);
    px(ctx, bx + 2, by - 2, 9, 4, PALETTE.outline);
    px(ctx, bx + 1, by + 1, 11, 4, PALETTE.flameGold);
    px(ctx, bx + 3, by - 1, 7, 3, PALETTE.flameCore);
    px(ctx, bx + 2, by + 3, 9, 2, PALETTE.amberDeep);
    px(ctx, flip ? bx + 1 : bx + 10, by + 1, 2, 2, PALETTE.brandonSkinShadow);
    void dir;
  };

  drawBanana(9, 28, false);
  drawBanana(25, 28, true);
  drawBanana(41, 28, false);
  drawBanana(13, 21, true);
  drawBanana(28, 20, false);
  drawBanana(39, 22, true);
  drawBanana(18, 13, false);
  drawBanana(32, 13, true);
  drawBanana(25, 7, false);
}

function drawBakeryRotisserie(ctx: CanvasRenderingContext2D): void {
  px(ctx, 5, 57, 54, 4, PALETTE.outline);
  // Stainless & brass counter pedestal.
  box(ctx, 6, 38, 52, 20, PALETTE.steelMid);
  px(ctx, 7, 39, 50, 3, PALETTE.steelLight);
  px(ctx, 7, 42, 50, 2, PALETTE.amberGold);
  // Vent slats & red hot indicator.
  box(ctx, 12, 46, 26, 9, PALETTE.rackDeep);
  px(ctx, 14, 48, 22, 1, PALETTE.rackHighlight);
  px(ctx, 14, 51, 22, 1, PALETTE.rackHighlight);
  box(ctx, 42, 46, 11, 8, PALETTE.hazardRed);
  px(ctx, 44, 48, 7, 3, PALETTE.flameGold);

  // Glowing rotisserie dome hood.
  px(ctx, 10, 12, 44, 27, PALETTE.outline);
  px(ctx, 14, 8, 36, 6, PALETTE.outline);
  px(ctx, 22, 5, 20, 4, PALETTE.outline);

  // Brass dome crown & frame.
  px(ctx, 23, 6, 18, 3, PALETTE.amberGold);
  px(ctx, 15, 9, 34, 4, PALETTE.amberDeep);
  px(ctx, 11, 13, 42, 25, PALETTE.flameCrimson);
  px(ctx, 13, 15, 38, 21, PALETTE.flameOrange);
  px(ctx, 16, 17, 32, 17, PALETTE.flameGold);

  // Horizontal skewer bars & golden roasted chickens inside.
  px(ctx, 12, 21, 40, 2, PALETTE.steelLight);
  px(ctx, 12, 30, 40, 2, PALETTE.steelLight);
  for (const cx of [17, 29, 41]) {
    box(ctx, cx, 17, 8, 8, PALETTE.brandonSkinBase);
    px(ctx, cx + 1, 18, 5, 3, PALETTE.flameGold);
    px(ctx, cx + 2, 18, 2, 1, PALETTE.flameCore);

    box(ctx, cx, 26, 8, 8, PALETTE.brandonSkinBase);
    px(ctx, cx + 1, 27, 5, 3, PALETTE.flameGold);
    px(ctx, cx + 2, 27, 2, 1, PALETTE.flameCore);
  }

  // Curved glass reflection streaks.
  px(ctx, 14, 15, 2, 14, PALETTE.paperWhite);
  px(ctx, 16, 13, 4, 2, PALETTE.paperWhite);
  px(ctx, 47, 17, 2, 10, PALETTE.steelLight);
}

function drawBakeryCroissants(ctx: CanvasRenderingContext2D): void {
  px(ctx, 5, 57, 54, 4, PALETTE.outline);
  // Giant overflowing bakery wooden/wicker display bin.
  box(ctx, 6, 30, 52, 28, PALETTE.brandonSkinBase);
  px(ctx, 7, 31, 50, 3, PALETTE.cardboardWarm);
  for (let x = 12; x < 54; x += 8) {
    px(ctx, x, 35, 2, 21, PALETTE.brandonSkinShadow);
  }
  box(ctx, 20, 40, 24, 11, PALETTE.paperWhite);
  px(ctx, 21, 41, 22, 3, PALETTE.amberDeep);
  px(ctx, 23, 46, 18, 2, PALETTE.brandonSkinShadow);

  // Overflowing mountain of golden flaky croissants.
  const drawCroissant = (x: number, y: number): void => {
    px(ctx, x, y + 2, 12, 6, PALETTE.outline);
    px(ctx, x + 2, y, 8, 6, PALETTE.outline);
    px(ctx, x + 1, y + 3, 10, 4, PALETTE.amberDeep);
    px(ctx, x + 3, y + 1, 6, 4, PALETTE.flameGold);
    px(ctx, x + 4, y + 1, 4, 2, PALETTE.flameCore);
    px(ctx, x + 5, y + 2, 1, 3, PALETTE.brandonSkinShadow);
  };

  drawCroissant(8, 25);
  drawCroissant(20, 26);
  drawCroissant(32, 25);
  drawCroissant(44, 26);
  drawCroissant(12, 19);
  drawCroissant(26, 18);
  drawCroissant(39, 19);
  drawCroissant(18, 12);
  drawCroissant(32, 12);
  drawCroissant(25, 6);
}

function drawTechTvWallFrame(
  ctx: CanvasRenderingContext2D,
  frameIndex: number,
  originX: number,
  originY: number,
): void {
  const ox = originX;
  const oy = originY;
  const isPhaseB = frameIndex % 2 === 1;

  // Ground shadow + heavy dark steel TV display monolith.
  px(ctx, ox + 3, oy + 57, 58, 4, PALETTE.outline);
  box(ctx, ox + 4, oy + 4, 56, 54, PALETTE.rackShadow);
  px(ctx, ox + 5, oy + 5, 54, 3, PALETTE.rackHighlight);
  // Base shelf / soundbars.
  box(ctx, ox + 6, oy + 49, 52, 8, PALETTE.rackDeep);
  px(ctx, ox + 9, oy + 52, 46, 2, PALETTE.steelMid);

  // 4 glowing 85" screens in a 2x2 wall grid.
  const screens: ReadonlyArray<{ x: number; y: number; w: number; h: number; cyanFirst: boolean }> = [
    { x: ox + 7, y: oy + 9, w: 24, h: 18, cyanFirst: true },
    { x: ox + 33, y: oy + 9, w: 24, h: 18, cyanFirst: false },
    { x: ox + 7, y: oy + 29, w: 24, h: 18, cyanFirst: false },
    { x: ox + 33, y: oy + 29, w: 24, h: 18, cyanFirst: true },
  ];

  for (let i = 0; i < screens.length; i += 1) {
    const s = screens[i];
    const cyanMode = isPhaseB ? !s.cyanFirst : s.cyanFirst;
    const bg: PaletteHex = cyanMode ? PALETTE.brandonSneakerRightShadow : PALETTE.amberDeep;
    const hi: PaletteHex = cyanMode ? PALETTE.brandonSneakerRightBase : PALETTE.flameGold;
    const spark: PaletteHex = cyanMode ? PALETTE.brandonSneakerRightHighlight : PALETTE.flameCore;

    box(ctx, s.x, s.y, s.w, s.h, bg);
    px(ctx, s.x + 2, s.y + 2, s.w - 4, s.h - 4, hi);
    // Horizontal CRT/OLED scanlines.
    px(ctx, s.x + 2, s.y + 5, s.w - 4, 1, spark);
    px(ctx, s.x + 2, s.y + 11, s.w - 4, 1, spark);

    if (i === 0 || i === 3) {
      // Crisp pixel "41" birthday graphic on screens 0 and 3!
      const gx = s.x + 6;
      const gy = s.y + 4;
      const numColor = cyanMode ? PALETTE.flameCore : PALETTE.paperWhite;
      // "4"
      px(ctx, gx, gy, 2, 5, numColor);
      px(ctx, gx + 2, gy + 3, 3, 2, numColor);
      px(ctx, gx + 4, gy, 2, 9, numColor);
      // "1"
      px(ctx, gx + 8, gy + 1, 2, 2, numColor);
      px(ctx, gx + 9, gy, 2, 9, numColor);
      px(ctx, gx + 8, gy + 8, 4, 1, numColor);
    } else {
      // Birthday burst bars & confetti pixels on alternate screens.
      px(ctx, s.x + 5, s.y + 6, 6, 4, spark);
      px(ctx, s.x + 13, s.y + 7, 6, 3, PALETTE.paperWhite);
      px(ctx, s.x + 7, s.y + 12, 10, 2, PALETTE.brandonSneakerLeftHighlight);
    }
    // Power status LED.
    px(ctx, s.x + s.w - 3, s.y + s.h - 2, 1, 1, PALETTE.crtBrightGreen);
  }
}

function drawTechCableJungle(ctx: CanvasRenderingContext2D): void {
  px(ctx, 5, 57, 54, 4, PALETTE.outline);
  // Industrial steel cable spool rack.
  box(ctx, 8, 6, 48, 52, PALETTE.rackShadow);
  px(ctx, 10, 8, 44, 46, PALETTE.rackDeep);
  // Horizontal steel axle bars.
  px(ctx, 8, 19, 48, 3, PALETTE.steelMid);
  px(ctx, 8, 36, 48, 3, PALETTE.steelMid);

  // Wound giant neon cable drums.
  const drawSpool = (sx: number, sy: number, main: PaletteHex, hi: PaletteHex): void => {
    box(ctx, sx, sy, 14, 15, PALETTE.steelLight);
    px(ctx, sx + 2, sy + 2, 10, 11, main);
    px(ctx, sx + 3, sy + 3, 8, 3, hi);
    px(ctx, sx + 3, sy + 8, 8, 3, hi);
  };

  drawSpool(11, 10, PALETTE.brandonSneakerRightBase, PALETTE.brandonSneakerRightHighlight);
  drawSpool(26, 10, PALETTE.flameGold, PALETTE.flameCore);
  drawSpool(40, 10, PALETTE.brandonSneakerLeftBase, PALETTE.brandonSneakerLeftHighlight);

  drawSpool(11, 27, PALETTE.crtGreen, PALETTE.crtBrightGreen);
  drawSpool(26, 27, PALETTE.brandonSneakerRightBase, PALETTE.paperWhite);
  drawSpool(40, 27, PALETTE.flameOrange, PALETTE.flameGold);

  // Draping neon cable loops hanging from rack into foreground.
  px(ctx, 15, 42, 4, 12, PALETTE.outline);
  px(ctx, 16, 42, 2, 11, PALETTE.brandonSneakerRightHighlight);
  px(ctx, 29, 41, 4, 14, PALETTE.outline);
  px(ctx, 30, 41, 2, 13, PALETTE.flameGold);
  px(ctx, 44, 42, 4, 12, PALETTE.outline);
  px(ctx, 45, 42, 2, 11, PALETTE.brandonSneakerLeftHighlight);
  px(ctx, 16, 51, 16, 3, PALETTE.brandonSneakerRightBase);
  px(ctx, 30, 53, 17, 3, PALETTE.flameGold);
}

function drawApparelTables(ctx: CanvasRenderingContext2D): void {
  px(ctx, 4, 57, 56, 4, PALETTE.outline);
  // Two tiered wholesale folding tables piled with colorful tees.
  box(ctx, 10, 18, 44, 20, PALETTE.steelMid);
  px(ctx, 11, 19, 42, 4, PALETTE.paperWhite);

  box(ctx, 5, 34, 54, 19, PALETTE.steelLight);
  px(ctx, 6, 35, 52, 4, PALETTE.brandonHenleyHighlight);
  // Folding steel legs.
  box(ctx, 8, 51, 4, 7, PALETTE.rackBase);
  box(ctx, 52, 51, 4, 7, PALETTE.rackBase);

  // Colorful wholesale tee stacks across both tiers.
  const teeColors: ReadonlyArray<{ base: PaletteHex; hi: PaletteHex }> = [
    { base: PALETTE.brandonSneakerLeftBase, hi: PALETTE.brandonSneakerLeftHighlight },
    { base: PALETTE.brandonSneakerRightBase, hi: PALETTE.brandonSneakerRightHighlight },
    { base: PALETTE.flameGold, hi: PALETTE.flameCore },
    { base: PALETTE.crtGreen, hi: PALETTE.crtBrightGreen },
    { base: PALETTE.brandonHenleyBase, hi: PALETTE.paperWhite },
  ];

  for (let i = 0; i < 4; i += 1) {
    const c = teeColors[i];
    box(ctx, 12 + i * 10, 10, 9, 12, c.base);
    px(ctx, 13 + i * 10, 11, 7, 3, c.hi);
    px(ctx, 13 + i * 10, 16, 7, 2, c.hi);
  }
  for (let i = 0; i < 5; i += 1) {
    const c = teeColors[(i + 1) % teeColors.length];
    box(ctx, 8 + i * 10, 26, 9, 13, c.base);
    px(ctx, 9 + i * 10, 27, 7, 3, c.hi);
    px(ctx, 9 + i * 10, 33, 7, 2, c.hi);
  }

  // Red wholesale price topper sign.
  box(ctx, 25, 4, 14, 7, PALETTE.hazardRed);
  px(ctx, 27, 6, 10, 2, PALETTE.paperWhite);
}

function drawApparelSweatshirts(ctx: CanvasRenderingContext2D): void {
  px(ctx, 4, 57, 56, 4, PALETTE.outline);
  drawWoodenPalletBase(ctx, 5, 50, 54);

  // Towering Giant Sweatshirt Mountain (pyramid of plush folded hoodies/fleece).
  const layers: ReadonlyArray<{
    x: number;
    y: number;
    w: number;
    h: number;
    base: PaletteHex;
    hi: PaletteHex;
  }> = [
    { x: 7, y: 39, w: 17, h: 12, base: PALETTE.rackBase, hi: PALETTE.rackHighlight },
    {
      x: 23,
      y: 39,
      w: 18,
      h: 12,
      base: PALETTE.brandonSneakerLeftBase,
      hi: PALETTE.brandonSneakerLeftHighlight,
    },
    { x: 40, y: 39, w: 17, h: 12, base: PALETTE.brandonHenleyBase, hi: PALETTE.brandonHenleyHighlight },
    {
      x: 11,
      y: 28,
      w: 15,
      h: 12,
      base: PALETTE.brandonSneakerRightBase,
      hi: PALETTE.brandonSneakerRightHighlight,
    },
    { x: 25, y: 28, w: 16, h: 12, base: PALETTE.gingerCat, hi: PALETTE.cardboardWarm },
    { x: 40, y: 28, w: 13, h: 12, base: PALETTE.rackBase, hi: PALETTE.steelMid },
    { x: 16, y: 18, w: 16, h: 11, base: PALETTE.brandonHenleyBase, hi: PALETTE.paperWhite },
    {
      x: 31,
      y: 18,
      w: 17,
      h: 11,
      base: PALETTE.brandonSneakerLeftBase,
      hi: PALETTE.brandonSneakerLeftHighlight,
    },
    {
      x: 22,
      y: 8,
      w: 20,
      h: 11,
      base: PALETTE.brandonSneakerRightBase,
      hi: PALETTE.brandonSneakerRightHighlight,
    },
  ];

  for (const item of layers) {
    box(ctx, item.x, item.y, item.w, item.h, item.base);
    px(ctx, item.x + 2, item.y + 1, item.w - 4, 3, item.hi);
    px(ctx, item.x + 2, item.y + 6, item.w - 4, 2, item.hi);
    // Hoodie drawstring detail.
    px(ctx, item.x + Math.floor(item.w / 2) - 1, item.y + 4, 1, 4, PALETTE.paperWhite);
    px(ctx, item.x + Math.floor(item.w / 2) + 1, item.y + 4, 1, 4, PALETTE.paperWhite);
  }
}

function drawPetTpMonolith(ctx: CanvasRenderingContext2D): void {
  px(ctx, 5, 57, 54, 4, PALETTE.outline);
  drawWoodenPalletBase(ctx, 7, 50, 50);

  // 30-Foot Toilet Paper Monolith: towering pyramid of white paper-roll packs.
  const packs: ReadonlyArray<{ x: number; y: number; w: number; h: number }> = [
    { x: 9, y: 36, w: 23, h: 15 },
    { x: 32, y: 36, w: 23, h: 15 },
    { x: 12, y: 21, w: 20, h: 15 },
    { x: 32, y: 21, w: 20, h: 15 },
    { x: 18, y: 7, w: 28, h: 14 },
  ];

  for (const p of packs) {
    box(ctx, p.x, p.y, p.w, p.h, PALETTE.paperWhite);
    px(ctx, p.x + 1, p.y + p.h - 4, p.w - 2, 3, PALETTE.steelLight);
    // Individual toilet roll ends visible inside plastic wrap.
    for (let rx = p.x + 3; rx < p.x + p.w - 4; rx += 6) {
      px(ctx, rx, p.y + 3, 4, 4, PALETTE.steelLight);
      px(ctx, rx + 1, p.y + 4, 2, 2, PALETTE.steelMid);
    }
    // Plastic wrap cyan glint.
    px(ctx, p.x + 2, p.y + 2, 4, 1, PALETTE.brandonSneakerRightHighlight);
  }

  // Bold #D62828 club banner across the monolith!
  box(ctx, 11, 24, 42, 10, PALETTE.hazardRed);
  px(ctx, 12, 25, 40, 2, PALETTE.amberGold);
  px(ctx, 12, 31, 40, 2, PALETTE.amberGold);
  px(ctx, 17, 28, 30, 2, PALETTE.paperWhite);
}

function drawPetCatTree(ctx: CanvasRenderingContext2D): void {
  px(ctx, 6, 57, 52, 4, PALETTE.outline);
  // Base carpeted platform.
  box(ctx, 10, 48, 44, 10, PALETTE.brandonHenleyBase);
  px(ctx, 11, 49, 42, 3, PALETTE.brandonHenleyHighlight);

  // Sisal scratching posts.
  box(ctx, 16, 26, 7, 23, PALETTE.cardboardWarm);
  box(ctx, 41, 30, 7, 19, PALETTE.cardboardWarm);
  box(ctx, 29, 14, 7, 22, PALETTE.cardboardWarm);
  for (let sy = 16; sy < 46; sy += 4) {
    px(ctx, 17, sy, 5, 1, PALETTE.brandonSkinShadow);
    px(ctx, 30, sy, 5, 1, PALETTE.brandonSkinShadow);
  }

  // Mid condo box & cubby hole.
  box(ctx, 12, 27, 22, 14, PALETTE.brandonHenleyBase);
  px(ctx, 13, 28, 20, 3, PALETTE.brandonHenleyHighlight);
  box(ctx, 17, 31, 10, 8, PALETTE.rackDeep);

  // Right perch shelf.
  box(ctx, 36, 26, 18, 6, PALETTE.brandonHenleyHighlight);

  // Top cat-ear lookout tower.
  box(ctx, 22, 6, 20, 10, PALETTE.brandonHenleyBase);
  px(ctx, 23, 7, 18, 3, PALETTE.brandonHenleyHighlight);
  box(ctx, 23, 3, 5, 4, PALETTE.brandonHenleyHighlight);
  box(ctx, 36, 3, 5, 4, PALETTE.brandonHenleyHighlight);

  // Dangling pom-pom toys.
  px(ctx, 49, 32, 1, 8, PALETTE.outline);
  box(ctx, 47, 40, 5, 5, PALETTE.brandonSneakerLeftHighlight);
  px(ctx, 15, 16, 1, 7, PALETTE.outline);
  box(ctx, 13, 23, 5, 5, PALETTE.brandonSneakerRightHighlight);
}

function drawButcherFreezer(ctx: CanvasRenderingContext2D): void {
  px(ctx, 4, 57, 56, 4, PALETTE.outline);
  // Frosted steel walk-in freezer portal.
  box(ctx, 6, 8, 52, 50, PALETTE.steelMid);
  px(ctx, 7, 9, 50, 4, PALETTE.steelLight);

  // Overhead digital temperature readout & frost beacon.
  box(ctx, 20, 4, 24, 9, PALETTE.rackDeep);
  px(ctx, 22, 6, 12, 4, PALETTE.brandonSneakerRightHighlight);
  px(ctx, 36, 6, 6, 4, PALETTE.hazardRed);

  // Dark cold interior doorway.
  box(ctx, 13, 16, 38, 41, PALETTE.deepNavy);
  px(ctx, 15, 18, 34, 38, PALETTE.rackDeep);

  // Hanging translucent/frosted PVC strip curtains.
  for (let x = 14; x <= 46; x += 6) {
    box(ctx, x, 16, 5, 40, PALETTE.steelLight);
    px(ctx, x + 1, 17, 3, 37, PALETTE.crtMint);
    px(ctx, x + 1, 19, 1, 28, PALETTE.paperWhite);
    px(ctx, x + 3, 24, 1, 20, PALETTE.brandonSneakerRightHighlight);
  }

  // Rim frost crystals along portal edges.
  px(ctx, 7, 15, 5, 5, PALETTE.paperWhite);
  px(ctx, 52, 15, 5, 5, PALETTE.paperWhite);
  px(ctx, 8, 52, 4, 4, PALETTE.brandonSneakerRightHighlight);
  px(ctx, 52, 52, 4, 4, PALETTE.brandonSneakerRightHighlight);
}

function drawButcherDeliSlicer(ctx: CanvasRenderingContext2D): void {
  px(ctx, 4, 57, 56, 4, PALETTE.outline);
  // Stainless steel industrial island counter.
  box(ctx, 6, 30, 52, 28, PALETTE.steelMid);
  px(ctx, 7, 31, 50, 5, PALETTE.steelLight);
  px(ctx, 8, 32, 48, 2, PALETTE.paperWhite);
  box(ctx, 10, 39, 44, 16, PALETTE.rackBase);
  px(ctx, 11, 40, 42, 2, PALETTE.steelMid);
  // Cabinet handles.
  px(ctx, 22, 45, 6, 2, PALETTE.steelLight);
  px(ctx, 36, 45, 6, 2, PALETTE.steelLight);

  // Industrial rotary deli slicer on left-center of island.
  box(ctx, 12, 20, 22, 12, PALETTE.steelLight);
  px(ctx, 13, 21, 20, 4, PALETTE.paperWhite);
  // Circular chrome slicing blade.
  px(ctx, 14, 8, 16, 16, PALETTE.outline);
  px(ctx, 15, 9, 14, 14, PALETTE.steelLight);
  px(ctx, 17, 11, 10, 10, PALETTE.paperWhite);
  px(ctx, 20, 14, 4, 4, PALETTE.steelMid);
  // Red safety carriage handle.
  box(ctx, 29, 14, 6, 6, PALETTE.hazardRed);
  px(ctx, 30, 15, 3, 2, PALETTE.brandonSneakerLeftHighlight);

  // Deli meat & cheese blocks on stainless tray.
  box(ctx, 37, 20, 16, 12, PALETTE.paperWhite);
  box(ctx, 39, 22, 6, 8, PALETTE.brandonSneakerLeftBase);
  px(ctx, 40, 23, 3, 3, PALETTE.brandonSneakerLeftHighlight);
  box(ctx, 46, 23, 6, 7, PALETTE.flameGold);
  px(ctx, 47, 24, 3, 2, PALETTE.flameCore);
}

function drawAisle41HotDog(ctx: CanvasRenderingContext2D): void {
  px(ctx, 4, 57, 56, 4, PALETTE.outline);
  // Food Court pedestal counter with red & gold trim.
  box(ctx, 6, 42, 52, 16, PALETTE.steelLight);
  px(ctx, 7, 43, 50, 4, PALETTE.hazardRed);
  px(ctx, 7, 47, 50, 2, PALETTE.amberGold);
  box(ctx, 18, 50, 28, 6, PALETTE.paperWhite);
  px(ctx, 20, 52, 24, 2, PALETTE.hazardRed);

  // Towering red/gold "$1.50" sign at top!
  box(ctx, 10, 4, 44, 15, PALETTE.hazardRed);
  px(ctx, 11, 5, 42, 2, PALETTE.amberGold);
  px(ctx, 11, 16, 42, 2, PALETTE.amberGold);
  // Pixel "$1.50" lettering in bright gold/white.
  const c = PALETTE.flameCore;
  // "$"
  px(ctx, 15, 8, 4, 1, c);
  px(ctx, 14, 9, 2, 2, c);
  px(ctx, 15, 11, 3, 1, c);
  px(ctx, 17, 12, 2, 2, c);
  px(ctx, 14, 14, 4, 1, c);
  px(ctx, 16, 7, 1, 9, PALETTE.amberGold);
  // "1"
  px(ctx, 22, 8, 2, 7, c);
  px(ctx, 21, 9, 1, 1, c);
  px(ctx, 21, 14, 4, 1, c);
  // "."
  px(ctx, 27, 14, 2, 2, c);
  // "5"
  px(ctx, 31, 8, 5, 1, c);
  px(ctx, 31, 9, 2, 2, c);
  px(ctx, 31, 11, 4, 1, c);
  px(ctx, 34, 12, 2, 2, c);
  px(ctx, 31, 14, 4, 1, c);
  // "0"
  px(ctx, 39, 8, 5, 7, c);
  px(ctx, 41, 10, 1, 3, PALETTE.hazardRed);

  // Sign support poles.
  box(ctx, 15, 19, 3, 24, PALETTE.steelMid);
  box(ctx, 46, 19, 3, 24, PALETTE.steelMid);

  // Giant toasted bun & hot dog with yellow mustard squiggle!
  box(ctx, 8, 27, 29, 16, PALETTE.cardboardWarm);
  px(ctx, 10, 28, 25, 3, PALETTE.flameGold);
  box(ctx, 6, 30, 33, 8, PALETTE.gingerCat);
  px(ctx, 8, 31, 29, 2, PALETTE.brandonSneakerLeftHighlight);
  // Mustard zig-zag.
  px(ctx, 9, 33, 4, 2, PALETTE.flameGold);
  px(ctx, 14, 32, 4, 2, PALETTE.flameGold);
  px(ctx, 19, 33, 4, 2, PALETTE.flameGold);
  px(ctx, 24, 32, 4, 2, PALETTE.flameGold);
  px(ctx, 29, 33, 4, 2, PALETTE.flameGold);

  // Giant red/white fountain soda cup + straw!
  px(ctx, 47, 19, 2, 6, PALETTE.brandonSneakerRightBase);
  px(ctx, 49, 18, 4, 2, PALETTE.paperWhite);
  box(ctx, 40, 24, 15, 19, PALETTE.paperWhite);
  px(ctx, 39, 23, 17, 4, PALETTE.steelLight);
  px(ctx, 41, 28, 3, 14, PALETTE.hazardRed);
  px(ctx, 46, 28, 3, 14, PALETTE.hazardRed);
  px(ctx, 51, 28, 3, 14, PALETTE.hazardRed);
}

function drawCakeMega41Frame(
  ctx: CanvasRenderingContext2D,
  frameIndex: number,
  originX: number,
  originY: number,
): void {
  const ox = originX;
  const oy = originY;
  const flicker = frameIndex % 2 === 1;

  // Ornate platter base (48x48 frame).
  px(ctx, ox + 5, oy + 41, 38, 5, PALETTE.outline);
  px(ctx, ox + 6, oy + 42, 36, 3, PALETTE.steelLight);
  px(ctx, ox + 8, oy + 40, 32, 2, PALETTE.amberGold);

  // Bottom tier (y=29..41).
  box(ctx, ox + 7, oy + 29, 34, 12, PALETTE.brandonHenleyHighlight);
  px(ctx, ox + 8, oy + 35, 32, 5, PALETTE.cardboardWarm);
  px(ctx, ox + 8, oy + 30, 32, 3, PALETTE.paperWhite);
  // Frosting drips.
  for (let dx = 9; dx <= 35; dx += 6) {
    px(ctx, ox + dx, oy + 33, 3, 3, PALETTE.brandonSneakerLeftHighlight);
  }

  // Middle tier (y=20..30).
  box(ctx, ox + 11, oy + 20, 26, 10, PALETTE.paperWhite);
  px(ctx, ox + 12, oy + 25, 24, 4, PALETTE.flameGold);
  for (let dx = 13; dx <= 33; dx += 5) {
    px(ctx, ox + dx, oy + 23, 2, 3, PALETTE.brandonSneakerRightHighlight);
  }

  // Top tier (y=12..21).
  box(ctx, ox + 15, oy + 12, 18, 9, PALETTE.brandonHenleyHighlight);
  px(ctx, ox + 16, oy + 13, 16, 4, PALETTE.paperWhite);
  px(ctx, ox + 16, oy + 17, 16, 3, PALETTE.brandonSneakerLeftHighlight);

  // Crown "41" icing topper!
  box(ctx, ox + 17, oy + 3, 14, 9, PALETTE.hazardRed);
  px(ctx, ox + 18, oy + 4, 12, 7, PALETTE.amberGold);
  // "4"
  px(ctx, ox + 19, oy + 5, 1, 3, PALETTE.paperWhite);
  px(ctx, ox + 19, oy + 7, 3, 1, PALETTE.paperWhite);
  px(ctx, ox + 21, oy + 5, 1, 5, PALETTE.paperWhite);
  // "1"
  px(ctx, ox + 25, oy + 6, 1, 1, PALETTE.paperWhite);
  px(ctx, ox + 26, oy + 5, 1, 5, PALETTE.paperWhite);
  px(ctx, ox + 25, oy + 9, 3, 1, PALETTE.paperWhite);

  // Dense clusters of birthday candles & flickering flames across all 3 tiers.
  const candles: ReadonlyArray<{ x: number; y: number; tall: boolean }> = [
    { x: 9, y: 24, tall: false },
    { x: 13, y: 15, tall: true },
    { x: 16, y: 8, tall: false },
    { x: 20, y: 15, tall: false },
    { x: 24, y: 1, tall: true },
    { x: 28, y: 15, tall: false },
    { x: 32, y: 8, tall: true },
    { x: 35, y: 15, tall: false },
    { x: 38, y: 24, tall: true },
  ];

  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    const cx = ox + c.x;
    const cy = oy + c.y;
    const bodyColor = i % 2 === 0 ? PALETTE.crtMint : PALETTE.brandonSneakerRightHighlight;
    px(ctx, cx, cy + 2, 2, 4, PALETTE.outline);
    px(ctx, cx, cy + 2, 1, 4, bodyColor);

    // Flickering flame tip.
    const altFlame = flicker ? i % 2 === 0 : i % 2 === 1;
    const flameY = altFlame ? cy - 1 : cy;
    px(ctx, cx, flameY, 2, 2, PALETTE.flameOrange);
    px(ctx, cx, flameY, 1, 2, PALETTE.flameGold);
    px(ctx, cx, Math.max(oy, flameY - (altFlame ? 1 : 0)), 1, 1, PALETTE.flameCore);
  }
}

/**
 * Returns the animated Phaser animation key for animated landmarks (currently
 * `LANDMARK_KEYS.techTvWall`), or `null` for static 64x64 landmark textures.
 */
export function getLandmarkAnimKey(landmarkId: string): string | null {
  if (landmarkId === LANDMARK_KEYS.techTvWall) {
    return ANIM_KEYS.landmarkTvFlicker;
  }
  return null;
}

/**
 * Generates crisp pixel-art landmark textures for every `LANDMARK_KEYS` entry (64x64 stands and
 * the 32x32 artichoke),
 * plus the 2-frame `48x48` 41-Candle Mega-Cake spritesheet (`SPRITE_KEYS.cakeMega41`)
 * and registers their flicker animations.
 */
export function generateLandmarkTextures(scene: Phaser.Scene): void {
  const staticDrawers: ReadonlyArray<readonly [string, (ctx: CanvasRenderingContext2D) => void]> = [
    [LANDMARK_KEYS.produceAvocados, drawProduceAvocados],
    [LANDMARK_KEYS.produceBananas, drawProduceBananas],
    [LANDMARK_KEYS.bakeryRotisserie, drawBakeryRotisserie],
    [LANDMARK_KEYS.bakeryCroissants, drawBakeryCroissants],
    [LANDMARK_KEYS.techCableJungle, drawTechCableJungle],
    [LANDMARK_KEYS.apparelTables, drawApparelTables],
    [LANDMARK_KEYS.apparelSweatshirts, drawApparelSweatshirts],
    [LANDMARK_KEYS.petTpMonolith, drawPetTpMonolith],
    [LANDMARK_KEYS.petCatTree, drawPetCatTree],
    [LANDMARK_KEYS.butcherFreezer, drawButcherFreezer],
    [LANDMARK_KEYS.butcherDeliSlicer, drawButcherDeliSlicer],
    [LANDMARK_KEYS.aisle41HotDog, drawAisle41HotDog],
  ];

  for (const [key, draw] of staticDrawers) {
    createPixelTexture(scene, key, 64, 64, draw);
  }
  createPixelTexture(scene, LANDMARK_KEYS.produceArtichoke, 32, 32, drawProduceArtichoke);

  // Animated 2-frame 64x64 spritesheet for Wall of 85" Flickering Birthday TVs.
  createPixelSpritesheet(scene, LANDMARK_KEYS.techTvWall, 64, 64, 2, 1, drawTechTvWallFrame);

  // Animated 2-frame 48x48 spritesheet for the 41-Candle Mega-Cake.
  createPixelSpritesheet(scene, SPRITE_KEYS.cakeMega41, 48, 48, 2, 1, drawCakeMega41Frame);

  if (scene.anims) {
    if (!scene.anims.exists(ANIM_KEYS.landmarkTvFlicker) && scene.textures.exists(LANDMARK_KEYS.techTvWall)) {
      scene.anims.create({
        key: ANIM_KEYS.landmarkTvFlicker,
        frames: scene.anims.generateFrameNumbers(LANDMARK_KEYS.techTvWall, { start: 0, end: 1 }),
        frameRate: 4,
        repeat: -1,
      });
    }
    if (!scene.anims.exists(ANIM_KEYS.cakeFlicker) && scene.textures.exists(SPRITE_KEYS.cakeMega41)) {
      scene.anims.create({
        key: ANIM_KEYS.cakeFlicker,
        frames: scene.anims.generateFrameNumbers(SPRITE_KEYS.cakeMega41, { start: 0, end: 1 }),
        frameRate: 6,
        repeat: -1,
      });
    }
  }
}
