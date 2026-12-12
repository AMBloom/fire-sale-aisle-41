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

export const CAMEO_SPECS: readonly CameoSpec[] = [];

/** Returns all cameo specs configured for `level`. */
export function getCameosForLevel(
  level: number,
  specs: readonly CameoSpec[] = CAMEO_SPECS,
): readonly CameoSpec[] {
  return specs.filter((spec) => spec.level === level);
}
