import type Phaser from 'phaser';
import { eventBus, type CatCoat } from '../../state/eventBus.ts';
import { store } from '../../state/store.ts';
import type { Rng } from '../../util/Rng.ts';
import { ANIM_KEYS, CAT_COAT_ROW, CATS_SHEET_COLS, SPRITE_KEYS } from '../art/assetKeys.ts';
import type { MinimapCatPing } from '../data/types.ts';
import type { SolidTileLookup } from '../systems/cartPhysics.ts';
import {
  createCatAiState,
  stepCatAi,
  triggerCatPspspsLure,
  type CatAiState,
  type CatMode,
} from '../systems/catAi.ts';
import type { TrackCanvas } from '../world/TrackCanvas.ts';
import {
  GREYBOX_TEXTURES,
  gridToWorldCenter,
  worldToGrid,
  type GridCoord,
  type WorldPoint,
} from '../world/types.ts';

const PING_TOTAL_SEC = 3.0;
export const CAT_RESCUE_SCORE = 350;
const WALK_BOB_FREQ_RAD = 18;

const COAT_TEXTURES: Record<CatCoat, string> = {
  tuxedo: GREYBOX_TEXTURES.catTuxedo,
  tabby: GREYBOX_TEXTURES.catTabby,
  calico: GREYBOX_TEXTURES.catCalico,
  void: GREYBOX_TEXTURES.catVoid,
};

const CAT_WALK_ANIMS: Record<CatCoat, string> = {
  tuxedo: ANIM_KEYS.catWalkTuxedo,
  tabby: ANIM_KEYS.catWalkTabby,
  calico: ANIM_KEYS.catWalkCalico,
  void: ANIM_KEYS.catWalkVoid,
};

const CAT_LOAF_ANIMS: Record<CatCoat, string> = {
  tuxedo: ANIM_KEYS.catLoafTuxedo,
  tabby: ANIM_KEYS.catLoafTabby,
  calico: ANIM_KEYS.catLoafCalico,
  void: ANIM_KEYS.catLoafVoid,
};

export interface CanonicalStrayCat {
  readonly name: string;
  readonly coat: CatCoat;
}

/** Canonical stray cat trio spawned on every level (Melinda's UAT note, #135). */
export const CANONICAL_STRAY_CATS: readonly CanonicalStrayCat[] = [
  { name: 'Cee-Lo', coat: 'tabby' },
  { name: 'Andre', coat: 'calico' },
  { name: 'Tuxedo', coat: 'tuxedo' },
];

export interface StrayCatOptions {
  readonly catId: string;
  readonly name: string;
  readonly coat: CatCoat;
  readonly reducedMotion?: boolean;
}

/**
 * Stray cat entity combining pure `catAi` steering, `TrackCanvas` paw prints,
 * `PSPSPS_PULSE` lure + minimap ping tracking, animated coat spritesheet frames,
 * and rescue scoring.
 */
export class StrayCat {
  readonly name: string;
  private readonly scene: Phaser.Scene;
  private readonly catId: string;
  private readonly coat: CatCoat;
  private readonly reducedMotion: boolean;
  private readonly trackCanvas: TrackCanvas;
  private readonly rng: Rng;
  private readonly aiState: CatAiState;
  private readonly hasCatsSheet: boolean;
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
    this.scene = scene;
    this.catId = options.catId;
    this.name = options.name;
    this.coat = options.coat;
    this.reducedMotion = options.reducedMotion ?? false;
    this.trackCanvas = trackCanvas;
    this.rng = rng;

    const spawnWorld = gridToWorldCenter(spawn);
    this.aiState = createCatAiState(spawnWorld, rng);

    this.hasCatsSheet = scene.textures.exists(SPRITE_KEYS.catsSheet);
    const textureKey = this.hasCatsSheet ? SPRITE_KEYS.catsSheet : COAT_TEXTURES[this.coat];
    const baseFrame = CAT_COAT_ROW[this.coat] * CATS_SHEET_COLS;
    const initialFrame = this.hasCatsSheet
      ? this.aiState.mode === 'loaf'
        ? baseFrame + 2
        : baseFrame
      : undefined;

    this.sprite = scene.add
      .sprite(Math.round(spawnWorld.x), Math.round(spawnWorld.y), textureKey, initialFrame)
      .setOrigin(0.5, 0.5)
      .setScale(1)
      .setDepth(8);

    this.syncAnimation(this.aiState.mode, 0);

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
  update(
    dtSec: number,
    playerPos: WorldPoint,
    hasCatnipMagnet: boolean,
    isSolid: SolidTileLookup,
    decoyPoint: WorldPoint | null = null,
  ): boolean {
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
      decoyPoint,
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
      this.syncAnimation(res.mode, res.movedDistancePx);
    }

    if (res.rescuedNow) {
      this.pingRemainingSec = 0;
      const totalRescued = store.rescueCat();
      store.addScore(CAT_RESCUE_SCORE);
      eventBus.emit('CAT_RESCUED', {
        catId: this.catId,
        catName: this.name,
        coat: this.coat,
        totalRescued,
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

  private syncAnimation(mode: CatMode, movedDistancePx: number): void {
    if (!this.hasCatsSheet || this.spriteDestroyed) {
      return;
    }

    const baseFrame = CAT_COAT_ROW[this.coat] * CATS_SHEET_COLS;
    const loafFrame = baseFrame + 2;
    const isWalking = mode === 'wander' || mode === 'dash' || mode === 'lured' || movedDistancePx > 0.05;
    const isLoaf = mode === 'loaf' && !isWalking;

    if (this.reducedMotion) {
      this.sprite.stop();
      this.sprite.setFrame(isLoaf ? loafFrame : baseFrame);
      return;
    }

    const animKey = isLoaf ? CAT_LOAF_ANIMS[this.coat] : CAT_WALK_ANIMS[this.coat];
    if (this.scene.anims?.exists(animKey)) {
      this.sprite.play(animKey, true);
    } else {
      this.sprite.setFrame(isLoaf ? loafFrame : baseFrame);
    }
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
