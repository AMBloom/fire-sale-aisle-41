import Phaser from 'phaser';
import type { AudioBridge } from '../../app/audioBridge.ts';
import { readFlags, type AppFlags } from '../../app/flags.ts';
import { eventBus } from '../../state/eventBus.ts';
import { PALETTE } from '../art/palette.ts';
import { BOOT_TEXTURES } from '../art/textureFactory.ts';
import { SCENE_KEYS } from './keys.ts';

const MONO_FONT = '"Courier New", Courier, monospace';

/**
 * Sprint 0 placeholder title card verifying crisp 960x540 pixel rendering,
 * master palette & Brandon v1.1 swatches, URL flags, and gesture-gated Web Audio unlock.
 */
export class TitleScene extends Phaser.Scene {
  private audioStatusText: Phaser.GameObjects.Text | null = null;
  private unsubscribeAudio: (() => void) | null = null;

  constructor() {
    super({ key: SCENE_KEYS.TITLE });
  }

  create(): void {
    const width = 960;
    const height = 540;
    const centerX = Math.round(width / 2);
    const centerY = Math.round(height / 2);

    const flags = (this.registry.get('appFlags') as AppFlags | undefined) ?? readFlags();
    const audioBridge = this.registry.get('audioBridge') as AudioBridge | undefined;

    this.add.tileSprite(centerX, centerY, width, height, BOOT_TEXTURES.floorTile);
    this.add.image(centerX, centerY, BOOT_TEXTURES.panelFrame);

    // Header emblems & main Sprint 0 boot banner.
    this.add.image(144, 96, BOOT_TEXTURES.flameEmblem).setScale(2);
    this.add.image(816, 96, BOOT_TEXTURES.flameEmblem).setScale(2);

    this.add
      .text(centerX, 96, 'FIRE SALE: AISLE 41 — SPRINT 0 BOOT OK', {
        fontFamily: MONO_FONT,
        fontSize: '20px',
        fontStyle: 'bold',
        color: PALETTE.flameGold,
      })
      .setOrigin(0.5);

    this.add
      .text(centerX, 152, 'WAREHOUSE #41  //  960x540 INTEGER PIXEL SHELL', {
        fontFamily: MONO_FONT,
        fontSize: '14px',
        color: PALETTE.steelLight,
      })
      .setOrigin(0.5);

    // Master palette strip.
    this.add
      .text(centerX, 198, 'MASTER PALETTE (48 COLORS)', {
        fontFamily: MONO_FONT,
        fontSize: '12px',
        color: PALETTE.concreteHighlight,
      })
      .setOrigin(0.5);
    this.add.image(centerX, 220, BOOT_TEXTURES.paletteStrip);

    // Brandon v1.1 calibrated swatch strip.
    this.add
      .text(centerX, 266, 'BRANDON v1.1 RAMP (SKIN / HAIR / HENLEY / JOGGERS / SNEAKERS L+R)', {
        fontFamily: MONO_FONT,
        fontSize: '12px',
        color: PALETTE.brandonHenleyHighlight,
      })
      .setOrigin(0.5);
    this.add.image(centerX, 294, BOOT_TEXTURES.brandonSwatchCard).setScale(1.5);

    // Current URL flag readout (?level / ?debug / ?seed).
    const flagSummary = [
      `LEVEL: ${flags.level}`,
      `DEBUG: ${flags.debug ? 'ON' : 'OFF'}`,
      `SEED: ${flags.seed === null ? 'AUTO' : String(flags.seed)}`,
      `TEST: ${flags.test ? '1' : '0'}`,
    ].join('   |   ');

    this.add
      .text(centerX, 354, flagSummary, {
        fontFamily: MONO_FONT,
        fontSize: '14px',
        color: PALETTE.crtMint,
      })
      .setOrigin(0.5);

    // Gesture-gated audio unlock indicator.
    const alreadyUnlocked = audioBridge?.isUnlocked() ?? false;
    this.audioStatusText = this.add
      .text(centerX, 416, alreadyUnlocked ? 'AUDIO UNLOCKED' : 'PRESS ANY KEY OR CLICK TO UNLOCK AUDIO', {
        fontFamily: MONO_FONT,
        fontSize: '16px',
        fontStyle: 'bold',
        color: alreadyUnlocked ? PALETTE.crtBrightGreen : PALETTE.amberGold,
      })
      .setOrigin(0.5);

    this.unsubscribeAudio = eventBus.on('AUDIO_UNLOCKED', ({ state }) => {
      if (state === 'running' || (audioBridge?.isUnlocked() ?? false)) {
        this.setAudioUnlockedVisual();
      }
    });

    const handleGestureUnlock = (): void => {
      if (audioBridge && !audioBridge.isUnlocked()) {
        void audioBridge.unlock();
      }
    };

    this.input.keyboard?.once('keydown', handleGestureUnlock);
    this.input.once('pointerdown', handleGestureUnlock);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubscribeAudio?.();
      this.unsubscribeAudio = null;
      this.audioStatusText = null;
    });
  }

  private setAudioUnlockedVisual(): void {
    if (!this.audioStatusText) {
      return;
    }
    this.audioStatusText.setText('AUDIO UNLOCKED');
    this.audioStatusText.setColor(PALETTE.crtBrightGreen);
  }
}
