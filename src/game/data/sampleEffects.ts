import type { ActiveSampleModifier } from '../../state/store.ts';
import type { Rng } from '../../util/Rng.ts';
import type { ComputedCartModifiers, SampleEffectId, SampleEffectSpec } from './types.ts';

export const SAMPLE_EFFECT_SPECS: Readonly<Record<SampleEffectId, SampleEffectSpec>> = {
  espresso_bite: {
    id: 'espresso_bite',
    name: 'Suspiciously Warm Espresso Bite',
    kind: 'buff',
    durationSec: 7,
    shortTag: 'ESPRESSO +30%',
    quip: 'Third-degree roast! Totally legal energy!',
  },
  aloe_shield: {
    id: 'aloe_shield',
    name: '3-Gallon Cold-Pressed Aloe Sample',
    kind: 'buff',
    durationSec: 6,
    shortTag: 'ALOE FIREPROOF',
    quip: 'Flame-retardant and moisturizer-compliant!',
  },
  catnip_gouda: {
    id: 'catnip_gouda',
    name: 'Artisanal Catnip Gouda',
    kind: 'buff',
    durationSec: 10,
    shortTag: 'CATNIP MAGNET',
    quip: 'Imported wheel! Every feline within 10 aisles smells it!',
  },
  foam_extinguisher: {
    id: 'foam_extinguisher',
    name: 'Bulk Foam Fire-Extinguisher Taste',
    kind: 'buff',
    durationSec: 0,
    shortTag: 'FOAM BLAST',
    quip: 'Minty chemical foam! Blasts a safe lane through flames!',
  },
  wobbly_wheel: {
    id: 'wobbly_wheel',
    name: 'Wobbly Front-Wheel Curse',
    kind: 'nerf',
    durationSec: 7,
    shortTag: 'WOBBLY WHEEL',
    quip: 'That front-left caster is filing a grievance!',
  },
  sample_coma: {
    id: 'sample_coma',
    name: '12-Toothpick Sample Coma',
    kind: 'nerf',
    durationSec: 5,
    shortTag: 'SAMPLE COMA',
    quip: 'Too many mini-quiches... hit SPACE Drift to shake it off!',
  },
  coupon_pursuit: {
    id: 'coupon_pursuit',
    name: 'Coupon Pitch Pursuit',
    kind: 'nerf',
    durationSec: 6,
    shortTag: 'COUPON CHASE',
    quip: 'Excuse me sir, sign this wholesale waiver while running!',
  },
  reversed_aisles: {
    id: 'reversed_aisles',
    name: 'Reversed Aisles',
    kind: 'nerf',
    durationSec: 4.5,
    shortTag: 'REVERSED!',
    quip: 'Wait—where is the exit?! Controls flipped!',
  },
} as const;

export const SAMPLE_EFFECT_LIST: readonly SampleEffectSpec[] = [
  SAMPLE_EFFECT_SPECS.espresso_bite,
  SAMPLE_EFFECT_SPECS.aloe_shield,
  SAMPLE_EFFECT_SPECS.catnip_gouda,
  SAMPLE_EFFECT_SPECS.foam_extinguisher,
  SAMPLE_EFFECT_SPECS.wobbly_wheel,
  SAMPLE_EFFECT_SPECS.sample_coma,
  SAMPLE_EFFECT_SPECS.coupon_pursuit,
  SAMPLE_EFFECT_SPECS.reversed_aisles,
];

const BUFF_EFFECTS: readonly SampleEffectSpec[] = SAMPLE_EFFECT_LIST.filter((spec) => spec.kind === 'buff');
const NERF_EFFECTS: readonly SampleEffectSpec[] = SAMPLE_EFFECT_LIST.filter((spec) => spec.kind === 'nerf');

const MAX_CATS = 3;
const SPEED_BONUS_PER_CAT = 0.12;
const ESPRESSO_SPEED_MULTIPLIER = 1.3;
const SAMPLE_COMA_SPEED_MULTIPLIER = 0.75;
const PURSUIT_SNAG_SPEED_MULTIPLIER = 0.72;
const MIN_SPEED_MULTIPLIER = 0.35;
const MAX_SPEED_MULTIPLIER = 2.5;
const WOBBLY_LATERAL_PULL_X = -48;

/**
 * Looks up a Free Sample Roulette specification by ID.
 */
export function getSampleEffectSpec(id: string): SampleEffectSpec | undefined {
  if (!Object.prototype.hasOwnProperty.call(SAMPLE_EFFECT_SPECS, id)) {
    return undefined;
  }
  return SAMPLE_EFFECT_SPECS[id as SampleEffectId];
}

/**
 * Computes buff probability for the given campaign level:
 * 60% on Levels 1..3, shifting linearly to 50% by Level 7.
 */
export function getBuffProbabilityForLevel(level: number): number {
  if (!Number.isFinite(level) || level <= 3) {
    return 0.6;
  }
  if (level >= 7) {
    return 0.5;
  }
  return 0.6 - ((level - 3) / 4) * 0.1;
}

/**
 * Deterministically rolls a Free Sample Roulette effect using the level's buff/nerf curve.
 */
export function rollSampleEffect(level: number, rng: Rng): SampleEffectSpec {
  const pool = rng.chance(getBuffProbabilityForLevel(level)) ? BUFF_EFFECTS : NERF_EFFECTS;
  return rng.pick(pool);
}

/**
 * Aggregates rescued-cat speed bonuses, active sample modifiers, and elder pursuit snags
 * into cart physics and gameplay modifier flags.
 */
export function computeCartModifiersFromState(
  catsRescued: number,
  activeModifiers: readonly ActiveSampleModifier[],
  hasPursuitSnag: boolean,
): ComputedCartModifiers {
  const clampedCats = Number.isFinite(catsRescued)
    ? Math.max(0, Math.min(MAX_CATS, Math.trunc(catsRescued)))
    : 0;

  let speedMultiplier = 1 + clampedCats * SPEED_BONUS_PER_CAT;
  let invertInput = false;
  let lateralPullX = 0;
  let isFireproof = false;
  let hasCatnipMagnet = false;
  let hasCaffeineJitter = false;

  for (const mod of activeModifiers) {
    if (mod.remainingSec <= 0) {
      continue;
    }
    switch (mod.effectId) {
      case 'espresso_bite':
        speedMultiplier *= ESPRESSO_SPEED_MULTIPLIER;
        hasCaffeineJitter = true;
        break;
      case 'aloe_shield':
        isFireproof = true;
        break;
      case 'catnip_gouda':
        hasCatnipMagnet = true;
        break;
      case 'wobbly_wheel':
        lateralPullX = WOBBLY_LATERAL_PULL_X;
        break;
      case 'sample_coma':
        speedMultiplier *= SAMPLE_COMA_SPEED_MULTIPLIER;
        break;
      case 'reversed_aisles':
        invertInput = true;
        break;
      default:
        break;
    }
  }

  if (hasPursuitSnag) {
    speedMultiplier *= PURSUIT_SNAG_SPEED_MULTIPLIER;
  }

  speedMultiplier = Math.max(MIN_SPEED_MULTIPLIER, Math.min(MAX_SPEED_MULTIPLIER, speedMultiplier));

  return {
    speedMultiplier,
    invertInput,
    lateralPullX,
    isFireproof,
    hasCatnipMagnet,
    hasCaffeineJitter,
  };
}
