export interface AppFlags {
  level: number; // clamped 1..7, default 1
  godmode: boolean; // ?godmode=1
  nofire: boolean; // ?nofire=1
  debug: boolean; // ?debug=1
  seed: number | null; // ?seed=1234
  reducedMotion: boolean; // ?motion=reduce or prefers-reduced-motion
  coarsePointer: boolean; // (pointer: coarse)
  test: boolean; // ?test=1
}

const MIN_LEVEL = 1;
const MAX_LEVEL = 7;

function parseBooleanParam(value: string | null): boolean {
  if (value === null) {
    return false;
  }
  const normalized = value.trim().toLowerCase();
  return normalized === '1' || normalized === 'true';
}

function parseLevel(value: string | null): number {
  if (value === null || value.trim() === '') {
    return MIN_LEVEL;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return MIN_LEVEL;
  }
  const integer = Math.trunc(parsed);
  return Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, integer));
}

function parseSeed(value: string | null): number | null {
  if (value === null || value.trim() === '') {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return Math.trunc(parsed);
}

function matchMediaSafe(query: string): boolean {
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia(query).matches;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Parses URL query flags and browser media hints with safe Node fallbacks.
 */
export function readFlags(search?: string): AppFlags {
  const rawSearch =
    search !== undefined
      ? search
      : typeof window !== 'undefined' && typeof window.location?.search === 'string'
        ? window.location.search
        : '';

  const params = new URLSearchParams(rawSearch);

  const motionParam = params.get('motion')?.trim().toLowerCase();
  const reducedMotion =
    motionParam === 'reduce' ||
    (motionParam !== 'full' && matchMediaSafe('(prefers-reduced-motion: reduce)'));

  return {
    level: parseLevel(params.get('level')),
    godmode: parseBooleanParam(params.get('godmode')),
    nofire: parseBooleanParam(params.get('nofire')),
    debug: parseBooleanParam(params.get('debug')),
    seed: parseSeed(params.get('seed')),
    reducedMotion,
    coarsePointer: matchMediaSafe('(pointer: coarse)'),
    test: parseBooleanParam(params.get('test')),
  };
}
