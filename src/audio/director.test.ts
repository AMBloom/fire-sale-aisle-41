import type * as Tone from 'tone';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { eventBus } from '../state/eventBus.ts';
import { AudioDirector, FORTY_PA_SCRATCH_DELAY_SEC } from './director.ts';
import { audioEngine, type AudioEngine } from './engine.ts';
import { StemMixer } from './mixer.ts';
import { loadTone } from './tone.ts';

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

/** A director over `engine` with a mock mixer and stubbed synth racks, so init() allocates no Web Audio. */
function makeStubbedDirector(engine: AudioEngine): AudioDirector {
  const fakeBus = {} as Tone.ToneAudioNode;
  const mockMixer = {
    getBusInput: vi.fn(() => fakeBus),
    setStemActive: vi.fn(),
    setMusicFilterCutoff: vi.fn(),
    setMusicDucking: vi.fn(),
    setLobbyMode: vi.fn(),
    getControlState: vi.fn(() => ({
      masterMuted: false,
      musicMuted: false,
      sfxMuted: false,
      musicVolumeDb: 0,
      sfxVolumeDb: 0,
    })),
  } as unknown as StemMixer;

  const director = new AudioDirector(engine, mockMixer);
  const internals = director as unknown as Record<string, Record<string, () => void>>;
  const stubs: Record<string, string[]> = {
    drums: ['init', 'setStyle', 'dispose'],
    bass: ['init', 'setStyle', 'dispose'],
    keys: ['init', 'setStyle', 'dispose'],
    lead: ['init', 'setStyle', 'dispose'],
    vinylFx: ['init', 'playScratch', 'dispose'],
    sfx: [
      'init',
      'playPaSquawk',
      'playShoppingPickup',
      'playFoamSpritz',
      'playDecoyDrop',
      'silenceAmbience',
      'setFireProximity',
      'dispose',
    ],
  };
  for (const [rack, methods] of Object.entries(stubs)) {
    for (const method of methods) {
      vi.spyOn(internals[rack] as Record<string, () => void>, method).mockImplementation(() => {});
    }
  }
  return director;
}

// The stub engine never runs init(), which is what loads Tone (the mock above) in the game.
beforeAll(async () => {
  await loadTone();
});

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

    eventBus.emit('CAT_RESCUED', { catId: 'cat-1', catName: 'Tuxedo', coat: 'tuxedo', totalRescued: 1 });
    eventBus.emit('FIRE_PROXIMITY', { minTileDistance: 3, urgency: 0.72 });
    eventBus.emit('DIALOGUE_PAUSE', { speaker: 'forty' });
    eventBus.emit('DIALOGUE_BLIP', { speaker: 'forty', charIndex: 0 });
    eventBus.emit('DIALOGUE_RESUME', { speaker: 'forty' });
    eventBus.emit('CART_DRIFT', { x: 100, y: 100, dirX: 1, dirY: 0 });
    eventBus.emit('PSPSPS_PULSE', { x: 100, y: 100, radiusPx: 192 });
    eventBus.emit('FORKLIFT_BEEP', { forkliftId: 'forklift-1' });
    eventBus.emit('POWERUP_PICKED_UP', { id: 'mini_foam_spritz' });
    eventBus.emit('POWERUP_USED', { id: 'mini_foam_spritz', x: 100, y: 100 });
    eventBus.emit('POWERUP_USED', { id: 'rotisserie_decoy', x: 100, y: 100 });
    eventBus.emit('RECEIPT_PRINT_TICK', { lineIndex: 0 });
    eventBus.emit('AUDIO_MUTE_CHANGED', { masterMuted: true, musicMuted: false, sfxMuted: false });

    snapshot = director.getSnapshot();
    expect(snapshot.activeStems).toEqual(['drums', 'bass', 'keys']);
    expect(snapshot.urgency).toBeCloseTo(0.72, 5);
    expect(director.getBeatPulse()).toBe(false);
  });

  it('calls engine.stopTransport() before engine.startTransport() during applyGrooveAndStart()', () => {
    const callOrder: string[] = [];
    const mockEngine = {
      setBpm: vi.fn(),
      stopTransport: vi.fn(() => callOrder.push('stop')),
      startTransport: vi.fn(() => callOrder.push('start')),
      pauseTransport: vi.fn(() => callOrder.push('pause')),
    } as unknown as AudioEngine;

    director = makeStubbedDirector(mockEngine);
    director.init();
    eventBus.emit('LEVEL_START', { level: 2, department: 'Bakery & Rotisserie', seed: 42 });

    expect(callOrder).toEqual(['stop', 'start']);
  });

  // #15 / #14: the losing order reproduced in the browser. The level starts, the director initializes
  // while the AudioContext is still suspended (startTransport declines), then the context starts
  // running. The music should start then; today the start request was already spent and it stays off.
  it('starts the transport once the engine is running, after init() ran while it was suspended', () => {
    let transportStarted = false;
    const engine = {
      state: 'uninitialized',
      setBpm: vi.fn(),
      stopTransport: vi.fn(() => {
        transportStarted = false;
      }),
      pauseTransport: vi.fn(),
      // Like AudioEngine.startTransport: declines unless the engine is running, and says so.
      startTransport: vi.fn(function (this: { state: string }): boolean {
        if (this.state === 'running') {
          transportStarted = true;
        }
        return transportStarted;
      }),
    };

    director = makeStubbedDirector(engine as unknown as AudioEngine);

    eventBus.emit('LEVEL_START', { level: 1, department: 'Produce & Entry', seed: 41 });
    engine.state = 'suspended';
    director.init();
    expect(transportStarted).toBe(false);

    engine.state = 'running';
    eventBus.emit('AUDIO_UNLOCKED', { state: 'running' });

    expect(transportStarted).toBe(true);
  });

  it('plays PA squawk followed by staggered intro scratch when Forty opens dialogue while running', () => {
    const engine = {
      state: 'running',
      setBpm: vi.fn(),
      stopTransport: vi.fn(),
      startTransport: vi.fn(() => true),
      pauseTransport: vi.fn(),
    } as unknown as AudioEngine;

    director = makeStubbedDirector(engine);
    const internals = director as unknown as {
      sfx: { playPaSquawk: ReturnType<typeof vi.fn> };
      vinylFx: { playScratch: ReturnType<typeof vi.fn> };
    };
    director.init();

    eventBus.emit('DIALOGUE_PAUSE', { speaker: 'elder' });
    expect(internals.sfx.playPaSquawk).not.toHaveBeenCalled();
    expect(internals.vinylFx.playScratch).not.toHaveBeenCalled();

    eventBus.emit('DIALOGUE_RESUME', { speaker: 'elder' });
    eventBus.emit('DIALOGUE_PAUSE', { speaker: 'forty' });
    expect(internals.sfx.playPaSquawk).toHaveBeenCalledTimes(1);
    expect(internals.vinylFx.playScratch).toHaveBeenCalledWith('intro', FORTY_PA_SCRATCH_DELAY_SEC);
  });

  it('queues Level 1 Forty PA squawk across the first-load unlock race and clears if dismissed early', () => {
    const engine = {
      state: 'uninitialized',
      setBpm: vi.fn(),
      stopTransport: vi.fn(),
      startTransport: vi.fn(function (this: { state: string }): boolean {
        return this.state === 'running';
      }),
      pauseTransport: vi.fn(),
    };

    director = makeStubbedDirector(engine as unknown as AudioEngine);
    const internals = director as unknown as {
      sfx: { playPaSquawk: ReturnType<typeof vi.fn> };
      vinylFx: { playScratch: ReturnType<typeof vi.fn> };
    };

    eventBus.emit('LEVEL_START', { level: 1, department: 'Produce & Entry', seed: 41 });
    eventBus.emit('DIALOGUE_PAUSE', { speaker: 'forty' });
    expect(internals.sfx.playPaSquawk).not.toHaveBeenCalled();

    engine.state = 'suspended';
    director.init();
    expect(internals.sfx.playPaSquawk).not.toHaveBeenCalled();
    expect(internals.vinylFx.playScratch).not.toHaveBeenCalled();

    engine.state = 'running';
    eventBus.emit('AUDIO_UNLOCKED', { state: 'running' });
    expect(internals.sfx.playPaSquawk).toHaveBeenCalledTimes(1);
    expect(internals.vinylFx.playScratch).toHaveBeenCalledWith('intro', FORTY_PA_SCRATCH_DELAY_SEC);

    // Dismissing before unlock must cancel the queued cue so no stale squawk fires later.
    engine.state = 'suspended';
    eventBus.emit('DIALOGUE_RESUME', { speaker: 'forty' });
    eventBus.emit('DIALOGUE_PAUSE', { speaker: 'forty' });
    eventBus.emit('DIALOGUE_RESUME', { speaker: 'forty' });
    engine.state = 'running';
    eventBus.emit('AUDIO_UNLOCKED', { state: 'running' });
    expect(internals.sfx.playPaSquawk).toHaveBeenCalledTimes(1);
  });

  it('routes Slot 3 power-up pickup and use events to SfxEngine (#111)', () => {
    const engine = {
      state: 'running',
      setBpm: vi.fn(),
      stopTransport: vi.fn(),
      startTransport: vi.fn(() => true),
      pauseTransport: vi.fn(),
    } as unknown as AudioEngine;

    director = makeStubbedDirector(engine);
    const internals = director as unknown as {
      sfx: {
        playShoppingPickup: ReturnType<typeof vi.fn>;
        playFoamSpritz: ReturnType<typeof vi.fn>;
        playDecoyDrop: ReturnType<typeof vi.fn>;
      };
    };
    director.init();

    eventBus.emit('POWERUP_PICKED_UP', { id: 'mini_foam_spritz' });
    expect(internals.sfx.playShoppingPickup).toHaveBeenCalledTimes(1);

    eventBus.emit('POWERUP_USED', { id: 'mini_foam_spritz', x: 64, y: 64 });
    expect(internals.sfx.playFoamSpritz).toHaveBeenCalledTimes(1);
    expect(internals.sfx.playDecoyDrop).not.toHaveBeenCalled();

    eventBus.emit('POWERUP_USED', { id: 'rotisserie_decoy', x: 64, y: 64 });
    expect(internals.sfx.playDecoyDrop).toHaveBeenCalledTimes(1);
    expect(internals.sfx.playFoamSpritz).toHaveBeenCalledTimes(1);
  });

  it('starts the mellow Title lobby groove and hands off cleanly to LEVEL_START (#127)', () => {
    const engine = {
      state: 'running',
      setBpm: vi.fn(),
      stopTransport: vi.fn(),
      startTransport: vi.fn(() => true),
      pauseTransport: vi.fn(),
    } as unknown as AudioEngine;

    director = makeStubbedDirector(engine);
    const mixerSpy = (
      director as unknown as {
        mixer: {
          setLobbyMode: ReturnType<typeof vi.fn>;
          setMusicFilterCutoff: ReturnType<typeof vi.fn>;
        };
      }
    ).mixer;
    director.init();

    director.startTitleGroove();
    expect(mixerSpy.setLobbyMode).toHaveBeenCalledWith(true);
    expect(mixerSpy.setMusicFilterCutoff).toHaveBeenCalledWith(1400, 0.08);
    expect(director.getSnapshot().activeStems).toEqual(['drums', 'bass', 'keys']);

    eventBus.emit('LEVEL_START', { level: 1, department: 'Produce & Entry', seed: 41 });
    expect(mixerSpy.setLobbyMode).toHaveBeenLastCalledWith(false);
    expect(mixerSpy.setMusicFilterCutoff).toHaveBeenLastCalledWith(1800, 0.05);
    expect(director.getSnapshot().activeStems).toEqual(['drums', 'bass']);

    // Late AUDIO_UNLOCKED calling startTitleGroove(false) must not override an active level.
    vi.clearAllMocks();
    director.startTitleGroove(false);
    expect(mixerSpy.setLobbyMode).not.toHaveBeenCalled();
    expect(director.getSnapshot().activeStems).toEqual(['drums', 'bass']);
  });

  it('clears dialogue ducking and isDialoguePaused on LEVEL_START and startTitleGroove(true)', () => {
    const engine = {
      state: 'running',
      setBpm: vi.fn(),
      stopTransport: vi.fn(),
      startTransport: vi.fn(() => true),
      pauseTransport: vi.fn(),
    } as unknown as AudioEngine;

    director = makeStubbedDirector(engine);
    const internals = director as unknown as {
      isDialoguePaused: boolean;
      mixer: { setMusicDucking: ReturnType<typeof vi.fn> };
      sfx: { playShoppingPickup: ReturnType<typeof vi.fn> };
    };
    director.init();

    // DIALOGUE_PAUSE -> LEVEL_START clears ducking and isDialoguePaused.
    eventBus.emit('DIALOGUE_PAUSE', { speaker: 'forty' });
    expect(internals.isDialoguePaused).toBe(true);
    expect(internals.mixer.setMusicDucking).toHaveBeenLastCalledWith(true);

    eventBus.emit('LEVEL_START', { level: 2, department: 'Bakery & Rotisserie', seed: 42 });
    expect(internals.isDialoguePaused).toBe(false);
    expect(internals.mixer.setMusicDucking).toHaveBeenLastCalledWith(false);

    // DIALOGUE_PAUSE -> startTitleGroove(true) clears ducking and isDialoguePaused.
    eventBus.emit('DIALOGUE_PAUSE', { speaker: 'elder' });
    expect(internals.isDialoguePaused).toBe(true);
    expect(internals.mixer.setMusicDucking).toHaveBeenLastCalledWith(true);

    director.startTitleGroove(true);
    expect(internals.isDialoguePaused).toBe(false);
    expect(internals.mixer.setMusicDucking).toHaveBeenLastCalledWith(false);

    // Dedicated CAMEO_RESCUED event routes to shopping pickup SFX.
    eventBus.emit('CAMEO_RESCUED', { cameoId: 'melinda' });
    expect(internals.sfx.playShoppingPickup).toHaveBeenCalledTimes(1);
  });
});
