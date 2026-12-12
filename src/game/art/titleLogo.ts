import type Phaser from 'phaser';
import { PALETTE, type PaletteHex } from './palette.ts';
import { createPixelTexture } from './pixelCanvas.ts';

export const TITLE_LOGO_KEY = 'title-wholesale-logo';

const LOGO_WIDTH = 352;
const LOGO_HEIGHT = 46;

type PixelGrid = readonly string[];

const GLYPHS_5X7: Readonly<Record<string, PixelGrid>> = {
  F: ['#####', '#####', '##...', '####.', '##...', '##...', '##...'],
  I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  R: ['####.', '##.##', '##.##', '####.', '###..', '##.#.', '##.##'],
  E: ['#####', '#####', '##...', '####.', '##...', '#####', '#####'],
  S: ['.####', '##...', '####.', '..###', '...##', '##.##', '####.'],
  A: ['.###.', '##.##', '##.##', '#####', '##.##', '##.##', '##.##'],
  L: ['##...', '##...', '##...', '##...', '##...', '#####', '#####'],
};

const GLYPHS_5X5_MINI: Readonly<Record<string, PixelGrid>> = {
  A: ['.###.', '#...#', '#####', '#...#', '#...#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  S: ['.####', '#....', '.###.', '....#', '####.'],
  L: ['#....', '#....', '#....', '#....', '#####'],
  E: ['#####', '#....', '####.', '#....', '#####'],
  '4': ['#..#.', '#..#.', '#####', '...#.', '...#.'],
  '1': ['.##.', '..#.', '..#.', '..#.', '.###'],
};

class LogoBuffer {
  readonly width: number;
  readonly height: number;
  private readonly pixels: Array<PaletteHex | null>;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.pixels = new Array<PaletteHex | null>(width * height).fill(null);
  }

  get(x: number, y: number): PaletteHex | null {
    const ix = Math.trunc(x);
    const iy = Math.trunc(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) {
      return null;
    }
    return this.pixels[iy * this.width + ix] ?? null;
  }

  set(x: number, y: number, color: PaletteHex): void {
    const ix = Math.trunc(x);
    const iy = Math.trunc(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) {
      return;
    }
    this.pixels[iy * this.width + ix] = color;
  }

  rect(x: number, y: number, w: number, h: number, color: PaletteHex): void {
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) {
        this.set(x + dx, y + dy, color);
      }
    }
  }

  flush(ctx: CanvasRenderingContext2D): void {
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const color = this.pixels[y * this.width + x];
        if (color !== null) {
          ctx.fillStyle = color;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }
}

/**
 * Ensures the redesigned wholesale-club title wordmark texture exists (idempotent across scenes).
 * Width/height = 352x46 (rendered at 2x = 704x92 px inside TitleScene's header).
 */
export function ensureTitleLogoTexture(scene: Phaser.Scene): string {
  createPixelTexture(scene, TITLE_LOGO_KEY, LOGO_WIDTH, LOGO_HEIGHT, drawTitleWholesaleLogo);
  return TITLE_LOGO_KEY;
}

function drawWholesaleCart(buf: LogoBuffer): void {
  // Trailing Costco-inspired triple speed streaks behind the cart.
  const streaks: ReadonlyArray<{ x: number; y: number; w: number; color: PaletteHex }> = [
    { x: 2, y: 17, w: 11, color: PALETTE.brandonSneakerRightBase },
    { x: 5, y: 20, w: 8, color: PALETTE.hazardRed },
    { x: 3, y: 23, w: 10, color: PALETTE.flameGold },
    { x: 6, y: 26, w: 8, color: PALETTE.brandonSneakerRightBase },
  ];
  for (const s of streaks) {
    buf.rect(s.x, s.y, s.w, 2, s.color);
  }

  // Birthday parcel tucked inside the cart basket.
  buf.rect(20, 11, 10, 6, PALETTE.outline);
  buf.rect(21, 12, 8, 4, PALETTE.flameGold);
  buf.rect(24, 12, 2, 4, PALETTE.hazardRed);

  // Cart handle & wireframe trapezoid basket (x = 13..37, y = 14..33).
  buf.rect(12, 13, 6, 3, PALETTE.outline);
  buf.rect(13, 14, 4, 1, PALETTE.hazardRed);
  buf.rect(16, 15, 22, 14, PALETTE.outline);
  buf.rect(17, 16, 19, 11, PALETTE.deepNavy);

  // Crisp steel basket rails & vertical grate bars.
  buf.rect(17, 16, 19, 2, PALETTE.paperWhite);
  buf.rect(17, 21, 18, 1, PALETTE.steelLight);
  buf.rect(17, 25, 17, 2, PALETTE.steelMid);
  for (let gx = 20; gx <= 32; gx += 4) {
    buf.rect(gx, 18, 1, 7, PALETTE.steelLight);
  }

  // Undercarriage & rolling wheels.
  buf.rect(17, 29, 17, 2, PALETTE.steelMid);
  buf.rect(17, 31, 5, 4, PALETTE.outline);
  buf.rect(18, 32, 3, 2, PALETTE.paperWhite);
  buf.rect(29, 31, 5, 4, PALETTE.outline);
  buf.rect(30, 32, 3, 2, PALETTE.paperWhite);
}

function drawObliqueWordmark(buf: LogoBuffer): void {
  const tokens: ReadonlyArray<{ ch: string; x: number }> = [
    { ch: 'F', x: 46 },
    { ch: 'I', x: 68 },
    { ch: 'R', x: 82 },
    { ch: 'E', x: 104 },
    { ch: 'S', x: 136 },
    { ch: 'A', x: 158 },
    { ch: 'L', x: 180 },
    { ch: 'E', x: 202 },
  ];
  const cell = 4;
  const topY = 6;
  const rows = 7;

  // Compute solid oblique letter pixel mask so outline, 3D shadow, and fill compose cleanly.
  const lit = new Set<string>();
  const keyOf = (x: number, y: number): string => `${x},${y}`;

  for (const token of tokens) {
    const grid = GLYPHS_5X7[token.ch];
    if (!grid) {
      continue;
    }
    for (let gy = 0; gy < grid.length; gy += 1) {
      const line = grid[gy];
      const slant = Math.round(((rows - 1 - gy) * 5) / (rows - 1));
      for (let gx = 0; gx < line.length; gx += 1) {
        if (line[gx] !== '#') {
          continue;
        }
        for (let sy = 0; sy < cell; sy += 1) {
          for (let sx = 0; sx < cell; sx += 1) {
            lit.add(keyOf(token.x + gx * cell + slant + sx, topY + gy * cell + sy));
          }
        }
      }
    }
  }

  // Pass 1: Heavy wholesale drop shadow + 1px dark outline contour.
  for (const entry of lit) {
    const [sx, sy] = entry.split(',').map(Number);
    buf.set(sx + 2, sy + 2, PALETTE.voidBlack);
    buf.set(sx + 1, sy + 2, PALETTE.deepNavy);
    buf.set(sx + 2, sy + 1, PALETTE.deepNavy);
    for (const [ox, oy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const nx = sx + ox;
      const ny = sy + oy;
      if (!lit.has(keyOf(nx, ny))) {
        buf.set(nx, ny, PALETTE.outline);
      }
    }
  }

  // Pass 2: Bold Costco-crimson body with fiery top bevel ramp.
  const totalH = rows * cell;
  for (const entry of lit) {
    const [x, y] = entry.split(',').map(Number);
    const localY = y - topY;
    const isTopBevel = !lit.has(keyOf(x, y - 1)) || localY <= 2;
    let color: PaletteHex = PALETTE.hazardRed;
    if (isTopBevel && localY <= 5) {
      color = PALETTE.flameGold;
    } else if (localY <= Math.floor(totalH * 0.34)) {
      color = PALETTE.flameRedOrange;
    } else if (localY >= Math.floor(totalH * 0.78)) {
      color = PALETTE.brandonSneakerLeftShadow;
    }
    buf.set(x, y, color);
  }

  // Subtle flame licks curling off the upper strokes of FIRE & bar tip.
  const drawMiniFlame = (fx: number, fy: number): void => {
    buf.rect(fx - 1, fy + 2, 5, 4, PALETTE.flameCrimson);
    buf.rect(fx, fy + 1, 3, 4, PALETTE.flameOrange);
    buf.rect(fx + 1, fy - 1, 2, 4, PALETTE.flameGold);
    buf.set(fx + 1, fy + 2, PALETTE.flameCore);
  };
  drawMiniFlame(54, 2);
  drawMiniFlame(92, 2);
  drawMiniFlame(148, 2);
  drawMiniFlame(214, 2);

  // Wholesale club double speed-bars under FIRE SALE (cobalt blue over crimson red).
  buf.rect(44, 35, 190, 4, PALETTE.outline);
  buf.rect(45, 36, 187, 2, PALETTE.brandonSneakerRightBase);
  buf.rect(47, 36, 183, 1, PALETTE.brandonSneakerRightHighlight);

  buf.rect(46, 39, 188, 4, PALETTE.outline);
  buf.rect(47, 40, 185, 2, PALETTE.hazardRed);
  buf.rect(47, 40, 120, 1, PALETTE.flameRedOrange);
}

function drawMiniBitmapText(
  buf: LogoBuffer,
  text: string,
  startX: number,
  startY: number,
  scale: number,
  color: PaletteHex,
  shadowColor?: PaletteHex,
): void {
  let cursorX = startX;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const glyph = GLYPHS_5X5_MINI[ch];
    if (!glyph) {
      cursorX += 2 * scale;
      continue;
    }
    const cols = glyph[0]?.length ?? 5;
    for (let gy = 0; gy < glyph.length; gy += 1) {
      for (let gx = 0; gx < cols; gx += 1) {
        if (glyph[gy][gx] !== '#') {
          continue;
        }
        const px = cursorX + gx * scale;
        const py = startY + gy * scale;
        if (shadowColor) {
          buf.rect(px + 1, py + 1, scale, scale, shadowColor);
        }
        buf.rect(px, py, scale, scale, color);
      }
    }
    cursorX += (cols + 1) * scale;
  }
}

function drawAisle41BadgeAndCat(buf: LogoBuffer): void {
  // Wholesale club aisle plaque (x = 240..346, y = 13..42).
  const bx = 240;
  const by = 13;
  const bw = 106;
  const bh = 29;

  buf.rect(bx, by, bw, bh, PALETTE.outline);
  buf.rect(bx + 1, by + 1, bw - 2, bh - 2, PALETTE.flameGold);
  buf.rect(bx + 2, by + 2, bw - 4, bh - 4, PALETTE.deepNavy);
  buf.rect(bx + 2, by + 2, bw - 4, 11, PALETTE.rackBase);

  // Sam's Club inspired split wholesale diamond emblem inside left of plaque.
  const cx = bx + 11;
  const cy = by + 14;
  for (let dy = -6; dy <= 6; dy += 1) {
    const halfW = 6 - Math.abs(dy);
    const col: PaletteHex = dy < 0 ? PALETTE.crtMint : PALETTE.brandonSneakerRightBase;
    for (let dx = -halfW; dx <= halfW; dx += 1) {
      buf.set(cx + dx, cy + dy, col);
    }
  }
  buf.rect(cx - 1, cy - 1, 2, 2, PALETTE.paperWhite);

  // Crisp inset "AISLE" + bold "41" numerals.
  drawMiniBitmapText(buf, 'AISLE', bx + 26, by + 4, 1, PALETTE.paperWhite, PALETTE.outline);
  drawMiniBitmapText(buf, '41', bx + 34, by + 12, 2, PALETTE.flameGold, PALETTE.outline);
  // Bright 1px specular shine on top pixels of "41".
  buf.rect(bx + 34, by + 12, 2, 1, PALETTE.flameCore);
  buf.rect(bx + 40, by + 12, 2, 1, PALETTE.flameCore);
  buf.rect(bx + 48, by + 12, 4, 1, PALETTE.flameCore);

  // Ginger cat motif perched atop the upper-right rim of the badge (x = 314..342, y = 4..14).
  const catX = 318;
  const catY = 4;
  // Silhouette ears & head.
  buf.rect(catX, catY, 3, 4, PALETTE.outline);
  buf.rect(catX + 8, catY, 3, 4, PALETTE.outline);
  buf.rect(catX, catY + 3, 12, 7, PALETTE.outline);
  // Ginger fur & warm inner ears.
  buf.rect(catX + 1, catY + 1, 1, 2, PALETTE.cardboardWarm);
  buf.rect(catX + 9, catY + 1, 1, 2, PALETTE.cardboardWarm);
  buf.rect(catX + 1, catY + 4, 10, 5, PALETTE.gingerCat);
  buf.rect(catX + 4, catY + 7, 4, 2, PALETTE.cardboardWarm);
  // Bright green eyes + whiskers + curled tail over the plaque corner.
  buf.set(catX + 3, catY + 6, PALETTE.crtBrightGreen);
  buf.set(catX + 8, catY + 6, PALETTE.crtBrightGreen);
  buf.rect(catX - 2, catY + 7, 2, 1, PALETTE.paperWhite);
  buf.rect(catX + 12, catY + 7, 2, 1, PALETTE.paperWhite);
  buf.rect(catX + 13, catY + 4, 2, 5, PALETTE.gingerCat);
  buf.rect(catX + 14, catY + 3, 2, 2, PALETTE.gingerCat);
}

function drawTitleWholesaleLogo(ctx: CanvasRenderingContext2D): void {
  const buf = new LogoBuffer(LOGO_WIDTH, LOGO_HEIGHT);
  drawWholesaleCart(buf);
  drawObliqueWordmark(buf);
  drawAisle41BadgeAndCat(buf);
  buf.flush(ctx);
}
