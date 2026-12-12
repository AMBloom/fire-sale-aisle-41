import { describe, expect, it } from 'vitest';
import { readFlags } from '../../app/flags.ts';
import { GameStore } from '../../state/store.ts';
import { selectLevelShoppingItems } from '../data/shoppingList.ts';
import { getLevelBlueprint } from './LevelBlueprints.ts';

// Pins how every entry point clamps a level number, so stating the level count once (#29) cannot
// change it. Each row: input, the level it lands on, and whether finishing it completes the campaign.
const CASES: ReadonlyArray<readonly [input: number, level: number, finale: boolean]> = [
  [Number.NaN, 1, false],
  [Number.NEGATIVE_INFINITY, 1, false],
  [-3, 1, false],
  [0, 1, false],
  [0.5, 1, false],
  [1, 1, false],
  [3.9, 3, false],
  [7, 7, true],
  [7.2, 7, true],
  [8, 7, true],
  [99, 7, true],
  [Number.POSITIVE_INFINITY, 1, false],
];

describe('level bounds (characterization)', () => {
  it.each(CASES)('level %s clamps to %s everywhere', (input, level, finale) => {
    expect(getLevelBlueprint(input).level).toBe(level);
    expect(selectLevelShoppingItems(input, [])).toEqual(selectLevelShoppingItems(level, []));

    const store = new GameStore(null);
    store.startLevel(input, 41);
    expect(store.levelIndex).toBe(level);
    store.completeLevel(input, 10);
    expect(store.hasCompletedCampaign).toBe(finale);
  });

  it.each(CASES.filter(([input]) => Number.isFinite(input)))('?level=%s clamps to %s', (input, level) => {
    expect(readFlags(`?level=${input}`).level).toBe(level);
  });

  it('treats a missing, empty or non-numeric ?level as 1', () => {
    expect(readFlags('').level).toBe(1);
    expect(readFlags('?level=').level).toBe(1);
    expect(readFlags('?level=abc').level).toBe(1);
    expect(readFlags('?level=Infinity').level).toBe(1);
  });
});
