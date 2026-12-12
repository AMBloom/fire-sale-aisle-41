import { describe, expect, it, vi } from 'vitest';
import { GameStore, type StorageLike } from './store.ts';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string): string | null {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      map.set(key, value);
    },
  };
}

describe('GameStore', () => {
  it('initializes safely in Node without localStorage', () => {
    const gameStore = new GameStore();
    expect(gameStore.highestUnlockedLevel).toBe(1);
    expect(gameStore.personalBests).toEqual({});
    expect(gameStore.levelIndex).toBe(1);
    expect(gameStore.catsRescued).toBe(0);
    expect(gameStore.isEffectivelyPaused).toBe(false);
  });

  it('loads and persists highestUnlockedLevel and personalBests via StorageLike', () => {
    const storage = createMemoryStorage();
    const first = new GameStore(storage);

    expect(first.unlockLevel(3)).toBe(3);
    expect(first.recordPersonalBest(1, 1500)).toBe(true);
    expect(first.recordPersonalBest(1, 900)).toBe(false);
    expect(first.completeLevel(3, 4100)).toEqual({
      isNewBest: true,
      highestUnlockedLevel: 4,
    });

    const reloaded = new GameStore(storage);
    expect(reloaded.highestUnlockedLevel).toBe(4);
    expect(reloaded.getPersonalBest(1)).toBe(1500);
    expect(reloaded.getPersonalBest(3)).toBe(4100);
  });

  it('handles corrupt JSON and throwing storage safely', () => {
    const corrupt = createMemoryStorage({ 'fire-sale-aisle-41:progress:v1': '{not-json' });
    const storeA = new GameStore(corrupt);
    expect(storeA.highestUnlockedLevel).toBe(1);

    const broken: StorageLike = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    const storeB = new GameStore(broken);
    expect(() => storeB.unlockLevel(5)).not.toThrow();
    expect(storeB.highestUnlockedLevel).toBe(5);
  });

  it('clamps levels to 1..7 and catsRescued to 0..3', () => {
    const gameStore = new GameStore(null);
    gameStore.startRun(99, 41);
    expect(gameStore.levelIndex).toBe(7);

    gameStore.rescueCat();
    gameStore.rescueCat();
    gameStore.rescueCat();
    gameStore.rescueCat();
    expect(gameStore.catsRescued).toBe(3);

    gameStore.setCatsRescued(-2);
    expect(gameStore.catsRescued).toBe(0);
  });

  it('manages sample modifiers, shopping list items, telemetry, and pause states', () => {
    const gameStore = new GameStore(null);
    const listener = vi.fn();
    const unsub = gameStore.subscribe(listener);

    gameStore.startRun(2, 1234, ['left-scissors', 'beige-sauce']);
    gameStore.addScore(500);
    expect(gameStore.collectShoppingItem('left-scissors')).toBe(true);
    expect(gameStore.collectShoppingItem('left-scissors')).toBe(false);
    expect(gameStore.shoppingListCollectedIds).toEqual(['left-scissors']);

    gameStore.addSampleModifier({
      effectId: 'espresso-bite',
      kind: 'buff',
      durationSec: 7,
      remainingSec: 7,
    });
    const expired = gameStore.tickSampleModifiers(8);
    expect(expired).toHaveLength(1);
    expect(gameStore.activeSampleModifiers).toHaveLength(0);

    gameStore.incrementSamplesSurvived(2);
    gameStore.addFootageDrifted(41.5);
    gameStore.addElapsedSec(12.25);
    gameStore.addFireDamageLiability(4100000);
    expect(gameStore.receiptTelemetry).toEqual({
      samplesSurvived: 2,
      footageDrifted: 41.5,
      elapsedSec: 12.25,
      fireDamageLiability: 4100000,
      totalCatsRescued: 0,
      retriesUsed: 0,
      levelsClearedInRun: 0,
    });

    gameStore.setPaused(true);
    expect(gameStore.isEffectivelyPaused).toBe(true);
    gameStore.setPaused(false);
    gameStore.setDialoguePaused(true);
    expect(gameStore.isEffectivelyPaused).toBe(true);
    gameStore.setDialoguePaused(false);
    expect(gameStore.isEffectivelyPaused).toBe(false);

    unsub();
    const countBefore = listener.mock.calls.length;
    gameStore.addScore(100);
    expect(listener.mock.calls.length).toBe(countBefore);
  });

  it('tracks cumulative totalCatsRescued and retriesUsed across level transitions and retries', () => {
    const gameStore = new GameStore(null);
    gameStore.startRun(1, 101);

    // Rescue 3 cats on Level 1; 4th rescue hits cap and must not inflate totalCatsRescued.
    expect(gameStore.rescueCat()).toBe(1);
    expect(gameStore.rescueCat()).toBe(2);
    expect(gameStore.rescueCat()).toBe(3);
    expect(gameStore.rescueCat()).toBe(3);
    expect(gameStore.receiptTelemetry.totalCatsRescued).toBe(3);

    // Retry Level 1: per-level catsRescued resets, cumulative telemetry persists.
    gameStore.incrementRetriesUsed();
    gameStore.startLevel(1, 101);
    expect(gameStore.catsRescued).toBe(0);
    expect(gameStore.receiptTelemetry.retriesUsed).toBe(1);
    expect(gameStore.receiptTelemetry.totalCatsRescued).toBe(3);

    // Advance to Level 2 and rescue 2 more cats.
    gameStore.startLevel(2, 202);
    expect(gameStore.rescueCat()).toBe(1);
    expect(gameStore.rescueCat()).toBe(2);
    expect(gameStore.receiptTelemetry.totalCatsRescued).toBe(5);
    expect(gameStore.receiptTelemetry.retriesUsed).toBe(1);

    // Starting or resetting a run clears cumulative receipt telemetry.
    gameStore.startRun(1, 303);
    expect(gameStore.receiptTelemetry.totalCatsRescued).toBe(0);
    expect(gameStore.receiptTelemetry.retriesUsed).toBe(0);

    gameStore.rescueCat();
    gameStore.incrementRetriesUsed(2);
    gameStore.resetRun();
    expect(gameStore.receiptTelemetry.totalCatsRescued).toBe(0);
    expect(gameStore.receiptTelemetry.retriesUsed).toBe(0);
  });

  it('does not spam subscribers on addElapsedSec, addFootageDrifted, or non-expiring modifier ticks', () => {
    const gameStore = new GameStore(null);
    gameStore.startRun(1, 41);
    gameStore.addSampleModifier({
      effectId: 'espresso_bite',
      kind: 'buff',
      durationSec: 5,
      remainingSec: 5,
    });

    const listener = vi.fn();
    const unsub = gameStore.subscribe(listener);

    gameStore.addElapsedSec(0.016);
    gameStore.addFootageDrifted(1.25);
    const notExpired = gameStore.tickSampleModifiers(0.5);

    expect(notExpired).toHaveLength(0);
    expect(listener).not.toHaveBeenCalled();
    expect(gameStore.receiptTelemetry.elapsedSec).toBeCloseTo(0.016, 6);
    expect(gameStore.receiptTelemetry.footageDrifted).toBeCloseTo(1.25, 6);
    expect(gameStore.activeSampleModifiers[0]?.remainingSec).toBeCloseTo(4.5, 6);

    const expired = gameStore.tickSampleModifiers(5);
    expect(expired).toHaveLength(1);
    expect(listener).toHaveBeenCalledTimes(1);

    unsub();
  });

  it('persists hasCompletedCampaign on Level 7 completion and tracks levelsClearedInRun across levels', () => {
    const storage = createMemoryStorage();
    const gameStore = new GameStore(storage);
    expect(gameStore.hasCompletedCampaign).toBe(false);

    gameStore.startRun(1, 41);
    expect(gameStore.receiptTelemetry.levelsClearedInRun).toBe(0);

    gameStore.incrementLevelsCleared();
    gameStore.startLevel(2, 41);
    expect(gameStore.receiptTelemetry.levelsClearedInRun).toBe(1);

    // Completing Level 6 does not mark campaign complete.
    gameStore.completeLevel(6, 5000);
    expect(gameStore.hasCompletedCampaign).toBe(false);
    expect(gameStore.highestUnlockedLevel).toBe(7);

    // Completing Level 7 flips hasCompletedCampaign to true and persists.
    gameStore.completeLevel(7, 9999);
    expect(gameStore.hasCompletedCampaign).toBe(true);
    expect(gameStore.getPersistedProgress().hasCompletedCampaign).toBe(true);

    const reloaded = new GameStore(storage);
    expect(reloaded.hasCompletedCampaign).toBe(true);
    expect(reloaded.highestUnlockedLevel).toBe(7);
    expect(reloaded.getPersonalBest(7)).toBe(9999);

    gameStore.startRun(1, 99);
    expect(gameStore.receiptTelemetry.levelsClearedInRun).toBe(0);
  });
});
