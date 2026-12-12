import type * as ToneModule from 'tone';

/**
 * Tone.js, loaded on the first user gesture rather than at page load.
 *
 * Importing 'tone' creates an AudioContext straight away (its entry module calls getContext() for its
 * deprecated Transport/Destination/... exports), which makes Chrome warn "The AudioContext was not
 * allowed to start" before anyone has pressed a key (#17). So audio code imports Tone only as a
 * type, `AudioEngine.init()` awaits `loadTone()` inside the gesture, and runtime access goes through
 * `tone()`.
 */
let loaded: typeof ToneModule | null = null;

export async function loadTone(): Promise<typeof ToneModule> {
  loaded ??= await import('tone');
  return loaded;
}

/** The loaded Tone module. Throws if called before `loadTone()`: nothing may touch audio before the gesture. */
export function tone(): typeof ToneModule {
  if (loaded === null) {
    throw new Error('Tone.js used before the first user gesture loaded it');
  }
  return loaded;
}
