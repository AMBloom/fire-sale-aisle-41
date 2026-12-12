import { tone } from '../tone.ts';

export interface BarStepEvent {
  bar: number;
  step: number;
  totalSteps: number;
  time: number;
}

export type StepCallback = (event: BarStepEvent) => void;

export type BarCallback = (bar: number, time: number) => void;

export function getTicksPerBar(ppq: number, beatsPerBar: number = 4): number {
  return Math.max(1, Math.round(ppq * beatsPerBar));
}

export function getNextBarTick(currentTicks: number, ppq: number, beatsPerBar: number = 4): number {
  const ticksPerBar = getTicksPerBar(ppq, beatsPerBar);
  const safeTicks = Math.max(0, currentTicks);
  return (Math.floor(safeTicks / ticksPerBar) + 1) * ticksPerBar;
}

/**
 * Tick-based bar-quantized scheduler backed by Tone.js Transport and PPQ ticks.
 * Registers no Transport callbacks until `start()` or `scheduleAtNextBar()` is called.
 */
export class BarScheduler {
  readonly stepsPerBar: number;
  readonly beatsPerBar: number;

  private repeatEventId: number | null = null;
  private readonly oneShotEventIds = new Set<number>();
  private readonly stepListeners = new Set<StepCallback>();
  private readonly barListeners = new Set<BarCallback>();

  private currentBarIndex = 0;
  private currentStepIndex = 0;
  private totalStepsCount = 0;
  private nextStepIndex = 0;

  constructor(stepsPerBar: number = 16, beatsPerBar: number = 4) {
    this.stepsPerBar = Math.max(1, Math.trunc(stepsPerBar));
    this.beatsPerBar = Math.max(1, beatsPerBar);
  }

  get isRunning(): boolean {
    return this.repeatEventId !== null;
  }

  getCurrentBar(): number {
    return this.currentBarIndex;
  }

  getCurrentStep(): number {
    return this.currentStepIndex;
  }

  getTotalSteps(): number {
    return this.totalStepsCount;
  }

  onStep(callback: StepCallback): () => void {
    this.stepListeners.add(callback);
    return () => {
      this.stepListeners.delete(callback);
    };
  }

  onBar(callback: BarCallback): () => void {
    this.barListeners.add(callback);
    return () => {
      this.barListeners.delete(callback);
    };
  }

  /**
   * Starts repeating 16th-step grid callbacks on Tone.js Transport using integer PPQ ticks.
   */
  start(): void {
    if (this.repeatEventId !== null) {
      return;
    }

    const transport = tone().getTransport();
    const ppq = transport.PPQ;
    const ticksPerBar = getTicksPerBar(ppq, this.beatsPerBar);
    const ticksPerStep = Math.max(1, Math.round(ticksPerBar / this.stepsPerBar));

    this.currentBarIndex = 0;
    this.currentStepIndex = 0;
    this.totalStepsCount = 0;
    this.nextStepIndex = 0;

    this.repeatEventId = transport.scheduleRepeat(
      (time: number) => {
        const totalSteps = this.nextStepIndex;
        const bar = Math.floor(totalSteps / this.stepsPerBar);
        const step = totalSteps % this.stepsPerBar;
        this.nextStepIndex += 1;

        this.currentBarIndex = bar;
        this.currentStepIndex = step;
        this.totalStepsCount = totalSteps;

        if (step === 0) {
          for (const listener of [...this.barListeners]) {
            listener(bar, time);
          }
        }

        const event: BarStepEvent = {
          bar,
          step,
          totalSteps,
          time,
        };
        for (const listener of [...this.stepListeners]) {
          listener(event);
        }
      },
      `${ticksPerStep}i`,
      0,
    );
  }

  /**
   * Schedules a one-shot callback quantized to the exact start of the next bar.
   */
  scheduleAtNextBar(callback: BarCallback): number {
    const transport = tone().getTransport();
    const ppq = transport.PPQ;
    const ticksPerBar = getTicksPerBar(ppq, this.beatsPerBar);
    const nextBarTick = getNextBarTick(transport.ticks, ppq, this.beatsPerBar);
    const targetBar = Math.round(nextBarTick / ticksPerBar);

    const eventId = transport.scheduleOnce((time: number) => {
      this.oneShotEventIds.delete(eventId);
      callback(targetBar, time);
    }, `${nextBarTick}i`);

    this.oneShotEventIds.add(eventId);
    return eventId;
  }

  cancelScheduled(eventId: number): void {
    tone().getTransport().clear(eventId);
    this.oneShotEventIds.delete(eventId);
  }

  stop(): void {
    const transport = tone().getTransport();
    if (this.repeatEventId !== null) {
      transport.clear(this.repeatEventId);
      this.repeatEventId = null;
    }

    for (const id of this.oneShotEventIds) {
      transport.clear(id);
    }
    this.oneShotEventIds.clear();

    this.currentBarIndex = 0;
    this.currentStepIndex = 0;
    this.totalStepsCount = 0;
    this.nextStepIndex = 0;
  }

  dispose(): void {
    this.stop();
    this.stepListeners.clear();
    this.barListeners.clear();
  }
}
