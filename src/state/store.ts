import type { SampleEffectKind } from './eventBus.ts';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ActiveSampleModifier {
  effectId: string;
  kind: SampleEffectKind;
  remainingSec: number;
  durationSec: number;
  shortTag?: string;
}

export interface ReceiptTelemetry {
  samplesSurvived: number;
  footageDrifted: number;
  elapsedSec: number;
  fireDamageLiability: number;
  totalCatsRescued: number;
  retriesUsed: number;
  levelsClearedInRun: number;
}

export interface PersistedProgress {
  highestUnlockedLevel: number;
  personalBests: Record<number, number>;
  hasCompletedCampaign: boolean;
}

export interface RunLedger {
  levelIndex: number;
  seed: number;
  score: number;
  catsRescued: number;
  activeSampleModifiers: ActiveSampleModifier[];
  shoppingListTargetIds: string[];
  shoppingListCollectedIds: string[];
  receiptTelemetry: ReceiptTelemetry;
  isPaused: boolean;
  isDialoguePaused: boolean;
}

export type StoreListener = (store: GameStore) => void;

const MIN_LEVEL = 1;
const MAX_LEVEL = 7;
const MAX_CATS = 3;
const DEFAULT_STORAGE_KEY = 'fire-sale-aisle-41:progress:v1';

function clampLevel(level: number): number {
  if (!Number.isFinite(level)) {
    return MIN_LEVEL;
  }
  return Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, Math.trunc(level)));
}

function clampCats(count: number): number {
  if (!Number.isFinite(count)) {
    return 0;
  }
  return Math.max(0, Math.min(MAX_CATS, Math.trunc(count)));
}

function createEmptyTelemetry(): ReceiptTelemetry {
  return {
    samplesSurvived: 0,
    footageDrifted: 0,
    elapsedSec: 0,
    fireDamageLiability: 0,
    totalCatsRescued: 0,
    retriesUsed: 0,
    levelsClearedInRun: 0,
  };
}

function createInitialLedger(): RunLedger {
  return {
    levelIndex: MIN_LEVEL,
    seed: 0,
    score: 0,
    catsRescued: 0,
    activeSampleModifiers: [],
    shoppingListTargetIds: [],
    shoppingListCollectedIds: [],
    receiptTelemetry: createEmptyTelemetry(),
    isPaused: false,
    isDialoguePaused: false,
  };
}

function detectBrowserStorage(): StorageLike | null {
  try {
    const candidate = (globalThis as { localStorage?: StorageLike }).localStorage;
    if (
      candidate !== undefined &&
      candidate !== null &&
      typeof candidate.getItem === 'function' &&
      typeof candidate.setItem === 'function'
    ) {
      return candidate;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Central state store for persisted campaign unlocks/bests and active run telemetry.
 * Node-safe: gracefully degrades when `localStorage` is unavailable.
 */
export class GameStore {
  private readonly storage: StorageLike | null;
  private readonly storageKey: string;
  private readonly listeners = new Set<StoreListener>();

  private _highestUnlockedLevel: number = MIN_LEVEL;
  private _personalBests: Record<number, number> = {};
  private _hasCompletedCampaign: boolean = false;
  private ledger: RunLedger = createInitialLedger();

  constructor(storage?: StorageLike | null, storageKey: string = DEFAULT_STORAGE_KEY) {
    this.storage = storage === undefined ? detectBrowserStorage() : storage;
    this.storageKey = storageKey;
    this.loadPersistedProgress();
  }

  get highestUnlockedLevel(): number {
    return this._highestUnlockedLevel;
  }

  get hasCompletedCampaign(): boolean {
    return this._hasCompletedCampaign;
  }

  get personalBests(): Readonly<Record<number, number>> {
    return { ...this._personalBests };
  }

  getPersonalBest(level: number): number {
    const normalized = clampLevel(level);
    return this._personalBests[normalized] ?? 0;
  }

  get levelIndex(): number {
    return this.ledger.levelIndex;
  }

  get seed(): number {
    return this.ledger.seed;
  }

  get score(): number {
    return this.ledger.score;
  }

  get catsRescued(): number {
    return this.ledger.catsRescued;
  }

  get activeSampleModifiers(): readonly ActiveSampleModifier[] {
    return this.ledger.activeSampleModifiers.map((mod) => ({ ...mod }));
  }

  get shoppingListTargetIds(): readonly string[] {
    return [...this.ledger.shoppingListTargetIds];
  }

  get shoppingListCollectedIds(): readonly string[] {
    return [...this.ledger.shoppingListCollectedIds];
  }

  get receiptTelemetry(): Readonly<ReceiptTelemetry> {
    return { ...this.ledger.receiptTelemetry };
  }

  get isPaused(): boolean {
    return this.ledger.isPaused;
  }

  get isDialoguePaused(): boolean {
    return this.ledger.isDialoguePaused;
  }

  get isEffectivelyPaused(): boolean {
    return this.ledger.isPaused || this.ledger.isDialoguePaused;
  }

  getRunState(): RunLedger {
    return {
      levelIndex: this.ledger.levelIndex,
      seed: this.ledger.seed,
      score: this.ledger.score,
      catsRescued: this.ledger.catsRescued,
      activeSampleModifiers: this.ledger.activeSampleModifiers.map((mod) => ({ ...mod })),
      shoppingListTargetIds: [...this.ledger.shoppingListTargetIds],
      shoppingListCollectedIds: [...this.ledger.shoppingListCollectedIds],
      receiptTelemetry: { ...this.ledger.receiptTelemetry },
      isPaused: this.ledger.isPaused,
      isDialoguePaused: this.ledger.isDialoguePaused,
    };
  }

  getPersistedProgress(): PersistedProgress {
    return {
      highestUnlockedLevel: this._highestUnlockedLevel,
      personalBests: { ...this._personalBests },
      hasCompletedCampaign: this._hasCompletedCampaign,
    };
  }

  /**
   * Starts a brand-new run, resetting score, shopping list progress, and receipt telemetry.
   */
  startRun(levelIndex: number, seed: number, shoppingListTargetIds: readonly string[] = []): void {
    this.ledger = {
      levelIndex: clampLevel(levelIndex),
      seed: seed >>> 0,
      score: 0,
      catsRescued: 0,
      activeSampleModifiers: [],
      shoppingListTargetIds: [...shoppingListTargetIds],
      shoppingListCollectedIds: [],
      receiptTelemetry: createEmptyTelemetry(),
      isPaused: false,
      isDialoguePaused: false,
    };
    this.notify();
  }

  /**
   * Starts or retries a level while preserving cumulative run score, collected list items, and telemetry.
   */
  startLevel(levelIndex: number, seed: number, shoppingListTargetIds?: readonly string[]): void {
    this.ledger.levelIndex = clampLevel(levelIndex);
    this.ledger.seed = seed >>> 0;
    this.ledger.catsRescued = 0;
    this.ledger.activeSampleModifiers = [];
    this.ledger.isPaused = false;
    this.ledger.isDialoguePaused = false;
    if (shoppingListTargetIds !== undefined) {
      this.ledger.shoppingListTargetIds = [...shoppingListTargetIds];
    }
    this.notify();
  }

  resetRun(): void {
    this.ledger = createInitialLedger();
    this.notify();
  }

  setScore(score: number): void {
    this.ledger.score = Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0;
    this.notify();
  }

  addScore(delta: number): number {
    if (Number.isFinite(delta)) {
      this.ledger.score = Math.max(0, Math.round(this.ledger.score + delta));
      this.notify();
    }
    return this.ledger.score;
  }

  setCatsRescued(count: number): void {
    this.ledger.catsRescued = clampCats(count);
    this.notify();
  }

  rescueCat(): number {
    const prev = this.ledger.catsRescued;
    const next = clampCats(prev + 1);
    if (next > prev) {
      this.ledger.catsRescued = next;
      this.ledger.receiptTelemetry.totalCatsRescued += 1;
      this.notify();
    }
    return this.ledger.catsRescued;
  }

  addSampleModifier(modifier: ActiveSampleModifier): void {
    const existingIdx = this.ledger.activeSampleModifiers.findIndex(
      (item) => item.effectId === modifier.effectId,
    );
    const copy: ActiveSampleModifier = { ...modifier };
    if (existingIdx >= 0) {
      this.ledger.activeSampleModifiers[existingIdx] = copy;
    } else {
      this.ledger.activeSampleModifiers.push(copy);
    }
    this.notify();
  }

  removeSampleModifier(effectId: string): void {
    const prevLength = this.ledger.activeSampleModifiers.length;
    this.ledger.activeSampleModifiers = this.ledger.activeSampleModifiers.filter(
      (item) => item.effectId !== effectId,
    );
    if (this.ledger.activeSampleModifiers.length !== prevLength) {
      this.notify();
    }
  }

  tickSampleModifiers(dtSec: number): ActiveSampleModifier[] {
    if (dtSec <= 0 || this.ledger.activeSampleModifiers.length === 0) {
      return [];
    }
    const expired: ActiveSampleModifier[] = [];
    const remaining: ActiveSampleModifier[] = [];

    for (const mod of this.ledger.activeSampleModifiers) {
      const nextRemaining = mod.remainingSec - dtSec;
      if (nextRemaining <= 0) {
        expired.push({ ...mod, remainingSec: 0 });
      } else {
        remaining.push({ ...mod, remainingSec: nextRemaining });
      }
    }

    this.ledger.activeSampleModifiers = remaining;
    if (expired.length > 0) {
      this.notify();
    }
    return expired;
  }

  clearSampleModifiers(): void {
    if (this.ledger.activeSampleModifiers.length > 0) {
      this.ledger.activeSampleModifiers = [];
      this.notify();
    }
  }

  setShoppingListTargets(targetIds: readonly string[]): void {
    this.ledger.shoppingListTargetIds = [...targetIds];
    this.notify();
  }

  collectShoppingItem(itemId: string): boolean {
    if (this.ledger.shoppingListCollectedIds.includes(itemId)) {
      return false;
    }
    this.ledger.shoppingListCollectedIds.push(itemId);
    this.notify();
    return true;
  }

  updateReceiptTelemetry(patch: Partial<ReceiptTelemetry>): void {
    this.ledger.receiptTelemetry = {
      ...this.ledger.receiptTelemetry,
      ...patch,
    };
    this.notify();
  }

  incrementSamplesSurvived(count: number = 1): void {
    this.ledger.receiptTelemetry.samplesSurvived += Math.max(0, Math.trunc(count));
    this.notify();
  }

  incrementRetriesUsed(count: number = 1): void {
    const increment = Math.max(0, Math.trunc(count));
    if (increment > 0) {
      this.ledger.receiptTelemetry.retriesUsed += increment;
      this.notify();
    }
  }

  incrementLevelsCleared(count: number = 1): void {
    const increment = Math.max(0, Math.trunc(count));
    if (increment > 0) {
      this.ledger.receiptTelemetry.levelsClearedInRun += increment;
      this.notify();
    }
  }

  addFootageDrifted(feet: number): void {
    if (Number.isFinite(feet) && feet > 0) {
      this.ledger.receiptTelemetry.footageDrifted += feet;
    }
  }

  addElapsedSec(dtSec: number): void {
    if (Number.isFinite(dtSec) && dtSec > 0) {
      this.ledger.receiptTelemetry.elapsedSec += dtSec;
    }
  }

  addFireDamageLiability(amount: number): void {
    if (Number.isFinite(amount) && amount > 0) {
      this.ledger.receiptTelemetry.fireDamageLiability += amount;
      this.notify();
    }
  }

  setPaused(paused: boolean): void {
    if (this.ledger.isPaused !== paused) {
      this.ledger.isPaused = paused;
      this.notify();
    }
  }

  setDialoguePaused(paused: boolean): void {
    if (this.ledger.isDialoguePaused !== paused) {
      this.ledger.isDialoguePaused = paused;
      this.notify();
    }
  }

  unlockLevel(level: number): number {
    const normalized = clampLevel(level);
    if (normalized > this._highestUnlockedLevel) {
      this._highestUnlockedLevel = normalized;
      this.savePersistedProgress();
      this.notify();
    }
    return this._highestUnlockedLevel;
  }

  recordPersonalBest(level: number, score: number): boolean {
    const normalized = clampLevel(level);
    const cleanScore = Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0;
    const prev = this._personalBests[normalized] ?? 0;
    if (cleanScore > prev) {
      this._personalBests[normalized] = cleanScore;
      this.savePersistedProgress();
      this.notify();
      return true;
    }
    return false;
  }

  completeLevel(level: number, score: number): { isNewBest: boolean; highestUnlockedLevel: number } {
    const normalized = clampLevel(level);
    const cleanScore = Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0;
    const prevBest = this._personalBests[normalized] ?? 0;
    let changed = false;
    let isNewBest = false;

    if (cleanScore > prevBest) {
      this._personalBests[normalized] = cleanScore;
      isNewBest = true;
      changed = true;
    }

    const nextUnlock = clampLevel(normalized + 1);
    if (nextUnlock > this._highestUnlockedLevel) {
      this._highestUnlockedLevel = nextUnlock;
      changed = true;
    }

    if (normalized === MAX_LEVEL && !this._hasCompletedCampaign) {
      this._hasCompletedCampaign = true;
      changed = true;
    }

    if (changed) {
      this.savePersistedProgress();
      this.notify();
    }

    return {
      isNewBest,
      highestUnlockedLevel: this._highestUnlockedLevel,
    };
  }

  subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private loadPersistedProgress(): void {
    if (!this.storage) {
      return;
    }
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) {
        return;
      }
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null) {
        return;
      }
      const record = parsed as Record<string, unknown>;
      if (typeof record.highestUnlockedLevel === 'number') {
        this._highestUnlockedLevel = clampLevel(record.highestUnlockedLevel);
      }
      if (typeof record.hasCompletedCampaign === 'boolean') {
        this._hasCompletedCampaign = record.hasCompletedCampaign;
      }
      if (typeof record.personalBests === 'object' && record.personalBests !== null) {
        const bests: Record<number, number> = {};
        for (const [key, value] of Object.entries(record.personalBests as Record<string, unknown>)) {
          const levelNum = Number(key);
          if (
            Number.isInteger(levelNum) &&
            levelNum >= MIN_LEVEL &&
            levelNum <= MAX_LEVEL &&
            typeof value === 'number' &&
            Number.isFinite(value) &&
            value >= 0
          ) {
            bests[levelNum] = Math.round(value);
          }
        }
        this._personalBests = bests;
      }
    } catch {
      // Ignore corrupt or inaccessible storage
    }
  }

  private savePersistedProgress(): void {
    if (!this.storage) {
      return;
    }
    try {
      const payload: PersistedProgress = {
        highestUnlockedLevel: this._highestUnlockedLevel,
        personalBests: this._personalBests,
        hasCompletedCampaign: this._hasCompletedCampaign,
      };
      this.storage.setItem(this.storageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / security errors
    }
  }

  private notify(): void {
    for (const listener of [...this.listeners]) {
      listener(this);
    }
  }
}

export const store = new GameStore();
