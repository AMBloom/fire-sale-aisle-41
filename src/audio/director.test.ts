import type * as Tone from 'tone';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { eventBus } from '../state/eventBus.ts';
import { AudioDirector } from './director.ts';
import { audioEngine, type AudioEngine } from './engine.ts';
import { StemMixer } from './mixer.ts';

const { mockTransport } = vi.hoisted(() => ({
  mockTransport: {
    PPQ: 192,
    ticks: 0,
    swing: 0,
    swingSubdivision: '16n',
    scheduleRepeat: vi.fn(() => 1),
    scheduleOnce: vi.fn(() => 2),
    clear: vi.fn(),
  },
}));

vi.mock('tone', () => ({
  getTransport: () => mockTransport,
  now: () => 0,
}));

describe('AudioDirector (Node-safe pre-unlock lifecycle)', () => {
  let director: AudioDirector | null = null;
  let mixer: StemMixer | null = null;

  afterEach(() => {
    director?.dispose();
    mixer?.dispose();
    director = null;
    mixer = null;
    vi.clearAllMocks();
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
    eventBus.emit('FORKLIFT_BEEP', { forkliftId: 'forklift-1' });
    eventBus.emit('RECEIPT_PRINT_TICK', { lineIndex: 0 });
    eventBus.emit('AUDIO_MUTE_CHANGED', { masterMuted: true, musicMuted: false, sfxMuted: false });

    snapshot = director.getSnapshot();
    expect(snapshot.activeStems).toEqual(['drums', 'bass', 'keys']);
    expect(snapshot.urgency).toBeCloseTo(0.72, 5);
    expect(director.getBeatPulse()).toBe(false);
  });

  it('calls engine.stopTransport() before engine.startTransport() during applyGrooveAndStart()', () => {
    const callOrder: string[] = [];
    const fakeBus = {} as Tone.ToneAudioNode;
    const mockMixer = {
      getBusInput: vi.fn(() => fakeBus),
      setStemActive: vi.fn(),
      setMusicFilterCutoff: vi.fn(),
      setMusicDucking: vi.fn(),
      getControlState: vi.fn(() => ({
        masterMuted: false,
        musicMuted: false,
        sfxMuted: false,
        musicVolumeDb: 0,
        sfxVolumeDb: 0,
      })),
    } as unknown as StemMixer;

    const mockEngine = {
      setBpm: vi.fn(),
      stopTransport: vi.fn(() => callOrder.push('stop')),
      startTransport: vi.fn(() => callOrder.push('start')),
      pauseTransport: vi.fn(() => callOrder.push('pause')),
    } as unknown as AudioEngine;

    director = new AudioDirector(mockEngine, mockMixer);
    // Stub synth racks so init() does not allocate real Web Audio nodes in Node.
    const internals = director as unknown as {
      drums: { init: () => void; setStyle: () => void; dispose: () => void };
      bass: { init: () => void; setStyle: () => void; dispose: () => void };
      keys: { init: () => void; setStyle: () => void; dispose: () => void };
      lead: { init: () => void; setStyle: () => void; dispose: () => void };
      vinylFx: { init: () => void; playScratch: () => void; dispose: () => void };
      sfx: {
        init: () => void;
        silenceAmbience: () => void;
        setFireProximity: () => void;
        dispose: () => void;
      };
    };
    vi.spyOn(internals.drums, 'init').mockImplementation(() => {});
    vi.spyOn(internals.drums, 'setStyle').mockImplementation(() => {});
    vi.spyOn(internals.drums, 'dispose').mockImplementation(() => {});
    vi.spyOn(internals.bass, 'init').mockImplementation(() => {});
    vi.spyOn(internals.bass, 'setStyle').mockImplementation(() => {});
    vi.spyOn(internals.bass, 'dispose').mockImplementation(() => {});
    vi.spyOn(internals.keys, 'init').mockImplementation(() => {});
    vi.spyOn(internals.keys, 'setStyle').mockImplementation(() => {});
    vi.spyOn(internals.keys, 'dispose').mockImplementation(() => {});
    vi.spyOn(internals.lead, 'init').mockImplementation(() => {});
    vi.spyOn(internals.lead, 'setStyle').mockImplementation(() => {});
    vi.spyOn(internals.lead, 'dispose').mockImplementation(() => {});
    vi.spyOn(internals.vinylFx, 'init').mockImplementation(() => {});
    vi.spyOn(internals.vinylFx, 'dispose').mockImplementation(() => {});
    vi.spyOn(internals.sfx, 'init').mockImplementation(() => {});
    vi.spyOn(internals.sfx, 'silenceAmbience').mockImplementation(() => {});
    vi.spyOn(internals.sfx, 'setFireProximity').mockImplementation(() => {});
    vi.spyOn(internals.sfx, 'dispose').mockImplementation(() => {});

    director.init();
    eventBus.emit('LEVEL_START', { level: 2, department: 'Bakery & Rotisserie', seed: 42 });

    expect(callOrder).toEqual(['stop', 'start']);
  });
});
