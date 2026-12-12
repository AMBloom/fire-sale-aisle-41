import { Rng } from '../../util/Rng.ts';
import { TILE_SIZE, type WorldPoint } from '../world/types.ts';
import { isBoxColliding, PSPSPS_RADIUS_PX, type SolidTileLookup } from './cartPhysics.ts';

export const CAT_HALF_SIZE = 8;
export const CAT_WANDER_SPEED = 64;
export const CAT_DASH_SPEED = 132;
export const CAT_LURED_SPEED = 156;
export const CAT_PICKUP_RADIUS_PX = 24;
export const CATNIP_MAGNET_RADIUS_PX = 10 * TILE_SIZE;
/** A Rotisserie Decoy (#77) pulls cats from a shorter range than the Catnip Gouda. */
export const DECOY_MAGNET_RADIUS_PX = 6 * TILE_SIZE;
export const CAT_PAW_STEP_PX = 14;

const SUBSTEP_MAX_PX = 4;
const LURE_DURATION_SEC = 3.2;
const MAGNET_REFRESH_SEC = 0.4;
const CORNER_PROBE_STEP_PX = 4;
const CORNER_PROBE_MAX_PX = 48;
const DIRECTION_PROBE_PX = 6;

const CARDINAL_DIAGONAL_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [Math.SQRT1_2, Math.SQRT1_2],
  [Math.SQRT1_2, -Math.SQRT1_2],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [-Math.SQRT1_2, -Math.SQRT1_2],
];

export type CatMode = 'wander' | 'loaf' | 'dash' | 'lured' | 'rescued';

export interface CatAiState {
  x: number;
  y: number;
  mode: CatMode;
  dirX: number;
  dirY: number;
  modeTimerSec: number;
  lureTimerSec: number;
  lureTargetX: number;
  lureTargetY: number;
  pawAccumPx: number;
  facingAngleRad: number;
}

export interface CatAiStepContext {
  readonly dtSec: number;
  readonly playerX: number;
  readonly playerY: number;
  readonly hasCatnipMagnet: boolean;
  /** A dropped Rotisserie Decoy, if one is out (#77). */
  readonly decoyPoint?: WorldPoint | null;
  readonly isSolid: SolidTileLookup;
  readonly rng: Rng;
}

export interface CatStepResult {
  readonly x: number;
  readonly y: number;
  readonly mode: CatMode;
  readonly movedDistancePx: number;
  readonly angleRad: number;
  readonly shouldStampPaw: boolean;
  readonly rescuedNow: boolean;
}

/**
 * Creates an initial stray cat AI state centered at `spawn`.
 */
export function createCatAiState(spawn: WorldPoint, rng: Rng): CatAiState {
  const [dirX, dirY] = rng.pick(CARDINAL_DIAGONAL_DIRS);
  const startInLoaf = rng.chance(0.25);
  return {
    x: spawn.x,
    y: spawn.y,
    mode: startInLoaf ? 'loaf' : 'wander',
    dirX,
    dirY,
    modeTimerSec: startInLoaf ? rng.float(0.9, 1.8) : rng.float(1.1, 2.3),
    lureTimerSec: 0,
    lureTargetX: spawn.x,
    lureTargetY: spawn.y,
    pawAccumPx: 0,
    facingAngleRad: Math.atan2(dirY, dirX),
  };
}

/**
 * Triggers a `pspsps` lure on the cat if it is not rescued and within `radiusPx`.
 * Returns `true` when the cat enters `'lured'` mode.
 */
export function triggerCatPspspsLure(
  state: CatAiState,
  originX: number,
  originY: number,
  radiusPx: number = PSPSPS_RADIUS_PX,
): boolean {
  if (state.mode === 'rescued') {
    return false;
  }
  const dist = Math.hypot(originX - state.x, originY - state.y);
  if (dist > radiusPx) {
    return false;
  }
  state.mode = 'lured';
  state.lureTimerSec = LURE_DURATION_SEC;
  state.lureTargetX = originX;
  state.lureTargetY = originY;
  return true;
}

function isPlayerWithinPickup(state: CatAiState, playerX: number, playerY: number): boolean {
  return Math.hypot(playerX - state.x, playerY - state.y) <= CAT_PICKUP_RADIUS_PX;
}

function pickOpenDirection(
  x: number,
  y: number,
  isSolid: SolidTileLookup,
  rng: Rng,
  avoidDir?: readonly [number, number],
): readonly [number, number] | null {
  const openDirs = CARDINAL_DIAGONAL_DIRS.filter(
    ([dx, dy]) =>
      !isBoxColliding(x + dx * DIRECTION_PROBE_PX, y + dy * DIRECTION_PROBE_PX, CAT_HALF_SIZE, isSolid),
  );
  if (openDirs.length === 0) {
    return null;
  }
  if (avoidDir && openDirs.length > 1) {
    const filtered = openDirs.filter(
      ([dx, dy]) => Math.abs(dx - avoidDir[0]) > 0.1 || Math.abs(dy - avoidDir[1]) > 0.1,
    );
    if (filtered.length > 0) {
      return rng.pick(filtered);
    }
  }
  return rng.pick(openDirs);
}

function findCornerSlideDir(
  x: number,
  y: number,
  blockedNext: number,
  blockedAxis: 'x' | 'y',
  preferredSign: number,
  isSolid: SolidTileLookup,
): number {
  let bestDir = preferredSign !== 0 ? Math.sign(preferredSign) : 1;
  let bestClearDist = Number.POSITIVE_INFINITY;
  let bestReach = -1;

  for (const dir of [1, -1]) {
    let clearDist = Number.POSITIVE_INFINITY;
    let reach = 0;

    for (let d = CORNER_PROBE_STEP_PX; d <= CORNER_PROBE_MAX_PX; d += CORNER_PROBE_STEP_PX) {
      const slideX = blockedAxis === 'x' ? x : x + dir * d;
      const slideY = blockedAxis === 'x' ? y + dir * d : y;
      if (isBoxColliding(slideX, slideY, CAT_HALF_SIZE, isSolid)) {
        break;
      }
      reach = d;

      const testX = blockedAxis === 'x' ? blockedNext : slideX;
      const testY = blockedAxis === 'x' ? slideY : blockedNext;
      if (!isBoxColliding(testX, testY, CAT_HALF_SIZE, isSolid)) {
        clearDist = d;
        break;
      }
    }

    const betterClear = clearDist < bestClearDist;
    const tieClearBetterReach = clearDist === bestClearDist && reach > bestReach;
    const exactTiePref =
      clearDist === bestClearDist &&
      reach === bestReach &&
      preferredSign !== 0 &&
      dir === Math.sign(preferredSign);

    if (betterClear || tieClearBetterReach || exactTiePref) {
      bestDir = dir;
      bestClearDist = clearDist;
      bestReach = reach;
    }
  }

  return bestDir;
}

function stepLuredMovement(
  state: CatAiState,
  targetX: number,
  targetY: number,
  dtSec: number,
  isSolid: SolidTileLookup,
): void {
  const startDist = Math.hypot(targetX - state.x, targetY - state.y);
  if (startDist <= 0.5) {
    return;
  }

  const totalStep = Math.min(startDist, CAT_LURED_SPEED * dtSec);
  const steps = Math.max(1, Math.ceil(totalStep / SUBSTEP_MAX_PX));
  const subStepDist = totalStep / steps;

  for (let i = 0; i < steps; i += 1) {
    const remX = targetX - state.x;
    const remY = targetY - state.y;
    const remDist = Math.hypot(remX, remY);
    if (remDist <= 0.5) {
      break;
    }

    const moveMag = Math.min(remDist, subStepDist);
    const sx = (remX / remDist) * moveMag;
    const sy = (remY / remDist) * moveMag;

    let movedX = 0;
    let movedY = 0;
    const nextX = state.x + sx;
    const nextY = state.y + sy;

    if (Math.abs(sx) > 1e-5 && !isBoxColliding(nextX, state.y, CAT_HALF_SIZE, isSolid)) {
      state.x = nextX;
      movedX = sx;
    }
    if (Math.abs(sy) > 1e-5 && !isBoxColliding(state.x, nextY, CAT_HALF_SIZE, isSolid)) {
      state.y = nextY;
      movedY = sy;
    }

    const primaryIsX = Math.abs(sx) >= Math.abs(sy);
    if (primaryIsX && Math.abs(sx) > 1e-5 && movedX === 0) {
      const slideDir = findCornerSlideDir(state.x, state.y, nextX, 'x', remY, isSolid);
      const extraY = slideDir * Math.max(0, moveMag - Math.abs(movedY));
      if (extraY !== 0 && !isBoxColliding(state.x, state.y + extraY, CAT_HALF_SIZE, isSolid)) {
        state.y += extraY;
      }
    } else if (!primaryIsX && Math.abs(sy) > 1e-5 && movedY === 0) {
      const slideDir = findCornerSlideDir(state.x, state.y, nextY, 'y', remX, isSolid);
      const extraX = slideDir * Math.max(0, moveMag - Math.abs(movedX));
      if (extraX !== 0 && !isBoxColliding(state.x + extraX, state.y, CAT_HALF_SIZE, isSolid)) {
        state.x += extraX;
      }
    }
  }
}

function stepFreeRoamMovement(
  state: CatAiState,
  speedPxPerSec: number,
  dtSec: number,
  isSolid: SolidTileLookup,
): boolean {
  const totalDist = speedPxPerSec * dtSec;
  if (totalDist <= 1e-5) {
    return false;
  }

  const steps = Math.max(1, Math.ceil(totalDist / SUBSTEP_MAX_PX));
  const stepX = (state.dirX * totalDist) / steps;
  const stepY = (state.dirY * totalDist) / steps;
  let hitSolid = false;

  for (let i = 0; i < steps; i += 1) {
    let blockedX = false;
    let blockedY = false;

    if (Math.abs(stepX) > 1e-5) {
      const nextX = state.x + stepX;
      if (!isBoxColliding(nextX, state.y, CAT_HALF_SIZE, isSolid)) {
        state.x = nextX;
      } else {
        blockedX = true;
      }
    }

    if (Math.abs(stepY) > 1e-5) {
      const nextY = state.y + stepY;
      if (!isBoxColliding(state.x, nextY, CAT_HALF_SIZE, isSolid)) {
        state.y = nextY;
      } else {
        blockedY = true;
      }
    }

    if (blockedX || blockedY) {
      hitSolid = true;
      break;
    }
  }

  return hitSolid;
}

function chooseNextFreeMode(state: CatAiState, isSolid: SolidTileLookup, rng: Rng, allowLoaf: boolean): void {
  if (allowLoaf && rng.chance(0.35)) {
    state.mode = 'loaf';
    state.modeTimerSec = rng.float(0.9, 1.8);
    return;
  }

  const nextDir = pickOpenDirection(state.x, state.y, isSolid, rng, [state.dirX, state.dirY]);
  if (!nextDir) {
    state.mode = 'loaf';
    state.modeTimerSec = rng.float(0.9, 1.8);
    return;
  }

  state.dirX = nextDir[0];
  state.dirY = nextDir[1];
  state.facingAngleRad = Math.atan2(state.dirY, state.dirX);
  const dash = rng.chance(0.28);
  state.mode = dash ? 'dash' : 'wander';
  state.modeTimerSec = dash ? rng.float(0.6, 1.2) : rng.float(1.1, 2.3);
}

/**
 * Advances stray cat AI for one frame: pickup overlap, Catnip Gouda magnet,
 * Pspsps lure corner navigation, wander/dash/loaf state machine, and paw cadence.
 */
export function stepCatAi(state: CatAiState, ctx: CatAiStepContext): CatStepResult {
  if (state.mode === 'rescued') {
    return {
      x: state.x,
      y: state.y,
      mode: 'rescued',
      movedDistancePx: 0,
      angleRad: state.facingAngleRad,
      shouldStampPaw: false,
      rescuedNow: false,
    };
  }

  if (isPlayerWithinPickup(state, ctx.playerX, ctx.playerY)) {
    state.mode = 'rescued';
    return {
      x: state.x,
      y: state.y,
      mode: 'rescued',
      movedDistancePx: 0,
      angleRad: state.facingAngleRad,
      shouldStampPaw: false,
      rescuedNow: true,
    };
  }

  if (!Number.isFinite(ctx.dtSec) || ctx.dtSec <= 0) {
    return {
      x: state.x,
      y: state.y,
      mode: state.mode,
      movedDistancePx: 0,
      angleRad: state.facingAngleRad,
      shouldStampPaw: false,
      rescuedNow: false,
    };
  }

  const distToPlayer = Math.hypot(ctx.playerX - state.x, ctx.playerY - state.y);
  const magnetActive = ctx.hasCatnipMagnet && distToPlayer <= CATNIP_MAGNET_RADIUS_PX;
  if (magnetActive) {
    state.mode = 'lured';
    state.lureTimerSec = Math.max(state.lureTimerSec, MAGNET_REFRESH_SEC);
    state.lureTargetX = ctx.playerX;
    state.lureTargetY = ctx.playerY;
  }
  // The player's catnip wins; otherwise a nearby decoy lures the cat the same way.
  const decoy = ctx.decoyPoint ?? null;
  const decoyActive =
    !magnetActive &&
    decoy !== null &&
    Math.hypot(decoy.x - state.x, decoy.y - state.y) <= DECOY_MAGNET_RADIUS_PX;
  if (decoyActive) {
    state.mode = 'lured';
    state.lureTimerSec = Math.max(state.lureTimerSec, MAGNET_REFRESH_SEC);
    state.lureTargetX = decoy.x;
    state.lureTargetY = decoy.y;
  }

  const prevX = state.x;
  const prevY = state.y;

  if (state.mode === 'lured') {
    const targetX = magnetActive ? ctx.playerX : state.lureTargetX;
    const targetY = magnetActive ? ctx.playerY : state.lureTargetY;
    state.lureTimerSec = Math.max(0, state.lureTimerSec - ctx.dtSec);
    stepLuredMovement(state, targetX, targetY, ctx.dtSec, ctx.isSolid);

    if (state.lureTimerSec <= 0 && !magnetActive && !decoyActive) {
      chooseNextFreeMode(state, ctx.isSolid, ctx.rng, false);
    }
  } else if (state.mode === 'loaf') {
    state.modeTimerSec -= ctx.dtSec;
    if (state.modeTimerSec <= 0) {
      chooseNextFreeMode(state, ctx.isSolid, ctx.rng, false);
    }
  } else {
    const speed = state.mode === 'dash' ? CAT_DASH_SPEED : CAT_WANDER_SPEED;
    state.modeTimerSec -= ctx.dtSec;
    const hitSolid = stepFreeRoamMovement(state, speed, ctx.dtSec, ctx.isSolid);
    if (hitSolid) {
      chooseNextFreeMode(state, ctx.isSolid, ctx.rng, false);
    } else if (state.modeTimerSec <= 0) {
      chooseNextFreeMode(state, ctx.isSolid, ctx.rng, true);
    }
  }

  const movedDistancePx = Math.hypot(state.x - prevX, state.y - prevY);
  if (movedDistancePx > 1e-4) {
    state.facingAngleRad = Math.atan2(state.y - prevY, state.x - prevX);
  }

  state.pawAccumPx += movedDistancePx;
  let shouldStampPaw = false;
  if (state.pawAccumPx >= CAT_PAW_STEP_PX) {
    shouldStampPaw = true;
    state.pawAccumPx -= CAT_PAW_STEP_PX;
  }

  if (isPlayerWithinPickup(state, ctx.playerX, ctx.playerY)) {
    state.mode = 'rescued';
    return {
      x: state.x,
      y: state.y,
      mode: 'rescued',
      movedDistancePx,
      angleRad: state.facingAngleRad,
      shouldStampPaw,
      rescuedNow: true,
    };
  }

  return {
    x: state.x,
    y: state.y,
    mode: state.mode,
    movedDistancePx,
    angleRad: state.facingAngleRad,
    shouldStampPaw,
    rescuedNow: false,
  };
}
