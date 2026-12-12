import { describe, expect, it } from 'vitest';
import {
  getShoppingItemById,
  itemCountForLevel,
  SHOPPING_LIST_ITEMS,
  selectLevelShoppingItems,
} from './shoppingList.ts';
import { NOTEPAD_ROWS } from '../scenes/hudLayout.ts';

describe('shoppingList', () => {
  it('contains exactly 17 obscure wholesale items with unique IDs and valid absurd prices', () => {
    expect(SHOPPING_LIST_ITEMS).toHaveLength(17);

    const ids = new Set(SHOPPING_LIST_ITEMS.map((item) => item.id));
    expect(ids.size).toBe(17);

    for (const item of SHOPPING_LIST_ITEMS) {
      expect(item.id.length).toBeGreaterThan(0);
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.shortLabel.length).toBeGreaterThan(0);
      expect(item.priceUsd).toBeGreaterThan(10);
      expect(item.priceUsd).toBeLessThan(100);
      expect(item.levelAffinity).toBeGreaterThanOrEqual(1);
      expect(item.levelAffinity).toBeLessThanOrEqual(7);
      expect(getShoppingItemById(item.id)).toEqual(item);
    }

    expect(getShoppingItemById('birthday_candles_40')?.priceUsd).toBeCloseTo(16.41, 2);
    expect(getShoppingItemById('laserdisc_2pack')?.priceUsd).toBeCloseTo(89.99, 2);
    expect(getShoppingItemById('nonexistent_sku')).toBeUndefined();
  });

  it('filters out already collected items and returns empty array when all are collected', () => {
    const allIds = SHOPPING_LIST_ITEMS.map((item) => item.id);
    expect(selectLevelShoppingItems(3, allIds)).toEqual([]);

    const allButOne = allIds.slice(0, -1);
    const remainingOnly = selectLevelShoppingItems(1, allButOne, 3);
    expect(remainingOnly).toHaveLength(1);
    expect(remainingOnly[0]?.id).toBe(allIds.at(-1));
  });

  it('offers 1 item on level 1, 2 on levels 2-4 and 3 on levels 5-7, clamped outside 1..7', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(itemCountForLevel)).toEqual([1, 2, 2, 2, 3, 3, 3]);
    expect(itemCountForLevel(0)).toBe(1);
    expect(itemCountForLevel(99)).toBe(3);
  });

  it('never offers more items than the HUD notepad has rows', () => {
    for (let level = 1; level <= 7; level += 1) {
      expect(itemCountForLevel(level)).toBeLessThanOrEqual(NOTEPAD_ROWS);
    }
  });

  it('gives a player who collects everything a full list on every level (#78)', () => {
    const collected: string[] = [];
    for (let level = 1; level <= 7; level += 1) {
      const offered = selectLevelShoppingItems(level, collected, itemCountForLevel(level));
      expect(offered, `level ${level}`).toHaveLength(itemCountForLevel(level));
      collected.push(...offered.map((item) => item.id));
    }
  });

  it('prefers items matching the clamped level affinity before rotated fallback items', () => {
    // Level 1 has two affinity-1 items: left_scissors and legal_stamps
    const lvl1 = selectLevelShoppingItems(1, [], 2);
    expect(lvl1.map((item) => item.id)).toEqual(['left_scissors', 'legal_stamps']);

    // Level 3 has one affinity-3 item (laserdisc_2pack), second slot filled deterministically
    const lvl3 = selectLevelShoppingItems(3, [], 2);
    expect(lvl3).toHaveLength(2);
    expect(lvl3[0]?.id).toBe('laserdisc_2pack');
    expect(lvl3[1]?.id).not.toBe('laserdisc_2pack');

    // If laserdisc_2pack is already collected, level 3 fills both slots deterministically from remaining
    const lvl3After = selectLevelShoppingItems(3, ['laserdisc_2pack'], 2);
    expect(lvl3After).toHaveLength(2);
    expect(lvl3After.some((item) => item.id === 'laserdisc_2pack')).toBe(false);
  });

  it('clamps level to 1..7 and count to 1..3 while remaining completely deterministic', () => {
    const lowClamped = selectLevelShoppingItems(-5, [], 99);
    const lvl1 = selectLevelShoppingItems(1, [], 3);
    expect(lowClamped).toEqual(lvl1);
    expect(lowClamped).toHaveLength(3);

    const highClamped = selectLevelShoppingItems(42, [], 0);
    const lvl7One = selectLevelShoppingItems(7, [], 1);
    expect(highClamped).toEqual(lvl7One);
    expect(lvl7One).toHaveLength(1);
    expect(lvl7One[0]?.id).toBe('birthday_candles_40');

    // Repeated calls with identical inputs yield identical selection
    expect(selectLevelShoppingItems(5, ['left_scissors', 'notary_ink'], 2)).toEqual(
      selectLevelShoppingItems(5, ['left_scissors', 'notary_ink'], 2),
    );
  });
});
