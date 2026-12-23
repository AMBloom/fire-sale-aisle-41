import Phaser from 'phaser';
import type { AudioBridge } from '../../app/audioBridge.ts';
import { readFlags, type AppFlags } from '../../app/flags.ts';
import { eventBus } from '../../state/eventBus.ts';
import { store } from '../../state/store.ts';
import { ANIM_KEYS, SPRITE_KEYS } from '../art/assetKeys.ts';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import { BOOT_TEXTURES } from '../art/textureFactory.ts';
import { ensureTitleLogoTexture } from '../art/titleLogo.ts';
import { GAME_HEIGHT, GAME_WIDTH } from '../viewport.ts';
import { FINAL_LEVEL, getLevelBlueprint } from '../world/LevelBlueprints.ts';
import { wrap } from '../../util/math.ts';
import { SCENE_KEYS } from './keys.ts';
import { describeMenuRow, type MenuDebug } from './menuDebug.ts';
import { bindMenuKeys, MENU_ARROWS, type MenuKeys } from '../input/menuKeys.ts';

const TITLE_KEYS = {
  ...MENU_ARROWS,
  enter: [Phaser.Input.Keyboard.KeyCodes.ENTER],
  space: [Phaser.Input.Keyboard.KeyCodes.SPACE],
  esc: [Phaser.Input.Keyboard.KeyCodes.ESC],
} as const;

const MONO_FONT = '"Courier New", Courier, monospace';

interface MenuRowWidgets {
  readonly bg: Phaser.GameObjects.Rectangle;
  readonly border: Phaser.GameObjects.Rectangle;
  readonly text: Phaser.GameObjects.Text;
  readonly prevArrow: Phaser.GameObjects.Text | null;
  readonly nextArrow: Phaser.GameObjects.Text | null;
}

/** One title-menu row: what it says and what Enter and left/right do on it. */
interface TitleRow {
  readonly id: 'start' | 'level' | 'howto';
  /** Has its own clickable < > arrows (shown when more than one level is open) and no "> <" brackets. */
  readonly stepper: boolean;
  readonly fontSize?: number;
  label(): string;
  activate(): void;
  adjust?(delta: number): void;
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
  private spotlightSprite: Phaser.GameObjects.Sprite | null = null;
  private isSpinningBrandon = false;
  private readonly spinTimers: Phaser.Time.TimerEvent[] = [];
  private howToPlayContainer: Phaser.GameObjects.Container | null = null;
  private howToPlayBezel: Phaser.GameObjects.Rectangle | null = null;
  private howToPlayBody: Phaser.GameObjects.Text | null = null;
  private howToPlayDismiss: Phaser.GameObjects.Text | null = null;
  private readonly menuRows: MenuRowWidgets[] = [];
  private readonly menu: readonly TitleRow[] = [
    { id: 'start', stepper: false, label: () => 'START RUN', activate: () => this.startWarehouseRun() },
    {
      id: 'level',
      stepper: true,
      fontSize: 14,
      label: () => {
        const deptName = getLevelBlueprint(this.selectedLevel).department.toUpperCase();
        return this.maxSelectableLevel > 1
          ? `LEVEL SELECT: < LVL ${this.selectedLevel}: ${deptName} >`
          : `LEVEL SELECT: LVL ${this.selectedLevel}: ${deptName}`;
      },
      activate: () => this.startWarehouseRun(),
      adjust: (delta) => this.cycleSelectedLevel(delta),
    },
    {
      id: 'howto',
      stepper: false,
      label: () => 'HOW TO PLAY',
      activate: () => this.setHowToPlayVisible(true),
    },
  ];

  private unsubscribeAudio: (() => void) | null = null;
  private unsubscribeMute: (() => void) | null = null;

  private readonly onAnyKeyUnlock = (): void => {
    void this.audioBridge?.unlock();
  };

  private menuKeys: MenuKeys | null = null;

  private readonly onMenuPress = (id: keyof typeof TITLE_KEYS): void => {
    void this.audioBridge?.unlock();
    switch (id) {
      case 'up':
      case 'down':
        if (!this.isHowToPlayOpen) {
          this.moveSelection(id === 'up' ? -1 : 1);
        }
        return;
      case 'left':
      case 'right':
        if (!this.isHowToPlayOpen) {
          this.menu[this.selectedRow]?.adjust?.(id === 'left' ? -1 : 1);
        }
        return;
      case 'enter':
      case 'space':
        this.handleConfirm();
        return;
      case 'esc':
        if (this.isHowToPlayOpen) {
          this.setHowToPlayVisible(false);
        }
        return;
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
    this.buildGitHubLink();
    this.buildHowToPlayOverlay();
    this.refreshMenuVisuals();
    this.bindInputs();

    this.unsubscribeAudio = eventBus.on('AUDIO_UNLOCKED', ({ state }) => {
      if (state === 'running' || (this.audioBridge?.isUnlocked() ?? false)) {
        if (!this.startedWarehouse && this.scene.isActive(SCENE_KEYS.TITLE)) {
          this.audioBridge?.director.startTitleGroove(false);
        }
        this.refreshAudioBadge();
      }
    });

    this.unsubscribeMute = eventBus.on('AUDIO_MUTE_CHANGED', () => {
      this.refreshAudioBadge();
    });

    if (this.audioBridge?.isUnlocked()) {
      this.audioBridge.director.startTitleGroove(true);
    }
    this.refreshAudioBadge();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.teardownScene();
    });
  }

  update(): void {
    this.menuKeys?.sync();
  }

  /** Test-only, for the `?test=1` bridge: what each row shows, and whether HOW TO PLAY is open. */
  debugMenu(): MenuDebug & { readonly howToPlayOpen: boolean } {
    return {
      selected: this.selectedRow,
      rows: this.menuRows.map((row) => describeMenuRow(row.text, row.prevArrow, row.nextArrow)),
      howToPlayOpen: this.isHowToPlayOpen,
    };
  }

  /** Test-only, for the `?test=1` bridge: screen-space bounds of the open HOW TO PLAY modal. */
  debugHowToPlayLayout(): {
    readonly box: {
      readonly left: number;
      readonly right: number;
      readonly top: number;
      readonly bottom: number;
    };
    readonly body: {
      readonly left: number;
      readonly right: number;
      readonly top: number;
      readonly bottom: number;
    };
    readonly dismiss: {
      readonly left: number;
      readonly right: number;
      readonly top: number;
      readonly bottom: number;
    };
  } | null {
    if (!this.isHowToPlayOpen || !this.howToPlayBezel || !this.howToPlayBody || !this.howToPlayDismiss) {
      return null;
    }
    const toRect = (b: Phaser.Geom.Rectangle) => ({
      left: b.left,
      right: b.right,
      top: b.top,
      bottom: b.bottom,
    });
    return {
      box: toRect(this.howToPlayBezel.getBounds()),
      body: toRect(this.howToPlayBody.getBounds()),
      dismiss: toRect(this.howToPlayDismiss.getBounds()),
    };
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
    this.spotlightSprite = null;
    this.isSpinningBrandon = false;
    this.spinTimers.length = 0;
    this.howToPlayContainer = null;
    this.howToPlayBezel = null;
    this.howToPlayBody = null;
    this.howToPlayDismiss = null;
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
    frameGfx.fillRect(28, 10, GAME_WIDTH - 56, 124);
    frameGfx.fillStyle(toColorNumber(PALETTE.rackDeep), 0.96);
    frameGfx.fillRect(32, 14, GAME_WIDTH - 64, 116);
    frameGfx.fillStyle(toColorNumber(PALETTE.amberGold), 1);
    frameGfx.fillRect(32, 127, GAME_WIDTH - 64, 3);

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
    beamGfx.fillTriangle(spotX - 24, 134, spotX + 24, 134, spotX - 96, spotY + 72);
    beamGfx.fillTriangle(spotX + 24, 134, spotX + 96, spotY + 72, spotX - 96, spotY + 72);
    beamGfx.fillStyle(toColorNumber(PALETTE.flameCore), 0.14);
    beamGfx.fillTriangle(spotX - 14, 134, spotX + 14, 134, spotX - 56, spotY + 68);
    beamGfx.fillTriangle(spotX + 14, 134, spotX + 56, spotY + 68, spotX - 56, spotY + 68);

    // Floor spotlight ring & cast shadow.
    beamGfx.fillStyle(toColorNumber(PALETTE.amberGold), 0.28);
    beamGfx.fillEllipse(spotX, spotY + 66, 132, 26);
    beamGfx.fillStyle(toColorNumber(PALETTE.outline), 0.78);
    beamGfx.fillEllipse(spotX, spotY + 66, 94, 16);

    if (this.textures.exists(SPRITE_KEYS.brandonSpotlight)) {
      const baseY = 368; // 64x64 at scale 2 with bottom_pad=5 -> feet sit at y=358
      const sprite = this.add
        .sprite(spotX, baseY, SPRITE_KEYS.brandonSpotlight)
        .setOrigin(0.5, 1)
        .setScale(2)
        .setDepth(4)
        .setInteractive({ useHandCursor: true });

      sprite.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        if (this.isHowToPlayOpen || this.isSpinningBrandon) {
          return;
        }
        const bridge = this.audioBridge;
        if (bridge && !bridge.isUnlocked()) {
          void bridge.unlock().then(() => {
            bridge.director.playTitleSpinFlourish();
          });
        } else {
          bridge?.director.playTitleSpinFlourish();
        }
        this.triggerBrandonSpin(baseY);
      });

      this.spotlightSprite = sprite;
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
      .text(spotX, spotY + 114, 'TITLE: ASPIRING CAT FARMER', {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        color: PALETTE.crtMint,
      })
      .setOrigin(0.5)
      .setDepth(5);
  }

  private triggerBrandonSpin(baseY: number): void {
    const sprite = this.spotlightSprite;
    if (!sprite) {
      return;
    }
    this.isSpinningBrandon = true;

    const schedule = (delayMs: number, fn: () => void): void => {
      const timer = this.time.delayedCall(delayMs, () => {
        if (this.spotlightSprite !== sprite) {
          return;
        }
        fn();
      });
      this.spinTimers.push(timer);
    };

    if (this.flags.reducedMotion || !this.textures.exists(SPRITE_KEYS.brandonAtlas)) {
      sprite.setY(baseY - 8);
      schedule(120, () => {
        sprite.setY(baseY);
        this.isSpinningBrandon = false;
        this.spinTimers.length = 0;
      });
      return;
    }

    // Foot-aligned integer Y offsets keeping bottom-most visible pixel locked to feetY = 358:
    // brandon-atlas frames are 48x48 at scale 2 (bottom_pad=1 for down/left/right, 3 for up).
    const spinSteps: ReadonlyArray<{ readonly frame: number; readonly y: number }> = [
      { frame: 0, y: 360 }, // idleDown0
      { frame: 4, y: 360 }, // idleLeft0
      { frame: 2, y: 364 }, // idleUp0
      { frame: 6, y: 360 }, // idleRight0
      { frame: 0, y: 360 }, // idleDown0
    ];

    spinSteps.forEach((step, idx) => {
      schedule(idx * 80, () => {
        sprite.setTexture(SPRITE_KEYS.brandonAtlas, step.frame);
        sprite.setY(step.y);
      });
    });

    const hopAtMs = spinSteps.length * 80;
    schedule(hopAtMs, () => {
      sprite.setTexture(SPRITE_KEYS.brandonSpotlight);
      sprite.setY(baseY - 10);
    });
    schedule(hopAtMs + 100, () => {
      sprite.setY(baseY);
      this.isSpinningBrandon = false;
      this.spinTimers.length = 0;
    });
  }

  private buildMarqueeAndMenu(): void {
    const centerX = Math.round(GAME_WIDTH / 2);

    const logoKey = ensureTitleLogoTexture(this);
    this.add.image(centerX, 60, logoKey).setScale(2).setDepth(4);

    this.add
      .text(centerX, 114, "Brandon's Birthday Bulk Run", {
        fontFamily: MONO_FONT,
        fontSize: '15px',
        fontStyle: 'bold',
        color: PALETTE.crtMint,
      })
      .setOrigin(0.5)
      .setDepth(5);

    // Menu panel on the center-right wing so Spotlight Brandon shines cleanly on the left.
    const panelX = 330;
    const panelY = 160;
    const panelW = 540;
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

    for (let i = 0; i < this.menu.length; i += 1) {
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

      let prevArrow: Phaser.GameObjects.Text | null = null;
      let nextArrow: Phaser.GameObjects.Text | null = null;
      if (this.menu[i]?.stepper) {
        const addArrow = (x: number, glyph: string, delta: number): Phaser.GameObjects.Text => {
          const arrow = this.add
            .text(x, rowCenterY, glyph, {
              fontFamily: MONO_FONT,
              fontSize: '20px',
              fontStyle: 'bold',
              color: PALETTE.amberGold,
            })
            .setOrigin(0.5)
            .setDepth(7)
            .setInteractive({ useHandCursor: true });
          arrow.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
            pointer.event.stopPropagation();
            void this.audioBridge?.unlock();
            if (this.isHowToPlayOpen) {
              return;
            }
            this.selectedRow = i;
            this.menu[i]?.adjust?.(delta);
          });
          return arrow;
        };
        prevArrow = addArrow(rowCenterX - Math.round(rowW / 2) + 22, '<', -1);
        nextArrow = addArrow(rowCenterX + Math.round(rowW / 2) - 22, '>', 1);
      }

      this.menuRows.push({ bg, border, text, prevArrow, nextArrow });
    }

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
    const badgeX = 600;
    const badgeY = 466;
    const badgeW = 540;
    const badgeH = 30;

    const alreadyUnlocked = this.audioBridge?.isUnlocked() ?? false;
    this.audioBadgeBg = this.add
      .rectangle(badgeX, badgeY, badgeW, badgeH, toColorNumber(PALETTE.outline), 0.92)
      .setStrokeStyle(2, toColorNumber(alreadyUnlocked ? PALETTE.crtGreen : PALETTE.amberGold), 1)
      .setInteractive({ useHandCursor: true })
      .setDepth(5);

    this.audioBadgeBg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      const bridge = this.audioBridge;
      if (!bridge?.isUnlocked()) {
        void bridge?.unlock();
        return;
      }
      const controls = bridge.getControlState();
      if (!controls.masterMuted && controls.musicMuted) {
        bridge.setMusicMute(false);
      } else {
        bridge.toggleMasterMute();
      }
    });

    this.audioStatusText = this.add
      .text(
        badgeX,
        badgeY,
        alreadyUnlocked ? 'AUDIO ON // LOBBY GROOVE  [M] MUTE' : 'PRESS ANY KEY TO UNLOCK AUDIO',
        {
          fontFamily: MONO_FONT,
          fontSize: '13px',
          fontStyle: 'bold',
          color: alreadyUnlocked ? PALETTE.crtBrightGreen : PALETTE.amberGold,
        },
      )
      .setOrigin(0.5)
      .setDepth(6);
  }

  private buildGitHubLink(): void {
    const link = this.add
      .text(GAME_WIDTH - 14, GAME_HEIGHT - 44, 'GITHUB // AMBLOOM', {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        color: PALETTE.steelMid,
      })
      .setOrigin(1, 0.5)
      .setDepth(7)
      .setInteractive({ useHandCursor: true });

    link.on('pointerover', () => {
      if (!this.isHowToPlayOpen) {
        link.setColor(PALETTE.crtMint);
      }
    });
    link.on('pointerout', () => {
      link.setColor(PALETTE.steelMid);
    });
    link.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      if (!this.isHowToPlayOpen) {
        window.open('https://github.com/AMBloom/fire-sale-aisle-41', '_blank', 'noopener,noreferrer');
      }
    });
  }

  private buildHowToPlayOverlay(): void {
    const cx = Math.round(GAME_WIDTH / 2);
    const cy = Math.round(GAME_HEIGHT / 2);
    const boxW = 760;
    const boxH = 380;

    const dimmer = this.add
      .rectangle(cx, cy, GAME_WIDTH, GAME_HEIGHT, toColorNumber(PALETTE.voidBlack), 0.82)
      .setInteractive();

    const outer = this.add.rectangle(cx, cy, boxW, boxH, toColorNumber(PALETTE.outline), 1);
    const bezel = this.add
      .rectangle(cx, cy, boxW - 8, boxH - 8, toColorNumber(PALETTE.rackDeep), 1)
      .setStrokeStyle(3, toColorNumber(PALETTE.amberGold), 1);

    const title = this.add
      .text(cx, cy - 154, 'HOW TO SURVIVE AISLE 41', {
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
      'STRAY CATS: Press [SPACE] (PSPSPS) to lure cats (+12% speed/cat).',
      'BULK ITEMS: Scan obscure shopping items on your yellow legal notepad.',
      'FREE SAMPLES: Sample tables & Elders grant wild buffs or questionable nerfs.',
      '',
      'CONTROLS:',
      '  [WASD / ARROWS] Steer Cart      [SHIFT / Z] Cart Drift Boost',
      '  [SPACE / X] Pspsps Cat Call     [E / F] Use Power-Up',
      '  [ESC / P] Pause Game            [M] Mute Audio',
    ].join('\n');

    const body = this.add
      .text(cx - 352, cy - 122, bodyLines, {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        color: PALETTE.paperWhite,
        lineSpacing: 5,
        wordWrap: { width: boxW - 56 },
      })
      .setOrigin(0, 0);

    const dismiss = this.add
      .text(cx, cy + 158, '[PRESS ENTER, SPACE, ESC, OR CLICK TO CLOSE]', {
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

    this.howToPlayBezel = bezel;
    this.howToPlayBody = body;
    this.howToPlayDismiss = dismiss;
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
    this.selectedRow = wrap(this.selectedRow, delta, this.menu.length);
    this.refreshMenuVisuals();
  }

  private cycleSelectedLevel(delta: number): void {
    if (this.maxSelectableLevel <= 1) {
      this.selectedLevel = 1;
      this.refreshMenuVisuals();
      return;
    }
    this.selectedLevel = wrap(this.selectedLevel - 1, delta, this.maxSelectableLevel) + 1;
    this.refreshMenuVisuals();
  }

  private refreshMenuVisuals(): void {
    const showArrows = this.maxSelectableLevel > 1;
    for (let i = 0; i < this.menuRows.length; i += 1) {
      const row = this.menuRows[i];
      const spec = this.menu[i];
      if (!row || !spec) {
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
      row.text.setText(spec.stepper ? spec.label() : `${prefix}${spec.label()}${suffix}`);
      row.text.setColor(isSelected ? PALETTE.flameGold : PALETTE.paperWhite);
      if (spec.fontSize) {
        row.text.setFontSize(spec.fontSize);
      }
      row.prevArrow?.setVisible(showArrows);
      row.nextArrow?.setVisible(showArrows);
    }
  }

  private handleConfirm(): void {
    if (this.isHowToPlayOpen) {
      this.setHowToPlayVisible(false);
      return;
    }
    this.menu[this.selectedRow]?.activate();
  }

  private startWarehouseRun(): void {
    if (this.startedWarehouse) {
      return;
    }
    this.startedWarehouse = true;
    this.audioBridge?.director.stopTitleGroove();
    void this.audioBridge?.unlock();
    store.startRun(this.selectedLevel, this.flags.seed ?? 41);
    this.scene.start(SCENE_KEYS.WAREHOUSE);
  }

  private refreshAudioBadge(): void {
    const unlocked = this.audioBridge?.isUnlocked() ?? false;
    if (!unlocked) {
      this.audioStatusText?.setText('PRESS ANY KEY TO UNLOCK AUDIO');
      this.audioStatusText?.setColor(PALETTE.amberGold);
      this.audioBadgeBg?.setStrokeStyle(2, toColorNumber(PALETTE.amberGold), 1);
      return;
    }
    const controls = this.audioBridge?.getControlState();
    const muted = Boolean(controls?.masterMuted || controls?.musicMuted);
    if (muted) {
      this.audioStatusText?.setText('AUDIO MUTED  [M] UNMUTE');
      this.audioStatusText?.setColor(PALETTE.amberGold);
      this.audioBadgeBg?.setStrokeStyle(2, toColorNumber(PALETTE.amberGold), 1);
      return;
    }
    this.audioStatusText?.setText('AUDIO ON // LOBBY GROOVE  [M] MUTE');
    this.audioStatusText?.setColor(PALETTE.crtBrightGreen);
    this.audioBadgeBg?.setStrokeStyle(2, toColorNumber(PALETTE.crtGreen), 1);
  }

  private bindInputs(): void {
    const keyboard = this.input.keyboard;
    if (keyboard) {
      keyboard.on('keydown', this.onAnyKeyUnlock);
      this.menuKeys = bindMenuKeys(keyboard, TITLE_KEYS, this.onMenuPress);
    }

    this.input.on('pointerdown', this.onAnyKeyUnlock);
  }

  private teardownScene(): void {
    const keyboard = this.input?.keyboard ?? null;
    keyboard?.off('keydown', this.onAnyKeyUnlock);
    this.menuKeys?.destroy();
    this.menuKeys = null;

    this.input.off('pointerdown', this.onAnyKeyUnlock);

    this.unsubscribeAudio?.();
    this.unsubscribeAudio = null;
    this.unsubscribeMute?.();
    this.unsubscribeMute = null;

    for (const timer of this.spinTimers) {
      timer.remove(false);
    }
    this.spinTimers.length = 0;
    this.isSpinningBrandon = false;
    this.spotlightSprite = null;

    this.audioStatusText = null;
    this.audioBadgeBg = null;
    this.howToPlayContainer = null;
    this.howToPlayBezel = null;
    this.howToPlayBody = null;
    this.howToPlayDismiss = null;
    this.menuRows.length = 0;
  }
}
