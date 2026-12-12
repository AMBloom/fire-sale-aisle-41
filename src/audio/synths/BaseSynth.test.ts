import { describe, expect, it } from 'vitest';
import { MonotonicTimeGuard } from './BaseSynth.ts';

/**
 * Tone's Source.start clamps a past start time up to `context.currentTime`, then requires it to be
 * strictly greater than the voice's previous start. When Transport callbacks run late (a slow or busy
 * machine), two triggers in a row can both be in the past and both clamp to the same currentTime,
 * which throws "Start time must be strictly greater than previous start time". The guard must hand
 * Tone times that stay strictly increasing *after* that clamp.
 */
describe('MonotonicTimeGuard', () => {
  /** What Tone does to a start time before checking it. */
  const toneClamp = (time: number, currentTime: number): number => Math.max(time, currentTime);

  it('keeps late triggers strictly increasing after Tone clamps them to the current time', () => {
    let currentTime = 10;
    const guard = new MonotonicTimeGuard(() => currentTime);

    // Two steps scheduled for 9.50 and 9.75 both fire late, in the same render block at t=10.
    const first = toneClamp(guard.nextSafeTime(9.5), currentTime);
    const second = toneClamp(guard.nextSafeTime(9.75), currentTime);
    expect(second).toBeGreaterThan(first);

    // The audio clock moves on, and the next late trigger is still after the previous one.
    currentTime = 10.003;
    const third = toneClamp(guard.nextSafeTime(9.9), currentTime);
    expect(third).toBeGreaterThan(second);
  });

  it('leaves on-time triggers exactly where they were scheduled', () => {
    const guard = new MonotonicTimeGuard(() => 1);
    expect(guard.nextSafeTime(1.25)).toBe(1.25);
    expect(guard.nextSafeTime(1.5)).toBe(1.5);
  });

  it('nudges a repeated time just past the previous one', () => {
    const guard = new MonotonicTimeGuard(() => 0);
    const a = guard.nextSafeTime(2);
    const b = guard.nextSafeTime(2);
    expect(b).toBeGreaterThan(a);
    expect(b - a).toBeLessThan(0.001);
  });

  it('starts fresh after reset', () => {
    const guard = new MonotonicTimeGuard(() => 0);
    guard.nextSafeTime(5);
    guard.reset();
    expect(guard.nextSafeTime(1)).toBe(1);
  });
});
