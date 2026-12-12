import Phaser from 'phaser';
import { ensureFallbackTextures, preloadSprint3Assets } from '../art/assetLoader.ts';
import { generateCameoTextures } from '../art/cameoFactory.ts';
import { generateCartTextures } from '../art/cartFactory.ts';
import { generateDepartmentTiles } from '../art/departmentTiles.ts';
import { generateForkliftTextures } from '../art/forkliftFactory.ts';
import { generateLandmarkTextures } from '../art/landmarks.ts';
import { generateBootTextures } from '../art/textureFactory.ts';
import { generateVfxTextures, registerAllAnimations } from '../art/vfxFactory.ts';
import { SCENE_KEYS } from './keys.ts';

/**
 * Boot scene: preloads Sprint 3 PixelLab cast/portrait sheets, ensures procedural
 * fallbacks, builds department tilesets/landmarks/cart/VFX textures, registers
 * all animations, and transitions to TitleScene.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: SCENE_KEYS.BOOT });
  }

  preload(): void {
    preloadSprint3Assets(this);
  }

  create(): void {
    generateBootTextures(this);
    ensureFallbackTextures(this);
    generateDepartmentTiles(this);
    generateLandmarkTextures(this);
    generateCameoTextures(this);
    generateCartTextures(this);
    generateForkliftTextures(this);
    generateVfxTextures(this);
    registerAllAnimations(this);
    this.scene.start(SCENE_KEYS.TITLE);
  }
}
