import { TILE_SIZE, type CartActionSnapshot, type WorldPoint } from '../world/types.ts';

export const PLAYER_HALF_SIZE = 11;
export const CORNER_SLIDE_MAX_PX = 6;
export const BASE_MAX_SPEED = 168;
export const CART_ACCEL = 1400;
export const CART_DECEL = 1100;
export const ICE_ACCEL_MULTIPLIER = 0.38;
export const ICE_DECEL_MULTIPLIER = 0.22;
export const DRIFT_SPEED_MULTIPLIER = 1.75;
export const DRIFT_DURATION_SEC = 0.45;
export const DRIFT_COOLDOWN_SEC = 2.5;
export const PSPSPS_COOLDOWN_SEC = 4.0;
export const PSPSPS_RADIUS_PX = 6 * TILE_SIZE;
export const PX_PER_FOOT = 8;

const SUBSTEP_MAX_PX = 4;
const DRIFT_STEER_BLEND = 0.25;
const DRIFT_ACCEL_MULTIPLIER = 4;
const CORNER_SLIDE_LEAD_PX = 1.5;
const SNAP_SEARCH_ITERS = 10;

export type SolidTileLookup = (col: number, row: number) => boolean;

export interface CartInput {
  readonly moveX: number;
  readonly moveY: number;
  readonly driftJustPressed: boolean;
  readonly pspspsJustPressed: boolean;
}

export interface CartPhysicsModifiers {
  readonly speedMultiplier?: number;
  readonly invertInput?: boolean;
  readonly lateralPullX?: number;
  readonly onIce?: boolean;
}

export interface CartPhysicsState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facingX: number;
  facingY: number;
  driftRemainingSec: number;
  driftCooldownSec: number;
  driftDirX: number;
  driftDirY: number;
  pspspsCooldownSec: number;
}

export interface CartStepResult {
  readonly prevX: number;
  readonly prevY: number;
  readonly x: number;
  readonly y: number;
  readonly movedDistancePx: number;
  readonly driftedFeetDelta: number;
  readonly isDrifting: boolean;
  readonly triggeredDrift: boolean;
  readonly triggeredPspsps: boolean;
  readonly pspspsRadiusPx: number;
  /**
   * Which way the cart was pushing when a wall stopped it this step, per axis: -1, 1, or 0 when
   * that axis wasn't blocked. Bump quips (#83) use it to find the tile the cart ran into.
   */
  readonly blockedX: -1 | 0 | 1;
  readonly blockedY: -1 | 0 | 1;
}

/**
 * Allocates a fresh cart physics state centered at `spawn`, facing down by default.
 */
export function createCartPhysicsState(spawn: WorldPoint): CartPhysicsState {
  return {
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    facingX: 0,
    facingY: 1,
    driftRemainingSec: 0,
    driftCooldownSec: 0,
    driftDirX: 0,
    driftDirY: 1,
    pspspsCooldownSec: 0,
  };
}

/**
 * Resets an existing cart physics state in-place back to `spawn`.
 */
export function resetCartPhysicsState(state: CartPhysicsState, spawn: WorldPoint): void {
  state.x = spawn.x;
  state.y = spawn.y;
  state.vx = 0;
  state.vy = 0;
  state.facingX = 0;
  state.facingY = 1;
  state.driftRemainingSec = 0;
  state.driftCooldownSec = 0;
  state.driftDirX = 0;
  state.driftDirY = 1;
  state.pspspsCooldownSec = 0;
}

/**
 * Returns true if the centered AABB `[cx - halfSize, cx + halfSize] x [cy - halfSize, cy + halfSize]`
 * overlaps any solid tile. Exact boundary contact (flush edge) does not count as overlap.
 */
export function isBoxColliding(cx: number, cy: number, halfSize: number, isSolid: SolidTileLookup): boolean {
  const eps = halfSize > 0 ? Math.min(1e-4, halfSize * 0.5) : 0;
  const minCol = Math.floor((cx - halfSize + eps) / TILE_SIZE);
  const maxCol = Math.floor((cx + halfSize - eps) / TILE_SIZE);
  const minRow = Math.floor((cy - halfSize + eps) / TILE_SIZE);
  const maxRow = Math.floor((cy + halfSize - eps) / TILE_SIZE);

  for (let row = minRow; row <= maxRow; row++) {
    for (let col = minCol; col <= maxCol; col++) {
      if (isSolid(col, row)) {
        return true;
      }
    }
  }
  return false;
}

function tickTimer(value: number, dtSec: number): number {
  const next = value - dtSec;
  return next <= 1e-6 ? 0 : next;
}

function moveVecToward(
  vx: number,
  vy: number,
  targetVx: number,
  targetVy: number,
  maxDelta: number,
): { vx: number; vy: number } {
  const dx = targetVx - vx;
  const dy = targetVy - vy;
  const dist = Math.hypot(dx, dy);
  if (dist <= maxDelta || dist <= 1e-9) {
    return { vx: targetVx, vy: targetVy };
  }
  const scale = maxDelta / dist;
  return {
    vx: vx + dx * scale,
    vy: vy + dy * scale,
  };
}

/**
 * Finds the smallest perpendicular corner-slide offset in `1..CORNER_SLIDE_MAX_PX`
 * that clears `nextPos` without steering against strong perpendicular player input.
 */
function findCornerSlideOffset(
  state: CartPhysicsState,
  axis: 'x' | 'y',
  nextAxisVal: number,
  perpInputNorm: number,
  isSolid: SolidTileLookup,
): number | null {
  const restrictByInput = Math.abs(perpInputNorm) > 0.25;
  const allowPlus = !restrictByInput || perpInputNorm > 0;
  const allowMinus = !restrictByInput || perpInputNorm < 0;

  for (let d = 1; d <= CORNER_SLIDE_MAX_PX; d++) {
    const plusClears =
      allowPlus &&
      (axis === 'x'
        ? !isBoxColliding(nextAxisVal, state.y + d, PLAYER_HALF_SIZE, isSolid)
        : !isBoxColliding(state.x + d, nextAxisVal, PLAYER_HALF_SIZE, isSolid));

    const minusClears =
      allowMinus &&
      (axis === 'x'
        ? !isBoxColliding(nextAxisVal, state.y - d, PLAYER_HALF_SIZE, isSolid)
        : !isBoxColliding(state.x - d, nextAxisVal, PLAYER_HALF_SIZE, isSolid));

    if (plusClears && !minusClears) {
      return d;
    }
    if (minusClears && !plusClears) {
      return -d;
    }
  }
  return null;
}

function snapAxisToWall(
  state: CartPhysicsState,
  axis: 'x' | 'y',
  blockedTarget: number,
  isSolid: SolidTileLookup,
): void {
  const startVal = axis === 'x' ? state.x : state.y;
  const startColliding = isBoxColliding(state.x, state.y, PLAYER_HALF_SIZE, isSolid);
  if (startColliding) {
    return;
  }

  let low = startVal;
  let high = blockedTarget;
  for (let i = 0; i < SNAP_SEARCH_ITERS; i++) {
    const mid = (low + high) * 0.5;
    const collides =
      axis === 'x'
        ? isBoxColliding(mid, state.y, PLAYER_HALF_SIZE, isSolid)
        : isBoxColliding(state.x, mid, PLAYER_HALF_SIZE, isSolid);
    if (collides) {
      high = mid;
    } else {
      low = mid;
    }
  }

  if (axis === 'x') {
    state.x = low;
  } else {
    state.y = low;
  }
}

/**
 * Advances cart physics by `dtSec` with unit-normalized input, Drift burst,
 * Pspsps pulse cooldowns, sub-stepped AABB movement, and <= 6px corner-slide forgiveness.
 */
export function stepCartPhysics(
  state: CartPhysicsState,
  input: CartInput,
  dtSec: number,
  isSolid: SolidTileLookup,
  modifiers?: CartPhysicsModifiers,
): CartStepResult {
  const prevX = state.x;
  const prevY = state.y;

  if (!Number.isFinite(dtSec) || dtSec <= 0) {
    return {
      prevX,
      prevY,
      x: state.x,
      y: state.y,
      movedDistancePx: 0,
      driftedFeetDelta: 0,
      isDrifting: state.driftRemainingSec > 0,
      triggeredDrift: false,
      triggeredPspsps: false,
      pspspsRadiusPx: PSPSPS_RADIUS_PX,
      blockedX: 0,
      blockedY: 0,
    };
  }

  const speedMult =
    modifiers?.speedMultiplier !== undefined && Number.isFinite(modifiers.speedMultiplier)
      ? Math.max(0.1, modifiers.speedMultiplier)
      : 1;
  const invertInput = modifiers?.invertInput ?? false;
  const lateralPullX =
    modifiers?.lateralPullX !== undefined && Number.isFinite(modifiers.lateralPullX)
      ? modifiers.lateralPullX
      : 0;
  const onIce = modifiers?.onIce ?? false;
  const effAccel = onIce ? CART_ACCEL * ICE_ACCEL_MULTIPLIER : CART_ACCEL;
  const effDecel = onIce ? CART_DECEL * ICE_DECEL_MULTIPLIER : CART_DECEL;

  const effMoveX = invertInput ? -input.moveX : input.moveX;
  const effMoveY = invertInput ? -input.moveY : input.moveY;

  const rawMag = Math.hypot(effMoveX, effMoveY);
  const hasInput = rawMag > 1e-5;
  const normX = hasInput ? effMoveX / rawMag : 0;
  const normY = hasInput ? effMoveY / rawMag : 0;

  if (hasInput) {
    state.facingX = normX;
    state.facingY = normY;
  }

  let triggeredDrift = false;
  if (input.driftJustPressed && state.driftCooldownSec <= 0 && state.driftRemainingSec <= 0) {
    const facingMag = Math.hypot(state.facingX, state.facingY);
    const dirX = hasInput ? normX : facingMag > 1e-5 ? state.facingX / facingMag : 0;
    const dirY = hasInput ? normY : facingMag > 1e-5 ? state.facingY / facingMag : 1;
    state.driftDirX = dirX;
    state.driftDirY = dirY;
    state.driftRemainingSec = DRIFT_DURATION_SEC;
    state.driftCooldownSec = DRIFT_COOLDOWN_SEC;
    triggeredDrift = true;
  }

  let triggeredPspsps = false;
  if (input.pspspsJustPressed && state.pspspsCooldownSec <= 0) {
    state.pspspsCooldownSec = PSPSPS_COOLDOWN_SEC;
    triggeredPspsps = true;
  }

  const maxSpeed = BASE_MAX_SPEED * speedMult;
  const wasDrifting = state.driftRemainingSec > 0;
  if (wasDrifting) {
    let dirX = state.driftDirX;
    let dirY = state.driftDirY;
    if (hasInput) {
      const blendX = state.driftDirX * (1 - DRIFT_STEER_BLEND) + normX * DRIFT_STEER_BLEND;
      const blendY = state.driftDirY * (1 - DRIFT_STEER_BLEND) + normY * DRIFT_STEER_BLEND;
      const blendMag = Math.hypot(blendX, blendY);
      if (blendMag > 1e-5) {
        dirX = blendX / blendMag;
        dirY = blendY / blendMag;
      }
    }
    const burstSpeed = maxSpeed * DRIFT_SPEED_MULTIPLIER;
    if (triggeredDrift) {
      state.vx = dirX * burstSpeed;
      state.vy = dirY * burstSpeed;
    } else {
      const nextVel = moveVecToward(
        state.vx,
        state.vy,
        dirX * burstSpeed,
        dirY * burstSpeed,
        CART_ACCEL * DRIFT_ACCEL_MULTIPLIER * dtSec,
      );
      state.vx = nextVel.vx;
      state.vy = nextVel.vy;
    }
  } else if (hasInput) {
    const nextVel = moveVecToward(state.vx, state.vy, normX * maxSpeed, normY * maxSpeed, effAccel * dtSec);
    state.vx = nextVel.vx;
    state.vy = nextVel.vy;
  } else {
    const nextVel = moveVecToward(state.vx, state.vy, 0, 0, effDecel * dtSec);
    state.vx = nextVel.vx;
    state.vy = nextVel.vy;
  }

  const totalDx = (state.vx + lateralPullX) * dtSec;
  const totalDy = state.vy * dtSec;
  const maxDisp = Math.max(Math.abs(totalDx), Math.abs(totalDy));
  const steps = Math.max(1, Math.ceil(maxDisp / SUBSTEP_MAX_PX));
  const stepDx = totalDx / steps;
  const stepDy = totalDy / steps;

  let blockedX = false;
  let blockedY = false;

  for (let i = 0; i < steps; i++) {
    const curDx = blockedX ? 0 : stepDx;
    if (Math.abs(curDx) > 1e-5) {
      const nextX = state.x + curDx;
      if (!isBoxColliding(nextX, state.y, PLAYER_HALF_SIZE, isSolid)) {
        state.x = nextX;
      } else {
        const offset = findCornerSlideOffset(state, 'x', nextX, normY, isSolid);
        if (offset !== null) {
          const maxNudge =
            Math.abs(offset) <= CORNER_SLIDE_LEAD_PX
              ? Math.abs(offset)
              : Math.abs(curDx) + CORNER_SLIDE_LEAD_PX;
          const nudge = Math.sign(offset) * Math.min(Math.abs(offset), maxNudge);
          const nudgedY = state.y + nudge;
          if (!isBoxColliding(state.x, nudgedY, PLAYER_HALF_SIZE, isSolid)) {
            state.y = nudgedY;
          }
          if (!isBoxColliding(nextX, state.y, PLAYER_HALF_SIZE, isSolid)) {
            state.x = nextX;
          }
        } else {
          snapAxisToWall(state, 'x', nextX, isSolid);
          state.vx = 0;
          blockedX = true;
        }
      }
    }

    const curDy = blockedY ? 0 : stepDy;
    if (Math.abs(curDy) > 1e-5) {
      const nextY = state.y + curDy;
      if (!isBoxColliding(state.x, nextY, PLAYER_HALF_SIZE, isSolid)) {
        state.y = nextY;
      } else {
        const offset = findCornerSlideOffset(state, 'y', nextY, normX, isSolid);
        if (offset !== null) {
          const maxNudge =
            Math.abs(offset) <= CORNER_SLIDE_LEAD_PX
              ? Math.abs(offset)
              : Math.abs(curDy) + CORNER_SLIDE_LEAD_PX;
          const nudge = Math.sign(offset) * Math.min(Math.abs(offset), maxNudge);
          const nudgedX = state.x + nudge;
          if (!isBoxColliding(nudgedX, state.y, PLAYER_HALF_SIZE, isSolid)) {
            state.x = nudgedX;
          }
          if (!isBoxColliding(state.x, nextY, PLAYER_HALF_SIZE, isSolid)) {
            state.y = nextY;
          }
        } else {
          snapAxisToWall(state, 'y', nextY, isSolid);
          state.vy = 0;
          blockedY = true;
        }
      }
    }
  }

  state.driftRemainingSec = tickTimer(state.driftRemainingSec, dtSec);
  state.driftCooldownSec = tickTimer(state.driftCooldownSec, dtSec);
  state.pspspsCooldownSec = tickTimer(state.pspspsCooldownSec, dtSec);

  const movedDistancePx = Math.hypot(state.x - prevX, state.y - prevY);
  const driftedFeetDelta = wasDrifting ? movedDistancePx / PX_PER_FOOT : 0;

  return {
    prevX,
    prevY,
    x: state.x,
    y: state.y,
    movedDistancePx,
    driftedFeetDelta,
    isDrifting: state.driftRemainingSec > 0,
    triggeredDrift,
    triggeredPspsps,
    pspspsRadiusPx: PSPSPS_RADIUS_PX,
    blockedX: blockedX ? (stepDx > 0 ? 1 : -1) : 0,
    blockedY: blockedY ? (stepDy > 0 ? 1 : -1) : 0,
  };
}

/**
 * Returns a read-only snapshot of Drift and Pspsps cooldown timers for the HUD.
 */
export function getPlayerActionSnapshot(state: CartPhysicsState): CartActionSnapshot {
  return {
    driftCooldownRemaining: state.driftCooldownSec,
    driftCooldownTotal: DRIFT_COOLDOWN_SEC,
    isDrifting: state.driftRemainingSec > 0,
    pspspsCooldownRemaining: state.pspspsCooldownSec,
    pspspsCooldownTotal: PSPSPS_COOLDOWN_SEC,
  };
}
