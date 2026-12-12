/**
 * Logical viewport size, locked to 960x540 (16:9) by the house rules.
 *
 * Kept in its own leaf module, apart from `config.ts`: `config.ts` imports every scene, so a scene
 * that imported these constants from there formed an import cycle. Under Vite's dev server (native
 * ESM) a scene reading them at module top level hit the temporal dead zone and the page stayed blank.
 */
export const GAME_WIDTH = 960;
export const GAME_HEIGHT = 540;
