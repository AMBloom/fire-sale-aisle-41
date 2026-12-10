import Phaser from 'phaser';
import type { AudioBridge } from '../app/audioBridge.ts';
import type { AppFlags } from '../app/flags.ts';
import { createGameConfig } from './config.ts';

export interface GameBootstrapContext {
  readonly appFlags: AppFlags;
  readonly audioBridge: AudioBridge;
}

/**
 * Instantiates the Phaser 4 game instance and seeds shared registry dependencies before BootScene runs.
 */
export function createGame(parent: HTMLElement | string, context: GameBootstrapContext): Phaser.Game {
  const config = createGameConfig(parent, (game) => {
    game.registry.set('appFlags', context.appFlags);
    game.registry.set('audioBridge', context.audioBridge);
  });
  return new Phaser.Game(config);
}
