import { describe, expect, it } from 'vitest';
import { gridToWorldCenter, TILE_SIZE } from '../world/types.ts';
import {
  BASE_MAX_SPEED,
  CART_ACCEL,
  CART_DECEL,
  CORNER_SLIDE_MAX_PX,
  createCartPhysicsState,
  DRIFT_COOLDOWN_SEC,
  DRIFT_DURATION_SEC,
  DRIFT_SPEED_MULTIPLIER,
  getPlayerActionSnapshot,
  ICE_ACCEL_MULTIPLIER,
  ICE_DECEL_MULTIPLIER,
  isBoxColliding,
  PLAYER_HALF_SIZE,
  PSPSPS_COOLDOWN_SEC,
  PSPSPS_RADIUS_PX,
  PX_PER_FOOT,
  resetCartPhysicsState,
  stepCartPhysics,
  type CartInput,
  type SolidTileLookup,
} from './cartPhysics.ts';
import { makeGridSolidLookup } from './testGrid.testHelper.ts';

const NO_WALLS: SolidTileLookup = () => false;

function idleInput(): CartInput {
  return {
    moveX: 0,
    moveY: 0,
    driftJustPressed: false,
    pspspsJustPressed: false,
  };
}

describe('cartPhysics', () => {
  it('normalizes diagonal movement so scalar speed matches cardinal movement', () => {
    const cardinalState = createCartPhysicsState({ x: 200, y: 200 });
    const diagonalState = createCartPhysicsState({ x: 200, y: 200 });
    const dt = 1 / 60;

    for (let i = 0; i < 30; i++) {
      const cardRes = stepCartPhysics(
        cardinalState,
        { moveX: 1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
        dt,
        NO_WALLS,
      );
      const diagRes = stepCartPhysics(
        diagonalState,
        { moveX: 1, moveY: 1, driftJustPressed: false, pspspsJustPressed: false },
        dt,
        NO_WALLS,
      );

      expect(diagRes.movedDistancePx).toBeCloseTo(cardRes.movedDistancePx, 6);
    }

    const cardSpeed = Math.hypot(cardinalState.vx, cardinalState.vy);
    const diagSpeed = Math.hypot(diagonalState.vx, diagonalState.vy);
    expect(cardSpeed).toBeCloseTo(BASE_MAX_SPEED, 4);
    expect(diagSpeed).toBeCloseTo(BASE_MAX_SPEED, 4);
    expect(diagonalState.facingX).toBeCloseTo(Math.SQRT1_2, 6);
    expect(diagonalState.facingY).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it('blocks solid shelf collision cleanly without overlapping solid tile bounds', () => {
    // Solid shelf at col = 5, rows 2..6 (left edge at x = 160)
    const isSolid = makeGridSolidLookup([
      [5, 2],
      [5, 3],
      [5, 4],
      [5, 5],
      [5, 6],
    ]);
    const spawn = gridToWorldCenter({ col: 4, row: 4 }); // x = 144, y = 144
    const state = createCartPhysicsState(spawn);
    const dt = 1 / 60;

    for (let i = 0; i < 60; i++) {
      stepCartPhysics(
        state,
        { moveX: 1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
        dt,
        isSolid,
      );
      expect(isBoxColliding(state.x, state.y, PLAYER_HALF_SIZE, isSolid)).toBe(false);
    }

    // Wall left edge is 5 * 32 = 160; max valid center is 160 - PLAYER_HALF_SIZE = 149
    const wallLeftEdge = 5 * TILE_SIZE;
    expect(state.x).toBeGreaterThanOrEqual(wallLeftEdge - PLAYER_HALF_SIZE - 0.05);
    expect(state.x).toBeLessThanOrEqual(wallLeftEdge - PLAYER_HALF_SIZE);
    expect(state.vx).toBe(0);
  });

  it('reports which way the cart was pushing when a wall blocks each axis (#83)', () => {
    // Wall column to the right (col 5) and wall row above (row 2) of a cart at (4, 4).
    const walls: [number, number][] = [];
    for (let i = 0; i <= 8; i++) {
      walls.push([5, i], [i, 2]);
    }
    const isSolid = makeGridSolidLookup(walls);
    const dt = 1 / 60;
    const push = (moveX: number, moveY: number) => {
      const state = createCartPhysicsState(gridToWorldCenter({ col: 4, row: 4 }));
      let last = stepCartPhysics(
        state,
        { moveX, moveY, driftJustPressed: false, pspspsJustPressed: false },
        dt,
        isSolid,
      );
      for (let i = 0; i < 90; i++) {
        last = stepCartPhysics(
          state,
          { moveX, moveY, driftJustPressed: false, pspspsJustPressed: false },
          dt,
          isSolid,
        );
      }
      return last;
    };

    const right = push(1, 0);
    expect(right.blockedX).toBe(1);
    expect(right.blockedY).toBe(0);

    const up = push(0, -1);
    expect(up.blockedX).toBe(0);
    expect(up.blockedY).toBe(-1);

    // Open floor: nothing blocks.
    const freeState = createCartPhysicsState(gridToWorldCenter({ col: 4, row: 4 }));
    const free = stepCartPhysics(
      freeState,
      { moveX: -1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
      dt,
      isSolid,
    );
    expect(free.blockedX).toBe(0);
    expect(free.blockedY).toBe(0);
  });

  it('slides around shelf corners when misaligned by <= 6px and blocks when > 6px', () => {
    // Gap at row = 4, col = 5; solid shelves above (row 3) and below (row 5)
    // Wait: gap is row 4 (y = 128..160). Shelf at (5, 3) ends at y = 128.
    // Let's test single shelf at (5, 5) occupying y = 160..192, x = 160..192.
    // Player centered at y = 153 has bottom edge at 153 + 11 = 164 (4px overlap into shelf).
    // Moving right should nudge player up by 4px to y = 149 (bottom edge = 160) and pass!
    const isSolid = makeGridSolidLookup([[5, 5]]);

    // Case A: 4px misalignment (passes)
    const pass4State = createCartPhysicsState({ x: 140, y: 153 });
    for (let i = 0; i < 30; i++) {
      stepCartPhysics(
        pass4State,
        { moveX: 1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
        1 / 60,
        isSolid,
      );
      expect(isBoxColliding(pass4State.x, pass4State.y, PLAYER_HALF_SIZE, isSolid)).toBe(false);
    }
    expect(pass4State.x).toBeGreaterThan(160 + TILE_SIZE);

    // Case B: exact 6px misalignment (bottom edge = 166 -> 6px overlap, passes)
    const pass6State = createCartPhysicsState({ x: 140, y: 155 });
    for (let i = 0; i < 30; i++) {
      stepCartPhysics(
        pass6State,
        { moveX: 1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
        1 / 60,
        isSolid,
      );
      expect(isBoxColliding(pass6State.x, pass6State.y, PLAYER_HALF_SIZE, isSolid)).toBe(false);
    }
    expect(CORNER_SLIDE_MAX_PX).toBe(6);
    expect(pass6State.x).toBeGreaterThan(160 + TILE_SIZE);

    // Case C: 9px misalignment (bottom edge = 169 -> 9px overlap > 6px, blocked)
    const blocked9State = createCartPhysicsState({ x: 140, y: 158 });
    for (let i = 0; i < 30; i++) {
      stepCartPhysics(
        blocked9State,
        { moveX: 1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
        1 / 60,
        isSolid,
      );
      expect(isBoxColliding(blocked9State.x, blocked9State.y, PLAYER_HALF_SIZE, isSolid)).toBe(false);
    }
    expect(blocked9State.x).toBeLessThanOrEqual(160 - PLAYER_HALF_SIZE);
    expect(blocked9State.vx).toBe(0);
  });

  it('also performs vertical corner-slide forgiveness when moving along Y', () => {
    // Shelf at (5, 5) occupying x = 160..192, y = 160..192.
    // Player centered at x = 154 (right edge = 165 -> 5px overlap), moving down from y = 140.
    const isSolid = makeGridSolidLookup([[5, 5]]);
    const state = createCartPhysicsState({ x: 154, y: 140 });

    for (let i = 0; i < 30; i++) {
      stepCartPhysics(
        state,
        { moveX: 0, moveY: 1, driftJustPressed: false, pspspsJustPressed: false },
        1 / 60,
        isSolid,
      );
      expect(isBoxColliding(state.x, state.y, PLAYER_HALF_SIZE, isSolid)).toBe(false);
    }

    expect(state.y).toBeGreaterThan(160 + TILE_SIZE);
    expect(state.x).toBeLessThanOrEqual(160 - PLAYER_HALF_SIZE);
  });

  it('executes Cart Drift burst (~1.75x speed, 0.45s duration, 2.5s cooldown) and reports driftedFeetDelta', () => {
    const state = createCartPhysicsState({ x: 200, y: 200 });
    const dt = 0.05;

    const triggerRes = stepCartPhysics(
      state,
      { moveX: 1, moveY: 0, driftJustPressed: true, pspspsJustPressed: false },
      dt,
      NO_WALLS,
    );

    expect(triggerRes.triggeredDrift).toBe(true);
    expect(triggerRes.isDrifting).toBe(true);
    const burstSpeed = Math.hypot(state.vx, state.vy);
    expect(burstSpeed).toBeGreaterThan(BASE_MAX_SPEED);
    expect(burstSpeed).toBeCloseTo(BASE_MAX_SPEED * DRIFT_SPEED_MULTIPLIER, 4);
    expect(triggerRes.driftedFeetDelta).toBeCloseTo(triggerRes.movedDistancePx / PX_PER_FOOT, 6);
    expect(triggerRes.driftedFeetDelta).toBeGreaterThan(0);

    // Total drift duration is 0.45s (1 step of 0.05s done, 8 more steps = 0.45s)
    for (let i = 0; i < 7; i++) {
      const midRes = stepCartPhysics(
        state,
        { moveX: 1, moveY: 0, driftJustPressed: true, pspspsJustPressed: false },
        dt,
        NO_WALLS,
      );
      expect(midRes.triggeredDrift).toBe(false);
      expect(midRes.isDrifting).toBe(true);
      expect(midRes.driftedFeetDelta).toBeGreaterThan(0);
    }

    // 9th step finishes the 0.45s drift window
    const endRes = stepCartPhysics(
      state,
      { moveX: 1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
      dt,
      NO_WALLS,
    );
    expect(endRes.isDrifting).toBe(false);
    expect(endRes.driftedFeetDelta).toBeGreaterThan(0);

    // Step right after drift ends: no longer drifting, driftedFeetDelta === 0
    const postRes = stepCartPhysics(
      state,
      { moveX: 1, moveY: 0, driftJustPressed: true, pspspsJustPressed: false },
      dt,
      NO_WALLS,
    );
    expect(postRes.triggeredDrift).toBe(false);
    expect(postRes.isDrifting).toBe(false);
    expect(postRes.driftedFeetDelta).toBe(0);

    // Advance remaining cooldown until 2.5s total elapsed since trigger
    const remainingToCooldown = DRIFT_COOLDOWN_SEC - 10 * dt;
    stepCartPhysics(state, idleInput(), remainingToCooldown - 0.01, NO_WALLS);
    const tooEarly = stepCartPhysics(
      state,
      { moveX: 1, moveY: 0, driftJustPressed: true, pspspsJustPressed: false },
      0.02,
      NO_WALLS,
    );
    expect(tooEarly.triggeredDrift).toBe(false);

    // Now cooldown is 0 -> can trigger again
    const reTrigger = stepCartPhysics(
      state,
      { moveX: 0, moveY: -1, driftJustPressed: true, pspspsJustPressed: false },
      dt,
      NO_WALLS,
    );
    expect(reTrigger.triggeredDrift).toBe(true);
    expect(reTrigger.isDrifting).toBe(true);
    expect(DRIFT_DURATION_SEC).toBeCloseTo(0.45, 6);
  });

  it('prevents high-speed Drift tunneling through single-tile walls', () => {
    // Solid wall at col = 5 (x = 160..192)
    const isSolid = (col: number): boolean => col === 5;
    const state = createCartPhysicsState({ x: 144, y: 144 });

    // Trigger drift with a huge dt (0.2s -> ~58px displacement > 32px tile width)
    const res = stepCartPhysics(
      state,
      { moveX: 1, moveY: 0, driftJustPressed: true, pspspsJustPressed: false },
      0.2,
      isSolid,
    );

    expect(res.triggeredDrift).toBe(true);
    expect(state.x).toBeLessThanOrEqual(160 - PLAYER_HALF_SIZE);
    expect(isBoxColliding(state.x, state.y, PLAYER_HALF_SIZE, isSolid)).toBe(false);
  });

  it('triggers Pspsps pulse once, enforces 4.0s cooldown, and reports 192px radius', () => {
    const state = createCartPhysicsState({ x: 160, y: 160 });

    const first = stepCartPhysics(
      state,
      { moveX: 0, moveY: 0, driftJustPressed: false, pspspsJustPressed: true },
      0.016,
      NO_WALLS,
    );
    expect(first.triggeredPspsps).toBe(true);
    expect(first.pspspsRadiusPx).toBe(PSPSPS_RADIUS_PX);
    expect(first.pspspsRadiusPx).toBe(192);

    const snapshotDuringCooldown = getPlayerActionSnapshot(state);
    expect(snapshotDuringCooldown.pspspsCooldownTotal).toBe(PSPSPS_COOLDOWN_SEC);
    expect(snapshotDuringCooldown.pspspsCooldownRemaining).toBeCloseTo(PSPSPS_COOLDOWN_SEC - 0.016, 4);

    // Pressing again before 4.0s elapses is ignored
    const midCooldown = stepCartPhysics(
      state,
      { moveX: 0, moveY: 0, driftJustPressed: false, pspspsJustPressed: true },
      3.9,
      NO_WALLS,
    );
    expect(midCooldown.triggeredPspsps).toBe(false);

    // Finish remaining cooldown
    stepCartPhysics(state, idleInput(), 0.2, NO_WALLS);
    expect(getPlayerActionSnapshot(state).pspspsCooldownRemaining).toBe(0);

    // Ready to pulse again
    const second = stepCartPhysics(
      state,
      { moveX: 0, moveY: 0, driftJustPressed: false, pspspsJustPressed: true },
      0.016,
      NO_WALLS,
    );
    expect(second.triggeredPspsps).toBe(true);
    expect(second.pspspsRadiusPx).toBe(192);
  });

  it('resets state cleanly via resetCartPhysicsState', () => {
    const state = createCartPhysicsState({ x: 100, y: 100 });
    stepCartPhysics(
      state,
      { moveX: 1, moveY: 0, driftJustPressed: true, pspspsJustPressed: true },
      0.05,
      NO_WALLS,
    );
    expect(state.driftCooldownSec).toBeGreaterThan(0);
    expect(state.pspspsCooldownSec).toBeGreaterThan(0);

    resetCartPhysicsState(state, { x: 48, y: 80 });
    expect(state.x).toBe(48);
    expect(state.y).toBe(80);
    expect(state.vx).toBe(0);
    expect(state.vy).toBe(0);
    expect(state.facingX).toBe(0);
    expect(state.facingY).toBe(1);
    expect(state.driftRemainingSec).toBe(0);
    expect(state.driftCooldownSec).toBe(0);
    expect(state.pspspsCooldownSec).toBe(0);
  });

  it('scales top speed, distance traveled, and Drift burst speed by speedMultiplier', () => {
    const baseState = createCartPhysicsState({ x: 200, y: 200 });
    const boostedState = createCartPhysicsState({ x: 200, y: 200 });
    const dt = 1 / 60;
    const boostMult = 1.36;

    for (let i = 0; i < 40; i++) {
      stepCartPhysics(
        baseState,
        { moveX: 1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
        dt,
        NO_WALLS,
      );
      stepCartPhysics(
        boostedState,
        { moveX: 1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
        dt,
        NO_WALLS,
        { speedMultiplier: boostMult },
      );
    }

    expect(baseState.vx).toBeCloseTo(BASE_MAX_SPEED, 4);
    expect(boostedState.vx).toBeCloseTo(BASE_MAX_SPEED * boostMult, 4);
    expect(boostedState.x - 200).toBeGreaterThan((baseState.x - 200) * 1.25);

    const driftRes = stepCartPhysics(
      boostedState,
      { moveX: 1, moveY: 0, driftJustPressed: true, pspspsJustPressed: false },
      dt,
      NO_WALLS,
      { speedMultiplier: boostMult },
    );
    expect(driftRes.triggeredDrift).toBe(true);
    expect(boostedState.vx).toBeCloseTo(BASE_MAX_SPEED * DRIFT_SPEED_MULTIPLIER * boostMult, 4);
  });

  it('mirrors steering and facing direction when invertInput is true', () => {
    const state = createCartPhysicsState({ x: 300, y: 300 });
    const dt = 1 / 60;

    for (let i = 0; i < 20; i++) {
      stepCartPhysics(
        state,
        { moveX: 1, moveY: 1, driftJustPressed: false, pspspsJustPressed: false },
        dt,
        NO_WALLS,
        { invertInput: true },
      );
    }

    expect(state.x).toBeLessThan(300);
    expect(state.y).toBeLessThan(300);
    expect(state.facingX).toBeCloseTo(-Math.SQRT1_2, 6);
    expect(state.facingY).toBeCloseTo(-Math.SQRT1_2, 6);
  });

  it('applies gentle leftward lateralPullX while idle/moving vertically and respects walls', () => {
    const idlePullState = createCartPhysicsState({ x: 240, y: 240 });
    const dt = 1 / 60;

    for (let i = 0; i < 30; i++) {
      stepCartPhysics(idlePullState, idleInput(), dt, NO_WALLS, { lateralPullX: -48 });
    }
    expect(idlePullState.x).toBeCloseTo(240 - 48 * 0.5, 3);
    expect(idlePullState.y).toBe(240);

    // Counter-steering rightward overcomes gentle -48 px/s pull.
    const counterState = createCartPhysicsState({ x: 240, y: 240 });
    for (let i = 0; i < 30; i++) {
      stepCartPhysics(
        counterState,
        { moveX: 1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
        dt,
        NO_WALLS,
        { lateralPullX: -48 },
      );
    }
    expect(counterState.x).toBeGreaterThan(240);

    // Wall at col = 5 (right edge = 192); player starts near wall and drifts left into it cleanly.
    const isSolid = (col: number): boolean => col === 5;
    const wallState = createCartPhysicsState({ x: 6 * TILE_SIZE + PLAYER_HALF_SIZE + 4, y: 160 });
    for (let i = 0; i < 30; i++) {
      stepCartPhysics(wallState, idleInput(), dt, isSolid, { lateralPullX: -48 });
      expect(isBoxColliding(wallState.x, wallState.y, PLAYER_HALF_SIZE, isSolid)).toBe(false);
    }
    expect(wallState.x).toBeGreaterThanOrEqual(6 * TILE_SIZE + PLAYER_HALF_SIZE - 0.05);
    expect(isBoxColliding(wallState.x, wallState.y, PLAYER_HALF_SIZE, isSolid)).toBe(false);
  });

  it('reduces acceleration and deceleration on ice while preserving wall and corner-slide safety', () => {
    const dryState = createCartPhysicsState({ x: 200, y: 200 });
    const iceState = createCartPhysicsState({ x: 200, y: 200 });
    const dt = 0.05;

    // 1. Slower acceleration on ice (0.38x CART_ACCEL).
    stepCartPhysics(
      dryState,
      { moveX: 1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
      dt,
      NO_WALLS,
      { onIce: false },
    );
    stepCartPhysics(
      iceState,
      { moveX: 1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
      dt,
      NO_WALLS,
      { onIce: true },
    );
    expect(dryState.vx).toBeCloseTo(CART_ACCEL * dt, 4);
    expect(iceState.vx).toBeCloseTo(CART_ACCEL * ICE_ACCEL_MULTIPLIER * dt, 4);
    expect(iceState.vx).toBeLessThan(dryState.vx);

    // Bring both up to full speed, then release input to verify extended ice drift/coasting (0.22x CART_DECEL).
    for (let i = 0; i < 20; i += 1) {
      stepCartPhysics(
        dryState,
        { moveX: 1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
        dt,
        NO_WALLS,
        { onIce: false },
      );
      stepCartPhysics(
        iceState,
        { moveX: 1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
        dt,
        NO_WALLS,
        { onIce: true },
      );
    }
    expect(dryState.vx).toBeCloseTo(BASE_MAX_SPEED, 4);
    expect(iceState.vx).toBeCloseTo(BASE_MAX_SPEED, 4);

    stepCartPhysics(dryState, idleInput(), dt, NO_WALLS, { onIce: false });
    stepCartPhysics(iceState, idleInput(), dt, NO_WALLS, { onIce: true });
    expect(dryState.vx).toBeCloseTo(BASE_MAX_SPEED - CART_DECEL * dt, 4);
    expect(iceState.vx).toBeCloseTo(BASE_MAX_SPEED - CART_DECEL * ICE_DECEL_MULTIPLIER * dt, 4);
    expect(iceState.vx).toBeGreaterThan(dryState.vx);

    // 2. Corner-slide and wall collision remain solid on ice.
    const isSolid = makeGridSolidLookup([[5, 5]]);
    const cornerIce = createCartPhysicsState({ x: 140, y: 154 });
    for (let i = 0; i < 40; i += 1) {
      stepCartPhysics(
        cornerIce,
        { moveX: 1, moveY: 0, driftJustPressed: false, pspspsJustPressed: false },
        1 / 60,
        isSolid,
        { onIce: true },
      );
      expect(isBoxColliding(cornerIce.x, cornerIce.y, PLAYER_HALF_SIZE, isSolid)).toBe(false);
    }
    expect(cornerIce.x).toBeGreaterThan(160 + TILE_SIZE);
  });
});
