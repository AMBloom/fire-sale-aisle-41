import { describe, expect, it } from 'vitest';
import { canUse, EMPTY_SLOT, pickUp, powerUpDropsForLevel, tickSlot, use } from './powerUps.ts';

describe('power-up slot', () => {
  it('fills an empty slot, ready to fire', () => {
    const { slot, taken } = pickUp(EMPTY_SLOT, 'rotisserie_decoy');
    expect(taken).toBe(true);
    expect(slot).toEqual({ tool: 'rotisserie_decoy', cooldownSec: 0 });
    expect(canUse(slot)).toBe(true);
  });

  it('swaps in a different tool, ready even if the old one was cooling down', () => {
    const cooling = use(pickUp(EMPTY_SLOT, 'rotisserie_decoy').slot);
    const { slot, taken } = pickUp(cooling, 'mini_foam_spritz');
    expect(taken).toBe(true);
    expect(slot).toEqual({ tool: 'mini_foam_spritz', cooldownSec: 0 });
  });

  it('leaves the same tool on the floor and keeps the cooldown', () => {
    const cooling = use(pickUp(EMPTY_SLOT, 'mini_foam_spritz').slot);
    const result = pickUp(cooling, 'mini_foam_spritz');
    expect(result.taken).toBe(false);
    expect(result.slot).toBe(cooling);
  });

  it('fires only when ready, then cools down for 10 s', () => {
    expect(canUse(EMPTY_SLOT)).toBe(false);
    expect(use(EMPTY_SLOT)).toBe(EMPTY_SLOT);

    let slot = use(pickUp(EMPTY_SLOT, 'rotisserie_decoy').slot);
    expect(slot.cooldownSec).toBe(10);
    expect(canUse(slot)).toBe(false);
    expect(use(slot)).toBe(slot);

    slot = tickSlot(slot, 9.5);
    expect(canUse(slot)).toBe(false);
    slot = tickSlot(slot, 1);
    expect(slot.cooldownSec).toBe(0);
    expect(canUse(slot)).toBe(true);
  });

  it('ignores bad frame times', () => {
    const slot = use(pickUp(EMPTY_SLOT, 'rotisserie_decoy').slot);
    expect(tickSlot(slot, Number.NaN)).toBe(slot);
    expect(tickSlot(slot, -1)).toBe(slot);
  });
});

describe('powerUpDropsForLevel', () => {
  it('drops nothing on L1, a decoy from L2, and a spritz too from L3, never palette_invert', () => {
    expect(powerUpDropsForLevel(1)).toEqual([]);
    expect(powerUpDropsForLevel(2)).toEqual(['rotisserie_decoy']);
    expect(powerUpDropsForLevel(3)).toEqual(['rotisserie_decoy', 'mini_foam_spritz']);
    expect(powerUpDropsForLevel(7)).toEqual(['rotisserie_decoy', 'mini_foam_spritz']);
    expect(powerUpDropsForLevel(99)).not.toContain('palette_invert');
  });

  it('supports palette_invert equip and 1.5s toggle cooldown', () => {
    const equipped = pickUp(EMPTY_SLOT, 'palette_invert').slot;
    expect(canUse(equipped)).toBe(true);
    let slot = use(equipped);
    expect(slot.cooldownSec).toBe(1.5);
    expect(canUse(slot)).toBe(false);
    slot = tickSlot(slot, 1.5);
    expect(canUse(slot)).toBe(true);
  });
});
