import { describe, expect, it } from 'vitest';
import { Rng } from '../../util/Rng.ts';
import type { CameoSpec } from '../data/cameos.ts';
import { PALETTE } from '../art/palette.ts';
import { selectCameoPlacements, cameoAt, isCameoSolidAt } from './cameoPlacement.ts';
import { fireArrivalSteps, seedInitialFires } from './fireSeeding.ts';
import { applyLandmarkPlacements, selectLandmarkPlacements } from './landmarkPlacement.ts';
import { getLevelBlueprint } from './LevelBlueprints.ts';
import { generateMaze, validateMazeSolvability } from './MazeGenerator.ts';
import { FIRE_STATE, TILE_CODE } from './types.ts';

function makeSpec(overrides: Partial<CameoSpec> = {}): CameoSpec {
  return {
    id: 'test_cameo',
    level: 3,
    placement: 'fast_burn_corner',
    widthTiles: 2,
    heightTiles: 2,
    solid: true,
    spriteKey: 'cameo-test',
    encounterRadiusPx: 60,
    quipCooldownSec: 4.5,
    encounterQuips: ['Line 1', 'Line 2'],
    engulfedQuip: 'This is fine...',
    accentHex: PALETTE.crtMint,
    ...overrides,
  };
}

describe('cameoPlacement (#112)', () => {
  it('places fast_burn_corner deterministically with clearance, solvability, and zero dead ends across Level 3 seeds', () => {
    const bp = getLevelBlueprint(3);
    const spec = makeSpec({ placement: 'fast_burn_corner' });

    for (const seed of [1, 7, 41, 99, 202]) {
      const rootRng = new Rng(seed).fork(`level-${bp.level}`);
      const maze = generateMaze(bp, rootRng.fork('maze'));
      const landmarks = selectLandmarkPlacements(maze, bp, rootRng.fork('landmarks'));
      applyLandmarkPlacements(maze, landmarks);
      const tilesBefore = new Uint8Array(maze.tiles);

      const placementsA = selectCameoPlacements(maze, bp, landmarks, [spec], rootRng.fork('cameos'));
      const rootRngB = new Rng(seed).fork(`level-${bp.level}`);
      const mazeB = generateMaze(bp, rootRngB.fork('maze'));
      const landmarksB = selectLandmarkPlacements(mazeB, bp, rootRngB.fork('landmarks'));
      applyLandmarkPlacements(mazeB, landmarksB);
      const placementsB = selectCameoPlacements(mazeB, bp, landmarksB, [spec], rootRngB.fork('cameos'));

      expect(placementsA).toEqual(placementsB);
      expect(placementsA).toHaveLength(1);
      expect(maze.tiles).toEqual(tilesBefore);

      const p = placementsA[0];
      // Clean interior floor tiles only.
      for (let dr = 0; dr < p.heightTiles; dr += 1) {
        for (let dc = 0; dc < p.widthTiles; dc += 1) {
          const col = p.col + dc;
          const row = p.row + dr;
          expect(maze.tiles[row * maze.cols + col]).toBe(TILE_CODE.FLOOR);
          expect(isCameoSolidAt(col, row, placementsA)).toBe(true);
          expect(cameoAt(col, row, placementsA)?.cameoId).toBe(spec.id);
        }
      }

      // >= 1 tile clearance from spawn, cake, anchors, and landmarks.
      for (const anchor of maze.candidateAnchors) {
        for (let dr = 0; dr < p.heightTiles; dr += 1) {
          for (let dc = 0; dc < p.widthTiles; dc += 1) {
            expect(
              Math.max(Math.abs(p.col + dc - anchor.col), Math.abs(p.row + dr - anchor.row)),
            ).toBeGreaterThan(1);
          }
        }
      }
      for (const lm of landmarks) {
        const separated =
          p.col >= lm.col + lm.widthTiles + 1 ||
          p.col + p.widthTiles + 1 <= lm.col ||
          p.row >= lm.row + lm.heightTiles + 1 ||
          p.row + p.heightTiles + 1 <= lm.row;
        expect(separated).toBe(true);
      }

      // Combined solid grid keeps spawn -> cake and all anchors solvable.
      const combinedIsSolid = (col: number, row: number): boolean =>
        maze.isSolid(col, row) || isCameoSolidAt(col, row, placementsA);
      const validation = validateMazeSolvability({ ...maze, isSolid: combinedIsSolid });
      expect(validation.solvable).toBe(true);
      expect(validation.unreachableAnchors).toEqual([]);

      // Verify fast_burn_corner does not start already engulfed in FLAME on frame 0 and sits near fire arrival.
      const probeSeeds = seedInitialFires(
        maze,
        bp,
        new Rng(seed).fork(`level-${bp.level}`).fork('cameos').fork('fire-probe'),
      );
      const initialFlames = new Set(probeSeeds.filter((s) => s.state === FIRE_STATE.FLAME).map((s) => s.idx));
      for (let row = p.row - 1; row <= p.row + p.heightTiles; row += 1) {
        for (let col = p.col - 1; col <= p.col + p.widthTiles; col += 1) {
          expect(initialFlames.has(row * maze.cols + col)).toBe(false);
        }
      }
      const steps = fireArrivalSteps(maze, probeSeeds);
      let minStep = Infinity;
      for (let dr = 0; dr < p.heightTiles; dr += 1) {
        for (let dc = 0; dc < p.widthTiles; dc += 1) {
          const s = steps[(p.row + dr) * maze.cols + (p.col + dc)];
          if (s >= 0 && s < minStep) minStep = s;
        }
      }
      expect(minStep).toBeGreaterThanOrEqual(1);
      expect(minStep).toBeLessThan(12);
    }
  });

  it('supports north_corner, aisle_alcove, and non-solid 1x1 cameos cleanly', () => {
    const bp = getLevelBlueprint(3);
    const rootRng = new Rng(41).fork(`level-${bp.level}`);
    const maze = generateMaze(bp, rootRng.fork('maze'));
    const landmarks = selectLandmarkPlacements(maze, bp, rootRng.fork('landmarks'));
    applyLandmarkPlacements(maze, landmarks);

    const north = makeSpec({
      id: 'north',
      placement: 'north_corner',
      widthTiles: 1,
      heightTiles: 1,
      solid: false,
    });
    const alcove = makeSpec({
      id: 'alcove',
      placement: 'aisle_alcove',
      widthTiles: 1,
      heightTiles: 1,
      solid: true,
    });
    const placements = selectCameoPlacements(maze, bp, landmarks, [north, alcove], rootRng.fork('cameos'));

    expect(placements).toHaveLength(2);
    expect(isCameoSolidAt(placements[0].col, placements[0].row, placements)).toBe(false);
    expect(isCameoSolidAt(placements[1].col, placements[1].row, placements)).toBe(true);
    expect(placements[0].row).toBeLessThan(Math.ceil(maze.rows * 0.35));
  });

  it('returns empty array immediately without consuming rng calls when specs are empty', () => {
    const bp = getLevelBlueprint(1);
    const rootRng = new Rng(41);
    const maze = generateMaze(bp, rootRng.fork('maze'));
    const cameoRng = rootRng.fork('cameos');
    const beforeState = cameoRng.getState();

    expect(selectCameoPlacements(maze, bp, [], [], cameoRng)).toEqual([]);
    expect(cameoRng.getState()).toBe(beforeState);
  });
});
