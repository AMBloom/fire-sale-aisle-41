import Phaser from 'phaser';
import type { AudioBridge } from '../../app/audioBridge.ts';
import { readFlags, type AppFlags } from '../../app/flags.ts';
import { eventBus } from '../../state/eventBus.ts';
import { store, type ActiveSampleModifier } from '../../state/store.ts';
import { SPRITE_KEYS } from '../art/assetKeys.ts';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import type { HudShoppingTargetView, MinimapSnapshot } from '../data/types.ts';
import { POWER_UPS, type PowerUpId } from '../data/powerUps.ts';
import { drawPowerUpIcon } from '../entities/PowerUpPickup.ts';
import { FIRE_CODE, TILE_CODE, type PlayerActionSnapshot } from '../world/types.ts';
import {
  AUDIO_PILL_DEBUG_Y,
  AUDIO_PILL_H,
  AUDIO_PILL_W,
  AUDIO_PILL_X,
  AUDIO_PILL_Y,
  COOLDOWN_H,
  COOLDOWN_W,
  COOLDOWN_X,
  COOLDOWN_Y,
  MEMBER_H,
  MEMBER_W,
  MEMBER_X,
  MEMBER_Y,
  MINIMAP_PANEL_H,
  MINIMAP_PANEL_W,
  MINIMAP_PANEL_X,
  MINIMAP_PANEL_Y,
  NOTEPAD_CX,
  NOTEPAD_H,
  NOTEPAD_ROW_H,
  NOTEPAD_ROWS,
  NOTEPAD_W,
  NOTEPAD_X,
  NOTEPAD_Y,
  PAUSE_BUTTON_GAP,
  PAUSE_BUTTON_H,
} from './hudLayout.ts';
import { SCENE_KEYS } from './keys.ts';

const MONO_FONT = '"Courier New", Courier, monospace';

const PANEL_ALPHA = 0.9;
const STRIKE_DURATION_SEC = 0.3;
const MINIMAP_PULSE_INTERVAL_SEC = 0.2;
const SAMPLE_PILL_UPDATE_INTERVAL_SEC = 0.1;
const MAX_SAMPLE_PILLS = 6;

// Region 1 extras: compact Slot 3 power-up icon inside the existing MEMBER_W × MEMBER_H bounds
const POWERUP_SLOT_W = 34;
const POWERUP_SLOT_H = 30;
const POWERUP_SLOT_X = MEMBER_X + MEMBER_W - 42;
const POWERUP_SLOT_Y = MEMBER_Y + 36;
const POWERUP_SLOT_ICON_CX = POWERUP_SLOT_X + Math.floor(POWERUP_SLOT_W / 2);
const POWERUP_SLOT_ICON_CY = POWERUP_SLOT_Y + Math.floor(POWERUP_SLOT_H / 2) + 1;
const POWERUP_SLOT_FLASH_SEC = 0.18;

const POWERUP_ACCENT_HEX: Readonly<Record<PowerUpId, string>> = {
  rotisserie_decoy: PALETTE.amberGold,
  mini_foam_spritz: PALETTE.crtMint,
  palette_invert: PALETTE.paperWhite,
};

// Region 2 extras: Active Sample Pills under the notepad
const SAMPLE_AREA_MIN_X = 294;
const SAMPLE_AREA_MAX_X = 758;
const SAMPLE_PILLS_Y = NOTEPAD_Y + NOTEPAD_H + 6;
const SAMPLE_PILL_W = 144;
const SAMPLE_PILL_H = 24;
const SAMPLE_PILL_GAP = 8;

// Region 3 extras: minimap viewport inside its panel
const MINIMAP_VIEW_X = 770;
const MINIMAP_VIEW_Y = 28;
const MINIMAP_VIEW_W = 176;
const MINIMAP_VIEW_H = 132;

// Region 4 extras: cooldown bars inside their panel
const COOLDOWN_BAR_X = 112;
const COOLDOWN_BAR_W = 124;
const COOLDOWN_BAR_H = 10;

const DEFAULT_DEPARTMENTS: Readonly<Record<number, string>> = {
  1: 'Produce & Entry',
  2: 'Bakery & Rotisserie',
  3: 'Tech & TV Wall',
  4: 'Apparel & Home',
  5: 'Pet Supplies & Paper',
  6: 'Butcher & Cold Storage',
  7: 'Aisle 41 — Full Complex Meltdown',
};

const DEFAULT_ACTION_SNAPSHOT: PlayerActionSnapshot = {
  driftCooldownRemaining: 0,
  driftCooldownTotal: 1,
  isDrifting: false,
  pspspsCooldownRemaining: 0,
  pspspsCooldownTotal: 1,
  slotTool: null,
  slotCooldownRemaining: 0,
  slotCooldownTotal: 1,
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) {
    return text;
  }
  return `${text.slice(0, Math.max(1, maxChars - 1))}…`;
}

function formatFallbackItemLabel(itemId: string): string {
  return itemId.replace(/[_-]+/g, ' ').toUpperCase();
}

function drawPanelFrame(
  gfx: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  bezelHex: string = PALETTE.rackHighlight,
  fillHex: string = PALETTE.rackDeep,
  fillAlpha: number = PANEL_ALPHA,
): void {
  gfx.fillStyle(toColorNumber(PALETTE.outline), fillAlpha);
  gfx.fillRect(x, y, w, h);
  gfx.fillStyle(toColorNumber(bezelHex), fillAlpha);
  gfx.fillRect(x + 2, y + 2, w - 4, h - 4);
  gfx.fillStyle(toColorNumber(fillHex), fillAlpha);
  gfx.fillRect(x + 4, y + 4, w - 8, h - 8);
}

/**
 * Fixed 960x540 retro HUD overlay: member badge, yellow legal shopping notepad,
 * active free sample pills, store directory minimap, and Drift/Pspsps cooldown bars.
 */
export class HudScene extends Phaser.Scene {
  private flags: AppFlags = readFlags('');
  private audioBridge: AudioBridge | undefined;
  private departmentName = DEFAULT_DEPARTMENTS[1] ?? 'Produce & Entry';
  private latestSnapshot: MinimapSnapshot | null = null;
  private latestActionSnapshot: PlayerActionSnapshot = DEFAULT_ACTION_SNAPSHOT;

  private elapsedSec = 0;
  private minimapPulseAccumSec = 0;
  private samplePillThrottleAccumSec = 0;
  private lastLevelDeptLabel = '';
  private lastScore = -1;
  private lastDrawnCats = -1;
  private lastDrawnSlotTool: PowerUpId | null | undefined = undefined;
  private lastDrawnSlotReady = false;
  private slotFlashRemainingSec = 0;

  // Cached static minimap geometry
  private cachedStaticTiles: Uint8Array | null = null;
  private cachedStaticCols = -1;
  private cachedStaticRows = -1;

  private readonly strikeProgressById = new Map<string, number>();

  // Top-Left Member Panel objects
  private levelDeptText: Phaser.GameObjects.Text | null = null;
  private scoreText: Phaser.GameObjects.Text | null = null;
  private catIconsGfx: Phaser.GameObjects.Graphics | null = null;
  private powerUpSlotFrameGfx: Phaser.GameObjects.Graphics | null = null;
  private powerUpSlotIconGfx: Phaser.GameObjects.Graphics | null = null;
  private powerUpSlotBadgeText: Phaser.GameObjects.Text | null = null;

  // Top-Center Notepad & Sample Pills objects
  private notepadStrikeGfx: Phaser.GameObjects.Graphics | null = null;
  private readonly notepadLineTexts: Phaser.GameObjects.Text[] = [];
  private notepadEmptyText: Phaser.GameObjects.Text | null = null;
  private samplePillsGfx: Phaser.GameObjects.Graphics | null = null;
  private readonly samplePillTexts: Phaser.GameObjects.Text[] = [];

  // Top-Right Minimap objects (static walls/shelves vs dynamic entities/fire)
  private minimapStaticGfx: Phaser.GameObjects.Graphics | null = null;
  private minimapDynamicGfx: Phaser.GameObjects.Graphics | null = null;

  // Bottom-Left Cooldown objects
  private cooldownFrameGfx: Phaser.GameObjects.Graphics | null = null;
  private cooldownBarsGfx: Phaser.GameObjects.Graphics | null = null;
  private driftLabelText: Phaser.GameObjects.Text | null = null;
  private pspspsLabelText: Phaser.GameObjects.Text | null = null;
  private slotLabelText: Phaser.GameObjects.Text | null = null;

  // Bottom-Right Audio Control Pill objects
  private audioPillContainer: Phaser.GameObjects.Container | null = null;
  private audioMasterText: Phaser.GameObjects.Text | null = null;
  private audioMusicText: Phaser.GameObjects.Text | null = null;
  private audioSfxText: Phaser.GameObjects.Text | null = null;
  private pauseBtnContainer: Phaser.GameObjects.Container | null = null;

  // Subscriptions
  private unsubStore: (() => void) | null = null;
  private unsubMinimap: (() => void) | null = null;
  private unsubShopping: (() => void) | null = null;
  private unsubLevelStart: (() => void) | null = null;
  private unsubAudioMute: (() => void) | null = null;

  constructor() {
    super({ key: SCENE_KEYS.HUD });
  }

  create(): void {
    this.flags = (this.registry.get('appFlags') as AppFlags | undefined) ?? readFlags();
    this.audioBridge = this.registry.get('audioBridge') as AudioBridge | undefined;
    this.elapsedSec = 0;
    this.minimapPulseAccumSec = 0;
    this.samplePillThrottleAccumSec = 0;
    this.lastLevelDeptLabel = '';
    this.lastScore = -1;
    this.lastDrawnCats = -1;
    this.lastDrawnSlotTool = undefined;
    this.lastDrawnSlotReady = false;
    this.slotFlashRemainingSec = 0;
    this.cachedStaticTiles = null;
    this.cachedStaticCols = -1;
    this.cachedStaticRows = -1;
    this.latestSnapshot = null;
    this.latestActionSnapshot = DEFAULT_ACTION_SNAPSHOT;
    this.strikeProgressById.clear();

    const currentLevel = store.levelIndex;
    this.departmentName = DEFAULT_DEPARTMENTS[currentLevel] ?? `Sector ${currentLevel}`;

    this.buildMemberPanel();
    this.buildNotepadAndSamples();
    this.buildMinimapPanel();
    this.buildPauseButton();
    this.buildCooldownPanel();
    this.buildAudioPill();

    this.bindSubscriptions();
    this.syncFromStore();
    this.syncAudioPillVisual();
    this.redrawCooldownBars(this.latestActionSnapshot);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.teardownScene();
    });
  }

  update(_time: number, delta: number): void {
    const dtSec = Math.min(0.1, Math.max(0, delta / 1000));
    this.elapsedSec += dtSec;

    // Advance notepad strikethrough animations.
    let strikeDirty = false;
    for (const [itemId, progress] of this.strikeProgressById.entries()) {
      if (progress < 1) {
        const next = this.flags.reducedMotion ? 1 : Math.min(1, progress + dtSec / STRIKE_DURATION_SEC);
        this.strikeProgressById.set(itemId, next);
        strikeDirty = true;
      }
    }
    if (strikeDirty) {
      this.redrawNotepadStrikethroughs(this.resolveShoppingTargets());
    }

    // Throttle active sample pill countdown redraws to ~10 Hz while modifiers are active.
    const activeModifiers = store.activeSampleModifiers;
    if (activeModifiers.length > 0) {
      this.samplePillThrottleAccumSec += dtSec;
      if (this.samplePillThrottleAccumSec >= SAMPLE_PILL_UPDATE_INTERVAL_SEC) {
        this.samplePillThrottleAccumSec = 0;
        this.redrawSamplePills(activeModifiers);
      }
    } else {
      this.samplePillThrottleAccumSec = 0;
    }

    // Pulse minimap flames & cake beacon smoothly when motion is enabled.
    if (this.latestSnapshot && !this.flags.reducedMotion) {
      this.minimapPulseAccumSec += dtSec;
      if (this.minimapPulseAccumSec >= MINIMAP_PULSE_INTERVAL_SEC) {
        this.minimapPulseAccumSec = 0;
        this.redrawMinimapDynamic(this.latestSnapshot);
      }
    }

    // Clear the brief bright border flash after equipping or completing cooldown on Slot 3.
    if (this.slotFlashRemainingSec > 0) {
      this.slotFlashRemainingSec = Math.max(0, this.slotFlashRemainingSec - dtSec);
      if (this.slotFlashRemainingSec === 0) {
        this.redrawPowerUpSlot(this.lastDrawnSlotTool ?? null, this.lastDrawnSlotReady);
      }
    }
  }

  private buildMemberPanel(): void {
    const gfx = this.add.graphics().setDepth(50);
    drawPanelFrame(gfx, MEMBER_X, MEMBER_Y, MEMBER_W, MEMBER_H);

    // Portrait inset (48x48 texture at integer scale 1).
    const frameX = MEMBER_X + 8;
    const frameY = MEMBER_Y + 11;
    gfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    gfx.fillRect(frameX, frameY, 50, 50);
    gfx.fillStyle(toColorNumber(PALETTE.voidBlack), 1);
    gfx.fillRect(frameX + 1, frameY + 1, 48, 48);

    if (this.textures.exists(SPRITE_KEYS.portraitBrandon)) {
      this.add
        .image(frameX + 25, frameY + 25, SPRITE_KEYS.portraitBrandon)
        .setScale(1)
        .setDepth(51);
    }

    const textX = MEMBER_X + 66;
    this.levelDeptText = this.add
      .text(textX, MEMBER_Y + 10, '', {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        fontStyle: 'bold',
        color: PALETTE.flameGold,
      })
      .setOrigin(0, 0)
      .setDepth(51);

    this.scoreText = this.add
      .text(textX, MEMBER_Y + 26, 'SCORE: 0', {
        fontFamily: MONO_FONT,
        fontSize: '12px',
        fontStyle: 'bold',
        color: PALETTE.paperWhite,
      })
      .setOrigin(0, 0)
      .setDepth(51);

    this.catIconsGfx = this.add.graphics().setDepth(51);

    this.powerUpSlotFrameGfx = this.add.graphics().setDepth(51);
    this.powerUpSlotIconGfx = this.add.graphics().setDepth(52);
    this.powerUpSlotBadgeText = this.add
      .text(
        POWERUP_SLOT_X + Math.floor(POWERUP_SLOT_W / 2),
        POWERUP_SLOT_Y + Math.floor(POWERUP_SLOT_H / 2),
        'E',
        {
          fontFamily: MONO_FONT,
          fontSize: '11px',
          fontStyle: 'bold',
          color: PALETTE.steelMid,
        },
      )
      .setOrigin(0.5, 0.5)
      .setDepth(53);
  }

  private buildNotepadAndSamples(): void {
    const padGfx = this.add.graphics().setDepth(50);

    // Yellow legal notepad card centered at x=492.
    padGfx.fillStyle(toColorNumber(PALETTE.outline), 0.94);
    padGfx.fillRect(NOTEPAD_X, NOTEPAD_Y, NOTEPAD_W, NOTEPAD_H);
    padGfx.fillStyle(toColorNumber(PALETTE.flameGold), 0.96);
    padGfx.fillRect(NOTEPAD_X + 2, NOTEPAD_Y + 2, NOTEPAD_W - 4, NOTEPAD_H - 4);
    padGfx.fillStyle(toColorNumber(PALETTE.flameCore), 0.96);
    padGfx.fillRect(NOTEPAD_X + 4, NOTEPAD_Y + 8, NOTEPAD_W - 8, NOTEPAD_H - 12);

    // Legal pad top header strip + ruled lines + margin rule.
    padGfx.fillStyle(toColorNumber(PALETTE.flameCrimson), 0.92);
    padGfx.fillRect(NOTEPAD_X + 4, NOTEPAD_Y + 4, NOTEPAD_W - 8, 5);
    padGfx.fillStyle(toColorNumber(PALETTE.hazardRed), 0.45);
    padGfx.fillRect(NOTEPAD_X + 18, NOTEPAD_Y + 9, 1, NOTEPAD_H - 13);
    padGfx.fillStyle(toColorNumber(PALETTE.cardboardWarm), 0.5);
    for (let i = 0; i < NOTEPAD_ROWS; i += 1) {
      padGfx.fillRect(NOTEPAD_X + 6, NOTEPAD_Y + 29 + i * 16, NOTEPAD_W - 12, 1);
    }

    for (let i = 0; i < NOTEPAD_ROWS; i += 1) {
      const lineText = this.add
        .text(NOTEPAD_X + 24, NOTEPAD_Y + 14 + i * NOTEPAD_ROW_H, '', {
          fontFamily: MONO_FONT,
          fontSize: '11px',
          fontStyle: 'bold',
          color: PALETTE.outline,
        })
        .setOrigin(0, 0)
        .setDepth(51);
      this.notepadLineTexts.push(lineText);
    }

    this.notepadEmptyText = this.add
      .text(NOTEPAD_CX, NOTEPAD_Y + Math.round((NOTEPAD_H + 6) / 2), 'SHOPPING LIST CLEAR', {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        fontStyle: 'bold',
        color: PALETTE.concreteShadow,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(51)
      .setVisible(false);

    this.notepadStrikeGfx = this.add.graphics().setDepth(52);
    this.samplePillsGfx = this.add.graphics().setDepth(50);

    for (let i = 0; i < MAX_SAMPLE_PILLS; i += 1) {
      const pillText = this.add
        .text(0, 0, '', {
          fontFamily: MONO_FONT,
          fontSize: '10px',
          fontStyle: 'bold',
          color: PALETTE.paperWhite,
        })
        .setOrigin(0, 0)
        .setDepth(51)
        .setVisible(false);
      this.samplePillTexts.push(pillText);
    }
  }

  private buildMinimapPanel(): void {
    const frameGfx = this.add.graphics().setDepth(50);
    drawPanelFrame(frameGfx, MINIMAP_PANEL_X, MINIMAP_PANEL_Y, MINIMAP_PANEL_W, MINIMAP_PANEL_H);

    // Viewport backing box (176x132 at x=770, y=28).
    frameGfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    frameGfx.fillRect(MINIMAP_VIEW_X - 1, MINIMAP_VIEW_Y - 1, MINIMAP_VIEW_W + 2, MINIMAP_VIEW_H + 2);
    frameGfx.fillStyle(toColorNumber(PALETTE.voidBlack), 1);
    frameGfx.fillRect(MINIMAP_VIEW_X, MINIMAP_VIEW_Y, MINIMAP_VIEW_W, MINIMAP_VIEW_H);

    this.add
      .text(Math.round(MINIMAP_PANEL_X + MINIMAP_PANEL_W / 2), MINIMAP_PANEL_Y + 10, 'AISLE DIRECTORY', {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        fontStyle: 'bold',
        color: PALETTE.crtMint,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(51);

    this.minimapStaticGfx = this.add.graphics().setDepth(51);
    this.minimapDynamicGfx = this.add.graphics().setDepth(52);
  }

  private buildPauseButton(): void {
    const btnX = MINIMAP_PANEL_X;
    const btnY = MINIMAP_PANEL_Y + MINIMAP_PANEL_H + PAUSE_BUTTON_GAP;
    const btnW = MINIMAP_PANEL_W;
    const btnH = PAUSE_BUTTON_H;

    const container = this.add.container(btnX, btnY).setDepth(52);
    const frameGfx = this.add.graphics();
    drawPanelFrame(frameGfx, 0, 0, btnW, btnH);

    const hitArea = this.add
      .rectangle(2, 2, btnW - 4, btnH - 4, toColorNumber(PALETTE.voidBlack), 0.01)
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true });

    const label = this.add
      .text(Math.round(btnW / 2), Math.round(btnH / 2), '[ESC] PAUSE MENU', {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        fontStyle: 'bold',
        color: PALETTE.flameGold,
      })
      .setOrigin(0.5);

    hitArea.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event.stopPropagation();
      if (store.isPaused || store.isDialoguePaused) {
        return;
      }
      eventBus.emit('PAUSE_REQUEST', { source: 'hud' });
    });

    container.add([frameGfx, hitArea, label]);
    this.pauseBtnContainer = container;
  }

  private buildCooldownPanel(): void {
    const frameGfx = this.add.graphics().setDepth(50);
    drawPanelFrame(frameGfx, COOLDOWN_X, COOLDOWN_Y, COOLDOWN_W, COOLDOWN_H);
    this.cooldownFrameGfx = frameGfx;

    this.driftLabelText = this.add
      .text(COOLDOWN_X + 10, COOLDOWN_Y + 9, 'SHIFT: DRIFT', {
        fontFamily: MONO_FONT,
        fontSize: '10px',
        fontStyle: 'bold',
        color: PALETTE.flameGold,
      })
      .setOrigin(0, 0)
      .setDepth(51);

    this.pspspsLabelText = this.add
      .text(COOLDOWN_X + 10, COOLDOWN_Y + 27, 'SPACE: PSPSPS', {
        fontFamily: MONO_FONT,
        fontSize: '10px',
        fontStyle: 'bold',
        color: PALETTE.crtMint,
      })
      .setOrigin(0, 0)
      .setDepth(51);

    this.slotLabelText = this.add
      .text(COOLDOWN_X + 10, COOLDOWN_Y + 45, 'E: --', {
        fontFamily: MONO_FONT,
        fontSize: '10px',
        fontStyle: 'bold',
        color: PALETTE.steelMid,
      })
      .setOrigin(0, 0)
      .setDepth(51);

    this.cooldownBarsGfx = this.add.graphics().setDepth(51);
  }

  private buildAudioPill(): void {
    const pillY = this.flags.debug ? AUDIO_PILL_DEBUG_Y : AUDIO_PILL_Y;
    const container = this.add.container(AUDIO_PILL_X, pillY).setDepth(52);

    const frameGfx = this.add.graphics();
    drawPanelFrame(frameGfx, 0, 0, AUDIO_PILL_W, AUDIO_PILL_H);
    container.add(frameGfx);

    const makeToggleButton = (
      x: number,
      w: number,
      initialLabel: string,
      onClick: () => void,
    ): Phaser.GameObjects.Text => {
      const btnBg = this.add
        .rectangle(x, 6, w, 22, toColorNumber(PALETTE.voidBlack), 0.92)
        .setOrigin(0, 0)
        .setStrokeStyle(1, toColorNumber(PALETTE.rackHighlight), 1)
        .setInteractive({ useHandCursor: true });

      btnBg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        void this.audioBridge?.unlock();
        onClick();
      });

      const label = this.add
        .text(Math.round(x + w / 2), 17, initialLabel, {
          fontFamily: MONO_FONT,
          fontSize: '10px',
          fontStyle: 'bold',
          color: PALETTE.crtBrightGreen,
        })
        .setOrigin(0.5);

      container.add([btnBg, label]);
      return label;
    };

    this.audioMasterText = makeToggleButton(6, 128, '[M] AUDIO: ON', () => {
      this.audioBridge?.toggleMasterMute();
    });
    this.audioMusicText = makeToggleButton(138, 38, 'MUS', () => {
      if (!this.audioBridge) {
        return;
      }
      const control = this.audioBridge.getControlState();
      this.audioBridge.setMusicMute(!control.musicMuted);
    });
    this.audioSfxText = makeToggleButton(180, 38, 'SFX', () => {
      if (!this.audioBridge) {
        return;
      }
      const control = this.audioBridge.getControlState();
      this.audioBridge.setSfxMute(!control.sfxMuted);
    });

    this.audioPillContainer = container;
  }

  private bindSubscriptions(): void {
    this.unsubStore = store.subscribe(() => {
      this.syncFromStore();
    });

    this.unsubMinimap = eventBus.on('HUD_MINIMAP_SYNC', (snapshot) => {
      this.latestSnapshot = snapshot;
      if (snapshot.department && snapshot.department.trim().length > 0) {
        this.departmentName = snapshot.department.trim();
        this.updateLevelDeptLabel();
      }
      if (snapshot.actionSnapshot) {
        this.latestActionSnapshot = snapshot.actionSnapshot;
        this.redrawCooldownBars(snapshot.actionSnapshot);
      }
      if (snapshot.shoppingTargets) {
        this.refreshShoppingNotepad();
      }
      this.redrawMinimap(snapshot);
    });

    this.unsubShopping = eventBus.on('SHOPPING_ITEM_COLLECTED', ({ itemId }) => {
      if (!this.strikeProgressById.has(itemId)) {
        this.strikeProgressById.set(itemId, this.flags.reducedMotion ? 1 : 0);
      }
      this.refreshShoppingNotepad();
    });

    this.unsubLevelStart = eventBus.on('LEVEL_START', ({ level, department }) => {
      this.departmentName =
        department.trim().length > 0 ? department.trim() : (DEFAULT_DEPARTMENTS[level] ?? `Sector ${level}`);
      this.strikeProgressById.clear();
      this.latestActionSnapshot = DEFAULT_ACTION_SNAPSHOT;
      this.lastDrawnSlotTool = undefined;
      this.lastDrawnSlotReady = false;
      this.slotFlashRemainingSec = 0;
      this.redrawCooldownBars(DEFAULT_ACTION_SNAPSHOT);
      this.resetStaticMinimapCache();
      this.syncFromStore();
    });

    this.unsubAudioMute = eventBus.on('AUDIO_MUTE_CHANGED', () => {
      this.syncAudioPillVisual();
    });
  }

  private syncFromStore(): void {
    this.updateLevelDeptLabel();
    this.syncBottomPanelVisibility();

    const score = store.score;
    if (score !== this.lastScore) {
      this.lastScore = score;
      this.scoreText?.setText(`SCORE: ${score}`);
    }

    const cats = store.catsRescued;
    if (cats !== this.lastDrawnCats) {
      this.lastDrawnCats = cats;
      this.redrawCatIcons(cats);
    }

    this.refreshShoppingNotepad();
    this.samplePillThrottleAccumSec = 0;
    this.redrawSamplePills(store.activeSampleModifiers);
  }

  private syncBottomPanelVisibility(): void {
    const showBottomPanels = !store.isDialoguePaused;
    this.cooldownFrameGfx?.setVisible(showBottomPanels);
    this.cooldownBarsGfx?.setVisible(showBottomPanels);
    this.driftLabelText?.setVisible(showBottomPanels);
    this.pspspsLabelText?.setVisible(showBottomPanels);
    this.slotLabelText?.setVisible(showBottomPanels);
    this.audioPillContainer?.setVisible(showBottomPanels);
    this.pauseBtnContainer?.setVisible(showBottomPanels);
  }

  private syncAudioPillVisual(): void {
    const state = this.audioBridge?.getControlState();
    const masterMuted = state?.masterMuted ?? false;
    const musicMuted = state?.musicMuted ?? false;
    const sfxMuted = state?.sfxMuted ?? false;

    if (this.audioMasterText) {
      this.audioMasterText.setText(masterMuted ? '[M] MUTED' : '[M] AUDIO: ON');
      this.audioMasterText.setColor(masterMuted ? PALETTE.hazardRed : PALETTE.crtBrightGreen);
    }
    if (this.audioMusicText) {
      this.audioMusicText.setText('MUS');
      this.audioMusicText.setColor(masterMuted || musicMuted ? PALETTE.steelMid : PALETTE.crtMint);
    }
    if (this.audioSfxText) {
      this.audioSfxText.setText('SFX');
      this.audioSfxText.setColor(masterMuted || sfxMuted ? PALETTE.steelMid : PALETTE.flameGold);
    }
  }

  private updateLevelDeptLabel(): void {
    const level = store.levelIndex;
    const dept = this.departmentName || DEFAULT_DEPARTMENTS[level] || `Sector ${level}`;
    const label = truncateText(`LVL ${level}: ${dept.toUpperCase()}`, 28);
    if (label !== this.lastLevelDeptLabel) {
      this.lastLevelDeptLabel = label;
      this.levelDeptText?.setText(label);
    }
  }

  private redrawCatIcons(catsRescued: number): void {
    const gfx = this.catIconsGfx;
    if (!gfx) {
      return;
    }
    gfx.clear();

    // Three heads under the score, drawn at integer scale 2 (28x22 each).
    const s = 2;
    const startX = MEMBER_X + 66;
    const iconY = MEMBER_Y + 44;
    const stepX = 34;

    for (let i = 0; i < 3; i += 1) {
      const ix = startX + i * stepX;
      const px = (x: number, y: number, w: number, h: number): void => {
        gfx.fillRect(ix + x * s, iconY + y * s, w * s, h * s);
      };
      const rescued = i < catsRescued;

      const outlineColor = toColorNumber(PALETTE.outline);
      const bodyColor = toColorNumber(rescued ? PALETTE.crtMint : PALETTE.rackBase);
      const earInnerColor = toColorNumber(rescued ? PALETTE.amberGold : PALETTE.concreteShadow);
      const eyeColor = toColorNumber(rescued ? PALETTE.flameGold : PALETTE.concreteCrease);

      // Pixel cat head silhouette (14x11 art pixels).
      gfx.fillStyle(outlineColor, 1);
      px(0, 0, 4, 4);
      px(10, 0, 4, 4);
      px(0, 2, 14, 9);

      gfx.fillStyle(bodyColor, 1);
      px(1, 1, 2, 3);
      px(11, 1, 2, 3);
      px(1, 3, 12, 7);

      gfx.fillStyle(earInnerColor, 1);
      px(2, 2, 1, 2);
      px(11, 2, 1, 2);

      gfx.fillStyle(eyeColor, 1);
      px(3, 5, 2, 2);
      px(9, 5, 2, 2);
    }
  }

  private resolveShoppingTargets(): readonly HudShoppingTargetView[] {
    const collectedIds = store.shoppingListCollectedIds;
    const snapshotTargets = this.latestSnapshot?.shoppingTargets;

    if (snapshotTargets && snapshotTargets.length > 0) {
      return snapshotTargets.slice(0, NOTEPAD_ROWS).map((item) => ({
        id: item.id,
        shortLabel: item.shortLabel,
        collected: item.collected || collectedIds.includes(item.id),
      }));
    }

    return store.shoppingListTargetIds.slice(0, NOTEPAD_ROWS).map((id) => ({
      id,
      shortLabel: formatFallbackItemLabel(id),
      collected: collectedIds.includes(id),
    }));
  }

  private refreshShoppingNotepad(): void {
    const targets = this.resolveShoppingTargets();

    for (let i = 0; i < this.notepadLineTexts.length; i += 1) {
      const textObj = this.notepadLineTexts[i];
      if (!textObj) {
        continue;
      }
      const target = targets[i];
      if (!target) {
        textObj.setVisible(false);
        continue;
      }

      if (target.collected && !this.strikeProgressById.has(target.id)) {
        this.strikeProgressById.set(target.id, this.flags.reducedMotion ? 1 : 0);
      }

      const prefix = target.collected ? '[X]' : '[ ]';
      const label = truncateText(`${prefix} ${target.shortLabel.toUpperCase()}`, 34);
      textObj.setText(label);
      textObj.setColor(target.collected ? PALETTE.concreteCrease : PALETTE.outline);
      textObj.setVisible(true);
    }

    this.notepadEmptyText?.setVisible(targets.length === 0);
    this.redrawNotepadStrikethroughs(targets);
  }

  private redrawNotepadStrikethroughs(targets: readonly HudShoppingTargetView[]): void {
    const gfx = this.notepadStrikeGfx;
    if (!gfx) {
      return;
    }
    gfx.clear();

    const strikeColor = toColorNumber(PALETTE.hazardRed);
    for (let i = 0; i < NOTEPAD_ROWS; i += 1) {
      const target = targets[i];
      const textObj = this.notepadLineTexts[i];
      if (!target || !target.collected || !textObj || !textObj.visible) {
        continue;
      }

      const progress = clamp01(this.strikeProgressById.get(target.id) ?? 1);
      if (progress <= 0) {
        continue;
      }

      const lineX = Math.round(textObj.x);
      const lineY = Math.round(textObj.y + 6);
      const lineW = Math.max(1, Math.round(textObj.width * progress));
      gfx.fillStyle(strikeColor, 0.95);
      gfx.fillRect(lineX, lineY, lineW, 2);
    }
  }

  private redrawSamplePills(modifiers: readonly ActiveSampleModifier[]): void {
    const gfx = this.samplePillsGfx;
    if (!gfx) {
      return;
    }
    gfx.clear();

    const visibleCount = Math.min(MAX_SAMPLE_PILLS, modifiers.length);
    const maxPerRow = 3;

    for (let i = 0; i < this.samplePillTexts.length; i += 1) {
      const textObj = this.samplePillTexts[i];
      if (!textObj) {
        continue;
      }
      if (i >= visibleCount) {
        textObj.setVisible(false);
        continue;
      }

      const mod = modifiers[i];
      if (!mod) {
        textObj.setVisible(false);
        continue;
      }

      const row = Math.floor(i / maxPerRow);
      const col = i % maxPerRow;
      const itemsInRow = Math.min(maxPerRow, visibleCount - row * maxPerRow);
      const rowWidth = itemsInRow * SAMPLE_PILL_W + (itemsInRow - 1) * SAMPLE_PILL_GAP;
      const unclampedStartX = Math.round(NOTEPAD_CX - rowWidth / 2);
      const rowStartX = Math.max(SAMPLE_AREA_MIN_X, Math.min(SAMPLE_AREA_MAX_X - rowWidth, unclampedStartX));

      const px = rowStartX + col * (SAMPLE_PILL_W + SAMPLE_PILL_GAP);
      const py = SAMPLE_PILLS_Y + row * (SAMPLE_PILL_H + 4);

      const isBuff = mod.kind === 'buff';
      const borderHex = isBuff ? PALETTE.crtGreen : PALETTE.hazardRed;
      const accentHex = isBuff ? PALETTE.crtBrightGreen : PALETTE.amberGold;

      drawPanelFrame(gfx, px, py, SAMPLE_PILL_W, SAMPLE_PILL_H, borderHex, PALETTE.rackDeep, 0.92);

      const ratio = clamp01(mod.remainingSec / Math.max(0.01, mod.durationSec));
      const barMaxW = SAMPLE_PILL_W - 8;
      const barFillW = Math.round(barMaxW * ratio);

      gfx.fillStyle(toColorNumber(PALETTE.voidBlack), 1);
      gfx.fillRect(px + 4, py + SAMPLE_PILL_H - 6, barMaxW, 3);
      if (barFillW > 0) {
        gfx.fillStyle(toColorNumber(accentHex), 1);
        gfx.fillRect(px + 4, py + SAMPLE_PILL_H - 6, barFillW, 3);
      }

      const rawTag = (mod.shortTag ?? mod.effectId).toUpperCase();
      const secs = Math.max(0, Math.ceil(mod.remainingSec));
      const label = `${truncateText(rawTag, 14)} ${secs}s`;
      textObj.setPosition(px + 6, py + 4);
      textObj.setText(label);
      textObj.setColor(accentHex);
      textObj.setVisible(true);
    }
  }

  private resetStaticMinimapCache(): void {
    this.cachedStaticTiles = null;
    this.cachedStaticCols = -1;
    this.cachedStaticRows = -1;
    this.minimapStaticGfx?.clear();
  }

  private computeMinimapLayout(
    cols: number,
    rows: number,
  ): { cellPx: number; originX: number; originY: number } {
    const cellPx = Math.max(
      1,
      Math.min(Math.floor(MINIMAP_VIEW_W / cols), Math.floor(MINIMAP_VIEW_H / rows)),
    );
    const mapW = cols * cellPx;
    const mapH = rows * cellPx;
    const originX = MINIMAP_VIEW_X + Math.floor((MINIMAP_VIEW_W - mapW) / 2);
    const originY = MINIMAP_VIEW_Y + Math.floor((MINIMAP_VIEW_H - mapH) / 2);
    return { cellPx, originX, originY };
  }

  private redrawMinimap(snapshot: MinimapSnapshot): void {
    const { cols, rows } = snapshot;
    if (cols <= 0 || rows <= 0) {
      return;
    }

    if (
      snapshot.tiles !== this.cachedStaticTiles ||
      cols !== this.cachedStaticCols ||
      rows !== this.cachedStaticRows
    ) {
      this.redrawMinimapStatic(snapshot);
    }

    this.redrawMinimapDynamic(snapshot);
  }

  private redrawMinimapStatic(snapshot: MinimapSnapshot): void {
    const gfx = this.minimapStaticGfx;
    if (!gfx) {
      return;
    }
    gfx.clear();

    const { cols, rows, tiles } = snapshot;
    if (cols <= 0 || rows <= 0) {
      return;
    }

    this.cachedStaticTiles = tiles;
    this.cachedStaticCols = cols;
    this.cachedStaticRows = rows;

    const { cellPx, originX, originY } = this.computeMinimapLayout(cols, rows);
    const wallColor = toColorNumber(PALETTE.rackHighlight);
    const shelfColor = toColorNumber(PALETTE.rackBase);

    const cellCount = cols * rows;
    for (let idx = 0; idx < cellCount; idx += 1) {
      const tile = tiles[idx] ?? TILE_CODE.FLOOR;
      if (tile !== TILE_CODE.WALL && tile !== TILE_CODE.SHELF) {
        continue;
      }
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const px = originX + col * cellPx;
      const py = originY + row * cellPx;
      gfx.fillStyle(tile === TILE_CODE.WALL ? wallColor : shelfColor, 1);
      gfx.fillRect(px, py, cellPx, cellPx);
    }
  }

  private redrawMinimapDynamic(snapshot: MinimapSnapshot): void {
    const gfx = this.minimapDynamicGfx;
    if (!gfx) {
      return;
    }
    gfx.clear();

    const { cols, rows } = snapshot;
    if (cols <= 0 || rows <= 0) {
      return;
    }

    const { cellPx, originX, originY } = this.computeMinimapLayout(cols, rows);

    // 1. Subtle visited floor cells decoded strictly as flat `row * cols + col` indices.
    if (snapshot.visitedTileIndices && snapshot.visitedTileIndices.length > 0) {
      this.drawVisitedCells(gfx, snapshot.visitedTileIndices, cols, rows, originX, originY, cellPx);
    }

    // 2. Non-clear Fire / Wet states.
    const wetColor = toColorNumber(PALETTE.crtTeal);
    const smolderColor = toColorNumber(PALETTE.amberGold);
    const pulseAlt = !this.flags.reducedMotion && Math.floor(this.elapsedSec * 5) % 2 === 1;
    const flameColor = toColorNumber(pulseAlt ? PALETTE.flameGold : PALETTE.flameRedOrange);

    const cellCount = cols * rows;
    for (let idx = 0; idx < cellCount; idx += 1) {
      const fire = snapshot.fireCodes[idx] ?? FIRE_CODE.CLEAR;
      if (fire === FIRE_CODE.CLEAR) {
        continue;
      }
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const px = originX + col * cellPx;
      const py = originY + row * cellPx;

      if (fire === FIRE_CODE.WET) {
        gfx.fillStyle(wetColor, 0.9);
        gfx.fillRect(px, py, cellPx, cellPx);
      } else if (fire === FIRE_CODE.SMOLDER) {
        gfx.fillStyle(smolderColor, 0.95);
        gfx.fillRect(px, py, cellPx, cellPx);
      } else if (fire === FIRE_CODE.FLAME) {
        gfx.fillStyle(flameColor, 1);
        gfx.fillRect(px, py, cellPx, cellPx);
      }
    }

    // 3. Active cat pings.
    const catMintColor = toColorNumber(PALETTE.crtMint);
    for (const ping of snapshot.catPings) {
      if (ping.col < 0 || ping.col >= cols || ping.row < 0 || ping.row >= rows) {
        continue;
      }
      const pingAlpha = clamp01(ping.alpha);
      if (pingAlpha <= 0) {
        continue;
      }
      const size = Math.max(2, cellPx);
      const px = originX + ping.col * cellPx + Math.floor((cellPx - size) / 2);
      const py = originY + ping.row * cellPx + Math.floor((cellPx - size) / 2);
      gfx.fillStyle(catMintColor, pingAlpha);
      gfx.fillRect(px, py, size, size);
    }

    // 4. Patrolling Forklift blips (amber-gold beacons).
    if (snapshot.forklifts && snapshot.forklifts.length > 0) {
      const forkliftColor = toColorNumber(pulseAlt ? PALETTE.flameCore : PALETTE.amberGold);
      const outlineColor = toColorNumber(PALETTE.outline);
      for (const fl of snapshot.forklifts) {
        if (fl.col < 0 || fl.col >= cols || fl.row < 0 || fl.row >= rows) {
          continue;
        }
        const blipSize = Math.max(3, cellPx);
        const fx = originX + fl.col * cellPx + Math.floor((cellPx - blipSize) / 2);
        const fy = originY + fl.row * cellPx + Math.floor((cellPx - blipSize) / 2);
        gfx.fillStyle(outlineColor, 1);
        gfx.fillRect(fx - 1, fy - 1, blipSize + 2, blipSize + 2);
        gfx.fillStyle(forkliftColor, 1);
        gfx.fillRect(fx, fy, blipSize, blipSize);
      }
    }

    // 5. Cake beacon.
    if (
      snapshot.cakeCol >= 0 &&
      snapshot.cakeCol < cols &&
      snapshot.cakeRow >= 0 &&
      snapshot.cakeRow < rows
    ) {
      const outerSize = Math.max(4, cellPx + 2);
      const cakeX = originX + snapshot.cakeCol * cellPx + Math.floor((cellPx - outerSize) / 2);
      const cakeY = originY + snapshot.cakeRow * cellPx + Math.floor((cellPx - outerSize) / 2);
      const cakeOuterColor = toColorNumber(pulseAlt ? PALETTE.flameGold : PALETTE.amberGold);
      gfx.fillStyle(cakeOuterColor, 1);
      gfx.fillRect(cakeX, cakeY, outerSize, outerSize);

      const innerSize = Math.max(2, outerSize - 2);
      gfx.fillStyle(toColorNumber(PALETTE.flameCore), 1);
      gfx.fillRect(cakeX + 1, cakeY + 1, innerSize, innerSize);
    }

    // 5. Brandon dot.
    if (
      snapshot.playerCol >= 0 &&
      snapshot.playerCol < cols &&
      snapshot.playerRow >= 0 &&
      snapshot.playerRow < rows
    ) {
      const dotSize = Math.max(3, cellPx);
      const px = originX + snapshot.playerCol * cellPx + Math.floor((cellPx - dotSize) / 2);
      const py = originY + snapshot.playerRow * cellPx + Math.floor((cellPx - dotSize) / 2);
      if (dotSize >= 3) {
        gfx.fillStyle(toColorNumber(PALETTE.outline), 1);
        gfx.fillRect(px - 1, py - 1, dotSize + 2, dotSize + 2);
      }
      gfx.fillStyle(toColorNumber(PALETTE.crtBrightGreen), 1);
      gfx.fillRect(px, py, dotSize, dotSize);
    }
  }

  private drawVisitedCells(
    gfx: Phaser.GameObjects.Graphics,
    indices: ReadonlyArray<number>,
    cols: number,
    rows: number,
    originX: number,
    originY: number,
    cellPx: number,
  ): void {
    const visitedColor = toColorNumber(PALETTE.concreteShadow);
    gfx.fillStyle(visitedColor, 0.45);
    const total = cols * rows;

    for (const flatIdx of indices) {
      if (flatIdx < 0 || flatIdx >= total) {
        continue;
      }
      const c = flatIdx % cols;
      const r = Math.floor(flatIdx / cols);
      gfx.fillRect(originX + c * cellPx, originY + r * cellPx, cellPx, cellPx);
    }
  }

  private redrawCooldownBars(action: PlayerActionSnapshot): void {
    const gfx = this.cooldownBarsGfx;
    if (!gfx) {
      return;
    }
    gfx.clear();

    // SHIFT: DRIFT bar
    const driftReady = action.driftCooldownRemaining <= 0;
    const driftRatio = driftReady
      ? 1
      : clamp01(action.driftCooldownRemaining / Math.max(0.01, action.driftCooldownTotal));
    const driftColor = action.isDrifting
      ? PALETTE.flameCore
      : driftReady
        ? PALETTE.amberGold
        : PALETTE.amberDeep;

    this.drawSingleCooldownBar(gfx, COOLDOWN_BAR_X, COOLDOWN_Y + 9, driftRatio, driftColor, driftReady);
    this.driftLabelText?.setColor(driftReady ? PALETTE.flameGold : PALETTE.steelMid);

    // SPACE: PSPSPS bar
    const psReady = action.pspspsCooldownRemaining <= 0;
    const psRatio = psReady
      ? 1
      : clamp01(action.pspspsCooldownRemaining / Math.max(0.01, action.pspspsCooldownTotal));
    const psColor = psReady ? PALETTE.crtMint : PALETTE.crtTeal;

    this.drawSingleCooldownBar(gfx, COOLDOWN_BAR_X, COOLDOWN_Y + 27, psRatio, psColor, psReady);
    this.pspspsLabelText?.setColor(psReady ? PALETTE.crtMint : PALETTE.steelMid);

    // E: <TOOL> bar for the power-up slot (#77, #110); dimmed and empty until a pickup fills it.
    const tool = action.slotTool;
    const slotLabel = tool ? `E: ${POWER_UPS[tool].shortLabel}` : 'E: --';
    if (this.slotLabelText && this.slotLabelText.text !== slotLabel) {
      this.slotLabelText.setText(slotLabel);
    }
    const slotReady = tool !== null && action.slotCooldownRemaining <= 0;
    const slotRatio =
      tool === null
        ? 0
        : slotReady
          ? 1
          : clamp01(action.slotCooldownRemaining / Math.max(0.01, action.slotCooldownTotal));
    this.drawSingleCooldownBar(
      gfx,
      COOLDOWN_BAR_X,
      COOLDOWN_Y + 45,
      slotRatio,
      slotReady ? PALETTE.paperWhite : PALETTE.steelLight,
      slotReady,
    );
    this.slotLabelText?.setColor(slotReady ? PALETTE.paperWhite : PALETTE.steelMid);
    this.syncPowerUpSlot(tool, slotReady);
  }

  private syncPowerUpSlot(tool: PowerUpId | null, isReady: boolean): void {
    const prevTool = this.lastDrawnSlotTool;
    const prevReady = this.lastDrawnSlotReady;
    if (tool === prevTool && isReady === prevReady) {
      return;
    }

    const becameActiveOrSwapped =
      tool !== null && (tool !== prevTool || (isReady && !prevReady)) && prevTool !== undefined;
    if (becameActiveOrSwapped && !this.flags.reducedMotion) {
      this.slotFlashRemainingSec = POWERUP_SLOT_FLASH_SEC;
    } else if (tool === null) {
      this.slotFlashRemainingSec = 0;
    }

    this.lastDrawnSlotTool = tool;
    this.lastDrawnSlotReady = isReady;
    this.redrawPowerUpSlot(tool, isReady);
  }

  private redrawPowerUpSlot(tool: PowerUpId | null, isReady: boolean): void {
    const frameGfx = this.powerUpSlotFrameGfx;
    const iconGfx = this.powerUpSlotIconGfx;
    const badge = this.powerUpSlotBadgeText;
    if (!frameGfx || !iconGfx) {
      return;
    }

    frameGfx.clear();
    iconGfx.clear();

    const isFlashing = this.slotFlashRemainingSec > 0 && tool !== null;
    const borderHex =
      tool === null
        ? PALETTE.concreteShadow
        : isFlashing
          ? PALETTE.paperWhite
          : isReady
            ? POWERUP_ACCENT_HEX[tool]
            : PALETTE.rackHighlight;
    const fillHex = tool !== null && isReady ? PALETTE.rackDeep : PALETTE.voidBlack;

    frameGfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    frameGfx.fillRect(POWERUP_SLOT_X, POWERUP_SLOT_Y, POWERUP_SLOT_W, POWERUP_SLOT_H);
    frameGfx.fillStyle(toColorNumber(borderHex), 1);
    frameGfx.fillRect(POWERUP_SLOT_X + 1, POWERUP_SLOT_Y + 1, POWERUP_SLOT_W - 2, POWERUP_SLOT_H - 2);
    frameGfx.fillStyle(toColorNumber(fillHex), 1);
    frameGfx.fillRect(POWERUP_SLOT_X + 2, POWERUP_SLOT_Y + 2, POWERUP_SLOT_W - 4, POWERUP_SLOT_H - 4);

    if (tool === null) {
      iconGfx.setAlpha(1);
      badge?.setText('E');
      badge?.setColor(PALETTE.steelMid);
      badge?.setOrigin(0.5, 0.5);
      badge?.setPosition(
        POWERUP_SLOT_X + Math.floor(POWERUP_SLOT_W / 2),
        POWERUP_SLOT_Y + Math.floor(POWERUP_SLOT_H / 2),
      );
      return;
    }

    drawPowerUpIcon(iconGfx, tool, POWERUP_SLOT_ICON_CX, POWERUP_SLOT_ICON_CY);
    iconGfx.setAlpha(isReady ? 1 : 0.45);
    badge?.setText('[E]');
    badge?.setColor(isReady ? POWERUP_ACCENT_HEX[tool] : PALETTE.steelMid);
    badge?.setOrigin(1, 1);
    badge?.setPosition(POWERUP_SLOT_X - 4, POWERUP_SLOT_Y + POWERUP_SLOT_H - 1);
  }

  private drawSingleCooldownBar(
    gfx: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    ratio: number,
    fillHex: string,
    isReady: boolean,
  ): void {
    gfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    gfx.fillRect(x, y, COOLDOWN_BAR_W, COOLDOWN_BAR_H);
    gfx.fillStyle(toColorNumber(PALETTE.voidBlack), 1);
    gfx.fillRect(x + 1, y + 1, COOLDOWN_BAR_W - 2, COOLDOWN_BAR_H - 2);

    const innerW = COOLDOWN_BAR_W - 2;
    const fillW = Math.round(innerW * ratio);
    if (fillW > 0) {
      gfx.fillStyle(toColorNumber(fillHex), 1);
      gfx.fillRect(x + 1, y + 1, fillW, COOLDOWN_BAR_H - 2);

      if (isReady) {
        gfx.fillStyle(toColorNumber(PALETTE.paperWhite), 0.35);
        gfx.fillRect(x + 1, y + 1, fillW, 2);
      }
    }
  }

  private teardownScene(): void {
    this.unsubStore?.();
    this.unsubMinimap?.();
    this.unsubShopping?.();
    this.unsubLevelStart?.();
    this.unsubAudioMute?.();

    this.unsubStore = null;
    this.unsubMinimap = null;
    this.unsubShopping = null;
    this.unsubLevelStart = null;
    this.unsubAudioMute = null;

    this.levelDeptText = null;
    this.scoreText = null;
    this.catIconsGfx = null;
    this.powerUpSlotFrameGfx = null;
    this.powerUpSlotIconGfx = null;
    this.powerUpSlotBadgeText = null;
    this.lastDrawnSlotTool = undefined;
    this.lastDrawnSlotReady = false;
    this.slotFlashRemainingSec = 0;

    this.notepadStrikeGfx = null;
    this.notepadLineTexts.length = 0;
    this.notepadEmptyText = null;
    this.samplePillsGfx = null;
    this.samplePillTexts.length = 0;

    this.resetStaticMinimapCache();
    this.minimapStaticGfx = null;
    this.minimapDynamicGfx = null;

    this.cooldownFrameGfx = null;
    this.cooldownBarsGfx = null;
    this.driftLabelText = null;
    this.pspspsLabelText = null;
    this.slotLabelText = null;
    this.audioPillContainer = null;
    this.audioMasterText = null;
    this.audioMusicText = null;
    this.audioSfxText = null;
    this.pauseBtnContainer = null;

    this.latestSnapshot = null;
    this.strikeProgressById.clear();
  }
}
