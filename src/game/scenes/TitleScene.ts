import Phaser from 'phaser';
import type { AudioBridge } from '../../app/audioBridge.ts';
import { readFlags, type AppFlags } from '../../app/flags.ts';
import { eventBus } from '../../state/eventBus.ts';
import { store } from '../../state/store.ts';
import { ANIM_KEYS, SPRITE_KEYS } from '../art/assetKeys.ts';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import { BOOT_TEXTURES } from '../art/textureFactory.ts';
import { GAME_HEIGHT, GAME_WIDTH } from '../viewport.ts';
import { FINAL_LEVEL, getLevelBlueprint } from '../world/LevelBlueprints.ts';
import { SCENE_KEYS } from './keys.ts';

const MONO_FONT = '"Courier New", Courier, monospace';
const MENU_ROW_COUNT = 3;

interface MenuRowWidgets {
  readonly bg: Phaser.GameObjects.Rectangle;
  readonly border: Phaser.GameObjects.Rectangle;
  readonly text: Phaser.GameObjects.Text;
}

/**
 * Retro arcade Title Screen (960x540, integer pixel scaling):
 * warehouse concrete backdrop, animated bottom flame border, Spotlight Brandon hero,
 * Start Run / Level Select / How To Play interactive menu, and audio unlock status badge.
 */
export class TitleScene extends Phaser.Scene {
  private flags: AppFlags = readFlags('');
  private audioBridge: AudioBridge | undefined;

  private selectedRow = 0;
  private selectedLevel = 1;
  private maxSelectableLevel = 1;
  private isHowToPlayOpen = false;
  private startedWarehouse = false;

  private audioStatusText: Phaser.GameObjects.Text | null = null;
  private audioBadgeBg: Phaser.GameObjects.Rectangle | null = null;
  private levelPrevBtn: Phaser.GameObjects.Text | null = null;
  private levelNextBtn: Phaser.GameObjects.Text | null = null;
  private howToPlayContainer: Phaser.GameObjects.Container | null = null;
  private readonly menuRows: MenuRowWidgets[] = [];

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

  private prevUpDown = false;
  private prevDownDown = false;
  private prevLeftDown = false;
  private prevRightDown = false;
  private prevEnterDown = false;
  private prevSpaceDown = false;
  private prevEscDown = false;

  private unsubscribeAudio: (() => void) | null = null;

  private readonly onAnyKeyUnlock = (): void => {
    void this.audioBridge?.unlock();
  };

  private readonly onUpDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (event?.repeat || this.prevUpDown) {
      return;
    }
    this.prevUpDown = true;
    void this.audioBridge?.unlock();
    if (this.isHowToPlayOpen) {
      return;
    }
    this.moveSelection(-1);
  };

  private readonly onDownDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (event?.repeat || this.prevDownDown) {
      return;
    }
    this.prevDownDown = true;
    void this.audioBridge?.unlock();
    if (this.isHowToPlayOpen) {
      return;
    }
    this.moveSelection(1);
  };

  private readonly onLeftDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (event?.repeat || this.prevLeftDown) {
      return;
    }
    this.prevLeftDown = true;
    void this.audioBridge?.unlock();
    if (!this.isHowToPlayOpen && this.selectedRow === 1) {
      this.cycleSelectedLevel(-1);
    }
  };

  private readonly onRightDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (event?.repeat || this.prevRightDown) {
      return;
    }
    this.prevRightDown = true;
    void this.audioBridge?.unlock();
    if (!this.isHowToPlayOpen && this.selectedRow === 1) {
      this.cycleSelectedLevel(1);
    }
  };

  private readonly onEnterOrSpaceDown = (key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    const isSpace = key === this.spaceKey;
    const wasDown = isSpace ? this.prevSpaceDown : this.prevEnterDown;
    if (event?.repeat || wasDown) {
      return;
    }
    if (isSpace) {
      this.prevSpaceDown = true;
    } else {
      this.prevEnterDown = true;
    }
    void this.audioBridge?.unlock();
    this.handleConfirm();
  };

  private readonly onEscDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (event?.repeat || this.prevEscDown) {
      return;
    }
    this.prevEscDown = true;
    void this.audioBridge?.unlock();
    if (this.isHowToPlayOpen) {
      this.setHowToPlayVisible(false);
    }
  };

  constructor() {
    super({ key: SCENE_KEYS.TITLE });
  }

  create(): void {
    this.resetRuntimeState();

    this.flags = (this.registry.get('appFlags') as AppFlags | undefined) ?? readFlags();
    this.audioBridge = this.registry.get('audioBridge') as AudioBridge | undefined;

    this.maxSelectableLevel = Math.max(
      1,
      Math.min(
        FINAL_LEVEL,
        this.flags.debug ? FINAL_LEVEL : Math.max(store.highestUnlockedLevel, this.flags.level),
      ),
    );
    this.selectedLevel = Math.max(1, Math.min(this.maxSelectableLevel, this.flags.level));

    this.buildBackdropAndFlameBorder();
    this.buildSpotlightHero();
    this.buildMarqueeAndMenu();
    this.buildAudioStatusBadge();
    this.buildHowToPlayOverlay();
    this.refreshMenuVisuals();
    this.bindInputs();

    this.unsubscribeAudio = eventBus.on('AUDIO_UNLOCKED', ({ state }) => {
      if (state === 'running' || (this.audioBridge?.isUnlocked() ?? false)) {
        this.setAudioUnlockedVisual();
      }
    });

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
  }

  private resetRuntimeState(): void {
    this.selectedRow = 0;
    this.selectedLevel = 1;
    this.maxSelectableLevel = 1;
    this.isHowToPlayOpen = false;
    this.startedWarehouse = false;
    this.menuRows.length = 0;
    this.audioStatusText = null;
    this.audioBadgeBg = null;
    this.levelPrevBtn = null;
    this.levelNextBtn = null;
    this.howToPlayContainer = null;
  }

  private buildBackdropAndFlameBorder(): void {
    const centerX = Math.round(GAME_WIDTH / 2);
    const centerY = Math.round(GAME_HEIGHT / 2);

    this.add.tileSprite(centerX, centerY, GAME_WIDTH, GAME_HEIGHT, BOOT_TEXTURES.floorTile).setDepth(0);

    // Subtle dark vignette frame so marquee and spotlight pop cleanly.
    const frameGfx = this.add.graphics().setDepth(1);
    frameGfx.fillStyle(toColorNumber(PALETTE.voidBlack), 0.55);
    frameGfx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Top hazard/CRT header band.
    frameGfx.fillStyle(toColorNumber(PALETTE.outline), 0.94);
    frameGfx.fillRect(28, 22, GAME_WIDTH - 56, 102);
    frameGfx.fillStyle(toColorNumber(PALETTE.rackDeep), 0.96);
    frameGfx.fillRect(32, 26, GAME_WIDTH - 64, 94);
    frameGfx.fillStyle(toColorNumber(PALETTE.amberGold), 1);
    frameGfx.fillRect(32, 114, GAME_WIDTH - 64, 3);

    // Animated bottom 32x32 flame border at integer scale 1 across full 960px width.
    const hasVfxFlame = this.textures.exists(SPRITE_KEYS.vfxFlame);
    const hasAnim = this.anims.exists(ANIM_KEYS.vfxFlame);
    const flameY = GAME_HEIGHT - 16;

    for (let x = 16; x < GAME_WIDTH; x += 32) {
      if (hasVfxFlame) {
        const sprite = this.add.sprite(x, flameY, SPRITE_KEYS.vfxFlame, 0).setScale(1).setDepth(6);
        if (!this.flags.reducedMotion && hasAnim) {
          sprite.play(ANIM_KEYS.vfxFlame);
          sprite.anims.setProgress(((x / 32) % 4) * 0.25);
        }
      } else {
        this.add.image(x, flameY, BOOT_TEXTURES.flameEmblem).setScale(2).setDepth(6);
      }
    }
  }

  private buildSpotlightHero(): void {
    const spotX = 180;
    const spotY = 304;

    const beamGfx = this.add.graphics().setDepth(2);
    // Golden overhead warehouse spotlight cone.
    beamGfx.fillStyle(toColorNumber(PALETTE.amberGold), 0.12);
    beamGfx.fillTriangle(spotX - 24, 122, spotX + 24, 122, spotX - 96, spotY + 72);
    beamGfx.fillTriangle(spotX + 24, 122, spotX + 96, spotY + 72, spotX - 96, spotY + 72);
    beamGfx.fillStyle(toColorNumber(PALETTE.flameCore), 0.14);
    beamGfx.fillTriangle(spotX - 14, 122, spotX + 14, 122, spotX - 56, spotY + 68);
    beamGfx.fillTriangle(spotX + 14, 122, spotX + 56, spotY + 68, spotX - 56, spotY + 68);

    // Floor spotlight ring & cast shadow.
    beamGfx.fillStyle(toColorNumber(PALETTE.amberGold), 0.28);
    beamGfx.fillEllipse(spotX, spotY + 66, 132, 26);
    beamGfx.fillStyle(toColorNumber(PALETTE.outline), 0.78);
    beamGfx.fillEllipse(spotX, spotY + 66, 94, 16);

    if (this.textures.exists(SPRITE_KEYS.brandonSpotlight)) {
      this.add.image(spotX, spotY, SPRITE_KEYS.brandonSpotlight).setScale(2).setDepth(4);
    }

    // Member nameplate under Spotlight Brandon.
    this.add
      .text(spotX, spotY + 96, 'BRANDON // AGE 41', {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        fontStyle: 'bold',
        color: PALETTE.flameGold,
      })
      .setOrigin(0.5)
      .setDepth(5);

    this.add
      .text(spotX, spotY + 114, 'TITLE: PROBABLY PARALEGAL', {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        color: PALETTE.crtMint,
      })
      .setOrigin(0.5)
      .setDepth(5);
  }

  private buildMarqueeAndMenu(): void {
    const centerX = Math.round(GAME_WIDTH / 2);

    this.add.image(92, 72, BOOT_TEXTURES.flameEmblem).setScale(2).setDepth(4);
    this.add
      .image(GAME_WIDTH - 92, 72, BOOT_TEXTURES.flameEmblem)
      .setScale(2)
      .setDepth(4);

    this.add
      .text(centerX, 56, 'FIRE SALE: AISLE 41', {
        fontFamily: MONO_FONT,
        fontSize: '32px',
        fontStyle: 'bold',
        color: PALETTE.flameGold,
      })
      .setOrigin(0.5)
      .setDepth(4);

    this.add
      .text(centerX, 92, "BRANDON'S 41ST BIRTHDAY BULK RUN", {
        fontFamily: MONO_FONT,
        fontSize: '15px',
        fontStyle: 'bold',
        color: PALETTE.crtMint,
      })
      .setOrigin(0.5)
      .setDepth(4);

    // Menu panel on the center-right wing so Spotlight Brandon shines cleanly on the left.
    const panelX = 330;
    const panelY = 160;
    const panelW = 584;
    const panelH = 266;

    const panelGfx = this.add.graphics().setDepth(3);
    panelGfx.fillStyle(toColorNumber(PALETTE.outline), 0.96);
    panelGfx.fillRect(panelX, panelY, panelW, panelH);
    panelGfx.fillStyle(toColorNumber(PALETTE.rackHighlight), 1);
    panelGfx.fillRect(panelX + 2, panelY + 2, panelW - 4, panelH - 4);
    panelGfx.fillStyle(toColorNumber(PALETTE.rackDeep), 0.98);
    panelGfx.fillRect(panelX + 4, panelY + 4, panelW - 8, panelH - 8);

    this.add
      .text(panelX + Math.round(panelW / 2), panelY + 24, 'WHOLESALE CLUB #41 // CHECK-IN TERMINAL', {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        fontStyle: 'bold',
        color: PALETTE.steelLight,
      })
      .setOrigin(0.5)
      .setDepth(4);

    const rowW = panelW - 48;
    const rowH = 50;
    const rowCenterX = panelX + Math.round(panelW / 2);

    for (let i = 0; i < MENU_ROW_COUNT; i += 1) {
      const rowCenterY = panelY + 74 + i * 62;
      const bg = this.add
        .rectangle(rowCenterX, rowCenterY, rowW, rowH, toColorNumber(PALETTE.voidBlack), 0.92)
        .setInteractive({ useHandCursor: true })
        .setDepth(4);

      const border = this.add
        .rectangle(rowCenterX, rowCenterY, rowW, rowH)
        .setStrokeStyle(2, toColorNumber(PALETTE.rackHighlight), 1)
        .setFillStyle(0, 0)
        .setDepth(5);

      const text = this.add
        .text(rowCenterX, rowCenterY, '', {
          fontFamily: MONO_FONT,
          fontSize: '18px',
          fontStyle: 'bold',
          color: PALETTE.paperWhite,
        })
        .setOrigin(0.5)
        .setDepth(6);

      bg.on('pointerover', () => {
        if (this.isHowToPlayOpen) {
          return;
        }
        this.selectedRow = i;
        this.refreshMenuVisuals();
      });

      bg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        void this.audioBridge?.unlock();
        if (this.isHowToPlayOpen) {
          return;
        }
        this.selectedRow = i;
        this.refreshMenuVisuals();
        this.handleConfirm();
      });

      this.menuRows.push({ bg, border, text });
    }

    // Dedicated clickable stepper arrows on LEVEL SELECT row (row 1).
    const levelRowY = panelY + 74 + 62;
    this.levelPrevBtn = this.add
      .text(rowCenterX - Math.round(rowW / 2) + 22, levelRowY, '<', {
        fontFamily: MONO_FONT,
        fontSize: '20px',
        fontStyle: 'bold',
        color: PALETTE.amberGold,
      })
      .setOrigin(0.5)
      .setDepth(7)
      .setInteractive({ useHandCursor: true });

    this.levelPrevBtn.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      void this.audioBridge?.unlock();
      if (this.isHowToPlayOpen) {
        return;
      }
      this.selectedRow = 1;
      this.cycleSelectedLevel(-1);
    });

    this.levelNextBtn = this.add
      .text(rowCenterX + Math.round(rowW / 2) - 22, levelRowY, '>', {
        fontFamily: MONO_FONT,
        fontSize: '20px',
        fontStyle: 'bold',
        color: PALETTE.amberGold,
      })
      .setOrigin(0.5)
      .setDepth(7)
      .setInteractive({ useHandCursor: true });

    this.levelNextBtn.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      void this.audioBridge?.unlock();
      if (this.isHowToPlayOpen) {
        return;
      }
      this.selectedRow = 1;
      this.cycleSelectedLevel(1);
    });

    // Subtle controls hint inside menu footer.
    this.add
      .text(rowCenterX, panelY + panelH - 18, 'UP/DOWN: SELECT  |  LEFT/RIGHT: LEVEL  |  ENTER/SPACE: GO', {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        color: PALETTE.steelMid,
      })
      .setOrigin(0.5)
      .setDepth(4);
  }

  private buildAudioStatusBadge(): void {
    const badgeX = 622;
    const badgeY = 466;
    const badgeW = 584;
    const badgeH = 30;

    const alreadyUnlocked = this.audioBridge?.isUnlocked() ?? false;
    this.audioBadgeBg = this.add
      .rectangle(badgeX, badgeY, badgeW, badgeH, toColorNumber(PALETTE.outline), 0.92)
      .setStrokeStyle(2, toColorNumber(alreadyUnlocked ? PALETTE.crtGreen : PALETTE.amberGold), 1)
      .setInteractive({ useHandCursor: true })
      .setDepth(5);

    this.audioBadgeBg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      void this.audioBridge?.unlock();
    });

    this.audioStatusText = this.add
      .text(badgeX, badgeY, alreadyUnlocked ? 'AUDIO UNLOCKED' : 'PRESS ANY KEY TO UNLOCK AUDIO', {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        fontStyle: 'bold',
        color: alreadyUnlocked ? PALETTE.crtBrightGreen : PALETTE.amberGold,
      })
      .setOrigin(0.5)
      .setDepth(6);
  }

  private buildHowToPlayOverlay(): void {
    const cx = Math.round(GAME_WIDTH / 2);
    const cy = Math.round(GAME_HEIGHT / 2);
    const boxW = 720;
    const boxH = 340;

    const dimmer = this.add
      .rectangle(cx, cy, GAME_WIDTH, GAME_HEIGHT, toColorNumber(PALETTE.voidBlack), 0.82)
      .setInteractive();

    const outer = this.add.rectangle(cx, cy, boxW, boxH, toColorNumber(PALETTE.outline), 1);
    const bezel = this.add
      .rectangle(cx, cy, boxW - 8, boxH - 8, toColorNumber(PALETTE.rackDeep), 1)
      .setStrokeStyle(3, toColorNumber(PALETTE.amberGold), 1);

    const title = this.add
      .text(cx, cy - 132, 'HOW TO SURVIVE AISLE 41', {
        fontFamily: MONO_FONT,
        fontSize: '22px',
        fontStyle: 'bold',
        color: PALETTE.flameGold,
      })
      .setOrigin(0.5);

    const bodyLines = [
      'OBJECTIVE: Push your cart through burning wholesale aisles to reach',
      '           the 41ST BIRTHDAY CAKE before the fire gets you or the cake!',
      '',
      'STRAY CATS: Press [E] (PSPSPS) to lure cats into your basket (+12% speed/cat).',
      'BULK ITEMS: Scan obscure shopping items on your yellow legal notepad.',
      'FREE SAMPLES: Sample tables & Elders grant wild buffs or questionable nerfs.',
      '',
      'CONTROLS:',
      '  [WASD / ARROWS] Steer Cart      [SPACE] Cart Drift Boost',
      '  [E] Pspsps Cat Call             [ESC / P] Pause   [M] Mute Audio',
    ].join('\n');

    const body = this.add
      .text(cx - 324, cy - 88, bodyLines, {
        fontFamily: MONO_FONT,
        fontSize: '14px',
        color: PALETTE.paperWhite,
        lineSpacing: 8,
      })
      .setOrigin(0, 0);

    const dismiss = this.add
      .text(cx, cy + 132, '[PRESS ENTER, SPACE, ESC, OR CLICK TO CLOSE]', {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        fontStyle: 'bold',
        color: PALETTE.crtBrightGreen,
      })
      .setOrigin(0.5);

    dimmer.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      this.setHowToPlayVisible(false);
    });

    this.howToPlayContainer = this.add
      .container(0, 0, [dimmer, outer, bezel, title, body, dismiss])
      .setDepth(50)
      .setVisible(false);
  }

  private setHowToPlayVisible(visible: boolean): void {
    this.isHowToPlayOpen = visible;
    this.howToPlayContainer?.setVisible(visible);
  }

  private moveSelection(delta: number): void {
    this.selectedRow = (this.selectedRow + delta + MENU_ROW_COUNT) % MENU_ROW_COUNT;
    this.refreshMenuVisuals();
  }

  private cycleSelectedLevel(delta: number): void {
    if (this.maxSelectableLevel <= 1) {
      this.selectedLevel = 1;
      this.refreshMenuVisuals();
      return;
    }
    const zeroBased = this.selectedLevel - 1;
    const nextZeroBased = (zeroBased + delta + this.maxSelectableLevel) % this.maxSelectableLevel;
    this.selectedLevel = nextZeroBased + 1;
    this.refreshMenuVisuals();
  }

  private refreshMenuVisuals(): void {
    const deptName = getLevelBlueprint(this.selectedLevel).department.toUpperCase();
    const levelLabel =
      this.maxSelectableLevel > 1
        ? `LEVEL SELECT: < LVL ${this.selectedLevel}: ${deptName} >`
        : `LEVEL SELECT: LVL ${this.selectedLevel}: ${deptName}`;

    const labels = ['START RUN', levelLabel, 'HOW TO PLAY'];

    for (let i = 0; i < this.menuRows.length; i += 1) {
      const row = this.menuRows[i];
      if (!row) {
        continue;
      }
      const isSelected = i === this.selectedRow;
      row.bg.setFillStyle(toColorNumber(isSelected ? PALETTE.deepNavy : PALETTE.voidBlack), 0.96);
      row.border.setStrokeStyle(
        isSelected ? 3 : 2,
        toColorNumber(isSelected ? PALETTE.amberGold : PALETTE.rackHighlight),
        1,
      );
      const prefix = isSelected ? '> ' : '  ';
      const suffix = isSelected ? ' <' : '  ';
      row.text.setText(i === 1 ? (labels[i] ?? '') : `${prefix}${labels[i] ?? ''}${suffix}`);
      row.text.setColor(isSelected ? PALETTE.flameGold : PALETTE.paperWhite);
      if (i === 1) {
        row.text.setFontSize(14);
      }
    }

    const showArrows = this.maxSelectableLevel > 1;
    this.levelPrevBtn?.setVisible(showArrows);
    this.levelNextBtn?.setVisible(showArrows);
  }

  private handleConfirm(): void {
    if (this.isHowToPlayOpen) {
      this.setHowToPlayVisible(false);
      return;
    }

    if (this.selectedRow === 0 || this.selectedRow === 1) {
      this.startWarehouseRun();
      return;
    }

    if (this.selectedRow === 2) {
      this.setHowToPlayVisible(true);
    }
  }

  private startWarehouseRun(): void {
    if (this.startedWarehouse) {
      return;
    }
    this.startedWarehouse = true;
    void this.audioBridge?.unlock();
    store.startRun(this.selectedLevel, this.flags.seed ?? 41);
    this.scene.start(SCENE_KEYS.WAREHOUSE);
  }

  private setAudioUnlockedVisual(): void {
    this.audioStatusText?.setText('AUDIO UNLOCKED');
    this.audioStatusText?.setColor(PALETTE.crtBrightGreen);
    this.audioBadgeBg?.setStrokeStyle(2, toColorNumber(PALETTE.crtGreen), 1);
  }

  private bindInputs(): void {
    const keyboard = this.input.keyboard;
    if (keyboard) {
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

      this.prevUpDown = this.upKey.isDown || this.wKey.isDown;
      this.prevDownDown = this.downKey.isDown || this.sKey.isDown;
      this.prevLeftDown = this.leftKey.isDown || this.aKey.isDown;
      this.prevRightDown = this.rightKey.isDown || this.dKey.isDown;
      this.prevEnterDown = this.enterKey.isDown;
      this.prevSpaceDown = this.spaceKey.isDown;
      this.prevEscDown = this.escKey.isDown;

      keyboard.on('keydown', this.onAnyKeyUnlock);
      this.upKey.on('down', this.onUpDown);
      this.wKey.on('down', this.onUpDown);
      this.downKey.on('down', this.onDownDown);
      this.sKey.on('down', this.onDownDown);
      this.leftKey.on('down', this.onLeftDown);
      this.aKey.on('down', this.onLeftDown);
      this.rightKey.on('down', this.onRightDown);
      this.dKey.on('down', this.onRightDown);
      this.enterKey.on('down', this.onEnterOrSpaceDown);
      this.spaceKey.on('down', this.onEnterOrSpaceDown);
      this.escKey.on('down', this.onEscDown);
    }

    this.input.on('pointerdown', this.onAnyKeyUnlock);
  }

  private teardownScene(): void {
    const keyboard = this.input?.keyboard ?? null;
    keyboard?.off('keydown', this.onAnyKeyUnlock);

    this.upKey?.off('down', this.onUpDown);
    this.wKey?.off('down', this.onUpDown);
    this.downKey?.off('down', this.onDownDown);
    this.sKey?.off('down', this.onDownDown);
    this.leftKey?.off('down', this.onLeftDown);
    this.aKey?.off('down', this.onLeftDown);
    this.rightKey?.off('down', this.onRightDown);
    this.dKey?.off('down', this.onRightDown);
    this.enterKey?.off('down', this.onEnterOrSpaceDown);
    this.spaceKey?.off('down', this.onEnterOrSpaceDown);
    this.escKey?.off('down', this.onEscDown);

    this.input.off('pointerdown', this.onAnyKeyUnlock);

    this.unsubscribeAudio?.();
    this.unsubscribeAudio = null;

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

    this.audioStatusText = null;
    this.audioBadgeBg = null;
    this.levelPrevBtn = null;
    this.levelNextBtn = null;
    this.howToPlayContainer = null;
    this.menuRows.length = 0;
  }
}
