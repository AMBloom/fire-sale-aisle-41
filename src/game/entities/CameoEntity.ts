import type Phaser from 'phaser';
import { eventBus } from '../../state/eventBus.ts';
import { PALETTE } from '../art/palette.ts';
import {
  getCameoFrameDimensions,
  resolveCameoCalmAnimKey,
  resolveCameoEngulfedAnimKey,
  resolveCameoTextureKey,
  type CameoSpec,
} from '../data/cameos.ts';
import type { CameoPlacement } from '../world/cameoPlacement.ts';
import { FIRE_CODE, TILE_SIZE, type FireCode, type WorldPoint } from '../world/types.ts';

export type CameoState = 'calm' | 'rescued' | 'engulfed';

export interface CameoFireLookup {
  readonly cols: number;
  readonly rows: number;
  getTileCode(col: number, row: number): FireCode;
}

export interface CameoLogicState {
  state: CameoState;
  encounterIndex: number;
  cooldownRemainingSec: number;
  quipCount: number;
  lastQuip: string | null;
  rewardGranted: boolean;
}

export interface CameoStepResult {
  readonly enteredEngulfed: boolean;
  readonly enteredRescued: boolean;
  readonly grantedPowerUp: NonNullable<CameoSpec['rewardPowerUp']> | null;
  readonly emittedQuip: string | null;
  readonly accentHex: string;
}

export interface CameoEntityOptions {
  readonly reducedMotion?: boolean;
}

export function createCameoLogicState(): CameoLogicState {
  return {
    state: 'calm',
    encounterIndex: 0,
    cooldownRemainingSec: 0,
    quipCount: 0,
    lastQuip: null,
    rewardGranted: false,
  };
}

/** Returns true if any tile on `placement`'s footprint or 1-tile border is currently burning (`FLAME`). */
export function isCameoTouchingFlame(
  placement: Pick<CameoPlacement, 'col' | 'row' | 'widthTiles' | 'heightTiles'>,
  fireEngine: CameoFireLookup | null,
): boolean {
  if (!fireEngine) {
    return false;
  }
  const minC = Math.max(0, placement.col - 1);
  const maxC = Math.min(fireEngine.cols - 1, placement.col + placement.widthTiles);
  const minR = Math.max(0, placement.row - 1);
  const maxR = Math.min(fireEngine.rows - 1, placement.row + placement.heightTiles);

  for (let row = minR; row <= maxR; row += 1) {
    for (let col = minC; col <= maxC; col += 1) {
      if (fireEngine.getTileCode(col, row) === FIRE_CODE.FLAME) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Advances cameo calm/engulfed state and encounter/engulfment quip emission cleanly.
 * Pure so Vitest can test every transition without Phaser's canvas runtime.
 */
export function stepCameoLogic(
  logic: CameoLogicState,
  spec: CameoSpec,
  dtSec: number,
  inRangeOrBumped: boolean,
  touchingFlame: boolean,
): CameoStepResult {
  const safeDt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;
  logic.cooldownRemainingSec = Math.max(0, logic.cooldownRemainingSec - safeDt);

  if (logic.state === 'rescued') {
    return {
      enteredEngulfed: false,
      enteredRescued: false,
      grantedPowerUp: null,
      emittedQuip: null,
      accentHex: spec.accentHex,
    };
  }

  if (logic.state === 'calm' && touchingFlame) {
    logic.state = 'engulfed';
    logic.quipCount += 1;
    logic.lastQuip = spec.engulfedQuip;
    logic.cooldownRemainingSec = spec.quipCooldownSec;
    return {
      enteredEngulfed: true,
      enteredRescued: false,
      grantedPowerUp: null,
      emittedQuip: spec.engulfedQuip,
      accentHex: PALETTE.flameGold,
    };
  }

  if (logic.state === 'calm' && inRangeOrBumped && spec.rescuable) {
    const line = spec.rescuedQuip ?? spec.encounterQuips[0] ?? 'Rescued!';
    logic.state = 'rescued';
    logic.quipCount += 1;
    logic.lastQuip = line;
    logic.cooldownRemainingSec = spec.quipCooldownSec;
    const grantedPowerUp = spec.rewardPowerUp && !logic.rewardGranted ? spec.rewardPowerUp : null;
    if (grantedPowerUp) {
      logic.rewardGranted = true;
    }
    return {
      enteredEngulfed: false,
      enteredRescued: true,
      grantedPowerUp,
      emittedQuip: line,
      accentHex: PALETTE.crtBrightGreen,
    };
  }

  if (logic.state === 'calm' && inRangeOrBumped && spec.rewardPowerUp && !logic.rewardGranted) {
    logic.rewardGranted = true;
    const line = spec.encounterQuips[logic.encounterIndex % Math.max(1, spec.encounterQuips.length)] ?? null;
    if (line !== null) {
      logic.encounterIndex += 1;
      logic.quipCount += 1;
      logic.lastQuip = line;
      logic.cooldownRemainingSec = spec.quipCooldownSec;
    }
    return {
      enteredEngulfed: false,
      enteredRescued: false,
      grantedPowerUp: spec.rewardPowerUp,
      emittedQuip: line,
      accentHex: spec.accentHex,
    };
  }

  if (!inRangeOrBumped || logic.cooldownRemainingSec > 0) {
    return {
      enteredEngulfed: false,
      enteredRescued: false,
      grantedPowerUp: null,
      emittedQuip: null,
      accentHex: spec.accentHex,
    };
  }

  if (logic.state === 'engulfed') {
    logic.quipCount += 1;
    logic.lastQuip = spec.engulfedQuip;
    logic.cooldownRemainingSec = spec.quipCooldownSec;
    return {
      enteredEngulfed: false,
      enteredRescued: false,
      grantedPowerUp: null,
      emittedQuip: spec.engulfedQuip,
      accentHex: PALETTE.flameGold,
    };
  }

  if (spec.encounterQuips.length === 0) {
    return {
      enteredEngulfed: false,
      enteredRescued: false,
      grantedPowerUp: null,
      emittedQuip: null,
      accentHex: spec.accentHex,
    };
  }

  const line = spec.encounterQuips[logic.encounterIndex % spec.encounterQuips.length];
  logic.encounterIndex += 1;
  logic.quipCount += 1;
  logic.lastQuip = line;
  logic.cooldownRemainingSec = spec.quipCooldownSec;
  return {
    enteredEngulfed: false,
    enteredRescued: false,
    grantedPowerUp: null,
    emittedQuip: line,
    accentHex: spec.accentHex,
  };
}

/**
 * Interactive easter-egg cameo character/prop entity rendered above the fire layer (`depth = 6`)
 * so engulfed foreground flames and facial details read cleanly.
 */
export class CameoEntity {
  readonly id: string;

  private readonly scene: Phaser.Scene;
  private readonly placement: CameoPlacement;
  private readonly reducedMotion: boolean;
  private readonly centerX: number;
  private readonly centerY: number;
  private readonly quipX: number;
  private readonly quipY: number;
  private readonly sprite: Phaser.GameObjects.Sprite | null;
  private readonly logic: CameoLogicState = createCameoLogicState();
  private destroyed = false;

  constructor(scene: Phaser.Scene, placement: CameoPlacement, options?: CameoEntityOptions) {
    this.scene = scene;
    this.placement = placement;
    this.id = placement.cameoId;
    this.reducedMotion = options?.reducedMotion ?? false;

    const textureKey = resolveCameoTextureKey(placement.spec);
    const animCalmKey = resolveCameoCalmAnimKey(placement.spec);
    const { height: frameH } = getCameoFrameDimensions(placement.spec);
    const footprintBottomY = Math.round((placement.row + placement.spec.heightTiles) * TILE_SIZE);
    const spriteY = Math.round(footprintBottomY - frameH / 2);
    const spriteTopY = footprintBottomY - frameH;

    this.centerX = Math.round((placement.col + placement.spec.widthTiles / 2) * TILE_SIZE);
    this.centerY = Math.round((placement.row + placement.spec.heightTiles / 2) * TILE_SIZE);
    this.quipX = this.centerX;
    this.quipY = Math.max(18, Math.round(spriteTopY - 8));

    if (scene.textures.exists(textureKey)) {
      this.sprite = scene.add.sprite(this.centerX, spriteY, textureKey, 0).setDepth(6);
      if (!this.reducedMotion && scene.anims.exists(animCalmKey)) {
        this.sprite.play(animCalmKey);
      }
    } else {
      this.sprite = null;
    }
  }

  update(
    dtSec: number,
    playerPos: WorldPoint,
    fireEngine: CameoFireLookup | null,
    bumped: boolean = false,
  ): CameoStepResult {
    const spec = this.placement.spec;
    if (this.destroyed) {
      return {
        enteredEngulfed: false,
        enteredRescued: false,
        grantedPowerUp: null,
        emittedQuip: null,
        accentHex: spec.accentHex,
      };
    }

    const dist = Math.hypot(playerPos.x - this.centerX, playerPos.y - this.centerY);
    const inRangeOrBumped = bumped || dist <= spec.encounterRadiusPx;
    const touchingFlame = isCameoTouchingFlame(this.placement, fireEngine);

    const res = stepCameoLogic(this.logic, spec, dtSec, inRangeOrBumped, touchingFlame);

    const animEngulfedKey = resolveCameoEngulfedAnimKey(spec);
    if (res.enteredEngulfed && this.sprite && this.scene.anims.exists(animEngulfedKey)) {
      if (!this.reducedMotion) {
        this.sprite.play(animEngulfedKey);
      } else {
        this.sprite.stop();
        const anim = this.scene.anims.get(animEngulfedKey);
        const firstFrame = anim?.frames[0]?.textureFrame;
        if (firstFrame !== undefined) {
          this.sprite.setFrame(firstFrame);
        }
      }
    }

    if (res.enteredRescued && this.sprite) {
      this.sprite.setVisible(false);
      this.sprite.destroy();
    }

    if (res.emittedQuip !== null) {
      eventBus.emit('FLOATING_QUIP', {
        x: this.quipX,
        y: this.quipY,
        text: res.enteredRescued ? `+500 CAMEO RESCUED!\n${res.emittedQuip}` : res.emittedQuip,
        accentHex: res.accentHex,
      });
    }

    return res;
  }

  getState(): CameoState {
    return this.logic.state;
  }

  isEngulfed(): boolean {
    return this.logic.state === 'engulfed';
  }

  getQuipCount(): number {
    return this.logic.quipCount;
  }

  getLastQuip(): string | null {
    return this.logic.lastQuip;
  }

  getPlacement(): CameoPlacement {
    return this.placement;
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.sprite?.destroy();
  }
}
