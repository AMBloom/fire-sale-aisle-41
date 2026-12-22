import Phaser from 'phaser';
import { readFlags, type AppFlags } from '../../app/flags.ts';
import { eventBus } from '../../state/eventBus.ts';
import { store } from '../../state/store.ts';
import { SPRITE_KEYS } from '../art/assetKeys.ts';
import { PALETTE, toColorNumber } from '../art/palette.ts';
import type { DialogueRequest, DialogueSpeaker } from '../data/types.ts';
import { SCENE_KEYS } from './keys.ts';

const MONO_FONT = '"Courier New", Courier, monospace';
const CHARS_PER_SEC = 65;
const FORTY_TYPEWRITER_DELAY_SEC = 0.16;
const FORTY_JIGGLE_DURATION_SEC = 0.18;
const FORTY_JIGGLE_OFFSETS: readonly (readonly [number, number])[] = [
  [2, -1],
  [-2, 1],
  [1, -1],
  [-1, 1],
  [1, 0],
  [0, 0],
];

const BOX_CX = 480;
const BOX_CY = 446;
const BOX_WIDTH = 880;
const BOX_HEIGHT = 148;
const BOX_LEFT = Math.round(BOX_CX - BOX_WIDTH / 2); // 40
const BOX_TOP = Math.round(BOX_CY - BOX_HEIGHT / 2); // 372

const PORTRAIT_CX = 108;
const PORTRAIT_CY = 446;
const PORTRAIT_FRAME_SIZE = 100;
const PORTRAIT_INNER_SIZE = 96;
const PORTRAIT_LEFT = Math.round(PORTRAIT_CX - PORTRAIT_INNER_SIZE / 2); // 60
const PORTRAIT_TOP = Math.round(PORTRAIT_CY - PORTRAIT_INNER_SIZE / 2); // 398

const TEXT_X = 176;
const TEXT_Y = 396;
const TEXT_WRAP_WIDTH = 716;
const PROMPT_X = 900;
const PROMPT_Y = 502;

function defaultSpeakerName(speaker: DialogueSpeaker): string {
  switch (speaker) {
    case 'forty':
      return 'FORTY // WAREHOUSE PA';
    case 'elder':
      return 'SAMPLE ELDER GLADYS';
    case 'brandon':
      return 'BRANDON // ASPIRING CAT FARMER';
  }
}

function defaultPortraitKey(speaker: DialogueSpeaker): string {
  switch (speaker) {
    case 'forty':
      return SPRITE_KEYS.portraitForty;
    case 'elder':
      return SPRITE_KEYS.portraitElder;
    case 'brandon':
      return SPRITE_KEYS.portraitBrandon;
  }
}

function speakerBezelColor(speaker: DialogueSpeaker): string {
  switch (speaker) {
    case 'forty':
      return PALETTE.crtGreen;
    case 'elder':
      return PALETTE.amberGold;
    case 'brandon':
      return PALETTE.steelMid;
  }
}

function formatNameplate(rawName: string, speaker: DialogueSpeaker): string {
  const trimmed = rawName.trim();
  const base = trimmed.length > 0 ? trimmed.toUpperCase() : defaultSpeakerName(speaker);
  if (base.startsWith('[') && base.endsWith(']')) {
    return base;
  }
  return `[ ${base} ]`;
}

/**
 * Modal bottom-third retro dialogue box for Forty's PA intercom and Sample Elder encounters.
 * Pauses gameplay cleanly via `store.setDialoguePaused` and emits DIALOGUE_PAUSE / DIALOGUE_RESUME.
 */
export class DialogueScene extends Phaser.Scene {
  private initData: DialogueRequest | null = null;
  private request: DialogueRequest | null = null;
  private flags: AppFlags = readFlags('');

  private lines: readonly string[] = [];
  private currentLineIndex = 0;
  private revealedChars = 0;
  private charAccumulator = 0;
  private isLineComplete = false;
  private closing = false;
  private canAcceptInput = false;
  private elapsedSec = 0;
  private blinkElapsedSec = 0;
  private typewriterDelayRemainingSec = 0;
  private jiggleElapsedSec = FORTY_JIGGLE_DURATION_SEC;

  private dialogueContainer: Phaser.GameObjects.Container | null = null;
  private scanlineGraphics: Phaser.GameObjects.Graphics | null = null;
  private bodyText: Phaser.GameObjects.Text | null = null;
  private promptText: Phaser.GameObjects.Text | null = null;

  private enterKey: Phaser.Input.Keyboard.Key | null = null;
  private spaceKey: Phaser.Input.Keyboard.Key | null = null;
  private prevEnterDown = false;
  private prevSpaceDown = false;
  private pendingEnterPress = false;
  private pendingSpacePress = false;
  private pendingPointerPress = false;

  private readonly onEnterDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (event?.repeat || this.prevEnterDown || !this.canAcceptInput) {
      return;
    }
    this.pendingEnterPress = true;
  };

  private readonly onSpaceDown = (_key: Phaser.Input.Keyboard.Key, event?: KeyboardEvent): void => {
    if (event?.repeat || this.prevSpaceDown || !this.canAcceptInput) {
      return;
    }
    this.pendingSpacePress = true;
  };

  private readonly onPointerDown = (): void => {
    if (!this.canAcceptInput) {
      return;
    }
    this.pendingPointerPress = true;
  };

  private readonly onPostUpdate = (): void => {
    this.canAcceptInput = true;
  };

  constructor() {
    super({ key: SCENE_KEYS.DIALOGUE });
  }

  init(data?: DialogueRequest): void {
    this.initData = data ?? null;
  }

  create(data?: DialogueRequest): void {
    this.resetRuntimeState();

    const incoming = data ?? this.initData;
    if (!incoming || !Array.isArray(incoming.lines) || incoming.lines.length === 0) {
      store.setDialoguePaused(false);
      this.scene.stop();
      return;
    }

    this.flags = (this.registry.get('appFlags') as AppFlags | undefined) ?? readFlags();
    this.request = incoming;
    this.lines = incoming.lines;

    store.setDialoguePaused(true);
    eventBus.emit('DIALOGUE_PAUSE', { speaker: incoming.speaker });

    this.buildDialogueUi(incoming);
    this.bindInputListeners();
    if (incoming.speaker === 'forty' && !this.flags.reducedMotion) {
      this.jiggleElapsedSec = 0;
    }
    this.beginLine(0);

    this.events.once(Phaser.Scenes.Events.POST_UPDATE, this.onPostUpdate);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.teardownScene();
    });
  }

  update(_time: number, delta: number): void {
    if (this.closing || this.lines.length === 0) {
      return;
    }

    const dtSec = Math.min(0.1, Math.max(0, delta / 1000));
    this.elapsedSec += dtSec;

    // Pulse CRT scanlines on Forty's portrait unless reducedMotion is enabled.
    if (this.scanlineGraphics && !this.flags.reducedMotion) {
      const pulseAlpha = 0.65 + 0.35 * Math.sin(this.elapsedSec * 4.5);
      this.scanlineGraphics.setAlpha(pulseAlpha);
    }

    // Damped integer-pixel PA speaker jiggle synced to Forty's squawk.
    if (this.dialogueContainer && this.jiggleElapsedSec < FORTY_JIGGLE_DURATION_SEC) {
      this.jiggleElapsedSec += dtSec;
      const progress = Math.min(1, this.jiggleElapsedSec / FORTY_JIGGLE_DURATION_SEC);
      const stepIndex = Math.min(
        FORTY_JIGGLE_OFFSETS.length - 1,
        Math.floor(progress * FORTY_JIGGLE_OFFSETS.length),
      );
      const [ox, oy] = FORTY_JIGGLE_OFFSETS[stepIndex] ?? [0, 0];
      if (this.jiggleElapsedSec >= FORTY_JIGGLE_DURATION_SEC) {
        this.dialogueContainer.setPosition(0, 0);
      } else {
        this.dialogueContainer.setPosition(ox, oy);
      }
    }

    // Consume keyboard/pointer inputs with strict held-key edge guarding.
    const enterDown = this.enterKey?.isDown ?? false;
    const spaceDown = this.spaceKey?.isDown ?? false;
    const enterEdge = enterDown && !this.prevEnterDown;
    const spaceEdge = spaceDown && !this.prevSpaceDown;

    const triggered =
      this.canAcceptInput &&
      (this.pendingEnterPress ||
        this.pendingSpacePress ||
        this.pendingPointerPress ||
        enterEdge ||
        spaceEdge);

    this.pendingEnterPress = false;
    this.pendingSpacePress = false;
    this.pendingPointerPress = false;
    this.prevEnterDown = enterDown;
    this.prevSpaceDown = spaceDown;

    if (triggered) {
      this.handleAdvanceInput();
      if (this.closing) {
        return;
      }
    }

    // Advance typewriter reveal (briefly delayed on Forty's line 0 so the PA squawk lands cleanly).
    const currentLine = this.lines[this.currentLineIndex] ?? '';
    if (!this.isLineComplete) {
      if (this.flags.reducedMotion) {
        this.completeCurrentLine();
      } else if (this.typewriterDelayRemainingSec > 0) {
        this.typewriterDelayRemainingSec = Math.max(0, this.typewriterDelayRemainingSec - dtSec);
      } else {
        this.charAccumulator += dtSec * CHARS_PER_SEC;
        const nextChars = Math.min(currentLine.length, Math.floor(this.charAccumulator));
        if (nextChars > this.revealedChars) {
          const prevChars = this.revealedChars;
          this.revealedChars = nextChars;
          this.bodyText?.setText(currentLine.slice(0, this.revealedChars));
          const newlyRevealed = currentLine.slice(prevChars, nextChars);
          if (/[A-Za-z0-9]/.test(newlyRevealed)) {
            eventBus.emit('DIALOGUE_BLIP', {
              speaker: this.request?.speaker ?? 'forty',
              charIndex: nextChars - 1,
            });
          }
        }
        if (this.revealedChars >= currentLine.length) {
          this.completeCurrentLine();
        }
      }
    } else if (this.promptText) {
      this.blinkElapsedSec += dtSec;
      if (this.flags.reducedMotion) {
        this.promptText.setVisible(true);
      } else {
        const blinkOn = Math.floor(this.blinkElapsedSec * 2.5) % 2 === 0;
        this.promptText.setVisible(blinkOn);
      }
    }
  }

  private resetRuntimeState(): void {
    this.request = null;
    this.lines = [];
    this.currentLineIndex = 0;
    this.revealedChars = 0;
    this.charAccumulator = 0;
    this.isLineComplete = false;
    this.closing = false;
    this.canAcceptInput = false;
    this.elapsedSec = 0;
    this.blinkElapsedSec = 0;
    this.typewriterDelayRemainingSec = 0;
    this.jiggleElapsedSec = FORTY_JIGGLE_DURATION_SEC;
    this.prevEnterDown = false;
    this.prevSpaceDown = false;
    this.pendingEnterPress = false;
    this.pendingSpacePress = false;
    this.pendingPointerPress = false;
  }

  private buildDialogueUi(req: DialogueRequest): void {
    const bezelHex = speakerBezelColor(req.speaker);
    const bezelNum = toColorNumber(bezelHex);
    const outlineNum = toColorNumber(PALETTE.outline);
    const rackDeepNum = toColorNumber(PALETTE.rackDeep);
    const voidNum = toColorNumber(PALETTE.voidBlack);

    const boxGfx = this.add.graphics().setDepth(100);

    // Outer double-bordered retro box (cx=480, cy=446, width=880, height=148).
    boxGfx.fillStyle(outlineNum, 1);
    boxGfx.fillRect(BOX_LEFT, BOX_TOP, BOX_WIDTH, BOX_HEIGHT);

    boxGfx.fillStyle(bezelNum, 1);
    boxGfx.fillRect(BOX_LEFT + 4, BOX_TOP + 4, BOX_WIDTH - 8, BOX_HEIGHT - 8);

    boxGfx.fillStyle(outlineNum, 1);
    boxGfx.fillRect(BOX_LEFT + 8, BOX_TOP + 8, BOX_WIDTH - 16, BOX_HEIGHT - 16);

    boxGfx.fillStyle(rackDeepNum, 1);
    boxGfx.fillRect(BOX_LEFT + 10, BOX_TOP + 10, BOX_WIDTH - 20, BOX_HEIGHT - 20);

    // Left portrait recessed frame centered at (108, 446).
    const frameLeft = Math.round(PORTRAIT_CX - PORTRAIT_FRAME_SIZE / 2);
    const frameTop = Math.round(PORTRAIT_CY - PORTRAIT_FRAME_SIZE / 2);
    boxGfx.fillStyle(bezelNum, 1);
    boxGfx.fillRect(frameLeft - 2, frameTop - 2, PORTRAIT_FRAME_SIZE + 4, PORTRAIT_FRAME_SIZE + 4);
    boxGfx.fillStyle(outlineNum, 1);
    boxGfx.fillRect(frameLeft, frameTop, PORTRAIT_FRAME_SIZE, PORTRAIT_FRAME_SIZE);
    boxGfx.fillStyle(voidNum, 1);
    boxGfx.fillRect(PORTRAIT_LEFT, PORTRAIT_TOP, PORTRAIT_INNER_SIZE, PORTRAIT_INNER_SIZE);

    const requestedKey = req.portraitKey;
    const portraitKey =
      requestedKey && this.textures.exists(requestedKey) ? requestedKey : defaultPortraitKey(req.speaker);

    const containerChildren: Phaser.GameObjects.GameObject[] = [boxGfx];

    if (this.textures.exists(portraitKey)) {
      containerChildren.push(this.add.image(PORTRAIT_CX, PORTRAIT_CY, portraitKey).setScale(2));
    }

    // Subtle green CRT scanlines over Forty's intercom portrait.
    if (req.speaker === 'forty') {
      const scanGfx = this.add.graphics();
      this.scanlineGraphics = scanGfx;
      scanGfx.fillStyle(toColorNumber(PALETTE.crtBrightGreen), 0.16);
      for (let y = PORTRAIT_TOP; y < PORTRAIT_TOP + PORTRAIT_INNER_SIZE; y += 4) {
        scanGfx.fillRect(PORTRAIT_LEFT, y, PORTRAIT_INNER_SIZE, 2);
      }
      scanGfx.lineStyle(2, toColorNumber(PALETTE.crtGreen), 0.45);
      scanGfx.strokeRect(PORTRAIT_LEFT, PORTRAIT_TOP, PORTRAIT_INNER_SIZE, PORTRAIT_INNER_SIZE);
      containerChildren.push(scanGfx);
    }

    // Speaker nameplate pill straddling the top bezel.
    const label = formatNameplate(req.speakerName, req.speaker);
    const nameText = this.add
      .text(182, BOX_TOP, label, {
        fontFamily: MONO_FONT,
        fontSize: '13px',
        fontStyle: 'bold',
        color: req.speaker === 'elder' ? PALETTE.amberGold : PALETTE.crtBrightGreen,
      })
      .setOrigin(0, 0.5);
    containerChildren.push(nameText);

    const pillW = Math.max(180, Math.round(nameText.width) + 20);
    const pillH = 24;
    const pillLeft = 172;
    const pillTop = Math.round(BOX_TOP - pillH / 2);

    boxGfx.fillStyle(outlineNum, 1);
    boxGfx.fillRect(pillLeft, pillTop, pillW, pillH);
    boxGfx.fillStyle(bezelNum, 1);
    boxGfx.fillRect(pillLeft + 2, pillTop + 2, pillW - 4, pillH - 4);
    boxGfx.fillStyle(voidNum, 1);
    boxGfx.fillRect(pillLeft + 4, pillTop + 4, pillW - 8, pillH - 8);

    // Dialogue body text.
    this.bodyText = this.add
      .text(TEXT_X, TEXT_Y, '', {
        fontFamily: MONO_FONT,
        fontSize: '18px',
        color: PALETTE.paperWhite,
        wordWrap: { width: TEXT_WRAP_WIDTH },
        lineSpacing: 6,
      })
      .setOrigin(0, 0);
    containerChildren.push(this.bodyText);

    // Bottom-right advance prompt.
    this.promptText = this.add
      .text(PROMPT_X, PROMPT_Y, '[ENTER / SPACE / CLICK]', {
        fontFamily: MONO_FONT,
        fontSize: '12px',
        fontStyle: 'bold',
        color: req.speaker === 'elder' ? PALETTE.flameGold : PALETTE.crtMint,
      })
      .setOrigin(1, 1)
      .setVisible(false);
    containerChildren.push(this.promptText);

    this.dialogueContainer = this.add.container(0, 0, containerChildren).setDepth(100);
  }

  private bindInputListeners(): void {
    const keyboard = this.input.keyboard;
    if (keyboard) {
      this.enterKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER, false);
      this.spaceKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE, false);
      this.prevEnterDown = this.enterKey.isDown;
      this.prevSpaceDown = this.spaceKey.isDown;
      this.enterKey.on('down', this.onEnterDown);
      this.spaceKey.on('down', this.onSpaceDown);
    }

    this.input.on('pointerdown', this.onPointerDown);
  }

  private beginLine(index: number): void {
    this.currentLineIndex = index;
    const line = this.lines[index] ?? '';
    this.charAccumulator = 0;
    this.blinkElapsedSec = 0;

    if (this.flags.reducedMotion || line.length === 0) {
      this.completeCurrentLine();
      return;
    }

    this.revealedChars = 0;
    this.typewriterDelayRemainingSec =
      index === 0 && this.request?.speaker === 'forty' ? FORTY_TYPEWRITER_DELAY_SEC : 0;
    this.isLineComplete = false;
    this.bodyText?.setText('');
    this.promptText?.setVisible(false);
  }

  private completeCurrentLine(): void {
    const line = this.lines[this.currentLineIndex] ?? '';
    this.revealedChars = line.length;
    this.charAccumulator = line.length;
    this.typewriterDelayRemainingSec = 0;
    this.isLineComplete = true;
    this.blinkElapsedSec = 0;
    this.bodyText?.setText(line);
    this.promptText?.setVisible(true);
  }

  private handleAdvanceInput(): void {
    if (this.closing) {
      return;
    }
    if (!this.isLineComplete) {
      this.completeCurrentLine();
      return;
    }
    if (this.currentLineIndex + 1 < this.lines.length) {
      this.beginLine(this.currentLineIndex + 1);
      return;
    }
    this.closeDialogue();
  }

  private closeDialogue(): void {
    if (this.closing) {
      return;
    }
    this.closing = true;

    const speaker = this.request?.speaker ?? 'forty';
    const onComplete = this.request?.onComplete;

    store.setDialoguePaused(false);
    eventBus.emit('DIALOGUE_RESUME', { speaker });
    onComplete?.();
    this.scene.stop();
  }

  private teardownScene(): void {
    this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.onPostUpdate);
    this.enterKey?.off('down', this.onEnterDown);
    this.spaceKey?.off('down', this.onSpaceDown);
    this.input.off('pointerdown', this.onPointerDown);

    this.enterKey = null;
    this.spaceKey = null;

    if (store.isDialoguePaused) {
      store.setDialoguePaused(false);
    }

    this.dialogueContainer?.setPosition(0, 0);
    this.dialogueContainer = null;
    this.scanlineGraphics = null;
    this.bodyText = null;
    this.promptText = null;
    this.request = null;
    this.initData = null;
  }
}
