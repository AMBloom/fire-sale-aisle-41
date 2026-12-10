import type Phaser from 'phaser';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import type { FireEngine } from './FireEngine.ts';
import { FIRE_CODE, GREYBOX_TEXTURES, TILE_SIZE } from './types.ts';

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

/**
 * Lightweight Phaser sprite layer rendering smoldering embers and active flames
 * using dirty-tile updates from FireEngine.
 */
export class FireRenderer {
  private readonly scene: Phaser.Scene;
  private readonly fireEngine: FireEngine;
  private readonly cols: number;
  private readonly rows: number;
  private readonly depth: number;
  private readonly reducedMotion: boolean;

  private readonly sprites = new Map<number, Phaser.GameObjects.Image>();
  private readonly smolderSprites = new Map<number, Phaser.GameObjects.Image>();
  private readonly flameSprites = new Map<number, Phaser.GameObjects.Image>();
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

      if (code === FIRE_CODE.SMOLDER) {
        this.upsertSmolderSprite(idx, col, row);
      } else if (code === FIRE_CODE.FLAME) {
        this.upsertFlameSprite(idx, col, row);
      } else {
        this.removeSprite(idx);
      }
    }
  }

  /** Sync dirty tiles and animate lightweight smolder pulse & flame flicker. */
  update(elapsedSec: number): void {
    if (this.destroyed) {
      return;
    }

    this.sync();

    if (this.reducedMotion) {
      return;
    }

    for (const [idx, sprite] of this.smolderSprites) {
      const phase = (idx * 0.73) % (Math.PI * 2);
      const wave = 0.5 + 0.5 * Math.sin(elapsedSec * 4.2 + phase);
      sprite.setAlpha(0.55 + wave * 0.4);
    }

    const flickerTick = Math.floor(elapsedSec * 10);
    for (const [idx, sprite] of this.flameSprites) {
      const tintIndex = (flickerTick + idx) % FLAME_TINTS.length;
      sprite.setTint(FLAME_TINTS[tintIndex]);
      sprite.setFlipX(((flickerTick + idx * 3) & 1) === 1);
      const alphaWave = 0.86 + 0.14 * Math.sin(elapsedSec * 9.5 + idx * 1.13);
      sprite.setAlpha(alphaWave);
    }
  }

  /** Destroy all rendered fire sprites and rebuild from FireEngine's entire grid state. */
  reset(): void {
    if (this.destroyed) {
      return;
    }
    this.clearSprites();
    this.fireEngine.consumeDirtyTiles();

    for (let row = 0; row < this.rows; row += 1) {
      for (let col = 0; col < this.cols; col += 1) {
        const code = this.fireEngine.getTileCode(col, row);
        const idx = row * this.cols + col;
        if (code === FIRE_CODE.SMOLDER) {
          this.upsertSmolderSprite(idx, col, row);
        } else if (code === FIRE_CODE.FLAME) {
          this.upsertFlameSprite(idx, col, row);
        }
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

  private upsertSmolderSprite(idx: number, col: number, row: number): void {
    let sprite = this.sprites.get(idx);
    if (sprite) {
      this.flameSprites.delete(idx);
      sprite.setTexture(GREYBOX_TEXTURES.fireSmolder);
      sprite.setScale(1);
      sprite.setFlipX(false);
    } else {
      const x = col * TILE_SIZE + TILE_SIZE / 2;
      const y = row * TILE_SIZE + TILE_SIZE / 2;
      sprite = this.scene.add.image(x, y, GREYBOX_TEXTURES.fireSmolder);
      sprite.setScale(1);
      sprite.setDepth(this.depth);
      this.sprites.set(idx, sprite);
    }

    sprite.setTint(SMOLDER_TINT);
    sprite.setAlpha(0.75);
    this.smolderSprites.set(idx, sprite);
  }

  private upsertFlameSprite(idx: number, col: number, row: number): void {
    let sprite = this.sprites.get(idx);
    if (sprite) {
      this.smolderSprites.delete(idx);
      sprite.setTexture(GREYBOX_TEXTURES.fireFlame);
      sprite.setScale(1);
    } else {
      const x = col * TILE_SIZE + TILE_SIZE / 2;
      const y = row * TILE_SIZE + TILE_SIZE / 2;
      sprite = this.scene.add.image(x, y, GREYBOX_TEXTURES.fireFlame);
      sprite.setScale(1);
      sprite.setDepth(this.depth);
      this.sprites.set(idx, sprite);
    }

    sprite.setTint(STATIC_FLAME_TINT);
    sprite.setAlpha(1);
    sprite.setFlipX(false);
    this.flameSprites.set(idx, sprite);
  }

  private removeSprite(idx: number): void {
    const sprite = this.sprites.get(idx);
    if (!sprite) {
      return;
    }
    sprite.destroy();
    this.sprites.delete(idx);
    this.smolderSprites.delete(idx);
    this.flameSprites.delete(idx);
  }

  private clearSprites(): void {
    for (const sprite of this.sprites.values()) {
      sprite.destroy();
    }
    this.sprites.clear();
    this.smolderSprites.clear();
    this.flameSprites.clear();
  }
}
