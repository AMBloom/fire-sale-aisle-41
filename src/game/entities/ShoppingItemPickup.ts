import type Phaser from 'phaser';
import { eventBus } from '../../state/eventBus.ts';
import { store } from '../../state/store.ts';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import type { ShoppingListItem } from '../data/types.ts';
import { GREYBOX_TEXTURES, gridToWorldCenter, type GridCoord, type WorldPoint } from '../world/types.ts';

const PICKUP_RADIUS_PX = 24;
const PICKUP_SCORE = 500;
const BASE_RING_RADIUS_PX = 13;

export interface ShoppingItemPickupOptions {
  readonly reducedMotion?: boolean;
}

/**
 * Collectible persistent shopping-list SKU pickup with golden pixel sparkle feedback.
 */
export class ShoppingItemPickup {
  private readonly coord: GridCoord;
  private readonly item: ShoppingListItem;
  private readonly reducedMotion: boolean;
  private readonly worldX: number;
  private readonly worldY: number;
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly sparkleGraphics: Phaser.GameObjects.Graphics;

  private sparklePhaseSec = 0;
  private collected = false;
  private visualsDestroyed = false;
  private destroyed = false;

  constructor(
    scene: Phaser.Scene,
    coord: GridCoord,
    item: ShoppingListItem,
    options?: ShoppingItemPickupOptions,
  ) {
    this.coord = { col: coord.col, row: coord.row };
    this.item = item;
    this.reducedMotion = options?.reducedMotion ?? false;

    const world = gridToWorldCenter(coord);
    this.worldX = Math.round(world.x);
    this.worldY = Math.round(world.y);

    this.sparkleGraphics = scene.add.graphics().setDepth(7);
    this.sprite = scene.add
      .sprite(this.worldX, this.worldY, GREYBOX_TEXTURES.shoppingItem)
      .setOrigin(0.5, 0.5)
      .setScale(1)
      .setDepth(7);

    this.drawSparkle(0);
  }

  /**
   * Pulses the golden sparkle ring and collects the item when the player enters pickup radius.
   * Returns `true` on the frame collected.
   */
  update(dtSec: number, playerPos: WorldPoint): boolean {
    if (this.destroyed || this.collected) {
      return false;
    }

    if (Number.isFinite(dtSec) && dtSec > 0) {
      this.sparklePhaseSec += dtSec;
    }

    const pulse = this.reducedMotion ? 0 : Math.sin(this.sparklePhaseSec * 5);
    this.drawSparkle(pulse);

    if (Math.hypot(playerPos.x - this.worldX, playerPos.y - this.worldY) <= PICKUP_RADIUS_PX) {
      this.collected = true;
      store.collectShoppingItem(this.item.id);
      store.addScore(PICKUP_SCORE);
      eventBus.emit('SHOPPING_ITEM_COLLECTED', {
        itemId: this.item.id,
        label: this.item.label,
        totalCollected: store.shoppingListCollectedIds.length,
      });
      eventBus.emit('FLOATING_QUIP', {
        x: this.worldX,
        y: this.worldY - 16,
        text: '+500 ' + this.item.shortLabel,
        accentHex: PALETTE.amberGold,
      });
      this.destroyVisuals();
      return true;
    }

    return false;
  }

  isCollected(): boolean {
    return this.collected;
  }

  getItem(): ShoppingListItem {
    return this.item;
  }

  getGridCoord(): GridCoord {
    return { col: this.coord.col, row: this.coord.row };
  }

  /**
   * Idempotently destroys the pickup sprite and sparkle graphics.
   */
  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.destroyVisuals();
  }

  private drawSparkle(pulse: number): void {
    if (this.visualsDestroyed) {
      return;
    }
    this.sparkleGraphics.clear();

    const radius = BASE_RING_RADIUS_PX + Math.round(pulse * 2);
    const ringAlpha = this.reducedMotion ? 0.65 : 0.45 + 0.25 * (pulse * 0.5 + 0.5);
    const gold = toColorNumber(PALETTE.amberGold);
    const core = toColorNumber(PALETTE.flameCore);

    this.sparkleGraphics.lineStyle(1, gold, ringAlpha);
    this.sparkleGraphics.strokeCircle(this.worldX, this.worldY, radius);

    const pipDist = radius + 2;
    this.sparkleGraphics.fillStyle(core, Math.min(1, ringAlpha + 0.2));
    this.sparkleGraphics.fillRect(this.worldX - pipDist, this.worldY - 1, 2, 2);
    this.sparkleGraphics.fillRect(this.worldX + pipDist - 1, this.worldY - 1, 2, 2);
    this.sparkleGraphics.fillRect(this.worldX - 1, this.worldY - pipDist, 2, 2);
    this.sparkleGraphics.fillRect(this.worldX - 1, this.worldY + pipDist - 1, 2, 2);
  }

  private destroyVisuals(): void {
    if (this.visualsDestroyed) {
      return;
    }
    this.visualsDestroyed = true;
    this.sparkleGraphics.clear();
    this.sparkleGraphics.destroy();
    this.sprite.setVisible(false);
    this.sprite.destroy();
  }
}
