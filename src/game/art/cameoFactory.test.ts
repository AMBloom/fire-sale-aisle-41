import type Phaser from 'phaser';
import { afterEach, describe, expect, it } from 'vitest';
import type { CameoSpec } from '../data/cameos.ts';
import { generateCameoTextures } from './cameoFactory.ts';
import { installFakeArtEnvironment, type FakeArtEnvironment } from './fakeCanvas.testHelper.ts';
import { PALETTE } from './palette.ts';

interface RecordedAnimation {
  readonly key: string;
  readonly frames: readonly { readonly key: string; readonly frame: number }[];
  readonly frameRate: number;
  readonly repeat: number;
}

function attachFakeAnims(env: FakeArtEnvironment): {
  readonly scene: Phaser.Scene;
  readonly animations: RecordedAnimation[];
} {
  const animations: RecordedAnimation[] = [];
  const animMap = new Map<string, RecordedAnimation>();

  const anims = {
    exists: (key: string): boolean => animMap.has(key),
    generateFrameNumbers: (key: string, config: { start?: number; end?: number }) => {
      const start = config.start ?? 0;
      const end = config.end ?? start;
      const out: Array<{ key: string; frame: number }> = [];
      for (let frame = start; frame <= end; frame += 1) {
        out.push({ key, frame });
      }
      return out;
    },
    create: (config: RecordedAnimation) => {
      animMap.set(config.key, config);
      animations.push(config);
      return config;
    },
  };

  const scene = Object.assign({}, env.scene, { anims }) as unknown as Phaser.Scene;
  return { scene, animations };
}

let env: FakeArtEnvironment | null = null;

afterEach(() => {
  env?.restore();
  env = null;
});

describe('cameoFactory', () => {
  it('generates all 7 birthday cameos with exact frame dimensions and calm/engulfed animations', () => {
    env = installFakeArtEnvironment();
    const { scene, animations } = attachFakeAnims(env);

    generateCameoTextures(scene);

    expect(env.textures.map((t) => ({ key: t.key, width: t.width, height: t.height }))).toEqual([
      { key: 'cameo-kyle', width: 128, height: 48 },
      { key: 'cameo-evi', width: 256, height: 64 },
      { key: 'cameo-sam', width: 256, height: 64 },
      { key: 'cameo-melinda', width: 256, height: 64 },
      { key: 'cameo-andrew', width: 256, height: 64 },
      { key: 'cameo-jaga', width: 128, height: 48 },
      { key: 'cameo-karen', width: 128, height: 48 },
    ]);
    expect(animations).toHaveLength(14);
    expect(animations.some((a) => a.key === 'anim-cameo-sam-calm')).toBe(true);
    expect(animations.some((a) => a.key === 'anim-cameo-sam-engulfed')).toBe(true);
    expect(animations.some((a) => a.key === 'anim-cameo-melinda-calm')).toBe(true);
    expect(animations.some((a) => a.key === 'anim-cameo-andrew-engulfed')).toBe(true);
  });

  it('auto-generates 1x1 (32x48) and 2x2 (64x64) procedural spritesheets with convention keys and flames, idempotently', () => {
    env = installFakeArtEnvironment();
    const { scene, animations } = attachFakeAnims(env);

    const recipe1x1: CameoSpec = {
      id: 'melinda_keys',
      level: 2,
      placement: 'north_corner',
      widthTiles: 1,
      heightTiles: 1,
      solid: false,
      proceduralAppearance: {
        skin: 'warm',
        hairStyle: 'bun',
        hairColor: PALETTE.brandonHairBase,
        glasses: 'round',
        topColor: PALETTE.crtTeal,
        topAccentColor: PALETTE.crtMint,
        bottomColor: PALETTE.deepNavy,
        prop: 'synth',
        size: '1x1',
      },
      encounterRadiusPx: 56,
      quipCooldownSec: 4.5,
      encounterQuips: ['Drop the bass!'],
      engulfedQuip: 'Still on beat.',
      accentHex: PALETTE.crtMint,
    };

    const recipe2x2: CameoSpec = {
      id: 'mystery_guest',
      level: 4,
      placement: 'aisle_alcove',
      widthTiles: 2,
      heightTiles: 2,
      solid: true,
      proceduralAppearance: {
        skin: 'deep',
        hairStyle: 'curly',
        hairColor: PALETTE.brandonHairBase,
        hat: 'cap',
        hatColor: PALETTE.amberGold,
        facialHair: 'beard',
        topColor: PALETTE.hazardRed,
        bottomColor: PALETTE.rackDeep,
        prop: 'coffee',
        stand: 'booth',
        size: '2x2',
      },
      encounterRadiusPx: 64,
      quipCooldownSec: 4.5,
      encounterQuips: ['Bulk savings!'],
      engulfedQuip: 'Toasty.',
      accentHex: PALETTE.amberGold,
    };

    generateCameoTextures(scene, [recipe1x1, recipe2x2]);
    // Second call must be a no-op.
    generateCameoTextures(scene, [recipe1x1, recipe2x2]);

    expect(env.textures).toHaveLength(2);
    expect(env.textures[0]).toMatchObject({
      key: 'cameo-melinda-keys',
      kind: 'spritesheet',
      width: 128,
      height: 48,
    });
    expect(env.textures[1]).toMatchObject({
      key: 'cameo-mystery-guest',
      kind: 'spritesheet',
      width: 256,
      height: 64,
    });

    // Both recipes must draw flame palette colors on frames 2-3.
    expect(env.textures[0].trace.some((op) => op.includes(PALETTE.flameGold))).toBe(true);
    expect(env.textures[1].trace.some((op) => op.includes(PALETTE.flameCore))).toBe(true);

    expect(animations.map((a) => a.key)).toEqual([
      'anim-cameo-melinda-keys-calm',
      'anim-cameo-melinda-keys-engulfed',
      'anim-cameo-mystery-guest-calm',
      'anim-cameo-mystery-guest-engulfed',
    ]);
  });
});
