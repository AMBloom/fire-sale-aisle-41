import { describe, expect, it } from 'vitest';
import { computeUrgencyModulation, getActiveStemsForCats, isQuarterNoteBeatStep } from './arranger.ts';

describe('arranger', () => {
  describe('getActiveStemsForCats', () => {
    it('progressively unlocks stems from 0 to 3+ rescued cats', () => {
      expect(getActiveStemsForCats(0)).toEqual(['drums', 'bass']);
      expect(getActiveStemsForCats(1)).toEqual(['drums', 'bass', 'keys']);
      expect(getActiveStemsForCats(2)).toEqual(['drums', 'bass', 'keys', 'hats']);
      expect(getActiveStemsForCats(3)).toEqual(['drums', 'bass', 'keys', 'hats', 'lead']);
      expect(getActiveStemsForCats(5)).toEqual(['drums', 'bass', 'keys', 'hats', 'lead']);
    });

    it('handles negative or non-finite values safely as layer 0', () => {
      expect(getActiveStemsForCats(-2)).toEqual(['drums', 'bass']);
      expect(getActiveStemsForCats(Number.NaN)).toEqual(['drums', 'bass']);
    });
  });

  describe('computeUrgencyModulation', () => {
    it('sweeps filterCutoffHz exponentially from 1800 Hz to 12500 Hz', () => {
      const calm = computeUrgencyModulation(0, 1, 0);
      const mid = computeUrgencyModulation(0.5, 1, 0);
      const panic = computeUrgencyModulation(1, 1, 0);

      expect(calm.filterCutoffHz).toBe(1800);
      expect(panic.filterCutoffHz).toBe(12500);
      expect(mid.filterCutoffHz).toBeGreaterThan(calm.filterCutoffHz);
      expect(mid.filterCutoffHz).toBeLessThan(panic.filterCutoffHz);
      expect(mid.filterCutoffHz).toBe(Math.round(1800 * Math.pow(12500 / 1800, 0.5)));
    });

    it('clamps out-of-range urgency inputs to [0..1]', () => {
      expect(computeUrgencyModulation(-0.5, 2, 0).filterCutoffHz).toBe(1800);
      expect(computeUrgencyModulation(2.5, 2, 0).filterCutoffHz).toBe(12500);
      expect(computeUrgencyModulation(Number.NaN, 2, 0).filterCutoffHz).toBe(1800);
    });

    it('triggers turnaround rolls on bar % 4 === 3 when urgency >= 0.45 or level >= 7', () => {
      expect(computeUrgencyModulation(0.44, 3, 3).shouldPlayTurnaroundRoll).toBe(false);
      expect(computeUrgencyModulation(0.45, 3, 3).shouldPlayTurnaroundRoll).toBe(true);
      expect(computeUrgencyModulation(0.9, 3, 2).shouldPlayTurnaroundRoll).toBe(false);
      expect(computeUrgencyModulation(0.0, 7, 3).shouldPlayTurnaroundRoll).toBe(true);
      expect(computeUrgencyModulation(0.0, 7, 7).shouldPlayTurnaroundRoll).toBe(true);
      expect(computeUrgencyModulation(0.0, 7, 1).shouldPlayTurnaroundRoll).toBe(false);
    });

    it('computes bounded monotonic hatRollDensity in [0..1]', () => {
      const low = computeUrgencyModulation(0, 1, 0);
      const med = computeUrgencyModulation(0.6, 1, 0);
      const turnaround = computeUrgencyModulation(0.8, 1, 3);
      const max = computeUrgencyModulation(1, 7, 3);

      expect(low.hatRollDensity).toBe(0);
      expect(med.hatRollDensity).toBeGreaterThan(0);
      expect(med.hatRollDensity).toBeLessThanOrEqual(0.5);
      expect(turnaround.hatRollDensity).toBeCloseTo(0.8, 5);
      expect(max.hatRollDensity).toBe(1);
    });
  });

  describe('isQuarterNoteBeatStep', () => {
    it('identifies quarter-note steps on 16-step and 32-step grids', () => {
      const beats = Array.from({ length: 32 }, (_, step) => step).filter((step) =>
        isQuarterNoteBeatStep(step),
      );
      expect(beats).toEqual([0, 4, 8, 12, 16, 20, 24, 28]);
    });

    it('rejects negative and non-integer steps', () => {
      expect(isQuarterNoteBeatStep(-4)).toBe(false);
      expect(isQuarterNoteBeatStep(0.5)).toBe(false);
      expect(isQuarterNoteBeatStep(4.0)).toBe(true);
      expect(isQuarterNoteBeatStep(Number.NaN)).toBe(false);
    });
  });
});
