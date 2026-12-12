import { describe, expect, it } from 'vitest';
import { LANDMARK_KEYS } from '../art/assetKeys.ts';
import { LANDMARK_QUIPS } from '../data/landmarkQuips.ts';
import { BUMP_QUIP_COOLDOWN_SEC, BumpQuipCooldown } from './bumpQuips.ts';

describe('BumpQuipCooldown', () => {
  const lines = ['one', 'two'];

  it('fires, then holds that landmark for 4.5 s', () => {
    const cd = new BumpQuipCooldown();
    expect(cd.tryFire('stand', lines, 10)).toBe('one');
    expect(cd.tryFire('stand', lines, 10 + BUMP_QUIP_COOLDOWN_SEC - 0.01)).toBeNull();
    expect(cd.tryFire('stand', lines, 10 + BUMP_QUIP_COOLDOWN_SEC)).toBe('two');
  });

  it('cycles lines in order and wraps', () => {
    const cd = new BumpQuipCooldown(0);
    expect([1, 2, 3].map((t) => cd.tryFire('stand', lines, t))).toEqual(['one', 'two', 'one']);
  });

  it('keeps a separate cooldown per landmark', () => {
    const cd = new BumpQuipCooldown();
    expect(cd.tryFire('a', lines, 0)).toBe('one');
    expect(cd.tryFire('b', lines, 0.1)).toBe('one');
    expect(cd.tryFire('a', lines, 0.2)).toBeNull();
  });

  it('never fires without lines, and reset forgets everything', () => {
    const cd = new BumpQuipCooldown();
    expect(cd.tryFire('empty', [], 0)).toBeNull();
    cd.tryFire('stand', lines, 0);
    cd.reset();
    expect(cd.tryFire('stand', lines, 0.1)).toBe('one');
  });
});

describe('LANDMARK_QUIPS', () => {
  it('has at least one line for every landmark', () => {
    for (const id of Object.values(LANDMARK_KEYS)) {
      expect(LANDMARK_QUIPS[id].length, id).toBeGreaterThan(0);
    }
  });
});
