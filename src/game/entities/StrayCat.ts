import type Phaser from 'phaser';
import { eventBus, type CatCoat } from '../../state/eventBus.ts';
import { store } from '../../state/store.ts';
import type { Rng } from '../../util/Rng.ts';
import { PALETTE } from '../art/palette.ts';
import type { MinimapCatPing } from '../data/types.ts';
import type { SolidTileLookup } from '../systems/cartPhysics.ts';
import { createCatAiState, stepCatAi, triggerCatPspspsLure, type CatAiState } from '../systems/catAi.ts';
import type { TrackCanvas } from '../world/TrackCanvas.ts';
import {
  GREYBOX_TEXTURES,
  gridToWorldCenter,
  worldToGrid,
  type GridCoord,
  type WorldPoint,
} from '../world/types.ts';

const PING_TOTAL_SEC = 3.0;
const CAT_RESCUE_SCORE = 350;
const WALK_BOB_FREQ_RAD = 18;

const COAT_TEXTURES: Record<CatCoat, string> = {
  tuxedo: GREYBOX_TEXTURES.catTuxedo,
  tabby: GREYBOX_TEXTURES.catTabby,
  calico: GREYBOX_TEXTURES.catCalico,
  void: GREYBOX_TEXTURES.catVoid,
};

export interface StrayCatOptions {
  readonly catId: string;
  readonly coat: CatCoat;
  readonly reducedMotion?: boolean;
}

/**
 * Stray cat entity combining pure `catAi` steering, `TrackCanvas` paw prints,
 * `PSPSPS_PULSE` lure + minimap ping tracking, and rescue scoring.
 */
export class StrayCat {
  private readonly catId: string;
  private readonly coat: CatCoat;
  private readonly reducedMotion: boolean;
  private readonly trackCanvas: TrackCanvas;
  private readonly rng: Rng;
  private readonly aiState: CatAiState;
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly unsubscribePspsps: () => void;

  private pingRemainingSec = 0;
  private walkBobPhaseSec = 0;
  private spriteDestroyed = false;
  private destroyed = false;

  constructor(
    scene: Phaser.Scene,
    spawn: GridCoord,
    trackCanvas: TrackCanvas,
    rng: Rng,
    options: StrayCatOptions,
  ) {
    this.catId = options.catId;
    this.coat = options.coat;
    this.reducedMotion = options.reducedMotion ?? false;
    this.trackCanvas = trackCanvas;
    this.rng = rng;

    const spawnWorld = gridToWorldCenter(spawn);
    this.aiState = createCatAiState(spawnWorld, rng);

    this.sprite = scene.add
      .sprite(Math.round(spawnWorld.x), Math.round(spawnWorld.y), COAT_TEXTURES[this.coat])
      .setOrigin(0.5, 0.5)
      .setScale(1)
      .setDepth(8);

    this.unsubscribePspsps = eventBus.on('PSPSPS_PULSE', (payload) => {
      if (this.destroyed || this.isRescued()) {
        return;
      }
      const lured = triggerCatPspspsLure(this.aiState, payload.x, payload.y, payload.radiusPx);
      if (lured) {
        this.pingRemainingSec = PING_TOTAL_SEC;
      }
    });
  }

  /**
   * Advances cat AI, stamps paw prints, updates sprite visuals, and handles rescue on contact.
   * Returns `true` on the frame the cat is rescued.
   */
  update(dtSec: number, playerPos: WorldPoint, hasCatnipMagnet: boolean, isSolid: SolidTileLookup): boolean {
    if (this.destroyed || this.isRescued()) {
      return false;
    }

    if (this.pingRemainingSec > 0 && Number.isFinite(dtSec) && dtSec > 0) {
      this.pingRemainingSec = Math.max(0, this.pingRemainingSec - dtSec);
    }

    const prevX = this.aiState.x;
    const res = stepCatAi(this.aiState, {
      dtSec,
      playerX: playerPos.x,
      playerY: playerPos.y,
      hasCatnipMagnet,
      isSolid,
      rng: this.rng,
    });

    if (res.shouldStampPaw) {
      this.trackCanvas.stampPawPrint(res.x, res.y, res.angleRad);
    }

    const dx = res.x - prevX;
    if (Math.abs(dx) > 0.05 && !this.spriteDestroyed) {
      this.sprite.setFlipX(dx < 0);
    }

    let bobOffsetY = 0;
    if (res.movedDistancePx > 0.05) {
      this.walkBobPhaseSec += Math.max(0, dtSec);
      if (!this.reducedMotion) {
        bobOffsetY = Math.sin(this.walkBobPhaseSec * WALK_BOB_FREQ_RAD) > 0 ? -1 : 0;
      }
    }

    if (!this.spriteDestroyed) {
      this.sprite.setPosition(Math.round(res.x), Math.round(res.y) + bobOffsetY);
    }

    if (res.rescuedNow) {
      this.pingRemainingSec = 0;
      const totalRescued = store.rescueCat();
      store.addScore(CAT_RESCUE_SCORE);
      eventBus.emit('CAT_RESCUED', {
        catId: this.catId,
        coat: this.coat,
        totalRescued,
      });
      eventBus.emit('FLOATING_QUIP', {
        x: Math.round(res.x),
        y: Math.round(res.y) - 16,
        text: '+350 CAT SAVED!',
        accentHex: PALETTE.crtMint,
      });
      this.destroySprite();
      return true;
    }

    return false;
  }

  isRescued(): boolean {
    return this.aiState.mode === 'rescued';
  }

  getWorldPos(): WorldPoint {
    return { x: this.aiState.x, y: this.aiState.y };
  }

  getGridCoord(): GridCoord {
    return worldToGrid({ x: this.aiState.x, y: this.aiState.y });
  }

  getMinimapPing(): MinimapCatPing | null {
    if (this.isRescued() || this.pingRemainingSec <= 0) {
      return null;
    }
    const coord = this.getGridCoord();
    const alpha = Math.max(0, Math.min(1, this.pingRemainingSec / PING_TOTAL_SEC));
    return {
      col: coord.col,
      row: coord.row,
      alpha,
    };
  }

  /**
   * Idempotently unsubscribes event listeners and destroys the cat sprite.
   */
  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.unsubscribePspsps();
    this.destroySprite();
  }

  private destroySprite(): void {
    if (this.spriteDestroyed) {
      return;
    }
    this.spriteDestroyed = true;
    this.sprite.setVisible(false);
    this.sprite.destroy();
  }
}
