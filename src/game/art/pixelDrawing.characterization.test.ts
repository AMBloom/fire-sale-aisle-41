import { afterEach, describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import { ensureFallbackTextures } from './assetLoader.ts';
import { generateCartTextures } from './cartFactory.ts';
import { generateForkliftTextures } from './forkliftFactory.ts';
import { generateBootTextures, generateWarehouseTextures } from './textureFactory.ts';
import { hashTextures, installFakeArtEnvironment, type FakeArtEnvironment } from './fakeCanvas.testHelper.ts';

/**
 * Characterization test (#33): pins the exact canvas calls each procedural art factory makes, so the
 * pixel-helper consolidation can show it draws the same thing. It records every fillStyle, fillRect
 * and other context call per texture and hashes the lot.
 *
 * It cannot see what the GPU does with those calls; a title-screen comparison covers that.
 */

const FACTORIES: ReadonlyArray<readonly [string, (scene: Phaser.Scene) => void, string]> = [
  ['cart', generateCartTextures, '6686e1db'],
  ['forklift', generateForkliftTextures, '18f84be6'],
  ['fallback (Brandon, cats, elder, portraits)', ensureFallbackTextures, '7519f7c8'],
  ['boot', generateBootTextures, '1d62bcd5'],
  ['warehouse greybox', generateWarehouseTextures, 'd80e5623'],
];

let env: FakeArtEnvironment | null = null;

afterEach(() => {
  env?.restore();
  env = null;
});

describe('procedural art drawing (characterization)', () => {
  for (const [name, generate, expected] of FACTORIES) {
    it(`${name}: draws exactly the same calls`, () => {
      env = installFakeArtEnvironment();
      generate(env.scene);
      expect(env.textures.length).toBeGreaterThan(0);
      expect(env.textures.every((t) => t.trace.length > 0)).toBe(true);
      expect(hashTextures(env.textures)).toBe(expected);
    });
  }
});
