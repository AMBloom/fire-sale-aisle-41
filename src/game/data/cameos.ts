import { ANIM_KEYS, SPRITE_KEYS } from '../art/assetKeys.ts';
import { PALETTE } from '../art/palette.ts';

export type CameoPlacementStrategy = 'fast_burn_corner' | 'north_corner' | 'aisle_alcove';

/**
 * Declarative specification for an optional easter-egg cameo NPC / prop (#112).
 * Adding a new cameo requires only a texture generator entry and a spec in `CAMEO_SPECS`.
 */
export interface CameoSpec {
  readonly id: string;
  readonly level: number;
  readonly placement: CameoPlacementStrategy;
  readonly widthTiles: 1 | 2;
  readonly heightTiles: 1 | 2;
  readonly solid: boolean;
  readonly spriteKey: string;
  readonly animCalmKey?: string;
  readonly animEngulfedKey?: string;
  readonly encounterRadiusPx: number;
  readonly quipCooldownSec: number;
  readonly encounterQuips: readonly string[];
  readonly engulfedQuip: string;
  readonly accentHex: string;
}

export const CAMEO_SPECS: readonly CameoSpec[] = [
  {
    id: 'sam_reeves',
    level: 3,
    placement: 'fast_burn_corner',
    widthTiles: 2,
    heightTiles: 2,
    solid: true,
    spriteKey: SPRITE_KEYS.cameoSam,
    animCalmKey: ANIM_KEYS.cameoSamCalm,
    animEngulfedKey: ANIM_KEYS.cameoSamEngulfed,
    encounterRadiusPx: 64,
    quipCooldownSec: 4.5,
    encounterQuips: [
      'We should rewrite this in Rust.',
      'Zero-copy cart physics in Rust?',
      'Okay, Gemini 4 Neon > Opus 5.5.',
      "Don't merge with red e2e, Brandon!",
    ],
    engulfedQuip: 'This is fine...',
    accentHex: PALETTE.crtMint,
  },
];

/** Returns all cameo specs configured for `level`. */
export function getCameosForLevel(
  level: number,
  specs: readonly CameoSpec[] = CAMEO_SPECS,
): readonly CameoSpec[] {
  return specs.filter((spec) => spec.level === level);
}
