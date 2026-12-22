import { describe, expect, it } from 'vitest';
import { PALETTE } from '../art/palette.ts';
import {
  CAMEO_SPECS,
  getCameoCalmAnimKey,
  getCameoEngulfedAnimKey,
  getCameoTextureKey,
} from '../data/cameos.ts';
import { FINAL_LEVEL } from '../world/LevelBlueprints.ts';
import { FIRE_CODE, type FireCode } from '../world/types.ts';
import {
  createCameoLogicState,
  isCameoTouchingFlame,
  stepCameoLogic,
  type CameoFireLookup,
} from './CameoEntity.ts';

const MAX_QUIP_LENGTH = 56;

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

describe('CameoEntity state machine and CAMEO_SPECS invariants (#112)', () => {
  it('keeps unique IDs and valid convention keys across CAMEO_SPECS', () => {
    const ids = CAMEO_SPECS.map((spec) => spec.id);
    expect(new Set(ids).size).toBe(ids.length);

    expect(getCameoTextureKey('sam_reeves')).toBe('cameo-sam');
    expect(getCameoCalmAnimKey('sam_reeves')).toBe('anim-cameo-sam-calm');
    expect(getCameoEngulfedAnimKey('sam_reeves')).toBe('anim-cameo-sam-engulfed');

    expect(getCameoTextureKey('melinda_keys')).toBe('cameo-melinda-keys');
    expect(getCameoCalmAnimKey('melinda_keys')).toBe('anim-cameo-melinda-keys-calm');
    expect(getCameoEngulfedAnimKey('melinda_keys')).toBe('anim-cameo-melinda-keys-engulfed');
  });

  for (const spec of CAMEO_SPECS) {
    describe(`spec: ${spec.id}`, () => {
      it('satisfies level, radius, cooldown, and quip-length invariants', () => {
        expect(spec.level).toBeGreaterThanOrEqual(1);
        expect(spec.level).toBeLessThanOrEqual(FINAL_LEVEL);
        expect(spec.encounterRadiusPx).toBeGreaterThan(0);
        expect(spec.quipCooldownSec).toBeGreaterThan(0);
        expect(spec.encounterQuips.length).toBeGreaterThanOrEqual(1);

        for (const line of [...spec.encounterQuips, spec.engulfedQuip]) {
          expect(line.trim().length).toBeGreaterThan(0);
          expect(line.length).toBeLessThanOrEqual(MAX_QUIP_LENGTH);
        }
      });

      it('cycles encounter quips in order on proximity/bump and enforces cooldown', () => {
        const logic = createCameoLogicState();

        const first = stepCameoLogic(logic, spec, 0.1, true, false);
        expect(first).toEqual({
          enteredEngulfed: false,
          emittedQuip: spec.encounterQuips[0],
          accentHex: spec.accentHex,
        });
        expect(logic.quipCount).toBe(1);

        // Cooldown blocks immediate re-trigger.
        const blocked = stepCameoLogic(logic, spec, spec.quipCooldownSec * 0.25, true, false);
        expect(blocked.emittedQuip).toBeNull();
        expect(logic.quipCount).toBe(1);

        // Step past cooldown for each remaining line and confirm wrap-around to index 0.
        for (let i = 1; i <= spec.encounterQuips.length; i += 1) {
          const next = stepCameoLogic(logic, spec, spec.quipCooldownSec + 0.1, true, false);
          expect(next.emittedQuip).toBe(spec.encounterQuips[i % spec.encounterQuips.length]);
        }
        expect(logic.quipCount).toBe(spec.encounterQuips.length + 1);
      });

      it('transitions calm -> engulfed immediately when FLAME touches footprint or 1-tile border, bypassing encounter cooldown', () => {
        const logic = createCameoLogicState();

        // Put encounter quip on fresh cooldown.
        stepCameoLogic(logic, spec, 0.1, true, false);
        expect(logic.cooldownRemainingSec).toBeCloseTo(spec.quipCooldownSec, 5);

        const borderFire = makeFireGrid(20, 20, [[4, 6]]);
        expect(
          isCameoTouchingFlame(
            { col: 5, row: 5, widthTiles: spec.widthTiles, heightTiles: spec.heightTiles },
            borderFire,
          ),
        ).toBe(true);

        const engulfed = stepCameoLogic(logic, spec, 0.1, false, true);
        expect(engulfed).toEqual({
          enteredEngulfed: true,
          emittedQuip: spec.engulfedQuip,
          accentHex: PALETTE.flameGold,
        });
        expect(logic.state).toBe('engulfed');
        expect(logic.lastQuip).toBe(spec.engulfedQuip);

        // Stays engulfed forever; encountering again after cooldown repeats engulfedQuip even if flame clears.
        const duringCooldown = stepCameoLogic(logic, spec, spec.quipCooldownSec * 0.25, true, false);
        expect(duringCooldown.emittedQuip).toBeNull();

        const repeat = stepCameoLogic(logic, spec, spec.quipCooldownSec, true, false);
        expect(repeat).toEqual({
          enteredEngulfed: false,
          emittedQuip: spec.engulfedQuip,
          accentHex: PALETTE.flameGold,
        });
        expect(logic.state).toBe('engulfed');
      });
    });
  }

  it('ignores distant flames beyond the 1-tile border', () => {
    const farFire = makeFireGrid(20, 20, [
      [3, 5],
      [8, 6],
    ]);
    expect(isCameoTouchingFlame({ col: 5, row: 5, widthTiles: 2, heightTiles: 2 }, farFire)).toBe(false);
    expect(isCameoTouchingFlame({ col: 5, row: 5, widthTiles: 2, heightTiles: 2 }, null)).toBe(false);
  });
});
