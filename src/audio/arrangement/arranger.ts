import type { StemId } from '../types.ts';

const LAYER_0_STEMS: readonly StemId[] = ['drums', 'bass'];
const LAYER_1_STEMS: readonly StemId[] = ['drums', 'bass', 'keys'];
const LAYER_2_STEMS: readonly StemId[] = ['drums', 'bass', 'keys', 'hats'];
const LAYER_3_STEMS: readonly StemId[] = ['drums', 'bass', 'keys', 'hats', 'lead'];

export interface UrgencyModulation {
  readonly filterCutoffHz: number;
  readonly shouldPlayTurnaroundRoll: boolean;
  readonly hatRollDensity: number;
}

/**
 * Maps rescued cat count (0..3+) to the active musical stem stack.
 */
export function getActiveStemsForCats(catsRescued: number): readonly StemId[] {
  if (!Number.isFinite(catsRescued) || catsRescued <= 0) {
    return LAYER_0_STEMS;
  }
  const count = Math.trunc(catsRescued);
  if (count === 1) {
    return LAYER_1_STEMS;
  }
  if (count === 2) {
    return LAYER_2_STEMS;
  }
  return LAYER_3_STEMS;
}

/**
 * Computes filter cutoff, turnaround fill trigger, and hat-roll density
 * from normalized urgency [0..1], current level, and bar index.
 */
export function computeUrgencyModulation(urgency: number, level: number, bar: number): UrgencyModulation {
  const u = Number.isFinite(urgency) ? Math.min(1, Math.max(0, urgency)) : 0;
  const safeLevel = Number.isFinite(level) ? Math.trunc(level) : 1;
  const safeBar = Number.isFinite(bar) ? Math.trunc(bar) : 0;

  const filterCutoffHz = Math.round(1800 * Math.pow(12500 / 1800, u));
  const isTurnaroundBar = safeBar >= 0 && safeBar % 4 === 3;
  const shouldPlayTurnaroundRoll = isTurnaroundBar && (u >= 0.45 || safeLevel >= 7);

  const hatRollDensity = shouldPlayTurnaroundRoll
    ? Math.min(1, Math.max(0.5, u))
    : Math.max(0, Math.min(0.5, (u - 0.25) / 1.5));

  return {
    filterCutoffHz,
    shouldPlayTurnaroundRoll,
    hatRollDensity,
  };
}

/**
 * Returns true when a 16th-note grid step falls on a quarter-note beat (0, 4, 8, 12, ...).
 */
export function isQuarterNoteBeatStep(step: number): boolean {
  return Number.isInteger(step) && step >= 0 && step % 4 === 0;
}
