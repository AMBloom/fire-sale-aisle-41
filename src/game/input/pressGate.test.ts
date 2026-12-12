import { describe, expect, it } from 'vitest';
import { createPressGate } from './pressGate.ts';

describe('createPressGate', () => {
  it('fires on a first press and ignores OS key repeat', () => {
    const gate = createPressGate(['up', 'enter'] as const);
    expect(gate.tryPress('up', true)).toBe(false);
    expect(gate.tryPress('up', false)).toBe(true);
  });

  it('does not fire again while held, until a sync sees the release', () => {
    const gate = createPressGate(['up'] as const);
    expect(gate.tryPress('up', false)).toBe(true);
    expect(gate.tryPress('up', false)).toBe(false);
    gate.sync(() => true);
    expect(gate.tryPress('up', false)).toBe(false);
    gate.sync(() => false);
    expect(gate.tryPress('up', false)).toBe(true);
  });

  it('keeps bindings apart, so Space fires while Enter is held', () => {
    const gate = createPressGate(['enter', 'space'] as const);
    expect(gate.tryPress('enter', false)).toBe(true);
    expect(gate.tryPress('space', false)).toBe(true);
  });

  it('does not fire for a key already held when the menu opened', () => {
    const gate = createPressGate(['esc'] as const);
    gate.sync((id) => id === 'esc');
    expect(gate.tryPress('esc', false)).toBe(false);
  });
});
