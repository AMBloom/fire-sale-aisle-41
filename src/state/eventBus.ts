import type { PowerUpId } from '../game/data/powerUps.ts';
import type {
  DialogueRequest,
  EndSceneData,
  FloatingQuipPayload,
  LevelFailCause,
  MinimapSnapshot,
  PauseMenuAction,
} from '../game/data/types.ts';

export type { EndSceneData, LevelFailCause, PauseMenuAction };

export type SampleEffectKind = 'buff' | 'nerf';

export type CatCoat = 'tuxedo' | 'tabby' | 'calico' | 'void';

export interface GameEventMap {
  LEVEL_START: { level: number; department: string; seed: number };
  LEVEL_COMPLETE: { level: number; score: number; catsRescued: number; elapsedSec: number };
  LEVEL_FAILED: { level: number; cause: LevelFailCause; elapsedSec: number };
  GAME_RETRY: { level: number; seed: number };
  CAT_RESCUED: { catId: string; catName: string; coat: CatCoat; totalRescued: number };
  SAMPLE_PICKED_UP: { effectId: string; kind: SampleEffectKind; isFirstOfRun: boolean; durationSec: number };
  SHOPPING_ITEM_COLLECTED: { itemId: string; label: string; totalCollected: number };
  POWERUP_PICKED_UP: { id: PowerUpId };
  POWERUP_USED: { id: PowerUpId; x: number; y: number };
  CAMEO_RESCUED: { cameoId: string };
  FIRE_PROXIMITY: { minTileDistance: number; urgency: number };
  CART_DRIFT: { x: number; y: number; dirX: number; dirY: number };
  PSPSPS_PULSE: { x: number; y: number; radiusPx: number };
  FORKLIFT_BEEP: { forkliftId: string };
  RECEIPT_PRINT_TICK: { lineIndex: number };
  DIALOGUE_PAUSE: { speaker: string };
  DIALOGUE_RESUME: { speaker: string };
  DIALOGUE_REQUEST: DialogueRequest;
  HUD_MINIMAP_SYNC: MinimapSnapshot;
  FLOATING_QUIP: FloatingQuipPayload;
  GAME_PAUSE: { isPaused: boolean };
  PAUSE_REQUEST: { source: 'keyboard' | 'hud' };
  PAUSE_ACTION: PauseMenuAction;
  AUDIO_UNLOCKED: { state: string };
  DIALOGUE_BLIP: { speaker: 'forty' | 'elder' | 'brandon'; charIndex: number };
  AUDIO_MUTE_CHANGED: { masterMuted: boolean; musicMuted: boolean; sfxMuted: boolean };
}

export type GameEventType = keyof GameEventMap;

export type GameEventHandler<T extends GameEventType> = (payload: GameEventMap[T]) => void;

interface ListenerEntry<T extends GameEventType> {
  handler: GameEventHandler<T>;
  once: boolean;
}

/**
 * Strongly typed pub/sub event bus shared across Phaser scenes, gameplay systems, and audio.
 */
export class EventBus {
  private readonly listeners = new Map<GameEventType, ListenerEntry<GameEventType>[]>();

  /**
   * Registers a persistent listener for `event` and returns an unsubscribe callback.
   */
  on<T extends GameEventType>(event: T, handler: GameEventHandler<T>): () => void {
    return this.addListener(event, handler, false);
  }

  /**
   * Registers a one-shot listener that automatically unsubscribes on first emission.
   */
  once<T extends GameEventType>(event: T, handler: GameEventHandler<T>): () => void {
    return this.addListener(event, handler, true);
  }

  /**
   * Removes a previously registered listener for `event`.
   */
  off<T extends GameEventType>(event: T, handler: GameEventHandler<T>): void {
    const bucket = this.listeners.get(event);
    if (!bucket) {
      return;
    }
    const next = bucket.filter((entry) => entry.handler !== (handler as GameEventHandler<GameEventType>));
    if (next.length === 0) {
      this.listeners.delete(event);
    } else {
      this.listeners.set(event, next);
    }
  }

  /**
   * Dispatches `payload` to all current listeners for `event`.
   */
  emit<T extends GameEventType>(event: T, payload: GameEventMap[T]): void {
    const bucket = this.listeners.get(event);
    if (!bucket || bucket.length === 0) {
      return;
    }

    const snapshot = [...bucket] as ListenerEntry<T>[];
    const remaining = bucket.filter((entry) => !entry.once);
    if (remaining.length === 0) {
      this.listeners.delete(event);
    } else {
      this.listeners.set(event, remaining);
    }

    for (const entry of snapshot) {
      entry.handler(payload);
    }
  }

  /**
   * Returns the number of registered listeners for `event`, or across all events when omitted.
   */
  listenerCount(event?: GameEventType): number {
    if (event !== undefined) {
      return this.listeners.get(event)?.length ?? 0;
    }
    let total = 0;
    for (const bucket of this.listeners.values()) {
      total += bucket.length;
    }
    return total;
  }

  /**
   * Clears listeners for `event`, or all events when omitted.
   */
  clear(event?: GameEventType): void {
    if (event !== undefined) {
      this.listeners.delete(event);
      return;
    }
    this.listeners.clear();
  }

  private addListener<T extends GameEventType>(
    event: T,
    handler: GameEventHandler<T>,
    once: boolean,
  ): () => void {
    const bucket = this.listeners.get(event) ?? [];
    const entry: ListenerEntry<GameEventType> = {
      handler: handler as GameEventHandler<GameEventType>,
      once,
    };
    bucket.push(entry);
    this.listeners.set(event, bucket);
    return () => {
      this.removeEntry(event, entry);
    };
  }

  private removeEntry(event: GameEventType, target: ListenerEntry<GameEventType>): void {
    const bucket = this.listeners.get(event);
    if (!bucket) {
      return;
    }
    const next = bucket.filter((entry) => entry !== target);
    if (next.length === 0) {
      this.listeners.delete(event);
    } else {
      this.listeners.set(event, next);
    }
  }
}

export const eventBus = new EventBus();
