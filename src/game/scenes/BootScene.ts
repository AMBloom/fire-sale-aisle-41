import Phaser from 'phaser';
import { generateBootTextures } from '../art/textureFactory.ts';
import { SCENE_KEYS } from './keys.ts';

/**
 * Minimal Sprint 0 boot scene: generates procedural pixel textures
 * and immediately transitions to TitleScene.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: SCENE_KEYS.BOOT });
  }

  create(): void {
    generateBootTextures(this);
    this.scene.start(SCENE_KEYS.TITLE);
  }
}
