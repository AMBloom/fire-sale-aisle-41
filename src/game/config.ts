import Phaser from 'phaser';
import { PALETTE } from './art/palette.ts';
import { BootScene } from './scenes/BootScene.ts';
import { DialogueScene } from './scenes/DialogueScene.ts';
import { EndScene } from './scenes/EndScene.ts';
import { HudScene } from './scenes/HudScene.ts';
import { PauseScene } from './scenes/PauseScene.ts';
import { TitleScene } from './scenes/TitleScene.ts';
import { WarehouseScene } from './scenes/WarehouseScene.ts';

export const GAME_WIDTH = 960;
export const GAME_HEIGHT = 540;

/**
 * Builds the Phaser 4 GameConfig locked to a crisp 960x540 integer pixel viewport.
 */
export function createGameConfig(
  parent: HTMLElement | string,
  preBoot?: (game: Phaser.Game) => void,
): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.AUTO,
    parent,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    backgroundColor: PALETTE.outline,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    render: {
      pixelArt: true,
      antialias: false,
      antialiasGL: false,
      roundPixels: true,
    },
    audio: {
      noAudio: true,
    },
    callbacks: preBoot ? { preBoot } : undefined,
    scene: [BootScene, TitleScene, WarehouseScene, HudScene, DialogueScene, PauseScene, EndScene],
  };
}
