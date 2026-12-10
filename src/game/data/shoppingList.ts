import type { ShoppingListItem } from './types.ts';

const MIN_LEVEL = 1;
const MAX_LEVEL = 7;
const MIN_COUNT = 1;
const MAX_COUNT = 2;

/**
 * Canonical catalog of 10 obscure wholesale items available across runs.
 */
export const SHOPPING_LIST_ITEMS: readonly ShoppingListItem[] = [
  {
    id: 'left_scissors',
    label: '48-Pack of Strictly Left-Handed Scissors',
    shortLabel: 'Left-Hand Scissors x48',
    priceUsd: 18.99,
    levelAffinity: 1,
  },
  {
    id: 'beige_sauce',
    label: '5-Gallon Drum of Unidentified Beige Sauce',
    shortLabel: '5-Gal Beige Sauce',
    priceUsd: 24.49,
    levelAffinity: 2,
  },
  {
    id: 'legal_stamps',
    label: '1,000-Pack of "Not Technically Legal Advice" Disclaimer Stamps',
    shortLabel: 'Not-Legal Stamps x1000',
    priceUsd: 34.99,
    levelAffinity: 1,
  },
  {
    id: 'laserdisc_2pack',
    label: 'Refurbished 2004 LaserDisc Player (2-Pack)',
    shortLabel: 'LaserDisc 2-Pack',
    priceUsd: 89.99,
    levelAffinity: 3,
  },
  {
    id: 'cocktail_umbrellas',
    label: 'Industrial Pallet of Tiny Cocktail Umbrellas',
    shortLabel: 'Tiny Umbrellas Pallet',
    priceUsd: 14.99,
    levelAffinity: 2,
  },
  {
    id: 'notary_ink',
    label: '64-oz Vat of Notary-Adjacent Ink (Expired 2019)',
    shortLabel: 'Notary-Adjacent Ink',
    priceUsd: 29.99,
    levelAffinity: 4,
  },
  {
    id: 'questionable_cheddar',
    label: '14-Pound Wheel of "Questionable" Cheddar',
    shortLabel: '14-lb Questionable Cheese',
    priceUsd: 41.99,
    levelAffinity: 5,
  },
  {
    id: 'mismatched_shoes',
    label: '12-Pack of Matching Shoes (Returned: Mismatched)',
    shortLabel: 'Mismatched Shoes x12',
    priceUsd: 47.5,
    levelAffinity: 4,
  },
  {
    id: 'tp_fortress',
    label: 'Emergency 96-Roll Toilet Paper Fortress Kit',
    shortLabel: '96-Roll TP Fortress',
    priceUsd: 54.99,
    levelAffinity: 6,
  },
  {
    id: 'birthday_candles_40',
    label: '41st Birthday Candles (40-Count Box — "Close Enough")',
    shortLabel: '40-Ct 41st Candles',
    priceUsd: 16.41,
    levelAffinity: 7,
  },
] as const;

function clampRange(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

/**
 * Looks up a wholesale shopping list item by its unique `id`.
 */
export function getShoppingItemById(id: string): ShoppingListItem | undefined {
  return SHOPPING_LIST_ITEMS.find((item) => item.id === id);
}

/**
 * Deterministically picks up to `count` (clamped to `1..2`) uncollected items for `level`
 * (`1..7`), preferring items with `levelAffinity === clampedLevel` and filling remaining
 * slots from a `(clampedLevel * 3) % remaining.length` rotated list.
 */
export function selectLevelShoppingItems(
  level: number,
  collectedIds: readonly string[],
  count: number = 2,
): ShoppingListItem[] {
  const clampedLevel = clampRange(level, MIN_LEVEL, MAX_LEVEL, MIN_LEVEL);
  const clampedCount = clampRange(count, MIN_COUNT, MAX_COUNT, MAX_COUNT);

  const collectedSet = new Set(collectedIds);
  const uncollected = SHOPPING_LIST_ITEMS.filter((item) => !collectedSet.has(item.id));
  if (uncollected.length === 0) {
    return [];
  }

  const selected: ShoppingListItem[] = [];
  const affinityMatches = uncollected.filter((item) => item.levelAffinity === clampedLevel);
  for (const match of affinityMatches) {
    if (selected.length >= clampedCount) {
      break;
    }
    selected.push(match);
  }

  if (selected.length < clampedCount) {
    const selectedIds = new Set(selected.map((item) => item.id));
    const remaining = uncollected.filter((item) => !selectedIds.has(item.id));
    if (remaining.length > 0) {
      const startOffset = (clampedLevel * 3) % remaining.length;
      for (let i = 0; i < remaining.length && selected.length < clampedCount; i += 1) {
        selected.push(remaining[(startOffset + i) % remaining.length]);
      }
    }
  }

  return selected;
}
