import { describe, expect, it } from 'vitest';
import { wrap } from './math.ts';

describe('wrap', () => {
  it('steps inside the range and wraps past either end', () => {
    expect(wrap(2, 1, 8)).toBe(3);
    expect(wrap(7, 1, 8)).toBe(0);
    expect(wrap(0, -1, 8)).toBe(7);
    expect(wrap(0, -2, 3)).toBe(1);
  });
});
