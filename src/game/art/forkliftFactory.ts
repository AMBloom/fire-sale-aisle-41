import type Phaser from 'phaser';
import { CARDINAL_DIRECTIONS, SPRITE_KEYS, type CardinalDirection } from './assetKeys.ts';
import { PALETTE } from './palette.ts';
import { createPixelSpritesheet } from './pixelCanvas.ts';

export const FORKLIFT_FRAME_SIZE = 32;
export const FORKLIFT_ATLAS_COLS = 4;
export const FORKLIFT_ATLAS_ROWS = 2;

type PixelDrawFn = (x: number, y: number, w: number, h: number, hex: string) => void;

function makePixelDrawer(ctx: CanvasRenderingContext2D, originX: number, originY: number): PixelDrawFn {
  return (x: number, y: number, w: number, h: number, hex: string): void => {
    ctx.fillStyle = hex;
    ctx.fillRect(originX + x, originY + y, w, h);
  };
}

function drawBeacon(px: PixelDrawFn, x: number, y: number, beaconPhase: 0 | 1): void {
  px(x, y, 4, 4, PALETTE.outline);
  if (beaconPhase === 0) {
    px(x + 1, y + 1, 2, 2, PALETTE.flameRedOrange);
    px(x + 1, y + 2, 2, 1, PALETTE.amberDeep);
  } else {
    px(x + 1, y, 2, 1, PALETTE.flameGold);
    px(x + 1, y + 1, 2, 2, PALETTE.flameCore);
    px(x + 2, y + 2, 1, 1, PALETTE.flameGold);
  }
}

function drawForkliftDown(px: PixelDrawFn, beaconPhase: 0 | 1): void {
  // Side tires (rear & front)
  px(7, 6, 2, 5, PALETTE.outline);
  px(8, 7, 1, 3, PALETTE.rackDeep);
  px(23, 6, 2, 5, PALETTE.outline);
  px(23, 7, 1, 3, PALETTE.rackDeep);

  px(7, 15, 2, 5, PALETTE.outline);
  px(8, 16, 1, 3, PALETTE.rackDeep);
  px(23, 15, 2, 5, PALETTE.outline);
  px(23, 16, 1, 3, PALETTE.rackDeep);

  // Main chassis silhouette + safety amber-gold body
  px(8, 3, 16, 18, PALETTE.outline);
  px(9, 4, 14, 4, PALETTE.amberDeep);
  px(10, 4, 12, 1, PALETTE.amberGold);
  px(12, 5, 8, 2, PALETTE.rackDeep);
  px(13, 5, 2, 1, PALETTE.rackBase);
  px(17, 5, 2, 1, PALETTE.rackBase);

  px(9, 8, 14, 12, PALETTE.amberGold);
  px(9, 8, 2, 11, PALETTE.flameGold);
  px(21, 8, 2, 12, PALETTE.amberDeep);
  px(9, 18, 14, 2, PALETTE.amberDeep);

  // Roll cage & seat
  px(11, 8, 10, 9, PALETTE.outline);
  px(12, 9, 8, 7, PALETTE.rackDeep);
  px(13, 10, 6, 3, PALETTE.rackBase);
  px(14, 14, 4, 1, PALETTE.steelMid);
  px(11, 8, 1, 9, PALETTE.rackBase);
  px(20, 8, 1, 9, PALETTE.rackBase);
  px(11, 8, 10, 1, PALETTE.steelMid);
  px(11, 16, 10, 1, PALETTE.rackBase);
  px(15, 9, 2, 7, PALETTE.rackBase);

  // Roof hazard beacon
  drawBeacon(px, 14, 11, beaconPhase);

  // Front headlights & steel mast
  px(10, 19, 2, 1, PALETTE.flameCore);
  px(20, 19, 2, 1, PALETTE.flameCore);

  px(9, 20, 14, 4, PALETTE.outline);
  px(10, 21, 12, 2, PALETTE.rackDeep);
  px(10, 21, 12, 1, PALETTE.rackBase);
  px(10, 20, 2, 3, PALETTE.steelMid);
  px(20, 20, 2, 3, PALETTE.steelMid);
  px(15, 20, 2, 3, PALETTE.steelLight);

  // Twin front forks pointing down
  px(11, 23, 4, 8, PALETTE.outline);
  px(12, 24, 2, 6, PALETTE.rackBase);
  px(12, 24, 1, 5, PALETTE.steelLight);
  px(12, 29, 2, 1, PALETTE.steelLight);

  px(17, 23, 4, 8, PALETTE.outline);
  px(18, 24, 2, 6, PALETTE.rackBase);
  px(18, 24, 1, 5, PALETTE.steelLight);
  px(18, 29, 2, 1, PALETTE.steelLight);
}

function drawForkliftUp(px: PixelDrawFn, beaconPhase: 0 | 1): void {
  // Twin front forks pointing up
  px(11, 1, 4, 8, PALETTE.outline);
  px(12, 2, 2, 6, PALETTE.rackBase);
  px(12, 2, 2, 1, PALETTE.steelLight);
  px(12, 3, 1, 5, PALETTE.steelLight);

  px(17, 1, 4, 8, PALETTE.outline);
  px(18, 2, 2, 6, PALETTE.rackBase);
  px(18, 2, 2, 1, PALETTE.steelLight);
  px(18, 3, 1, 5, PALETTE.steelLight);

  // Front steel mast
  px(9, 8, 14, 4, PALETTE.outline);
  px(10, 9, 12, 2, PALETTE.rackDeep);
  px(10, 9, 12, 1, PALETTE.rackBase);
  px(10, 9, 2, 2, PALETTE.steelMid);
  px(20, 9, 2, 2, PALETTE.steelMid);
  px(15, 8, 2, 4, PALETTE.steelLight);

  // Side tires
  px(7, 12, 2, 5, PALETTE.outline);
  px(8, 13, 1, 3, PALETTE.rackDeep);
  px(23, 12, 2, 5, PALETTE.outline);
  px(23, 13, 1, 3, PALETTE.rackDeep);

  px(7, 21, 2, 5, PALETTE.outline);
  px(8, 22, 1, 3, PALETTE.rackDeep);
  px(23, 21, 2, 5, PALETTE.outline);
  px(23, 22, 1, 3, PALETTE.rackDeep);

  // Main chassis & counterweight
  px(8, 11, 16, 18, PALETTE.outline);
  px(9, 12, 14, 16, PALETTE.amberGold);
  px(9, 12, 2, 15, PALETTE.flameGold);
  px(21, 12, 2, 16, PALETTE.amberDeep);

  px(9, 24, 14, 4, PALETTE.amberDeep);
  px(12, 25, 8, 2, PALETTE.rackDeep);
  px(13, 25, 2, 1, PALETTE.rackBase);
  px(17, 25, 2, 1, PALETTE.rackBase);
  px(10, 26, 2, 1, PALETTE.hazardRed);
  px(20, 26, 2, 1, PALETTE.hazardRed);

  // Roll cage & seat
  px(11, 14, 10, 9, PALETTE.outline);
  px(12, 15, 8, 7, PALETTE.rackDeep);
  px(11, 14, 1, 9, PALETTE.rackBase);
  px(20, 14, 1, 9, PALETTE.rackBase);
  px(11, 14, 10, 1, PALETTE.steelMid);
  px(11, 22, 10, 1, PALETTE.rackBase);
  px(15, 15, 2, 7, PALETTE.rackBase);

  // Roof hazard beacon
  drawBeacon(px, 14, 16, beaconPhase);
}

function drawForkliftLeft(px: PixelDrawFn, beaconPhase: 0 | 1): void {
  // Twin front forks pointing left
  px(1, 20, 9, 3, PALETTE.outline);
  px(2, 21, 7, 1, PALETTE.rackBase);
  px(2, 21, 2, 1, PALETTE.steelLight);

  px(1, 23, 9, 4, PALETTE.outline);
  px(2, 24, 7, 2, PALETTE.rackBase);
  px(2, 24, 7, 1, PALETTE.steelLight);

  // Tall front steel mast
  px(9, 6, 4, 20, PALETTE.outline);
  px(10, 7, 2, 18, PALETTE.rackDeep);
  px(10, 7, 1, 17, PALETTE.rackBase);
  px(11, 8, 1, 12, PALETTE.steelLight);

  // Roll cage & operator cabin
  px(13, 7, 12, 3, PALETTE.outline);
  px(14, 8, 10, 1, PALETTE.rackBase);
  px(14, 8, 8, 1, PALETTE.steelMid);

  px(13, 9, 3, 7, PALETTE.outline);
  px(14, 9, 1, 7, PALETTE.rackBase);
  px(22, 9, 3, 7, PALETTE.outline);
  px(23, 9, 1, 7, PALETTE.rackBase);

  // Steering column & seat inside cabin
  px(15, 11, 2, 5, PALETTE.rackDeep);
  px(20, 11, 3, 5, PALETTE.outline);
  px(21, 12, 1, 4, PALETTE.rackBase);

  // Roof hazard beacon
  drawBeacon(px, 17, 4, beaconPhase);

  // Chassis & rear counterweight
  px(12, 15, 17, 10, PALETTE.outline);
  px(13, 16, 15, 8, PALETTE.amberGold);
  px(13, 16, 13, 2, PALETTE.flameGold);
  px(13, 22, 15, 2, PALETTE.amberDeep);
  px(25, 16, 3, 8, PALETTE.amberDeep);
  px(24, 18, 3, 3, PALETTE.rackDeep);
  px(25, 19, 1, 1, PALETTE.rackBase);

  // Headlight & tail light
  px(12, 17, 2, 2, PALETTE.flameCore);
  px(12, 18, 1, 1, PALETTE.flameGold);
  px(27, 17, 1, 2, PALETTE.hazardRed);

  // Front & rear wheels
  px(12, 22, 6, 6, PALETTE.outline);
  px(13, 23, 4, 4, PALETTE.rackDeep);
  px(14, 24, 2, 2, PALETTE.steelMid);

  px(22, 22, 6, 6, PALETTE.outline);
  px(23, 23, 4, 4, PALETTE.rackDeep);
  px(24, 24, 2, 2, PALETTE.steelMid);
}

function drawForkliftRight(px: PixelDrawFn, beaconPhase: 0 | 1): void {
  const mirroredPx: PixelDrawFn = (x, y, w, h, hex) => {
    px(FORKLIFT_FRAME_SIZE - x - w, y, w, h, hex);
  };
  drawForkliftLeft(mirroredPx, beaconPhase);
}

function drawForkliftFrame(
  ctx: CanvasRenderingContext2D,
  frameIndex: number,
  originX: number,
  originY: number,
): void {
  const dirIndex = frameIndex % FORKLIFT_ATLAS_COLS;
  const beaconPhase: 0 | 1 = Math.floor(frameIndex / FORKLIFT_ATLAS_COLS) === 1 ? 1 : 0;
  const dir: CardinalDirection = CARDINAL_DIRECTIONS[dirIndex] ?? 'down';
  const px = makePixelDrawer(ctx, originX, originY);

  switch (dir) {
    case 'down':
      drawForkliftDown(px, beaconPhase);
      break;
    case 'up':
      drawForkliftUp(px, beaconPhase);
      break;
    case 'left':
      drawForkliftLeft(px, beaconPhase);
      break;
    case 'right':
      drawForkliftRight(px, beaconPhase);
      break;
  }
}

/**
 * Returns the exact frame index inside `forklift-atlas` (4 cols x 2 rows of 32x32)
 * for the given cardinal facing direction and roof beacon phase (`0 | 1`).
 */
export function getForkliftFrameIndex(dir: CardinalDirection, beaconPhase: 0 | 1): number {
  const dirIndex = CARDINAL_DIRECTIONS.indexOf(dir);
  const clampedDir = dirIndex >= 0 ? dirIndex : 0;
  return beaconPhase * FORKLIFT_ATLAS_COLS + clampedDir;
}

/**
 * Procedurally generates the 4-direction x 2-beacon-phase 32x32 wholesale forklift spritesheet.
 */
export function generateForkliftTextures(scene: Phaser.Scene): void {
  createPixelSpritesheet(
    scene,
    SPRITE_KEYS.forkliftAtlas,
    FORKLIFT_FRAME_SIZE,
    FORKLIFT_FRAME_SIZE,
    FORKLIFT_ATLAS_COLS,
    FORKLIFT_ATLAS_ROWS,
    drawForkliftFrame,
  );
}
