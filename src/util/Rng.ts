/**
 * Deterministic 32-bit seeded PRNG (Mulberry32) for reproducible maze generation,
 * stray cat spawns, sample roulette rolls, and audio/visual variations.
 */
export class Rng {
  readonly initialSeed: number;
  private state: number;

  constructor(seed: number = Date.now()) {
    this.initialSeed = seed >>> 0;
    this.state = this.initialSeed;
  }

  /**
   * Returns a deterministic pseudo-random float in [0, 1).
   */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Returns an integer in [min, max] (inclusive).
   */
  int(min: number, max: number): number {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    if (hi < lo) {
      throw new RangeError(`Rng.int invalid range: [${min}, ${max}]`);
    }
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }

  /**
   * Returns a float in [min, max).
   */
  float(min: number, max: number): number {
    if (max < min) {
      throw new RangeError(`Rng.float invalid range: [${min}, ${max}]`);
    }
    return min + this.next() * (max - min);
  }

  /**
   * Returns true with the given probability in [0, 1].
   */
  chance(probability: number): boolean {
    if (probability <= 0) {
      return false;
    }
    if (probability >= 1) {
      return true;
    }
    return this.next() < probability;
  }

  /**
   * Picks one element uniformly from a non-empty array.
   */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new RangeError('Rng.pick cannot pick from an empty array');
    }
    return items[this.int(0, items.length - 1)];
  }

  /**
   * Returns a new array containing the elements of `items` shuffled via Fisher-Yates.
   */
  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = this.int(0, i);
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  /**
   * Derives an independent deterministic child Rng using an optional salt.
   */
  fork(salt: number | string = 0): Rng {
    let hash = (this.next() * 0x100000000) >>> 0;
    if (typeof salt === 'number') {
      hash = (hash ^ Math.imul(salt | 0, 0x9e3779b1)) >>> 0;
    } else {
      for (let i = 0; i < salt.length; i += 1) {
        hash = Math.imul(hash ^ salt.charCodeAt(i), 0x01000193) >>> 0;
      }
    }
    return new Rng(hash);
  }

  getState(): number {
    return this.state >>> 0;
  }

  setState(state: number): void {
    this.state = state >>> 0;
  }
}
