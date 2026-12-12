import { afterEach, describe, expect, it } from 'vitest';
import { eventBus } from '../state/eventBus.ts';
import { AudioDirector } from './director.ts';
import { audioEngine } from './engine.ts';
import { StemMixer } from './mixer.ts';

describe('AudioDirector (Node-safe pre-unlock lifecycle)', () => {
  let director: AudioDirector | null = null;
  let mixer: StemMixer | null = null;

  afterEach(() => {
    director?.dispose();
    mixer?.dispose();
    director = null;
    mixer = null;
  });

  it('tracks LEVEL_START, FIRE_PROXIMITY, CAT_RESCUED, and pause/mute safely before init()', () => {
    mixer = new StemMixer();
    director = new AudioDirector(audioEngine, mixer);

    expect(director.isInitialized).toBe(false);
    expect(director.getBeatPulse()).toBe(false);

    eventBus.emit('LEVEL_START', { level: 3, department: 'Tech & TV Wall', seed: 41 });
    let snapshot = director.getSnapshot();
    expect(snapshot.isRunning).toBe(false);
    expect(snapshot.level).toBe(3);
    expect(snapshot.bpm).toBe(98);
    expect(snapshot.activeStems).toEqual(['drums', 'bass']);

    eventBus.emit('CAT_RESCUED', { catId: 'cat-1', coat: 'tuxedo', totalRescued: 1 });
    eventBus.emit('FIRE_PROXIMITY', { minTileDistance: 3, urgency: 0.72 });
    eventBus.emit('DIALOGUE_PAUSE', { speaker: 'forty' });
    eventBus.emit('DIALOGUE_BLIP', { speaker: 'forty', charIndex: 0 });
    eventBus.emit('DIALOGUE_RESUME', { speaker: 'forty' });
    eventBus.emit('CART_DRIFT', { x: 100, y: 100, dirX: 1, dirY: 0 });
    eventBus.emit('PSPSPS_PULSE', { x: 100, y: 100, radiusPx: 192 });
    eventBus.emit('AUDIO_MUTE_CHANGED', { masterMuted: true, musicMuted: false, sfxMuted: false });

    snapshot = director.getSnapshot();
    expect(snapshot.activeStems).toEqual(['drums', 'bass', 'keys']);
    expect(snapshot.urgency).toBeCloseTo(0.72, 5);
    expect(director.getBeatPulse()).toBe(false);
  });
});
