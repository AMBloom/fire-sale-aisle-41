import { describe, expect, it } from 'vitest';
import { Rng } from '../../util/Rng.ts';
import { gridToWorldCenter } from '../world/types.ts';
import { isBoxColliding, PSPSPS_RADIUS_PX, type SolidTileLookup } from './cartPhysics.ts';
import {
  CAT_DASH_SPEED,
  CAT_HALF_SIZE,
  CAT_LURED_SPEED,
  CAT_PAW_STEP_PX,
  CAT_PICKUP_RADIUS_PX,
  CAT_WANDER_SPEED,
  CATNIP_MAGNET_RADIUS_PX,
  createCatAiState,
  DECOY_MAGNET_RADIUS_PX,
  stepCatAi,
  triggerCatPspspsLure,
} from './catAi.ts';
import { makeGridSolidLookup } from './testGrid.testHelper.ts';

const NO_WALLS: SolidTileLookup = () => false;

describe('catAi', () => {
  it('wanders at CAT_WANDER_SPEED and avoids solid walls cleanly', () => {
    const rng = new Rng(101);
    const spawn = gridToWorldCenter({ col: 3, row: 3 }); // (112, 112)
    const state = createCatAiState(spawn, rng);
    state.mode = 'wander';
    state.dirX = 1;
    state.dirY = 0;
    state.modeTimerSec = 5;

    // Wall column at col = 5 (x >= 160)
    const isSolid = makeGridSolidLookup([
      [5, 1],
      [5, 2],
      [5, 3],
      [5, 4],
      [5, 5],
    ]);

    const dt = 1 / 60;
    const first = stepCatAi(state, {
      dtSec: dt,
      playerX: 500,
      playerY: 500,
      hasCatnipMagnet: false,
      isSolid,
      rng,
    });
    expect(first.movedDistancePx).toBeCloseTo(CAT_WANDER_SPEED * dt, 4);

    // Walk into wall and verify it never overlaps solid tiles and redirects
    let redirected = false;
    for (let i = 0; i < 120; i += 1) {
      stepCatAi(state, {
        dtSec: dt,
        playerX: 500,
        playerY: 500,
        hasCatnipMagnet: false,
        isSolid,
        rng,
      });
      expect(isBoxColliding(state.x, state.y, CAT_HALF_SIZE, isSolid)).toBe(false);
      if (state.dirX !== 1 || state.dirY !== 0) {
        redirected = true;
      }
    }
    expect(redirected).toBe(true);
  });

  it('stands still in loaf mode until timer expires, then transitions to wander or dash', () => {
    const rng = new Rng(202);
    const state = createCatAiState({ x: 200, y: 200 }, rng);
    state.mode = 'loaf';
    state.modeTimerSec = 0.5;

    const loafStep = stepCatAi(state, {
      dtSec: 0.25,
      playerX: 600,
      playerY: 600,
      hasCatnipMagnet: false,
      isSolid: NO_WALLS,
      rng,
    });
    expect(loafStep.mode).toBe('loaf');
    expect(loafStep.movedDistancePx).toBe(0);

    const wakeStep = stepCatAi(state, {
      dtSec: 0.3,
      playerX: 600,
      playerY: 600,
      hasCatnipMagnet: false,
      isSolid: NO_WALLS,
      rng,
    });
    expect(['wander', 'dash']).toContain(wakeStep.mode);

    const speedStep = stepCatAi(state, {
      dtSec: 0.1,
      playerX: 600,
      playerY: 600,
      hasCatnipMagnet: false,
      isSolid: NO_WALLS,
      rng,
    });
    const expectedSpeed = speedStep.mode === 'dash' ? CAT_DASH_SPEED : CAT_WANDER_SPEED;
    if (speedStep.mode === 'dash' || speedStep.mode === 'wander') {
      expect(speedStep.movedDistancePx).toBeCloseTo(expectedSpeed * 0.1, 3);
    }
  });

  it('triggers Pspsps lure within 192px and ignores pulses outside 192px', () => {
    const rng = new Rng(303);
    const state = createCatAiState({ x: 100, y: 100 }, rng);
    state.mode = 'loaf';

    // Outside PSPSPS_RADIUS_PX (192px)
    const missed = triggerCatPspspsLure(state, 100 + PSPSPS_RADIUS_PX + 1, 100);
    expect(missed).toBe(false);
    expect(state.mode).toBe('loaf');

    // Exactly inside PSPSPS_RADIUS_PX (192px)
    const hit = triggerCatPspspsLure(state, 100 + PSPSPS_RADIUS_PX, 100);
    expect(hit).toBe(true);
    expect(state.mode).toBe('lured');
    expect(state.lureTimerSec).toBeCloseTo(3.2, 5);
    expect(state.lureTargetX).toBe(100 + PSPSPS_RADIUS_PX);
    expect(state.lureTargetY).toBe(100);
  });

  it('navigates lured cats around shelf corners without getting stuck', () => {
    const rng = new Rng(404);
    // Single shelf obstacle at col = 5, row = 4 (x: 160..192, y: 128..160)
    const isSolid = makeGridSolidLookup([[5, 4]]);
    const spawn = gridToWorldCenter({ col: 4, row: 4 }); // (144, 144)
    const target = gridToWorldCenter({ col: 6, row: 4 }); // (208, 144)
    const state = createCatAiState(spawn, rng);

    expect(triggerCatPspspsLure(state, target.x, target.y, PSPSPS_RADIUS_PX)).toBe(true);

    const dt = 1 / 60;
    let reached = false;
    for (let i = 0; i < 120; i += 1) {
      const res = stepCatAi(state, {
        dtSec: dt,
        playerX: 900,
        playerY: 900,
        hasCatnipMagnet: false,
        isSolid,
        rng,
      });
      expect(isBoxColliding(state.x, state.y, CAT_HALF_SIZE, isSolid)).toBe(false);
      if (Math.hypot(target.x - res.x, target.y - res.y) < 4) {
        reached = true;
        break;
      }
    }
    expect(reached).toBe(true);
  });

  it('activates Catnip Gouda magnet within 320px and ignores beyond 320px', () => {
    const rng = new Rng(505);
    const farState = createCatAiState({ x: 100, y: 100 }, rng);
    farState.mode = 'loaf';
    farState.modeTimerSec = 5;

    const farRes = stepCatAi(farState, {
      dtSec: 0.1,
      playerX: 100 + CATNIP_MAGNET_RADIUS_PX + 5,
      playerY: 100,
      hasCatnipMagnet: true,
      isSolid: NO_WALLS,
      rng,
    });
    expect(farRes.mode).toBe('loaf');
    expect(farRes.movedDistancePx).toBe(0);

    const nearState = createCatAiState({ x: 100, y: 100 }, rng);
    nearState.mode = 'loaf';
    nearState.modeTimerSec = 5;

    const nearRes = stepCatAi(nearState, {
      dtSec: 0.1,
      playerX: 100 + CATNIP_MAGNET_RADIUS_PX - 10,
      playerY: 100,
      hasCatnipMagnet: true,
      isSolid: NO_WALLS,
      rng,
    });
    expect(nearRes.mode).toBe('lured');
    expect(nearRes.movedDistancePx).toBeCloseTo(CAT_LURED_SPEED * 0.1, 3);
    expect(nearState.lureTimerSec).toBeGreaterThanOrEqual(0.3);
  });

  it('lures toward a Rotisserie Decoy inside its radius, not beyond it (#77)', () => {
    const rng = new Rng(515);
    const far = createCatAiState({ x: 100, y: 100 }, rng);
    far.mode = 'loaf';
    far.modeTimerSec = 5;
    const farRes = stepCatAi(far, {
      dtSec: 0.1,
      playerX: 2000,
      playerY: 2000,
      hasCatnipMagnet: false,
      decoyPoint: { x: 100 + DECOY_MAGNET_RADIUS_PX + 5, y: 100 },
      isSolid: NO_WALLS,
      rng,
    });
    expect(farRes.mode).toBe('loaf');

    const near = createCatAiState({ x: 100, y: 100 }, rng);
    near.mode = 'loaf';
    near.modeTimerSec = 5;
    const nearRes = stepCatAi(near, {
      dtSec: 0.1,
      playerX: 2000,
      playerY: 2000,
      hasCatnipMagnet: false,
      decoyPoint: { x: 100 + DECOY_MAGNET_RADIUS_PX - 10, y: 100 },
      isSolid: NO_WALLS,
      rng,
    });
    expect(nearRes.mode).toBe('lured');
    expect(nearRes.x).toBeGreaterThan(100);
    expect(near.lureTargetX).toBe(100 + DECOY_MAGNET_RADIUS_PX - 10);
    expect(DECOY_MAGNET_RADIUS_PX).toBeLessThan(CATNIP_MAGNET_RADIUS_PX);
  });

  it('follows the catnip magnet over a decoy when both are in range', () => {
    const rng = new Rng(525);
    const state = createCatAiState({ x: 500, y: 500 }, rng);
    state.mode = 'loaf';
    state.modeTimerSec = 5;
    stepCatAi(state, {
      dtSec: 0.1,
      playerX: 400,
      playerY: 500,
      hasCatnipMagnet: true,
      decoyPoint: { x: 600, y: 500 },
      isSolid: NO_WALLS,
      rng,
    });
    expect(state.lureTargetX).toBe(400);
    expect(state.x).toBeLessThan(500);
  });

  it('tracks paw print cadence every CAT_PAW_STEP_PX and rescues on overlap', () => {
    const rng = new Rng(606);
    const state = createCatAiState({ x: 100, y: 100 }, rng);
    state.mode = 'wander';
    state.dirX = 1;
    state.dirY = 0;
    state.modeTimerSec = 5;

    // Move 0.1s at 64px/s = 6.4px (< 14px)
    const step1 = stepCatAi(state, {
      dtSec: 0.1,
      playerX: 500,
      playerY: 500,
      hasCatnipMagnet: false,
      isSolid: NO_WALLS,
      rng,
    });
    expect(step1.shouldStampPaw).toBe(false);

    // Move another 0.15s at 64px/s = 9.6px -> total 16.0px >= 14px -> stamp and remainder ~2.0px
    const step2 = stepCatAi(state, {
      dtSec: 0.15,
      playerX: 500,
      playerY: 500,
      hasCatnipMagnet: false,
      isSolid: NO_WALLS,
      rng,
    });
    expect(step2.shouldStampPaw).toBe(true);
    expect(state.pawAccumPx).toBeCloseTo(16.0 - CAT_PAW_STEP_PX, 4);

    // Rescue within CAT_PICKUP_RADIUS_PX (24px)
    const rescueRes = stepCatAi(state, {
      dtSec: 1 / 60,
      playerX: state.x + CAT_PICKUP_RADIUS_PX - 1,
      playerY: state.y,
      hasCatnipMagnet: false,
      isSolid: NO_WALLS,
      rng,
    });
    expect(rescueRes.rescuedNow).toBe(true);
    expect(rescueRes.mode).toBe('rescued');

    // Subsequent lure or step is a no-op
    expect(triggerCatPspspsLure(state, state.x, state.y)).toBe(false);
    const afterRescue = stepCatAi(state, {
      dtSec: 0.1,
      playerX: state.x,
      playerY: state.y,
      hasCatnipMagnet: true,
      isSolid: NO_WALLS,
      rng,
    });
    expect(afterRescue.rescuedNow).toBe(false);
    expect(afterRescue.movedDistancePx).toBe(0);
    expect(afterRescue.mode).toBe('rescued');
  });
});
