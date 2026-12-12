import Phaser from 'phaser';
import { createPressGate } from './pressGate.ts';

export type MenuKeyBindings<Id extends string> = Readonly<Record<Id, readonly number[]>>;

export interface MenuKeyOptions {
  /** Stop the browser acting on these keys (Phaser's key capture). Off: the menus never had it. */
  readonly capture?: boolean;
  /** Remove the keys from the keyboard plugin on destroy, not only their listeners. */
  readonly removeOnDestroy?: boolean;
}

export interface MenuKeys {
  /** Call from the scene's update(). */
  sync(): void;
  /** Removes every listener this added. */
  destroy(): void;
}

/**
 * Binds each id to its key codes and calls onPress(id) on a fresh press while canAccept() is true.
 * A press refused by canAccept() does not mark the binding held.
 */
export function bindMenuKeys<Id extends string>(
  keyboard: Phaser.Input.Keyboard.KeyboardPlugin,
  bindings: MenuKeyBindings<Id>,
  onPress: (id: Id) => void,
  canAccept: () => boolean = () => true,
  { capture = false, removeOnDestroy = false }: MenuKeyOptions = {},
): MenuKeys {
  const ids = Object.keys(bindings) as Id[];
  const keysById = new Map<Id, Phaser.Input.Keyboard.Key[]>(
    ids.map((id) => [id, bindings[id].map((code) => keyboard.addKey(code, capture))]),
  );
  const isDown = (id: Id): boolean => keysById.get(id)?.some((key) => key.isDown) ?? false;
  const gate = createPressGate(ids);
  gate.sync(isDown);

  const listeners: Array<[Phaser.Input.Keyboard.Key, (key: unknown, event?: KeyboardEvent) => void]> = [];
  for (const id of ids) {
    const listener = (_key: unknown, event?: KeyboardEvent): void => {
      if (!canAccept() || !gate.tryPress(id, event?.repeat ?? false)) {
        return;
      }
      onPress(id);
    };
    for (const key of keysById.get(id) ?? []) {
      key.on('down', listener);
      listeners.push([key, listener]);
    }
  }

  return {
    sync: () => gate.sync(isDown),
    destroy: () => {
      for (const [key, listener] of listeners) {
        key.off('down', listener);
      }
      listeners.length = 0;
      if (removeOnDestroy) {
        for (const keys of keysById.values()) {
          for (const key of keys) {
            keyboard.removeKey(key, false);
          }
        }
      }
    },
  };
}

const { KeyCodes } = Phaser.Input.Keyboard;

/** Arrow keys and WASD, as both menus use them. */
export const MENU_ARROWS = {
  up: [KeyCodes.UP, KeyCodes.W],
  down: [KeyCodes.DOWN, KeyCodes.S],
  left: [KeyCodes.LEFT, KeyCodes.A],
  right: [KeyCodes.RIGHT, KeyCodes.D],
} as const;
