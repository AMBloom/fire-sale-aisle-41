import { describe, expect, it } from 'vitest';
import { gridToWorldCenter, TILE_SIZE, type ForkliftPatrolSpec } from '../world/types.ts';
import { PLAYER_HALF_SIZE } from './cartPhysics.ts';
import {
  createForkliftState,
  FORKLIFT_BEEP_COOLDOWN_SEC,
  FORKLIFT_BEEP_RADIUS_PX,
  FORKLIFT_HALF_SIZE,
  FORKLIFT_HEADLIGHT_LENGTH_PX,
  stepForkliftAi,
} from './forkliftAi.ts';

function makeLoopSpec(overrides?: Partial<ForkliftPatrolSpec>): ForkliftPatrolSpec {
  return {
    id: 'forklift-1',
    waypoints: [
      { col: 2, row: 2 },
      { col: 5, row: 2 },
      { col: 5, row: 5 },
      { col: 2, row: 5 },
    ],
    speedPxSec: 96,
    startIndex: 0,
    ...overrides,
  };
}

describe('forkliftAi', () => {
  it('initializes at startIndex waypoint with wrapped index and unit facing toward next waypoint', () => {
    const state = createForkliftState(makeLoopSpec({ startIndex: -1 }));
    const wp3 = gridToWorldCenter({ col: 2, row: 5 });

    expect(state.x).toBe(wp3.x);
    expect(state.y).toBe(wp3.y);
    expect(state.targetWaypointIndex).toBe(0);
    expect(state.dirX).toBeCloseTo(0, 6);
    expect(state.dirY).toBeCloseTo(-1, 6);
  });

  it('handles empty and single-waypoint patrol specs gracefully', () => {
    const emptyState = createForkliftState(makeLoopSpec({ waypoints: [] }));
    const emptyRes = stepForkliftAi(emptyState, 0.5, { x: 500, y: 500 });
    expect(emptyRes.x).toBe(0);
    expect(emptyRes.y).toBe(0);
    expect(emptyRes.hitPlayer).toBe(false);

    const singleCenter = gridToWorldCenter({ col: 4, row: 3 });
    const singleState = createForkliftState(makeLoopSpec({ waypoints: [{ col: 4, row: 3 }] }));
    const singleRes = stepForkliftAi(singleState, 0.5, { x: 500, y: 500 });
    expect(singleRes.x).toBe(singleCenter.x);
    expect(singleRes.y).toBe(singleCenter.y);
    expect(singleRes.dirX).toBe(1);
    expect(singleRes.dirY).toBe(0);
  });

  it('traverses closed loop and carries overshoot distance cleanly across corners and last->0 wrap', () => {
    // Each side is 3 tiles = 96px. At 96 px/sec, 1.25s moves 120px = 96px east + 24px south.
    const state = createForkliftState(makeLoopSpec({ speedPxSec: 96, startIndex: 0 }));
    const farPlayer = { x: 2000, y: 2000 };

    const res1 = stepForkliftAi(state, 1.25, farPlayer);
    const wp1 = gridToWorldCenter({ col: 5, row: 2 });
    expect(res1.x).toBeCloseTo(wp1.x, 5);
    expect(res1.y).toBeCloseTo(wp1.y + 24, 5);
    expect(res1.dirX).toBeCloseTo(0, 6);
    expect(res1.dirY).toBeCloseTo(1, 6);
    expect(state.targetWaypointIndex).toBe(2);

    // Advance 3.0s = 288px: finishes remaining 72px south (wp2), 96px west (wp3), 96px north (wraps to wp0), + 24px east!
    const res2 = stepForkliftAi(state, 3.0, farPlayer);
    const wp0 = gridToWorldCenter({ col: 2, row: 2 });
    expect(res2.x).toBeCloseTo(wp0.x + 24, 5);
    expect(res2.y).toBeCloseTo(wp0.y, 5);
    expect(res2.dirX).toBeCloseTo(1, 6);
    expect(res2.dirY).toBeCloseTo(0, 6);
    expect(state.targetWaypointIndex).toBe(1);
  });

  it('updates facing vector at exact corner arrival and projects 2-tile headlight zone ahead', () => {
    const state = createForkliftState(makeLoopSpec({ speedPxSec: 96, startIndex: 0 }));
    const farPlayer = { x: 2000, y: 2000 };

    // Exactly 1.0s reaches wp1 (col 5, row 2), turning south toward wp2.
    const res = stepForkliftAi(state, 1.0, farPlayer);
    const wp1 = gridToWorldCenter({ col: 5, row: 2 });

    expect(res.x).toBeCloseTo(wp1.x, 5);
    expect(res.y).toBeCloseTo(wp1.y, 5);
    expect(res.dirX).toBeCloseTo(0, 6);
    expect(res.dirY).toBeCloseTo(1, 6);
    expect(state.targetWaypointIndex).toBe(2);

    expect(res.headlightZone.originX).toBeCloseTo(wp1.x, 5);
    expect(res.headlightZone.originY).toBeCloseTo(wp1.y + 14, 5);
    expect(res.headlightZone.endX).toBeCloseTo(wp1.x, 5);
    expect(res.headlightZone.endY).toBeCloseTo(wp1.y + 14 + FORKLIFT_HEADLIGHT_LENGTH_PX, 5);
    expect(FORKLIFT_HEADLIGHT_LENGTH_PX).toBe(2 * TILE_SIZE);
  });

  it('triggers proximity beep within 192px, suppresses outside 192px, and enforces 1.4s cooldown', () => {
    expect(FORKLIFT_BEEP_RADIUS_PX).toBe(192);
    expect(FORKLIFT_BEEP_COOLDOWN_SEC).toBe(1.4);

    const state = createForkliftState(makeLoopSpec({ speedPxSec: 0, startIndex: 0 }));
    const origin = gridToWorldCenter({ col: 2, row: 2 });

    // Outside 192px -> suppressed
    const outsideRes = stepForkliftAi(state, 0.1, {
      x: origin.x + FORKLIFT_BEEP_RADIUS_PX + 0.5,
      y: origin.y,
    });
    expect(outsideRes.shouldBeep).toBe(false);

    // Within 192px -> triggers beep and starts 1.4s cooldown
    const firstBeep = stepForkliftAi(state, 0.1, { x: origin.x + FORKLIFT_BEEP_RADIUS_PX, y: origin.y });
    expect(firstBeep.shouldBeep).toBe(true);

    // During cooldown (13 * 0.1s = 1.3s elapsed since beep) -> suppressed
    for (let i = 0; i < 13; i += 1) {
      const duringCooldown = stepForkliftAi(state, 0.1, { x: origin.x + 64, y: origin.y });
      expect(duringCooldown.shouldBeep).toBe(false);
    }

    // At 1.4s elapsed -> cooldown expires and re-triggers
    const secondBeep = stepForkliftAi(state, 0.1, { x: origin.x + 64, y: origin.y });
    expect(secondBeep.shouldBeep).toBe(true);
  });

  it('detects player collision inside FORKLIFT_HALF_SIZE + PLAYER_HALF_SIZE and ignores non-overlapping positions', () => {
    const state = createForkliftState(makeLoopSpec({ speedPxSec: 0, startIndex: 0 }));
    const origin = gridToWorldCenter({ col: 2, row: 2 });
    const hitLimit = FORKLIFT_HALF_SIZE + PLAYER_HALF_SIZE; // 24

    // Overlapping inside threshold
    const hitDirect = stepForkliftAi(state, 0.016, {
      x: origin.x + hitLimit - 1,
      y: origin.y + hitLimit - 1,
    });
    expect(hitDirect.hitPlayer).toBe(true);

    // Flush boundary (=== hitLimit) does not overlap
    const flushX = stepForkliftAi(state, 0.016, { x: origin.x + hitLimit, y: origin.y });
    expect(flushX.hitPlayer).toBe(false);

    const flushY = stepForkliftAi(state, 0.016, { x: origin.x, y: origin.y - hitLimit });
    expect(flushY.hitPlayer).toBe(false);

    // Separated along one axis only -> no overlap
    const separated = stepForkliftAi(state, 0.016, { x: origin.x + 4, y: origin.y + hitLimit + 2 });
    expect(separated.hitPlayer).toBe(false);
  });
});
