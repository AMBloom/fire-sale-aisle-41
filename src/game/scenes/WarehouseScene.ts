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
  EMPTY_SLOT,
  pickUp,
  POWER_UPS,
  powerUpDropsForLevel,
  SPRITZ_LENGTH_TILES,
  tickSlot,
  use,
  type PowerUpId,
  type PowerUpSlot,
} from '../data/powerUps.ts';
import { computeCartModifiersFromState } from '../data/sampleEffects.ts';
import { getShoppingItemById, selectLevelShoppingItems } from '../data/shoppingList.ts';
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
import { ForkliftHazard } from '../entities/ForkliftHazard.ts';
import { SampleElder } from '../entities/SampleElder.ts';
import { drawPowerUpIcon, PowerUpPickup } from '../entities/PowerUpPickup.ts';
import { ShoppingItemPickup } from '../entities/ShoppingItemPickup.ts';
import { CAT_RESCUE_SCORE, StrayCat } from '../entities/StrayCat.ts';
import { BumpQuipCooldown } from '../systems/bumpQuips.ts';
import { PLAYER_HALF_SIZE } from '../systems/cartPhysics.ts';
import { coneCells, douseArea } from '../systems/foam.ts';
import { LANDMARK_QUIPS } from '../data/landmarkQuips.ts';
import { FireEngine } from '../world/FireEngine.ts';
import { FireRenderer } from '../world/FireRenderer.ts';
import { getLevelBlueprint, isFinalLevel } from '../world/LevelBlueprints.ts';
import { generateMaze } from '../world/MazeGenerator.ts';
import { TrackCanvas } from '../world/TrackCanvas.ts';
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
  type LevelBlueprint,
  type LevelEnvironmentData,
  type MazeData,
  type WorldPoint,
} from '../world/types.ts';
import { computePaddedCameraBounds } from './hudLayout.ts';
import { SCENE_KEYS } from './keys.ts';

const MONO_FONT = '"Courier New", Courier, monospace';
const FIRE_PROXIMITY_EMIT_INTERVAL_SEC = 0.25;
const HUD_SYNC_INTERVAL_SEC = 0.1;
const CAMERA_LERP = 0.12;
const CAMERA_LOOKAHEAD_PX = 28;
const MAX_DELTA_SEC = 0.05;
const FLOATING_QUIP_LIFETIME_SEC = 2.1;
const FLOATING_QUIP_RISE_PX = 26;
const CAT_COATS: readonly CatCoat[] = ['tuxedo', 'tabby', 'calico', 'void'];

export type WarehousePlayStatus = 'playing' | 'cleared' | 'failed';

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
}

interface FloatingQuipVisual {
  readonly container: Phaser.GameObjects.Container;
  readonly startY: number;
  elapsedSec: number;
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
  private currentLevel = 1;
  private currentSeed = 41;
  private status: WarehousePlayStatus = 'playing';
  private lastFailCause: LevelFailCause = 'fire';
  private elapsedSec = 0;
  private autoVictoryTimerSec = -1;
  private proximityAccumulatorSec = 0;
  private hudSyncAccumulatorSec = 0;
  private initialHudSynced = false;
  private lastUrgency = 0;

  private blueprint: LevelBlueprint = getLevelBlueprint(1);
  private maze: MazeData | null = null;
  private environment: LevelEnvironmentData | null = null;
  private floorSprite: Phaser.GameObjects.TileSprite | null = null;
  private floorRt: Phaser.GameObjects.RenderTexture | null = null;
  private surfaceOverlayGfx: Phaser.GameObjects.Graphics | null = null;
  private sprinklerDropsGfx: Phaser.GameObjects.Graphics | null = null;
  private staticTileRt: Phaser.GameObjects.RenderTexture | null = null;
  private landmarkSprites: Phaser.GameObjects.Sprite[] = [];
  private landmarkPlacements: readonly LandmarkPlacement[] = [];
  private readonly bumpQuips = new BumpQuipCooldown();
  private bumpQuipCount = 0;
  private lastBumpQuip: { landmarkId: string; text: string } | null = null;
  private cakeContainer: Phaser.GameObjects.Container | null = null;
  private trackCanvas: TrackCanvas | null = null;
  private fireEngine: FireEngine | null = null;
  private fireRenderer: FireRenderer | null = null;
  private brandon: Brandon | null = null;
  private forklifts: ForkliftHazard[] = [];
  private strayCats: StrayCat[] = [];
  private sampleElders: SampleElder[] = [];
  private shoppingPickups: ShoppingItemPickup[] = [];
  private powerUpPickups: PowerUpPickup[] = [];
  private powerUpSlot: PowerUpSlot = EMPTY_SLOT;
  private powerUpUses = 0;
  private decoy: { point: WorldPoint; remainingSec: number; gfx: Phaser.GameObjects.Graphics } | null = null;
  private floatingQuips: FloatingQuipVisual[] = [];
  private readonly visitedCells = new Set<number>();
  private readonly shownLevelIntros = new Set<number>();
  private readonly dialogueQueue: DialogueRequest[] = [];
  private dialogueLaunchPending = false;
  private readonly cameraTarget = { x: 0, y: 0 };

  private debugBackdrop: Phaser.GameObjects.Rectangle | null = null;
  private hudDebugText: Phaser.GameObjects.Text | null = null;
  private bannerContainer: Phaser.GameObjects.Container | null = null;

  private enterKey: Phaser.Input.Keyboard.Key | null = null;
  private rKey: Phaser.Input.Keyboard.Key | null = null;
  private cKey: Phaser.Input.Keyboard.Key | null = null;
  private escKey: Phaser.Input.Keyboard.Key | null = null;
  private pKey: Phaser.Input.Keyboard.Key | null = null;
  private prevEnterDown = false;
  private prevRDown = false;
  private prevCDown = false;
  private prevEscDown = false;
  private prevPDown = false;
  private pendingEnterPress = false;
  private pendingRPress = false;
  private pendingCashoutPress = false;
  private pendingPausePress = false;

  private readonly unsubscribers: Array<() => void> = [];

  private readonly onEnterKeyDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!event?.repeat) {
      this.pendingEnterPress = true;
    }
  };
  private readonly onRKeyDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!event?.repeat) {
      this.pendingRPress = true;
    }
  };
  private readonly onCKeyDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!event?.repeat) {
      this.pendingCashoutPress = true;
    }
  };
  private readonly onPauseKeyDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!event?.repeat) {
      this.pendingPausePress = true;
    }
  };

  constructor() {
    super({ key: SCENE_KEYS.WAREHOUSE });
  }

  create(): void {
    generateWarehouseTextures(this);
    ensureFallbackTextures(this);
    generateDepartmentTiles(this);
    generateLandmarkTextures(this);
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

    if (!this.initialHudSynced && this.scene.isActive(SCENE_KEYS.HUD)) {
      this.initialHudSynced = true;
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
      this.syncKeyEdgesWithoutFiring();
      return;
    }

    const enterDown = this.enterKey?.isDown ?? false;
    const rDown = this.rKey?.isDown ?? false;
    const cDown = this.cKey?.isDown ?? false;
    const escDown = this.escKey?.isDown ?? false;
    const pDown = this.pKey?.isDown ?? false;

    const enterJustPressed = this.pendingEnterPress || (enterDown && !this.prevEnterDown);
    const rJustPressed = this.pendingRPress || (rDown && !this.prevRDown);
    const cashoutJustPressed = this.pendingCashoutPress || (cDown && !this.prevCDown);
    const pauseJustPressed =
      this.pendingPausePress || (escDown && !this.prevEscDown) || (pDown && !this.prevPDown);

    this.pendingEnterPress = false;
    this.pendingRPress = false;
    this.pendingCashoutPress = false;
    this.pendingPausePress = false;
    this.prevEnterDown = enterDown;
    this.prevRDown = rDown;
    this.prevCDown = cDown;
    this.prevEscDown = escDown;
    this.prevPDown = pDown;

    if (
      pauseJustPressed &&
      this.status === 'playing' &&
      !store.isDialoguePaused &&
      !this.scene.isActive(SCENE_KEYS.DIALOGUE) &&
      !this.scene.isActive(SCENE_KEYS.PAUSE)
    ) {
      this.launchPauseScene();
      return;
    }

    if (this.status === 'cleared') {
      if (isFinalLevel(this.currentLevel)) {
        if (enterJustPressed || cashoutJustPressed) {
          this.transitionToEndScene('victory');
          return;
        }
        if (this.autoVictoryTimerSec > 0) {
          this.autoVictoryTimerSec -= dtSec;
          if (this.autoVictoryTimerSec <= 0) {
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

    if (this.status === 'failed') {
      if (enterJustPressed || rJustPressed) {
        this.handleRetryLevel();
        return;
      }
      if (cashoutJustPressed) {
        this.transitionToEndScene('toasted', this.lastFailCause);
        return;
      }
      this.updateDebugStrip(0);
      return;
    }

    if (!this.maze || !this.brandon || !this.fireEngine || !this.fireRenderer || !this.trackCanvas) {
      return;
    }

    this.elapsedSec += dtSec;
    store.addElapsedSec(dtSec);
    store.tickSampleModifiers(dtSec);

    const maze = this.maze;
    const isSolid = (col: number, row: number): boolean => maze.isSolid(col, row);

    const prevPlayerPos = this.brandon.getWorldPos();
    const preStepGrid = this.brandon.getGridCoord();
    const isPlayerOnIce =
      this.environment !== null &&
      preStepGrid.col >= 0 &&
      preStepGrid.col < maze.cols &&
      preStepGrid.row >= 0 &&
      preStepGrid.row < maze.rows &&
      this.environment.surfaces[preStepGrid.row * maze.cols + preStepGrid.col] === SURFACE_CODE.ICE;

    let hasPursuitSnag = false;
    for (const elder of this.sampleElders) {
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

    const step = this.brandon.update(dtSec, isSolid, {
      modifiers: cartMods,
      catsRescued: store.catsRescued,
      hasSampleComa,
      beatPulse,
      onIce: isPlayerOnIce,
    });
    if (step.movedDistancePx > 0) {
      this.trackCanvas.stampCartGroove(step.prevX, step.prevY, step.x, step.y, step.isDrifting);
    }

    const playerPos = { x: step.x, y: step.y };
    const playerFacing = this.brandon.getFacing();
    const playerGrid = this.brandon.getGridCoord();
    this.updatePowerUpSlot(dtSec, playerPos, playerFacing, playerGrid);
    if (step.blockedX !== 0 || step.blockedY !== 0) {
      this.checkLandmarkBump(playerPos, step.blockedX, step.blockedY);
    }
    const decoyPoint = this.decoy?.point ?? null;
    this.recordVisitedArea(playerGrid.col, playerGrid.row);

    let hitByForklift = false;
    for (const forklift of this.forklifts) {
      const fResult = forklift.update(dtSec, playerPos);
      if (fResult.hitPlayer) {
        hitByForklift = true;
      }
    }

    for (const cat of this.strayCats) {
      cat.update(dtSec, playerPos, cartMods.hasCatnipMagnet, isSolid, decoyPoint);
    }
    for (const elder of this.sampleElders) {
      elder.update(dtSec, playerPos, playerFacing, isSolid, this.fireEngine, decoyPoint);
    }
    for (const pickup of this.shoppingPickups) {
      pickup.update(dtSec, playerPos);
    }
    this.updatePowerUpPickups(dtSec, playerPos);
    this.updateFloatingQuips(dtSec);

    this.updateCameraTarget();

    this.fireEngine.update(dtSec);
    this.fireRenderer.update(this.elapsedSec);
    this.updateSprinklerSprayVfx();

    this.proximityAccumulatorSec += dtSec;
    if (this.proximityAccumulatorSec >= FIRE_PROXIMITY_EMIT_INTERVAL_SEC) {
      this.proximityAccumulatorSec -= FIRE_PROXIMITY_EMIT_INTERVAL_SEC;
      const { minTileDistance, urgency } = this.fireEngine.getMinFlameDistance(
        playerGrid.col,
        playerGrid.row,
      );
      this.lastUrgency = urgency;
      eventBus.emit('FIRE_PROXIMITY', { minTileDistance, urgency });
    }

    this.hudSyncAccumulatorSec += dtSec;
    if (this.hudSyncAccumulatorSec >= HUD_SYNC_INTERVAL_SEC || step.triggeredPspsps) {
      this.hudSyncAccumulatorSec = 0;
      this.emitHudMinimapSync();
    }

    if (hitByForklift && !this.flags.godmode) {
      this.triggerLevelFailed('forklift');
      this.updateDebugStrip(this.lastUrgency);
      return;
    }

    if (this.fireEngine.isCakeConsumed()) {
      this.triggerLevelFailed('cake_burned');
      this.updateDebugStrip(this.lastUrgency);
      return;
    }

    if (
      !this.flags.godmode &&
      !cartMods.isFireproof &&
      this.fireEngine.isTileLethal(playerGrid.col, playerGrid.row)
    ) {
      this.triggerLevelFailed('fire');
      this.updateDebugStrip(this.lastUrgency);
      return;
    }

    if (playerGrid.col === this.maze.cake.col && playerGrid.row === this.maze.cake.row) {
      this.triggerLevelCleared();
      this.updateDebugStrip(this.lastUrgency);
      return;
    }

    this.updateDebugStrip(this.lastUrgency);
  }

  /**
   * Returns a read-only telemetry snapshot for `?test=1` automation probes.
   */
  getTelemetrySnapshot(): WarehouseTelemetrySnapshot {
    const pos = this.brandon?.getWorldPos() ?? { x: 0, y: 0 };
    const grid = this.brandon?.getGridCoord() ?? { col: 0, row: 0 };
    const fireCounts = this.fireEngine?.getCounts() ?? { smolderCount: 0, flameCount: 0, wetCount: 0 };
    const counts = this.brandon?.getTelemetryCounts() ?? { driftCount: 0, pspspsCount: 0 };

    return {
      level: this.currentLevel,
      status: this.status,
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
      forkliftCount: this.forklifts.length,
      powerUp: {
        tool: this.powerUpSlot.tool,
        cooldownRemaining: Math.round(this.powerUpSlot.cooldownSec * 100) / 100,
        uses: this.powerUpUses,
      },
      powerUpPickups: this.powerUpPickups.map((pickup) => ({ id: pickup.id, ...pickup.getGridCoord() })),
      bumpQuipCount: this.bumpQuipCount,
      lastBumpQuip: this.lastBumpQuip,
      landmarks: this.landmarkPlacements.map((p) => ({
        id: p.landmarkId,
        col: p.col,
        row: p.row,
        w: p.widthTiles,
        h: p.heightTiles,
      })),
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
        this.brandon?.clearPendingInputs();
        this.syncKeyEdgesWithoutFiring();
      }),
      eventBus.on('GAME_PAUSE', ({ isPaused }) => {
        if (!isPaused) {
          this.brandon?.clearPendingInputs();
          this.syncKeyEdgesWithoutFiring();
        }
      }),
      eventBus.on('PAUSE_REQUEST', () => {
        if (
          this.status === 'playing' &&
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
      eventBus.on('CAT_RESCUED', ({ totalRescued }) => {
        this.spawnCatRescueQuip(totalRescued);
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

  private syncKeyEdgesWithoutFiring(): void {
    this.pendingEnterPress = false;
    this.pendingRPress = false;
    this.pendingCashoutPress = false;
    this.pendingPausePress = false;
    this.prevEnterDown = this.enterKey?.isDown ?? false;
    this.prevRDown = this.rKey?.isDown ?? false;
    this.prevCDown = this.cKey?.isDown ?? false;
    this.prevEscDown = this.escKey?.isDown ?? false;
    this.prevPDown = this.pKey?.isDown ?? false;
  }

  private bindSceneKeys(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) {
      return;
    }
    this.enterKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
    this.rKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.cKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.C);
    this.escKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this.pKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.P);
    this.enterKey.on('down', this.onEnterKeyDown);
    this.rKey.on('down', this.onRKeyDown);
    this.cKey.on('down', this.onCKeyDown);
    this.escKey.on('down', this.onPauseKeyDown);
    this.pKey.on('down', this.onPauseKeyDown);
    this.syncKeyEdgesWithoutFiring();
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

    this.currentLevel = level;
    this.currentSeed = seed >>> 0;
    this.status = 'playing';
    this.lastFailCause = 'fire';
    this.elapsedSec = 0;
    this.autoVictoryTimerSec = -1;
    this.proximityAccumulatorSec = 0;
    this.hudSyncAccumulatorSec = 0;
    this.initialHudSynced = false;
    this.lastUrgency = 0;
    this.visitedCells.clear();

    this.syncKeyEdgesWithoutFiring();

    this.blueprint = getLevelBlueprint(level);
    const rootRng = new Rng(this.currentSeed).fork(`level-${level}`);
    const maze = generateMaze(this.blueprint, rootRng.fork('maze'));
    const placements = selectLandmarkPlacements(maze, this.blueprint, rootRng.fork('landmarks'));
    this.landmarkPlacements = placements;
    const landmarkOccupied = applyLandmarkPlacements(maze, placements);
    const environment = buildLevelEnvironment(maze, this.blueprint, placements, rootRng.fork('env'));
    this.maze = maze;
    this.environment = environment;

    const worldWidth = maze.cols * TILE_SIZE;
    const worldHeight = maze.rows * TILE_SIZE;

    this.buildFloorLayer(maze, environment);

    this.trackCanvas = new TrackCanvas(this, maze.cols, maze.rows, 1);
    this.buildStaticTileLayer(maze, placements, landmarkOccupied, rootRng.fork('tiles'));

    this.fireEngine = new FireEngine(maze, this.blueprint, rootRng.fork('fire'), {
      nofire: this.flags.nofire,
      environment,
    });
    this.fireRenderer = new FireRenderer(this, this.fireEngine, maze.cols, maze.rows, {
      depth: 4,
      reducedMotion: this.flags.reducedMotion,
    });
    this.sprinklerDropsGfx = this.add.graphics().setDepth(5);

    this.brandon = new Brandon(this, maze.spawn, {
      reducedMotion: this.flags.reducedMotion,
    });
    this.recordVisitedArea(maze.spawn.col, maze.spawn.row);

    for (const spec of environment.forkliftSpecs) {
      this.forklifts.push(
        new ForkliftHazard(this, spec, {
          reducedMotion: this.flags.reducedMotion,
        }),
      );
    }

    this.spawnLevelEntities(maze, rootRng);

    this.configureCamera(worldWidth, worldHeight, maze);
    this.updateDebugStrip(0);

    eventBus.emit('LEVEL_START', {
      level: this.currentLevel,
      department: this.blueprint.department,
      seed: this.currentSeed,
    });

    this.emitHudMinimapSync();

    if (!this.shownLevelIntros.has(this.currentLevel)) {
      this.shownLevelIntros.add(this.currentLevel);
      eventBus.emit('DIALOGUE_REQUEST', {
        speaker: 'forty',
        speakerName: 'FORTY // WAREHOUSE PA',
        portraitKey: SPRITE_KEYS.portraitForty,
        lines: getFortyLevelIntroLines(this.currentLevel, this.blueprint.department),
      });
    }
  }

  private spawnLevelEntities(maze: MazeData, rootRng: Rng): void {
    const catsRng = rootRng.fork('cats');
    const samplesRng = rootRng.fork('samples');

    const itemCount = this.currentLevel === 1 ? 1 : 2;
    const selectedItems = selectLevelShoppingItems(
      this.currentLevel,
      store.shoppingListCollectedIds,
      itemCount,
    );
    store.setShoppingListTargets(selectedItems.map((item) => item.id));

    const catCount = 3;
    const elderCount = this.currentLevel <= 2 ? 2 : this.currentLevel <= 5 ? 3 : 4;
    const neededAnchors = selectedItems.length + catCount + elderCount;
    const pool = this.buildAnchorPool(maze, neededAnchors, samplesRng);

    let cursor = 0;

    for (const item of selectedItems) {
      const anchor = pool[cursor];
      if (!anchor) {
        break;
      }
      cursor += 1;
      this.shoppingPickups.push(
        new ShoppingItemPickup(this, anchor, item, {
          reducedMotion: this.flags.reducedMotion,
        }),
      );
    }

    const shuffledCoats = catsRng.shuffle(CAT_COATS);
    const trackCanvas = this.trackCanvas;
    if (trackCanvas) {
      for (let i = 0; i < catCount; i += 1) {
        const anchor = pool[cursor];
        if (!anchor) {
          break;
        }
        cursor += 1;
        const coat = shuffledCoats[i % shuffledCoats.length];
        this.strayCats.push(
          new StrayCat(this, anchor, trackCanvas, catsRng.fork(`cat-${i}`), {
            catId: `lvl${this.currentLevel}-cat-${i + 1}`,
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
      this.sampleElders.push(
        new SampleElder(this, anchor, samplesRng.fork(`elder-${i}`), {
          elderId: `lvl${this.currentLevel}-elder-${i + 1}`,
          level: this.currentLevel,
          reducedMotion: this.flags.reducedMotion,
        }),
      );
    }

    this.spawnPowerUpPickups(pool.slice(cursor), rootRng.fork('powerups'));
  }

  /**
   * Scatters this level's power-ups (#77) on anchors nobody else used. Their own rng fork keeps
   * every other entity where the seed already put it; with no spare anchors, none spawn.
   */
  private spawnPowerUpPickups(spareAnchors: readonly GridCoord[], rng: Rng): void {
    const anchors = rng.shuffle([...spareAnchors]);
    const drops = powerUpDropsForLevel(this.currentLevel);
    for (let i = 0; i < drops.length && i < anchors.length; i += 1) {
      this.powerUpPickups.push(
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
        this.landmarkPlacements,
      );
      if (!landmark) {
        continue;
      }
      const lines = LANDMARK_QUIPS[landmark.landmarkId as keyof typeof LANDMARK_QUIPS] ?? [];
      const text = this.bumpQuips.tryFire(landmark.landmarkId, lines, this.elapsedSec);
      if (text === null) {
        continue;
      }
      this.bumpQuipCount += 1;
      this.lastBumpQuip = { landmarkId: landmark.landmarkId, text };
      eventBus.emit('FLOATING_QUIP', {
        x: Math.round((landmark.col + landmark.widthTiles / 2) * TILE_SIZE),
        y: landmark.row * TILE_SIZE - 6,
        text,
        accentHex: PALETTE.paperWhite,
      });
      return;
    }
  }

  /** Ticks the slot and the dropped decoy, and fires the held tool on Q / F (#77). */
  private updatePowerUpSlot(
    dtSec: number,
    playerPos: WorldPoint,
    playerFacing: WorldPoint,
    playerGrid: GridCoord,
  ): void {
    this.powerUpSlot = tickSlot(this.powerUpSlot, dtSec);

    if (this.decoy) {
      this.decoy.remainingSec -= dtSec;
      if (this.decoy.remainingSec <= 0) {
        this.clearDecoy();
      }
    }

    const pressed = this.brandon?.consumeSlotPress() ?? false;
    const tool = this.powerUpSlot.tool;
    if (!pressed || tool === null || !canUse(this.powerUpSlot)) {
      return;
    }
    this.powerUpSlot = use(this.powerUpSlot);
    this.powerUpUses += 1;

    if (tool === 'mini_foam_spritz') {
      if (this.fireEngine) {
        douseArea(
          this.fireEngine,
          coneCells(playerGrid, playerFacing, SPRITZ_LENGTH_TILES, (s) => (s >= 2 ? 1 : 0)),
        );
      }
      eventBus.emit('FLOATING_QUIP', {
        x: Math.round(playerPos.x),
        y: Math.round(playerPos.y - 20),
        text: '*pssht*',
        accentHex: PALETTE.crtMint,
      });
    } else {
      this.clearDecoy();
      const point = { x: Math.round(playerPos.x), y: Math.round(playerPos.y) };
      const gfx = this.add.graphics().setDepth(7);
      drawPowerUpIcon(gfx, 'rotisserie_decoy', point.x, point.y);
      this.decoy = { point, remainingSec: DECOY_DURATION_SEC, gfx };
      eventBus.emit('FLOATING_QUIP', {
        x: point.x,
        y: point.y - 20,
        text: 'Hot chicken, aisle wherever!',
        accentHex: PALETTE.amberGold,
      });
    }
  }

  private clearDecoy(): void {
    this.decoy?.gfx.destroy();
    this.decoy = null;
  }

  private updatePowerUpPickups(dtSec: number, playerPos: WorldPoint): void {
    for (const pickup of this.powerUpPickups) {
      if (!pickup.update(dtSec, playerPos)) {
        continue;
      }
      const { slot, taken } = pickUp(this.powerUpSlot, pickup.id);
      if (!taken) {
        continue;
      }
      this.powerUpSlot = slot;
      pickup.take();
      const at = pickup.getWorldPos();
      eventBus.emit('FLOATING_QUIP', {
        x: at.x,
        y: at.y - 16,
        text: `Q: ${POWER_UPS[pickup.id].name.toUpperCase()}`,
        accentHex: PALETTE.crtMint,
      });
    }
    this.powerUpPickups = this.powerUpPickups.filter((pickup) => !pickup.isTaken());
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
    if (this.blueprint.themeId === DEPARTMENT_THEME.AISLE41) {
      return resolveAisle41ZoneTheme(col, row, cols, rows);
    }
    return this.blueprint.themeId;
  }

  private buildFloorLayer(maze: MazeData, environment: LevelEnvironmentData): void {
    const { cols, rows } = maze;
    const worldWidth = cols * TILE_SIZE;
    const worldHeight = rows * TILE_SIZE;

    if (this.blueprint.themeId === DEPARTMENT_THEME.AISLE41) {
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
      this.floorRt = floorRt;
      this.surfaceOverlayGfx = overlayGfx;
      return;
    }

    const themeKeys = getDepartmentTileKeys(this.blueprint.themeId);
    const floorKey = this.textures.exists(themeKeys.floor) ? themeKeys.floor : GREYBOX_TEXTURES.floor;

    if (this.blueprint.themeId === DEPARTMENT_THEME.BUTCHER && this.textures.exists(themeKeys.ice)) {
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
      this.floorRt = floorRt;
      return;
    }

    this.floorSprite = this.add
      .tileSprite(worldWidth / 2, worldHeight / 2, worldWidth, worldHeight, floorKey)
      .setDepth(0);

    if (this.blueprint.themeId === DEPARTMENT_THEME.PET) {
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
      this.surfaceOverlayGfx = overlayGfx;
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
        this.landmarkSprites.push(sprite);
      } else if (this.textures.exists(placement.landmarkId)) {
        rt.stamp(placement.landmarkId, undefined, centerX, centerY, { scale: 1, alpha: 1 });
      }
    }

    rt.render();
    this.staticTileRt = rt;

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

    this.cakeContainer = this.add.container(0, 0, [cakeSprite, cakeTag]).setDepth(3);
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
    if (!this.brandon) {
      return;
    }
    const pos = this.brandon.getWorldPos();
    const facing = this.brandon.getFacing();
    const lookahead = this.flags.reducedMotion ? 0 : CAMERA_LOOKAHEAD_PX;
    this.cameraTarget.x = Math.round(pos.x + facing.x * lookahead);
    this.cameraTarget.y = Math.round(pos.y + facing.y * lookahead);
  }

  private recordVisitedArea(centerCol: number, centerRow: number): void {
    if (!this.maze) {
      return;
    }
    const { cols, rows } = this.maze;
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        const c = centerCol + dc;
        const r = centerRow + dr;
        if (c >= 0 && c < cols && r >= 0 && r < rows) {
          this.visitedCells.add(r * cols + c);
        }
      }
    }
  }

  private emitHudMinimapSync(): void {
    if (!this.maze || !this.fireEngine || !this.brandon) {
      return;
    }

    const playerGrid = this.brandon.getGridCoord();
    const catPings: MinimapCatPing[] = [];
    for (const cat of this.strayCats) {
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
      cols: this.maze.cols,
      rows: this.maze.rows,
      tiles: this.maze.tiles,
      fireCodes: this.fireEngine.getFireCodes(),
      playerCol: playerGrid.col,
      playerRow: playerGrid.row,
      cakeCol: this.maze.cake.col,
      cakeRow: this.maze.cake.row,
      catPings,
      visitedTileIndices: Array.from(this.visitedCells),
      department: this.blueprint.department,
      shoppingTargets,
      actionSnapshot: {
        ...this.brandon.getActionSnapshot(),
        slotTool: this.powerUpSlot.tool,
        slotCooldownRemaining: this.powerUpSlot.cooldownSec,
        slotCooldownTotal: this.powerUpSlot.tool ? POWER_UPS[this.powerUpSlot.tool].cooldownSec : 1,
      },
      forklifts: this.forklifts.map((forklift) => forklift.getGridCoord()),
    });
  }

  /**
   * One notification per rescue, above Brandon: the score line, plus Forty's line on the 1st and 3rd cat.
   */
  private spawnCatRescueQuip(totalRescued: number): void {
    const pos = this.brandon?.getWorldPos();
    if (!pos) {
      return;
    }
    const scoreLine = `+${CAT_RESCUE_SCORE} CAT SAVED!`;
    let fortyLine: string | null = null;
    let accentHex: string = PALETTE.crtMint;
    if (totalRescued === 1) {
      fortyLine = pickFortyLine(FORTY_FIRST_CAT_QUIPS, this.currentLevel - 1);
      accentHex = PALETTE.crtBrightGreen;
    } else if (totalRescued === 3) {
      fortyLine = pickFortyLine(FORTY_FULL_CART_QUIPS, this.currentLevel - 1);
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

    const bg = this.add.rectangle(0, 0, boxW, boxH, toColorNumber(PALETTE.outline), 0.92);
    const border = this.add
      .rectangle(0, 0, boxW - 2, boxH - 2)
      .setStrokeStyle(1, toColorNumber(payload.accentHex), 1)
      .setFillStyle(toColorNumber(PALETTE.rackDeep), 0.94);

    const container = this.add.container(startX, startY, [bg, border, textObj]).setDepth(30);

    this.floatingQuips.push({
      container,
      startY,
      elapsedSec: 0,
    });

    if (this.floatingQuips.length > 6) {
      const oldest = this.floatingQuips.shift();
      oldest?.container.destroy();
    }
  }

  private updateFloatingQuips(dtSec: number): void {
    if (this.floatingQuips.length === 0) {
      return;
    }

    const kept: FloatingQuipVisual[] = [];
    for (const quip of this.floatingQuips) {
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
    this.floatingQuips = kept;
  }

  private updateDebugStrip(urgency: number): void {
    if (!this.hudDebugText || !this.flags.debug || !this.maze || !this.fireEngine) {
      return;
    }
    const fireCounts = this.fireEngine.getCounts();
    this.hudDebugText.setText(
      `SEED ${this.currentSeed} | GRID ${this.maze.cols}x${this.maze.rows} | BFS ${this.maze.shortestPathLength} | TICK ${this.fireEngine.getSpreadTickSec().toFixed(2)}s | SMOLDER ${fireCounts.smolderCount} | FLAME ${fireCounts.flameCount} | URG ${(urgency * 100).toFixed(0)}%`,
    );
  }

  /** Test bridge only (?test=1): end the running level without playing it, for the memory soak. */
  /** Test bridge only: moves Brandon onto the centre of a tile. */
  debugPlacePlayerAt(col: number, row: number): void {
    if (this.status !== 'playing') {
      return;
    }
    this.brandon?.debugPlaceAt(gridToWorldCenter({ col, row }));
  }

  debugEndLevel(outcome: 'clear' | 'fail'): void {
    if (this.status !== 'playing') {
      return;
    }
    if (outcome === 'clear') {
      this.triggerLevelCleared();
    } else {
      this.triggerLevelFailed('fire');
    }
  }

  private triggerLevelCleared(): void {
    this.status = 'cleared';
    this.brandon?.playVictoryCake();
    const timeBonus = Math.max(0, Math.round((this.blueprint.targetClearSec - this.elapsedSec) * 25));
    const clearBonus = 1000 + timeBonus;
    store.addScore(clearBonus);
    store.incrementLevelsCleared(1);
    const fireCounts = this.fireEngine?.getCounts();
    if (fireCounts) {
      store.addFireDamageLiability(Math.round(fireCounts.flameCount * 12500));
    }
    store.completeLevel(this.currentLevel, store.score);

    eventBus.emit('LEVEL_COMPLETE', {
      level: this.currentLevel,
      score: store.score,
      catsRescued: store.catsRescued,
      elapsedSec: Math.round(this.elapsedSec * 100) / 100,
    });

    if (isFinalLevel(this.currentLevel)) {
      this.autoVictoryTimerSec = 2.4;
      this.showBanner(
        'AISLE 41 CONQUERED! HAPPY 41ST BIRTHDAY BRANDON!',
        '[ENTER: PRINT RECEIPT]',
        PALETTE.flameGold,
      );
      return;
    }

    this.showBanner(
      `LEVEL CLEAR! (${this.elapsedSec.toFixed(1)}s)`,
      '[ENTER: NEXT LEVEL  |  R: RETRY  |  C: RECEIPT]',
      PALETTE.crtBrightGreen,
    );
  }

  private triggerLevelFailed(cause: LevelFailCause): void {
    this.status = 'failed';
    this.lastFailCause = cause;
    this.brandon?.playToasted();

    const fireCounts = this.fireEngine?.getCounts();
    if (fireCounts) {
      store.addFireDamageLiability(Math.round(fireCounts.flameCount * 12500));
    }

    eventBus.emit('LEVEL_FAILED', {
      level: this.currentLevel,
      cause,
      elapsedSec: Math.round(this.elapsedSec * 100) / 100,
    });

    const headline =
      cause === 'cake_burned'
        ? `CAKE INCINERATED IN AISLE ${this.currentLevel}`
        : cause === 'forklift'
          ? 'FLATTENED BY ROGUE FORKLIFT IN AISLE 7!'
          : `TOASTED IN AISLE ${this.currentLevel}`;

    this.showBanner(headline, '[ENTER: INSTANT RETRY  |  C: CASH OUT RECEIPT]', PALETTE.flameGold);
  }

  private updateSprinklerSprayVfx(): void {
    const gfx = this.sprinklerDropsGfx;
    if (!gfx || !this.fireEngine) {
      return;
    }
    gfx.clear();
    const activeHeads = this.fireEngine.getActiveSprinklerHeads();
    if (activeHeads.length === 0) {
      return;
    }

    const dropColor = toColorNumber(PALETTE.crtMint);
    const glintColor = toColorNumber(PALETTE.paperWhite);
    const phase = this.flags.reducedMotion ? 0 : Math.floor(this.elapsedSec * 10) % 4;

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
    this.syncKeyEdgesWithoutFiring();
    this.brandon?.clearPendingInputs();
    this.scene.launch(SCENE_KEYS.PAUSE);
    this.scene.bringToTop(SCENE_KEYS.PAUSE);
  }

  private handlePauseAction(action: PauseMenuAction): void {
    if (this.scene.isActive(SCENE_KEYS.PAUSE)) {
      this.scene.stop(SCENE_KEYS.PAUSE);
    }

    switch (action.action) {
      case 'resume':
        this.brandon?.clearPendingInputs();
        this.syncKeyEdgesWithoutFiring();
        return;
      case 'restart_level':
        this.handleRetryLevel();
        return;
      case 'select_level':
        store.startLevel(action.level, this.currentSeed);
        this.buildLevel(action.level, this.currentSeed);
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
      level: this.currentLevel,
      cause,
    });
  }

  private transitionToTitleScene(): void {
    this.stopOverlayScenes();
    this.scene.start(SCENE_KEYS.TITLE);
  }

  private showBanner(title: string, subtitle: string, accentHex: string): void {
    this.bannerContainer?.destroy();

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

    this.bannerContainer = this.add
      .container(0, 0, [outer, inner, border, titleText, subText])
      .setScrollFactor(0)
      .setDepth(60);
  }

  private handleNextLevel(): void {
    const nextLevel = this.currentLevel < 7 ? this.currentLevel + 1 : 1;
    store.startLevel(nextLevel, this.currentSeed);
    this.buildLevel(nextLevel, this.currentSeed);
  }

  private handleRetryLevel(): void {
    store.incrementRetriesUsed(1);
    store.startLevel(this.currentLevel, this.currentSeed);
    eventBus.emit('GAME_RETRY', {
      level: this.currentLevel,
      seed: this.currentSeed,
    });
    this.buildLevel(this.currentLevel, this.currentSeed);

    const pos = this.brandon?.getWorldPos();
    if (pos) {
      this.spawnFloatingQuip({
        x: pos.x,
        y: pos.y - 28,
        text: pickFortyLine(FORTY_RETRY_PEP_TALKS, store.receiptTelemetry.retriesUsed),
        accentHex: PALETTE.crtBrightGreen,
      });
    }
  }

  private teardownLevel(): void {
    this.dialogueQueue.length = 0;
    this.dialogueLaunchPending = false;

    this.bannerContainer?.destroy();
    this.bannerContainer = null;

    for (const quip of this.floatingQuips) {
      quip.container.destroy();
    }
    this.floatingQuips = [];

    for (const forklift of this.forklifts) {
      forklift.destroy();
    }
    this.forklifts = [];

    for (const cat of this.strayCats) {
      cat.destroy();
    }
    this.strayCats = [];

    for (const elder of this.sampleElders) {
      elder.destroy();
    }
    this.sampleElders = [];

    for (const pickup of this.shoppingPickups) {
      pickup.destroy();
    }
    this.shoppingPickups = [];

    for (const pickup of this.powerUpPickups) {
      pickup.destroy();
    }
    this.powerUpPickups = [];
    this.powerUpSlot = EMPTY_SLOT;
    this.powerUpUses = 0;
    this.clearDecoy();

    this.landmarkPlacements = [];
    this.bumpQuips.reset();
    this.bumpQuipCount = 0;
    this.lastBumpQuip = null;

    this.brandon?.destroy();
    this.brandon = null;

    this.sprinklerDropsGfx?.destroy();
    this.sprinklerDropsGfx = null;

    this.fireRenderer?.destroy();
    this.fireRenderer = null;

    this.fireEngine = null;

    this.trackCanvas?.destroy();
    this.trackCanvas = null;

    this.cakeContainer?.destroy();
    this.cakeContainer = null;

    for (const sprite of this.landmarkSprites) {
      sprite.destroy();
    }
    this.landmarkSprites = [];

    this.staticTileRt?.destroy();
    this.staticTileRt = null;

    this.surfaceOverlayGfx?.destroy();
    this.surfaceOverlayGfx = null;

    this.floorRt?.destroy();
    this.floorRt = null;

    this.floorSprite?.destroy();
    this.floorSprite = null;

    this.environment = null;
    this.maze = null;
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

    const keyboard = this.input?.keyboard ?? null;
    if (this.enterKey) {
      this.enterKey.off('down', this.onEnterKeyDown);
    }
    if (this.rKey) {
      this.rKey.off('down', this.onRKeyDown);
    }
    if (this.cKey) {
      this.cKey.off('down', this.onCKeyDown);
    }
    if (this.escKey) {
      this.escKey.off('down', this.onPauseKeyDown);
    }
    if (this.pKey) {
      this.pKey.off('down', this.onPauseKeyDown);
    }
    if (keyboard) {
      if (this.enterKey) {
        keyboard.removeKey(this.enterKey, false);
      }
      if (this.rKey) {
        keyboard.removeKey(this.rKey, false);
      }
      if (this.cKey) {
        keyboard.removeKey(this.cKey, false);
      }
      if (this.escKey) {
        keyboard.removeKey(this.escKey, false);
      }
      if (this.pKey) {
        keyboard.removeKey(this.pKey, false);
      }
    }
    this.enterKey = null;
    this.rKey = null;
    this.cKey = null;
    this.escKey = null;
    this.pKey = null;

    this.debugBackdrop?.destroy();
    this.debugBackdrop = null;
    this.hudDebugText?.destroy();
    this.hudDebugText = null;
  }
}
