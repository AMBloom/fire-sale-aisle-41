import { describe, expect, it } from 'vitest';
import { Rng } from '../../util/Rng.ts';
import { getLevelBlueprint } from './LevelBlueprints.ts';
import { generateMaze } from './MazeGenerator.ts';
import { buildLevelEnvironment } from './environmentBuilder.ts';
import { applyLandmarkPlacements, selectLandmarkPlacements } from './landmarkPlacement.ts';
import { SURFACE_CODE, TILE_CODE, type GridCoord } from './types.ts';

function buildFullLevel(level: number, seed: number) {
  const blueprint = getLevelBlueprint(level);
  const maze = generateMaze(blueprint, new Rng(seed));
  const placements = selectLandmarkPlacements(maze, blueprint, new Rng(seed ^ 0x9e3779b9));
  applyLandmarkPlacements(maze, placements);
  const env = buildLevelEnvironment(maze, blueprint, placements, new Rng(seed ^ 0x85ebca6b));
  return { blueprint, maze, placements, env };
}

function expandRouteSegmentCells(waypoints: readonly GridCoord[]): GridCoord[] {
  const cells: GridCoord[] = [];
  const count = waypoints.length;
  for (let i = 0; i < count; i += 1) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % count];
    const dc = Math.sign(b.col - a.col);
    const dr = Math.sign(b.row - a.row);

    // Must be strictly axis-aligned and non-zero length.
    expect((dc === 0) !== (dr === 0)).toBe(true);

    let c = a.col;
    let r = a.row;
    while (c !== b.col || r !== b.row) {
      cells.push({ col: c, row: r });
      c += dc;
      r += dr;
    }
  }
  return cells;
}

describe('environmentBuilder', () => {
  it('produces deterministic LevelEnvironmentData for identical seeds across all 7 levels', () => {
    for (let level = 1; level <= 7; level += 1) {
      const a = buildFullLevel(level, 4242 + level);
      const b = buildFullLevel(level, 4242 + level);

      expect(Array.from(a.env.surfaces)).toEqual(Array.from(b.env.surfaces));
      expect(a.env.sprinklers).toEqual(b.env.sprinklers);
      expect(a.env.forkliftSpecs).toEqual(b.env.forkliftSpecs);
    }
  });

  it('returns all NORMAL surfaces and empty sprinklers/forklifts for levels 1-4', () => {
    for (let level = 1; level <= 4; level += 1) {
      const { maze, env } = buildFullLevel(level, 100 + level);
      expect(env.surfaces.length).toBe(maze.cols * maze.rows);
      expect(env.surfaces.every((code) => code === SURFACE_CODE.NORMAL)).toBe(true);
      expect(env.sprinklers).toEqual([]);
      expect(env.forkliftSpecs).toEqual([]);
    }
  });

  it('generates non-empty FLAMMABLE_PAPER zones on Level 5 outside spawn and cake clearings', () => {
    for (let seed = 1; seed <= 10; seed += 1) {
      const { maze, env } = buildFullLevel(5, seed);
      let paperCount = 0;

      for (let r = 0; r < maze.rows; r += 1) {
        for (let c = 0; c < maze.cols; c += 1) {
          const code = env.surfaces[r * maze.cols + c];
          if (code === SURFACE_CODE.FLAMMABLE_PAPER) {
            paperCount += 1;
            expect(maze.isSolid(c, r)).toBe(false);
            expect(maze.tiles[r * maze.cols + c]).toBe(TILE_CODE.FLOOR);
            expect(Math.max(Math.abs(c - maze.spawn.col), Math.abs(r - maze.spawn.row))).toBeGreaterThan(1);
            expect(Math.max(Math.abs(c - maze.cake.col), Math.abs(r - maze.cake.row))).toBeGreaterThan(1);
          }
        }
      }

      expect(paperCount).toBeGreaterThan(0);
      expect(env.sprinklers).toEqual([]);
      expect(env.forkliftSpecs).toEqual([]);
    }
  });

  it('generates non-empty ICE patches on Level 6 and keeps spawn 3x3 bay and CLEARING tiles clear', () => {
    for (let seed = 1; seed <= 10; seed += 1) {
      const { maze, env } = buildFullLevel(6, seed);
      let iceCount = 0;

      for (let r = 0; r < maze.rows; r += 1) {
        for (let c = 0; c < maze.cols; c += 1) {
          const code = env.surfaces[r * maze.cols + c];
          if (code === SURFACE_CODE.ICE) {
            iceCount += 1;
            expect(maze.isSolid(c, r)).toBe(false);
            expect(maze.tiles[r * maze.cols + c]).toBe(TILE_CODE.FLOOR);
            expect(maze.tiles[r * maze.cols + c]).not.toBe(TILE_CODE.CLEARING);
            expect(Math.max(Math.abs(c - maze.spawn.col), Math.abs(r - maze.spawn.row))).toBeGreaterThan(1);
            expect(Math.max(Math.abs(c - maze.cake.col), Math.abs(r - maze.cake.row))).toBeGreaterThan(1);
          }
        }
      }

      expect(iceCount).toBeGreaterThan(0);
      expect(env.sprinklers).toEqual([]);
      expect(env.forkliftSpecs).toEqual([]);
    }
  });

  it('generates 6-8 valid sprinklers and 2 non-overlapping forklift patrol loops across 20 seeds on Level 7', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const { maze, env } = buildFullLevel(7, seed);

      expect(env.sprinklers.length).toBeGreaterThanOrEqual(6);
      expect(env.sprinklers.length).toBeLessThanOrEqual(8);

      for (const head of env.sprinklers) {
        expect(maze.isSolid(head.col, head.row)).toBe(false);
        expect(maze.tiles[head.row * maze.cols + head.col]).toBe(TILE_CODE.FLOOR);
        expect(env.surfaces[head.row * maze.cols + head.col]).toBe(SURFACE_CODE.SPRINKLER);
        expect(head.phaseOffsetSec).toBeGreaterThanOrEqual(0);
        expect(head.phaseOffsetSec).toBeLessThan(13.0);
        expect(
          Math.max(Math.abs(head.col - maze.spawn.col), Math.abs(head.row - maze.spawn.row)),
        ).toBeGreaterThan(1);
        expect(
          Math.max(Math.abs(head.col - maze.cake.col), Math.abs(head.row - maze.cake.row)),
        ).toBeGreaterThan(1);
      }

      expect(env.forkliftSpecs.length).toBe(2);
      expect(env.forkliftSpecs[0].id).toBe('forklift-1');
      expect(env.forkliftSpecs[1].id).toBe('forklift-2');

      const routeFootprints: Set<number>[] = [];
      for (const spec of env.forkliftSpecs) {
        expect(spec.speedPxSec).toBe(124);
        expect(spec.startIndex).toBe(0);
        expect(spec.waypoints.length).toBeGreaterThanOrEqual(4);

        const expanded = expandRouteSegmentCells(spec.waypoints);
        expect(expanded.length).toBeGreaterThanOrEqual(8);

        const footprint = new Set<number>();
        for (const cell of expanded) {
          expect(cell.col).toBeGreaterThanOrEqual(1);
          expect(cell.col).toBeLessThanOrEqual(maze.cols - 2);
          expect(cell.row).toBeGreaterThanOrEqual(1);
          expect(cell.row).toBeLessThanOrEqual(maze.rows - 2);
          expect(maze.isSolid(cell.col, cell.row)).toBe(false);
          expect(maze.tiles[cell.row * maze.cols + cell.col]).toBe(TILE_CODE.FLOOR);
          expect(
            Math.max(Math.abs(cell.col - maze.spawn.col), Math.abs(cell.row - maze.spawn.row)),
          ).toBeGreaterThan(1);
          expect(
            Math.max(Math.abs(cell.col - maze.cake.col), Math.abs(cell.row - maze.cake.row)),
          ).toBeGreaterThan(1);

          const idx = cell.row * maze.cols + cell.col;
          expect(footprint.has(idx)).toBe(false);
          footprint.add(idx);
        }
        routeFootprints.push(footprint);
      }

      // Strictly non-overlapping footprints between forklift-1 and forklift-2.
      for (const idx of routeFootprints[0]) {
        expect(routeFootprints[1].has(idx)).toBe(false);
      }
    }
  });
});
