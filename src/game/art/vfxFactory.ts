import type Phaser from 'phaser';
import { ANIM_KEYS, BRANDON_FRAMES, CAT_COAT_ROW, LANDMARK_KEYS, SPRITE_KEYS } from './assetKeys.ts';
import { PALETTE } from './palette.ts';
import { createPixelSpritesheet } from './pixelCanvas.ts';

class PixelBuffer {
  readonly width: number;
  readonly height: number;
  private readonly pixels: Array<string | null>;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.pixels = new Array<string | null>(width * height).fill(null);
  }

  set(x: number, y: number, color: string): void {
    const ix = Math.trunc(x);
    const iy = Math.trunc(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) {
      return;
    }
    this.pixels[iy * this.width + ix] = color;
  }

  rect(x: number, y: number, w: number, h: number, color: string): void {
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) {
        this.set(x + dx, y + dy, color);
      }
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, color: string): void {
    const minX = Math.floor(cx - rx);
    const maxX = Math.ceil(cx + rx);
    const minY = Math.floor(cy - ry);
    const maxY = Math.ceil(cy + ry);
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1) {
          this.set(x, y, color);
        }
      }
    }
  }

  /** Draws a tapered flame tongue from `(baseX, baseY)` up to `tipY`. */
  tongue(
    baseX: number,
    baseY: number,
    tipY: number,
    baseHalfW: number,
    tipLeanX: number,
    color: string,
  ): void {
    const span = Math.max(1, baseY - tipY);
    for (let y = Math.trunc(tipY); y <= Math.trunc(baseY); y += 1) {
      const t = (baseY - y) / span; // 0 at base, 1 at tip
      const centerX = baseX + tipLeanX * t * t;
      const halfW = Math.max(0.4, baseHalfW * (1 - t * 0.88));
      const left = Math.round(centerX - halfW);
      const right = Math.round(centerX + halfW);
      for (let x = left; x <= right; x += 1) {
        this.set(x, y, color);
      }
    }
  }

  /** Adds a crisp 1px 4-connected outline around all currently filled pixels. */
  applyOutline(outlineColor: string): void {
    const snapshot = this.pixels.slice();
    const dirs: readonly (readonly [number, number])[] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        if (snapshot[y * this.width + x] !== null) {
          continue;
        }
        let touchesBody = false;
        for (let d = 0; d < dirs.length; d += 1) {
          const nx = x + dirs[d][0];
          const ny = y + dirs[d][1];
          if (nx < 0 || nx >= this.width || ny < 0 || ny >= this.height) {
            continue;
          }
          if (snapshot[ny * this.width + nx] !== null) {
            touchesBody = true;
            break;
          }
        }
        if (touchesBody) {
          this.pixels[y * this.width + x] = outlineColor;
        }
      }
    }
  }

  flush(ctx: CanvasRenderingContext2D, originX: number, originY: number): void {
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const color = this.pixels[y * this.width + x];
        if (color !== null) {
          ctx.fillStyle = color;
          ctx.fillRect(originX + x, originY + y, 1, 1);
        }
      }
    }
  }
}

function drawSmolderFrame(
  ctx: CanvasRenderingContext2D,
  frameIndex: number,
  originX: number,
  originY: number,
): void {
  const buf = new PixelBuffer(32, 32);

  // Scorched concrete marks on the floor.
  buf.ellipse(10, 23, 6, 3, PALETTE.concreteCrease);
  buf.ellipse(22, 21, 5, 3, PALETTE.concreteCrease);
  buf.ellipse(16, 25, 7, 2.5, PALETTE.outline);
  buf.rect(6, 22, 4, 2, PALETTE.outline);
  buf.rect(20, 20, 5, 2, PALETTE.outline);

  // Smoldering ember bed with staggered pulse across the 4 frames.
  const pulseA = frameIndex % 2 === 0;
  const pulseB = (frameIndex + 1) % 2 === 0;

  buf.rect(7, 22, 5, 2, PALETTE.flameCrimson);
  buf.rect(14, 23, 6, 2, PALETTE.flameCrimson);
  buf.rect(21, 19, 4, 2, PALETTE.flameCrimson);

  buf.rect(8, 21, 3, 2, pulseA ? PALETTE.flameOrange : PALETTE.flameRedOrange);
  buf.rect(15, 23, 3, 1, pulseB ? PALETTE.flameGold : PALETTE.flameOrange);
  buf.rect(22, 19, 2, 1, pulseA ? PALETTE.flameGold : PALETTE.flameOrange);

  if (frameIndex === 1 || frameIndex === 2) {
    buf.set(9, 21, PALETTE.flameGold);
    buf.set(17, 23, PALETTE.flameCore);
  } else {
    buf.set(15, 24, PALETTE.flameOrange);
    buf.set(22, 20, PALETTE.flameGold);
  }

  // Rising glowing ember specks (4-frame vertical cycle).
  const specks: readonly (readonly [number, number, number, string])[] = [
    [9, 18, 0, PALETTE.flameGold],
    [16, 19, 1, PALETTE.flameOrange],
    [23, 16, 2, PALETTE.flameGold],
    [13, 15, 3, PALETTE.flameCrimson],
    [20, 20, 1, PALETTE.flameGold],
  ];

  for (let i = 0; i < specks.length; i += 1) {
    const [sx, baseY, phaseOffset, color] = specks[i];
    const step = (frameIndex + phaseOffset) % 4;
    const sy = baseY - step * 3;
    const sway = step === 1 ? 1 : step === 3 ? -1 : 0;
    buf.set(sx + sway, sy, color);
    if (step === 0 || step === 1) {
      buf.set(sx + sway, sy + 1, PALETTE.flameCrimson);
    }
  }

  // Warm heat shimmer wisps (#FFD166 / #FF8C24 / #D93814).
  const shimmerShift = frameIndex % 4;
  buf.set(6 + (shimmerShift % 2), 14 - shimmerShift, PALETTE.flameOrange);
  buf.set(25 - (shimmerShift % 2), 13 - ((shimmerShift + 2) % 4), PALETTE.flameGold);
  buf.set(18 + (shimmerShift === 2 ? 1 : 0), 11 - ((shimmerShift + 1) % 3), PALETTE.flameCrimson);

  buf.flush(ctx, originX, originY);
}

function drawFlameFrame(
  ctx: CanvasRenderingContext2D,
  frameIndex: number,
  originX: number,
  originY: number,
): void {
  const buf = new PixelBuffer(32, 32);

  // Per-frame tongue motion parameters so all 4 frames animate smoothly.
  const leanC = [0, 2, -1, -2][frameIndex] ?? 0;
  const leanL = [-2, -1, -3, -1][frameIndex] ?? -2;
  const leanR = [2, 3, 1, 2][frameIndex] ?? 2;
  const tipC = [3, 4, 2, 5][frameIndex] ?? 3;
  const tipL = [9, 7, 10, 8][frameIndex] ?? 9;
  const tipR = [8, 10, 7, 9][frameIndex] ?? 8;

  // Outer crimson base & three roaring tongues.
  buf.ellipse(16, 24, 9, 5, PALETTE.flameCrimson);
  buf.tongue(9, 25, tipL, 4.2, leanL, PALETTE.flameCrimson);
  buf.tongue(23, 25, tipR, 4.2, leanR, PALETTE.flameCrimson);
  buf.tongue(16, 26, tipC, 6.2, leanC, PALETTE.flameCrimson);

  // Red-orange flame body.
  buf.ellipse(16, 24, 7.5, 4.2, PALETTE.flameRedOrange);
  buf.tongue(10, 25, tipL + 3, 3.0, leanL * 0.8, PALETTE.flameRedOrange);
  buf.tongue(22, 25, tipR + 3, 3.0, leanR * 0.8, PALETTE.flameRedOrange);
  buf.tongue(16, 26, tipC + 3, 4.8, leanC * 0.8, PALETTE.flameRedOrange);

  // Bright orange mid-flame.
  buf.ellipse(16, 24, 5.8, 3.5, PALETTE.flameOrange);
  buf.tongue(11, 25, tipL + 6, 2.0, leanL * 0.5, PALETTE.flameOrange);
  buf.tongue(21, 25, tipR + 6, 2.0, leanR * 0.5, PALETTE.flameOrange);
  buf.tongue(16, 26, tipC + 6, 3.6, leanC * 0.6, PALETTE.flameOrange);

  // Gold inner tongues.
  buf.ellipse(16, 24, 4.0, 2.8, PALETTE.flameGold);
  buf.tongue(16, 25, tipC + 10, 2.4, leanC * 0.4, PALETTE.flameGold);

  // White-hot core.
  buf.ellipse(16, 25, 2.4, 2.0, PALETTE.flameCore);
  buf.rect(15, 21, 2, 3, PALETTE.flameCore);

  // Detached rising flame spark droplet.
  const sparkX = [13, 18, 15, 20][frameIndex] ?? 15;
  const sparkY = [5, 3, 4, 2][frameIndex] ?? 4;
  buf.rect(sparkX, sparkY, 2, 2, PALETTE.flameGold);
  buf.set(sparkX, sparkY, PALETTE.flameCore);

  // Crisp 1px #1A1C2C outline around tongues and sparks.
  buf.applyOutline(PALETTE.outline);
  buf.flush(ctx, originX, originY);
}

function drawWetFrame(
  ctx: CanvasRenderingContext2D,
  frameIndex: number,
  originX: number,
  originY: number,
): void {
  const buf = new PixelBuffer(32, 32);

  // Irregular organic puddle silhouette on concrete.
  buf.ellipse(16, 17, 11, 8, PALETTE.crtTeal);
  buf.ellipse(9, 19, 5, 4, PALETTE.crtTeal);
  buf.ellipse(23, 15, 5, 4, PALETTE.crtTeal);
  buf.ellipse(18, 22, 6, 3.5, PALETTE.crtTeal);

  // Crisp wet rim edge shadow on bottom-right.
  buf.rect(10, 25, 11, 1, PALETTE.deepNavy);
  buf.rect(21, 24, 4, 1, PALETTE.deepNavy);
  buf.rect(6, 22, 4, 1, PALETTE.deepNavy);

  // Animated teal/mint foam ripples (#72DCBB) shifting between frames 0 and 1.
  const shift = frameIndex === 0 ? 0 : 1;
  buf.rect(8 + shift, 14, 7, 1, PALETTE.crtMint);
  buf.rect(10 + shift, 13, 4, 1, PALETTE.crtMint);
  buf.rect(16 - shift, 19, 8, 1, PALETTE.crtMint);
  buf.rect(18 - shift, 20, 5, 1, PALETTE.crtMint);
  buf.rect(11, 22 - shift, 5, 1, PALETTE.crtMint);

  // Bubble glints (#C0CBDC / #F4F4F4).
  if (frameIndex === 0) {
    buf.rect(10, 15, 2, 1, PALETTE.paperWhite);
    buf.set(11, 14, PALETTE.steelLight);
    buf.rect(20, 14, 2, 2, PALETTE.steelLight);
    buf.set(20, 14, PALETTE.paperWhite);
    buf.set(14, 20, PALETTE.paperWhite);
    buf.set(23, 18, PALETTE.steelLight);
  } else {
    buf.set(12, 15, PALETTE.paperWhite);
    buf.rect(19, 15, 2, 1, PALETTE.paperWhite);
    buf.set(22, 13, PALETTE.steelLight);
    buf.rect(13, 20, 2, 2, PALETTE.steelLight);
    buf.set(13, 20, PALETTE.paperWhite);
    buf.set(24, 17, PALETTE.paperWhite);
  }

  buf.flush(ctx, originX, originY);
}

function drawDriftSparkFrame(
  ctx: CanvasRenderingContext2D,
  frameIndex: number,
  originX: number,
  originY: number,
): void {
  const buf = new PixelBuffer(16, 16);

  if (frameIndex === 0) {
    // Tight starburst core.
    buf.rect(6, 6, 4, 4, PALETTE.flameGold);
    buf.rect(7, 5, 2, 6, PALETTE.flameCore);
    buf.rect(5, 7, 6, 2, PALETTE.flameCore);
    buf.rect(7, 7, 2, 2, PALETTE.paperWhite);
    buf.applyOutline(PALETTE.outline);
  } else if (frameIndex === 1) {
    // Expanding 8-way sparks.
    buf.rect(7, 3, 2, 3, PALETTE.flameGold);
    buf.rect(7, 10, 2, 3, PALETTE.flameGold);
    buf.rect(3, 7, 3, 2, PALETTE.flameGold);
    buf.rect(10, 7, 3, 2, PALETTE.flameGold);
    buf.rect(4, 4, 2, 2, PALETTE.flameOrange);
    buf.rect(10, 4, 2, 2, PALETTE.flameOrange);
    buf.rect(4, 10, 2, 2, PALETTE.flameOrange);
    buf.rect(10, 10, 2, 2, PALETTE.flameOrange);
    buf.rect(7, 7, 2, 2, PALETTE.paperWhite);
    buf.applyOutline(PALETTE.outline);
  } else if (frameIndex === 2) {
    // Wide bursting rays.
    buf.rect(7, 1, 2, 3, PALETTE.flameCore);
    buf.rect(7, 12, 2, 3, PALETTE.flameCore);
    buf.rect(1, 7, 3, 2, PALETTE.flameCore);
    buf.rect(12, 7, 3, 2, PALETTE.flameCore);
    buf.rect(3, 3, 2, 2, PALETTE.flameGold);
    buf.rect(11, 3, 2, 2, PALETTE.flameGold);
    buf.rect(3, 11, 2, 2, PALETTE.flameGold);
    buf.rect(11, 11, 2, 2, PALETTE.flameGold);
    buf.set(7, 7, PALETTE.paperWhite);
  } else {
    // Fading outer golden/white spark motes.
    buf.set(7, 1, PALETTE.paperWhite);
    buf.set(8, 14, PALETTE.flameGold);
    buf.set(1, 8, PALETTE.flameGold);
    buf.set(14, 7, PALETTE.paperWhite);
    buf.set(2, 2, PALETTE.flameOrange);
    buf.set(13, 2, PALETTE.flameGold);
    buf.set(2, 13, PALETTE.flameGold);
    buf.set(13, 13, PALETTE.flameOrange);
  }

  buf.flush(ctx, originX, originY);
}

function drawStatusIconFrame(
  ctx: CanvasRenderingContext2D,
  frameIndex: number,
  originX: number,
  originY: number,
): void {
  const buf = new PixelBuffer(16, 16);

  switch (frameIndex) {
    case 0: {
      // dizzyStarA: crisp 4-point star + satellite dot.
      buf.rect(7, 2, 2, 12, PALETTE.amberGold);
      buf.rect(2, 7, 12, 2, PALETTE.amberGold);
      buf.rect(5, 5, 6, 6, PALETTE.flameGold);
      buf.rect(7, 7, 2, 2, PALETTE.flameCore);
      buf.set(13, 3, PALETTE.flameGold);
      buf.applyOutline(PALETTE.outline);
      break;
    }
    case 1: {
      // dizzyStarB: offset twin-star phase.
      buf.rect(4, 3, 2, 6, PALETTE.flameGold);
      buf.rect(2, 5, 6, 2, PALETTE.flameGold);
      buf.rect(4, 5, 2, 2, PALETTE.paperWhite);
      buf.rect(10, 7, 2, 6, PALETTE.amberGold);
      buf.rect(8, 9, 6, 2, PALETTE.amberGold);
      buf.rect(10, 9, 2, 2, PALETTE.flameCore);
      buf.applyOutline(PALETTE.outline);
      break;
    }
    case 2: {
      // aloeGlintA: cooling mint sparkle cross.
      buf.rect(7, 3, 2, 10, PALETTE.crtGreen);
      buf.rect(3, 7, 10, 2, PALETTE.crtGreen);
      buf.rect(6, 6, 4, 4, PALETTE.crtMint);
      buf.rect(7, 7, 2, 2, PALETTE.paperWhite);
      buf.applyOutline(PALETTE.outline);
      break;
    }
    case 3: {
      // aloeGlintB: expanded bright-green aloe diamond glint.
      buf.rect(7, 2, 2, 12, PALETTE.crtBrightGreen);
      buf.rect(2, 7, 12, 2, PALETTE.crtBrightGreen);
      buf.rect(5, 5, 6, 6, PALETTE.crtMint);
      buf.rect(6, 6, 4, 4, PALETTE.paperWhite);
      buf.set(3, 3, PALETTE.crtMint);
      buf.set(12, 12, PALETTE.crtMint);
      buf.applyOutline(PALETTE.outline);
      break;
    }
    case 4: {
      // espressoSpark: bold lightning bolt.
      buf.rect(8, 2, 4, 2, PALETTE.flameGold);
      buf.rect(6, 4, 4, 2, PALETTE.flameGold);
      buf.rect(4, 6, 7, 2, PALETTE.flameCore);
      buf.rect(7, 8, 4, 2, PALETTE.amberDeep);
      buf.rect(5, 10, 4, 2, PALETTE.flameGold);
      buf.rect(4, 12, 3, 2, PALETTE.amberDeep);
      buf.applyOutline(PALETTE.outline);
      break;
    }
    case 5:
    default: {
      // comaZzz: stacked "Z" + small "z".
      // Big Z (top-left).
      buf.rect(3, 3, 6, 2, PALETTE.paperWhite);
      buf.rect(6, 5, 2, 2, PALETTE.steelLight);
      buf.rect(4, 7, 2, 2, PALETTE.steelLight);
      buf.rect(3, 9, 6, 2, PALETTE.paperWhite);
      // Small z (bottom-right).
      buf.rect(10, 9, 4, 1, PALETTE.crtMint);
      buf.set(12, 10, PALETTE.steelLight);
      buf.set(11, 11, PALETTE.steelLight);
      buf.rect(10, 12, 4, 1, PALETTE.crtMint);
      buf.applyOutline(PALETTE.outline);
      break;
    }
  }

  buf.flush(ctx, originX, originY);
}

/**
 * Generates crisp multi-frame procedural VFX spritesheets locked to `PALETTE`.
 * Safe to invoke multiple times; existing textures are preserved.
 */
export function generateVfxTextures(scene: Phaser.Scene): void {
  createPixelSpritesheet(scene, SPRITE_KEYS.vfxSmolder, 32, 32, 4, 1, drawSmolderFrame);
  createPixelSpritesheet(scene, SPRITE_KEYS.vfxFlame, 32, 32, 4, 1, drawFlameFrame);
  createPixelSpritesheet(scene, SPRITE_KEYS.vfxWet, 32, 32, 2, 1, drawWetFrame);
  createPixelSpritesheet(scene, SPRITE_KEYS.vfxDriftSpark, 16, 16, 4, 1, drawDriftSparkFrame);
  createPixelSpritesheet(scene, SPRITE_KEYS.vfxStatusIcons, 16, 16, 6, 1, drawStatusIconFrame);
}

function registerFrameRangeAnimation(
  scene: Phaser.Scene,
  animKey: string,
  textureKey: string,
  start: number,
  end: number,
  frameRate: number,
  repeat: number,
): void {
  if (!scene.textures.exists(textureKey) || scene.anims.exists(animKey)) {
    return;
  }
  const frames: Phaser.Types.Animations.AnimationFrame[] = [];
  for (let frame = start; frame <= end; frame += 1) {
    frames.push({ key: textureKey, frame });
  }
  scene.anims.create({
    key: animKey,
    frames,
    frameRate,
    repeat,
  });
}

function registerFrameListAnimation(
  scene: Phaser.Scene,
  animKey: string,
  textureKey: string,
  frameIndices: readonly number[],
  frameRate: number,
  repeat: number,
): void {
  if (!scene.textures.exists(textureKey) || scene.anims.exists(animKey)) {
    return;
  }
  scene.anims.create({
    key: animKey,
    frames: frameIndices.map((frame) => ({ key: textureKey, frame })),
    frameRate,
    repeat,
  });
}

function registerAllFramesAnimation(
  scene: Phaser.Scene,
  animKey: string,
  textureKey: string,
  frameRate: number,
  repeat: number,
): void {
  if (!scene.textures.exists(textureKey) || scene.anims.exists(animKey)) {
    return;
  }
  const generated = scene.anims.generateFrameNumbers(textureKey, {});
  const frames = generated.length > 0 ? generated : [{ key: textureKey, frame: 0 }];
  scene.anims.create({
    key: animKey,
    frames,
    frameRate,
    repeat,
  });
}

/**
 * Idempotently registers all character, VFX, cake, and landmark animations
 * whenever their backing textures exist in `scene.textures`.
 */
export function registerAllAnimations(scene: Phaser.Scene): void {
  const brandonKey = scene.textures.exists(SPRITE_KEYS.brandonFinal)
    ? SPRITE_KEYS.brandonFinal
    : SPRITE_KEYS.brandonAtlas;

  // Brandon animations.
  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonIdleDown,
    brandonKey,
    BRANDON_FRAMES.idleDown.start,
    BRANDON_FRAMES.idleDown.end,
    3,
    -1,
  );
  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonIdleUp,
    brandonKey,
    BRANDON_FRAMES.idleUp.start,
    BRANDON_FRAMES.idleUp.end,
    3,
    -1,
  );
  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonIdleLeft,
    brandonKey,
    BRANDON_FRAMES.idleLeft.start,
    BRANDON_FRAMES.idleLeft.end,
    3,
    -1,
  );
  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonIdleRight,
    brandonKey,
    BRANDON_FRAMES.idleRight.start,
    BRANDON_FRAMES.idleRight.end,
    3,
    -1,
  );

  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonPushDown,
    brandonKey,
    BRANDON_FRAMES.pushDown.start,
    BRANDON_FRAMES.pushDown.end,
    9,
    -1,
  );
  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonPushUp,
    brandonKey,
    BRANDON_FRAMES.pushUp.start,
    BRANDON_FRAMES.pushUp.end,
    9,
    -1,
  );
  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonPushLeft,
    brandonKey,
    BRANDON_FRAMES.pushLeft.start,
    BRANDON_FRAMES.pushLeft.end,
    9,
    -1,
  );
  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonPushRight,
    brandonKey,
    BRANDON_FRAMES.pushRight.start,
    BRANDON_FRAMES.pushRight.end,
    9,
    -1,
  );

  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonDriftDown,
    brandonKey,
    BRANDON_FRAMES.driftDown.start,
    BRANDON_FRAMES.driftDown.end,
    12,
    -1,
  );
  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonDriftUp,
    brandonKey,
    BRANDON_FRAMES.driftUp.start,
    BRANDON_FRAMES.driftUp.end,
    12,
    -1,
  );
  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonDriftLeft,
    brandonKey,
    BRANDON_FRAMES.driftLeft.start,
    BRANDON_FRAMES.driftLeft.end,
    12,
    -1,
  );
  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonDriftRight,
    brandonKey,
    BRANDON_FRAMES.driftRight.start,
    BRANDON_FRAMES.driftRight.end,
    12,
    -1,
  );

  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonToasted,
    brandonKey,
    BRANDON_FRAMES.toasted.start,
    BRANDON_FRAMES.toasted.end,
    6,
    0,
  );
  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonVictory,
    brandonKey,
    BRANDON_FRAMES.victoryCake.start,
    BRANDON_FRAMES.victoryCake.end,
    8,
    -1,
  );
  registerFrameRangeAnimation(
    scene,
    ANIM_KEYS.brandonIdleSpecial,
    brandonKey,
    BRANDON_FRAMES.idleSpecial.start,
    BRANDON_FRAMES.idleSpecial.end,
    3,
    -1,
  );

  // Stray cats (3 cols x 4 coat rows).
  const catCoatEntries: readonly (readonly [string, string, number])[] = [
    [ANIM_KEYS.catWalkTuxedo, ANIM_KEYS.catLoafTuxedo, CAT_COAT_ROW.tuxedo],
    [ANIM_KEYS.catWalkTabby, ANIM_KEYS.catLoafTabby, CAT_COAT_ROW.tabby],
    [ANIM_KEYS.catWalkCalico, ANIM_KEYS.catLoafCalico, CAT_COAT_ROW.calico],
    [ANIM_KEYS.catWalkVoid, ANIM_KEYS.catLoafVoid, CAT_COAT_ROW.void],
  ];
  for (let i = 0; i < catCoatEntries.length; i += 1) {
    const [walkAnimKey, loafAnimKey, row] = catCoatEntries[i];
    registerFrameListAnimation(scene, walkAnimKey, SPRITE_KEYS.catsSheet, [row * 3 + 0, row * 3 + 1], 7, -1);
    registerFrameListAnimation(scene, loafAnimKey, SPRITE_KEYS.catsSheet, [row * 3 + 2], 2, -1);
  }

  // Free Sample Elders (4 cols x 1 row).
  registerFrameListAnimation(scene, ANIM_KEYS.elderIdle, SPRITE_KEYS.sampleElderSheet, [0, 1], 3, -1);
  registerFrameListAnimation(scene, ANIM_KEYS.elderChase, SPRITE_KEYS.sampleElderSheet, [0, 2, 1, 3], 9, -1);

  // VFX spritesheets.
  registerFrameRangeAnimation(scene, ANIM_KEYS.vfxSmolder, SPRITE_KEYS.vfxSmolder, 0, 3, 6, -1);
  registerFrameRangeAnimation(scene, ANIM_KEYS.vfxFlame, SPRITE_KEYS.vfxFlame, 0, 3, 10, -1);
  registerFrameRangeAnimation(scene, ANIM_KEYS.vfxWet, SPRITE_KEYS.vfxWet, 0, 1, 3, -1);
  registerFrameRangeAnimation(scene, ANIM_KEYS.vfxDriftSpark, SPRITE_KEYS.vfxDriftSpark, 0, 3, 16, 0);

  // Cake & Tech TV Wall animations (adaptive to loaded frame count).
  registerAllFramesAnimation(scene, ANIM_KEYS.cakeFlicker, SPRITE_KEYS.cakeMega41, 4, -1);
  registerAllFramesAnimation(scene, ANIM_KEYS.landmarkTvFlicker, LANDMARK_KEYS.techTvWall, 3, -1);
}
