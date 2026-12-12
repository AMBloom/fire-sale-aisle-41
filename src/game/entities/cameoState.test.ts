import { describe, expect, it } from 'vitest';
import { PALETTE } from '../art/palette.ts';
import type { CameoSpec } from '../data/cameos.ts';
import { FIRE_CODE, type FireCode } from '../world/types.ts';
import {
  createCameoLogicState,
  isCameoTouchingFlame,
  stepCameoLogic,
  type CameoFireLookup,
} from './CameoEntity.ts';

function makeSpec(): CameoSpec {
  return {
    id: 'sam_reeves',
    level: 3,
    placement: 'fast_burn_corner',
    widthTiles: 2,
    heightTiles: 2,
    solid: true,
    spriteKey: 'cameo-sam',
    encounterRadiusPx: 60,
    quipCooldownSec: 4.5,
    encounterQuips: ['Rust rewrite?', 'Gemini 4 Neon > Opus 5.5.', 'Keep e2e green.'],
    engulfedQuip: 'This is fine...',
    accentHex: PALETTE.crtMint,
  };
}

function makeFireGrid(
  cols: number,
  rows: number,
  flames: readonly (readonly [number, number])[],
): CameoFireLookup {
  const flameSet = new Set(flames.map(([c, r]) => `${c},${r}`));
  return {
    cols,
    rows,
    getTileCode(col: number, row: number): FireCode {
      return flameSet.has(`${col},${row}`) ? FIRE_CODE.FLAME : FIRE_CODE.CLEAR;
    },
  };
}

describe('CameoEntity state machine (#112)', () => {
  it('cycles encounter quips in order on proximity/bump and enforces cooldown', () => {
    const spec = makeSpec();
    const logic = createCameoLogicState();

    const first = stepCameoLogic(logic, spec, 0.1, true, false);
    expect(first).toEqual({
      enteredEngulfed: false,
      emittedQuip: 'Rust rewrite?',
      accentHex: PALETTE.crtMint,
    });
    expect(logic.quipCount).toBe(1);

    // Cooldown blocks immediate re-trigger.
    const blocked = stepCameoLogic(logic, spec, 1.0, true, false);
    expect(blocked.emittedQuip).toBeNull();
    expect(logic.quipCount).toBe(1);

    // After cooldown expires, emits second quip, then third, then wraps to first.
    const second = stepCameoLogic(logic, spec, 3.6, true, false);
    expect(second.emittedQuip).toBe('Gemini 4 Neon > Opus 5.5.');
    const third = stepCameoLogic(logic, spec, 4.6, true, false);
    expect(third.emittedQuip).toBe('Keep e2e green.');
    const fourth = stepCameoLogic(logic, spec, 4.6, true, false);
    expect(fourth.emittedQuip).toBe('Rust rewrite?');
  });

  it('transitions calm -> engulfed immediately when FLAME touches footprint or 1-tile border, bypassing encounter cooldown', () => {
    const spec = makeSpec();
    const logic = createCameoLogicState();

    // Put encounter quip on fresh 4.5s cooldown.
    stepCameoLogic(logic, spec, 0.1, true, false);
    expect(logic.cooldownRemainingSec).toBeCloseTo(4.5, 5);

    // Flame enters 1-tile border around (5, 5) 2x2 footprint -> immediate engulfed transition!
    const borderFire = makeFireGrid(20, 20, [[4, 6]]);
    expect(isCameoTouchingFlame({ col: 5, row: 5, widthTiles: 2, heightTiles: 2 }, borderFire)).toBe(true);

    const engulfed = stepCameoLogic(logic, spec, 0.1, false, true);
    expect(engulfed).toEqual({
      enteredEngulfed: true,
      emittedQuip: 'This is fine...',
      accentHex: PALETTE.flameGold,
    });
    expect(logic.state).toBe('engulfed');
    expect(logic.lastQuip).toBe('This is fine...');

    // Stays engulfed forever; encountering again after cooldown repeats engulfedQuip even if flame clears.
    const duringCooldown = stepCameoLogic(logic, spec, 1.0, true, false);
    expect(duringCooldown.emittedQuip).toBeNull();

    const repeat = stepCameoLogic(logic, spec, 4.0, true, false);
    expect(repeat).toEqual({
      enteredEngulfed: false,
      emittedQuip: 'This is fine...',
      accentHex: PALETTE.flameGold,
    });
    expect(logic.state).toBe('engulfed');
  });

  it('ignores distant flames beyond the 1-tile border', () => {
    const farFire = makeFireGrid(20, 20, [
      [3, 5],
      [8, 6],
    ]);
    expect(isCameoTouchingFlame({ col: 5, row: 5, widthTiles: 2, heightTiles: 2 }, farFire)).toBe(false);
    expect(isCameoTouchingFlame({ col: 5, row: 5, widthTiles: 2, heightTiles: 2 }, null)).toBe(false);
  });
});
