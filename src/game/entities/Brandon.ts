import Phaser from 'phaser';
import { eventBus } from '../../state/eventBus.ts';
import { store } from '../../state/store.ts';
import {
  ANIM_KEYS,
  BRANDON_FRAMES,
  getCartFrameIndex,
  SPRITE_KEYS,
  VFX_STATUS_ICON_FRAME,
  type CardinalDirection,
  type FrameRange,
} from '../art/assetKeys.ts';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import type { ComputedCartModifiers } from '../data/types.ts';
import {
  createCartPhysicsState,
  getPlayerActionSnapshot,
  PSPSPS_RADIUS_PX,
  resetCartPhysicsState,
  stepCartPhysics,
  type CartInput,
  type CartPhysicsModifiers,
  type CartPhysicsState,
  type CartStepResult,
  type SolidTileLookup,
} from '../systems/cartPhysics.ts';
import {
  GREYBOX_TEXTURES,
  gridToWorldCenter,
  worldToGrid,
  type GridCoord,
  type CartActionSnapshot,
  type WorldPoint,
} from '../world/types.ts';

const MONO_FONT = '"Courier New", Courier, monospace';
const PSPSPS_RING_START_PX = 12;
const PSPSPS_RING_DURATION_SEC = 0.45;
const IDLE_SPECIAL_DELAY_SEC = 3.0;
const MOVE_ANIM_SPEED_THRESHOLD_PX_SEC = 12;

const CART_ANCHOR_BY_DIR: Record<
  CardinalDirection,
  { readonly dx: number; readonly dy: number; readonly depth: number }
> = {
  down: { dx: 0, dy: 16, depth: 11 },
  up: { dx: 0, dy: -18, depth: 9 },
  left: { dx: -18, dy: -2, depth: 11 },
  right: { dx: 18, dy: -2, depth: 11 },
};

const IDLE_ANIM_BY_DIR: Record<CardinalDirection, string> = {
  down: ANIM_KEYS.brandonIdleDown,
  up: ANIM_KEYS.brandonIdleUp,
  left: ANIM_KEYS.brandonIdleLeft,
  right: ANIM_KEYS.brandonIdleRight,
};

const PUSH_ANIM_BY_DIR: Record<CardinalDirection, string> = {
  down: ANIM_KEYS.brandonPushDown,
  up: ANIM_KEYS.brandonPushUp,
  left: ANIM_KEYS.brandonPushLeft,
  right: ANIM_KEYS.brandonPushRight,
};

const DRIFT_ANIM_BY_DIR: Record<CardinalDirection, string> = {
  down: ANIM_KEYS.brandonDriftDown,
  up: ANIM_KEYS.brandonDriftUp,
  left: ANIM_KEYS.brandonDriftLeft,
  right: ANIM_KEYS.brandonDriftRight,
};

const IDLE_FRAME_BY_DIR: Record<CardinalDirection, FrameRange> = {
  down: BRANDON_FRAMES.idleDown,
  up: BRANDON_FRAMES.idleUp,
  left: BRANDON_FRAMES.idleLeft,
  right: BRANDON_FRAMES.idleRight,
};

const PUSH_FRAME_BY_DIR: Record<CardinalDirection, FrameRange> = {
  down: BRANDON_FRAMES.pushDown,
  up: BRANDON_FRAMES.pushUp,
  left: BRANDON_FRAMES.pushLeft,
  right: BRANDON_FRAMES.pushRight,
};

const DRIFT_FRAME_BY_DIR: Record<CardinalDirection, FrameRange> = {
  down: BRANDON_FRAMES.driftDown,
  up: BRANDON_FRAMES.driftUp,
  left: BRANDON_FRAMES.driftLeft,
  right: BRANDON_FRAMES.driftRight,
};

function resolveCardinalFacing(facingX: number, facingY: number): CardinalDirection {
  if (Math.abs(facingX) > Math.abs(facingY)) {
    return facingX < 0 ? 'left' : 'right';
  }
  return facingY < 0 ? 'up' : 'down';
}

export interface BrandonOptions {
  readonly reducedMotion?: boolean;
}

export interface BrandonStepStatus {
  readonly modifiers?: ComputedCartModifiers;
  readonly catsRescued?: number;
  readonly hasSampleComa?: boolean;
  readonly beatPulse?: boolean | number;
  readonly onIce?: boolean;
}

interface BrandonKeys {
  readonly left: Phaser.Input.Keyboard.Key;
  readonly right: Phaser.Input.Keyboard.Key;
  readonly up: Phaser.Input.Keyboard.Key;
  readonly down: Phaser.Input.Keyboard.Key;
  readonly w: Phaser.Input.Keyboard.Key;
  readonly a: Phaser.Input.Keyboard.Key;
  readonly s: Phaser.Input.Keyboard.Key;
  readonly d: Phaser.Input.Keyboard.Key;
  readonly space: Phaser.Input.Keyboard.Key;
  readonly z: Phaser.Input.Keyboard.Key;
  readonly e: Phaser.Input.Keyboard.Key;
  readonly shift: Phaser.Input.Keyboard.Key;
  readonly x: Phaser.Input.Keyboard.Key;
  readonly f: Phaser.Input.Keyboard.Key;
}

type BrandonOverrideState = 'none' | 'toasted' | 'victory';

/**
 * Playable Brandon + Shopping Cart entity wrapping pure `cartPhysics`
 * with edge-detected keyboard controls, directional cart sprite anchoring,
 * animated sprite state machine, Drift sparks, and status VFX icons.
 */
export class Brandon {
  private readonly scene: Phaser.Scene;
  private readonly reducedMotion: boolean;
  private readonly physics: CartPhysicsState;
  private readonly hasBrandonAtlas: boolean;
  private readonly hasCartAtlas: boolean;
  private readonly brandonSprite: Phaser.GameObjects.Sprite;
  private readonly cartSprite: Phaser.GameObjects.Sprite;
  private readonly driftSparkSprite: Phaser.GameObjects.Sprite | null;
  private readonly dizzyStarSprites: readonly [Phaser.GameObjects.Sprite, Phaser.GameObjects.Sprite] | null;
  private readonly aloeGlintSprite: Phaser.GameObjects.Sprite | null;
  private readonly espressoSparkSprite: Phaser.GameObjects.Sprite | null;
  private readonly comaZzzSprite: Phaser.GameObjects.Sprite | null;
  private readonly pspspsGraphics: Phaser.GameObjects.Graphics;
  private readonly sparkGraphics: Phaser.GameObjects.Graphics;
  private readonly basketCatsGraphics: Phaser.GameObjects.Graphics;
  private readonly statusGraphics: Phaser.GameObjects.Graphics;
  private readonly comaZzzText: Phaser.GameObjects.Text;
  private readonly pspspsLabel: Phaser.GameObjects.Text;
  private readonly keys: BrandonKeys | null;

  private prevDriftDown: boolean;
  private prevPspspsDown: boolean;
  private prevSlotDown: boolean;
  private suppressActionPressThisTick = false;
  private pendingDriftPress = false;
  private pendingPspspsPress = false;
  private pendingSlotPress = false;
  private readonly onSlotKeyDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!event?.repeat && !store.isEffectivelyPaused && !this.suppressActionPressThisTick) {
      this.pendingSlotPress = true;
    }
  };
  private readonly onDriftKeyDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!event?.repeat && !store.isEffectivelyPaused && !this.suppressActionPressThisTick) {
      this.pendingDriftPress = true;
    }
  };
  private readonly onPspspsKeyDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!event?.repeat && !store.isEffectivelyPaused && !this.suppressActionPressThisTick) {
      this.pendingPspspsPress = true;
    }
  };
  private driftCount = 0;
  private pspspsCount = 0;
  private pspspsPulseActive = false;
  private pspspsPulseElapsedSec = 0;
  private pspspsOriginX = 0;
  private pspspsOriginY = 0;
  private sparkPhaseSec = 0;
  private statusAnimPhaseSec = 0;
  private idleElapsedSec = 0;
  private overrideState: BrandonOverrideState = 'none';
  private destroyed = false;

  constructor(scene: Phaser.Scene, spawn: GridCoord, options?: BrandonOptions) {
    this.scene = scene;
    this.reducedMotion = options?.reducedMotion ?? false;

    const world = gridToWorldCenter(spawn);
    const startX = Math.round(world.x);
    const startY = Math.round(world.y);

    this.physics = createCartPhysicsState(world);

    this.pspspsGraphics = scene.add.graphics().setDepth(9);
    this.sparkGraphics = scene.add.graphics().setDepth(9);

    const hasBrandonFinal = scene.textures.exists(SPRITE_KEYS.brandonFinal);
    const hasBrandonSheet = scene.textures.exists(SPRITE_KEYS.brandonAtlas);
    this.hasBrandonAtlas = hasBrandonFinal || hasBrandonSheet;
    const brandonKey = hasBrandonFinal
      ? SPRITE_KEYS.brandonFinal
      : hasBrandonSheet
        ? SPRITE_KEYS.brandonAtlas
        : GREYBOX_TEXTURES.brandon;

    this.brandonSprite = scene.add
      .sprite(startX, startY, brandonKey, this.hasBrandonAtlas ? BRANDON_FRAMES.idleDown.start : undefined)
      .setOrigin(0.5, 0.72)
      .setScale(1)
      .setDepth(10);

    this.hasCartAtlas = scene.textures.exists(SPRITE_KEYS.cartAtlas);
    const cartKey = this.hasCartAtlas ? SPRITE_KEYS.cartAtlas : GREYBOX_TEXTURES.cart;
    this.cartSprite = scene.add
      .sprite(startX, startY, cartKey, this.hasCartAtlas ? getCartFrameIndex('down', 0, 0) : undefined)
      .setOrigin(0.5, 0.5)
      .setScale(1)
      .setDepth(11);

    this.driftSparkSprite = scene.textures.exists(SPRITE_KEYS.vfxDriftSpark)
      ? scene.add
          .sprite(startX, startY, SPRITE_KEYS.vfxDriftSpark, 0)
          .setOrigin(0.5, 0.5)
          .setScale(1)
          .setDepth(8)
          .setVisible(false)
      : null;

    if (scene.textures.exists(SPRITE_KEYS.vfxStatusIcons)) {
      const starA = scene.add
        .sprite(startX, startY - 28, SPRITE_KEYS.vfxStatusIcons, VFX_STATUS_ICON_FRAME.dizzyStarA)
        .setOrigin(0.5)
        .setScale(1)
        .setDepth(13)
        .setVisible(false);
      const starB = scene.add
        .sprite(startX, startY - 28, SPRITE_KEYS.vfxStatusIcons, VFX_STATUS_ICON_FRAME.dizzyStarB)
        .setOrigin(0.5)
        .setScale(1)
        .setDepth(13)
        .setVisible(false);
      this.dizzyStarSprites = [starA, starB];
      this.aloeGlintSprite = scene.add
        .sprite(startX, startY - 12, SPRITE_KEYS.vfxStatusIcons, VFX_STATUS_ICON_FRAME.aloeGlintA)
        .setOrigin(0.5)
        .setScale(1)
        .setDepth(13)
        .setVisible(false);
      this.espressoSparkSprite = scene.add
        .sprite(startX, startY - 22, SPRITE_KEYS.vfxStatusIcons, VFX_STATUS_ICON_FRAME.espressoSpark)
        .setOrigin(0.5)
        .setScale(1)
        .setDepth(13)
        .setVisible(false);
      this.comaZzzSprite = scene.add
        .sprite(startX, startY - 30, SPRITE_KEYS.vfxStatusIcons, VFX_STATUS_ICON_FRAME.comaZzz)
        .setOrigin(0.5)
        .setScale(1)
        .setDepth(13)
        .setVisible(false);
    } else {
      this.dizzyStarSprites = null;
      this.aloeGlintSprite = null;
      this.espressoSparkSprite = null;
      this.comaZzzSprite = null;
    }

    this.basketCatsGraphics = scene.add.graphics().setDepth(12);
    this.statusGraphics = scene.add.graphics().setDepth(12);

    this.comaZzzText = scene.add
      .text(startX, startY - 34, 'Zzz', {
        fontFamily: MONO_FONT,
        fontSize: '10px',
        fontStyle: 'bold',
        color: PALETTE.steelLight,
        stroke: PALETTE.outline,
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setVisible(false)
      .setDepth(13);

    this.pspspsLabel = scene.add
      .text(startX, startY - 28, 'pspsps...', {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        fontStyle: 'bold',
        color: PALETTE.crtMint,
        stroke: PALETTE.outline,
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setVisible(false)
      .setDepth(12);

    this.keys = this.bindKeys(scene);
    this.prevDriftDown = this.isDriftKeyDown();
    this.prevPspspsDown = this.isPspspsKeyDown();
    this.prevSlotDown = this.isSlotKeyDown();
    this.attachActionListeners();

    this.syncVisuals(false, store.catsRescued, undefined);
    this.applyBrandonAnim(ANIM_KEYS.brandonIdleDown, BRANDON_FRAMES.idleDown.start);
  }

  /**
   * Advances physics, emits gameplay events, updates telemetry, and syncs pixel-locked visuals.
   */
  update(dtSec: number, isSolid: SolidTileLookup, status?: BrandonStepStatus): CartStepResult {
    if (this.destroyed) {
      return {
        prevX: this.physics.x,
        prevY: this.physics.y,
        x: this.physics.x,
        y: this.physics.y,
        movedDistancePx: 0,
        driftedFeetDelta: 0,
        isDrifting: false,
        triggeredDrift: false,
        triggeredPspsps: false,
        pspspsRadiusPx: PSPSPS_RADIUS_PX,
        blockedX: 0,
        blockedY: 0,
      };
    }

    const driftDown = this.isDriftKeyDown();
    const pspspsDown = this.isPspspsKeyDown();
    const slotDown = this.isSlotKeyDown();

    let driftJustPressed: boolean;
    let pspspsJustPressed: boolean;
    if (this.suppressActionPressThisTick) {
      this.suppressActionPressThisTick = false;
      this.pendingDriftPress = false;
      this.pendingPspspsPress = false;
      this.pendingSlotPress = false;
      driftJustPressed = false;
      pspspsJustPressed = false;
    } else {
      driftJustPressed = this.pendingDriftPress || (driftDown && !this.prevDriftDown);
      pspspsJustPressed = this.pendingPspspsPress || (pspspsDown && !this.prevPspspsDown);
      if (slotDown && !this.prevSlotDown) {
        this.pendingSlotPress = true;
      }
      this.pendingDriftPress = false;
      this.pendingPspspsPress = false;
    }
    this.prevDriftDown = driftDown;
    this.prevPspspsDown = pspspsDown;
    this.prevSlotDown = slotDown;

    const { moveX, moveY } = this.readMoveInput();
    const input: CartInput = {
      moveX,
      moveY,
      driftJustPressed,
      pspspsJustPressed,
    };

    const modifiers = status?.modifiers;
    const onIce = status?.onIce;
    const physModifiers: CartPhysicsModifiers | undefined =
      modifiers || onIce !== undefined
        ? {
            speedMultiplier: modifiers?.speedMultiplier,
            invertInput: modifiers?.invertInput,
            lateralPullX: modifiers?.lateralPullX,
            onIce,
          }
        : undefined;

    const result = stepCartPhysics(this.physics, input, dtSec, isSolid, physModifiers);

    if (result.triggeredDrift) {
      this.driftCount += 1;
      store.removeSampleModifier('sample_coma');
      eventBus.emit('CART_DRIFT', {
        x: result.x,
        y: result.y,
        dirX: this.physics.driftDirX,
        dirY: this.physics.driftDirY,
      });
    }

    if (result.driftedFeetDelta > 0) {
      store.addFootageDrifted(result.driftedFeetDelta);
    }

    if (result.triggeredPspsps) {
      this.pspspsCount += 1;
      this.pspspsPulseActive = true;
      this.pspspsPulseElapsedSec = 0;
      this.pspspsOriginX = Math.round(result.x);
      this.pspspsOriginY = Math.round(result.y);
      eventBus.emit('PSPSPS_PULSE', {
        x: result.x,
        y: result.y,
        radiusPx: result.pspspsRadiusPx,
      });
    }

    const validDt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;
    this.statusAnimPhaseSec += validDt;

    if (
      this.overrideState !== 'none' ||
      moveX !== 0 ||
      moveY !== 0 ||
      result.isDrifting ||
      result.triggeredDrift ||
      result.triggeredPspsps
    ) {
      this.idleElapsedSec = 0;
    } else {
      this.idleElapsedSec += validDt;
    }

    const catsRescued = status?.catsRescued ?? store.catsRescued;
    const hasCaffeineJitter = modifiers?.hasCaffeineJitter ?? false;
    this.syncVisuals(hasCaffeineJitter, catsRescued, status?.beatPulse);
    this.updateBrandonAnimation(moveX, moveY, result.isDrifting);

    if (this.hasCartAtlas) {
      this.basketCatsGraphics.clear();
    } else {
      this.updateBasketCats(catsRescued);
    }

    this.updateStatusOverlays(modifiers, status?.hasSampleComa ?? false);
    this.updatePspspsVisual(dtSec);
    this.updateDriftSparks(dtSec, result.isDrifting);

    return result;
  }

  /**
   * Triggers Brandon's toasted-by-fire override animation until `reset()` is called.
   */
  playToasted(): void {
    this.overrideState = 'toasted';
    this.idleElapsedSec = 0;
    if (!this.destroyed) {
      this.applyBrandonAnim(ANIM_KEYS.brandonToasted, BRANDON_FRAMES.toasted.start);
    }
  }

  /**
   * Triggers Brandon's Mega-41 Birthday Cake victory override animation until `reset()` is called.
   */
  playVictoryCake(): void {
    this.overrideState = 'victory';
    this.idleElapsedSec = 0;
    if (!this.destroyed) {
      this.applyBrandonAnim(ANIM_KEYS.brandonVictory, BRANDON_FRAMES.victoryCake.start);
    }
  }

  /**
   * Clears buffered action key edges so dismissing a modal never fires an accidental Drift/Pspsps.
   */
  clearPendingInputs(): void {
    this.suppressActionPressThisTick = true;
    this.pendingDriftPress = false;
    this.pendingPspspsPress = false;
    this.pendingSlotPress = false;
    this.prevDriftDown = this.isDriftKeyDown();
    this.prevPspspsDown = this.isPspspsKeyDown();
    this.prevSlotDown = this.isSlotKeyDown();
  }

  getWorldPos(): WorldPoint {
    return { x: this.physics.x, y: this.physics.y };
  }

  getGridCoord(): GridCoord {
    return worldToGrid({ x: this.physics.x, y: this.physics.y });
  }

  getFacing(): WorldPoint {
    return { x: this.physics.facingX, y: this.physics.facingY };
  }

  /** Test bridge only: puts the cart at `point` at rest, as if it had driven there. */
  debugPlaceAt(point: WorldPoint): void {
    this.physics.x = point.x;
    this.physics.y = point.y;
    this.physics.vx = 0;
    this.physics.vy = 0;
  }

  /** True once per E / F press (#77, #110); the scene decides whether the slot can fire. */
  consumeSlotPress(): boolean {
    if (this.suppressActionPressThisTick) {
      this.pendingSlotPress = false;
      return false;
    }
    const pressed = this.pendingSlotPress;
    this.pendingSlotPress = false;
    return pressed;
  }

  getActionSnapshot(): CartActionSnapshot {
    return getPlayerActionSnapshot(this.physics);
  }

  getTelemetryCounts(): { driftCount: number; pspspsCount: number } {
    return {
      driftCount: this.driftCount,
      pspspsCount: this.pspspsCount,
    };
  }

  /**
   * Resets Brandon and his cart to `spawn`, preserving edge-detection guards against held keys.
   */
  reset(spawn: GridCoord): void {
    const world = gridToWorldCenter(spawn);
    resetCartPhysicsState(this.physics, world);

    this.prevDriftDown = this.isDriftKeyDown();
    this.prevPspspsDown = this.isPspspsKeyDown();
    this.prevSlotDown = this.isSlotKeyDown();
    this.suppressActionPressThisTick = false;
    this.pendingDriftPress = false;
    this.pendingPspspsPress = false;
    this.pendingSlotPress = false;
    this.driftCount = 0;
    this.pspspsCount = 0;
    this.pspspsPulseActive = false;
    this.pspspsPulseElapsedSec = 0;
    this.sparkPhaseSec = 0;
    this.statusAnimPhaseSec = 0;
    this.idleElapsedSec = 0;
    this.overrideState = 'none';

    if (!this.destroyed) {
      this.pspspsGraphics.clear();
      this.sparkGraphics.clear();
      this.basketCatsGraphics.clear();
      this.statusGraphics.clear();
      this.comaZzzText.setVisible(false);
      this.pspspsLabel.setVisible(false);
      this.driftSparkSprite?.setVisible(false);
      this.dizzyStarSprites?.[0].setVisible(false);
      this.dizzyStarSprites?.[1].setVisible(false);
      this.aloeGlintSprite?.setVisible(false);
      this.espressoSparkSprite?.setVisible(false);
      this.comaZzzSprite?.setVisible(false);
      this.syncVisuals(false, store.catsRescued, undefined);
      this.applyBrandonAnim(ANIM_KEYS.brandonIdleDown, BRANDON_FRAMES.idleDown.start);
    }
  }

  /**
   * Idempotently destroys all sprites, graphics, text, and keyboard bindings.
   */
  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;

    const keyboard = this.scene.input?.keyboard ?? null;
    if (this.keys) {
      this.keys.shift.off('down', this.onDriftKeyDown);
      this.keys.z.off('down', this.onDriftKeyDown);
      this.keys.space.off('down', this.onPspspsKeyDown);
      this.keys.x.off('down', this.onPspspsKeyDown);
      this.keys.e.off('down', this.onSlotKeyDown);
      this.keys.f.off('down', this.onSlotKeyDown);
    }
    if (keyboard && this.keys) {
      for (const key of Object.values(this.keys) as Phaser.Input.Keyboard.Key[]) {
        keyboard.removeKey(key, false);
      }
    }

    this.brandonSprite.destroy();
    this.cartSprite.destroy();
    this.driftSparkSprite?.destroy();
    this.dizzyStarSprites?.[0].destroy();
    this.dizzyStarSprites?.[1].destroy();
    this.aloeGlintSprite?.destroy();
    this.espressoSparkSprite?.destroy();
    this.comaZzzSprite?.destroy();
    this.pspspsGraphics.destroy();
    this.sparkGraphics.destroy();
    this.basketCatsGraphics.destroy();
    this.statusGraphics.destroy();
    this.comaZzzText.destroy();
    this.pspspsLabel.destroy();
  }

  private bindKeys(scene: Phaser.Scene): BrandonKeys | null {
    const keyboard = scene.input?.keyboard ?? null;
    if (!keyboard) {
      return null;
    }
    const { KeyCodes } = Phaser.Input.Keyboard;
    return {
      left: keyboard.addKey(KeyCodes.LEFT),
      right: keyboard.addKey(KeyCodes.RIGHT),
      up: keyboard.addKey(KeyCodes.UP),
      down: keyboard.addKey(KeyCodes.DOWN),
      w: keyboard.addKey(KeyCodes.W),
      a: keyboard.addKey(KeyCodes.A),
      s: keyboard.addKey(KeyCodes.S),
      d: keyboard.addKey(KeyCodes.D),
      space: keyboard.addKey(KeyCodes.SPACE),
      z: keyboard.addKey(KeyCodes.Z),
      e: keyboard.addKey(KeyCodes.E),
      shift: keyboard.addKey(KeyCodes.SHIFT),
      x: keyboard.addKey(KeyCodes.X),
      f: keyboard.addKey(KeyCodes.F),
    };
  }

  private attachActionListeners(): void {
    if (!this.keys) {
      return;
    }
    this.keys.shift.on('down', this.onDriftKeyDown);
    this.keys.z.on('down', this.onDriftKeyDown);
    this.keys.space.on('down', this.onPspspsKeyDown);
    this.keys.x.on('down', this.onPspspsKeyDown);
    this.keys.e.on('down', this.onSlotKeyDown);
    this.keys.f.on('down', this.onSlotKeyDown);
  }

  private readMoveInput(): { moveX: number; moveY: number } {
    if (!this.keys) {
      return { moveX: 0, moveY: 0 };
    }
    const left = this.keys.left.isDown || this.keys.a.isDown ? -1 : 0;
    const right = this.keys.right.isDown || this.keys.d.isDown ? 1 : 0;
    const up = this.keys.up.isDown || this.keys.w.isDown ? -1 : 0;
    const down = this.keys.down.isDown || this.keys.s.isDown ? 1 : 0;
    return {
      moveX: left + right,
      moveY: up + down,
    };
  }

  private isDriftKeyDown(): boolean {
    if (!this.keys) {
      return false;
    }
    return this.keys.shift.isDown || this.keys.z.isDown;
  }

  private isPspspsKeyDown(): boolean {
    if (!this.keys) {
      return false;
    }
    return this.keys.space.isDown || this.keys.x.isDown;
  }

  private isSlotKeyDown(): boolean {
    if (!this.keys) {
      return false;
    }
    return this.keys.e.isDown || this.keys.f.isDown;
  }

  private resolveBobPhase(beatPulse: boolean | number | undefined): 0 | 1 {
    if (this.reducedMotion) {
      return 0;
    }
    if (beatPulse !== undefined) {
      if (typeof beatPulse === 'boolean') {
        return beatPulse ? 1 : 0;
      }
      if (Number.isFinite(beatPulse)) {
        return Math.abs(Math.floor(beatPulse)) % 2 === 1 ? 1 : 0;
      }
    }
    return Math.floor(this.statusAnimPhaseSec * 3.5) % 2 === 1 ? 1 : 0;
  }

  private syncVisuals(
    hasCaffeineJitter: boolean,
    catsRescued: number,
    beatPulse: boolean | number | undefined,
  ): void {
    let jitterX = 0;
    let jitterY = 0;
    if (hasCaffeineJitter && !this.reducedMotion) {
      const tick = Math.floor(this.statusAnimPhaseSec * 28);
      jitterX = tick % 2 === 0 ? 1 : -1;
      jitterY = (tick + 1) % 3 === 0 ? 1 : 0;
    }

    const bx = Math.round(this.physics.x) + jitterX;
    const by = Math.round(this.physics.y) + jitterY;
    this.brandonSprite.setPosition(bx, by);

    const dir = resolveCardinalFacing(this.physics.facingX, this.physics.facingY);
    const anchor = CART_ANCHOR_BY_DIR[dir];
    this.cartSprite.setPosition(bx + anchor.dx, by + anchor.dy);
    this.cartSprite.setDepth(anchor.depth);

    if (this.hasCartAtlas) {
      const bobPhase = this.resolveBobPhase(beatPulse);
      this.cartSprite.setFrame(getCartFrameIndex(dir, catsRescued, bobPhase));
    }
  }

  private updateBrandonAnimation(moveX: number, moveY: number, isDrifting: boolean): void {
    if (!this.hasBrandonAtlas) {
      return;
    }

    if (this.overrideState === 'toasted') {
      this.applyBrandonAnim(ANIM_KEYS.brandonToasted, BRANDON_FRAMES.toasted.start);
      return;
    }
    if (this.overrideState === 'victory') {
      this.applyBrandonAnim(ANIM_KEYS.brandonVictory, BRANDON_FRAMES.victoryCake.start);
      return;
    }

    const dir = resolveCardinalFacing(this.physics.facingX, this.physics.facingY);
    if (this.reducedMotion) {
      this.brandonSprite.stop();
      this.brandonSprite.setFrame(IDLE_FRAME_BY_DIR[dir].start);
      return;
    }

    if (isDrifting) {
      this.applyBrandonAnim(DRIFT_ANIM_BY_DIR[dir], DRIFT_FRAME_BY_DIR[dir].start);
      return;
    }

    const speed = Math.hypot(this.physics.vx, this.physics.vy);
    const isMoving = speed > MOVE_ANIM_SPEED_THRESHOLD_PX_SEC || moveX !== 0 || moveY !== 0;
    if (isMoving) {
      this.applyBrandonAnim(PUSH_ANIM_BY_DIR[dir], PUSH_FRAME_BY_DIR[dir].start);
      return;
    }

    if (this.idleElapsedSec >= IDLE_SPECIAL_DELAY_SEC) {
      this.applyBrandonAnim(ANIM_KEYS.brandonIdleSpecial, BRANDON_FRAMES.idleSpecial.start);
      return;
    }

    this.applyBrandonAnim(IDLE_ANIM_BY_DIR[dir], IDLE_FRAME_BY_DIR[dir].start);
  }

  private applyBrandonAnim(animKey: string, fallbackFrame: number): void {
    if (!this.hasBrandonAtlas) {
      return;
    }
    if (this.reducedMotion) {
      this.brandonSprite.stop();
      this.brandonSprite.setFrame(fallbackFrame);
      return;
    }
    if (this.scene.anims?.exists(animKey)) {
      this.brandonSprite.play(animKey, true);
    } else {
      this.brandonSprite.setFrame(fallbackFrame);
    }
  }

  private updateBasketCats(catsRescued: number): void {
    this.basketCatsGraphics.clear();
    const count = Math.max(0, Math.min(3, Math.trunc(catsRescued)));
    if (count === 0) {
      return;
    }

    const cartX = this.cartSprite.x;
    const cartY = this.cartSprite.y;
    const coatColors: readonly number[] = [
      toColorNumber(PALETTE.brandonHairBase),
      toColorNumber(PALETTE.cardboardWarm),
      toColorNumber(PALETTE.paperWhite),
    ];
    const outline = toColorNumber(PALETTE.outline);
    const earInner = toColorNumber(PALETTE.crtMint);

    for (let i = 0; i < count; i += 1) {
      const spreadX = count === 1 ? 0 : count === 2 ? (i === 0 ? -4 : 4) : (i - 1) * 5;
      const bobY = this.reducedMotion ? 0 : Math.round(Math.sin(this.statusAnimPhaseSec * 7 + i * 1.4));
      const cx = Math.round(cartX + spreadX);
      const cy = Math.round(cartY - 2 + bobY);

      this.basketCatsGraphics.fillStyle(outline, 1);
      this.basketCatsGraphics.fillRect(cx - 3, cy - 3, 6, 5);
      this.basketCatsGraphics.fillRect(cx - 3, cy - 5, 2, 2);
      this.basketCatsGraphics.fillRect(cx + 1, cy - 5, 2, 2);

      this.basketCatsGraphics.fillStyle(coatColors[i % coatColors.length], 1);
      this.basketCatsGraphics.fillRect(cx - 2, cy - 2, 4, 3);
      this.basketCatsGraphics.fillRect(cx - 2, cy - 4, 1, 2);
      this.basketCatsGraphics.fillRect(cx + 1, cy - 4, 1, 2);

      this.basketCatsGraphics.fillStyle(earInner, 1);
      this.basketCatsGraphics.fillRect(cx - 1, cy - 1, 1, 1);
      this.basketCatsGraphics.fillRect(cx + 1, cy - 1, 1, 1);
    }
  }

  private updateStatusOverlays(modifiers: ComputedCartModifiers | undefined, hasSampleComa: boolean): void {
    this.statusGraphics.clear();
    const bx = Math.round(this.physics.x);
    const by = Math.round(this.physics.y);

    if (modifiers?.isFireproof) {
      const pulseAlpha = this.reducedMotion ? 0.85 : 0.65 + 0.25 * Math.sin(this.statusAnimPhaseSec * 6);
      this.statusGraphics.lineStyle(2, toColorNumber(PALETTE.crtBrightGreen), pulseAlpha);
      this.statusGraphics.strokeCircle(bx, by - 4, 18);
      this.statusGraphics.lineStyle(1, toColorNumber(PALETTE.crtMint), pulseAlpha * 0.7);
      this.statusGraphics.strokeCircle(bx, by - 4, 21);

      if (this.aloeGlintSprite) {
        const theta = this.reducedMotion ? -Math.PI / 4 : this.statusAnimPhaseSec * 3.2;
        const gx = Math.round(bx + Math.cos(theta) * 16);
        const gy = Math.round(by - 4 + Math.sin(theta) * 16);
        const glintFrame =
          !this.reducedMotion && Math.floor(this.statusAnimPhaseSec * 6) % 2 === 1
            ? VFX_STATUS_ICON_FRAME.aloeGlintB
            : VFX_STATUS_ICON_FRAME.aloeGlintA;
        this.aloeGlintSprite.setPosition(gx, gy).setFrame(glintFrame).setVisible(true);
      }
    } else {
      this.aloeGlintSprite?.setVisible(false);
    }

    if (modifiers?.invertInput) {
      if (this.dizzyStarSprites) {
        const angleBase = this.reducedMotion ? 0 : this.statusAnimPhaseSec * 4.5;
        const [starA, starB] = this.dizzyStarSprites;
        const twinkle = !this.reducedMotion && Math.floor(this.statusAnimPhaseSec * 8) % 2 === 1;
        starA
          .setPosition(
            Math.round(bx + Math.cos(angleBase) * 10),
            Math.round(by - 28 + Math.sin(angleBase) * 3),
          )
          .setFrame(twinkle ? VFX_STATUS_ICON_FRAME.dizzyStarB : VFX_STATUS_ICON_FRAME.dizzyStarA)
          .setVisible(true);
        starB
          .setPosition(
            Math.round(bx + Math.cos(angleBase + Math.PI) * 10),
            Math.round(by - 28 + Math.sin(angleBase + Math.PI) * 3),
          )
          .setFrame(twinkle ? VFX_STATUS_ICON_FRAME.dizzyStarA : VFX_STATUS_ICON_FRAME.dizzyStarB)
          .setVisible(true);
      } else {
        const starGold = toColorNumber(PALETTE.flameGold);
        const starCore = toColorNumber(PALETTE.flameCore);
        const angleBase = this.reducedMotion ? 0 : this.statusAnimPhaseSec * 4.5;
        for (let i = 0; i < 3; i += 1) {
          const theta = angleBase + (i * Math.PI * 2) / 3;
          const sx = Math.round(bx + Math.cos(theta) * 11);
          const sy = Math.round(by - 28 + Math.sin(theta) * 4);
          this.statusGraphics.fillStyle(i === 0 ? starCore : starGold, 1);
          this.statusGraphics.fillRect(sx - 1, sy - 1, 3, 3);
        }
      }
    } else if (this.dizzyStarSprites) {
      this.dizzyStarSprites[0].setVisible(false);
      this.dizzyStarSprites[1].setVisible(false);
    }

    if (modifiers?.hasCaffeineJitter && this.espressoSparkSprite) {
      const sparkBounce = this.reducedMotion
        ? 0
        : Math.floor(this.statusAnimPhaseSec * 12) % 2 === 0
          ? -1
          : 1;
      this.espressoSparkSprite
        .setPosition(bx - 13, by - 22 + sparkBounce)
        .setFrame(VFX_STATUS_ICON_FRAME.espressoSpark)
        .setVisible(true);
    } else {
      this.espressoSparkSprite?.setVisible(false);
    }

    if (hasSampleComa) {
      const floatY = this.reducedMotion ? 0 : Math.round(Math.sin(this.statusAnimPhaseSec * 3.5) * 3);
      if (this.comaZzzSprite) {
        this.comaZzzSprite
          .setPosition(bx + 12, by - 30 + floatY)
          .setFrame(VFX_STATUS_ICON_FRAME.comaZzz)
          .setVisible(true);
        this.comaZzzText.setVisible(false);
      } else {
        this.comaZzzText.setPosition(bx + 12, by - 30 + floatY);
        this.comaZzzText.setVisible(true);
      }
    } else {
      this.comaZzzSprite?.setVisible(false);
      this.comaZzzText.setVisible(false);
    }
  }

  private updatePspspsVisual(dtSec: number): void {
    this.pspspsGraphics.clear();
    if (!this.pspspsPulseActive) {
      this.pspspsLabel.setVisible(false);
      return;
    }

    this.pspspsPulseElapsedSec += Math.max(0, dtSec);
    const progress = Math.min(1, this.pspspsPulseElapsedSec / PSPSPS_RING_DURATION_SEC);

    if (progress >= 1) {
      this.pspspsPulseActive = false;
      this.pspspsLabel.setVisible(false);
      return;
    }

    const alpha = Math.max(0, 1 - progress);
    const radius = this.reducedMotion
      ? PSPSPS_RADIUS_PX
      : Math.round(PSPSPS_RING_START_PX + (PSPSPS_RADIUS_PX - PSPSPS_RING_START_PX) * progress);

    this.pspspsGraphics.lineStyle(2, toColorNumber(PALETTE.crtMint), alpha);
    this.pspspsGraphics.strokeCircle(this.pspspsOriginX, this.pspspsOriginY, radius);

    if (!this.reducedMotion && radius > 24) {
      this.pspspsGraphics.lineStyle(1, toColorNumber(PALETTE.crtBrightGreen), alpha * 0.55);
      this.pspspsGraphics.strokeCircle(this.pspspsOriginX, this.pspspsOriginY, radius - 8);
    }

    const labelOffset = this.reducedMotion ? 28 : Math.round(28 + progress * 14);
    this.pspspsLabel.setPosition(this.pspspsOriginX, this.pspspsOriginY - labelOffset);
    this.pspspsLabel.setAlpha(Math.max(0.15, 1 - progress * 0.8));
    this.pspspsLabel.setVisible(true);
  }

  private updateDriftSparks(dtSec: number, isDrifting: boolean): void {
    this.sparkGraphics.clear();
    if (!isDrifting) {
      this.sparkPhaseSec = 0;
      this.driftSparkSprite?.setVisible(false);
      return;
    }

    this.sparkPhaseSec += Math.max(0, dtSec);

    const dirX = this.physics.driftDirX;
    const dirY = this.physics.driftDirY;

    if (this.driftSparkSprite) {
      const sparkX = Math.round(this.physics.x - dirX * 8);
      const sparkY = Math.round(this.physics.y + 4 - dirY * 8);
      this.driftSparkSprite.setPosition(sparkX, sparkY);
      this.driftSparkSprite.setDepth(Math.min(8, this.cartSprite.depth - 1));
      this.driftSparkSprite.setFlipX(dirX < 0);
      this.driftSparkSprite.setVisible(true);
      if (!this.reducedMotion && this.scene.anims?.exists(ANIM_KEYS.vfxDriftSpark)) {
        this.driftSparkSprite.play(ANIM_KEYS.vfxDriftSpark, true);
      } else {
        this.driftSparkSprite.stop();
        this.driftSparkSprite.setFrame(0);
      }
      return;
    }

    const perpX = -dirY;
    const perpY = dirX;
    const baseX = Math.round(this.physics.x) + Math.round(dirX * 6);
    const baseY = Math.round(this.physics.y) + Math.round(dirY * 6);

    const gold = toColorNumber(PALETTE.flameGold);
    const core = toColorNumber(PALETTE.flameCore);
    const orange = toColorNumber(PALETTE.flameOrange);

    if (this.reducedMotion) {
      for (const side of [-5, 5]) {
        const sx = Math.round(baseX + perpX * side);
        const sy = Math.round(baseY + perpY * side);
        this.sparkGraphics.fillStyle(gold, 0.9);
        this.sparkGraphics.fillRect(sx - 1, sy - 1, 3, 3);
      }
      return;
    }

    const step = Math.floor(this.sparkPhaseSec * 24);
    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? -5 : 5;
      const trail = ((step + i * 3) % 10) + 2;
      const jitter = ((step + i) % 3) - 1;
      const sx = Math.round(baseX - dirX * trail + perpX * (side + jitter));
      const sy = Math.round(baseY - dirY * trail + perpY * (side + jitter));
      const size = i < 2 ? 3 : 2;
      const color = i === 0 ? core : i % 2 === 1 ? gold : orange;
      this.sparkGraphics.fillStyle(color, 0.95);
      this.sparkGraphics.fillRect(sx, sy, size, size);
    }
  }
}
