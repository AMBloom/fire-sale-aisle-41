import type Phaser from 'phaser';
import { ANIM_KEYS, SPRITE_KEYS } from '../art/assetKeys.ts';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import type { FireEngine } from './FireEngine.ts';
import { FIRE_CODE, GREYBOX_TEXTURES, TILE_SIZE, type FireCode } from './types.ts';

export interface FireRendererOptions {
  readonly depth?: number;
  readonly reducedMotion?: boolean;
}

const DEFAULT_FIRE_DEPTH = 4;

const FLAME_TINTS: readonly number[] = [
  toColorNumber(PALETTE.flameGold),
  toColorNumber(PALETTE.flameOrange),
  toColorNumber(PALETTE.flameRedOrange),
  toColorNumber(PALETTE.flameCore),
];

const STATIC_FLAME_TINT = toColorNumber(PALETTE.flameOrange);
const SMOLDER_TINT = toColorNumber(PALETTE.amberGold);
const WET_FALLBACK_TINT = toColorNumber(PALETTE.crtTeal);

/**
 * Lightweight Phaser sprite layer rendering smoldering embers, roaring flames,
 * and wet sprinkler puddles using dirty-tile updates from FireEngine.
 */
export class FireRenderer {
  private readonly scene: Phaser.Scene;
  private readonly fireEngine: FireEngine;
  private readonly cols: number;
  private readonly rows: number;
  private readonly depth: number;
  private readonly reducedMotion: boolean;

  private readonly sprites = new Map<number, Phaser.GameObjects.Sprite>();
  private readonly activeStates = new Map<number, FireCode>();
  private readonly fallbackSmolderSprites = new Map<number, Phaser.GameObjects.Sprite>();
  private readonly fallbackFlameSprites = new Map<number, Phaser.GameObjects.Sprite>();
  private destroyed = false;

  constructor(
    scene: Phaser.Scene,
    fireEngine: FireEngine,
    cols: number,
    rows: number,
    options?: FireRendererOptions,
  ) {
    this.scene = scene;
    this.fireEngine = fireEngine;
    this.cols = cols;
    this.rows = rows;
    this.depth = options?.depth ?? DEFAULT_FIRE_DEPTH;
    this.reducedMotion = options?.reducedMotion ?? false;

    this.sync();
  }

  /** Consume FireEngine dirty tiles and create, update, or destroy tile sprites. */
  sync(): void {
    if (this.destroyed) {
      return;
    }

    const dirtyIndices = this.fireEngine.consumeDirtyTiles();
    const maxIndex = this.cols * this.rows;

    for (let i = 0; i < dirtyIndices.length; i += 1) {
      const idx = dirtyIndices[i];
      if (idx < 0 || idx >= maxIndex) {
        continue;
      }

      const col = idx % this.cols;
      const row = Math.floor(idx / this.cols);
      const code = this.fireEngine.getTileCode(col, row);
      this.applyTileCode(idx, col, row, code);
    }
  }

  /** Sync dirty tiles and animate fallback greybox flicker when animated VFX textures are absent. */
  update(elapsedSec: number): void {
    if (this.destroyed) {
      return;
    }

    this.sync();

    if (this.reducedMotion) {
      return;
    }

    for (const [idx, sprite] of this.fallbackSmolderSprites) {
      const phase = (idx * 0.73) % (Math.PI * 2);
      const wave = 0.5 + 0.5 * Math.sin(elapsedSec * 4.2 + phase);
      sprite.setAlpha(0.55 + wave * 0.4);
    }

    if (this.fallbackFlameSprites.size > 0) {
      const flickerTick = Math.floor(elapsedSec * 10);
      for (const [idx, sprite] of this.fallbackFlameSprites) {
        const tintIndex = (flickerTick + idx) % FLAME_TINTS.length;
        sprite.setTint(FLAME_TINTS[tintIndex]);
        sprite.setFlipX(((flickerTick + idx * 3) & 1) === 1);
        const alphaWave = 0.86 + 0.14 * Math.sin(elapsedSec * 9.5 + idx * 1.13);
        sprite.setAlpha(alphaWave);
      }
    }
  }

  /** Destroy all rendered fire/wet sprites and rebuild from FireEngine's entire grid state. */
  reset(): void {
    if (this.destroyed) {
      return;
    }
    this.clearSprites();
    this.fireEngine.consumeDirtyTiles();

    for (let row = 0; row < this.rows; row += 1) {
      for (let col = 0; col < this.cols; col += 1) {
        const code = this.fireEngine.getTileCode(col, row);
        if (code === FIRE_CODE.CLEAR) {
          continue;
        }
        const idx = row * this.cols + col;
        this.applyTileCode(idx, col, row, code);
      }
    }
  }

  /** Idempotently destroy all sprites and clear internal maps. */
  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.clearSprites();
    this.destroyed = true;
  }

  private applyTileCode(idx: number, col: number, row: number, code: FireCode): void {
    if (code === FIRE_CODE.CLEAR) {
      this.removeSprite(idx);
      return;
    }
    if (this.activeStates.get(idx) === code && this.sprites.has(idx)) {
      return;
    }

    if (code === FIRE_CODE.SMOLDER) {
      this.upsertSmolderSprite(idx, col, row);
    } else if (code === FIRE_CODE.FLAME) {
      this.upsertFlameSprite(idx, col, row);
    } else if (code === FIRE_CODE.WET) {
      this.upsertWetSprite(idx, col, row);
    }
  }

  private getOrCreateSprite(
    idx: number,
    col: number,
    row: number,
    initialTexture: string,
  ): Phaser.GameObjects.Sprite {
    let sprite = this.sprites.get(idx);
    if (!sprite) {
      const x = col * TILE_SIZE + TILE_SIZE / 2;
      const y = row * TILE_SIZE + TILE_SIZE / 2;
      sprite = this.scene.add.sprite(x, y, initialTexture);
      sprite.setScale(1);
      this.sprites.set(idx, sprite);
    }
    return sprite;
  }

  private playOrPauseAnimation(sprite: Phaser.GameObjects.Sprite, animKey: string, startFrame: number): void {
    if (!this.reducedMotion && this.scene.anims.exists(animKey)) {
      sprite.play({ key: animKey, startFrame });
    } else {
      sprite.stop();
      sprite.setFrame(0);
    }
  }

  private upsertSmolderSprite(idx: number, col: number, row: number): void {
    this.fallbackFlameSprites.delete(idx);
    this.fallbackSmolderSprites.delete(idx);

    const hasAnimatedVfx = this.scene.textures.exists(SPRITE_KEYS.vfxSmolder);
    const textureKey = hasAnimatedVfx ? SPRITE_KEYS.vfxSmolder : GREYBOX_TEXTURES.fireSmolder;
    const sprite = this.getOrCreateSprite(idx, col, row, textureKey);

    sprite.setDepth(this.depth);
    sprite.setScale(1);
    sprite.setFlipX(false);

    if (hasAnimatedVfx) {
      sprite.setTexture(SPRITE_KEYS.vfxSmolder, 0);
      sprite.clearTint();
      sprite.setAlpha(1);
      this.playOrPauseAnimation(sprite, ANIM_KEYS.vfxSmolder, idx % 4);
    } else {
      sprite.stop();
      sprite.setTexture(GREYBOX_TEXTURES.fireSmolder);
      sprite.setTint(SMOLDER_TINT);
      sprite.setAlpha(0.75);
      this.fallbackSmolderSprites.set(idx, sprite);
    }

    this.activeStates.set(idx, FIRE_CODE.SMOLDER);
  }

  private upsertFlameSprite(idx: number, col: number, row: number): void {
    this.fallbackSmolderSprites.delete(idx);
    this.fallbackFlameSprites.delete(idx);

    const hasAnimatedVfx = this.scene.textures.exists(SPRITE_KEYS.vfxFlame);
    const textureKey = hasAnimatedVfx ? SPRITE_KEYS.vfxFlame : GREYBOX_TEXTURES.fireFlame;
    const sprite = this.getOrCreateSprite(idx, col, row, textureKey);

    sprite.setDepth(this.depth);
    sprite.setScale(1);
    sprite.setFlipX(false);

    if (hasAnimatedVfx) {
      sprite.setTexture(SPRITE_KEYS.vfxFlame, 0);
      sprite.clearTint();
      sprite.setAlpha(1);
      this.playOrPauseAnimation(sprite, ANIM_KEYS.vfxFlame, idx % 4);
    } else {
      sprite.stop();
      sprite.setTexture(GREYBOX_TEXTURES.fireFlame);
      sprite.setTint(STATIC_FLAME_TINT);
      sprite.setAlpha(1);
      this.fallbackFlameSprites.set(idx, sprite);
    }

    this.activeStates.set(idx, FIRE_CODE.FLAME);
  }

  private upsertWetSprite(idx: number, col: number, row: number): void {
    this.fallbackSmolderSprites.delete(idx);
    this.fallbackFlameSprites.delete(idx);

    const wetDepth = Math.max(1, this.depth - 1);
    const hasAnimatedVfx = this.scene.textures.exists(SPRITE_KEYS.vfxWet);
    if (!hasAnimatedVfx && !this.scene.textures.exists(GREYBOX_TEXTURES.floor)) {
      this.removeSprite(idx);
      return;
    }

    const textureKey = hasAnimatedVfx ? SPRITE_KEYS.vfxWet : GREYBOX_TEXTURES.floor;
    const sprite = this.getOrCreateSprite(idx, col, row, textureKey);

    sprite.setDepth(wetDepth);
    sprite.setScale(1);
    sprite.setFlipX(false);

    if (hasAnimatedVfx) {
      sprite.setTexture(SPRITE_KEYS.vfxWet, 0);
      sprite.clearTint();
      sprite.setAlpha(1);
      this.playOrPauseAnimation(sprite, ANIM_KEYS.vfxWet, idx % 2);
    } else {
      sprite.stop();
      sprite.setTexture(GREYBOX_TEXTURES.floor);
      sprite.setTint(WET_FALLBACK_TINT);
      sprite.setAlpha(0.75);
    }

    this.activeStates.set(idx, FIRE_CODE.WET);
  }

  private removeSprite(idx: number): void {
    const sprite = this.sprites.get(idx);
    if (sprite) {
      sprite.destroy();
      this.sprites.delete(idx);
    }
    this.activeStates.delete(idx);
    this.fallbackSmolderSprites.delete(idx);
    this.fallbackFlameSprites.delete(idx);
  }

  private clearSprites(): void {
    for (const sprite of this.sprites.values()) {
      sprite.destroy();
    }
    this.sprites.clear();
    this.activeStates.clear();
    this.fallbackSmolderSprites.clear();
    this.fallbackFlameSprites.clear();
  }
}
