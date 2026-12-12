import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    Input: { Keyboard: { KeyCodes: { UP: 38, W: 87, DOWN: 40, S: 83, LEFT: 37, A: 65, RIGHT: 39, D: 68 } } },
  },
}));

const { bindMenuKeys } = await import('./menuKeys.ts');

type Listener = (key: unknown, event?: KeyboardEvent) => void;

/** Just enough of Phaser's keyboard plugin: keys that hold listeners and an isDown flag. */
function fakeKeyboard() {
  const added: Array<{ code: number; capture: boolean | undefined }> = [];
  const removed: number[] = [];
  const keys = new Map<number, { code: number; isDown: boolean; listeners: Listener[] }>();
  const keyboard = {
    addKey(code: number, capture?: boolean) {
      added.push({ code, capture });
      const key = { code, isDown: false, listeners: [] as Listener[] };
      const handle = {
        get isDown() {
          return key.isDown;
        },
        on: (_e: string, fn: Listener) => key.listeners.push(fn),
        off: (_e: string, fn: Listener) => key.listeners.splice(key.listeners.indexOf(fn), 1),
        code,
      };
      keys.set(code, key);
      return handle;
    },
    removeKey(handle: { code: number }) {
      removed.push(handle.code);
    },
  };
  const press = (code: number): void => {
    const key = keys.get(code)!;
    key.isDown = true;
    for (const fn of [...key.listeners]) fn(key, { repeat: false } as KeyboardEvent);
  };
  return {
    keyboard: keyboard as unknown as Phaser.Input.Keyboard.KeyboardPlugin,
    added,
    removed,
    keys,
    press,
  };
}

describe('bindMenuKeys options', () => {
  it('by default adds keys without capture and leaves them registered on destroy', () => {
    const fake = fakeKeyboard();
    const onPress = vi.fn();
    const bound = bindMenuKeys(fake.keyboard, { enter: [13] }, onPress);
    fake.press(13);
    expect(onPress).toHaveBeenCalledWith('enter');
    bound.destroy();
    expect(fake.added).toEqual([{ code: 13, capture: false }]);
    expect(fake.removed).toEqual([]);
    expect(fake.keys.get(13)!.listeners).toHaveLength(0);
  });

  it('captures and removes its keys when asked', () => {
    const fake = fakeKeyboard();
    const bound = bindMenuKeys(fake.keyboard, { enter: [13], pause: [27, 80] }, vi.fn(), undefined, {
      capture: true,
      removeOnDestroy: true,
    });
    bound.destroy();
    expect(fake.added.map((a) => a.capture)).toEqual([true, true, true]);
    expect(fake.removed.sort()).toEqual([13, 27, 80]);
  });
});
