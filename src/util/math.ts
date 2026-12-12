/** Constrains `value` to the inclusive range [`min`, `max`]. */
export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Steps `index` by `delta` within [0, `count`), wrapping past either end. */
export function wrap(index: number, delta: number, count: number): number {
  return (((index + delta) % count) + count) % count;
}
