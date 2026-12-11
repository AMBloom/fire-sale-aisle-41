import type Phaser from 'phaser';
import {
  ASSET_PATHS,
  BRANDON_ATLAS_COLS,
  BRANDON_ATLAS_ROWS,
  BRANDON_FRAME_SIZE,
  CATS_FRAME_SIZE,
  CATS_SHEET_COLS,
  CATS_SHEET_ROWS,
  ELDER_FRAME_HEIGHT,
  ELDER_FRAME_WIDTH,
  ELDER_SHEET_COLS,
  ELDER_SHEET_ROWS,
  SPRITE_KEYS,
} from './assetKeys.ts';
import { BRANDON_RAMP, PALETTE } from './palette.ts';
import { createPixelSpritesheet, createPixelTexture } from './pixelCanvas.ts';

const attachedLoaders = new WeakSet<Phaser.Loader.LoaderPlugin>();

function hasBrandonFinalOverride(): boolean {
  try {
    if (typeof window === 'undefined' || typeof window.location?.search !== 'string') {
      return false;
    }
    const params = new URLSearchParams(window.location.search);
    return params.get('brandonFinal') === '1';
  } catch {
    return false;
  }
}

function attachOneTimeLoadErrorListener(scene: Phaser.Scene): void {
  const loader = scene.load;
  if (!loader || attachedLoaders.has(loader)) {
    return;
  }
  attachedLoaders.add(loader);

  const onLoadError = (file: Phaser.Loader.File): void => {
    const location = typeof file.url === 'string' ? file.url : file.key;
    console.warn(
      `[assetLoader] Failed to load sprite asset "${file.key}" (${location}); procedural fallback will be used.`,
    );
  };

  loader.on('loaderror', onLoadError);
  loader.once('complete', () => {
    loader.off('loaderror', onLoadError);
    attachedLoaders.delete(loader);
  });
}

function queueSpritesheet(
  scene: Phaser.Scene,
  key: string,
  path: string,
  frameWidth: number,
  frameHeight: number,
): void {
  if (scene.textures.exists(key)) {
    return;
  }
  scene.load.spritesheet(key, path, { frameWidth, frameHeight });
}

function queueImage(scene: Phaser.Scene, key: string, path: string): void {
  if (scene.textures.exists(key)) {
    return;
  }
  scene.load.image(key, path);
}

/**
 * Queues Sprint 3 static spritesheets and portraits using relative `ASSET_PATHS`.
 * Optional `brandon-final.png` is only requested when `?brandonFinal=1` is present.
 */
export function preloadSprint3Assets(scene: Phaser.Scene): void {
  attachOneTimeLoadErrorListener(scene);

  queueSpritesheet(
    scene,
    SPRITE_KEYS.brandonAtlas,
    ASSET_PATHS.brandonAtlas,
    BRANDON_FRAME_SIZE,
    BRANDON_FRAME_SIZE,
  );
  queueSpritesheet(scene, SPRITE_KEYS.catsSheet, ASSET_PATHS.catsSheet, CATS_FRAME_SIZE, CATS_FRAME_SIZE);
  queueSpritesheet(
    scene,
    SPRITE_KEYS.sampleElderSheet,
    ASSET_PATHS.sampleElderSheet,
    ELDER_FRAME_WIDTH,
    ELDER_FRAME_HEIGHT,
  );

  queueImage(scene, SPRITE_KEYS.brandonSpotlight, ASSET_PATHS.brandonSpotlight);
  queueImage(scene, SPRITE_KEYS.portraitBrandon, ASSET_PATHS.portraitBrandon);
  queueImage(scene, SPRITE_KEYS.portraitForty, ASSET_PATHS.portraitForty);
  queueImage(scene, SPRITE_KEYS.portraitElder, ASSET_PATHS.portraitElder);

  if (hasBrandonFinalOverride()) {
    queueSpritesheet(
      scene,
      SPRITE_KEYS.brandonFinal,
      ASSET_PATHS.brandonFinal,
      BRANDON_FRAME_SIZE,
      BRANDON_FRAME_SIZE,
    );
  }
}

function drawBrandonFallbackFrame(
  ctx: CanvasRenderingContext2D,
  frameIndex: number,
  originX: number,
  originY: number,
): void {
  const px = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(originX + x, originY + y, w, h);
  };

  const bob = frameIndex % 2 === 1 ? -1 : 0;
  const isToasted = frameIndex >= 40 && frameIndex <= 42;
  const isVictory = frameIndex >= 43 && frameIndex <= 46;

  // Ground shadow.
  px(14, 41, 20, 4, PALETTE.outline);

  // Mismatched left (red) & right (blue) sneakers.
  px(15, 36 + bob, 7, 6, PALETTE.outline);
  px(16, 37 + bob, 5, 4, BRANDON_RAMP.sneakerLeft.base);
  px(16, 37 + bob, 4, 1, BRANDON_RAMP.sneakerLeft.highlight);

  px(26, 36 + bob, 7, 6, PALETTE.outline);
  px(27, 37 + bob, 5, 4, BRANDON_RAMP.sneakerRight.base);
  px(27, 37 + bob, 4, 1, BRANDON_RAMP.sneakerRight.highlight);

  // Relaxed joggers.
  px(15, 28 + bob, 18, 9, PALETTE.outline);
  px(16, 29 + bob, 7, 7, BRANDON_RAMP.joggers.base);
  px(25, 29 + bob, 7, 7, BRANDON_RAMP.joggers.shadow);

  // Cream striped henley torso.
  px(13, 17 + bob, 22, 12, PALETTE.outline);
  px(14, 18 + bob, 20, 10, BRANDON_RAMP.henley.base);
  px(14, 18 + bob, 20, 2, BRANDON_RAMP.henley.highlight);
  px(14, 21 + bob, 20, 1, BRANDON_RAMP.henley.trim);
  px(14, 24 + bob, 20, 1, BRANDON_RAMP.henley.trim);

  // Head & hair.
  px(15, 5 + bob, 18, 13, PALETTE.outline);
  px(16, 8 + bob, 16, 9, isToasted ? PALETTE.flameOrange : BRANDON_RAMP.skin.base);
  px(17, 9 + bob, 14, 3, isToasted ? PALETTE.flameGold : BRANDON_RAMP.skin.highlight);
  px(16, 6 + bob, 16, 4, BRANDON_RAMP.hair.base);
  px(17, 6 + bob, 12, 2, BRANDON_RAMP.hair.highlight);

  // Eyes.
  px(19, 12 + bob, 2, 2, PALETTE.outline);
  px(27, 12 + bob, 2, 2, PALETTE.outline);

  if (isVictory) {
    // Mini celebratory cake prop held aloft.
    px(19, 1, 10, 6, PALETTE.outline);
    px(20, 2, 8, 4, PALETTE.paperWhite);
    px(23, 0, 2, 2, PALETTE.flameGold);
  }
}

function drawCatFallbackFrame(
  ctx: CanvasRenderingContext2D,
  frameIndex: number,
  originX: number,
  originY: number,
): void {
  const row = Math.floor(frameIndex / CATS_SHEET_COLS);
  const col = frameIndex % CATS_SHEET_COLS;
  const isLoaf = col === 2;
  const stepShift = col === 1 ? 1 : 0;

  const coatPalette: readonly { body: string; accent: string }[] = [
    { body: PALETTE.deepNavy, accent: PALETTE.paperWhite }, // tuxedo
    { body: PALETTE.cardboardWarm, accent: PALETTE.gingerCat }, // tabby
    { body: PALETTE.paperWhite, accent: PALETTE.flameOrange }, // calico
    { body: PALETTE.voidBlack, accent: PALETTE.crtBrightGreen }, // void
  ];
  const coat = coatPalette[row] ?? coatPalette[0];

  const px = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(originX + x, originY + y, w, h);
  };

  // Body.
  px(7, isLoaf ? 15 : 13, 18, isLoaf ? 11 : 10, PALETTE.outline);
  px(8, isLoaf ? 16 : 14, 16, isLoaf ? 9 : 8, coat.body);
  px(11, isLoaf ? 17 : 15, 6, 4, coat.accent);

  // Ears & head.
  px(9, 7, 14, 9, PALETTE.outline);
  px(10, 6, 3, 3, PALETTE.outline);
  px(19, 6, 3, 3, PALETTE.outline);
  px(10, 8, 12, 7, coat.body);
  px(12, 11, 2, 2, row === 3 ? PALETTE.crtBrightGreen : PALETTE.amberGold);
  px(18, 11, 2, 2, row === 3 ? PALETTE.crtBrightGreen : PALETTE.amberGold);

  if (!isLoaf) {
    px(9 + stepShift, 23, 3, 4, PALETTE.outline);
    px(20 - stepShift, 23, 3, 4, PALETTE.outline);
  }
}

function drawElderFallbackFrame(
  ctx: CanvasRenderingContext2D,
  frameIndex: number,
  originX: number,
  originY: number,
): void {
  const px = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(originX + x, originY + y, w, h);
  };

  const bob = frameIndex % 2 === 1 ? -1 : 0;
  const lunge = frameIndex >= 2 ? 2 : 0;

  // Apron & cardigan body.
  px(6, 17 + bob, 20, 24, PALETTE.outline);
  px(7, 18 + bob, 18, 22, PALETTE.crtTeal);
  px(10, 20 + bob, 12, 18, PALETTE.paperWhite);

  // Sample tray.
  px(14 + lunge, 24 + bob, 15, 5, PALETTE.outline);
  px(15 + lunge, 25 + bob, 13, 3, PALETTE.steelLight);
  px(18 + lunge, 22 + bob, 4, 3, PALETTE.amberGold);

  // Silver bun & glasses head.
  px(8, 5 + bob, 16, 13, PALETTE.outline);
  px(9, 8 + bob, 14, 9, BRANDON_RAMP.skin.highlight);
  px(9, 6 + bob, 14, 4, PALETTE.steelLight);
  px(11, 11 + bob, 4, 2, PALETTE.outline);
  px(17, 11 + bob, 4, 2, PALETTE.outline);
}

function drawPortraitFallback(
  ctx: CanvasRenderingContext2D,
  bgColor: string,
  shirtColor: string,
  hairColor: string,
  skinColor: string,
): void {
  const px = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };

  px(0, 0, 48, 48, PALETTE.outline);
  px(2, 2, 44, 44, bgColor);
  px(4, 4, 40, 40, PALETTE.rackDeep);

  // Shoulders.
  px(9, 31, 30, 15, PALETTE.outline);
  px(11, 33, 26, 13, shirtColor);

  // Head.
  px(13, 10, 22, 22, PALETTE.outline);
  px(15, 14, 18, 16, skinColor);
  px(15, 11, 18, 6, hairColor);

  // Eyes.
  px(18, 20, 3, 3, PALETTE.outline);
  px(27, 20, 3, 3, PALETTE.outline);
}

/**
 * Synthesizes `PALETTE`-locked procedural fallback textures/spritesheets for any
 * Sprint 3 asset that failed to load or is absent (e.g. headless unit tests).
 */
export function ensureFallbackTextures(scene: Phaser.Scene): void {
  createPixelSpritesheet(
    scene,
    SPRITE_KEYS.brandonAtlas,
    BRANDON_FRAME_SIZE,
    BRANDON_FRAME_SIZE,
    BRANDON_ATLAS_COLS,
    BRANDON_ATLAS_ROWS,
    drawBrandonFallbackFrame,
  );

  createPixelSpritesheet(
    scene,
    SPRITE_KEYS.catsSheet,
    CATS_FRAME_SIZE,
    CATS_FRAME_SIZE,
    CATS_SHEET_COLS,
    CATS_SHEET_ROWS,
    drawCatFallbackFrame,
  );

  createPixelSpritesheet(
    scene,
    SPRITE_KEYS.sampleElderSheet,
    ELDER_FRAME_WIDTH,
    ELDER_FRAME_HEIGHT,
    ELDER_SHEET_COLS,
    ELDER_SHEET_ROWS,
    drawElderFallbackFrame,
  );

  createPixelTexture(scene, SPRITE_KEYS.brandonSpotlight, 64, 64, (ctx) => {
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(10, 6, 44, 52);
    ctx.fillStyle = PALETTE.rackBase;
    ctx.fillRect(12, 8, 40, 48);
    ctx.fillStyle = BRANDON_RAMP.hair.base;
    ctx.fillRect(20, 10, 24, 8);
    ctx.fillStyle = BRANDON_RAMP.skin.base;
    ctx.fillRect(20, 18, 24, 14);
    ctx.fillStyle = BRANDON_RAMP.henley.base;
    ctx.fillRect(16, 32, 32, 16);
    ctx.fillStyle = BRANDON_RAMP.sneakerLeft.base;
    ctx.fillRect(18, 48, 10, 6);
    ctx.fillStyle = BRANDON_RAMP.sneakerRight.base;
    ctx.fillRect(36, 48, 10, 6);
  });

  createPixelTexture(scene, SPRITE_KEYS.portraitBrandon, 48, 48, (ctx) => {
    drawPortraitFallback(
      ctx,
      PALETTE.amberGold,
      BRANDON_RAMP.henley.base,
      BRANDON_RAMP.hair.base,
      BRANDON_RAMP.skin.base,
    );
  });

  createPixelTexture(scene, SPRITE_KEYS.portraitForty, 48, 48, (ctx) => {
    drawPortraitFallback(ctx, PALETTE.crtGreen, PALETTE.rackHighlight, PALETTE.crtMint, PALETTE.steelLight);
  });

  createPixelTexture(scene, SPRITE_KEYS.portraitElder, 48, 48, (ctx) => {
    drawPortraitFallback(
      ctx,
      PALETTE.crtTeal,
      PALETTE.paperWhite,
      PALETTE.steelLight,
      BRANDON_RAMP.skin.highlight,
    );
  });
}

/**
 * Returns the active Brandon spritesheet key (`brandon-final` if loaded, otherwise `brandon-atlas`).
 */
export function resolveBrandonAtlasKey(scene: Phaser.Scene): string {
  return scene.textures.exists(SPRITE_KEYS.brandonFinal)
    ? SPRITE_KEYS.brandonFinal
    : SPRITE_KEYS.brandonAtlas;
}
