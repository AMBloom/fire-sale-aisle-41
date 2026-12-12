import type Phaser from 'phaser';
import { eventBus } from '../../state/eventBus.ts';
import { SPRITE_KEYS, type CardinalDirection } from '../art/assetKeys.ts';
import { getForkliftFrameIndex } from '../art/forkliftFactory.ts';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import {
  createForkliftState,
  FORKLIFT_HALF_SIZE,
  stepForkliftAi,
  type ForkliftHeadlightZone,
  type ForkliftState,
} from '../systems/forkliftAi.ts';
import { worldToGrid, type ForkliftPatrolSpec, type GridCoord, type WorldPoint } from '../world/types.ts';

export interface ForkliftHazardOptions {
  readonly reducedMotion?: boolean;
}

const HEADLIGHT_NEAR_HALF_WIDTH_PX = 7;
const HEADLIGHT_FAR_HALF_WIDTH_PX = 22;
const HEADLIGHT_CORE_NEAR_HALF_WIDTH_PX = 4;
const HEADLIGHT_CORE_FAR_HALF_WIDTH_PX = 12;
const HEADLIGHT_OUTER_ALPHA = 0.12;
const HEADLIGHT_INNER_ALPHA = 0.22;
const BEACON_FLASH_HZ = 5;

function resolveCardinalDirection(dirX: number, dirY: number): CardinalDirection {
  if (Math.abs(dirX) >= Math.abs(dirY)) {
    return dirX >= 0 ? 'right' : 'left';
  }
  return dirY >= 0 ? 'down' : 'up';
}

/**
 * Autonomous warehouse forklift patrol hazard with 2-tile amber headlight warning cone,
 * proximity beep telemetry, and flashing hazard beacon.
 */
export class ForkliftHazard {
  private readonly state: ForkliftState;
  private readonly reducedMotion: boolean;
  private readonly headlightGraphics: Phaser.GameObjects.Graphics;
  private readonly sprite: Phaser.GameObjects.Sprite | null;
  private readonly fallbackRect: Phaser.GameObjects.Rectangle | null;

  private destroyed = false;

  constructor(scene: Phaser.Scene, spec: ForkliftPatrolSpec, options?: ForkliftHazardOptions) {
    this.state = createForkliftState(spec);
    this.reducedMotion = options?.reducedMotion ?? false;

    const roundX = Math.round(this.state.x);
    const roundY = Math.round(this.state.y);
    const initialDir = resolveCardinalDirection(this.state.dirX, this.state.dirY);
    const initialFrame = getForkliftFrameIndex(initialDir, 0);

    this.headlightGraphics = scene.add.graphics().setDepth(5);

    if (scene.textures.exists(SPRITE_KEYS.forkliftAtlas)) {
      this.sprite = scene.add
        .sprite(roundX, roundY, SPRITE_KEYS.forkliftAtlas, initialFrame)
        .setOrigin(0.5, 0.5)
        .setScale(1)
        .setDepth(10);
      this.fallbackRect = null;
    } else {
      const size = FORKLIFT_HALF_SIZE * 2;
      this.sprite = null;
      this.fallbackRect = scene.add
        .rectangle(roundX, roundY, size, size, toColorNumber(PALETTE.amberGold))
        .setStrokeStyle(1, toColorNumber(PALETTE.outline))
        .setDepth(10);
    }

    const initialStep = stepForkliftAi(this.state, 0, {
      x: this.state.x + 1000,
      y: this.state.y + 1000,
    });
    this.drawHeadlightCone(initialStep.headlightZone);
  }

  /**
   * Advances forklift patrol AI, emits proximity beep audio events, updates sprite frame &
   * headlight cone, and returns whether the forklift collided with the player.
   */
  update(dtSec: number, playerPos: WorldPoint): { readonly hitPlayer: boolean } {
    if (this.destroyed) {
      return { hitPlayer: false };
    }

    const result = stepForkliftAi(this.state, dtSec, playerPos);

    if (result.shouldBeep) {
      eventBus.emit('FORKLIFT_BEEP', { forkliftId: this.state.id });
    }

    const roundX = Math.round(result.x);
    const roundY = Math.round(result.y);
    const dir = resolveCardinalDirection(result.dirX, result.dirY);
    const beaconPhase: 0 | 1 = this.reducedMotion
      ? 0
      : Math.floor(this.state.elapsedSec * BEACON_FLASH_HZ) % 2 === 1
        ? 1
        : 0;

    if (this.sprite) {
      this.sprite.setPosition(roundX, roundY);
      this.sprite.setFrame(getForkliftFrameIndex(dir, beaconPhase));
    }
    if (this.fallbackRect) {
      this.fallbackRect.setPosition(roundX, roundY);
      const fallbackColor = beaconPhase === 1 ? PALETTE.flameGold : PALETTE.amberGold;
      this.fallbackRect.setFillStyle(toColorNumber(fallbackColor));
    }

    this.drawHeadlightCone(result.headlightZone);

    return { hitPlayer: result.hitPlayer };
  }

  /**
   * Returns the current tile coordinate occupied by the forklift center.
   */
  getGridCoord(): GridCoord {
    return worldToGrid({ x: this.state.x, y: this.state.y });
  }

  /**
   * Returns the current world-space center of the forklift.
   */
  getWorldPos(): WorldPoint {
    return { x: this.state.x, y: this.state.y };
  }

  /**
   * Idempotently destroys the headlight graphics and forklift visual object.
   */
  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;

    this.headlightGraphics.clear();
    this.headlightGraphics.destroy();

    if (this.sprite) {
      this.sprite.setVisible(false);
      this.sprite.destroy();
    }
    if (this.fallbackRect) {
      this.fallbackRect.setVisible(false);
      this.fallbackRect.destroy();
    }
  }

  private drawHeadlightCone(zone: ForkliftHeadlightZone): void {
    if (this.destroyed) {
      return;
    }

    this.headlightGraphics.clear();

    const perpX = -zone.dirY;
    const perpY = zone.dirX;

    this.fillConeQuad(
      zone.originX,
      zone.originY,
      zone.endX,
      zone.endY,
      perpX,
      perpY,
      HEADLIGHT_NEAR_HALF_WIDTH_PX,
      HEADLIGHT_FAR_HALF_WIDTH_PX,
      toColorNumber(PALETTE.amberGold),
      HEADLIGHT_OUTER_ALPHA,
    );

    const coreEndX = zone.originX + (zone.endX - zone.originX) * 0.78;
    const coreEndY = zone.originY + (zone.endY - zone.originY) * 0.78;

    this.fillConeQuad(
      zone.originX,
      zone.originY,
      coreEndX,
      coreEndY,
      perpX,
      perpY,
      HEADLIGHT_CORE_NEAR_HALF_WIDTH_PX,
      HEADLIGHT_CORE_FAR_HALF_WIDTH_PX,
      toColorNumber(PALETTE.flameGold),
      HEADLIGHT_INNER_ALPHA,
    );
  }

  private fillConeQuad(
    originX: number,
    originY: number,
    endX: number,
    endY: number,
    perpX: number,
    perpY: number,
    nearHalfW: number,
    farHalfW: number,
    color: number,
    alpha: number,
  ): void {
    this.headlightGraphics.fillStyle(color, alpha);
    this.headlightGraphics.beginPath();
    this.headlightGraphics.moveTo(originX + perpX * nearHalfW, originY + perpY * nearHalfW);
    this.headlightGraphics.lineTo(originX - perpX * nearHalfW, originY - perpY * nearHalfW);
    this.headlightGraphics.lineTo(endX - perpX * farHalfW, endY - perpY * farHalfW);
    this.headlightGraphics.lineTo(endX + perpX * farHalfW, endY + perpY * farHalfW);
    this.headlightGraphics.closePath();
    this.headlightGraphics.fillPath();
  }
}
