import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFlags } from './flags.ts';

describe('readFlags', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns safe defaults when search is empty in Node', () => {
    expect(readFlags('')).toEqual({
      level: 1,
      godmode: false,
      nofire: false,
      debug: false,
      seed: null,
      reducedMotion: false,
      coarsePointer: false,
      test: false,
    });
  });

  it('clamps level to 1..7 and defaults invalid values to 1', () => {
    expect(readFlags('?level=0').level).toBe(1);
    expect(readFlags('?level=-10').level).toBe(1);
    expect(readFlags('?level=1').level).toBe(1);
    expect(readFlags('?level=4').level).toBe(4);
    expect(readFlags('?level=7').level).toBe(7);
    expect(readFlags('?level=99').level).toBe(7);
    expect(readFlags('?level=abc').level).toBe(1);
    expect(readFlags('?level=').level).toBe(1);
  });

  it('parses boolean query flags', () => {
    const flags = readFlags('?godmode=1&nofire=1&debug=1&test=1&motion=reduce');
    expect(flags.godmode).toBe(true);
    expect(flags.nofire).toBe(true);
    expect(flags.debug).toBe(true);
    expect(flags.test).toBe(true);
    expect(flags.reducedMotion).toBe(true);
  });

  it('treats 0 or missing boolean flags as false', () => {
    const flags = readFlags('?godmode=0&nofire=false&debug=&test=no');
    expect(flags.godmode).toBe(false);
    expect(flags.nofire).toBe(false);
    expect(flags.debug).toBe(false);
    expect(flags.test).toBe(false);
  });

  it('parses integer seed or returns null when absent/invalid', () => {
    expect(readFlags('?seed=1234').seed).toBe(1234);
    expect(readFlags('?seed=0').seed).toBe(0);
    expect(readFlags('?seed=41.9').seed).toBe(41);
    expect(readFlags('?seed=nope').seed).toBeNull();
    expect(readFlags('?seed=').seed).toBeNull();
  });

  it('reads window.location.search and matchMedia when available', () => {
    vi.stubGlobal('window', {
      location: { search: '?level=5&seed=41' },
      matchMedia: (query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)' || query === '(pointer: coarse)',
      }),
    });

    const flags = readFlags();
    expect(flags.level).toBe(5);
    expect(flags.seed).toBe(41);
    expect(flags.reducedMotion).toBe(true);
    expect(flags.coarsePointer).toBe(true);
  });
});
