import Phaser from 'phaser';
import { readFlags, type AppFlags } from '../../app/flags.ts';
import { eventBus } from '../../state/eventBus.ts';
import { store } from '../../state/store.ts';
import { Rng } from '../../util/Rng.ts';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import { generateWarehouseTextures } from '../art/textureFactory.ts';
import { GAME_HEIGHT, GAME_WIDTH } from '../config.ts';
import { Brandon } from '../entities/Brandon.ts';
import { FireEngine } from '../world/FireEngine.ts';
import { FireRenderer } from '../world/FireRenderer.ts';
import { getLevelBlueprint } from '../world/LevelBlueprints.ts';
import { generateMaze } from '../world/MazeGenerator.ts';
import { TrackCanvas } from '../world/TrackCanvas.ts';
import {
  GREYBOX_TEXTURES,
  TILE_CODE,
  TILE_SIZE,
  gridToWorldCenter,
  type LevelBlueprint,
  type MazeData,
} from '../world/types.ts';
import { SCENE_KEYS } from './keys.ts';

const MONO_FONT = '"Courier New", Courier, monospace';
const FIRE_PROXIMITY_EMIT_INTERVAL_SEC = 0.25;
const CAMERA_LERP = 0.12;
const CAMERA_LOOKAHEAD_PX = 28;
const MAX_DELTA_SEC = 0.05;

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
}

/**
 * Sprint 1 playable greybox warehouse loop: braided maze, persistent RenderTexture tracks,
 * Brandon cart physics + Drift + Pspsps, cellular encroaching fire, cake win, and instant retry.
 */
export class WarehouseScene extends Phaser.Scene {
  private flags: AppFlags = readFlags('');
  private currentLevel = 1;
  private currentSeed = 41;
  private status: WarehousePlayStatus = 'playing';
  private elapsedSec = 0;
  private proximityAccumulatorSec = 0;

  private blueprint: LevelBlueprint = getLevelBlueprint(1);
  private maze: MazeData | null = null;
  private floorSprite: Phaser.GameObjects.TileSprite | null = null;
  private staticLayer: Phaser.GameObjects.Container | null = null;
  private trackCanvas: TrackCanvas | null = null;
  private fireEngine: FireEngine | null = null;
  private fireRenderer: FireRenderer | null = null;
  private brandon: Brandon | null = null;
  private readonly cameraTarget = { x: 0, y: 0 };

  private hudBackdrop: Phaser.GameObjects.Rectangle | null = null;
  private hudStatusText: Phaser.GameObjects.Text | null = null;
  private hudDebugText: Phaser.GameObjects.Text | null = null;
  private bannerContainer: Phaser.GameObjects.Container | null = null;

  private enterKey: Phaser.Input.Keyboard.Key | null = null;
  private rKey: Phaser.Input.Keyboard.Key | null = null;
  private prevEnterDown = false;
  private prevRDown = false;
  private pendingEnterPress = false;
  private pendingRPress = false;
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

  constructor() {
    super({ key: SCENE_KEYS.WAREHOUSE });
  }

  create(): void {
    generateWarehouseTextures(this);

    this.flags = (this.registry.get('appFlags') as AppFlags | undefined) ?? readFlags();
    const initialLevel = store.levelIndex || this.flags.level;
    const initialSeed = store.seed || (this.flags.seed ?? 41);

    this.bindSceneKeys();
    this.createHudStrip();
    this.buildLevel(initialLevel, initialSeed);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.teardownAll();
    });
  }

  update(_time: number, delta: number): void {
    const dtSec = Math.min(MAX_DELTA_SEC, Math.max(0, delta / 1000));

    const enterDown = this.enterKey?.isDown ?? false;
    const rDown = this.rKey?.isDown ?? false;
    const enterJustPressed = this.pendingEnterPress || (enterDown && !this.prevEnterDown);
    const rJustPressed = this.pendingRPress || (rDown && !this.prevRDown);
    this.pendingEnterPress = false;
    this.pendingRPress = false;
    this.prevEnterDown = enterDown;
    this.prevRDown = rDown;

    if (this.status === 'cleared') {
      if (enterJustPressed) {
        this.handleNextLevel();
        return;
      }
      if (rJustPressed) {
        this.handleRetryLevel();
        return;
      }
      this.updateHudStrip(0);
      return;
    }

    if (this.status === 'failed') {
      if (enterJustPressed || rJustPressed) {
        this.handleRetryLevel();
        return;
      }
      this.updateHudStrip(0);
      return;
    }

    if (!this.maze || !this.brandon || !this.fireEngine || !this.fireRenderer || !this.trackCanvas) {
      return;
    }

    this.elapsedSec += dtSec;
    store.addElapsedSec(dtSec);

    const maze = this.maze;
    const step = this.brandon.update(dtSec, (col, row) => maze.isSolid(col, row));
    if (step.movedDistancePx > 0) {
      this.trackCanvas.stampCartGroove(step.prevX, step.prevY, step.x, step.y, step.isDrifting);
    }

    this.updateCameraTarget();

    this.fireEngine.update(dtSec);
    this.fireRenderer.update(this.elapsedSec);

    const playerGrid = this.brandon.getGridCoord();
    const { minTileDistance, urgency } = this.fireEngine.getMinFlameDistance(playerGrid.col, playerGrid.row);

    this.proximityAccumulatorSec += dtSec;
    if (this.proximityAccumulatorSec >= FIRE_PROXIMITY_EMIT_INTERVAL_SEC) {
      this.proximityAccumulatorSec -= FIRE_PROXIMITY_EMIT_INTERVAL_SEC;
      eventBus.emit('FIRE_PROXIMITY', { minTileDistance, urgency });
    }

    if (this.fireEngine.isCakeConsumed()) {
      this.triggerLevelFailed('cake_burned');
      this.updateHudStrip(urgency);
      return;
    }

    if (!this.flags.godmode && this.fireEngine.isTileLethal(playerGrid.col, playerGrid.row)) {
      this.triggerLevelFailed('fire');
      this.updateHudStrip(urgency);
      return;
    }

    if (playerGrid.col === this.maze.cake.col && playerGrid.row === this.maze.cake.row) {
      this.triggerLevelCleared();
      this.updateHudStrip(urgency);
      return;
    }

    this.updateHudStrip(urgency);
  }

  /**
   * Returns a read-only Sprint 1 telemetry snapshot for `?test=1` automation probes.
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
    };
  }

  private bindSceneKeys(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) {
      return;
    }
    this.enterKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
    this.rKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.enterKey.on('down', this.onEnterKeyDown);
    this.rKey.on('down', this.onRKeyDown);
    this.prevEnterDown = this.enterKey.isDown;
    this.prevRDown = this.rKey.isDown;
    this.pendingEnterPress = false;
    this.pendingRPress = false;
  }

  private createHudStrip(): void {
    const stripHeight = this.flags.debug ? 42 : 24;
    this.hudBackdrop = this.add
      .rectangle(0, 0, GAME_WIDTH, stripHeight, toColorNumber(PALETTE.outline), 0.86)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(50);

    this.hudStatusText = this.add
      .text(10, 5, '', {
        fontFamily: MONO_FONT,
        fontSize: '12px',
        fontStyle: 'bold',
        color: PALETTE.paperWhite,
      })
      .setScrollFactor(0)
      .setDepth(51);

    this.hudDebugText = this.add
      .text(10, 22, '', {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        color: PALETTE.crtMint,
      })
      .setScrollFactor(0)
      .setVisible(this.flags.debug)
      .setDepth(51);
  }

  private buildLevel(level: number, seed: number): void {
    this.teardownLevel();

    this.currentLevel = level;
    this.currentSeed = seed >>> 0;
    this.status = 'playing';
    this.elapsedSec = 0;
    this.proximityAccumulatorSec = 0;

    // Preserve edge-detection across level rebuilds so held Enter/R cannot double-fire.
    this.prevEnterDown = this.enterKey?.isDown ?? false;
    this.prevRDown = this.rKey?.isDown ?? false;
    this.pendingEnterPress = false;
    this.pendingRPress = false;

    this.blueprint = getLevelBlueprint(level);
    const rootRng = new Rng(this.currentSeed).fork(`level-${level}`);
    const maze = generateMaze(this.blueprint, rootRng.fork('maze'));
    this.maze = maze;

    const worldWidth = maze.cols * TILE_SIZE;
    const worldHeight = maze.rows * TILE_SIZE;

    this.floorSprite = this.add
      .tileSprite(worldWidth / 2, worldHeight / 2, worldWidth, worldHeight, GREYBOX_TEXTURES.floor)
      .setDepth(0);

    this.trackCanvas = new TrackCanvas(this, maze.cols, maze.rows, 1);
    this.staticLayer = this.buildStaticTileLayer(maze);

    this.fireEngine = new FireEngine(maze, this.blueprint, rootRng.fork('fire'), {
      nofire: this.flags.nofire,
    });
    this.fireRenderer = new FireRenderer(this, this.fireEngine, maze.cols, maze.rows, {
      depth: 4,
      reducedMotion: this.flags.reducedMotion,
    });

    this.brandon = new Brandon(this, maze.spawn, {
      reducedMotion: this.flags.reducedMotion,
    });

    this.configureCamera(worldWidth, worldHeight, maze);
    this.updateHudStrip(0);

    eventBus.emit('LEVEL_START', {
      level: this.currentLevel,
      department: this.blueprint.department,
      seed: this.currentSeed,
    });
  }

  private buildStaticTileLayer(maze: MazeData): Phaser.GameObjects.Container {
    const container = this.add.container(0, 0).setDepth(2);
    const { cols, rows, tiles } = maze;

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const code = tiles[row * cols + col];
        let textureKey: string | null = null;
        if (code === TILE_CODE.SHELF) {
          textureKey = GREYBOX_TEXTURES.shelf;
        } else if (code === TILE_CODE.WALL) {
          textureKey = GREYBOX_TEXTURES.wall;
        } else if (code === TILE_CODE.CLEARING) {
          textureKey = GREYBOX_TEXTURES.clearing;
        }
        if (textureKey !== null) {
          const x = col * TILE_SIZE + TILE_SIZE / 2;
          const y = row * TILE_SIZE + TILE_SIZE / 2;
          const tileImg = this.add.image(x, y, textureKey).setScale(1);
          container.add(tileImg);
        }
      }
    }

    const cakeCenter = gridToWorldCenter(maze.cake);
    const cakeSprite = this.add.image(cakeCenter.x, cakeCenter.y, GREYBOX_TEXTURES.cake).setScale(1);
    const cakeTag = this.add
      .text(cakeCenter.x, cakeCenter.y - 20, 'CAKE', {
        fontFamily: MONO_FONT,
        fontSize: '10px',
        fontStyle: 'bold',
        color: PALETTE.amberGold,
        stroke: PALETTE.outline,
        strokeThickness: 3,
      })
      .setOrigin(0.5);

    container.add([cakeSprite, cakeTag]);
    return container;
  }

  private configureCamera(worldWidth: number, worldHeight: number, maze: MazeData): void {
    const cam = this.cameras.main;
    const boundsX = worldWidth < GAME_WIDTH ? -Math.round((GAME_WIDTH - worldWidth) / 2) : 0;
    const boundsW = Math.max(worldWidth, GAME_WIDTH);
    const boundsY = worldHeight < GAME_HEIGHT ? -Math.round((GAME_HEIGHT - worldHeight) / 2) : 0;
    const boundsH = Math.max(worldHeight, GAME_HEIGHT);

    cam.setBounds(boundsX, boundsY, boundsW, boundsH);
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

  private updateHudStrip(urgency: number): void {
    if (!this.hudStatusText) {
      return;
    }

    const actions = this.brandon?.getActionSnapshot();
    const driftLabel = actions
      ? actions.isDrifting
        ? 'DRIFT: ACTIVE'
        : actions.driftCooldownRemaining <= 0
          ? 'DRIFT: READY'
          : `DRIFT: ${actions.driftCooldownRemaining.toFixed(1)}s`
      : 'DRIFT: --';

    const pspspsLabel = actions
      ? actions.pspspsCooldownRemaining <= 0
        ? 'PSPSPS: READY'
        : `PSPSPS: ${actions.pspspsCooldownRemaining.toFixed(1)}s`
      : 'PSPSPS: --';

    const timeLabel = `${this.elapsedSec.toFixed(1)}s`;
    const godLabel = this.flags.godmode ? ' | GODMODE' : '';

    this.hudStatusText.setText(
      `LVL ${this.currentLevel}: ${this.blueprint.department.toUpperCase()}  |  TIME ${timeLabel}  |  ${driftLabel}  |  ${pspspsLabel}${godLabel}`,
    );

    if (this.hudDebugText && this.flags.debug && this.maze && this.fireEngine) {
      const fireCounts = this.fireEngine.getCounts();
      this.hudDebugText.setText(
        `SEED ${this.currentSeed} | GRID ${this.maze.cols}x${this.maze.rows} | BFS ${this.maze.shortestPathLength} | TICK ${this.fireEngine.getSpreadTickSec().toFixed(2)}s | SMOLDER ${fireCounts.smolderCount} | FLAME ${fireCounts.flameCount} | URG ${(urgency * 100).toFixed(0)}%`,
      );
    }
  }

  private triggerLevelCleared(): void {
    this.status = 'cleared';
    const timeBonus = Math.max(0, Math.round((this.blueprint.targetClearSec - this.elapsedSec) * 25));
    const clearBonus = 1000 + timeBonus;
    store.addScore(clearBonus);
    store.completeLevel(this.currentLevel, store.score);

    eventBus.emit('LEVEL_COMPLETE', {
      level: this.currentLevel,
      score: store.score,
      catsRescued: store.catsRescued,
      elapsedSec: Math.round(this.elapsedSec * 100) / 100,
    });

    this.showBanner(
      `LEVEL CLEAR! (${this.elapsedSec.toFixed(1)}s)`,
      '[ENTER: NEXT LEVEL  |  R: RETRY]',
      PALETTE.crtBrightGreen,
    );
  }

  private triggerLevelFailed(cause: 'fire' | 'cake_burned'): void {
    this.status = 'failed';
    store.incrementRetriesUsed(1);

    eventBus.emit('LEVEL_FAILED', {
      level: this.currentLevel,
      cause,
      elapsedSec: Math.round(this.elapsedSec * 100) / 100,
    });

    const headline =
      cause === 'cake_burned'
        ? `CAKE INCINERATED IN AISLE ${this.currentLevel}`
        : `TOASTED IN AISLE ${this.currentLevel}`;

    this.showBanner(headline, '[ENTER: INSTANT RETRY]', PALETTE.flameGold);
  }

  private showBanner(title: string, subtitle: string, accentHex: string): void {
    this.bannerContainer?.destroy();

    const cx = Math.round(GAME_WIDTH / 2);
    const cy = Math.round(GAME_HEIGHT / 2);

    const outer = this.add.rectangle(cx, cy, 560, 132, toColorNumber(PALETTE.outline), 0.94);
    const inner = this.add.rectangle(cx, cy, 552, 124, toColorNumber(PALETTE.rackDeep), 0.96);
    const border = this.add
      .rectangle(cx, cy, 552, 124)
      .setStrokeStyle(2, toColorNumber(accentHex), 1)
      .setFillStyle(0, 0);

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
    store.startLevel(this.currentLevel, this.currentSeed);
    eventBus.emit('GAME_RETRY', {
      level: this.currentLevel,
      seed: this.currentSeed,
    });
    this.buildLevel(this.currentLevel, this.currentSeed);
  }

  private teardownLevel(): void {
    this.bannerContainer?.destroy();
    this.bannerContainer = null;

    this.brandon?.destroy();
    this.brandon = null;

    this.fireRenderer?.destroy();
    this.fireRenderer = null;

    this.fireEngine = null;

    this.trackCanvas?.destroy();
    this.trackCanvas = null;

    this.staticLayer?.destroy();
    this.staticLayer = null;

    this.floorSprite?.destroy();
    this.floorSprite = null;

    this.maze = null;
  }

  private teardownAll(): void {
    this.teardownLevel();

    const keyboard = this.input?.keyboard ?? null;
    if (this.enterKey) {
      this.enterKey.off('down', this.onEnterKeyDown);
    }
    if (this.rKey) {
      this.rKey.off('down', this.onRKeyDown);
    }
    if (keyboard) {
      if (this.enterKey) {
        keyboard.removeKey(this.enterKey, false);
      }
      if (this.rKey) {
        keyboard.removeKey(this.rKey, false);
      }
    }
    this.enterKey = null;
    this.rKey = null;

    this.hudBackdrop?.destroy();
    this.hudBackdrop = null;
    this.hudStatusText?.destroy();
    this.hudStatusText = null;
    this.hudDebugText?.destroy();
    this.hudDebugText = null;
  }
}
