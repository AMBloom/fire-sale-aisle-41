/**
 * Fresh-press detection for menus: a binding fires once per physical press. OS key repeat is
 * ignored, and a key already held (when the menu opens, or since the last press) does not fire
 * until it has been seen released. Keys in one binding share that state, so holding W blocks Up.
 */
export interface PressGate<Id extends string> {
  /** True if this press should fire; marks the binding held. */
  tryPress(id: Id, repeat: boolean): boolean;
  /** Re-reads which bindings are held. Call once per frame. */
  sync(isDown: (id: Id) => boolean): void;
}

export function createPressGate<Id extends string>(ids: readonly Id[]): PressGate<Id> {
  const held = new Map<Id, boolean>(ids.map((id) => [id, false]));
  return {
    tryPress(id, repeat) {
      if (repeat || held.get(id)) {
        return false;
      }
      held.set(id, true);
      return true;
    },
    sync(isDown) {
      for (const id of ids) {
        held.set(id, isDown(id));
      }
    },
  };
}
