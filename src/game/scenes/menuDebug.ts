import type Phaser from 'phaser';

/** What one menu row shows, for the `?test=1` bridge. */
export interface MenuRowDebug {
  readonly text: string;
  readonly color: string;
  readonly y: number;
  /** The row's own `<` `>` buttons, or null if it has none. */
  readonly arrows: {
    readonly visible: boolean;
    readonly leftX: number;
    readonly rightX: number;
    readonly y: number;
  } | null;
}

export interface MenuDebug {
  readonly selected: number;
  readonly rows: readonly MenuRowDebug[];
}

export function describeMenuRow(
  text: Phaser.GameObjects.Text,
  prevArrow: Phaser.GameObjects.Text | null,
  nextArrow: Phaser.GameObjects.Text | null,
): MenuRowDebug {
  return {
    text: text.text,
    color: text.style.color as string,
    y: text.y,
    arrows:
      prevArrow && nextArrow
        ? { visible: prevArrow.visible, leftX: prevArrow.x, rightX: nextArrow.x, y: prevArrow.y }
        : null,
  };
}
