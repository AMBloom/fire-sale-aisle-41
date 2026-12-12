import { gridToWorldCenter, TILE_SIZE, type ForkliftPatrolSpec, type WorldPoint } from '../world/types.ts';
import { PLAYER_HALF_SIZE } from './cartPhysics.ts';

export const FORKLIFT_HALF_SIZE = 13;
export const FORKLIFT_HEADLIGHT_LENGTH_PX = 2 * TILE_SIZE;
export const FORKLIFT_BEEP_RADIUS_PX = 6 * TILE_SIZE;
export const FORKLIFT_BEEP_COOLDOWN_SEC = 1.4;

const FORKLIFT_HEADLIGHT_ORIGIN_OFFSET_PX = 14;
const COOLDOWN_EPSILON = 1e-6;
const DIST_EPSILON = 1e-6;

export interface ForkliftHeadlightZone {
  readonly originX: number;
  readonly originY: number;
  readonly endX: number;
  readonly endY: number;
  readonly dirX: number;
  readonly dirY: number;
}

export interface ForkliftState {
  readonly id: string;
  readonly waypoints: readonly WorldPoint[];
  readonly speedPxSec: number;
  targetWaypointIndex: number;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  beepCooldownSec: number;
  elapsedSec: number;
}

export interface ForkliftStepResult {
  readonly x: number;
  readonly y: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly shouldBeep: boolean;
  readonly hitPlayer: boolean;
  readonly headlightZone: ForkliftHeadlightZone;
}

function wrapIndex(index: number, length: number): number {
  if (length <= 0 || !Number.isFinite(index)) {
    return 0;
  }
  const truncated = Math.trunc(index);
  return ((truncated % length) + length) % length;
}

function computeUnitDirection(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): { dirX: number; dirY: number } | null {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy);
  if (dist <= DIST_EPSILON) {
    return null;
  }
  return { dirX: dx / dist, dirY: dy / dist };
}

function resolveInitialDirection(
  waypoints: readonly WorldPoint[],
  startIndex: number,
): { dirX: number; dirY: number } {
  const len = waypoints.length;
  if (len < 2) {
    return { dirX: 1, dirY: 0 };
  }
  const origin = waypoints[startIndex];
  for (let offset = 1; offset < len; offset += 1) {
    const candidate = waypoints[(startIndex + offset) % len];
    const unit = computeUnitDirection(origin.x, origin.y, candidate.x, candidate.y);
    if (unit !== null) {
      return unit;
    }
  }
  return { dirX: 1, dirY: 0 };
}

function buildHeadlightZone(x: number, y: number, dirX: number, dirY: number): ForkliftHeadlightZone {
  const originX = x + dirX * FORKLIFT_HEADLIGHT_ORIGIN_OFFSET_PX;
  const originY = y + dirY * FORKLIFT_HEADLIGHT_ORIGIN_OFFSET_PX;
  return {
    originX,
    originY,
    endX: originX + dirX * FORKLIFT_HEADLIGHT_LENGTH_PX,
    endY: originY + dirY * FORKLIFT_HEADLIGHT_LENGTH_PX,
    dirX,
    dirY,
  };
}

function checkPlayerOverlap(forkliftX: number, forkliftY: number, playerPos: WorldPoint): boolean {
  const threshold = FORKLIFT_HALF_SIZE + PLAYER_HALF_SIZE;
  return Math.abs(forkliftX - playerPos.x) < threshold && Math.abs(forkliftY - playerPos.y) < threshold;
}

/**
 * Initializes a closed-loop forklift patrol state from a grid-based `ForkliftPatrolSpec`.
 */
export function createForkliftState(spec: ForkliftPatrolSpec): ForkliftState {
  const waypoints = spec.waypoints.map((coord) => gridToWorldCenter(coord));
  const speedPxSec = Number.isFinite(spec.speedPxSec) ? Math.max(0, spec.speedPxSec) : 0;

  if (waypoints.length === 0) {
    return {
      id: spec.id,
      waypoints,
      speedPxSec,
      targetWaypointIndex: 0,
      x: 0,
      y: 0,
      dirX: 1,
      dirY: 0,
      beepCooldownSec: 0,
      elapsedSec: 0,
    };
  }

  const startIdx = wrapIndex(spec.startIndex, waypoints.length);
  const startPoint = waypoints[startIdx];
  const targetWaypointIndex = waypoints.length === 1 ? 0 : (startIdx + 1) % waypoints.length;
  const initialDir = resolveInitialDirection(waypoints, startIdx);

  return {
    id: spec.id,
    waypoints,
    speedPxSec,
    targetWaypointIndex,
    x: startPoint.x,
    y: startPoint.y,
    dirX: initialDir.dirX,
    dirY: initialDir.dirY,
    beepCooldownSec: 0,
    elapsedSec: 0,
  };
}

/**
 * Advances forklift patrol movement along its closed waypoint loop, updates facing & headlight cone,
 * evaluates proximity beep cooldowns, and checks rounded AABB collision with the player.
 */
export function stepForkliftAi(
  state: ForkliftState,
  dtSec: number,
  playerPos: WorldPoint,
): ForkliftStepResult {
  if (!Number.isFinite(dtSec) || dtSec <= 0) {
    return {
      x: state.x,
      y: state.y,
      dirX: state.dirX,
      dirY: state.dirY,
      shouldBeep: false,
      hitPlayer: checkPlayerOverlap(state.x, state.y, playerPos),
      headlightZone: buildHeadlightZone(state.x, state.y, state.dirX, state.dirY),
    };
  }

  state.elapsedSec += dtSec;
  const nextCooldown = state.beepCooldownSec - dtSec;
  state.beepCooldownSec = nextCooldown <= COOLDOWN_EPSILON ? 0 : nextCooldown;

  const count = state.waypoints.length;
  if (count >= 2 && state.speedPxSec > 0) {
    let remainingDist = state.speedPxSec * dtSec;
    let zeroLengthSteps = 0;

    while (remainingDist > 0) {
      const target = state.waypoints[state.targetWaypointIndex];
      const dx = target.x - state.x;
      const dy = target.y - state.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= DIST_EPSILON) {
        state.x = target.x;
        state.y = target.y;
        state.targetWaypointIndex = (state.targetWaypointIndex + 1) % count;
        zeroLengthSteps += 1;
        if (zeroLengthSteps >= count) {
          break;
        }
        continue;
      }

      zeroLengthSteps = 0;
      const ux = dx / dist;
      const uy = dy / dist;

      if (remainingDist >= dist) {
        state.x = target.x;
        state.y = target.y;
        remainingDist -= dist;
        state.dirX = ux;
        state.dirY = uy;
        state.targetWaypointIndex = (state.targetWaypointIndex + 1) % count;

        if (remainingDist <= DIST_EPSILON) {
          const nextTarget = state.waypoints[state.targetWaypointIndex];
          const nextDir = computeUnitDirection(state.x, state.y, nextTarget.x, nextTarget.y);
          if (nextDir !== null) {
            state.dirX = nextDir.dirX;
            state.dirY = nextDir.dirY;
          }
          break;
        }
      } else {
        state.x += ux * remainingDist;
        state.y += uy * remainingDist;
        state.dirX = ux;
        state.dirY = uy;
        break;
      }
    }
  }

  let shouldBeep = false;
  const distToPlayer = Math.hypot(playerPos.x - state.x, playerPos.y - state.y);
  if (distToPlayer <= FORKLIFT_BEEP_RADIUS_PX && state.beepCooldownSec <= 0) {
    shouldBeep = true;
    state.beepCooldownSec = FORKLIFT_BEEP_COOLDOWN_SEC;
  }

  return {
    x: state.x,
    y: state.y,
    dirX: state.dirX,
    dirY: state.dirY,
    shouldBeep,
    hitPlayer: checkPlayerOverlap(state.x, state.y, playerPos),
    headlightZone: buildHeadlightZone(state.x, state.y, state.dirX, state.dirY),
  };
}
