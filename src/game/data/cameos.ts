import { ANIM_KEYS, SPRITE_KEYS } from '../art/assetKeys.ts';
import { PALETTE, type PaletteHex } from '../art/palette.ts';
import type { PowerUpId } from './powerUps.ts';

export type CameoPlacementStrategy = 'fast_burn_corner' | 'north_corner' | 'aisle_alcove';

export interface CameoColorRamp {
  readonly highlight: PaletteHex;
  readonly base: PaletteHex;
  readonly shadow: PaletteHex;
}

export type CameoSkinPreset = 'light' | 'warm' | 'medium' | 'deep';
export type CameoHairStyle = 'short' | 'parted' | 'long' | 'curly' | 'bun' | 'bald';
export type CameoGlassesStyle = 'none' | 'round' | 'thick' | 'shades';
export type CameoHatStyle = 'none' | 'cap' | 'beanie' | 'headband' | 'chef';
export type CameoFacialHairStyle = 'none' | 'mustache' | 'stubble' | 'beard';
export type CameoPropStyle =
  'none' | 'coffee' | 'clipboard' | 'synth' | 'guitar' | 'cat_plush' | 'wine' | 'camera' | 'book';
export type CameoStandStyle = 'none' | 'table' | 'booth' | 'desk';

/**
 * Declarative procedural appearance recipe for zero-boilerplate cameos.
 * Locked strictly to `PALETTE` hex values and integer `1x1` (`32x48`) or `2x2` (`64x64`) frames.
 */
export interface CameoProceduralAppearance {
  readonly skin: CameoSkinPreset | CameoColorRamp;
  readonly hairStyle: CameoHairStyle;
  readonly hairColor: PaletteHex | CameoColorRamp;
  readonly glasses?: CameoGlassesStyle;
  readonly hat?: CameoHatStyle;
  readonly hatColor?: PaletteHex;
  readonly facialHair?: CameoFacialHairStyle;
  readonly topColor: PaletteHex;
  readonly topAccentColor?: PaletteHex;
  readonly bottomColor: PaletteHex;
  readonly shoeColor?: PaletteHex;
  readonly prop?: CameoPropStyle;
  readonly stand?: CameoStandStyle;
  readonly standColor?: PaletteHex;
  readonly size?: '1x1' | '2x2';
}

/**
 * Declarative specification for an optional easter-egg cameo NPC / prop (#112).
 * Adding a new cameo requires only a spec entry in `CAMEO_SPECS` with `proceduralAppearance`.
 */
export interface CameoSpec {
  readonly id: string;
  readonly level: number;
  readonly placement: CameoPlacementStrategy;
  readonly widthTiles: 1 | 2;
  readonly heightTiles: 1 | 2;
  readonly solid: boolean;
  readonly spriteKey?: string;
  readonly animCalmKey?: string;
  readonly animEngulfedKey?: string;
  readonly proceduralAppearance?: CameoProceduralAppearance;
  readonly encounterRadiusPx: number;
  readonly quipCooldownSec: number;
  readonly encounterQuips: readonly string[];
  readonly engulfedQuip: string;
  readonly accentHex: string;
  /** Optional: encountering while calm rescues the cameo (+500 score, clears solid tiles). */
  readonly rescuable?: boolean;
  readonly rescuedQuip?: string;
  /** Optional: encountering while calm grants this Slot 3 power-up once per level. */
  readonly rewardPowerUp?: PowerUpId;
}

interface LegacyCameoKeys {
  readonly texture: string;
  readonly calm: string;
  readonly engulfed: string;
}

const LEGACY_CAMEO_KEYS: Readonly<Record<string, LegacyCameoKeys>> = {
  sam_reeves: {
    texture: SPRITE_KEYS.cameoSam,
    calm: ANIM_KEYS.cameoSamCalm,
    engulfed: ANIM_KEYS.cameoSamEngulfed,
  },
};

function slugifyCameoId(id: string): string {
  return id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Convention-based spritesheet texture key for a cameo id (preserving legacy `sam_reeves`). */
export function getCameoTextureKey(id: string): string {
  return LEGACY_CAMEO_KEYS[id]?.texture ?? `cameo-${slugifyCameoId(id)}`;
}

/** Convention-based calm animation key for a cameo id (preserving legacy `sam_reeves`). */
export function getCameoCalmAnimKey(id: string): string {
  return LEGACY_CAMEO_KEYS[id]?.calm ?? `anim-cameo-${slugifyCameoId(id)}-calm`;
}

/** Convention-based engulfed animation key for a cameo id (preserving legacy `sam_reeves`). */
export function getCameoEngulfedAnimKey(id: string): string {
  return LEGACY_CAMEO_KEYS[id]?.engulfed ?? `anim-cameo-${slugifyCameoId(id)}-engulfed`;
}

export function resolveCameoTextureKey(spec: Pick<CameoSpec, 'id' | 'spriteKey'>): string {
  return spec.spriteKey ?? getCameoTextureKey(spec.id);
}

export function resolveCameoCalmAnimKey(spec: Pick<CameoSpec, 'id' | 'animCalmKey'>): string {
  return spec.animCalmKey ?? getCameoCalmAnimKey(spec.id);
}

export function resolveCameoEngulfedAnimKey(spec: Pick<CameoSpec, 'id' | 'animEngulfedKey'>): string {
  return spec.animEngulfedKey ?? getCameoEngulfedAnimKey(spec.id);
}

/** Resolves integer spritesheet frame dimensions (`32x48` for `1x1`, `64x64` for `2x2`). */
export function getCameoFrameDimensions(
  spec: Pick<CameoSpec, 'widthTiles' | 'heightTiles' | 'proceduralAppearance'>,
): { readonly width: number; readonly height: number } {
  const isLarge = spec.proceduralAppearance?.size
    ? spec.proceduralAppearance.size === '2x2'
    : spec.widthTiles === 2 || spec.heightTiles === 2;
  return isLarge ? { width: 64, height: 64 } : { width: 32, height: 48 };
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
