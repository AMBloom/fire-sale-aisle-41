import type Phaser from 'phaser';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import type { PowerUpId } from '../data/powerUps.ts';
import { gridToWorldCenter, type GridCoord, type WorldPoint } from '../world/types.ts';

const PICKUP_RADIUS_PX = 24;
const BASE_RING_RADIUS_PX = 12;

export interface PowerUpPickupOptions {
  readonly reducedMotion?: boolean;
}

/**
 * A third-slot power-up lying on the floor (#77). The scene decides whether walking over it takes
 * it (`pickUp` in data/powerUps.ts), so `update` only reports overlap.
 */
export class PowerUpPickup {
  readonly id: PowerUpId;
  private readonly coord: GridCoord;
  private readonly reducedMotion: boolean;
  private readonly worldX: number;
  private readonly worldY: number;
  private readonly ringGraphics: Phaser.GameObjects.Graphics;
  private readonly iconGraphics: Phaser.GameObjects.Graphics;
  private phaseSec = 0;
  private taken = false;
  private destroyed = false;

  constructor(scene: Phaser.Scene, coord: GridCoord, id: PowerUpId, options?: PowerUpPickupOptions) {
    this.id = id;
    this.coord = { col: coord.col, row: coord.row };
    this.reducedMotion = options?.reducedMotion ?? false;

    const world = gridToWorldCenter(coord);
    this.worldX = Math.round(world.x);
    this.worldY = Math.round(world.y);

    this.ringGraphics = scene.add.graphics().setDepth(7);
    this.iconGraphics = scene.add.graphics().setDepth(7);
    this.drawIcon();
    this.drawRing(0);
  }

  /** Pulses the ring; true while the player overlaps the pickup. */
  update(dtSec: number, playerPos: WorldPoint): boolean {
    if (this.destroyed || this.taken) {
      return false;
    }
    if (Number.isFinite(dtSec) && dtSec > 0) {
      this.phaseSec += dtSec;
    }
    this.drawRing(this.reducedMotion ? 0 : Math.sin(this.phaseSec * 4));
    return Math.hypot(playerPos.x - this.worldX, playerPos.y - this.worldY) <= PICKUP_RADIUS_PX;
  }

  /** Removes the pickup from the floor once the slot has taken it. */
  take(): void {
    if (this.taken) {
      return;
    }
    this.taken = true;
    this.destroy();
  }

  isTaken(): boolean {
    return this.taken;
  }

  getGridCoord(): GridCoord {
    return { col: this.coord.col, row: this.coord.row };
  }

  getWorldPos(): WorldPoint {
    return { x: this.worldX, y: this.worldY };
  }

  /** Idempotently destroys the pickup's graphics. */
  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.ringGraphics.destroy();
    this.iconGraphics.destroy();
  }

  private drawRing(pulse: number): void {
    const gfx = this.ringGraphics;
    gfx.clear();
    const radius = BASE_RING_RADIUS_PX + Math.round(pulse * 2);
    const alpha = this.reducedMotion ? 0.7 : 0.5 + 0.25 * (pulse * 0.5 + 0.5);
    gfx.lineStyle(1, toColorNumber(PALETTE.crtMint), alpha);
    gfx.strokeCircle(this.worldX, this.worldY, radius);
  }

  private drawIcon(): void {
    drawPowerUpIcon(this.iconGraphics, this.id, this.worldX, this.worldY);
  }
}

/** Crisp pixel icon for a power-up, centred on (x, y). Also used for the dropped decoy. */
export function drawPowerUpIcon(gfx: Phaser.GameObjects.Graphics, id: PowerUpId, x: number, y: number): void {
  const px = (dx: number, dy: number, w: number, h: number): void => {
    gfx.fillRect(x + dx, y + dy, w, h);
  };

  if (id === 'rotisserie_decoy') {
    // Silver wholesale foil platter base.
    gfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    px(-9, 2, 18, 5);
    gfx.fillStyle(toColorNumber(PALETTE.steelMid), 1);
    px(-8, 4, 16, 2);
    gfx.fillStyle(toColorNumber(PALETTE.steelLight), 1);
    px(-8, 2, 16, 2);
    gfx.fillStyle(toColorNumber(PALETTE.paperWhite), 1);
    px(-6, 2, 4, 1);

    // Glazed roast chicken & drumstick silhouette.
    gfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    px(-7, -5, 12, 8);
    px(-5, -6, 8, 2);
    px(4, -2, 5, 4);
    gfx.fillStyle(toColorNumber(PALETTE.brandonSkinShadow), 1);
    px(-6, 0, 10, 2);
    gfx.fillStyle(toColorNumber(PALETTE.gingerCat), 1);
    px(-6, -4, 10, 4);
    gfx.fillStyle(toColorNumber(PALETTE.amberGold), 1);
    px(-4, -5, 6, 3);
    gfx.fillStyle(toColorNumber(PALETTE.flameCore), 1);
    px(-3, -4, 3, 1);

    // Bone knob & rising warm steam pips.
    gfx.fillStyle(toColorNumber(PALETTE.paperWhite), 1);
    px(5, -1, 3, 2);
    px(7, -2, 2, 3);
    px(-4, -8, 1, 1);
    px(0, -9, 1, 1);
    px(3, -7, 1, 1);
    gfx.fillStyle(toColorNumber(PALETTE.steelLight), 1);
    px(-3, -10, 1, 1);
    px(1, -11, 1, 1);
  } else if (id === 'mini_foam_spritz') {
    // Pressurized crimson spritz canister + steel valve/lever.
    gfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    px(-5, -5, 10, 13);
    px(-3, -8, 6, 3);
    px(-7, -7, 3, 2);
    gfx.fillStyle(toColorNumber(PALETTE.hazardRed), 1);
    px(-4, -4, 8, 11);
    gfx.fillStyle(toColorNumber(PALETTE.flameRedOrange), 1);
    px(-3, -4, 2, 10);
    gfx.fillStyle(toColorNumber(PALETTE.brandonSneakerLeftShadow), 1);
    px(2, -4, 2, 10);

    // Crisp label band & steel nozzle.
    gfx.fillStyle(toColorNumber(PALETTE.paperWhite), 1);
    px(-4, -1, 8, 3);
    gfx.fillStyle(toColorNumber(PALETTE.crtTeal), 1);
    px(-3, 0, 6, 1);
    gfx.fillStyle(toColorNumber(PALETTE.steelLight), 1);
    px(-2, -7, 4, 2);
    gfx.fillStyle(toColorNumber(PALETTE.steelMid), 1);
    px(-6, -7, 2, 1);

    // Pressurized mint/white foam puff bursting from nozzle.
    gfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    px(2, -9, 7, 5);
    gfx.fillStyle(toColorNumber(PALETTE.crtMint), 1);
    px(3, -8, 5, 3);
    px(10, -9, 2, 2);
    gfx.fillStyle(toColorNumber(PALETTE.paperWhite), 1);
    px(3, -8, 3, 2);
  } else {
    // Half-dark / half-light inverted pixel prism (yin-yang vibes).
    gfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    px(-7, -7, 14, 14);
    gfx.fillStyle(toColorNumber(PALETTE.paperWhite), 1);
    px(-6, -6, 12, 12);
    gfx.fillStyle(toColorNumber(PALETTE.voidBlack), 1);
    px(0, -6, 6, 12);
    px(-2, -5, 2, 4);
    px(-3, -4, 1, 2);
    gfx.fillStyle(toColorNumber(PALETTE.paperWhite), 1);
    px(0, 1, 2, 4);
    px(2, 2, 1, 2);
    // Tiny opposite dots.
    gfx.fillStyle(toColorNumber(PALETTE.voidBlack), 1);
    px(-3, 2, 2, 2);
    gfx.fillStyle(toColorNumber(PALETTE.paperWhite), 1);
    px(2, -4, 2, 2);
    // Subtle cyan/magenta edge glints.
    gfx.fillStyle(toColorNumber(PALETTE.crtMint), 1);
    px(-8, -2, 1, 4);
    gfx.fillStyle(toColorNumber(PALETTE.amberGold), 1);
    px(7, -2, 1, 4);
  }
}
