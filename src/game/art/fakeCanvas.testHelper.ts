import type Phaser from 'phaser';

/**
 * Test-only stand-ins for the canvas and Phaser texture APIs the procedural art factories use, so a
 * factory can run under Node and every drawing call it makes can be recorded and compared.
 */

export interface RecordedTexture {
  readonly key: string;
  readonly kind: 'canvas' | 'spritesheet';
  readonly width: number;
  readonly height: number;
  /** Every property set and method call on the 2D context, in order, as `name=value` or `name(args)`. */
  readonly trace: readonly string[];
}

interface FakeCanvas {
  width: number;
  height: number;
  readonly trace: string[];
  getContext(type: string): CanvasRenderingContext2D;
}

/** A 2D context that records every property set and method call, and otherwise does nothing. */
function makeRecordingContext(trace: string[]): CanvasRenderingContext2D {
  const state: Record<string, unknown> = {};
  return new Proxy(state, {
    get(target, prop) {
      if (typeof prop !== 'string') {
        return undefined;
      }
      if (prop in target) {
        return target[prop];
      }
      return (...args: unknown[]): undefined => {
        trace.push(`${prop}(${args.map((a) => JSON.stringify(a)).join(',')})`);
        return undefined;
      };
    },
    set(target, prop, value) {
      if (typeof prop === 'string') {
        trace.push(`${prop}=${JSON.stringify(value)}`);
        target[prop] = value;
      }
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

function makeFakeCanvas(width = 0, height = 0): FakeCanvas {
  const trace: string[] = [];
  const ctx = makeRecordingContext(trace);
  return { width, height, trace, getContext: () => ctx };
}

export interface FakeArtEnvironment {
  readonly scene: Phaser.Scene;
  readonly textures: RecordedTexture[];
  /** Restores the global `document` the environment replaced. */
  restore(): void;
}

/**
 * Installs a fake `document.createElement('canvas')` and returns a stub scene whose `textures`
 * records each texture a factory creates, with the drawing trace that produced it.
 */
export function installFakeArtEnvironment(): FakeArtEnvironment {
  const textures: RecordedTexture[] = [];
  const existing = new Set<string>();

  const sceneTextures = {
    exists: (key: string): boolean => existing.has(key),
    createCanvas: (key: string, width: number, height: number) => {
      const canvas = makeFakeCanvas(width, height);
      existing.add(key);
      return {
        getContext: () => canvas.getContext('2d'),
        refresh: () => {
          textures.push({ key, kind: 'canvas', width, height, trace: canvas.trace });
        },
      };
    },
    addSpriteSheet: (key: string, source: FakeCanvas) => {
      existing.add(key);
      textures.push({
        key,
        kind: 'spritesheet',
        width: source.width,
        height: source.height,
        trace: source.trace,
      });
    },
  };

  const globals = globalThis as { document?: unknown };
  const previousDocument = globals.document;
  globals.document = {
    createElement: (tag: string) => {
      if (tag !== 'canvas') {
        throw new Error(`fake document cannot create <${tag}>`);
      }
      return makeFakeCanvas();
    },
  };

  return {
    scene: { textures: sceneTextures } as unknown as Phaser.Scene,
    textures,
    restore: () => {
      globals.document = previousDocument;
    },
  };
}

/** FNV-1a over a string, as 8 hex digits. */
export function fnv1aHex(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** One hash over every texture's key, size and full drawing trace, in creation order. */
export function hashTextures(textures: readonly RecordedTexture[]): string {
  return fnv1aHex(
    textures.map((t) => `${t.kind}:${t.key}:${t.width}x${t.height}\n${t.trace.join('\n')}`).join('\n\n'),
  );
}
