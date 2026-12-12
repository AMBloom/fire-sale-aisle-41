import { GAME_HEIGHT, GAME_WIDTH } from '../viewport.ts';

/**
 * Screen-space layout of the always-on HUD panels, shared by `HudScene` (which draws them) and
 * `WarehouseScene` (which pads its camera so the HUD never hides the maze's outer fire lanes, #20).
 *
 * Kept free of Phaser so tests can import it.
 */

// Region 1: Top-Left Member Panel
export const MEMBER_X = 10;
export const MEMBER_Y = 8;
export const MEMBER_W = 274;
export const MEMBER_H = 72;

// Region 2: Top-Center Legal Notepad
export const NOTEPAD_CX = 492;
export const NOTEPAD_W = 290;
/** Rows on the notepad: one per shopping list item, so at least the most a level offers. */
export const NOTEPAD_ROWS = 3;
export const NOTEPAD_ROW_H = 17;
export const NOTEPAD_H = 18 + NOTEPAD_ROWS * NOTEPAD_ROW_H; // 69
export const NOTEPAD_X = Math.round(NOTEPAD_CX - NOTEPAD_W / 2); // 347
export const NOTEPAD_Y = 8;

// Region 3: Top-Right Store Directory Minimap, with the pause button under it
export const MINIMAP_PANEL_X = 766;
export const MINIMAP_PANEL_Y = 8;
export const MINIMAP_PANEL_W = 184;
export const MINIMAP_PANEL_H = 156;
export const PAUSE_BUTTON_GAP = 6;
export const PAUSE_BUTTON_H = 24;

// Region 4: Bottom-Left Cooldown Bars
export const COOLDOWN_X = 10;
export const COOLDOWN_Y = 468;
export const COOLDOWN_W = 236;
export const COOLDOWN_H = 64;

// Region 5: Bottom-Right Audio Control Pill
export const AUDIO_PILL_X = 726;
export const AUDIO_PILL_Y = 498;
export const AUDIO_PILL_DEBUG_Y = 472;
export const AUDIO_PILL_W = 224;
export const AUDIO_PILL_H = 34;

export type ScreenEdge = 'top' | 'right' | 'bottom' | 'left';

export interface HudPanelRect {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** The screen edge this panel is pushed against; the camera pads that edge by the panel's depth. */
  readonly edge: ScreenEdge;
}

export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export interface CameraBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The panels that are always on screen during play. Sample-buff pills (under the notepad) are left
 * out: they show only while a buff runs. The minimap column counts against the right edge rather
 * than the top, so the top padding stays the badge's height rather than the minimap's.
 */
export const HUD_PANELS: readonly HudPanelRect[] = [
  { id: 'member', x: MEMBER_X, y: MEMBER_Y, w: MEMBER_W, h: MEMBER_H, edge: 'top' },
  { id: 'notepad', x: NOTEPAD_X, y: NOTEPAD_Y, w: NOTEPAD_W, h: NOTEPAD_H, edge: 'top' },
  {
    id: 'minimap',
    x: MINIMAP_PANEL_X,
    y: MINIMAP_PANEL_Y,
    w: MINIMAP_PANEL_W,
    h: MINIMAP_PANEL_H + PAUSE_BUTTON_GAP + PAUSE_BUTTON_H,
    edge: 'right',
  },
  { id: 'cooldowns', x: COOLDOWN_X, y: COOLDOWN_Y, w: COOLDOWN_W, h: COOLDOWN_H, edge: 'bottom' },
  { id: 'audio', x: AUDIO_PILL_X, y: AUDIO_PILL_Y, w: AUDIO_PILL_W, h: AUDIO_PILL_H, edge: 'bottom' },
];

/** How deep `panel` reaches into the screen from its edge. */
function depthFromEdge(panel: HudPanelRect): number {
  switch (panel.edge) {
    case 'top':
      return panel.y + panel.h;
    case 'bottom':
      return GAME_HEIGHT - panel.y;
    case 'left':
      return panel.x + panel.w;
    case 'right':
      return GAME_WIDTH - panel.x;
  }
}

/** Per-edge padding: the deepest panel pushed against each edge. */
export function computeHudSafeInsets(panels: readonly HudPanelRect[] = HUD_PANELS): Insets {
  const insets = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const panel of panels) {
    insets[panel.edge] = Math.max(insets[panel.edge], depthFromEdge(panel));
  }
  return insets;
}

export const HUD_SAFE_INSETS: Insets = computeHudSafeInsets();

/**
 * Camera bounds for a world of `worldWidth × worldHeight` px: the world grown by `insets` on each
 * side, so the camera can scroll its outermost tiles out from under the HUD. A padded world smaller
 * than the viewport is centred in it, as before. Integers only.
 */
export function computePaddedCameraBounds(
  worldWidth: number,
  worldHeight: number,
  insets: Insets = HUD_SAFE_INSETS,
): CameraBounds {
  const axis = (size: number, before: number, after: number, viewport: number): [number, number] => {
    const padded = size + before + after;
    if (padded >= viewport) {
      return [0 - before, padded];
    }
    return [0 - before - Math.round((viewport - padded) / 2), viewport];
  };
  const [x, width] = axis(worldWidth, insets.left, insets.right, GAME_WIDTH);
  const [y, height] = axis(worldHeight, insets.top, insets.bottom, GAME_HEIGHT);
  return { x, y, width, height };
}
