import type Phaser from 'phaser';
import { EMPTY_SLOT, type PowerUpSlot } from '../data/powerUps.ts';
import type { LevelFailCause } from '../data/types.ts';
import type { Brandon } from '../entities/Brandon.ts';
import type { CameoEntity } from '../entities/CameoEntity.ts';
import type { ForkliftHazard } from '../entities/ForkliftHazard.ts';
import type { PowerUpPickup } from '../entities/PowerUpPickup.ts';
import type { SampleElder } from '../entities/SampleElder.ts';
import type { ShoppingItemPickup } from '../entities/ShoppingItemPickup.ts';
import type { StrayCat } from '../entities/StrayCat.ts';
import { BumpQuipCooldown } from '../systems/bumpQuips.ts';
import type { FireEngine } from '../world/FireEngine.ts';
import type { FireRenderer } from '../world/FireRenderer.ts';
import { getLevelBlueprint } from '../world/LevelBlueprints.ts';
import type { TrackCanvas } from '../world/TrackCanvas.ts';
import type { CameoPlacement } from '../world/cameoPlacement.ts';
import type { LandmarkPlacement } from '../world/landmarkPlacement.ts';
import type { LevelBlueprint, LevelEnvironmentData, MazeData, WorldPoint } from '../world/types.ts';

export type WarehousePlayStatus = 'playing' | 'cleared' | 'failed';

export interface FloatingQuipVisual {
  readonly container: Phaser.GameObjects.Container;
  readonly startY: number;
  elapsedSec: number;
}

/**
 * Everything one warehouse level owns. WarehouseScene builds a fresh one for each level and
 * destroys it whole when the level ends, so a new per-level thing is declared here with its
 * starting value and released in destroy(), and there is no reset list to keep in step.
 */
export class LevelRun {
  level = 1;
  seed = 41;
  status: WarehousePlayStatus = 'playing';
  lastFailCause: LevelFailCause = 'fire';
  elapsedSec = 0;
  autoVictoryTimerSec = -1;
  proximityAccumulatorSec = 0;
  hudSyncAccumulatorSec = 0;
  initialHudSynced = false;
  lastUrgency = 0;

  blueprint: LevelBlueprint = getLevelBlueprint(1);
  maze: MazeData | null = null;
  environment: LevelEnvironmentData | null = null;
  floorSprite: Phaser.GameObjects.TileSprite | null = null;
  floorRt: Phaser.GameObjects.RenderTexture | null = null;
  surfaceOverlayGfx: Phaser.GameObjects.Graphics | null = null;
  sprinklerDropsGfx: Phaser.GameObjects.Graphics | null = null;
  staticTileRt: Phaser.GameObjects.RenderTexture | null = null;
  landmarkSprites: Phaser.GameObjects.Sprite[] = [];
  landmarkPlacements: readonly LandmarkPlacement[] = [];
  readonly bumpQuips = new BumpQuipCooldown();
  bumpQuipCount = 0;
  lastBumpQuip: { landmarkId: string; text: string } | null = null;
  cakeContainer: Phaser.GameObjects.Container | null = null;
  trackCanvas: TrackCanvas | null = null;
  fireEngine: FireEngine | null = null;
  fireRenderer: FireRenderer | null = null;
  brandon: Brandon | null = null;
  forklifts: ForkliftHazard[] = [];
  strayCats: StrayCat[] = [];
  sampleElders: SampleElder[] = [];
  cameos: CameoEntity[] = [];
  cameoPlacements: readonly CameoPlacement[] = [];
  readonly cameoSolidTiles = new Set<number>();
  shoppingPickups: ShoppingItemPickup[] = [];
  powerUpPickups: PowerUpPickup[] = [];
  powerUpSlot: PowerUpSlot = EMPTY_SLOT;
  powerUpUses = 0;
  paletteInverted = false;
  decoy: { point: WorldPoint; remainingSec: number; gfx: Phaser.GameObjects.Graphics } | null = null;
  floatingQuips: FloatingQuipVisual[] = [];
  bannerContainer: Phaser.GameObjects.Container | null = null;
  readonly visitedCells = new Set<number>();

  /** Releases every game object the level made, in the order the scene always tore them down. */
  destroy(): void {
    this.bannerContainer?.destroy();
    for (const quip of this.floatingQuips) {
      quip.container.destroy();
    }
    for (const forklift of this.forklifts) {
      forklift.destroy();
    }
    for (const cat of this.strayCats) {
      cat.destroy();
    }
    for (const elder of this.sampleElders) {
      elder.destroy();
    }
    for (const cameo of this.cameos) {
      cameo.destroy();
    }
    for (const pickup of this.shoppingPickups) {
      pickup.destroy();
    }
    for (const pickup of this.powerUpPickups) {
      pickup.destroy();
    }
    this.decoy?.gfx.destroy();
    this.brandon?.destroy();
    this.sprinklerDropsGfx?.destroy();
    this.fireRenderer?.destroy();
    this.trackCanvas?.destroy();
    this.cakeContainer?.destroy();
    for (const sprite of this.landmarkSprites) {
      sprite.destroy();
    }
    this.staticTileRt?.destroy();
    this.surfaceOverlayGfx?.destroy();
    this.floorRt?.destroy();
    this.floorSprite?.destroy();
  }
}
