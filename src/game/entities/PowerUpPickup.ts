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
 *
 * The icons are placeholder pixel art drawn with Graphics; Andrew owns the final pickup art.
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

/** Placeholder pixel icon for a power-up, centred on (x, y). Also used for the dropped decoy. */
export function drawPowerUpIcon(gfx: Phaser.GameObjects.Graphics, id: PowerUpId, x: number, y: number): void {
  const px = (dx: number, dy: number, w: number, h: number): void => {
    gfx.fillRect(x + dx, y + dy, w, h);
  };

  if (id === 'rotisserie_decoy') {
    // Drumstick: outline, golden-brown meat, white bone knob.
    gfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    px(-6, -5, 10, 9);
    px(3, 1, 5, 5);
    gfx.fillStyle(toColorNumber(PALETTE.cardboardWarm), 1);
    px(-5, -4, 8, 7);
    gfx.fillStyle(toColorNumber(PALETTE.amberGold), 1);
    px(-4, -3, 3, 2);
    gfx.fillStyle(toColorNumber(PALETTE.paperWhite), 1);
    px(4, 2, 3, 3);
  } else {
    // Spray can: outline, mint body, white nozzle and label stripe.
    gfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    px(-4, -6, 8, 13);
    px(-2, -8, 4, 3);
    gfx.fillStyle(toColorNumber(PALETTE.crtMint), 1);
    px(-3, -5, 6, 11);
    gfx.fillStyle(toColorNumber(PALETTE.paperWhite), 1);
    px(-1, -7, 2, 2);
    px(-3, -1, 6, 2);
  }
}
