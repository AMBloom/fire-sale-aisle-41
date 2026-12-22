import { describe, expect, it } from 'vitest';
import { Rng } from '../../util/Rng.ts';
import { PALETTE } from '../art/palette.ts';
import { CAMEO_SPECS, getCameosForLevel, type CameoSpec } from '../data/cameos.ts';
import { selectCameoPlacements, cameoAt, isCameoSolidAt } from './cameoPlacement.ts';
import { fireArrivalSteps, seedInitialFires } from './fireSeeding.ts';
import { applyLandmarkPlacements, selectLandmarkPlacements } from './landmarkPlacement.ts';
import { getLevelBlueprint } from './LevelBlueprints.ts';
import { generateMaze, validateMazeSolvability } from './MazeGenerator.ts';
import { FIRE_STATE, TILE_CODE, type GridCoord } from './types.ts';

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

const CARDINAL_DIRS: readonly GridCoord[] = [
  { col: 1, row: 0 },
  { col: -1, row: 0 },
  { col: 0, row: 1 },
  { col: 0, row: -1 },
];

const CONFIGURED_LEVELS = [...new Set(CAMEO_SPECS.map((spec) => spec.level))].sort((a, b) => a - b);

describe('cameoPlacement (#112)', () => {
  for (const level of CONFIGURED_LEVELS) {
    const levelSpecs = getCameosForLevel(level);

    it(`places every CAMEO_SPECS entry on level ${level} deterministically with clearance, solvability, and zero dead ends`, () => {
      const bp = getLevelBlueprint(level);

      for (let seed = 1; seed <= 20; seed += 1) {
        const rootRng = new Rng(seed).fork(`level-${bp.level}`);
        const maze = generateMaze(bp, rootRng.fork('maze'));
        const landmarks = selectLandmarkPlacements(maze, bp, rootRng.fork('landmarks'));
        applyLandmarkPlacements(maze, landmarks);
        const tilesBefore = new Uint8Array(maze.tiles);

        const placementsA = selectCameoPlacements(maze, bp, landmarks, levelSpecs, rootRng.fork('cameos'));
        const rootRngB = new Rng(seed).fork(`level-${bp.level}`);
        const mazeB = generateMaze(bp, rootRngB.fork('maze'));
        const landmarksB = selectLandmarkPlacements(mazeB, bp, rootRngB.fork('landmarks'));
        applyLandmarkPlacements(mazeB, landmarksB);
        const placementsB = selectCameoPlacements(mazeB, bp, landmarksB, levelSpecs, rootRngB.fork('cameos'));

        expect(placementsA).toEqual(placementsB);
        expect(placementsA).toHaveLength(levelSpecs.length);
        expect(maze.tiles).toEqual(tilesBefore);

        const combinedIsSolid = (col: number, row: number): boolean =>
          maze.isSolid(col, row) || isCameoSolidAt(col, row, placementsA);
        const validation = validateMazeSolvability({ ...maze, isSolid: combinedIsSolid });
        expect(validation.solvable).toBe(true);
        expect(validation.unreachableAnchors).toEqual([]);

        const probeSeeds = seedInitialFires(
          maze,
          bp,
          new Rng(seed).fork(`level-${bp.level}`).fork('cameos').fork('fire-probe'),
        );
        const initialFlames = new Set(
          probeSeeds.filter((s) => s.state === FIRE_STATE.FLAME).map((s) => s.idx),
        );
        const steps = fireArrivalSteps(maze, probeSeeds);

        for (let i = 0; i < placementsA.length; i += 1) {
          const p = placementsA[i];
          const spec = p.spec;

          // Clean interior floor tiles only.
          for (let dr = 0; dr < p.heightTiles; dr += 1) {
            for (let dc = 0; dc < p.widthTiles; dc += 1) {
              const col = p.col + dc;
              const row = p.row + dr;
              expect(maze.tiles[row * maze.cols + col]).toBe(TILE_CODE.FLOOR);
              expect(isCameoSolidAt(col, row, placementsA)).toBe(spec.solid);
              expect(cameoAt(col, row, placementsA)?.cameoId).toBe(spec.id);
              expect(
                Math.max(Math.abs(col - maze.spawn.col), Math.abs(row - maze.spawn.row)),
              ).toBeGreaterThan(2);
              expect(Math.max(Math.abs(col - maze.cake.col), Math.abs(row - maze.cake.row))).toBeGreaterThan(
                2,
              );
            }
          }

          // >= 1 tile clearance from candidate anchors and landmarks.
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

          // >= 1 tile gap between sibling cameos on the same level.
          for (let j = i + 1; j < placementsA.length; j += 1) {
            const q = placementsA[j];
            const separated =
              p.col >= q.col + q.widthTiles + 1 ||
              p.col + p.widthTiles + 1 <= q.col ||
              p.row >= q.row + q.heightTiles + 1 ||
              p.row + p.heightTiles + 1 <= q.row;
            expect(separated).toBe(true);
          }

          // Solid cameos leave zero local dead ends around their footprint.
          if (spec.solid) {
            for (
              let row = Math.max(1, p.row - 1);
              row <= Math.min(maze.rows - 2, p.row + p.heightTiles);
              row += 1
            ) {
              for (
                let col = Math.max(1, p.col - 1);
                col <= Math.min(maze.cols - 2, p.col + p.widthTiles);
                col += 1
              ) {
                if (combinedIsSolid(col, row)) {
                  continue;
                }
                let walkableNeighbors = 0;
                for (const dir of CARDINAL_DIRS) {
                  if (!combinedIsSolid(col + dir.col, row + dir.row)) {
                    walkableNeighbors += 1;
                  }
                }
                expect(walkableNeighbors).toBeGreaterThanOrEqual(2);
              }
            }
          }

          if (spec.placement === 'fast_burn_corner') {
            for (let row = p.row - 1; row <= p.row + p.heightTiles; row += 1) {
              for (let col = p.col - 1; col <= p.col + p.widthTiles; col += 1) {
                expect(initialFlames.has(row * maze.cols + col)).toBe(false);
              }
            }
            let minStep = Infinity;
            for (let dr = 0; dr < p.heightTiles; dr += 1) {
              for (let dc = 0; dc < p.widthTiles; dc += 1) {
                const s = steps[(p.row + dr) * maze.cols + (p.col + dc)];
                if (s >= 0 && s < minStep) minStep = s;
              }
            }
            expect(minStep).toBeGreaterThanOrEqual(0);
            expect(minStep).toBeLessThan(12);
          }
        }
      }
    }, 30_000);
  }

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
