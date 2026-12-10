import Phaser from 'phaser';
import { eventBus } from '../../state/eventBus.ts';
import { store } from '../../state/store.ts';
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
  type PlayerActionSnapshot,
  type WorldPoint,
} from '../world/types.ts';

const MONO_FONT = '"Courier New", Courier, monospace';
const CART_ANCHOR_OFFSET_PX = 16;
const PSPSPS_RING_START_PX = 12;
const PSPSPS_RING_DURATION_SEC = 0.45;

export interface BrandonOptions {
  readonly reducedMotion?: boolean;
}

export interface BrandonStepStatus {
  readonly modifiers?: ComputedCartModifiers;
  readonly catsRescued?: number;
  readonly hasSampleComa?: boolean;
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
}

/**
 * Playable Brandon + Shopping Cart greybox entity wrapping pure `cartPhysics`
 * with edge-detected keyboard controls, pixel-grid sprite sync, Drift sparks,
 * and expanding Pspsps pulse ring feedback.
 */
export class Brandon {
  private readonly scene: Phaser.Scene;
  private readonly reducedMotion: boolean;
  private readonly physics: CartPhysicsState;
  private readonly brandonSprite: Phaser.GameObjects.Image;
  private readonly cartSprite: Phaser.GameObjects.Image;
  private readonly pspspsGraphics: Phaser.GameObjects.Graphics;
  private readonly sparkGraphics: Phaser.GameObjects.Graphics;
  private readonly basketCatsGraphics: Phaser.GameObjects.Graphics;
  private readonly statusGraphics: Phaser.GameObjects.Graphics;
  private readonly comaZzzText: Phaser.GameObjects.Text;
  private readonly pspspsLabel: Phaser.GameObjects.Text;
  private readonly keys: BrandonKeys | null;

  private prevDriftDown: boolean;
  private prevPspspsDown: boolean;
  private pendingDriftPress = false;
  private pendingPspspsPress = false;
  private readonly onDriftKeyDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!event?.repeat) {
      this.pendingDriftPress = true;
    }
  };
  private readonly onPspspsKeyDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!event?.repeat) {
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

    this.brandonSprite = scene.add
      .image(startX, startY, GREYBOX_TEXTURES.brandon)
      .setOrigin(0.5, 0.72)
      .setDepth(10);

    this.cartSprite = scene.add.image(startX, startY, GREYBOX_TEXTURES.cart).setOrigin(0.5, 0.5).setDepth(11);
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
    this.attachActionListeners();

    this.syncVisuals();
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
      };
    }

    const driftDown = this.isDriftKeyDown();
    const pspspsDown = this.isPspspsKeyDown();
    const driftJustPressed = this.pendingDriftPress || (driftDown && !this.prevDriftDown);
    const pspspsJustPressed = this.pendingPspspsPress || (pspspsDown && !this.prevPspspsDown);
    this.pendingDriftPress = false;
    this.pendingPspspsPress = false;
    this.prevDriftDown = driftDown;
    this.prevPspspsDown = pspspsDown;

    const { moveX, moveY } = this.readMoveInput();
    const input: CartInput = {
      moveX,
      moveY,
      driftJustPressed,
      pspspsJustPressed,
    };

    const modifiers = status?.modifiers;
    const physModifiers: CartPhysicsModifiers | undefined = modifiers
      ? {
          speedMultiplier: modifiers.speedMultiplier,
          invertInput: modifiers.invertInput,
          lateralPullX: modifiers.lateralPullX,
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

    if (Number.isFinite(dtSec) && dtSec > 0) {
      this.statusAnimPhaseSec += dtSec;
    }

    const catsRescued = status?.catsRescued ?? store.catsRescued;
    const hasCaffeineJitter = modifiers?.hasCaffeineJitter ?? false;
    this.syncVisuals(hasCaffeineJitter);
    this.updateBasketCats(catsRescued);
    this.updateStatusOverlays(modifiers, status?.hasSampleComa ?? false);
    this.updatePspspsVisual(dtSec);
    this.updateDriftSparks(dtSec, result.isDrifting);

    return result;
  }

  /**
   * Clears buffered action key edges so dismissing a modal never fires an accidental Drift/Pspsps.
   */
  clearPendingInputs(): void {
    this.pendingDriftPress = false;
    this.pendingPspspsPress = false;
    this.prevDriftDown = this.isDriftKeyDown();
    this.prevPspspsDown = this.isPspspsKeyDown();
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

  getActionSnapshot(): PlayerActionSnapshot {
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
    this.pendingDriftPress = false;
    this.pendingPspspsPress = false;
    this.driftCount = 0;
    this.pspspsCount = 0;
    this.pspspsPulseActive = false;
    this.pspspsPulseElapsedSec = 0;
    this.sparkPhaseSec = 0;
    this.statusAnimPhaseSec = 0;

    if (!this.destroyed) {
      this.pspspsGraphics.clear();
      this.sparkGraphics.clear();
      this.basketCatsGraphics.clear();
      this.statusGraphics.clear();
      this.comaZzzText.setVisible(false);
      this.pspspsLabel.setVisible(false);
      this.syncVisuals();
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
      this.keys.space.off('down', this.onDriftKeyDown);
      this.keys.z.off('down', this.onDriftKeyDown);
      this.keys.e.off('down', this.onPspspsKeyDown);
      this.keys.shift.off('down', this.onPspspsKeyDown);
      this.keys.x.off('down', this.onPspspsKeyDown);
    }
    if (keyboard && this.keys) {
      for (const key of Object.values(this.keys) as Phaser.Input.Keyboard.Key[]) {
        keyboard.removeKey(key, false);
      }
    }

    this.brandonSprite.destroy();
    this.cartSprite.destroy();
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
    };
  }

  private attachActionListeners(): void {
    if (!this.keys) {
      return;
    }
    this.keys.space.on('down', this.onDriftKeyDown);
    this.keys.z.on('down', this.onDriftKeyDown);
    this.keys.e.on('down', this.onPspspsKeyDown);
    this.keys.shift.on('down', this.onPspspsKeyDown);
    this.keys.x.on('down', this.onPspspsKeyDown);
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
    return this.keys.space.isDown || this.keys.z.isDown;
  }

  private isPspspsKeyDown(): boolean {
    if (!this.keys) {
      return false;
    }
    return this.keys.e.isDown || this.keys.shift.isDown || this.keys.x.isDown;
  }

  private syncVisuals(hasCaffeineJitter: boolean = false): void {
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

    const anchorX = bx + Math.round(this.physics.facingX * CART_ANCHOR_OFFSET_PX);
    const anchorY = by + Math.round(this.physics.facingY * CART_ANCHOR_OFFSET_PX);
    this.cartSprite.setPosition(anchorX, anchorY);
    this.cartSprite.setRotation(Math.atan2(this.physics.facingY, this.physics.facingX) + Math.PI / 2);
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

      // Outline + head + pointy cat ears peeking out of the cart basket.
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
    }

    if (modifiers?.invertInput) {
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

    if (hasSampleComa) {
      const floatY = this.reducedMotion ? 0 : Math.round(Math.sin(this.statusAnimPhaseSec * 3.5) * 3);
      this.comaZzzText.setPosition(bx + 12, by - 30 + floatY);
      this.comaZzzText.setVisible(true);
    } else {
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
      return;
    }

    this.sparkPhaseSec += Math.max(0, dtSec);

    const dirX = this.physics.driftDirX;
    const dirY = this.physics.driftDirY;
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
