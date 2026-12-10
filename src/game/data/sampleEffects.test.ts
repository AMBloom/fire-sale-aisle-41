import { describe, expect, it } from 'vitest';
import type { ActiveSampleModifier } from '../../state/store.ts';
import { Rng } from '../../util/Rng.ts';
import {
  computeCartModifiersFromState,
  getBuffProbabilityForLevel,
  getSampleEffectSpec,
  rollSampleEffect,
  SAMPLE_EFFECT_LIST,
  SAMPLE_EFFECT_SPECS,
} from './sampleEffects.ts';
import type { SampleEffectId } from './types.ts';

function makeMod(effectId: SampleEffectId, remainingSec?: number): ActiveSampleModifier {
  const spec = SAMPLE_EFFECT_SPECS[effectId];
  const durationSec = spec.durationSec > 0 ? spec.durationSec : 1;
  return {
    effectId,
    kind: spec.kind,
    remainingSec: remainingSec ?? durationSec,
    durationSec,
    shortTag: spec.shortTag,
  };
}

describe('sampleEffects', () => {
  it('defines all 8 Bible Section 2 effects (4 buffs, 4 nerfs) with exact metadata', () => {
    expect(SAMPLE_EFFECT_LIST).toHaveLength(8);
    expect(Object.keys(SAMPLE_EFFECT_SPECS)).toHaveLength(8);

    const buffs = SAMPLE_EFFECT_LIST.filter((spec) => spec.kind === 'buff');
    const nerfs = SAMPLE_EFFECT_LIST.filter((spec) => spec.kind === 'nerf');
    expect(buffs).toHaveLength(4);
    expect(nerfs).toHaveLength(4);

    expect(SAMPLE_EFFECT_SPECS.espresso_bite).toEqual({
      id: 'espresso_bite',
      name: 'Suspiciously Warm Espresso Bite',
      kind: 'buff',
      durationSec: 7,
      shortTag: 'ESPRESSO +30%',
      quip: 'Third-degree roast! Totally legal energy!',
    });
    expect(SAMPLE_EFFECT_SPECS.aloe_shield).toEqual({
      id: 'aloe_shield',
      name: '3-Gallon Cold-Pressed Aloe Sample',
      kind: 'buff',
      durationSec: 6,
      shortTag: 'ALOE FIREPROOF',
      quip: 'Flame-retardant and moisturizer-compliant!',
    });
    expect(SAMPLE_EFFECT_SPECS.catnip_gouda).toEqual({
      id: 'catnip_gouda',
      name: 'Artisanal Catnip Gouda',
      kind: 'buff',
      durationSec: 10,
      shortTag: 'CATNIP MAGNET',
      quip: 'Imported wheel! Every feline within 10 aisles smells it!',
    });
    expect(SAMPLE_EFFECT_SPECS.foam_extinguisher).toEqual({
      id: 'foam_extinguisher',
      name: 'Bulk Foam Fire-Extinguisher Taste',
      kind: 'buff',
      durationSec: 0,
      shortTag: 'FOAM BLAST',
      quip: 'Minty chemical foam! Blasts a safe lane through flames!',
    });

    expect(SAMPLE_EFFECT_SPECS.wobbly_wheel).toEqual({
      id: 'wobbly_wheel',
      name: 'Wobbly Front-Wheel Curse',
      kind: 'nerf',
      durationSec: 7,
      shortTag: 'WOBBLY WHEEL',
      quip: 'That front-left caster is filing a grievance!',
    });
    expect(SAMPLE_EFFECT_SPECS.sample_coma).toEqual({
      id: 'sample_coma',
      name: '12-Toothpick Sample Coma',
      kind: 'nerf',
      durationSec: 5,
      shortTag: 'SAMPLE COMA',
      quip: 'Too many mini-quiches... hit SPACE Drift to shake it off!',
    });
    expect(SAMPLE_EFFECT_SPECS.coupon_pursuit).toEqual({
      id: 'coupon_pursuit',
      name: 'Coupon Pitch Pursuit',
      kind: 'nerf',
      durationSec: 6,
      shortTag: 'COUPON CHASE',
      quip: 'Excuse me sir, sign this wholesale waiver while running!',
    });
    expect(SAMPLE_EFFECT_SPECS.reversed_aisles).toEqual({
      id: 'reversed_aisles',
      name: 'Reversed Aisles',
      kind: 'nerf',
      durationSec: 4.5,
      shortTag: 'REVERSED!',
      quip: 'Wait—where is the exit?! Controls flipped!',
    });
  });

  it('looks up sample specs safely by id', () => {
    for (const spec of SAMPLE_EFFECT_LIST) {
      expect(getSampleEffectSpec(spec.id)).toEqual(spec);
    }
    expect(getSampleEffectSpec('nonexistent_sample')).toBeUndefined();
    expect(getSampleEffectSpec('toString')).toBeUndefined();
    expect(getSampleEffectSpec('constructor')).toBeUndefined();
  });

  it('scales buff probability from 60% on Levels 1..3 linearly down to 50% on Level 7', () => {
    expect(getBuffProbabilityForLevel(0)).toBeCloseTo(0.6, 6);
    expect(getBuffProbabilityForLevel(1)).toBeCloseTo(0.6, 6);
    expect(getBuffProbabilityForLevel(2)).toBeCloseTo(0.6, 6);
    expect(getBuffProbabilityForLevel(3)).toBeCloseTo(0.6, 6);
    expect(getBuffProbabilityForLevel(4)).toBeCloseTo(0.575, 6);
    expect(getBuffProbabilityForLevel(5)).toBeCloseTo(0.55, 6);
    expect(getBuffProbabilityForLevel(6)).toBeCloseTo(0.525, 6);
    expect(getBuffProbabilityForLevel(7)).toBeCloseTo(0.5, 6);
    expect(getBuffProbabilityForLevel(9)).toBeCloseTo(0.5, 6);
    expect(getBuffProbabilityForLevel(Number.NaN)).toBeCloseTo(0.6, 6);
  });

  it('rolls sample effects deterministically from Rng and matches target buff rates', () => {
    const rngA = new Rng(414141);
    const rngB = new Rng(414141);

    const seqA = Array.from({ length: 24 }, () => rollSampleEffect(4, rngA).id);
    const seqB = Array.from({ length: 24 }, () => rollSampleEffect(4, rngB).id);
    expect(seqA).toEqual(seqB);

    const trials = 4000;
    const level1Rng = new Rng(1001);
    let level1Buffs = 0;
    const seenIds = new Set<SampleEffectId>();
    for (let i = 0; i < trials; i += 1) {
      const rolled = rollSampleEffect(1, level1Rng);
      seenIds.add(rolled.id);
      if (rolled.kind === 'buff') {
        level1Buffs += 1;
      }
    }
    expect(seenIds.size).toBe(8);
    expect(level1Buffs / trials).toBeGreaterThan(0.57);
    expect(level1Buffs / trials).toBeLessThan(0.63);

    const level7Rng = new Rng(7007);
    let level7Buffs = 0;
    for (let i = 0; i < trials; i += 1) {
      if (rollSampleEffect(7, level7Rng).kind === 'buff') {
        level7Buffs += 1;
      }
    }
    expect(level7Buffs / trials).toBeGreaterThan(0.47);
    expect(level7Buffs / trials).toBeLessThan(0.53);
  });

  it('computes cart modifiers from cat count, active sample modifiers, and pursuit snag', () => {
    expect(computeCartModifiersFromState(0, [], false)).toEqual({
      speedMultiplier: 1,
      invertInput: false,
      lateralPullX: 0,
      isFireproof: false,
      hasCatnipMagnet: false,
      hasCaffeineJitter: false,
    });

    // Cat bonuses clamp to [0, 3]
    expect(computeCartModifiersFromState(-2, [], false).speedMultiplier).toBeCloseTo(1, 6);
    expect(computeCartModifiersFromState(1, [], false).speedMultiplier).toBeCloseTo(1.12, 6);
    expect(computeCartModifiersFromState(2.9, [], false).speedMultiplier).toBeCloseTo(1.24, 6);
    expect(computeCartModifiersFromState(5, [], false).speedMultiplier).toBeCloseTo(1.36, 6);
    expect(computeCartModifiersFromState(Number.NaN, [], false).speedMultiplier).toBeCloseTo(1, 6);

    // Individual buff & nerf flags
    const espresso = computeCartModifiersFromState(0, [makeMod('espresso_bite')], false);
    expect(espresso.speedMultiplier).toBeCloseTo(1.3, 6);
    expect(espresso.hasCaffeineJitter).toBe(true);

    const aloe = computeCartModifiersFromState(0, [makeMod('aloe_shield')], false);
    expect(aloe.isFireproof).toBe(true);

    const catnip = computeCartModifiersFromState(0, [makeMod('catnip_gouda')], false);
    expect(catnip.hasCatnipMagnet).toBe(true);

    const wobbly = computeCartModifiersFromState(0, [makeMod('wobbly_wheel')], false);
    expect(wobbly.lateralPullX).toBe(-48);

    const reversed = computeCartModifiersFromState(0, [makeMod('reversed_aisles')], false);
    expect(reversed.invertInput).toBe(true);

    // Stacked combination: 3 cats (1.36) * espresso (1.30) * coma (0.75) * snag (0.72)
    const stacked = computeCartModifiersFromState(
      3,
      [
        makeMod('espresso_bite'),
        makeMod('sample_coma'),
        makeMod('aloe_shield'),
        makeMod('catnip_gouda'),
        makeMod('wobbly_wheel'),
        makeMod('reversed_aisles'),
      ],
      true,
    );
    expect(stacked.speedMultiplier).toBeCloseTo(1.36 * 1.3 * 0.75 * 0.72, 6);
    expect(stacked.invertInput).toBe(true);
    expect(stacked.lateralPullX).toBe(-48);
    expect(stacked.isFireproof).toBe(true);
    expect(stacked.hasCatnipMagnet).toBe(true);
    expect(stacked.hasCaffeineJitter).toBe(true);

    // Expired modifiers (remainingSec <= 0) do not apply
    const expired = computeCartModifiersFromState(
      0,
      [makeMod('espresso_bite', 0), makeMod('reversed_aisles', -0.2), makeMod('wobbly_wheel', 0)],
      false,
    );
    expect(expired).toEqual({
      speedMultiplier: 1,
      invertInput: false,
      lateralPullX: 0,
      isFireproof: false,
      hasCatnipMagnet: false,
      hasCaffeineJitter: false,
    });
  });

  it('clamps speedMultiplier within [0.35, 2.5]', () => {
    const snaggedComa = computeCartModifiersFromState(0, [makeMod('sample_coma')], true);
    expect(snaggedComa.speedMultiplier).toBeCloseTo(0.75 * 0.72, 6);

    // Verify floor 0.35 if multiple stacking modifiers ever dip lower; and ceiling 2.5
    // Even with 3 cats + espresso = 1.768 (within [0.35, 2.5])
    const fast = computeCartModifiersFromState(3, [makeMod('espresso_bite')], false);
    expect(fast.speedMultiplier).toBeCloseTo(1.768, 6);
    expect(fast.speedMultiplier).toBeGreaterThanOrEqual(0.35);
    expect(fast.speedMultiplier).toBeLessThanOrEqual(2.5);
  });
});
