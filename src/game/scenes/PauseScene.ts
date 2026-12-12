import Phaser from 'phaser';
import type { AudioBridge } from '../../app/audioBridge.ts';
import { readFlags, type AppFlags } from '../../app/flags.ts';
import { eventBus } from '../../state/eventBus.ts';
import { store } from '../../state/store.ts';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import { GAME_HEIGHT, GAME_WIDTH } from '../viewport.ts';
import type { PauseMenuAction } from '../data/types.ts';
import { FINAL_LEVEL, getLevelBlueprint } from '../world/LevelBlueprints.ts';
import { wrap } from '../../util/math.ts';
import { SCENE_KEYS } from './keys.ts';
import { describeMenuRow, type MenuDebug } from './menuDebug.ts';
import { bindMenuKeys, MENU_ARROWS, type MenuKeys } from '../input/menuKeys.ts';

const PAUSE_KEYS = {
  ...MENU_ARROWS,
  enter: [Phaser.Input.Keyboard.KeyCodes.ENTER],
  space: [Phaser.Input.Keyboard.KeyCodes.SPACE],
  esc: [Phaser.Input.Keyboard.KeyCodes.ESC],
  p: [Phaser.Input.Keyboard.KeyCodes.P],
} as const;

const MONO_FONT = '"Courier New", Courier, monospace';
const MIN_DB = -30;
const MAX_DB = 0;
const STEP_DB = 5;

const BOX_W = 680;
const BOX_H = 460;
const BOX_CX = Math.round(GAME_WIDTH / 2);
const BOX_CY = Math.round(GAME_HEIGHT / 2);
const BOX_LEFT = Math.round(BOX_CX - BOX_W / 2);
const BOX_TOP = Math.round(BOX_CY - BOX_H / 2);

interface PauseRowWidgets {
  readonly bg: Phaser.GameObjects.Rectangle;
  readonly border: Phaser.GameObjects.Rectangle;
  readonly text: Phaser.GameObjects.Text;
  readonly prevArrow: Phaser.GameObjects.Text | null;
  readonly nextArrow: Phaser.GameObjects.Text | null;
}

type PauseRowId = 'resume' | 'restart' | 'level' | 'master' | 'music' | 'sfx' | 'cashout' | 'title';

/** One pause-menu row: what it says and what Enter and left/right do on it. */
interface PauseRow {
  readonly id: PauseRowId;
  /** Has its own clickable < > arrows, so its label carries no "> <" brackets. */
  readonly stepper: boolean;
  label(): string;
  activate(): void;
  adjust?(delta: number): void;
  /** Overrides the plain / selected text colour, or returns undefined to keep it. */
  textColor?(selected: boolean): string | undefined;
  /** Whether the arrows show; a stepper without this always shows them. */
  arrowsVisible?(): boolean;
}

/** A muted channel greys out, or turns amber while selected. */
function mutedColor(muted: boolean, selected: boolean): string | undefined {
  if (!muted) {
    return undefined;
  }
  return selected ? PALETTE.amberGold : PALETTE.steelMid;
}

function clampDb(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const snapped = Math.round(value / STEP_DB) * STEP_DB;
  return Math.max(MIN_DB, Math.min(MAX_DB, snapped));
}

function formatDbLabel(db: number): string {
  return db === 0 ? '0 dB' : `${db} dB`;
}

/**
 * Retro double-bordered modal pause overlay (960x540, depth >= 120) launched over WarehouseScene.
 * Guards against frame-0 held Esc/P keys via POST_UPDATE canAcceptInput + edge tracking.
 */
export class PauseScene extends Phaser.Scene {
  private flags: AppFlags = readFlags('');
  private audioBridge: AudioBridge | undefined;

  private selectedRow = 0;
  private selectedLevel = 1;
  private maxSelectableLevel = 1;
  private musicDb = 0;
  private sfxDb = 0;

  private canAcceptInput = false;
  private closing = false;

  private readonly rows: PauseRowWidgets[] = [];
  private readonly menu: readonly PauseRow[] = this.buildMenu();
  private unsubMute: (() => void) | null = null;

  private readonly onPostUpdate = (): void => {
    this.canAcceptInput = true;
  };

  private menuKeys: MenuKeys | null = null;

  private readonly onMenuPress = (id: keyof typeof PAUSE_KEYS): void => {
    switch (id) {
      case 'up':
      case 'down':
        this.moveSelection(id === 'up' ? -1 : 1);
        return;
      case 'left':
      case 'right':
        this.adjustSelectedRow(id === 'left' ? -1 : 1);
        return;
      case 'enter':
      case 'space':
        this.activateSelectedRow();
        return;
      case 'esc':
      case 'p':
        this.resumeGame();
        return;
    }
  };

  constructor() {
    super({ key: SCENE_KEYS.PAUSE });
  }

  create(): void {
    this.resetRuntimeState();

    this.flags = (this.registry.get('appFlags') as AppFlags | undefined) ?? readFlags();
    this.audioBridge = this.registry.get('audioBridge') as AudioBridge | undefined;

    this.maxSelectableLevel = Math.max(
      1,
      Math.min(
        FINAL_LEVEL,
        this.flags.debug ? FINAL_LEVEL : Math.max(store.highestUnlockedLevel, store.levelIndex),
      ),
    );
    this.selectedLevel = Math.max(1, Math.min(this.maxSelectableLevel, store.levelIndex || 1));

    const audioState = this.audioBridge?.getControlState();
    this.musicDb = clampDb(audioState?.musicVolumeDb ?? 0);
    this.sfxDb = clampDb(audioState?.sfxVolumeDb ?? 0);

    store.setPaused(true);
    eventBus.emit('GAME_PAUSE', { isPaused: true });

    this.buildModalUi();
    this.refreshRowVisuals();
    this.bindInputs();

    this.unsubMute = eventBus.on('AUDIO_MUTE_CHANGED', () => {
      const nextState = this.audioBridge?.getControlState();
      if (nextState) {
        this.musicDb = clampDb(nextState.musicVolumeDb);
        this.sfxDb = clampDb(nextState.sfxVolumeDb);
      }
      this.refreshRowVisuals();
    });

    this.events.once(Phaser.Scenes.Events.POST_UPDATE, this.onPostUpdate);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.teardownScene();
    });
  }

  update(): void {
    this.menuKeys?.sync();
  }

  /** Test-only, for the `?test=1` bridge: what each row shows. */
  debugMenu(): MenuDebug {
    return {
      selected: this.selectedRow,
      rows: this.rows.map((row) => describeMenuRow(row.text, row.prevArrow, row.nextArrow)),
    };
  }

  /** The rows top to bottom. Each row's behaviour lives here, and nowhere refers to a row by number. */
  private buildMenu(): readonly PauseRow[] {
    const control = () => this.audioBridge?.getControlState();
    return [
      {
        id: 'resume',
        stepper: false,
        label: () => 'RESUME',
        activate: () => this.resumeGame(),
      },
      {
        id: 'restart',
        stepper: false,
        label: () => 'RESTART LEVEL',
        activate: () => this.dispatchPauseAction({ action: 'restart_level' }),
      },
      {
        id: 'level',
        stepper: true,
        label: () => {
          const deptName = getLevelBlueprint(this.selectedLevel).department.toUpperCase();
          return `LEVEL SELECT: LVL ${this.selectedLevel}: ${deptName}`;
        },
        activate: () => this.dispatchPauseAction({ action: 'select_level', level: this.selectedLevel }),
        adjust: (delta) => {
          if (this.maxSelectableLevel <= 1) {
            this.selectedLevel = 1;
          } else {
            this.selectedLevel = wrap(this.selectedLevel - 1, delta, this.maxSelectableLevel) + 1;
          }
          this.refreshRowVisuals();
        },
        arrowsVisible: () => this.maxSelectableLevel > 1,
      },
      {
        id: 'master',
        stepper: false,
        label: () => `MASTER AUDIO: ${control()?.masterMuted ? 'MUTED' : 'ON'}`,
        activate: () => {
          this.audioBridge?.toggleMasterMute();
          this.refreshRowVisuals();
        },
        adjust: () => {
          this.audioBridge?.toggleMasterMute();
          this.refreshRowVisuals();
        },
        textColor: () => (control()?.masterMuted ? PALETTE.hazardRed : undefined),
      },
      {
        id: 'music',
        stepper: true,
        label: () =>
          `MUSIC MIX: VOL ${formatDbLabel(this.musicDb)} | ${control()?.musicMuted ? 'MUTED' : 'MUTE'}`,
        activate: () => {
          const muted = control()?.musicMuted ?? false;
          this.audioBridge?.setMusicMute(!muted);
          this.refreshRowVisuals();
        },
        adjust: (delta) => {
          this.musicDb = clampDb(this.musicDb + delta * STEP_DB);
          this.audioBridge?.setMusicVolume(this.musicDb);
          this.refreshRowVisuals();
        },
        textColor: (selected) => mutedColor(control()?.musicMuted ?? false, selected),
      },
      {
        id: 'sfx',
        stepper: true,
        label: () => `SFX MIX: VOL ${formatDbLabel(this.sfxDb)} | ${control()?.sfxMuted ? 'MUTED' : 'MUTE'}`,
        activate: () => {
          const muted = control()?.sfxMuted ?? false;
          this.audioBridge?.setSfxMute(!muted);
          this.refreshRowVisuals();
        },
        adjust: (delta) => {
          this.sfxDb = clampDb(this.sfxDb + delta * STEP_DB);
          this.audioBridge?.setSfxVolume(this.sfxDb);
          this.refreshRowVisuals();
        },
        textColor: (selected) => mutedColor(control()?.sfxMuted ?? false, selected),
      },
      {
        id: 'cashout',
        stepper: false,
        label: () => 'CASH OUT RECEIPT',
        activate: () => this.dispatchPauseAction({ action: 'cashout' }),
      },
      {
        id: 'title',
        stepper: false,
        label: () => 'TITLE SCREEN',
        activate: () => this.dispatchPauseAction({ action: 'title' }),
      },
    ];
  }

  private resetRuntimeState(): void {
    this.selectedRow = 0;
    this.selectedLevel = 1;
    this.maxSelectableLevel = 1;
    this.musicDb = 0;
    this.sfxDb = 0;
    this.canAcceptInput = false;
    this.closing = false;
    this.rows.length = 0;
  }

  private buildModalUi(): void {
    // Dimmer backdrop at depth 120 blocking clicks to underlying scenes.
    this.add
      .rectangle(BOX_CX, BOX_CY, GAME_WIDTH, GAME_HEIGHT, toColorNumber(PALETTE.voidBlack), 0.78)
      .setDepth(120)
      .setInteractive();

    // Retro double-bordered modal box.
    const boxGfx = this.add.graphics().setDepth(121);
    boxGfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    boxGfx.fillRect(BOX_LEFT, BOX_TOP, BOX_W, BOX_H);
    boxGfx.fillStyle(toColorNumber(PALETTE.amberGold), 1);
    boxGfx.fillRect(BOX_LEFT + 4, BOX_TOP + 4, BOX_W - 8, BOX_H - 8);
    boxGfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    boxGfx.fillRect(BOX_LEFT + 8, BOX_TOP + 8, BOX_W - 16, BOX_H - 16);
    boxGfx.fillStyle(toColorNumber(PALETTE.rackDeep), 1);
    boxGfx.fillRect(BOX_LEFT + 10, BOX_TOP + 10, BOX_W - 20, BOX_H - 20);

    // Header band.
    boxGfx.fillStyle(toColorNumber(PALETTE.rackShadow), 1);
    boxGfx.fillRect(BOX_LEFT + 10, BOX_TOP + 10, BOX_W - 20, 56);
    boxGfx.fillStyle(toColorNumber(PALETTE.amberGold), 1);
    boxGfx.fillRect(BOX_LEFT + 10, BOX_TOP + 66, BOX_W - 20, 2);

    this.add
      .text(BOX_CX, BOX_TOP + 28, 'PAUSED // AISLE 41 TERMINAL', {
        fontFamily: MONO_FONT,
        fontSize: '20px',
        fontStyle: 'bold',
        color: PALETTE.flameGold,
      })
      .setOrigin(0.5)
      .setDepth(122);

    const activeDept = getLevelBlueprint(store.levelIndex || 1).department.toUpperCase();
    this.add
      .text(BOX_CX, BOX_TOP + 52, `CURRENT SECTOR: LVL ${store.levelIndex} — ${activeDept}`, {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        color: PALETTE.crtMint,
      })
      .setOrigin(0.5)
      .setDepth(122);

    const rowW = BOX_W - 72;
    const rowH = 32;
    const startY = BOX_TOP + 96;
    const rowStep = 38;

    for (let i = 0; i < this.menu.length; i += 1) {
      const cy = startY + i * rowStep;
      const bg = this.add
        .rectangle(BOX_CX, cy, rowW, rowH, toColorNumber(PALETTE.voidBlack), 0.92)
        .setDepth(122)
        .setInteractive({ useHandCursor: true });

      const border = this.add
        .rectangle(BOX_CX, cy, rowW, rowH)
        .setStrokeStyle(1, toColorNumber(PALETTE.rackHighlight), 1)
        .setFillStyle(0, 0)
        .setDepth(123);

      const text = this.add
        .text(BOX_CX, cy, '', {
          fontFamily: MONO_FONT,
          fontSize: '13px',
          fontStyle: 'bold',
          color: PALETTE.paperWhite,
        })
        .setOrigin(0.5)
        .setDepth(124);

      bg.on('pointerover', () => {
        if (!this.canAcceptInput || this.closing) {
          return;
        }
        this.selectedRow = i;
        this.refreshRowVisuals();
      });

      bg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        if (!this.canAcceptInput || this.closing) {
          return;
        }
        void this.audioBridge?.unlock();
        this.selectedRow = i;
        this.refreshRowVisuals();
        this.activateSelectedRow();
      });

      let prevArrow: Phaser.GameObjects.Text | null = null;
      let nextArrow: Phaser.GameObjects.Text | null = null;
      if (this.menu[i]?.stepper) {
        const leftX = BOX_CX - Math.round(rowW / 2) + 20;
        const rightX = BOX_CX + Math.round(rowW / 2) - 20;

        prevArrow = this.add
          .text(leftX, cy, '<', {
            fontFamily: MONO_FONT,
            fontSize: '16px',
            fontStyle: 'bold',
            color: PALETTE.amberGold,
          })
          .setOrigin(0.5)
          .setDepth(125)
          .setInteractive({ useHandCursor: true });

        prevArrow.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
          pointer.event.stopPropagation();
          if (!this.canAcceptInput || this.closing) {
            return;
          }
          void this.audioBridge?.unlock();
          this.selectedRow = i;
          this.adjustSelectedRow(-1);
        });

        nextArrow = this.add
          .text(rightX, cy, '>', {
            fontFamily: MONO_FONT,
            fontSize: '16px',
            fontStyle: 'bold',
            color: PALETTE.amberGold,
          })
          .setOrigin(0.5)
          .setDepth(125)
          .setInteractive({ useHandCursor: true });

        nextArrow.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
          pointer.event.stopPropagation();
          if (!this.canAcceptInput || this.closing) {
            return;
          }
          void this.audioBridge?.unlock();
          this.selectedRow = i;
          this.adjustSelectedRow(1);
        });
      }

      this.rows.push({ bg, border, text, prevArrow, nextArrow });
    }

    // Bottom controls strip.
    boxGfx.fillStyle(toColorNumber(PALETTE.rackShadow), 1);
    boxGfx.fillRect(BOX_LEFT + 10, BOX_TOP + BOX_H - 42, BOX_W - 20, 32);

    this.add
      .text(
        BOX_CX,
        BOX_TOP + BOX_H - 26,
        'ARROWS/WASD MOVE | SHIFT DRIFT | SPACE PSPSPS | E ITEM | M MUTE | ESC/P PAUSE',
        {
          fontFamily: MONO_FONT,
          fontSize: '11px',
          fontStyle: 'bold',
          color: PALETTE.steelLight,
        },
      )
      .setOrigin(0.5)
      .setDepth(122);
  }

  private moveSelection(delta: number): void {
    this.selectedRow = wrap(this.selectedRow, delta, this.menu.length);
    this.refreshRowVisuals();
  }

  private adjustSelectedRow(delta: number): void {
    void this.audioBridge?.unlock();
    this.menu[this.selectedRow]?.adjust?.(delta);
  }

  private activateSelectedRow(): void {
    void this.audioBridge?.unlock();
    this.menu[this.selectedRow]?.activate();
  }

  private refreshRowVisuals(): void {
    for (let i = 0; i < this.rows.length; i += 1) {
      const row = this.rows[i];
      const spec = this.menu[i];
      if (!row || !spec) {
        continue;
      }
      const isSelected = i === this.selectedRow;
      row.bg.setFillStyle(toColorNumber(isSelected ? PALETTE.deepNavy : PALETTE.voidBlack), 0.94);
      row.border.setStrokeStyle(
        isSelected ? 2 : 1,
        toColorNumber(isSelected ? PALETTE.amberGold : PALETTE.rackHighlight),
        1,
      );

      const rawLabel = spec.label();
      row.text.setText(isSelected && !spec.stepper ? `> ${rawLabel} <` : rawLabel);
      row.text.setColor(
        spec.textColor?.(isSelected) ?? (isSelected ? PALETTE.flameGold : PALETTE.paperWhite),
      );

      if (spec.arrowsVisible) {
        const visible = spec.arrowsVisible();
        row.prevArrow?.setVisible(visible);
        row.nextArrow?.setVisible(visible);
      }
    }
  }

  private resumeGame(): void {
    if (this.closing) {
      return;
    }
    this.closing = true;
    store.setPaused(false);
    eventBus.emit('GAME_PAUSE', { isPaused: false });
    this.scene.stop();
  }

  private dispatchPauseAction(action: PauseMenuAction): void {
    if (this.closing) {
      return;
    }
    this.closing = true;
    store.setPaused(false);
    eventBus.emit('GAME_PAUSE', { isPaused: false });

    const hasListener = eventBus.listenerCount('PAUSE_ACTION') > 0;
    eventBus.emit('PAUSE_ACTION', action);

    if (!hasListener) {
      this.handleFallbackTransition(action);
      return;
    }

    if (this.scene.isActive(SCENE_KEYS.PAUSE)) {
      this.scene.stop();
    }
  }

  private handleFallbackTransition(action: PauseMenuAction): void {
    const stopOverlayScenes = (): void => {
      if (this.scene.isActive(SCENE_KEYS.DIALOGUE)) {
        this.scene.stop(SCENE_KEYS.DIALOGUE);
      }
      if (this.scene.isActive(SCENE_KEYS.HUD)) {
        this.scene.stop(SCENE_KEYS.HUD);
      }
      if (this.scene.isActive(SCENE_KEYS.WAREHOUSE)) {
        this.scene.stop(SCENE_KEYS.WAREHOUSE);
      }
    };

    switch (action.action) {
      case 'cashout': {
        stopOverlayScenes();
        this.scene.stop();
        this.scene.start(SCENE_KEYS.END, {
          mode: 'cashout',
          level: store.levelIndex || 1,
        });
        return;
      }
      case 'title': {
        stopOverlayScenes();
        this.scene.stop();
        this.scene.start(SCENE_KEYS.TITLE);
        return;
      }
      case 'restart_level': {
        store.incrementRetriesUsed(1);
        store.startLevel(store.levelIndex || 1, store.seed || (this.flags.seed ?? 41));
        stopOverlayScenes();
        this.scene.stop();
        this.scene.start(SCENE_KEYS.WAREHOUSE);
        return;
      }
      case 'select_level': {
        store.startLevel(action.level, store.seed || (this.flags.seed ?? 41));
        stopOverlayScenes();
        this.scene.stop();
        this.scene.start(SCENE_KEYS.WAREHOUSE);
        return;
      }
      case 'resume': {
        this.scene.stop();
        return;
      }
    }
  }

  private bindInputs(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) {
      return;
    }
    this.menuKeys = bindMenuKeys(
      keyboard,
      PAUSE_KEYS,
      this.onMenuPress,
      () => this.canAcceptInput && !this.closing,
    );
  }

  private teardownScene(): void {
    this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.onPostUpdate);
    this.menuKeys?.destroy();
    this.menuKeys = null;

    this.unsubMute?.();
    this.unsubMute = null;

    if (store.isPaused) {
      store.setPaused(false);
    }
    this.rows.length = 0;
  }
}
