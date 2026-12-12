import Phaser from 'phaser';
import type { AudioBridge } from '../../app/audioBridge.ts';
import { readFlags, type AppFlags } from '../../app/flags.ts';
import { eventBus } from '../../state/eventBus.ts';
import { store } from '../../state/store.ts';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import { GAME_HEIGHT, GAME_WIDTH } from '../viewport.ts';
import type { PauseMenuAction } from '../data/types.ts';
import { FINAL_LEVEL, getLevelBlueprint } from '../world/LevelBlueprints.ts';
import { SCENE_KEYS } from './keys.ts';

const MONO_FONT = '"Courier New", Courier, monospace';
const MENU_ROW_COUNT = 8;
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
  private unsubMute: (() => void) | null = null;

  private upKey: Phaser.Input.Keyboard.Key | null = null;
  private downKey: Phaser.Input.Keyboard.Key | null = null;
  private wKey: Phaser.Input.Keyboard.Key | null = null;
  private sKey: Phaser.Input.Keyboard.Key | null = null;
  private leftKey: Phaser.Input.Keyboard.Key | null = null;
  private rightKey: Phaser.Input.Keyboard.Key | null = null;
  private aKey: Phaser.Input.Keyboard.Key | null = null;
  private dKey: Phaser.Input.Keyboard.Key | null = null;
  private enterKey: Phaser.Input.Keyboard.Key | null = null;
  private spaceKey: Phaser.Input.Keyboard.Key | null = null;
  private escKey: Phaser.Input.Keyboard.Key | null = null;
  private pKey: Phaser.Input.Keyboard.Key | null = null;

  private prevUpDown = false;
  private prevDownDown = false;
  private prevLeftDown = false;
  private prevRightDown = false;
  private prevEnterDown = false;
  private prevSpaceDown = false;
  private prevEscDown = false;
  private prevPDown = false;

  private readonly onPostUpdate = (): void => {
    this.canAcceptInput = true;
  };

  private readonly onUpDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!this.canAcceptInput || this.closing || event?.repeat || this.prevUpDown) {
      return;
    }
    this.prevUpDown = true;
    this.moveSelection(-1);
  };

  private readonly onDownDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!this.canAcceptInput || this.closing || event?.repeat || this.prevDownDown) {
      return;
    }
    this.prevDownDown = true;
    this.moveSelection(1);
  };

  private readonly onLeftDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!this.canAcceptInput || this.closing || event?.repeat || this.prevLeftDown) {
      return;
    }
    this.prevLeftDown = true;
    this.adjustSelectedRow(-1);
  };

  private readonly onRightDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!this.canAcceptInput || this.closing || event?.repeat || this.prevRightDown) {
      return;
    }
    this.prevRightDown = true;
    this.adjustSelectedRow(1);
  };

  private readonly onConfirmDown = (key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    const isSpace = key === this.spaceKey;
    const wasDown = isSpace ? this.prevSpaceDown : this.prevEnterDown;
    if (!this.canAcceptInput || this.closing || event?.repeat || wasDown) {
      return;
    }
    if (isSpace) {
      this.prevSpaceDown = true;
    } else {
      this.prevEnterDown = true;
    }
    this.activateSelectedRow();
  };

  private readonly onResumeKeyDown = (key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    const isP = key === this.pKey;
    const wasDown = isP ? this.prevPDown : this.prevEscDown;
    if (!this.canAcceptInput || this.closing || event?.repeat || wasDown) {
      return;
    }
    if (isP) {
      this.prevPDown = true;
    } else {
      this.prevEscDown = true;
    }
    this.resumeGame();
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
    this.prevUpDown = (this.upKey?.isDown ?? false) || (this.wKey?.isDown ?? false);
    this.prevDownDown = (this.downKey?.isDown ?? false) || (this.sKey?.isDown ?? false);
    this.prevLeftDown = (this.leftKey?.isDown ?? false) || (this.aKey?.isDown ?? false);
    this.prevRightDown = (this.rightKey?.isDown ?? false) || (this.dKey?.isDown ?? false);
    this.prevEnterDown = this.enterKey?.isDown ?? false;
    this.prevSpaceDown = this.spaceKey?.isDown ?? false;
    this.prevEscDown = this.escKey?.isDown ?? false;
    this.prevPDown = this.pKey?.isDown ?? false;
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
    const stepperRows = new Set([2, 4, 5]);

    for (let i = 0; i < MENU_ROW_COUNT; i += 1) {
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
      if (stepperRows.has(i)) {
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
        'ARROWS/WASD MOVE | SPACE DRIFT | E PSPSPS | M MUTE | ESC/P PAUSE',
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
    this.selectedRow = (this.selectedRow + delta + MENU_ROW_COUNT) % MENU_ROW_COUNT;
    this.refreshRowVisuals();
  }

  private adjustSelectedRow(delta: number): void {
    void this.audioBridge?.unlock();

    if (this.selectedRow === 2) {
      if (this.maxSelectableLevel <= 1) {
        this.selectedLevel = 1;
      } else {
        const zeroBased = this.selectedLevel - 1;
        this.selectedLevel = ((zeroBased + delta + this.maxSelectableLevel) % this.maxSelectableLevel) + 1;
      }
      this.refreshRowVisuals();
      return;
    }

    if (this.selectedRow === 3) {
      this.audioBridge?.toggleMasterMute();
      this.refreshRowVisuals();
      return;
    }

    if (this.selectedRow === 4) {
      this.musicDb = clampDb(this.musicDb + delta * STEP_DB);
      this.audioBridge?.setMusicVolume(this.musicDb);
      this.refreshRowVisuals();
      return;
    }

    if (this.selectedRow === 5) {
      this.sfxDb = clampDb(this.sfxDb + delta * STEP_DB);
      this.audioBridge?.setSfxVolume(this.sfxDb);
      this.refreshRowVisuals();
    }
  }

  private activateSelectedRow(): void {
    void this.audioBridge?.unlock();

    switch (this.selectedRow) {
      case 0:
        this.resumeGame();
        return;
      case 1:
        this.dispatchPauseAction({ action: 'restart_level' });
        return;
      case 2:
        this.dispatchPauseAction({ action: 'select_level', level: this.selectedLevel });
        return;
      case 3:
        this.audioBridge?.toggleMasterMute();
        this.refreshRowVisuals();
        return;
      case 4: {
        const muted = this.audioBridge?.getControlState().musicMuted ?? false;
        this.audioBridge?.setMusicMute(!muted);
        this.refreshRowVisuals();
        return;
      }
      case 5: {
        const muted = this.audioBridge?.getControlState().sfxMuted ?? false;
        this.audioBridge?.setSfxMute(!muted);
        this.refreshRowVisuals();
        return;
      }
      case 6:
        this.dispatchPauseAction({ action: 'cashout' });
        return;
      case 7:
        this.dispatchPauseAction({ action: 'title' });
        return;
      default:
        return;
    }
  }

  private refreshRowVisuals(): void {
    const control = this.audioBridge?.getControlState();
    const masterMuted = control?.masterMuted ?? false;
    const musicMuted = control?.musicMuted ?? false;
    const sfxMuted = control?.sfxMuted ?? false;

    const deptName = getLevelBlueprint(this.selectedLevel).department.toUpperCase();
    // Rows 2, 4 and 5 have their own clickable < > arrows, so the labels carry no brackets.
    const levelText = `LEVEL SELECT: LVL ${this.selectedLevel}: ${deptName}`;

    const labels = [
      'RESUME',
      'RESTART LEVEL',
      levelText,
      `MASTER AUDIO: ${masterMuted ? 'MUTED' : 'ON'}`,
      `MUSIC MIX: VOL ${formatDbLabel(this.musicDb)} | ${musicMuted ? 'MUTED' : 'MUTE'}`,
      `SFX MIX: VOL ${formatDbLabel(this.sfxDb)} | ${sfxMuted ? 'MUTED' : 'MUTE'}`,
      'CASH OUT RECEIPT',
      'TITLE SCREEN',
    ];

    for (let i = 0; i < this.rows.length; i += 1) {
      const row = this.rows[i];
      if (!row) {
        continue;
      }
      const isSelected = i === this.selectedRow;
      row.bg.setFillStyle(toColorNumber(isSelected ? PALETTE.deepNavy : PALETTE.voidBlack), 0.94);
      row.border.setStrokeStyle(
        isSelected ? 2 : 1,
        toColorNumber(isSelected ? PALETTE.amberGold : PALETTE.rackHighlight),
        1,
      );

      let textColor: string = isSelected ? PALETTE.flameGold : PALETTE.paperWhite;
      if (i === 3 && masterMuted) {
        textColor = PALETTE.hazardRed;
      } else if (i === 4 && musicMuted) {
        textColor = isSelected ? PALETTE.amberGold : PALETTE.steelMid;
      } else if (i === 5 && sfxMuted) {
        textColor = isSelected ? PALETTE.amberGold : PALETTE.steelMid;
      }

      const rawLabel = labels[i] ?? '';
      const displayLabel = isSelected && i !== 2 && i !== 4 && i !== 5 ? `> ${rawLabel} <` : rawLabel;
      row.text.setText(displayLabel);
      row.text.setColor(textColor);

      if (i === 2) {
        row.prevArrow?.setVisible(this.maxSelectableLevel > 1);
        row.nextArrow?.setVisible(this.maxSelectableLevel > 1);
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

    this.upKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.UP, false);
    this.downKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN, false);
    this.wKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W, false);
    this.sKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S, false);
    this.leftKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT, false);
    this.rightKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT, false);
    this.aKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A, false);
    this.dKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D, false);
    this.enterKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER, false);
    this.spaceKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE, false);
    this.escKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC, false);
    this.pKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.P, false);

    this.prevUpDown = this.upKey.isDown || this.wKey.isDown;
    this.prevDownDown = this.downKey.isDown || this.sKey.isDown;
    this.prevLeftDown = this.leftKey.isDown || this.aKey.isDown;
    this.prevRightDown = this.rightKey.isDown || this.dKey.isDown;
    this.prevEnterDown = this.enterKey.isDown;
    this.prevSpaceDown = this.spaceKey.isDown;
    this.prevEscDown = this.escKey.isDown;
    this.prevPDown = this.pKey.isDown;

    this.upKey.on('down', this.onUpDown);
    this.wKey.on('down', this.onUpDown);
    this.downKey.on('down', this.onDownDown);
    this.sKey.on('down', this.onDownDown);
    this.leftKey.on('down', this.onLeftDown);
    this.aKey.on('down', this.onLeftDown);
    this.rightKey.on('down', this.onRightDown);
    this.dKey.on('down', this.onRightDown);
    this.enterKey.on('down', this.onConfirmDown);
    this.spaceKey.on('down', this.onConfirmDown);
    this.escKey.on('down', this.onResumeKeyDown);
    this.pKey.on('down', this.onResumeKeyDown);
  }

  private teardownScene(): void {
    this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.onPostUpdate);

    this.upKey?.off('down', this.onUpDown);
    this.wKey?.off('down', this.onUpDown);
    this.downKey?.off('down', this.onDownDown);
    this.sKey?.off('down', this.onDownDown);
    this.leftKey?.off('down', this.onLeftDown);
    this.aKey?.off('down', this.onLeftDown);
    this.rightKey?.off('down', this.onRightDown);
    this.dKey?.off('down', this.onRightDown);
    this.enterKey?.off('down', this.onConfirmDown);
    this.spaceKey?.off('down', this.onConfirmDown);
    this.escKey?.off('down', this.onResumeKeyDown);
    this.pKey?.off('down', this.onResumeKeyDown);

    this.unsubMute?.();
    this.unsubMute = null;

    if (store.isPaused) {
      store.setPaused(false);
    }

    this.upKey = null;
    this.downKey = null;
    this.wKey = null;
    this.sKey = null;
    this.leftKey = null;
    this.rightKey = null;
    this.aKey = null;
    this.dKey = null;
    this.enterKey = null;
    this.spaceKey = null;
    this.escKey = null;
    this.pKey = null;
    this.rows.length = 0;
  }
}
