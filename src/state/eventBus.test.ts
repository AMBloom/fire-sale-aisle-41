import { describe, expect, it, vi } from 'vitest';
import { EventBus } from './eventBus.ts';

describe('EventBus', () => {
  it('delivers typed payloads to listeners and supports unsubscribe callbacks', () => {
    const bus = new EventBus();
    const received: Array<{ level: number; department: string; seed: number }> = [];

    const unsub = bus.on('LEVEL_START', (payload) => {
      received.push(payload);
    });

    bus.emit('LEVEL_START', { level: 1, department: 'Produce & Entry', seed: 41 });
    expect(received).toEqual([{ level: 1, department: 'Produce & Entry', seed: 41 }]);
    expect(bus.listenerCount('LEVEL_START')).toBe(1);

    unsub();
    bus.emit('LEVEL_START', { level: 2, department: 'Bakery & Rotisserie', seed: 42 });
    expect(received).toHaveLength(1);
    expect(bus.listenerCount('LEVEL_START')).toBe(0);
  });

  it('supports once listeners that fire only once', () => {
    const bus = new EventBus();
    const calls: number[] = [];

    bus.once('CAT_RESCUED', (payload) => {
      calls.push(payload.totalRescued);
    });

    bus.emit('CAT_RESCUED', { catId: 'cat-1', catName: 'Tuxedo', coat: 'tuxedo', totalRescued: 1 });
    bus.emit('CAT_RESCUED', { catId: 'cat-2', catName: 'Cee-Lo', coat: 'tabby', totalRescued: 2 });

    expect(calls).toEqual([1]);
    expect(bus.listenerCount('CAT_RESCUED')).toBe(0);
  });

  it('removes both on and once handlers via off()', () => {
    const bus = new EventBus();
    const spy = vi.fn();

    bus.on('GAME_PAUSE', spy);
    bus.once('GAME_PAUSE', spy);
    expect(bus.listenerCount('GAME_PAUSE')).toBe(2);

    bus.off('GAME_PAUSE', spy);
    expect(bus.listenerCount('GAME_PAUSE')).toBe(0);

    bus.emit('GAME_PAUSE', { isPaused: true });
    expect(spy).not.toHaveBeenCalled();
  });

  it('safely handles unsubscription during emit without skipping subsequent handlers', () => {
    const bus = new EventBus();
    const order: string[] = [];

    let unsubA: () => void = () => {};
    unsubA = bus.on('AUDIO_UNLOCKED', () => {
      order.push('A');
      unsubA();
    });
    bus.on('AUDIO_UNLOCKED', () => {
      order.push('B');
    });

    bus.emit('AUDIO_UNLOCKED', { state: 'running' });
    expect(order).toEqual(['A', 'B']);
    expect(bus.listenerCount('AUDIO_UNLOCKED')).toBe(1);
  });

  it('tracks listenerCount across events and supports clear()', () => {
    const bus = new EventBus();
    bus.on('DIALOGUE_PAUSE', () => {});
    bus.on('DIALOGUE_RESUME', () => {});
    bus.on('DIALOGUE_RESUME', () => {});

    expect(bus.listenerCount()).toBe(3);
    expect(bus.listenerCount('DIALOGUE_RESUME')).toBe(2);

    bus.clear('DIALOGUE_RESUME');
    expect(bus.listenerCount()).toBe(1);

    bus.clear();
    expect(bus.listenerCount()).toBe(0);
  });
});
