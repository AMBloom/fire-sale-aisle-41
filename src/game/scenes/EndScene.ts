import Phaser from 'phaser';
import type { AudioBridge } from '../../app/audioBridge.ts';
import { readFlags, type AppFlags } from '../../app/flags.ts';
import { eventBus } from '../../state/eventBus.ts';
import { store } from '../../state/store.ts';
import { BRANDON_FRAMES, SPRITE_KEYS } from '../art/assetKeys.ts';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import { BOOT_TEXTURES } from '../art/textureFactory.ts';
import { GAME_HEIGHT, GAME_WIDTH } from '../viewport.ts';
import {
  BIRTHDAY_NOTE_LINES,
  buildThermalReceiptLines,
  computeExecutiveRank,
  formatShareableReceiptText,
  isBirthdayNoteUnlocked,
  RECEIPT_LINE_WIDTH,
  type ReceiptFormatInput,
  type ThermalReceiptLine,
} from '../data/receiptFormatter.ts';
import type { EndSceneData, EndSceneMode } from '../data/types.ts';
import { SCENE_KEYS } from './keys.ts';
import { copyTextToClipboard } from '../../util/clipboard.ts';

const MONO_FONT = '"Courier New", Courier, monospace';
const RECEIPT_MAX_FONT_PX = 11;
/** Horizontal padding between the receipt paper's edge and its text, on each side. */
const RECEIPT_TEXT_INSET_PX = 16;
const PRINT_TICK_MS = 55;

interface FooterActionButton {
  readonly id: 'copy' | 'retry' | 'play_again' | 'title';
  readonly label: string;
  readonly bg: Phaser.GameObjects.Rectangle;
  readonly border: Phaser.GameObjects.Rectangle;
  readonly text: Phaser.GameObjects.Text;
  readonly onActivate: () => void;
}

function normalizeMode(rawMode: EndSceneMode | undefined): EndSceneMode {
  if (rawMode === 'victory' || rawMode === 'toasted' || rawMode === 'cashout') {
    return rawMode;
  }
  return 'cashout';
}

function normalizeLevel(rawLevel: number | undefined): number {
  const fallback = store.levelIndex || 1;
  const candidate = rawLevel ?? fallback;
  if (!Number.isFinite(candidate)) {
    return 1;
  }
  return Math.max(1, Math.min(7, Math.trunc(candidate)));
}

/**
 * Wholesale Thermal Receipt endgame scene (960x540):
 * unrolls itemized receipt telemetry line-by-line, showcases Spotlight/Toasted Brandon,
 * reveals the 41st Birthday Note when unlocked, and provides copy/retry/restart/title actions.
 */
export class EndScene extends Phaser.Scene {
  private initData: Partial<EndSceneData> | null = null;
  private flags: AppFlags = readFlags('');
  private audioBridge: AudioBridge | undefined;

  private resolvedData: EndSceneData = { mode: 'cashout', level: 1 };
  private receiptInput: ReceiptFormatInput | null = null;
  private receiptLines: readonly ThermalReceiptLine[] = [];
  private receiptLineTexts: Phaser.GameObjects.Text[] = [];

  private receiptCx = 480;
  private receiptW = 410;
  private receiptTopY = 20;
  private receiptHeaderH = 20;
  private lineStepPx = 14;
  private paperGfx: Phaser.GameObjects.Graphics | null = null;

  private revealedCount = 0;
  private printAccumMs = 0;
  private rolloutComplete = false;
  private canAcceptInput = false;
  private transitioning = false;

  private selectedButtonIdx = 0;
  private readonly footerButtons: FooterActionButton[] = [];
  private toastText: Phaser.GameObjects.Text | null = null;
  private toastTimerMs = 0;

  private leftKey: Phaser.Input.Keyboard.Key | null = null;
  private rightKey: Phaser.Input.Keyboard.Key | null = null;
  private upKey: Phaser.Input.Keyboard.Key | null = null;
  private downKey: Phaser.Input.Keyboard.Key | null = null;
  private aKey: Phaser.Input.Keyboard.Key | null = null;
  private dKey: Phaser.Input.Keyboard.Key | null = null;
  private wKey: Phaser.Input.Keyboard.Key | null = null;
  private sKey: Phaser.Input.Keyboard.Key | null = null;
  private enterKey: Phaser.Input.Keyboard.Key | null = null;
  private spaceKey: Phaser.Input.Keyboard.Key | null = null;

  private prevLeftDown = false;
  private prevRightDown = false;
  private prevUpDown = false;
  private prevDownDown = false;
  private prevEnterDown = false;
  private prevSpaceDown = false;

  private readonly onPostUpdate = (): void => {
    this.canAcceptInput = true;
  };

  private readonly onMovePrev = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!this.canAcceptInput || this.transitioning || event?.repeat) {
      return;
    }
    if (this.prevLeftDown || this.prevUpDown) {
      return;
    }
    this.prevLeftDown = true;
    this.prevUpDown = true;
    if (!this.rolloutComplete) {
      this.revealAllLines();
      return;
    }
    this.moveFooterSelection(-1);
  };

  private readonly onMoveNext = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (!this.canAcceptInput || this.transitioning || event?.repeat) {
      return;
    }
    if (this.prevRightDown || this.prevDownDown) {
      return;
    }
    this.prevRightDown = true;
    this.prevDownDown = true;
    if (!this.rolloutComplete) {
      this.revealAllLines();
      return;
    }
    this.moveFooterSelection(1);
  };

  private readonly onConfirmDown = (key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    const isSpace = key === this.spaceKey;
    const wasDown = isSpace ? this.prevSpaceDown : this.prevEnterDown;
    if (!this.canAcceptInput || this.transitioning || event?.repeat || wasDown) {
      return;
    }
    if (isSpace) {
      this.prevSpaceDown = true;
    } else {
      this.prevEnterDown = true;
    }
    void this.audioBridge?.unlock();

    if (!this.rolloutComplete) {
      this.revealAllLines();
      return;
    }
    this.activateSelectedFooterButton();
  };

  private readonly onPointerReveal = (): void => {
    if (!this.canAcceptInput || this.transitioning) {
      return;
    }
    void this.audioBridge?.unlock();
    if (!this.rolloutComplete) {
      this.revealAllLines();
    }
  };

  constructor() {
    super({ key: SCENE_KEYS.END });
  }

  init(data?: Partial<EndSceneData>): void {
    this.initData = data ?? null;
  }

  create(data?: Partial<EndSceneData>): void {
    this.resetRuntimeState();

    this.flags = (this.registry.get('appFlags') as AppFlags | undefined) ?? readFlags();
    this.audioBridge = this.registry.get('audioBridge') as AudioBridge | undefined;

    const incoming = data ?? this.initData ?? {};
    const mode = normalizeMode(incoming.mode);
    const level = normalizeLevel(incoming.level);
    this.resolvedData = {
      mode,
      level,
      cause: incoming.cause,
    };

    const receiptInput: ReceiptFormatInput = {
      mode,
      level,
      cause: incoming.cause,
      score: store.score,
      collectedItemIds: store.shoppingListCollectedIds,
      telemetry: store.receiptTelemetry,
      hasCompletedCampaign: store.hasCompletedCampaign,
    };
    this.receiptInput = receiptInput;

    const birthdayUnlocked = isBirthdayNoteUnlocked(receiptInput);
    this.receiptCx = birthdayUnlocked ? 416 : 500;
    this.receiptW = birthdayUnlocked ? 388 : 428;
    this.receiptLines = buildThermalReceiptLines(receiptInput, this.measureReceiptLineWidth());

    this.buildBackdrop();
    this.buildLeftFlank(receiptInput);
    this.buildReceiptPaper();
    if (birthdayUnlocked) {
      this.buildBirthdayNotePanel();
    }
    this.buildFooterButtons(receiptInput);
    this.bindInputs();

    if (this.flags.reducedMotion || this.receiptLines.length === 0) {
      this.revealAllLines();
    } else {
      this.revealNextLine();
    }

    this.events.once(Phaser.Scenes.Events.POST_UPDATE, this.onPostUpdate);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.teardownScene();
    });
  }

  update(_time: number, delta: number): void {
    this.prevLeftDown = (this.leftKey?.isDown ?? false) || (this.aKey?.isDown ?? false);
    this.prevRightDown = (this.rightKey?.isDown ?? false) || (this.dKey?.isDown ?? false);
    this.prevUpDown = (this.upKey?.isDown ?? false) || (this.wKey?.isDown ?? false);
    this.prevDownDown = (this.downKey?.isDown ?? false) || (this.sKey?.isDown ?? false);
    this.prevEnterDown = this.enterKey?.isDown ?? false;
    this.prevSpaceDown = this.spaceKey?.isDown ?? false;

    if (!this.rolloutComplete && !this.flags.reducedMotion) {
      this.printAccumMs += Math.min(100, Math.max(0, delta));
      while (this.printAccumMs >= PRINT_TICK_MS && !this.rolloutComplete) {
        this.printAccumMs -= PRINT_TICK_MS;
        this.revealNextLine();
      }
    }

    if (this.toastTimerMs > 0) {
      this.toastTimerMs -= Math.min(100, Math.max(0, delta));
      if (this.toastTimerMs <= 0) {
        this.toastText?.setVisible(false);
      }
    }
  }

  private resetRuntimeState(): void {
    this.receiptInput = null;
    this.receiptLines = [];
    this.receiptLineTexts = [];
    this.paperGfx = null;
    this.revealedCount = 0;
    this.printAccumMs = 0;
    this.rolloutComplete = false;
    this.canAcceptInput = false;
    this.transitioning = false;
    this.selectedButtonIdx = 0;
    this.footerButtons.length = 0;
    this.toastText = null;
    this.toastTimerMs = 0;
  }

  private buildBackdrop(): void {
    const cx = Math.round(GAME_WIDTH / 2);
    const cy = Math.round(GAME_HEIGHT / 2);

    this.add.rectangle(cx, cy, GAME_WIDTH, GAME_HEIGHT, toColorNumber(PALETTE.voidBlack), 1).setDepth(0);
    this.add.tileSprite(cx, cy, GAME_WIDTH, GAME_HEIGHT, BOOT_TEXTURES.floorTile).setAlpha(0.28).setDepth(1);

    // Subtle footer divider band.
    const footerBg = this.add.graphics().setDepth(2);
    footerBg.fillStyle(toColorNumber(PALETTE.outline), 0.92);
    footerBg.fillRect(0, 466, GAME_WIDTH, 74);
    footerBg.fillStyle(toColorNumber(PALETTE.rackDeep), 0.94);
    footerBg.fillRect(0, 468, GAME_WIDTH, 72);
    footerBg.fillStyle(toColorNumber(PALETTE.amberGold), 0.85);
    footerBg.fillRect(0, 468, GAME_WIDTH, 2);
  }

  private buildLeftFlank(input: ReceiptFormatInput): void {
    const flankX = 112;
    const spriteY = 178;

    const gfx = this.add.graphics().setDepth(3);
    if (input.mode === 'victory') {
      gfx.fillStyle(toColorNumber(PALETTE.amberGold), 0.14);
      gfx.fillTriangle(flankX - 18, 22, flankX + 18, 22, flankX - 78, spriteY + 68);
      gfx.fillTriangle(flankX + 18, 22, flankX + 78, spriteY + 68, flankX - 78, spriteY + 68);
      gfx.fillStyle(toColorNumber(PALETTE.amberGold), 0.3);
      gfx.fillEllipse(flankX, spriteY + 66, 120, 22);
      gfx.fillStyle(toColorNumber(PALETTE.outline), 0.78);
      gfx.fillEllipse(flankX, spriteY + 66, 86, 14);

      if (this.textures.exists(SPRITE_KEYS.brandonSpotlight)) {
        this.add.image(flankX, spriteY, SPRITE_KEYS.brandonSpotlight).setScale(2).setDepth(4);
      }
    } else {
      gfx.fillStyle(toColorNumber(PALETTE.flameCrimson), 0.2);
      gfx.fillEllipse(flankX, spriteY + 52, 108, 20);
      gfx.fillStyle(toColorNumber(PALETTE.outline), 0.8);
      gfx.fillEllipse(flankX, spriteY + 52, 82, 14);

      if (this.textures.exists(SPRITE_KEYS.brandonAtlas)) {
        this.add
          .image(flankX, spriteY, SPRITE_KEYS.brandonAtlas, BRANDON_FRAMES.toasted.start)
          .setScale(2)
          .setDepth(4);
      }
    }

    // Executive Rank & Stat Card under Brandon.
    const cardX = 20;
    const cardY = 276;
    const cardW = 184;
    const cardH = 166;
    const rank = computeExecutiveRank(input);
    const accentHex = input.mode === 'victory' ? PALETTE.flameGold : PALETTE.amberGold;

    gfx.fillStyle(toColorNumber(PALETTE.outline), 0.96);
    gfx.fillRect(cardX, cardY, cardW, cardH);
    gfx.fillStyle(toColorNumber(PALETTE.rackDeep), 0.96);
    gfx.fillRect(cardX + 3, cardY + 3, cardW - 6, cardH - 6);
    gfx.lineStyle(2, toColorNumber(accentHex), 1);
    gfx.strokeRect(cardX + 3, cardY + 3, cardW - 6, cardH - 6);

    this.add
      .text(flankX, cardY + 18, 'MEMBER RANK', {
        fontFamily: MONO_FONT,
        fontSize: '11px',
        fontStyle: 'bold',
        color: PALETTE.crtMint,
      })
      .setOrigin(0.5)
      .setDepth(5);

    this.add
      .text(flankX, cardY + 46, rank.toUpperCase(), {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        fontStyle: 'bold',
        color: accentHex,
        align: 'center',
        wordWrap: { width: cardW - 20 },
      })
      .setOrigin(0.5)
      .setDepth(5);

    const summaryLines = [
      `SCORE: ${input.score}`,
      `CATS SAVED: ${input.telemetry.totalCatsRescued}`,
      `ITEMS: ${input.collectedItemIds.length}`,
      `RETRIES: ${input.telemetry.retriesUsed}`,
    ].join('\n');

    this.add
      .text(flankX, cardY + 116, summaryLines, {
        fontFamily: MONO_FONT,
        fontSize: '12px',
        fontStyle: 'bold',
        color: PALETTE.paperWhite,
        align: 'center',
        lineSpacing: 6,
      })
      .setOrigin(0.5)
      .setDepth(5);
  }

  /**
   * How many receipt characters fit across the paper's text area, measured in the font actually in
   * use (Courier New falls back to other monospace fonts on some systems). Measures the larger,
   * 11px size; the 10px size used on long receipts is narrower, so it fits too.
   */
  private measureReceiptLineWidth(): number {
    const sample = 'M'.repeat(40);
    const probe = this.add.text(0, 0, sample, {
      fontFamily: MONO_FONT,
      fontSize: `${RECEIPT_MAX_FONT_PX}px`,
      fontStyle: 'bold',
    });
    const charW = probe.width / sample.length;
    probe.destroy();
    const textAreaW = this.receiptW - RECEIPT_TEXT_INSET_PX * 2;
    return charW > 0 ? Math.floor(textAreaW / charW) : RECEIPT_LINE_WIDTH;
  }

  private buildReceiptPaper(): void {
    this.paperGfx = this.add.graphics().setDepth(4);

    const totalLines = Math.max(1, this.receiptLines.length);
    const maxBodyH = 408;
    this.lineStepPx = Math.max(11, Math.min(15, Math.floor(maxBodyH / totalLines)));
    this.receiptHeaderH = 18;

    const textLeftX = Math.round(this.receiptCx - this.receiptW / 2) + RECEIPT_TEXT_INSET_PX;
    const fontSizePx = this.lineStepPx >= 14 ? RECEIPT_MAX_FONT_PX : 10;

    for (let i = 0; i < this.receiptLines.length; i += 1) {
      const line = this.receiptLines[i];
      if (!line) {
        continue;
      }
      const lineY = this.receiptTopY + this.receiptHeaderH + i * this.lineStepPx;

      let color: string = PALETTE.rackDeep;
      let fontStyle = 'normal';
      let align: 'left' | 'center' = 'left';
      let x = textLeftX;
      let originX = 0;

      if (line.style === 'header') {
        color = PALETTE.outline;
        fontStyle = 'bold';
        align = 'center';
        x = this.receiptCx;
        originX = 0.5;
      } else if (line.style === 'banner') {
        color = this.resolvedData.mode === 'victory' ? PALETTE.crtTeal : PALETTE.hazardRed;
        fontStyle = 'bold';
        align = 'center';
        x = this.receiptCx;
        originX = 0.5;
      } else if (line.style === 'total') {
        color = PALETTE.outline;
        fontStyle = 'bold';
      } else if (line.style === 'divider') {
        color = PALETTE.concreteShadow;
        align = 'center';
        x = this.receiptCx;
        originX = 0.5;
      } else if (line.style === 'disclaimer') {
        color = PALETTE.concreteCrease;
        fontStyle = 'bold';
        align = 'center';
        x = this.receiptCx;
        originX = 0.5;
      }

      const textObj = this.add
        .text(x, lineY, line.text, {
          fontFamily: MONO_FONT,
          fontSize: `${fontSizePx}px`,
          fontStyle,
          color,
          align,
        })
        .setOrigin(originX, 0)
        .setDepth(6)
        .setVisible(false);

      this.receiptLineTexts.push(textObj);
    }

    this.redrawReceiptPaperShell(0);
  }

  private redrawReceiptPaperShell(visibleLines: number): void {
    const gfx = this.paperGfx;
    if (!gfx) {
      return;
    }
    gfx.clear();

    const left = Math.round(this.receiptCx - this.receiptW / 2);
    const top = this.receiptTopY;
    const width = this.receiptW;
    const minHeight = 52;
    const contentHeight = this.receiptHeaderH + Math.max(1, visibleLines) * this.lineStepPx + 24;
    const height = Math.min(436, Math.max(minHeight, contentHeight));
    const toothSize = 8;

    // Dark drop shadow.
    gfx.fillStyle(toColorNumber(PALETTE.outline), 0.75);
    gfx.fillRect(left + 5, top + 5, width, height);

    // Thermal paper base + subtle warm highlight strip.
    gfx.fillStyle(toColorNumber(PALETTE.brandonHenleyHighlight), 1);
    gfx.fillRect(left, top, width, height);
    gfx.fillStyle(toColorNumber(PALETTE.paperWhite), 1);
    gfx.fillRect(left + 2, top + 4, width - 4, height - 8);

    // Perforated top & bottom serrated pixel edges.
    gfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    gfx.fillRect(left, top, width, 2);
    for (let x = left; x < left + width; x += toothSize * 2) {
      gfx.fillRect(x, top - 3, toothSize, 3);
      gfx.fillRect(x + toothSize, top + height, toothSize, 3);
    }

    // Side borders.
    gfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    gfx.fillRect(left, top, 2, height);
    gfx.fillRect(left + width - 2, top, 2, height);
    gfx.fillRect(left, top + height - 2, width, 2);

    // Top wholesale thermal tape stripe.
    gfx.fillStyle(toColorNumber(PALETTE.flameCrimson), 0.9);
    gfx.fillRect(left + 2, top + 2, width - 4, 6);
  }

  private buildBirthdayNotePanel(): void {
    const panelX = 632;
    const panelY = 34;
    const panelW = 308;
    const panelH = 406;
    const panelCx = panelX + Math.round(panelW / 2);

    const gfx = this.add.graphics().setDepth(4);
    gfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    gfx.fillRect(panelX, panelY, panelW, panelH);
    gfx.fillStyle(toColorNumber(PALETTE.amberGold), 1);
    gfx.fillRect(panelX + 3, panelY + 3, panelW - 6, panelH - 6);
    gfx.fillStyle(toColorNumber(PALETTE.outline), 1);
    gfx.fillRect(panelX + 6, panelY + 6, panelW - 12, panelH - 12);
    gfx.fillStyle(toColorNumber(PALETTE.rackDeep), 0.98);
    gfx.fillRect(panelX + 8, panelY + 8, panelW - 16, panelH - 16);

    gfx.fillStyle(toColorNumber(PALETTE.flameGold), 1);
    gfx.fillRect(panelX + 8, panelY + 46, panelW - 16, 2);

    this.add
      .text(panelCx, panelY + 26, '41ST BIRTHDAY NOTE', {
        fontFamily: MONO_FONT,
        fontSize: '16px',
        fontStyle: 'bold',
        color: PALETTE.flameGold,
      })
      .setOrigin(0.5)
      .setDepth(5);

    this.add
      .text(panelX + 20, panelY + 64, BIRTHDAY_NOTE_LINES.join('\n'), {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        color: PALETTE.paperWhite,
        wordWrap: { width: panelW - 40 },
        lineSpacing: 5,
      })
      .setOrigin(0, 0)
      .setDepth(5);
  }

  private buildFooterButtons(input: ReceiptFormatInput): void {
    const specs: Array<{
      readonly id: FooterActionButton['id'];
      readonly label: string;
      readonly onActivate: () => void;
    }> = [
      {
        id: 'copy',
        label: 'COPY SCORE RECEIPT',
        onActivate: () => {
          void this.copyReceiptToClipboard();
        },
      },
    ];

    if (input.mode !== 'victory') {
      specs.push({
        id: 'retry',
        label: `RETRY LEVEL ${input.level}`,
        onActivate: () => {
          this.retryCurrentLevel();
        },
      });
    }

    specs.push(
      {
        id: 'play_again',
        label: 'PLAY AGAIN (LVL 1)',
        onActivate: () => {
          this.playAgainFromStart();
        },
      },
      {
        id: 'title',
        label: 'TITLE SCREEN',
        onActivate: () => {
          this.returnToTitle();
        },
      },
    );

    const btnW = specs.length === 4 ? 208 : 254;
    const btnH = 36;
    const gap = 14;
    const totalW = specs.length * btnW + (specs.length - 1) * gap;
    const startX = Math.round((GAME_WIDTH - totalW) / 2 + btnW / 2);
    const btnY = 504;

    specs.forEach((spec, idx) => {
      const cx = startX + idx * (btnW + gap);
      const bg = this.add
        .rectangle(cx, btnY, btnW, btnH, toColorNumber(PALETTE.voidBlack), 0.94)
        .setDepth(10)
        .setInteractive({ useHandCursor: true });

      const border = this.add
        .rectangle(cx, btnY, btnW, btnH)
        .setStrokeStyle(2, toColorNumber(PALETTE.rackHighlight), 1)
        .setFillStyle(0, 0)
        .setDepth(11);

      const text = this.add
        .text(cx, btnY, spec.label, {
          fontFamily: MONO_FONT,
          fontSize: '12px',
          fontStyle: 'bold',
          color: PALETTE.paperWhite,
        })
        .setOrigin(0.5)
        .setDepth(12);

      bg.on('pointerover', () => {
        if (this.transitioning) {
          return;
        }
        this.selectedButtonIdx = idx;
        this.refreshFooterButtonVisuals();
      });

      bg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        pointer.event.stopPropagation();
        if (!this.canAcceptInput || this.transitioning) {
          return;
        }
        void this.audioBridge?.unlock();
        if (!this.rolloutComplete) {
          this.revealAllLines();
        }
        this.selectedButtonIdx = idx;
        this.refreshFooterButtonVisuals();
        spec.onActivate();
      });

      this.footerButtons.push({
        id: spec.id,
        label: spec.label,
        bg,
        border,
        text,
        onActivate: spec.onActivate,
      });
    });

    this.selectedButtonIdx = input.mode !== 'victory' ? 1 : 0;
    this.refreshFooterButtonVisuals();

    this.toastText = this.add
      .text(Math.round(GAME_WIDTH / 2), 454, 'COPIED TO CLIPBOARD!', {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        fontStyle: 'bold',
        color: PALETTE.crtBrightGreen,
        backgroundColor: PALETTE.outline,
        padding: { x: 10, y: 4 },
      })
      .setOrigin(0.5)
      .setDepth(30)
      .setVisible(false);
  }

  private revealNextLine(): void {
    if (this.revealedCount >= this.receiptLineTexts.length) {
      this.rolloutComplete = true;
      return;
    }

    const lineIndex = this.revealedCount;
    const textObj = this.receiptLineTexts[lineIndex];
    textObj?.setVisible(true);
    this.revealedCount += 1;
    this.redrawReceiptPaperShell(this.revealedCount);
    eventBus.emit('RECEIPT_PRINT_TICK', { lineIndex });

    if (this.revealedCount >= this.receiptLineTexts.length) {
      this.rolloutComplete = true;
    }
  }

  private revealAllLines(): void {
    for (let i = this.revealedCount; i < this.receiptLineTexts.length; i += 1) {
      this.receiptLineTexts[i]?.setVisible(true);
    }
    this.revealedCount = this.receiptLineTexts.length;
    this.rolloutComplete = true;
    this.redrawReceiptPaperShell(this.revealedCount);
    if (this.receiptLineTexts.length > 0) {
      eventBus.emit('RECEIPT_PRINT_TICK', { lineIndex: this.receiptLineTexts.length - 1 });
    }
  }

  private moveFooterSelection(delta: number): void {
    if (this.footerButtons.length === 0) {
      return;
    }
    this.selectedButtonIdx =
      (this.selectedButtonIdx + delta + this.footerButtons.length) % this.footerButtons.length;
    this.refreshFooterButtonVisuals();
  }

  private refreshFooterButtonVisuals(): void {
    for (let i = 0; i < this.footerButtons.length; i += 1) {
      const btn = this.footerButtons[i];
      if (!btn) {
        continue;
      }
      const isSelected = i === this.selectedButtonIdx;
      btn.bg.setFillStyle(toColorNumber(isSelected ? PALETTE.deepNavy : PALETTE.voidBlack), 0.96);
      btn.border.setStrokeStyle(
        isSelected ? 3 : 2,
        toColorNumber(isSelected ? PALETTE.amberGold : PALETTE.rackHighlight),
        1,
      );
      btn.text.setColor(isSelected ? PALETTE.flameGold : PALETTE.paperWhite);
    }
  }

  private activateSelectedFooterButton(): void {
    const btn = this.footerButtons[this.selectedButtonIdx];
    btn?.onActivate();
  }

  private async copyReceiptToClipboard(): Promise<void> {
    if (!this.receiptInput) {
      return;
    }
    const shareText = formatShareableReceiptText(this.receiptInput);
    if (await copyTextToClipboard(shareText)) {
      this.showToast('COPIED TO CLIPBOARD!', PALETTE.crtBrightGreen);
    } else {
      this.showToast("COULDN'T COPY — CHECK BROWSER PERMISSIONS", PALETTE.amberGold);
    }
  }

  /** The toast currently on screen, or null. Read by the test bridge. */
  getVisibleToast(): string | null {
    return this.toastText?.visible ? this.toastText.text : null;
  }

  private showToast(message: string, colorHex: string): void {
    if (!this.toastText) {
      return;
    }
    this.toastText.setText(message);
    this.toastText.setColor(colorHex);
    this.toastText.setVisible(true);
    this.toastTimerMs = 2200;
  }

  private retryCurrentLevel(): void {
    if (this.transitioning) {
      return;
    }
    this.transitioning = true;
    store.incrementRetriesUsed(1);
    store.startLevel(this.resolvedData.level, this.flags.seed ?? (store.seed || 41));
    this.scene.start(SCENE_KEYS.WAREHOUSE);
  }

  private playAgainFromStart(): void {
    if (this.transitioning) {
      return;
    }
    this.transitioning = true;
    store.startRun(1, this.flags.seed ?? 41);
    this.scene.start(SCENE_KEYS.WAREHOUSE);
  }

  private returnToTitle(): void {
    if (this.transitioning) {
      return;
    }
    this.transitioning = true;
    this.scene.start(SCENE_KEYS.TITLE);
  }

  private bindInputs(): void {
    const keyboard = this.input.keyboard;
    if (keyboard) {
      this.leftKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT, false);
      this.rightKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT, false);
      this.upKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.UP, false);
      this.downKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN, false);
      this.aKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A, false);
      this.dKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D, false);
      this.wKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W, false);
      this.sKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S, false);
      this.enterKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER, false);
      this.spaceKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE, false);

      this.prevLeftDown = this.leftKey.isDown || this.aKey.isDown;
      this.prevRightDown = this.rightKey.isDown || this.dKey.isDown;
      this.prevUpDown = this.upKey.isDown || this.wKey.isDown;
      this.prevDownDown = this.downKey.isDown || this.sKey.isDown;
      this.prevEnterDown = this.enterKey.isDown;
      this.prevSpaceDown = this.spaceKey.isDown;

      this.leftKey.on('down', this.onMovePrev);
      this.aKey.on('down', this.onMovePrev);
      this.upKey.on('down', this.onMovePrev);
      this.wKey.on('down', this.onMovePrev);
      this.rightKey.on('down', this.onMoveNext);
      this.dKey.on('down', this.onMoveNext);
      this.downKey.on('down', this.onMoveNext);
      this.sKey.on('down', this.onMoveNext);
      this.enterKey.on('down', this.onConfirmDown);
      this.spaceKey.on('down', this.onConfirmDown);
    }

    this.input.on('pointerdown', this.onPointerReveal);
  }

  private teardownScene(): void {
    this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.onPostUpdate);

    this.leftKey?.off('down', this.onMovePrev);
    this.aKey?.off('down', this.onMovePrev);
    this.upKey?.off('down', this.onMovePrev);
    this.wKey?.off('down', this.onMovePrev);
    this.rightKey?.off('down', this.onMoveNext);
    this.dKey?.off('down', this.onMoveNext);
    this.downKey?.off('down', this.onMoveNext);
    this.sKey?.off('down', this.onMoveNext);
    this.enterKey?.off('down', this.onConfirmDown);
    this.spaceKey?.off('down', this.onConfirmDown);
    this.input.off('pointerdown', this.onPointerReveal);

    this.leftKey = null;
    this.rightKey = null;
    this.upKey = null;
    this.downKey = null;
    this.aKey = null;
    this.dKey = null;
    this.wKey = null;
    this.sKey = null;
    this.enterKey = null;
    this.spaceKey = null;

    this.paperGfx = null;
    this.toastText = null;
    this.receiptLineTexts = [];
    this.footerButtons.length = 0;
    this.initData = null;
    this.receiptInput = null;
  }
}
