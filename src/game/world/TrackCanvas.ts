import Phaser from 'phaser';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import { GREYBOX_TEXTURES, TILE_SIZE } from './types.ts';

const MIN_STAMP_DISTANCE_PX = 4;
const WHEEL_HALF_TRACK_PX = 7;

/**
 * Persistent world-space RenderTexture canvas for shopping cart wheel grooves
 * and stray cat paw prints. Flushes buffered Phaser 4 draw commands via
 * `render()` without `preserve(true)` so marks accumulate cleanly on GPU.
 */
export class TrackCanvas {
  private readonly rt: Phaser.GameObjects.RenderTexture;
  private hasLastStamp = false;
  private lastStampX = 0;
  private lastStampY = 0;
  private destroyed = false;

  constructor(scene: Phaser.Scene, cols: number, rows: number, depth = 1) {
    const rt = scene.add.renderTexture(0, 0, cols * TILE_SIZE, rows * TILE_SIZE);
    rt.setOrigin(0, 0);
    rt.setDepth(depth);
    this.rt = rt;
  }

  get renderTexture(): Phaser.GameObjects.RenderTexture {
    return this.rt;
  }

  /**
   * Stamps dual parallel cart wheel marks at ±7px perpendicular to travel
   * once cumulative displacement from the last stamp reaches >= 4 px.
   */
  stampCartGroove(prevX: number, prevY: number, x: number, y: number, isDrifting: boolean): void {
    if (this.destroyed) {
      return;
    }

    if (!this.hasLastStamp) {
      this.lastStampX = prevX;
      this.lastStampY = prevY;
      this.hasLastStamp = true;
    }

    const dx = x - this.lastStampX;
    const dy = y - this.lastStampY;
    if (dx === 0 && dy === 0) {
      return;
    }

    const dist = Math.hypot(dx, dy);
    if (dist < MIN_STAMP_DISTANCE_PX) {
      return;
    }

    const nx = dx / dist;
    const ny = dy / dist;
    const perpX = -ny;
    const perpY = nx;
    const angle = Phaser.Math.RadToDeg(Math.atan2(ny, nx));

    const scale = isDrifting ? 2 : 1;
    const tint = toColorNumber(isDrifting ? PALETTE.outline : PALETTE.concreteCrease);
    const alpha = isDrifting ? 0.42 : 0.24;

    this.rt.stamp(
      GREYBOX_TEXTURES.trackWheel,
      undefined,
      x + perpX * WHEEL_HALF_TRACK_PX,
      y + perpY * WHEEL_HALF_TRACK_PX,
      { angle, scale, alpha, tint },
    );
    this.rt.stamp(
      GREYBOX_TEXTURES.trackWheel,
      undefined,
      x - perpX * WHEEL_HALF_TRACK_PX,
      y - perpY * WHEEL_HALF_TRACK_PX,
      { angle, scale, alpha, tint },
    );
    this.rt.render();

    this.lastStampX = x;
    this.lastStampY = y;
  }

  /**
   * Stamps a single stray cat paw print oriented along `angle` (radians).
   */
  stampPawPrint(x: number, y: number, angle: number): void {
    if (this.destroyed) {
      return;
    }

    this.rt.stamp(GREYBOX_TEXTURES.trackPaw, undefined, x, y, {
      angle: Phaser.Math.RadToDeg(angle),
      scale: 1,
      alpha: 0.35,
      tint: toColorNumber(PALETTE.concreteShadow),
    });
    this.rt.render();
  }

  /**
   * Clears all accumulated wheel grooves and paw prints and resets stamp tracking.
   */
  clear(): void {
    if (this.destroyed) {
      return;
    }

    this.rt.clear();
    this.rt.render();
    this.hasLastStamp = false;
  }

  /**
   * Idempotently destroys the underlying Phaser RenderTexture.
   */
  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.rt.destroy();
  }
}
