import Phaser from 'phaser';
import type { AudioBridge } from '../../app/audioBridge.ts';
import { readFlags, type AppFlags } from '../../app/flags.ts';
import { type CatCoat, eventBus } from '../../state/eventBus.ts';
import { store } from '../../state/store.ts';
import { Rng } from '../../util/Rng.ts';
import {
  ANIM_KEYS,
  DEPARTMENT_THEME,
  SPRITE_KEYS,
  getDepartmentTileKeys,
  resolveAisle41ZoneTheme,
  type DepartmentThemeId,
} from '../art/assetKeys.ts';
import { ensureFallbackTextures } from '../art/assetLoader.ts';
import { generateCameoTextures } from '../art/cameoFactory.ts';
import { generateCartTextures } from '../art/cartFactory.ts';
import { generateDepartmentTiles } from '../art/departmentTiles.ts';
import { generateForkliftTextures } from '../art/forkliftFactory.ts';
import { generateLandmarkTextures, getLandmarkAnimKey } from '../art/landmarks.ts';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import { generateWarehouseTextures } from '../art/textureFactory.ts';
import { generateVfxTextures, registerAllAnimations } from '../art/vfxFactory.ts';
import { GAME_HEIGHT, GAME_WIDTH } from '../viewport.ts';
import {
  FORTY_FIRST_CAT_QUIPS,
  FORTY_FULL_CART_QUIPS,
  FORTY_RETRY_PEP_TALKS,
  getFortyLevelIntroLines,
  pickFortyLine,
} from '../data/fortyLines.ts';
import {
  canUse,
  DECOY_DURATION_SEC,
  pickUp,
  POWER_UPS,
  powerUpDropsForLevel,
  SPRITZ_LENGTH_TILES,
  tickSlot,
  use,
  type PowerUpId,
} from '../data/powerUps.ts';
import { computeCartModifiersFromState } from '../data/sampleEffects.ts';
import { getCameosForLevel } from '../data/cameos.ts';
import { getShoppingItemById, itemCountForLevel, selectLevelShoppingItems } from '../data/shoppingList.ts';
import type {
  DialogueRequest,
  EndSceneMode,
  FloatingQuipPayload,
  HudShoppingTargetView,
  LevelFailCause,
  MinimapCatPing,
  PauseMenuAction,
} from '../data/types.ts';
import { Brandon } from '../entities/Brandon.ts';
import { CameoEntity } from '../entities/CameoEntity.ts';
import { ForkliftHazard } from '../entities/ForkliftHazard.ts';
import { SampleElder } from '../entities/SampleElder.ts';
import { drawPowerUpIcon, PowerUpPickup } from '../entities/PowerUpPickup.ts';
import { ShoppingItemPickup } from '../entities/ShoppingItemPickup.ts';
import { CANONICAL_STRAY_CATS, CAT_RESCUE_SCORE, StrayCat } from '../entities/StrayCat.ts';
import { PLAYER_HALF_SIZE } from '../systems/cartPhysics.ts';
import { coneCells, douseArea } from '../systems/foam.ts';
import { LANDMARK_QUIPS } from '../data/landmarkQuips.ts';
import { FireEngine } from '../world/FireEngine.ts';
import { FireRenderer } from '../world/FireRenderer.ts';
import { getLevelBlueprint, isFinalLevel } from '../world/LevelBlueprints.ts';
import { generateMaze } from '../world/MazeGenerator.ts';
import { TrackCanvas } from '../world/TrackCanvas.ts';
import { cameoAt, selectCameoPlacements } from '../world/cameoPlacement.ts';
import { buildLevelEnvironment } from '../world/environmentBuilder.ts';
import {
  applyLandmarkPlacements,
  landmarkAt,
  selectLandmarkPlacements,
  type LandmarkPlacement,
} from '../world/landmarkPlacement.ts';
import {
  GREYBOX_TEXTURES,
  SURFACE_CODE,
  TILE_CODE,
  TILE_SIZE,
  gridToWorldCenter,
  type GridCoord,
  type LevelEnvironmentData,
  type MazeData,
  type WorldPoint,
} from '../world/types.ts';
import { computePaddedCameraBounds } from './hudLayout.ts';
import { SCENE_KEYS } from './keys.ts';
import { LevelRun, type FloatingQuipVisual, type WarehousePlayStatus } from './levelRun.ts';
import { bindMenuKeys, type MenuKeys } from '../input/menuKeys.ts';

const MONO_FONT = '"Courier New", Courier, monospace';
const FIRE_PROXIMITY_EMIT_INTERVAL_SEC = 0.25;
const HUD_SYNC_INTERVAL_SEC = 0.1;
const CAMERA_LERP = 0.12;
const CAMERA_LOOKAHEAD_PX = 28;
const MAX_DELTA_SEC = 0.05;
const FLOATING_QUIP_LIFETIME_SEC = 2.1;
const FLOATING_QUIP_RISE_PX = 26;
const CAT_COATS: readonly CatCoat[] = ['tuxedo', 'tabby', 'calico', 'void'];

/** Esc and P stay separate bindings so each keeps its own held state, as before. */
const WAREHOUSE_KEYS = {
  enter: [Phaser.Input.Keyboard.KeyCodes.ENTER],
  retry: [Phaser.Input.Keyboard.KeyCodes.R],
  cashout: [Phaser.Input.Keyboard.KeyCodes.C],
  esc: [Phaser.Input.Keyboard.KeyCodes.ESC],
  p: [Phaser.Input.Keyboard.KeyCodes.P],
} as const;
type WarehouseKeyId = keyof typeof WAREHOUSE_KEYS;

export type { WarehousePlayStatus } from './levelRun.ts';

export interface WarehouseTelemetrySnapshot {
  readonly level: number;
  readonly status: WarehousePlayStatus;
  readonly player: {
    readonly x: number;
    readonly y: number;
    readonly col: number;
    readonly row: number;
  };
  readonly fire: {
    readonly smolderCount: number;
    readonly flameCount: number;
  };
  readonly driftCount: number;
  readonly pspspsCount: number;
  readonly forkliftCount: number;
  /** The third-slot power-up (#77). */
  readonly powerUp: {
    readonly tool: PowerUpId | null;
    readonly cooldownRemaining: number;
    readonly uses: number;
  };
  readonly powerUpPickups: readonly { readonly id: PowerUpId; readonly col: number; readonly row: number }[];
  /** Bump quips (#83): how many fired this level, the latest, and where the landmarks stand. */
  readonly bumpQuipCount: number;
  readonly lastBumpQuip: { readonly landmarkId: string; readonly text: string } | null;
  readonly landmarks: readonly {
    readonly id: string;
    readonly col: number;
    readonly row: number;
    readonly w: number;
    readonly h: number;
  }[];
  readonly cameos: readonly {
    readonly id: string;
    readonly col: number;
    readonly row: number;
    readonly w: number;
    readonly h: number;
    readonly state: 'calm' | 'rescued' | 'engulfed';
    readonly quipCount: number;
    readonly lastQuip: string | null;
  }[];
}

/**
 * Sprint 2 interactive greybox warehouse sandbox:
 * - Baked RenderTexture static tiles + persistent RenderTexture cart/paw tracks
 * - Stray cats (wandering/loafing/lured + basket stacking +12%/cat)
 * - Free Sample Elders (8-effect roulette, first-encounter modal, floating quips)
 * - Persistent obscure shopping list pickups
 * - Forty PA intercom via retro DialogueScene + live HudScene with Store Directory Minimap
 */
export class WarehouseScene extends Phaser.Scene {
  private flags: AppFlags = readFlags('');
  private audioBridge: AudioBridge | undefined;
  /** The level being played: everything it owns, built fresh per level. */
  private run = new LevelRun();
  private readonly shownLevelIntros = new Set<number>();
  private readonly dialogueQueue: DialogueRequest[] = [];
  private dialogueLaunchPending = false;
  private readonly cameraTarget = { x: 0, y: 0 };

  private debugBackdrop: Phaser.GameObjects.Rectangle | null = null;
  private hudDebugText: Phaser.GameObjects.Text | null = null;

  private sceneKeys: MenuKeys | null = null;
  /** Fresh presses since the last update(), which reads and clears them. */
  private readonly pressed = new Set<WarehouseKeyId>();

  private readonly unsubscribers: Array<() => void> = [];

  constructor() {
    super({ key: SCENE_KEYS.WAREHOUSE });
  }

  create(): void {
    generateWarehouseTextures(this);
    ensureFallbackTextures(this);
    generateDepartmentTiles(this);
    generateLandmarkTextures(this);
    generateCameoTextures(this);
    generateCartTextures(this);
    generateForkliftTextures(this);
    generateVfxTextures(this);
    registerAllAnimations(this);

    this.flags = (this.registry.get('appFlags') as AppFlags | undefined) ?? readFlags();
    this.audioBridge = this.registry.get('audioBridge') as AudioBridge | undefined;
    const initialLevel = store.levelIndex || this.flags.level;
    const initialSeed = store.seed || (this.flags.seed ?? 41);

    this.shownLevelIntros.clear();
    this.bindSceneKeys();
    this.createDebugStrip();
    this.subscribeEvents();

    if (!this.scene.isActive(SCENE_KEYS.HUD)) {
      this.scene.launch(SCENE_KEYS.HUD);
    }
    this.scene.bringToTop(SCENE_KEYS.HUD);

    this.buildLevel(initialLevel, initialSeed);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.teardownAll();
    });
  }

  update(_time: number, delta: number): void {
    const dtSec = Math.min(MAX_DELTA_SEC, Math.max(0, delta / 1000));

    if (!this.run.initialHudSynced && this.scene.isActive(SCENE_KEYS.HUD)) {
      this.run.initialHudSynced = true;
      this.emitHudMinimapSync();
    }

    if (this.dialogueLaunchPending && this.scene.isActive(SCENE_KEYS.DIALOGUE)) {
      this.dialogueLaunchPending = false;
    }

    if (
      this.dialogueQueue.length > 0 &&
      !this.dialogueLaunchPending &&
      !this.scene.isActive(SCENE_KEYS.DIALOGUE)
    ) {
      const nextDialogue = this.dialogueQueue.shift();
      if (nextDialogue) {
        this.startDialogueNow(nextDialogue);
      }
    }

    if (store.isEffectivelyPaused) {
      this.resetKeyPresses();
      return;
    }

    const enterJustPressed = this.pressed.has('enter');
    const rJustPressed = this.pressed.has('retry');
    const cashoutJustPressed = this.pressed.has('cashout');
    const pauseJustPressed = this.pressed.has('esc') || this.pressed.has('p');
    this.resetKeyPresses();

    if (
      pauseJustPressed &&
      this.run.status === 'playing' &&
      !store.isDialoguePaused &&
      !this.scene.isActive(SCENE_KEYS.DIALOGUE) &&
      !this.scene.isActive(SCENE_KEYS.PAUSE)
    ) {
      this.launchPauseScene();
      return;
    }

    if (this.run.status === 'cleared') {
      if (isFinalLevel(this.run.level)) {
        if (enterJustPressed || cashoutJustPressed) {
          this.transitionToEndScene('victory');
          return;
        }
        if (this.run.autoVictoryTimerSec > 0) {
          this.run.autoVictoryTimerSec -= dtSec;
          if (this.run.autoVictoryTimerSec <= 0) {
            this.transitionToEndScene('victory');
            return;
          }
        }
      } else {
        if (enterJustPressed) {
          this.handleNextLevel();
          return;
        }
        if (rJustPressed) {
          this.handleRetryLevel();
          return;
        }
        if (cashoutJustPressed) {
          this.transitionToEndScene('cashout');
          return;
        }
      }
      this.updateDebugStrip(0);
      return;
    }

    if (this.run.status === 'failed') {
      if (enterJustPressed || rJustPressed) {
        this.handleRetryLevel();
        return;
      }
      if (cashoutJustPressed) {
        this.transitionToEndScene('toasted', this.run.lastFailCause);
        return;
      }
      this.updateDebugStrip(0);
      return;
    }

    if (
      !this.run.maze ||
      !this.run.brandon ||
      !this.run.fireEngine ||
      !this.run.fireRenderer ||
      !this.run.trackCanvas
    ) {
      return;
    }

    this.run.elapsedSec += dtSec;
    store.addElapsedSec(dtSec);
    store.tickSampleModifiers(dtSec);

    const maze = this.run.maze;
    // Entities collide against maze solids + solid cameos; FireEngine keeps reading maze.isSolid so
    // flames burn directly onto cameo floor tiles.
    const isSolid = (col: number, row: number): boolean =>
      maze.isSolid(col, row) ||
      (col >= 0 &&
        col < maze.cols &&
        row >= 0 &&
        row < maze.rows &&
        this.run.cameoSolidTiles.has(row * maze.cols + col));

    const prevPlayerPos = this.run.brandon.getWorldPos();
    const preStepGrid = this.run.brandon.getGridCoord();
    const isPlayerOnIce =
      this.run.environment !== null &&
      preStepGrid.col >= 0 &&
      preStepGrid.col < maze.cols &&
      preStepGrid.row >= 0 &&
      preStepGrid.row < maze.rows &&
      this.run.environment.surfaces[preStepGrid.row * maze.cols + preStepGrid.col] === SURFACE_CODE.ICE;

    let hasPursuitSnag = false;
    for (const elder of this.run.sampleElders) {
      if (elder.isSnaggingPlayer(prevPlayerPos)) {
        hasPursuitSnag = true;
        break;
      }
    }

    const activeModifiers = store.activeSampleModifiers;
    const hasSampleComa = activeModifiers.some((mod) => mod.effectId === 'sample_coma');
    const cartMods = computeCartModifiersFromState(store.catsRescued, activeModifiers, hasPursuitSnag);

    const directorRunning = this.audioBridge?.getDirectorSnapshot().isRunning ?? false;
    const beatPulse = directorRunning ? this.audioBridge?.getBeatPulse() : undefined;

    const step = this.run.brandon.update(dtSec, isSolid, {
      modifiers: cartMods,
      catsRescued: store.catsRescued,
      hasSampleComa,
      beatPulse,
      onIce: isPlayerOnIce,
    });
    if (step.movedDistancePx > 0) {
      this.run.trackCanvas.stampCartGroove(step.prevX, step.prevY, step.x, step.y, step.isDrifting);
    }

    const playerPos = { x: step.x, y: step.y };
    const playerFacing = this.run.brandon.getFacing();
    const playerGrid = this.run.brandon.getGridCoord();
    this.updatePowerUpSlot(dtSec, playerPos, playerFacing, playerGrid);
    if (step.blockedX !== 0 || step.blockedY !== 0) {
      this.checkLandmarkBump(playerPos, step.blockedX, step.blockedY);
    }
    const decoyPoint = this.run.decoy?.point ?? null;
    this.recordVisitedArea(playerGrid.col, playerGrid.row);

    let hitByForklift = false;
    for (const forklift of this.run.forklifts) {
      const fResult = forklift.update(dtSec, playerPos);
      if (fResult.hitPlayer) {
        hitByForklift = true;
      }
    }

    for (const cat of this.run.strayCats) {
      cat.update(dtSec, playerPos, cartMods.hasCatnipMagnet, isSolid, decoyPoint);
    }
    for (const elder of this.run.sampleElders) {
      elder.update(dtSec, playerPos, playerFacing, isSolid, this.run.fireEngine, decoyPoint);
    }
    const bumpedCameoIds =
      step.blockedX !== 0 || step.blockedY !== 0
        ? this.findBumpedCameoIds(playerPos, step.blockedX, step.blockedY)
        : null;
    for (const cameo of this.run.cameos) {
      const res = cameo.update(dtSec, playerPos, this.run.fireEngine, bumpedCameoIds?.has(cameo.id) ?? false);
      if (res.enteredRescued) {
        const p = cameo.getPlacement();
        for (let dr = 0; dr < p.heightTiles; dr += 1) {
          for (let dc = 0; dc < p.widthTiles; dc += 1) {
            this.run.cameoSolidTiles.delete((p.row + dr) * maze.cols + (p.col + dc));
          }
        }
        store.addScore(500);
        eventBus.emit('POWERUP_PICKED_UP', { id: 'rotisserie_decoy' });
        eventBus.emit('FLOATING_QUIP', {
          x: Math.round((p.col + p.widthTiles / 2) * TILE_SIZE),
          y: Math.max(18, Math.round(p.row * TILE_SIZE - 26)),
          text: '+500 CAMEO RESCUED!',
          accentHex: PALETTE.crtBrightGreen,
        });
      }
      if (res.grantedPowerUp) {
        this.run.powerUpSlot = { tool: res.grantedPowerUp, cooldownSec: 0 };
        eventBus.emit('POWERUP_PICKED_UP', { id: res.grantedPowerUp });
        eventBus.emit('FLOATING_QUIP', {
          x: Math.round(playerPos.x),
          y: Math.round(playerPos.y - 26),
          text: `${POWER_UPS[res.grantedPowerUp].name.toUpperCase()} EQUIPPED! HIT [E]!`,
          accentHex: PALETTE.crtMint,
        });
      }
    }
    for (const pickup of this.run.shoppingPickups) {
      pickup.update(dtSec, playerPos);
    }
    this.updatePowerUpPickups(dtSec, playerPos);
    this.updateFloatingQuips(dtSec);

    this.updateCameraTarget();

    this.run.fireEngine.update(dtSec);
    this.run.fireRenderer.update(this.run.elapsedSec);
    this.updateSprinklerSprayVfx();

    this.run.proximityAccumulatorSec += dtSec;
    if (this.run.proximityAccumulatorSec >= FIRE_PROXIMITY_EMIT_INTERVAL_SEC) {
      this.run.proximityAccumulatorSec -= FIRE_PROXIMITY_EMIT_INTERVAL_SEC;
      const { minTileDistance, urgency } = this.run.fireEngine.getMinFlameDistance(
        playerGrid.col,
        playerGrid.row,
      );
      this.run.lastUrgency = urgency;
      eventBus.emit('FIRE_PROXIMITY', { minTileDistance, urgency });
    }

    this.run.hudSyncAccumulatorSec += dtSec;
    if (this.run.hudSyncAccumulatorSec >= HUD_SYNC_INTERVAL_SEC || step.triggeredPspsps) {
      this.run.hudSyncAccumulatorSec = 0;
      this.emitHudMinimapSync();
    }

    if (hitByForklift && !this.flags.godmode) {
      this.triggerLevelFailed('forklift');
      this.updateDebugStrip(this.run.lastUrgency);
      return;
    }

    if (this.run.fireEngine.isCakeConsumed()) {
      this.triggerLevelFailed('cake_burned');
      this.updateDebugStrip(this.run.lastUrgency);
      return;
    }

    if (
      !this.flags.godmode &&
      !cartMods.isFireproof &&
      this.run.fireEngine.isTileLethal(playerGrid.col, playerGrid.row)
    ) {
      this.triggerLevelFailed('fire');
      this.updateDebugStrip(this.run.lastUrgency);
      return;
    }

    if (playerGrid.col === this.run.maze.cake.col && playerGrid.row === this.run.maze.cake.row) {
      this.triggerLevelCleared();
      this.updateDebugStrip(this.run.lastUrgency);
      return;
    }

    this.updateDebugStrip(this.run.lastUrgency);
  }

  /**
   * Returns a read-only telemetry snapshot for `?test=1` automation probes.
   */
  getTelemetrySnapshot(): WarehouseTelemetrySnapshot {
    const pos = this.run.brandon?.getWorldPos() ?? { x: 0, y: 0 };
    const grid = this.run.brandon?.getGridCoord() ?? { col: 0, row: 0 };
    const fireCounts = this.run.fireEngine?.getCounts() ?? { smolderCount: 0, flameCount: 0, wetCount: 0 };
    const counts = this.run.brandon?.getTelemetryCounts() ?? { driftCount: 0, pspspsCount: 0 };

    return {
      level: this.run.level,
      status: this.run.status,
      player: {
        x: Math.round(pos.x * 100) / 100,
        y: Math.round(pos.y * 100) / 100,
        col: grid.col,
        row: grid.row,
      },
      fire: {
        smolderCount: fireCounts.smolderCount,
        flameCount: fireCounts.flameCount,
      },
      driftCount: counts.driftCount,
      pspspsCount: counts.pspspsCount,
      forkliftCount: this.run.forklifts.length,
      powerUp: {
        tool: this.run.powerUpSlot.tool,
        cooldownRemaining: Math.round(this.run.powerUpSlot.cooldownSec * 100) / 100,
        uses: this.run.powerUpUses,
      },
      powerUpPickups: this.run.powerUpPickups.map((pickup) => ({ id: pickup.id, ...pickup.getGridCoord() })),
      bumpQuipCount: this.run.bumpQuipCount,
      lastBumpQuip: this.run.lastBumpQuip,
      landmarks: this.run.landmarkPlacements.map((p) => ({
        id: p.landmarkId,
        col: p.col,
        row: p.row,
        w: p.widthTiles,
        h: p.heightTiles,
      })),
      cameos: this.run.cameos.map((cameo) => {
        const p = cameo.getPlacement();
        return {
          id: p.cameoId,
          col: p.col,
          row: p.row,
          w: p.widthTiles,
          h: p.heightTiles,
          state: cameo.getState(),
          quipCount: cameo.getQuipCount(),
          lastQuip: cameo.getLastQuip(),
        };
      }),
    };
  }

  private subscribeEvents(): void {
    this.unsubscribers.push(
      eventBus.on('DIALOGUE_REQUEST', (req) => {
        this.launchDialogueModal(req);
      }),
      eventBus.on('DIALOGUE_RESUME', () => {
        this.dialogueLaunchPending = false;
        if (this.dialogueQueue.length > 0) {
          store.setDialoguePaused(true);
        }
        this.run.brandon?.clearPendingInputs();
        this.resetKeyPresses();
      }),
      eventBus.on('GAME_PAUSE', ({ isPaused }) => {
        if (!isPaused) {
          this.run.brandon?.clearPendingInputs();
          this.resetKeyPresses();
        }
      }),
      eventBus.on('PAUSE_REQUEST', () => {
        if (
          this.run.status === 'playing' &&
          !store.isDialoguePaused &&
          !store.isPaused &&
          !this.scene.isActive(SCENE_KEYS.DIALOGUE) &&
          !this.scene.isActive(SCENE_KEYS.PAUSE)
        ) {
          this.launchPauseScene();
        }
      }),
      eventBus.on('PAUSE_ACTION', (action) => {
        this.handlePauseAction(action);
      }),
      eventBus.on('FLOATING_QUIP', (payload) => {
        this.spawnFloatingQuip(payload);
      }),
      eventBus.on('CAT_RESCUED', ({ catName, totalRescued }) => {
        this.spawnCatRescueQuip(catName, totalRescued);
        this.emitHudMinimapSync();
      }),
      eventBus.on('SHOPPING_ITEM_COLLECTED', () => {
        this.emitHudMinimapSync();
      }),
    );
  }

  private launchDialogueModal(req: DialogueRequest): void {
    if (this.dialogueLaunchPending || this.scene.isActive(SCENE_KEYS.DIALOGUE)) {
      this.dialogueQueue.push(req);
      store.setDialoguePaused(true);
      return;
    }
    this.startDialogueNow(req);
  }

  private startDialogueNow(req: DialogueRequest): void {
    this.dialogueLaunchPending = true;
    store.setDialoguePaused(true);
    this.scene.launch(SCENE_KEYS.DIALOGUE, req);
    this.scene.bringToTop(SCENE_KEYS.DIALOGUE);
  }

  /** Drops presses not yet acted on and re-reads which keys are held, so a held key won't fire. */
  private resetKeyPresses(): void {
    this.pressed.clear();
    this.sceneKeys?.sync();
  }

  private bindSceneKeys(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) {
      return;
    }
    this.sceneKeys = bindMenuKeys(keyboard, WAREHOUSE_KEYS, (id) => this.pressed.add(id), undefined, {
      capture: true,
      removeOnDestroy: true,
    });
    this.resetKeyPresses();
  }

  private createDebugStrip(): void {
    if (!this.flags.debug) {
      return;
    }

    this.debugBackdrop = this.add
      .rectangle(256, GAME_HEIGHT - 28, GAME_WIDTH - 266, 22, toColorNumber(PALETTE.outline), 0.86)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(50);

    this.hudDebugText = this.add
      .text(262, GAME_HEIGHT - 23, '', {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        color: PALETTE.crtMint,
      })
      .setScrollFactor(0)
      .setDepth(51);
  }

  private buildLevel(level: number, seed: number): void {
    this.teardownLevel();

    this.run.level = level;
    this.run.seed = seed >>> 0;

    this.resetKeyPresses();

    this.run.blueprint = getLevelBlueprint(level);
    const rootRng = new Rng(this.run.seed).fork(`level-${level}`);
    const maze = generateMaze(this.run.blueprint, rootRng.fork('maze'));
    const placements = selectLandmarkPlacements(maze, this.run.blueprint, rootRng.fork('landmarks'));
    this.run.landmarkPlacements = placements;
    const landmarkOccupied = applyLandmarkPlacements(maze, placements);
    const environment = buildLevelEnvironment(maze, this.run.blueprint, placements, rootRng.fork('env'));
    this.run.maze = maze;
    this.run.environment = environment;

    const worldWidth = maze.cols * TILE_SIZE;
    const worldHeight = maze.rows * TILE_SIZE;

    this.buildFloorLayer(maze, environment);

    this.run.trackCanvas = new TrackCanvas(this, maze.cols, maze.rows, 1);
    this.buildStaticTileLayer(maze, placements, landmarkOccupied, rootRng.fork('tiles'));

    this.run.fireEngine = new FireEngine(maze, this.run.blueprint, rootRng.fork('fire'), {
      nofire: this.flags.nofire,
      environment,
    });
    this.run.fireRenderer = new FireRenderer(this, this.run.fireEngine, maze.cols, maze.rows, {
      depth: 4,
      reducedMotion: this.flags.reducedMotion,
    });
    this.run.sprinklerDropsGfx = this.add.graphics().setDepth(5);

    this.run.brandon = new Brandon(this, maze.spawn, {
      reducedMotion: this.flags.reducedMotion,
    });
    this.recordVisitedArea(maze.spawn.col, maze.spawn.row);

    for (const spec of environment.forkliftSpecs) {
      this.run.forklifts.push(
        new ForkliftHazard(this, spec, {
          reducedMotion: this.flags.reducedMotion,
        }),
      );
    }

    this.spawnLevelEntities(maze, rootRng);

    this.configureCamera(worldWidth, worldHeight, maze);
    this.updateDebugStrip(0);

    eventBus.emit('LEVEL_START', {
      level: this.run.level,
      department: this.run.blueprint.department,
      seed: this.run.seed,
    });

    this.emitHudMinimapSync();

    if (!this.shownLevelIntros.has(this.run.level)) {
      this.shownLevelIntros.add(this.run.level);
      eventBus.emit('DIALOGUE_REQUEST', {
        speaker: 'forty',
        speakerName: 'FORTY // WAREHOUSE PA',
        portraitKey: SPRITE_KEYS.portraitForty,
        lines: getFortyLevelIntroLines(this.run.level, this.run.blueprint.department),
      });
    }
  }

  private spawnLevelEntities(maze: MazeData, rootRng: Rng): void {
    const catsRng = rootRng.fork('cats');
    const samplesRng = rootRng.fork('samples');

    const selectedItems = selectLevelShoppingItems(
      this.run.level,
      store.shoppingListCollectedIds,
      itemCountForLevel(this.run.level),
    );
    store.setShoppingListTargets(selectedItems.map((item) => item.id));

    const catCount = 3;
    const elderCount = this.run.level <= 2 ? 2 : this.run.level <= 5 ? 3 : 4;
    const neededAnchors = selectedItems.length + catCount + elderCount;
    const pool = this.buildAnchorPool(maze, neededAnchors, samplesRng);

    let cursor = 0;

    for (const item of selectedItems) {
      const anchor = pool[cursor];
      if (!anchor) {
        break;
      }
      cursor += 1;
      this.run.shoppingPickups.push(
        new ShoppingItemPickup(this, anchor, item, {
          reducedMotion: this.flags.reducedMotion,
        }),
      );
    }

    // Keep exact 4-coat catsRng shuffle consumption so seeded cat anchors stay invariant.
    const fallbackCoats = catsRng.shuffle(CAT_COATS);
    const trackCanvas = this.run.trackCanvas;
    if (trackCanvas) {
      for (let i = 0; i < catCount; i += 1) {
        const anchor = pool[cursor];
        if (!anchor) {
          break;
        }
        cursor += 1;
        const canonical = CANONICAL_STRAY_CATS[i];
        const name = canonical ? canonical.name : `Cat ${i + 1}`;
        const coat = canonical ? canonical.coat : fallbackCoats[i % fallbackCoats.length];
        this.run.strayCats.push(
          new StrayCat(this, anchor, trackCanvas, catsRng.fork(`cat-${i}`), {
            catId: `lvl${this.run.level}-cat-${i + 1}`,
            name,
            coat,
            reducedMotion: this.flags.reducedMotion,
          }),
        );
      }
    }

    for (let i = 0; i < elderCount; i += 1) {
      const anchor = pool[cursor];
      if (!anchor) {
        break;
      }
      cursor += 1;
      this.run.sampleElders.push(
        new SampleElder(this, anchor, samplesRng.fork(`elder-${i}`), {
          elderId: `lvl${this.run.level}-elder-${i + 1}`,
          level: this.run.level,
          reducedMotion: this.flags.reducedMotion,
        }),
      );
    }

    this.spawnPowerUpPickups(pool.slice(cursor), rootRng.fork('powerups'));
    this.spawnCameos(maze, rootRng.fork('cameos'));
  }

  private spawnCameos(maze: MazeData, rng: Rng): void {
    const specs = getCameosForLevel(this.run.level);
    if (specs.length === 0) {
      return;
    }
    const placements = selectCameoPlacements(
      maze,
      this.run.blueprint,
      this.run.landmarkPlacements,
      specs,
      rng,
    );
    this.run.cameoPlacements = placements;
    for (const placement of placements) {
      if (placement.spec.solid) {
        for (let dr = 0; dr < placement.heightTiles; dr += 1) {
          for (let dc = 0; dc < placement.widthTiles; dc += 1) {
            this.run.cameoSolidTiles.add((placement.row + dr) * maze.cols + (placement.col + dc));
          }
        }
      }
      this.run.cameos.push(
        new CameoEntity(this, placement, {
          reducedMotion: this.flags.reducedMotion,
        }),
      );
    }
  }

  private findBumpedCameoIds(playerPos: WorldPoint, blockedX: number, blockedY: number): Set<string> {
    const ids = new Set<string>();
    const reach = PLAYER_HALF_SIZE + 2;
    const probes: WorldPoint[] = [];
    if (blockedX !== 0) {
      probes.push({ x: playerPos.x + blockedX * reach, y: playerPos.y });
    }
    if (blockedY !== 0) {
      probes.push({ x: playerPos.x, y: playerPos.y + blockedY * reach });
    }
    for (const probe of probes) {
      const hit = cameoAt(
        Math.floor(probe.x / TILE_SIZE),
        Math.floor(probe.y / TILE_SIZE),
        this.run.cameoPlacements,
      );
      if (hit) {
        ids.add(hit.cameoId);
      }
    }
    return ids;
  }

  /**
   * Scatters this level's power-ups (#77) on anchors nobody else used. Their own rng fork keeps
   * every other entity where the seed already put it; with no spare anchors, none spawn.
   */
  private spawnPowerUpPickups(spareAnchors: readonly GridCoord[], rng: Rng): void {
    const anchors = rng.shuffle([...spareAnchors]);
    const drops = powerUpDropsForLevel(this.run.level);
    for (let i = 0; i < drops.length && i < anchors.length; i += 1) {
      this.run.powerUpPickups.push(
        new PowerUpPickup(this, anchors[i], drops[i], { reducedMotion: this.flags.reducedMotion }),
      );
    }
  }

  /**
   * Bump quips (#83): when a wall stops the cart, look at the tile it was pushing into on each
   * blocked axis. If that tile is part of a landmark whose cooldown has run out, float its next
   * line above the stand.
   */
  private checkLandmarkBump(playerPos: WorldPoint, blockedX: number, blockedY: number): void {
    const reach = PLAYER_HALF_SIZE + 1;
    const probes: WorldPoint[] = [];
    if (blockedX !== 0) {
      probes.push({ x: playerPos.x + blockedX * reach, y: playerPos.y });
    }
    if (blockedY !== 0) {
      probes.push({ x: playerPos.x, y: playerPos.y + blockedY * reach });
    }

    for (const probe of probes) {
      const landmark = landmarkAt(
        Math.floor(probe.x / TILE_SIZE),
        Math.floor(probe.y / TILE_SIZE),
        this.run.landmarkPlacements,
      );
      if (!landmark) {
        continue;
      }
      const lines = LANDMARK_QUIPS[landmark.landmarkId as keyof typeof LANDMARK_QUIPS] ?? [];
      const text = this.run.bumpQuips.tryFire(landmark.landmarkId, lines, this.run.elapsedSec);
      if (text === null) {
        continue;
      }
      this.run.bumpQuipCount += 1;
      this.run.lastBumpQuip = { landmarkId: landmark.landmarkId, text };
      eventBus.emit('FLOATING_QUIP', {
        x: Math.round((landmark.col + landmark.widthTiles / 2) * TILE_SIZE),
        y: landmark.row * TILE_SIZE - 6,
        text,
        accentHex: PALETTE.paperWhite,
      });
      return;
    }
  }

  /** Ticks the slot and the dropped decoy, and fires the held tool on E / F (#77, #110). */
  private updatePowerUpSlot(
    dtSec: number,
    playerPos: WorldPoint,
    playerFacing: WorldPoint,
    playerGrid: GridCoord,
  ): void {
    this.run.powerUpSlot = tickSlot(this.run.powerUpSlot, dtSec);

    if (this.run.decoy) {
      this.run.decoy.remainingSec -= dtSec;
      if (this.run.decoy.remainingSec <= 0) {
        this.clearDecoy();
      }
    }

    const pressed = this.run.brandon?.consumeSlotPress() ?? false;
    const tool = this.run.powerUpSlot.tool;
    if (!pressed || tool === null || !canUse(this.run.powerUpSlot)) {
      return;
    }
    this.run.powerUpSlot = use(this.run.powerUpSlot);
    this.run.powerUpUses += 1;
    eventBus.emit('POWERUP_USED', {
      id: tool,
      x: Math.round(playerPos.x),
      y: Math.round(playerPos.y),
    });

    if (tool === 'mini_foam_spritz') {
      if (this.run.fireEngine) {
        douseArea(
          this.run.fireEngine,
          coneCells(playerGrid, playerFacing, SPRITZ_LENGTH_TILES, (s) => (s >= 2 ? 1 : 0)),
        );
      }
      eventBus.emit('FLOATING_QUIP', {
        x: Math.round(playerPos.x),
        y: Math.round(playerPos.y - 20),
        text: 'FOAM CODE VIOLATION!',
        accentHex: PALETTE.crtMint,
      });
    } else if (tool === 'palette_invert') {
      this.run.paletteInverted = !this.run.paletteInverted;
      this.syncPaletteInvertClass();
      eventBus.emit('FLOATING_QUIP', {
        x: Math.round(playerPos.x),
        y: Math.round(playerPos.y - 20),
        text: this.run.paletteInverted ? 'PALETTE INVERTED!' : 'PALETTE RESTORED!',
        accentHex: PALETTE.paperWhite,
      });
    } else {
      this.clearDecoy();
      const point = { x: Math.round(playerPos.x), y: Math.round(playerPos.y) };
      const gfx = this.add.graphics().setDepth(7);
      drawPowerUpIcon(gfx, 'rotisserie_decoy', point.x, point.y);
      this.run.decoy = { point, remainingSec: DECOY_DURATION_SEC, gfx };
      eventBus.emit('FLOATING_QUIP', {
        x: point.x,
        y: point.y - 20,
        text: '$4.99 CHICKEN DISTRACTION!',
        accentHex: PALETTE.amberGold,
      });
    }
  }

  private clearDecoy(): void {
    this.run.decoy?.gfx.destroy();
    this.run.decoy = null;
  }

  private updatePowerUpPickups(dtSec: number, playerPos: WorldPoint): void {
    for (const pickup of this.run.powerUpPickups) {
      if (!pickup.update(dtSec, playerPos)) {
        continue;
      }
      const { slot, taken } = pickUp(this.run.powerUpSlot, pickup.id);
      if (!taken) {
        continue;
      }
      this.run.powerUpSlot = slot;
      pickup.take();
      eventBus.emit('POWERUP_PICKED_UP', { id: pickup.id });
      const at = pickup.getWorldPos();
      eventBus.emit('FLOATING_QUIP', {
        x: at.x,
        y: at.y - 16,
        text: `E: ${POWER_UPS[pickup.id].name.toUpperCase()}`,
        accentHex: PALETTE.crtMint,
      });
    }
    this.run.powerUpPickups = this.run.powerUpPickups.filter((pickup) => !pickup.isTaken());
  }

  private buildAnchorPool(maze: MazeData, minCount: number, rng: Rng): GridCoord[] {
    const chosen: GridCoord[] = [...maze.candidateAnchors];
    if (chosen.length >= minCount) {
      return rng.shuffle(chosen);
    }

    const usedKeys = new Set<number>(chosen.map((c) => c.row * maze.cols + c.col));
    const fallback: GridCoord[] = [];
    for (let r = 1; r <= maze.rows - 2; r += 1) {
      for (let c = 1; c <= maze.cols - 2; c += 1) {
        if (maze.tiles[r * maze.cols + c] !== TILE_CODE.FLOOR) {
          continue;
        }
        const key = r * maze.cols + c;
        if (usedKeys.has(key)) {
          continue;
        }
        const distSpawn = Math.abs(c - maze.spawn.col) + Math.abs(r - maze.spawn.row);
        const distCake = Math.abs(c - maze.cake.col) + Math.abs(r - maze.cake.row);
        if (distSpawn < 3 || distCake < 2) {
          continue;
        }
        fallback.push({ col: c, row: r });
      }
    }

    const shuffledFallback = rng.shuffle(fallback);
    for (const candidate of shuffledFallback) {
      if (chosen.length >= minCount) {
        break;
      }
      chosen.push(candidate);
    }

    return rng.shuffle(chosen);
  }

  private resolveTileTheme(col: number, row: number, cols: number, rows: number): DepartmentThemeId {
    if (this.run.blueprint.themeId === DEPARTMENT_THEME.AISLE41) {
      return resolveAisle41ZoneTheme(col, row, cols, rows);
    }
    return this.run.blueprint.themeId;
  }

  private buildFloorLayer(maze: MazeData, environment: LevelEnvironmentData): void {
    const { cols, rows } = maze;
    const worldWidth = cols * TILE_SIZE;
    const worldHeight = rows * TILE_SIZE;

    if (this.run.blueprint.themeId === DEPARTMENT_THEME.AISLE41) {
      const floorRt = this.add.renderTexture(0, 0, worldWidth, worldHeight).setOrigin(0, 0).setDepth(0);
      const hubKeys = getDepartmentTileKeys(DEPARTMENT_THEME.AISLE41);
      const hasSprinklerTex = this.textures.exists(hubKeys.sprinkler);
      const overlayGfx = this.add.graphics().setDepth(1);

      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          const themeId = resolveAisle41ZoneTheme(col, row, cols, rows);
          const keys = getDepartmentTileKeys(themeId);
          const x = col * TILE_SIZE + TILE_SIZE / 2;
          const y = row * TILE_SIZE + TILE_SIZE / 2;
          const baseKey = this.textures.exists(keys.floor) ? keys.floor : GREYBOX_TEXTURES.floor;
          floorRt.stamp(baseKey, undefined, x, y, { scale: 1, alpha: 1 });

          if (environment.surfaces[row * cols + col] === SURFACE_CODE.SPRINKLER) {
            if (hasSprinklerTex) {
              floorRt.stamp(hubKeys.sprinkler, undefined, x, y, { scale: 1, alpha: 0.35 });
            }
            // Subtle floor drain / overhead nozzle ring marker so sprinkler positions read clearly even when dry.
            overlayGfx.lineStyle(1, toColorNumber(PALETTE.steelLight), 0.75);
            overlayGfx.strokeCircle(x, y, 7);
            overlayGfx.fillStyle(toColorNumber(PALETTE.crtMint), 0.75);
            overlayGfx.fillRect(x - 1, y - 1, 3, 3);
          }
        }
      }
      floorRt.render();
      this.run.floorRt = floorRt;
      this.run.surfaceOverlayGfx = overlayGfx;
      return;
    }

    const themeKeys = getDepartmentTileKeys(this.run.blueprint.themeId);
    const floorKey = this.textures.exists(themeKeys.floor) ? themeKeys.floor : GREYBOX_TEXTURES.floor;

    if (this.run.blueprint.themeId === DEPARTMENT_THEME.BUTCHER && this.textures.exists(themeKeys.ice)) {
      const floorRt = this.add.renderTexture(0, 0, worldWidth, worldHeight).setOrigin(0, 0).setDepth(0);
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          const x = col * TILE_SIZE + TILE_SIZE / 2;
          const y = row * TILE_SIZE + TILE_SIZE / 2;
          floorRt.stamp(floorKey, undefined, x, y, { scale: 1, alpha: 1 });
          if (environment.surfaces[row * cols + col] === SURFACE_CODE.ICE) {
            floorRt.stamp(themeKeys.ice, undefined, x, y, { scale: 1, alpha: 1 });
          }
        }
      }
      floorRt.render();
      this.run.floorRt = floorRt;
      return;
    }

    this.run.floorSprite = this.add
      .tileSprite(worldWidth / 2, worldHeight / 2, worldWidth, worldHeight, floorKey)
      .setDepth(0);

    if (this.run.blueprint.themeId === DEPARTMENT_THEME.PET) {
      const overlayGfx = this.add.graphics().setDepth(1);
      const cardboardColor = toColorNumber(PALETTE.cardboardWarm);
      const amberColor = toColorNumber(PALETTE.amberGold);
      const outlineColor = toColorNumber(PALETTE.outline);
      const paperColor = toColorNumber(PALETTE.brandonHenleyHighlight);

      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          if (environment.surfaces[row * cols + col] !== SURFACE_CODE.FLAMMABLE_PAPER) {
            continue;
          }
          const tx = col * TILE_SIZE;
          const ty = row * TILE_SIZE;
          // Subtle warm cardboard/caution edge ticks + loose paper scraps so fast-burn zones read cleanly.
          overlayGfx.fillStyle(cardboardColor, 0.22);
          overlayGfx.fillRect(tx + 2, ty + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          overlayGfx.fillStyle(amberColor, 0.72);
          overlayGfx.fillRect(tx + 2, ty + 2, 5, 2);
          overlayGfx.fillRect(tx + 2, ty + 2, 2, 5);
          overlayGfx.fillRect(tx + TILE_SIZE - 7, ty + TILE_SIZE - 4, 5, 2);
          overlayGfx.fillRect(tx + TILE_SIZE - 4, ty + TILE_SIZE - 7, 2, 5);

          overlayGfx.fillStyle(outlineColor, 0.8);
          overlayGfx.fillRect(tx + 8, ty + 11, 7, 5);
          overlayGfx.fillRect(tx + 18, ty + 19, 6, 5);
          overlayGfx.fillStyle(paperColor, 0.9);
          overlayGfx.fillRect(tx + 9, ty + 12, 5, 3);
          overlayGfx.fillRect(tx + 19, ty + 20, 4, 3);
        }
      }
      this.run.surfaceOverlayGfx = overlayGfx;
    }
  }

  private buildStaticTileLayer(
    maze: MazeData,
    placements: readonly LandmarkPlacement[],
    landmarkOccupied: ReadonlySet<number>,
    tileRng: Rng,
  ): void {
    const { cols, rows, tiles } = maze;
    const rt = this.add
      .renderTexture(0, 0, cols * TILE_SIZE, rows * TILE_SIZE)
      .setOrigin(0, 0)
      .setDepth(2);

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const idx = row * cols + col;
        if (landmarkOccupied.has(idx)) {
          continue;
        }
        const code = tiles[idx];
        const themeId = this.resolveTileTheme(col, row, cols, rows);
        const themeKeys = getDepartmentTileKeys(themeId);
        let textureKey: string | null = null;
        if (code === TILE_CODE.SHELF) {
          const preferAlt = tileRng.chance(0.32) && this.textures.exists(themeKeys.shelfAlt);
          textureKey = preferAlt
            ? themeKeys.shelfAlt
            : this.textures.exists(themeKeys.shelf)
              ? themeKeys.shelf
              : GREYBOX_TEXTURES.shelf;
        } else if (code === TILE_CODE.WALL) {
          textureKey = this.textures.exists(themeKeys.wall) ? themeKeys.wall : GREYBOX_TEXTURES.wall;
        } else if (code === TILE_CODE.CLEARING) {
          textureKey = this.textures.exists(themeKeys.clearing)
            ? themeKeys.clearing
            : GREYBOX_TEXTURES.clearing;
        }
        if (textureKey !== null) {
          const x = col * TILE_SIZE + TILE_SIZE / 2;
          const y = row * TILE_SIZE + TILE_SIZE / 2;
          rt.stamp(textureKey, undefined, x, y, { scale: 1, alpha: 1 });
        }
      }
    }

    for (const placement of placements) {
      const centerX = (placement.col + placement.widthTiles / 2) * TILE_SIZE;
      const centerY = (placement.row + placement.heightTiles / 2) * TILE_SIZE;
      const animKey = getLandmarkAnimKey(placement.landmarkId);

      if (animKey && this.textures.exists(placement.landmarkId)) {
        const sprite = this.add.sprite(centerX, centerY, placement.landmarkId, 0).setScale(1).setDepth(3);
        if (!this.flags.reducedMotion && this.anims.exists(animKey)) {
          sprite.play(animKey);
        }
        this.run.landmarkSprites.push(sprite);
      } else if (this.textures.exists(placement.landmarkId)) {
        rt.stamp(placement.landmarkId, undefined, centerX, centerY, { scale: 1, alpha: 1 });
      }
    }

    rt.render();
    this.run.staticTileRt = rt;

    const cakeCenter = gridToWorldCenter(maze.cake);
    const hasMegaCake = this.textures.exists(SPRITE_KEYS.cakeMega41);
    const cakeSprite = this.add
      .sprite(cakeCenter.x, cakeCenter.y, hasMegaCake ? SPRITE_KEYS.cakeMega41 : GREYBOX_TEXTURES.cake, 0)
      .setScale(1);
    if (hasMegaCake && !this.flags.reducedMotion && this.anims.exists(ANIM_KEYS.cakeFlicker)) {
      cakeSprite.play(ANIM_KEYS.cakeFlicker);
    }
    const cakeTag = this.add
      .text(cakeCenter.x, cakeCenter.y - 26, 'CAKE', {
        fontFamily: MONO_FONT,
        fontSize: '10px',
        fontStyle: 'bold',
        color: PALETTE.amberGold,
        stroke: PALETTE.outline,
        strokeThickness: 3,
      })
      .setOrigin(0.5);

    this.run.cakeContainer = this.add.container(0, 0, [cakeSprite, cakeTag]).setDepth(3);
  }

  private configureCamera(worldWidth: number, worldHeight: number, maze: MazeData): void {
    const cam = this.cameras.main;
    // Padded by the HUD's depth on each edge so the outer fire lanes can scroll out from under it (#20).
    const bounds = computePaddedCameraBounds(worldWidth, worldHeight);
    cam.setBounds(bounds.x, bounds.y, bounds.width, bounds.height);
    cam.setRoundPixels(true);

    const spawnCenter = gridToWorldCenter(maze.spawn);
    this.cameraTarget.x = spawnCenter.x;
    this.cameraTarget.y = spawnCenter.y;
    cam.startFollow(this.cameraTarget, true, CAMERA_LERP, CAMERA_LERP);
    cam.centerOn(this.cameraTarget.x, this.cameraTarget.y);
  }

  private updateCameraTarget(): void {
    if (!this.run.brandon) {
      return;
    }
    const pos = this.run.brandon.getWorldPos();
    const facing = this.run.brandon.getFacing();
    const lookahead = this.flags.reducedMotion ? 0 : CAMERA_LOOKAHEAD_PX;
    this.cameraTarget.x = Math.round(pos.x + facing.x * lookahead);
    this.cameraTarget.y = Math.round(pos.y + facing.y * lookahead);
  }

  private recordVisitedArea(centerCol: number, centerRow: number): void {
    if (!this.run.maze) {
      return;
    }
    const { cols, rows } = this.run.maze;
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        const c = centerCol + dc;
        const r = centerRow + dr;
        if (c >= 0 && c < cols && r >= 0 && r < rows) {
          this.run.visitedCells.add(r * cols + c);
        }
      }
    }
  }

  private emitHudMinimapSync(): void {
    if (!this.run.maze || !this.run.fireEngine || !this.run.brandon) {
      return;
    }

    const playerGrid = this.run.brandon.getGridCoord();
    const catPings: MinimapCatPing[] = [];
    for (const cat of this.run.strayCats) {
      const ping = cat.getMinimapPing();
      if (ping) {
        catPings.push(ping);
      }
    }

    const collectedSet = new Set(store.shoppingListCollectedIds);
    const shoppingTargets: HudShoppingTargetView[] = store.shoppingListTargetIds.map((id) => {
      const item = getShoppingItemById(id);
      return {
        id,
        shortLabel: item?.shortLabel ?? id,
        collected: collectedSet.has(id),
      };
    });

    eventBus.emit('HUD_MINIMAP_SYNC', {
      cols: this.run.maze.cols,
      rows: this.run.maze.rows,
      tiles: this.run.maze.tiles,
      fireCodes: this.run.fireEngine.getFireCodes(),
      playerCol: playerGrid.col,
      playerRow: playerGrid.row,
      cakeCol: this.run.maze.cake.col,
      cakeRow: this.run.maze.cake.row,
      catPings,
      visitedTileIndices: Array.from(this.run.visitedCells),
      department: this.run.blueprint.department,
      shoppingTargets,
      actionSnapshot: {
        ...this.run.brandon.getActionSnapshot(),
        slotTool: this.run.powerUpSlot.tool,
        slotCooldownRemaining: this.run.powerUpSlot.cooldownSec,
        slotCooldownTotal: this.run.powerUpSlot.tool ? POWER_UPS[this.run.powerUpSlot.tool].cooldownSec : 1,
      },
      forklifts: this.run.forklifts.map((forklift) => forklift.getGridCoord()),
    });
  }

  /**
   * One notification per rescue, above Brandon: the score line, plus Forty's line on the 1st and 3rd cat.
   */
  private spawnCatRescueQuip(catName: string, totalRescued: number): void {
    const pos = this.run.brandon?.getWorldPos();
    if (!pos) {
      return;
    }
    const scoreLine = `+${CAT_RESCUE_SCORE} ${catName.toUpperCase()} SAVED!`;
    let fortyLine: string | null = null;
    let accentHex: string = PALETTE.crtMint;
    if (totalRescued === 1) {
      fortyLine = pickFortyLine(FORTY_FIRST_CAT_QUIPS, this.run.level - 1);
      accentHex = PALETTE.crtBrightGreen;
    } else if (totalRescued === 3) {
      fortyLine = pickFortyLine(FORTY_FULL_CART_QUIPS, this.run.level - 1);
    }
    this.spawnFloatingQuip({
      x: pos.x,
      y: pos.y - 28,
      text: fortyLine === null ? scoreLine : `${scoreLine}\n${fortyLine}`,
      accentHex,
    });
  }

  private spawnFloatingQuip(payload: FloatingQuipPayload): void {
    const startX = Math.round(payload.x);
    const startY = Math.round(payload.y);

    const textObj = this.add
      .text(0, 0, payload.text, {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        fontStyle: 'bold',
        color: payload.accentHex,
        align: 'center',
        wordWrap: { width: 220, useAdvancedWrap: true },
      })
      .setOrigin(0.5);

    const bounds = textObj.getBounds();
    const boxW = Math.max(48, Math.ceil(bounds.width) + 12);
    const boxH = Math.max(20, Math.ceil(bounds.height) + 8);
    const worldW = (this.run.maze?.cols ?? 30) * TILE_SIZE;
    const minCenterX = Math.ceil(boxW / 2) + 8;
    const maxCenterX = Math.max(minCenterX, worldW - Math.ceil(boxW / 2) - 8);
    const clampedX = Math.max(minCenterX, Math.min(maxCenterX, startX));

    const bg = this.add.rectangle(0, 0, boxW, boxH, toColorNumber(PALETTE.outline), 0.92);
    const border = this.add
      .rectangle(0, 0, boxW - 2, boxH - 2)
      .setStrokeStyle(1, toColorNumber(payload.accentHex), 1)
      .setFillStyle(toColorNumber(PALETTE.rackDeep), 0.94);

    const container = this.add.container(clampedX, startY, [bg, border, textObj]).setDepth(30);

    this.run.floatingQuips.push({
      container,
      startY,
      elapsedSec: 0,
    });

    if (this.run.floatingQuips.length > 6) {
      const oldest = this.run.floatingQuips.shift();
      oldest?.container.destroy();
    }
  }

  private updateFloatingQuips(dtSec: number): void {
    if (this.run.floatingQuips.length === 0) {
      return;
    }

    const kept: FloatingQuipVisual[] = [];
    for (const quip of this.run.floatingQuips) {
      quip.elapsedSec += dtSec;
      const progress = quip.elapsedSec / FLOATING_QUIP_LIFETIME_SEC;
      if (progress >= 1) {
        quip.container.destroy();
        continue;
      }

      if (!this.flags.reducedMotion) {
        quip.container.y = Math.round(quip.startY - progress * FLOATING_QUIP_RISE_PX);
      }
      if (progress > 0.65) {
        quip.container.setAlpha(Math.max(0, (1 - progress) / 0.35));
      }
      kept.push(quip);
    }
    this.run.floatingQuips = kept;
  }

  private updateDebugStrip(urgency: number): void {
    if (!this.hudDebugText || !this.flags.debug || !this.run.maze || !this.run.fireEngine) {
      return;
    }
    const fireCounts = this.run.fireEngine.getCounts();
    this.hudDebugText.setText(
      `SEED ${this.run.seed} | GRID ${this.run.maze.cols}x${this.run.maze.rows} | BFS ${this.run.maze.shortestPathLength} | TICK ${this.run.fireEngine.getSpreadTickSec().toFixed(2)}s | SMOLDER ${fireCounts.smolderCount} | FLAME ${fireCounts.flameCount} | URG ${(urgency * 100).toFixed(0)}%`,
    );
  }

  /** Test bridge only (?test=1): end the running level without playing it, for the memory soak. */
  /** Test bridge only: moves Brandon onto the centre of a tile. */
  debugPlacePlayerAt(col: number, row: number): void {
    if (this.run.status !== 'playing') {
      return;
    }
    this.run.brandon?.debugPlaceAt(gridToWorldCenter({ col, row }));
  }

  debugEndLevel(outcome: 'clear' | 'fail'): void {
    if (this.run.status !== 'playing') {
      return;
    }
    if (outcome === 'clear') {
      this.triggerLevelCleared();
    } else {
      this.triggerLevelFailed('fire');
    }
  }

  private triggerLevelCleared(): void {
    this.run.status = 'cleared';
    this.run.brandon?.playVictoryCake();
    const timeBonus = Math.max(0, Math.round((this.run.blueprint.targetClearSec - this.run.elapsedSec) * 25));
    const clearBonus = 1000 + timeBonus;
    store.addScore(clearBonus);
    store.incrementLevelsCleared(1);
    const fireCounts = this.run.fireEngine?.getCounts();
    if (fireCounts) {
      store.addFireDamageLiability(Math.round(fireCounts.flameCount * 12500));
    }
    store.completeLevel(this.run.level, store.score);

    eventBus.emit('LEVEL_COMPLETE', {
      level: this.run.level,
      score: store.score,
      catsRescued: store.catsRescued,
      elapsedSec: Math.round(this.run.elapsedSec * 100) / 100,
    });

    if (isFinalLevel(this.run.level)) {
      this.run.autoVictoryTimerSec = 2.4;
      this.showBanner(
        'AISLE 41 CONQUERED! HAPPY 41ST BIRTHDAY BRANDON!',
        '[ENTER: PRINT RECEIPT]',
        PALETTE.flameGold,
      );
      return;
    }

    this.showBanner(
      `LEVEL CLEAR! (${this.run.elapsedSec.toFixed(1)}s)`,
      '[ENTER: NEXT LEVEL  |  R: RETRY  |  C: RECEIPT]',
      PALETTE.crtBrightGreen,
    );
  }

  private triggerLevelFailed(cause: LevelFailCause): void {
    this.run.status = 'failed';
    this.run.lastFailCause = cause;
    this.run.brandon?.playToasted();

    const fireCounts = this.run.fireEngine?.getCounts();
    if (fireCounts) {
      store.addFireDamageLiability(Math.round(fireCounts.flameCount * 12500));
    }

    eventBus.emit('LEVEL_FAILED', {
      level: this.run.level,
      cause,
      elapsedSec: Math.round(this.run.elapsedSec * 100) / 100,
    });

    const headline =
      cause === 'cake_burned'
        ? `CAKE INCINERATED IN AISLE ${this.run.level}`
        : cause === 'forklift'
          ? 'FLATTENED BY ROGUE FORKLIFT IN AISLE 7!'
          : `TOASTED IN AISLE ${this.run.level}`;

    this.showBanner(headline, '[ENTER: INSTANT RETRY  |  C: CASH OUT RECEIPT]', PALETTE.flameGold);
  }

  private updateSprinklerSprayVfx(): void {
    const gfx = this.run.sprinklerDropsGfx;
    if (!gfx || !this.run.fireEngine) {
      return;
    }
    gfx.clear();
    const activeHeads = this.run.fireEngine.getActiveSprinklerHeads();
    if (activeHeads.length === 0) {
      return;
    }

    const dropColor = toColorNumber(PALETTE.crtMint);
    const glintColor = toColorNumber(PALETTE.paperWhite);
    const phase = this.flags.reducedMotion ? 0 : Math.floor(this.run.elapsedSec * 10) % 4;

    for (const head of activeHeads) {
      const cx = head.col * TILE_SIZE + TILE_SIZE / 2;
      const cy = head.row * TILE_SIZE + TILE_SIZE / 2;
      for (let i = 0; i < 6; i += 1) {
        const angle = (i * Math.PI) / 3 + phase * 0.4;
        const radius = 8 + ((i + phase) % 3) * 8;
        const dx = Math.round(cx + Math.cos(angle) * radius);
        const dy = Math.round(cy + Math.sin(angle) * radius);
        gfx.fillStyle(i % 2 === 0 ? dropColor : glintColor, 0.85);
        gfx.fillRect(dx, dy, 2, 2);
      }
    }
  }

  private launchPauseScene(): void {
    if (this.scene.isActive(SCENE_KEYS.PAUSE)) {
      return;
    }
    this.resetKeyPresses();
    this.run.brandon?.clearPendingInputs();
    this.scene.launch(SCENE_KEYS.PAUSE);
    this.scene.bringToTop(SCENE_KEYS.PAUSE);
  }

  private handlePauseAction(action: PauseMenuAction): void {
    if (this.scene.isActive(SCENE_KEYS.PAUSE)) {
      this.scene.stop(SCENE_KEYS.PAUSE);
    }

    switch (action.action) {
      case 'resume':
        this.run.brandon?.clearPendingInputs();
        this.resetKeyPresses();
        return;
      case 'restart_level':
        this.handleRetryLevel();
        return;
      case 'select_level':
        store.startLevel(action.level, this.run.seed);
        this.buildLevel(action.level, this.run.seed);
        return;
      case 'cashout':
        this.transitionToEndScene('cashout');
        return;
      case 'title':
        this.transitionToTitleScene();
        return;
    }
  }

  private stopOverlayScenes(): void {
    eventBus.emit('FIRE_PROXIMITY', { minTileDistance: Infinity, urgency: 0 });
    store.setPaused(false);
    store.setDialoguePaused(false);
    if (this.scene.isActive(SCENE_KEYS.PAUSE)) {
      this.scene.stop(SCENE_KEYS.PAUSE);
    }
    if (this.scene.isActive(SCENE_KEYS.DIALOGUE)) {
      this.scene.stop(SCENE_KEYS.DIALOGUE);
    }
    if (this.scene.isActive(SCENE_KEYS.HUD)) {
      this.scene.stop(SCENE_KEYS.HUD);
    }
  }

  private transitionToEndScene(mode: EndSceneMode, cause?: LevelFailCause): void {
    this.stopOverlayScenes();
    this.scene.start(SCENE_KEYS.END, {
      mode,
      level: this.run.level,
      cause,
    });
  }

  private transitionToTitleScene(): void {
    this.stopOverlayScenes();
    this.scene.start(SCENE_KEYS.TITLE);
  }

  private showBanner(title: string, subtitle: string, accentHex: string): void {
    this.run.bannerContainer?.destroy();

    const cx = Math.round(GAME_WIDTH / 2);
    const cy = Math.round(GAME_HEIGHT / 2);

    const titleText = this.add
      .text(cx, cy - 22, title, {
        fontFamily: MONO_FONT,
        fontSize: '20px',
        fontStyle: 'bold',
        color: accentHex,
      })
      .setOrigin(0.5);

    const subText = this.add
      .text(cx, cy + 20, subtitle, {
        fontFamily: MONO_FONT,
        fontSize: '14px',
        fontStyle: 'bold',
        color: PALETTE.paperWhite,
      })
      .setOrigin(0.5);

    const boxW = Math.min(860, Math.max(560, Math.ceil(Math.max(titleText.width, subText.width)) + 48));
    const outer = this.add.rectangle(cx, cy, boxW, 132, toColorNumber(PALETTE.outline), 0.94);
    const inner = this.add.rectangle(cx, cy, boxW - 8, 124, toColorNumber(PALETTE.rackDeep), 0.96);
    const border = this.add
      .rectangle(cx, cy, boxW - 8, 124)
      .setStrokeStyle(2, toColorNumber(accentHex), 1)
      .setFillStyle(0, 0);

    this.run.bannerContainer = this.add
      .container(0, 0, [outer, inner, border, titleText, subText])
      .setScrollFactor(0)
      .setDepth(60);
  }

  private handleNextLevel(): void {
    const nextLevel = this.run.level < 7 ? this.run.level + 1 : 1;
    store.startLevel(nextLevel, this.run.seed);
    this.buildLevel(nextLevel, this.run.seed);
  }

  private handleRetryLevel(): void {
    store.incrementRetriesUsed(1);
    store.startLevel(this.run.level, this.run.seed);
    eventBus.emit('GAME_RETRY', {
      level: this.run.level,
      seed: this.run.seed,
    });
    this.buildLevel(this.run.level, this.run.seed);

    const pos = this.run.brandon?.getWorldPos();
    if (pos) {
      this.spawnFloatingQuip({
        x: pos.x,
        y: pos.y - 28,
        text: pickFortyLine(FORTY_RETRY_PEP_TALKS, store.receiptTelemetry.retriesUsed),
        accentHex: PALETTE.crtBrightGreen,
      });
    }
  }

  private syncPaletteInvertClass(): void {
    const canvas = this.game?.canvas;
    if (!canvas) {
      return;
    }
    if (this.run.paletteInverted) {
      canvas.classList.add('palette-inverted');
    } else {
      canvas.classList.remove('palette-inverted');
    }
  }

  private teardownLevel(): void {
    this.run.paletteInverted = false;
    this.syncPaletteInvertClass();
    this.dialogueQueue.length = 0;
    this.dialogueLaunchPending = false;
    this.run.destroy();
    this.run = new LevelRun();
  }

  private teardownAll(): void {
    this.dialogueQueue.length = 0;
    this.dialogueLaunchPending = false;

    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers.length = 0;

    this.teardownLevel();

    if (this.scene.isActive(SCENE_KEYS.PAUSE)) {
      this.scene.stop(SCENE_KEYS.PAUSE);
    }
    if (this.scene.isActive(SCENE_KEYS.DIALOGUE)) {
      this.scene.stop(SCENE_KEYS.DIALOGUE);
    }
    if (this.scene.isActive(SCENE_KEYS.HUD)) {
      this.scene.stop(SCENE_KEYS.HUD);
    }

    this.sceneKeys?.destroy();
    this.sceneKeys = null;
    this.pressed.clear();

    this.debugBackdrop?.destroy();
    this.debugBackdrop = null;
    this.hudDebugText?.destroy();
    this.hudDebugText = null;
  }
}
