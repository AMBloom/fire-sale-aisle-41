import { describe, expect, it } from 'vitest';
import { Rng } from './Rng.ts';

describe('Rng', () => {
  it('produces identical sequences for identical seeds', () => {
    const a = new Rng(41041);
    const b = new Rng(41041);

    const seqA = Array.from({ length: 20 }, () => a.next());
    const seqB = Array.from({ length: 20 }, () => b.next());

    expect(seqA).toEqual(seqB);
    expect(a.initialSeed).toBe(41041);
  });

  it('produces distinct sequences for different seeds', () => {
    const a = new Rng(1);
    const b = new Rng(2);

    const seqA = Array.from({ length: 10 }, () => a.next());
    const seqB = Array.from({ length: 10 }, () => b.next());

    expect(seqA).not.toEqual(seqB);
  });

  it('generates values within [0, 1) from next()', () => {
    const rng = new Rng(999);
    for (let i = 0; i < 500; i += 1) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('generates inclusive integers within [min, max]', () => {
    const rng = new Rng(1234);
    const seen = new Set<number>();
    for (let i = 0; i < 200; i += 1) {
      const val = rng.int(1, 7);
      expect(Number.isInteger(val)).toBe(true);
      expect(val).toBeGreaterThanOrEqual(1);
      expect(val).toBeLessThanOrEqual(7);
      seen.add(val);
    }
    expect(seen.size).toBe(7);
  });

  it('throws on invalid int/float ranges or empty pick', () => {
    const rng = new Rng(7);
    expect(() => rng.int(5, 2)).toThrow(RangeError);
    expect(() => rng.float(5, 2)).toThrow(RangeError);
    expect(() => rng.pick([])).toThrow(RangeError);
  });

  it('generates floats in [min, max)', () => {
    const rng = new Rng(42);
    for (let i = 0; i < 200; i += 1) {
      const val = rng.float(-10, 10);
      expect(val).toBeGreaterThanOrEqual(-10);
      expect(val).toBeLessThan(10);
    }
  });

  it('handles chance boundaries deterministically', () => {
    const rng = new Rng(77);
    for (let i = 0; i < 50; i += 1) {
      expect(rng.chance(0)).toBe(false);
      expect(rng.chance(1)).toBe(true);
    }
  });

  it('shuffles without mutating source array and preserves elements', () => {
    const source = ['tuxedo', 'tabby', 'calico', 'void'] as const;
    const rngA = new Rng(2025);
    const rngB = new Rng(2025);

    const shuffledA = rngA.shuffle(source);
    const shuffledB = rngB.shuffle(source);

    expect(source).toEqual(['tuxedo', 'tabby', 'calico', 'void']);
    expect(shuffledA).toEqual(shuffledB);
    expect([...shuffledA].sort()).toEqual([...source].sort());
  });

  it('forks deterministically with numeric and string salts', () => {
    const a = new Rng(888).fork('cats');
    const b = new Rng(888).fork('cats');
    const c = new Rng(888).fork('fire');

    expect(a.next()).toBe(b.next());
    expect(a.next()).not.toBe(c.next());
  });

  it('can snapshot and restore internal state', () => {
    const rng = new Rng(555);
    rng.next();
    rng.next();
    const saved = rng.getState();
    const expected = [rng.next(), rng.next(), rng.next()];

    rng.setState(saved);
    const replayed = [rng.next(), rng.next(), rng.next()];

    expect(replayed).toEqual(expected);
  });
});
