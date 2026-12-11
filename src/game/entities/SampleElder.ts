import Phaser from 'phaser';
import { eventBus } from '../../state/eventBus.ts';
import { store } from '../../state/store.ts';
import type { Rng } from '../../util/Rng.ts';
import { ANIM_KEYS, SPRITE_KEYS } from '../art/assetKeys.ts';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import { rollSampleEffect } from '../data/sampleEffects.ts';
import { isBoxColliding, type SolidTileLookup } from '../systems/cartPhysics.ts';
import type { FireEngine } from '../world/FireEngine.ts';
import {
  GREYBOX_TEXTURES,
  gridToWorldCenter,
  worldToGrid,
  type GridCoord,
  type WorldPoint,
} from '../world/types.ts';

export interface SampleElderOptions {
  readonly elderId: string;
  readonly level: number;
  readonly reducedMotion?: boolean;
}

const ELDER_HALF_SIZE = 9;
const ELDER_TABLE_OFFSET_X = 6;
const ELDER_TABLE_OFFSET_Y = -3;
const PICKUP_RADIUS_PX = 26;
const SNAG_RADIUS_PX = 28;
const PSPSPS_LURE_RADIUS_PX = 220;
const PSPSPS_LURE_DURATION_SEC = 2.0;
const DRIFT_STUN_RADIUS_PX = 60;
const DRIFT_STUN_DURATION_SEC = 0.9;
const DRIFT_KNOCKBACK_PX = 24;
const PURSUIT_SPEED_PX_SEC = 138;
const LURE_SPEED_PX_SEC = 58;
const SUBSTEP_PX = 4;
const SAMPLE_SCORE_BONUS = 200;
const FOAM_CORRIDOR_STEPS = 5;

/**
 * Sample Elder NPC + Sample Table entity implementing Free Sample Roulette pickups,
 * Pspsps lure behavior, Coupon Pitch Pursuit chasing, animated elder sprite states,
 * and Drift stun/knockback.
 */
export class SampleElder {
  readonly elderId: string;

  private readonly scene: Phaser.Scene;
  private readonly level: number;
  private readonly rng: Rng;
  private readonly reducedMotion: boolean;
  private readonly hasElderSheet: boolean;
  private readonly tableX: number;
  private readonly tableY: number;
  private readonly tableSprite: Phaser.GameObjects.Image;
  private readonly glowGraphics: Phaser.GameObjects.Graphics;
  private readonly elderSprite: Phaser.GameObjects.Sprite;
  private readonly unsubPspsps: () => void;
  private readonly unsubDrift: () => void;

  private elderX: number;
  private elderY: number;
  private served = false;
  private pursuitRemainingSec = 0;
  private stunSec = 0;
  private eagerLureRemainingSec = 0;
  private eagerTarget: WorldPoint | null = null;
  private animPhaseSec = 0;
  private lastIsSolid: SolidTileLookup | null = null;
  private destroyed = false;

  constructor(scene: Phaser.Scene, anchor: GridCoord, rng: Rng, options: SampleElderOptions) {
    this.scene = scene;
    this.elderId = options.elderId;
    this.level = options.level;
    this.rng = rng;
    this.reducedMotion = options.reducedMotion ?? false;

    const tableWorld = gridToWorldCenter(anchor);
    this.tableX = Math.round(tableWorld.x);
    this.tableY = Math.round(tableWorld.y);

    // Offset stays inside the walkable anchor tile (6 + 9 < 16) while framing the elder beside the table.
    this.elderX = this.tableX + ELDER_TABLE_OFFSET_X;
    this.elderY = this.tableY + ELDER_TABLE_OFFSET_Y;

    this.glowGraphics = scene.add.graphics().setDepth(5);
    this.tableSprite = scene.add
      .image(this.tableX, this.tableY, GREYBOX_TEXTURES.sampleTable)
      .setScale(1)
      .setDepth(6);

    this.hasElderSheet = scene.textures.exists(SPRITE_KEYS.sampleElderSheet);
    const elderTextureKey = this.hasElderSheet ? SPRITE_KEYS.sampleElderSheet : GREYBOX_TEXTURES.sampleElder;

    this.elderSprite = scene.add
      .sprite(
        Math.round(this.elderX),
        Math.round(this.elderY),
        elderTextureKey,
        this.hasElderSheet ? 0 : undefined,
      )
      .setOrigin(0.5, 0.62)
      .setScale(1)
      .setDepth(8);

    this.syncAnimation();
    this.drawTableGlow();

    this.unsubPspsps = eventBus.on('PSPSPS_PULSE', (payload) => {
      this.handlePspspsPulse(payload.x, payload.y);
    });

    this.unsubDrift = eventBus.on('CART_DRIFT', (payload) => {
      this.handleCartDrift(payload.x, payload.y, payload.dirX, payload.dirY);
    });
  }

  /**
   * Advances elder movement, timers, animations, and player sample pickup checks.
   */
  update(
    dtSec: number,
    playerPos: WorldPoint,
    playerFacing: WorldPoint,
    isSolid: SolidTileLookup,
    fireEngine: FireEngine,
  ): void {
    if (this.destroyed) {
      return;
    }

    this.lastIsSolid = isSolid;
    const dt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;

    this.stunSec = Math.max(0, this.stunSec - dt);
    this.pursuitRemainingSec = Math.max(0, this.pursuitRemainingSec - dt);
    this.eagerLureRemainingSec = Math.max(0, this.eagerLureRemainingSec - dt);

    if (this.pursuitRemainingSec > 0 && this.stunSec <= 0) {
      this.moveToward(playerPos, PURSUIT_SPEED_PX_SEC * dt, isSolid);
    } else if (this.eagerLureRemainingSec > 0 && !this.served && this.eagerTarget !== null) {
      this.moveToward(this.eagerTarget, LURE_SPEED_PX_SEC * dt, isSolid);
    }

    this.animPhaseSec += dt;
    this.syncVisuals();

    if (
      !this.served &&
      Math.hypot(playerPos.x - this.elderX, playerPos.y - this.elderY) <= PICKUP_RADIUS_PX
    ) {
      this.serveSample(playerPos, playerFacing, fireEngine);
    }
  }

  /**
   * Returns true when the pursuing elder is actively snagging Brandon's cart.
   */
  isSnaggingPlayer(playerPos: WorldPoint): boolean {
    if (this.destroyed || this.pursuitRemainingSec <= 0 || this.stunSec > 0) {
      return false;
    }
    return Math.hypot(playerPos.x - this.elderX, playerPos.y - this.elderY) <= SNAG_RADIUS_PX;
  }

  isPursuing(): boolean {
    return !this.destroyed && this.pursuitRemainingSec > 0;
  }

  isServed(): boolean {
    return this.served;
  }

  getWorldPos(): WorldPoint {
    return { x: this.elderX, y: this.elderY };
  }

  /**
   * Idempotently cleans up event subscriptions and Phaser display objects.
   */
  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;

    this.unsubPspsps();
    this.unsubDrift();

    this.glowGraphics.destroy();
    this.tableSprite.destroy();
    this.elderSprite.destroy();
  }

  private handlePspspsPulse(x: number, y: number): void {
    if (this.destroyed || this.served || this.pursuitRemainingSec > 0) {
      return;
    }
    if (Math.hypot(x - this.elderX, y - this.elderY) > PSPSPS_LURE_RADIUS_PX) {
      return;
    }

    this.eagerLureRemainingSec = PSPSPS_LURE_DURATION_SEC;
    this.eagerTarget = { x, y };
    eventBus.emit('FLOATING_QUIP', {
      x: Math.round(this.elderX),
      y: Math.round(this.elderY - 22),
      text: 'Did someone say free sample?!',
      accentHex: PALETTE.amberGold,
    });
  }

  private handleCartDrift(x: number, y: number, dirX: number, dirY: number): void {
    if (this.destroyed || this.pursuitRemainingSec <= 0) {
      return;
    }
    const dx = this.elderX - x;
    const dy = this.elderY - y;
    const dist = Math.hypot(dx, dy);
    if (dist > DRIFT_STUN_RADIUS_PX) {
      return;
    }

    let pushX = dx;
    let pushY = dy;
    let pushMag = dist;
    if (pushMag <= 1e-5) {
      pushX = dirX;
      pushY = dirY;
      pushMag = Math.hypot(pushX, pushY);
    }

    if (pushMag > 1e-5 && this.lastIsSolid !== null) {
      const nx = pushX / pushMag;
      const ny = pushY / pushMag;
      this.moveByDelta(nx * DRIFT_KNOCKBACK_PX, ny * DRIFT_KNOCKBACK_PX, this.lastIsSolid);
      this.syncVisuals();
    }

    this.stunSec = DRIFT_STUN_DURATION_SEC;
    eventBus.emit('FLOATING_QUIP', {
      x: Math.round(this.elderX),
      y: Math.round(this.elderY - 22),
      text: 'Oof—watch the orthotics!',
      accentHex: PALETTE.paperWhite,
    });
  }

  private serveSample(playerPos: WorldPoint, playerFacing: WorldPoint, fireEngine: FireEngine): void {
    this.served = true;
    this.eagerLureRemainingSec = 0;
    this.eagerTarget = null;
    this.glowGraphics.clear();

    const isFirstOfRun = store.receiptTelemetry.samplesSurvived === 0;
    store.incrementSamplesSurvived(1);
    store.addScore(SAMPLE_SCORE_BONUS);

    const spec = rollSampleEffect(this.level, this.rng);

    if (spec.id === 'foam_extinguisher') {
      this.applyFoamBlast(playerPos, playerFacing, fireEngine);
    } else if (spec.durationSec > 0) {
      store.addSampleModifier({
        effectId: spec.id,
        kind: spec.kind,
        remainingSec: spec.durationSec,
        durationSec: spec.durationSec,
        shortTag: spec.shortTag,
      });
    }

    if (spec.id === 'coupon_pursuit') {
      this.pursuitRemainingSec = spec.durationSec;
    }

    eventBus.emit('SAMPLE_PICKED_UP', {
      effectId: spec.id,
      kind: spec.kind,
      isFirstOfRun,
      durationSec: spec.durationSec,
    });

    if (isFirstOfRun) {
      eventBus.emit('DIALOGUE_REQUEST', {
        speaker: 'elder',
        speakerName: 'SAMPLE ELDER GLADYS',
        portraitKey: SPRITE_KEYS.portraitElder,
        lines: [
          `Oh hello sweetie! Care for a ${spec.name}? Don't mind the smoke in Aisle 3!`,
          `${spec.quip} (${spec.kind === 'buff' ? 'BUFF' : 'CHAOS NERF'}!)`,
        ],
      });
    } else {
      eventBus.emit('FLOATING_QUIP', {
        x: Math.round(this.elderX),
        y: Math.round(this.elderY - 22),
        text: `[${spec.shortTag}] ${spec.quip}`,
        accentHex: spec.kind === 'buff' ? PALETTE.crtBrightGreen : PALETTE.flameGold,
      });
    }
  }

  private applyFoamBlast(playerPos: WorldPoint, playerFacing: WorldPoint, fireEngine: FireEngine): void {
    const origin = worldToGrid(playerPos);

    // 1-tile radius around Brandon
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        fireEngine.setWet(origin.col + dc, origin.row + dr);
      }
    }

    // ~5-tile corridor ahead of Brandon's facing with 1-tile perpendicular spread
    const fMag = Math.hypot(playerFacing.x, playerFacing.y);
    const fx = fMag > 1e-5 ? playerFacing.x / fMag : 0;
    const fy = fMag > 1e-5 ? playerFacing.y / fMag : 1;
    const perpX = -fy;
    const perpY = fx;

    for (let step = 0; step <= FOAM_CORRIDOR_STEPS; step += 1) {
      const centerCol = origin.col + fx * step;
      const centerRow = origin.row + fy * step;
      for (let spread = -1; spread <= 1; spread += 1) {
        const col = Math.round(centerCol + perpX * spread);
        const row = Math.round(centerRow + perpY * spread);
        fireEngine.setWet(col, row);
      }
    }
  }

  private moveToward(target: WorldPoint, maxDistPx: number, isSolid: SolidTileLookup): void {
    if (maxDistPx <= 0) {
      return;
    }
    const dx = target.x - this.elderX;
    const dy = target.y - this.elderY;
    const dist = Math.hypot(dx, dy);
    if (dist <= 1e-5) {
      return;
    }
    const step = Math.min(maxDistPx, dist);
    this.moveByDelta((dx / dist) * step, (dy / dist) * step, isSolid);
  }

  private moveByDelta(totalDx: number, totalDy: number, isSolid: SolidTileLookup): void {
    const maxDisp = Math.max(Math.abs(totalDx), Math.abs(totalDy));
    if (maxDisp <= 1e-5) {
      return;
    }

    const steps = Math.max(1, Math.ceil(maxDisp / SUBSTEP_PX));
    const stepDx = totalDx / steps;
    const stepDy = totalDy / steps;

    for (let i = 0; i < steps; i += 1) {
      if (Math.abs(stepDx) > 1e-5) {
        const nextX = this.elderX + stepDx;
        if (!isBoxColliding(nextX, this.elderY, ELDER_HALF_SIZE, isSolid)) {
          this.elderX = nextX;
        }
      }
      if (Math.abs(stepDy) > 1e-5) {
        const nextY = this.elderY + stepDy;
        if (!isBoxColliding(this.elderX, nextY, ELDER_HALF_SIZE, isSolid)) {
          this.elderY = nextY;
        }
      }
    }
  }

  private isChasingOrLured(): boolean {
    return (this.pursuitRemainingSec > 0 || this.eagerLureRemainingSec > 0) && this.stunSec <= 0;
  }

  private syncAnimation(): void {
    if (!this.hasElderSheet) {
      return;
    }

    const isChasing = this.isChasingOrLured();
    if (this.reducedMotion) {
      this.elderSprite.stop();
      this.elderSprite.setFrame(isChasing ? 2 : 0);
      return;
    }

    const animKey = isChasing ? ANIM_KEYS.elderChase : ANIM_KEYS.elderIdle;
    if (this.scene.anims?.exists(animKey)) {
      this.elderSprite.play(animKey, true);
    } else {
      this.elderSprite.setFrame(isChasing ? 2 : 0);
    }
  }

  private syncVisuals(): void {
    const bounceFreq = this.isChasingOrLured() ? 9 : 4.5;
    const bobY = this.reducedMotion ? 0 : Math.sin(this.animPhaseSec * bounceFreq) > 0 ? -1 : 0;
    this.elderSprite.setPosition(Math.round(this.elderX), Math.round(this.elderY) + bobY);
    this.syncAnimation();

    if (!this.served) {
      this.drawTableGlow();
    }
  }

  private drawTableGlow(): void {
    this.glowGraphics.clear();
    if (this.served) {
      return;
    }
    const pulse = this.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.animPhaseSec * 4);
    const radius = Math.round(14 + pulse * 3);
    const alpha = 0.35 + pulse * 0.3;
    this.glowGraphics.lineStyle(2, toColorNumber(PALETTE.amberGold), alpha);
    this.glowGraphics.strokeCircle(this.tableX, this.tableY, radius);
    this.glowGraphics.lineStyle(1, toColorNumber(PALETTE.flameGold), alpha * 0.65);
    this.glowGraphics.strokeCircle(this.tableX, this.tableY, radius - 3);
  }
}
