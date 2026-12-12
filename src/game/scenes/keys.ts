export const SCENE_KEYS = {
  BOOT: 'BootScene',
  TITLE: 'TitleScene',
  WAREHOUSE: 'WarehouseScene',
  HUD: 'HudScene',
  DIALOGUE: 'DialogueScene',
  PAUSE: 'PauseScene',
  END: 'EndScene',
} as const;

export type SceneKey = (typeof SCENE_KEYS)[keyof typeof SCENE_KEYS];
