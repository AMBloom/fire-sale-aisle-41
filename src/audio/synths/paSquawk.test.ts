import type * as Tone from 'tone';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadTone } from '../tone.ts';
import { SfxEngine } from './sfx.ts';
import { VinylFx } from './vinylFx.ts';

interface TriggerCall {
  readonly kind: 'noise' | 'mono';
  readonly arg: unknown;
  readonly duration: number;
  readonly time: number;
  readonly velocity: number;
}

interface ParamCall {
  readonly op: 'cancel' | 'set' | 'ramp';
  readonly value: number;
  readonly time: number;
}

const { triggerCalls, paramCalls, mockClock } = vi.hoisted(() => ({
  triggerCalls: [] as TriggerCall[],
  paramCalls: [] as ParamCall[],
  mockClock: { currentTime: 10 },
}));

vi.mock('tone', () => {
  class MockParam {
    value = 0;
    readonly setValueAtTime = vi.fn((val: number, time: number) => {
      paramCalls.push({ op: 'set', value: val, time });
    });
    readonly exponentialRampToValueAtTime = vi.fn((val: number, time: number) => {
      paramCalls.push({ op: 'ramp', value: val, time });
    });
    readonly cancelScheduledValues = vi.fn((time: number) => {
      paramCalls.push({ op: 'cancel', value: 0, time });
    });
    readonly rampTo = vi.fn();
  }

  class MockNode {
    mute = false;
    readonly frequency = new MockParam();
    readonly volume = new MockParam();
    connect = vi.fn(() => this);
    chain = vi.fn(() => this);
    dispose = vi.fn();
    start = vi.fn();
    stop = vi.fn();
  }

  class MockNoiseSynth extends MockNode {
    triggerAttackRelease = vi.fn((duration: number, time: number, velocity: number) => {
      triggerCalls.push({ kind: 'noise', arg: null, duration, time, velocity });
    });
  }

  class MockMonoSynth extends MockNode {
    triggerAttackRelease = vi.fn((note: unknown, duration: number, time: number, velocity: number) => {
      triggerCalls.push({ kind: 'mono', arg: note, duration, time, velocity });
    });
  }

  return {
    Filter: MockNode,
    NoiseSynth: MockNoiseSynth,
    MonoSynth: MockMonoSynth,
    Synth: MockMonoSynth,
    MembraneSynth: MockMonoSynth,
    Volume: MockNode,
    Noise: MockNode,
    now: () => mockClock.currentTime,
    getContext: () => ({ currentTime: mockClock.currentTime }),
  };
});

beforeAll(async () => {
  await loadTone();
});

describe('PA speaker squawk & staggered intro scratch (#81)', () => {
  it('triggers PA noise burst before the squawk chirp and disposes cleanly', () => {
    triggerCalls.length = 0;
    mockClock.currentTime = 10;

    const sfx = new SfxEngine();
    const fakeBus = {} as Tone.ToneAudioNode;
    sfx.init(fakeBus);
    sfx.playPaSquawk();

    expect(triggerCalls).toHaveLength(2);
    const [noiseHit, squawkHit] = triggerCalls;
    expect(noiseHit?.kind).toBe('noise');
    expect(noiseHit?.time).toBe(10);
    expect(noiseHit?.duration).toBeCloseTo(0.036, 5);

    expect(squawkHit?.kind).toBe('mono');
    expect(squawkHit?.arg).toBe(1280);
    expect(squawkHit?.time).toBeCloseTo(10.034, 5);
    expect(squawkHit?.duration).toBeCloseTo(0.072, 5);

    const squawkEnd = (squawkHit?.time ?? 0) + (squawkHit?.duration ?? 0);
    expect(squawkEnd).toBeLessThan(10.12);

    expect(() => sfx.dispose()).not.toThrow();
  });

  it('staggers VinylFx intro scratch strokes after the PA squawk window', () => {
    triggerCalls.length = 0;
    mockClock.currentTime = 10;

    const vinyl = new VinylFx();
    const fakeBus = {} as Tone.ToneAudioNode;
    vinyl.init(fakeBus);
    vinyl.playScratch('intro', 0.12);

    const noiseTimes = triggerCalls.filter((c) => c.kind === 'noise').map((c) => c.time);
    const toneTimes = triggerCalls.filter((c) => c.kind === 'mono').map((c) => c.time);
    expect(noiseTimes).toHaveLength(2);
    expect(noiseTimes[0]).toBeCloseTo(10.12, 5);
    expect(noiseTimes[1]).toBeCloseTo(10.195, 5);
    expect(toneTimes[0]).toBeCloseTo(10.12, 5);
    expect(toneTimes[1]).toBeCloseTo(10.195, 5);

    expect(() => vinyl.dispose()).not.toThrow();
  });
});

describe('Slot 3 power-up SFX (#111)', () => {
  it('playFoamSpritz cancels, sweeps bandpass filter 2600 -> 950 Hz, and triggers 0.18s hiss', () => {
    triggerCalls.length = 0;
    paramCalls.length = 0;
    mockClock.currentTime = 10;

    const sfx = new SfxEngine();
    const fakeBus = {} as Tone.ToneAudioNode;
    sfx.init(fakeBus);
    sfx.playFoamSpritz();

    expect(paramCalls).toEqual([
      { op: 'cancel', value: 0, time: 10 },
      { op: 'set', value: 2600, time: 10 },
      { op: 'ramp', value: 950, time: 10.18 },
    ]);
    expect(triggerCalls).toEqual([{ kind: 'noise', arg: null, duration: 0.18, time: 10, velocity: 0.72 }]);
    expect(() => sfx.dispose()).not.toThrow();
  });

  it('playDecoyDrop schedules two strictly increasing notes on utilitySynth', () => {
    triggerCalls.length = 0;
    paramCalls.length = 0;
    mockClock.currentTime = 10;

    const sfx = new SfxEngine();
    const fakeBus = {} as Tone.ToneAudioNode;
    sfx.init(fakeBus);
    sfx.playDecoyDrop();

    expect(triggerCalls).toHaveLength(2);
    expect(triggerCalls[0]).toEqual({
      kind: 'mono',
      arg: 587.33,
      duration: 0.055,
      time: 10,
      velocity: 0.68,
    });
    expect(triggerCalls[1]?.kind).toBe('mono');
    expect(triggerCalls[1]?.arg).toBe(880);
    expect(triggerCalls[1]?.time).toBeCloseTo(10.065, 5);
    expect(triggerCalls[1]?.duration).toBeCloseTo(0.085, 5);
    expect(() => sfx.dispose()).not.toThrow();
  });
});
