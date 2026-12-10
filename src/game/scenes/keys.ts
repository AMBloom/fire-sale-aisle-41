export const SCENE_KEYS = {
  BOOT: 'BootScene',
  TITLE: 'TitleScene',
} as const;

export type SceneKey = (typeof SCENE_KEYS)[keyof typeof SCENE_KEYS];
