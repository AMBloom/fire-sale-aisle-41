import { tone } from './tone.ts';
import { eventBus } from '../state/eventBus.ts';
import {
  computeUrgencyModulation,
  getActiveStemsForCats,
  isQuarterNoteBeatStep,
} from './arrangement/arranger.ts';
import type { AudioEngine } from './engine.ts';
import { getGrooveForLevel } from './grooves/index.ts';
import { parseDrumStepVelocity, type GroovePreset } from './grooves/types.ts';
import type { StemMixer } from './mixer.ts';
import { BarScheduler, type BarStepEvent } from './scheduling/barScheduler.ts';
import { ElectricKeys } from './synths/electricKeys.ts';
import { GFunkLead } from './synths/gFunkLead.ts';
import { HiphopDrums } from './synths/hiphopDrums.ts';
import { SfxEngine } from './synths/sfx.ts';
import { SubBass } from './synths/subBass.ts';
import { VinylFx } from './synths/vinylFx.ts';
import { STEM_IDS, type MusicDirectorSnapshot, type StemId } from './types.ts';

const CALM_FILTER_CUTOFF_HZ = 1800;
const TITLE_LOBBY_FILTER_CUTOFF_HZ = 1400;
const TITLE_LOBBY_STEMS: readonly StemId[] = ['drums', 'bass', 'keys'];
export const FORTY_PA_SCRATCH_DELAY_SEC = 0.22;

function countHeldSteps<T>(pattern: readonly (T | null)[], startIndex: number, maxSteps: number): number {
  const len = pattern.length;
  if (len === 0) {
    return 1;
  }
  let held = 1;
  while (held < maxSteps && held < len) {
    const nextIdx = (startIndex + held) % len;
    if (pattern[nextIdx] !== null) {
      break;
    }
    held += 1;
  }
  return held;
}

/**
 * Coordinates the procedural hip-hop synth rack, bar-quantized stem layering,
 * fire-proximity urgency modulation, and 8-bit arcade SFX via `eventBus`.
 * Allocates zero Tone.js audio nodes until `init()` is called after user gesture.
 */
export class AudioDirector {
  private readonly engine: AudioEngine;
  private readonly mixer: StemMixer;
  private readonly barScheduler = new BarScheduler(16, 4);

  private readonly drums = new HiphopDrums();
  private readonly bass = new SubBass();
  private readonly keys = new ElectricKeys();
  private readonly lead = new GFunkLead();
  private readonly vinylFx = new VinylFx();
  private readonly sfx = new SfxEngine();

  private initialized = false;
  private disposed = false;
  private pendingStart = false;
  private pendingFortyPaCue = false;
  private isGamePaused = false;
  private isDialoguePaused = false;
  private levelEnded = false;
  private playbackMode: 'idle' | 'title' | 'level' = 'idle';

  private currentLevel = 1;
  private currentGroove: GroovePreset = getGrooveForLevel(1);
  private activeStems: readonly StemId[] = getActiveStemsForCats(0);
  private activeStemSet: ReadonlySet<StemId> = new Set<StemId>(this.activeStems);
  private queuedStems: readonly StemId[] | null = null;
  private pendingStemBarEventId: number | null = null;
  private urgency = 0;
  private beatPulse = false;

  private readonly unsubscribers: Array<() => void> = [];

  constructor(engine: AudioEngine, mixer: StemMixer) {
    this.engine = engine;
    this.mixer = mixer;

    this.unsubscribers.push(
      this.barScheduler.onBar(() => this.handleBarBoundary()),
      this.barScheduler.onStep((event) => this.handleStep(event)),
      eventBus.on('AUDIO_UNLOCKED', () => {
        if (this.initialized && this.pendingStart && !this.levelEnded) {
          this.applyGrooveAndStart();
        }
        this.flushPendingFortyPaCue();
      }),
      eventBus.on('LEVEL_START', ({ level }) => {
        this.handleLevelStart(level);
      }),
      eventBus.on('CAT_RESCUED', ({ totalRescued }) => {
        this.handleCatRescued(totalRescued);
      }),
      eventBus.on('FIRE_PROXIMITY', ({ urgency }) => {
        this.handleFireProximity(urgency);
      }),
      eventBus.on('DIALOGUE_PAUSE', ({ speaker }) => {
        this.isDialoguePaused = true;
        this.mixer.setMusicDucking(true);
        this.sfx.silenceAmbience();
        if (speaker === 'forty') {
          this.pendingFortyPaCue = true;
          this.flushPendingFortyPaCue();
        }
      }),
      eventBus.on('DIALOGUE_RESUME', () => {
        this.pendingFortyPaCue = false;
        this.isDialoguePaused = false;
        this.mixer.setMusicDucking(false);
        this.syncFireAmbience();
      }),
      eventBus.on('GAME_PAUSE', ({ isPaused }) => {
        this.handleGamePause(isPaused);
      }),
      eventBus.on('CART_DRIFT', () => {
        this.sfx.playCartDrift();
      }),
      eventBus.on('PSPSPS_PULSE', () => {
        this.sfx.playPspsps();
      }),
      eventBus.on('SHOPPING_ITEM_COLLECTED', () => {
        this.sfx.playShoppingPickup();
      }),
      eventBus.on('POWERUP_PICKED_UP', () => {
        this.sfx.playShoppingPickup();
      }),
      eventBus.on('CAMEO_RESCUED', () => {
        this.sfx.playShoppingPickup();
      }),
      eventBus.on('POWERUP_USED', ({ id }) => {
        if (id === 'mini_foam_spritz') {
          this.sfx.playFoamSpritz();
        } else if (id === 'palette_invert') {
          this.sfx.playPaletteInvert();
        } else {
          this.sfx.playDecoyDrop();
        }
      }),
      eventBus.on('SAMPLE_PICKED_UP', ({ kind }) => {
        this.sfx.playSampleEffect(kind);
      }),
      eventBus.on('DIALOGUE_BLIP', ({ speaker }) => {
        this.sfx.playDialogueBlip(speaker);
      }),
      eventBus.on('FORKLIFT_BEEP', () => {
        this.sfx.playForkliftBeep();
      }),
      eventBus.on('RECEIPT_PRINT_TICK', () => {
        this.sfx.playReceiptPrintTick();
      }),
      eventBus.on('LEVEL_COMPLETE', () => {
        this.levelEnded = true;
        this.pendingFortyPaCue = false;
        this.sfx.silenceAmbience();
        this.mixer.setMusicFilterCutoff(12000, 0.15);
        this.vinylFx.playScratch('clear');
        this.sfx.playLevelClear();
      }),
      eventBus.on('LEVEL_FAILED', () => {
        this.levelEnded = true;
        this.pendingFortyPaCue = false;
        this.beatPulse = false;
        this.sfx.silenceAmbience();
        this.barScheduler.stop();
        this.engine.pauseTransport();
        this.sfx.playLevelFailed();
      }),
      eventBus.on('GAME_RETRY', () => {
        this.vinylFx.playScratch('retry');
      }),
      eventBus.on('AUDIO_MUTE_CHANGED', () => {
        this.syncFireAmbience();
      }),
    );
  }

  get isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Lazily allocates and wires all procedural synth racks and SFX voices into `StemMixer` buses.
   */
  init(): void {
    if (this.disposed || this.initialized) {
      return;
    }

    const drumsBus = this.mixer.getBusInput('drums');
    const hatsBus = this.mixer.getBusInput('hats');
    const bassBus = this.mixer.getBusInput('bass');
    const keysBus = this.mixer.getBusInput('keys');
    const leadBus = this.mixer.getBusInput('lead');
    const sfxBus = this.mixer.getBusInput('sfx');

    if (!drumsBus || !hatsBus || !bassBus || !keysBus || !leadBus || !sfxBus) {
      return;
    }

    this.drums.init(drumsBus, hatsBus);
    this.bass.init(bassBus);
    this.keys.init(keysBus);
    this.lead.init(leadBus);
    this.vinylFx.init(sfxBus);
    this.sfx.init(sfxBus);
    this.initialized = true;

    if (this.pendingStart && !this.levelEnded) {
      this.applyGrooveAndStart();
    }
    this.flushPendingFortyPaCue();
  }

  /**
   * Returns true on alternating quarter-note beats while the director is actively running.
   */
  getBeatPulse(): boolean {
    if (!this.initialized || !this.barScheduler.isRunning || this.isGamePaused || this.levelEnded) {
      return false;
    }
    return this.beatPulse;
  }

  getSnapshot(): MusicDirectorSnapshot {
    return {
      isRunning: this.initialized && this.barScheduler.isRunning && !this.isGamePaused && !this.levelEnded,
      level: this.currentLevel,
      bpm: this.currentGroove.bpm,
      activeStems: [...this.activeStems],
      urgency: this.urgency,
      currentBar: this.barScheduler.getCurrentBar(),
      currentStep: this.barScheduler.getCurrentStep(),
    };
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.initialized = false;
    this.pendingStart = false;
    this.pendingFortyPaCue = false;
    this.beatPulse = false;

    for (const unsub of this.unsubscribers) {
      unsub();
    }
    this.unsubscribers.length = 0;

    this.clearPendingStemTransition();
    this.barScheduler.dispose();

    this.drums.dispose();
    this.bass.dispose();
    this.keys.dispose();
    this.lead.dispose();
    this.vinylFx.dispose();
    this.sfx.dispose();
  }

  private flushPendingFortyPaCue(): void {
    if (
      !this.pendingFortyPaCue ||
      !this.initialized ||
      this.levelEnded ||
      !this.isDialoguePaused ||
      this.engine.state !== 'running'
    ) {
      return;
    }
    this.pendingFortyPaCue = false;
    this.sfx.playPaSquawk();
    this.vinylFx.playScratch('intro', FORTY_PA_SCRATCH_DELAY_SEC);
  }

  /**
   * Starts a mellow low-pass-filtered lobby groove on the Title Screen.
   * Refuses to override an active level groove unless `force` is true (e.g. returning to Title).
   */
  startTitleGroove(force: boolean = false): void {
    if (this.disposed) {
      return;
    }
    if (!force && this.playbackMode === 'level') {
      return;
    }
    const groove = getGrooveForLevel(1);
    this.playbackMode = 'title';
    this.currentLevel = groove.level;
    this.currentGroove = groove;
    this.urgency = 0;
    this.beatPulse = false;
    this.levelEnded = false;
    this.isGamePaused = false;
    this.isDialoguePaused = false;
    this.pendingFortyPaCue = false;
    this.pendingStart = true;

    this.clearPendingStemTransition();
    this.queuedStems = null;
    this.applyActiveStems(TITLE_LOBBY_STEMS);
    this.mixer.setLobbyMode(true);
    this.mixer.setMusicDucking(false);
    this.mixer.setMusicFilterCutoff(TITLE_LOBBY_FILTER_CUTOFF_HZ, 0.08);
    this.sfx.silenceAmbience();
    this.engine.setBpm(groove.bpm);

    if (this.initialized) {
      this.applyGrooveAndStart();
    }
  }

  /**
   * Triggers the playful Title Screen Spotlight Brandon turnaround flourish SFX.
   */
  playTitleSpinFlourish(): void {
    this.sfx.playTitleSpinFlourish();
  }

  /**
   * Stops the Title Screen lobby groove if currently playing and restores full music bus gain.
   */
  stopTitleGroove(): void {
    if (this.playbackMode !== 'title') {
      return;
    }
    this.playbackMode = 'idle';
    this.pendingStart = false;
    this.beatPulse = false;
    this.mixer.setLobbyMode(false);
    this.barScheduler.stop();
    this.engine.stopTransport();
  }

  private handleLevelStart(level: number): void {
    const groove = getGrooveForLevel(level);
    this.playbackMode = 'level';
    this.currentLevel = groove.level;
    this.currentGroove = groove;
    this.urgency = 0;
    this.beatPulse = false;
    this.levelEnded = false;
    this.isGamePaused = false;
    this.isDialoguePaused = false;
    this.pendingFortyPaCue = false;
    this.pendingStart = true;

    this.clearPendingStemTransition();
    this.queuedStems = null;
    this.applyActiveStems(getActiveStemsForCats(0));
    this.mixer.setLobbyMode(false);
    this.mixer.setMusicDucking(false);
    this.mixer.setMusicFilterCutoff(CALM_FILTER_CUTOFF_HZ, 0.05);
    this.sfx.silenceAmbience();
    this.engine.setBpm(groove.bpm);

    if (this.initialized) {
      this.applyGrooveAndStart();
    }
  }

  private applyGrooveAndStart(): void {
    if (!this.initialized) {
      return;
    }
    const groove = this.currentGroove;

    const transport = tone().getTransport();
    transport.swing = groove.swing;
    transport.swingSubdivision = '16n';
    this.engine.setBpm(groove.bpm);

    this.drums.setStyle(groove.drumStyle);
    this.bass.setStyle(groove.drumStyle);
    this.keys.setStyle(groove.drumStyle);
    this.lead.setStyle(groove.drumStyle);

    this.barScheduler.stop();
    this.engine.stopTransport();
    this.barScheduler.start();

    if (this.isGamePaused || this.levelEnded) {
      // Resuming the game restarts the transport; nothing to keep.
      this.pendingStart = false;
      return;
    }
    // Keep the request until the transport really starts: with a suspended AudioContext
    // startTransport declines, and AUDIO_UNLOCKED retries once the context is running.
    this.pendingStart = !this.engine.startTransport();
  }

  private handleCatRescued(totalRescued: number): void {
    this.sfx.playCatRescue(totalRescued);
    const targetStems = getActiveStemsForCats(totalRescued);
    this.queuedStems = targetStems;

    this.clearPendingStemTransition();
    if (this.initialized && this.barScheduler.isRunning) {
      this.pendingStemBarEventId = this.barScheduler.scheduleAtNextBar(() => {
        this.pendingStemBarEventId = null;
        this.commitQueuedStems();
      });
    } else {
      this.commitQueuedStems();
    }
  }

  private handleFireProximity(rawUrgency: number): void {
    const safeUrgency = Number.isFinite(rawUrgency) ? Math.min(1, Math.max(0, rawUrgency)) : 0;
    this.urgency = safeUrgency;

    const mod = computeUrgencyModulation(safeUrgency, this.currentLevel, this.barScheduler.getCurrentBar());
    this.mixer.setMusicFilterCutoff(mod.filterCutoffHz, 0.2);
    this.syncFireAmbience();
  }

  private handleGamePause(isPaused: boolean): void {
    this.isGamePaused = isPaused;
    if (isPaused) {
      this.beatPulse = false;
      this.sfx.silenceAmbience();
      this.engine.pauseTransport();
    } else if (!this.levelEnded) {
      if (this.initialized && !this.engine.startTransport()) {
        this.pendingStart = true;
      }
      this.syncFireAmbience();
    }
  }

  private handleBarBoundary(): void {
    if (this.queuedStems !== null) {
      this.commitQueuedStems();
    }
  }

  private handleStep(event: BarStepEvent): void {
    if (!this.initialized || this.isGamePaused || this.levelEnded) {
      return;
    }

    const groove = this.currentGroove;
    const totalPatternSteps = groove.bars * 16;
    const stepIndex = event.totalSteps % totalPatternSteps;
    const barStep = event.step % 16;
    const isTurnaroundBar = event.bar % 4 === 3;
    const stepSec = 60 / Math.max(40, groove.bpm) / 4;

    if (isQuarterNoteBeatStep(event.step)) {
      this.beatPulse = Math.floor(event.totalSteps / 4) % 2 === 1;
    }

    const urgencyMod = computeUrgencyModulation(this.urgency, groove.level, event.bar);

    if (this.activeStemSet.has('drums')) {
      const kickVel = parseDrumStepVelocity(groove.drums.kick[stepIndex] ?? '.');
      if (kickVel > 0) {
        this.drums.triggerKick(event.time, kickVel);
      }

      const snareChar =
        isTurnaroundBar && groove.turnaroundFill?.snare
          ? (groove.turnaroundFill.snare[barStep] ?? '.')
          : (groove.drums.snare[stepIndex] ?? '.');
      const snareVel = parseDrumStepVelocity(snareChar);
      if (snareVel > 0) {
        this.drums.triggerSnare(event.time, snareVel);
      }

      if (groove.drums.clap) {
        const clapVel = parseDrumStepVelocity(groove.drums.clap[stepIndex] ?? '.');
        if (clapVel > 0) {
          this.drums.triggerClap(event.time, clapVel);
        }
      }
    }

    if (this.activeStemSet.has('hats')) {
      const useRollPattern =
        isTurnaroundBar && urgencyMod.shouldPlayTurnaroundRoll && Boolean(groove.turnaroundFill?.hatRoll);
      const hatChar = useRollPattern
        ? (groove.turnaroundFill?.hatRoll?.[barStep] ?? '.')
        : (groove.drums.hatClosed[stepIndex] ?? '.');
      const hatVel = parseDrumStepVelocity(hatChar);

      if (hatVel > 0) {
        this.drums.triggerHatClosed(event.time, hatVel);
        if (
          urgencyMod.shouldPlayTurnaroundRoll &&
          (barStep >= 12 || hatChar === 'X' || (useRollPattern && hatChar === 'x'))
        ) {
          this.drums.triggerHatClosed(event.time + stepSec * 0.5, hatVel * 0.72);
        }
      }

      if (groove.drums.hatOpen) {
        const openVel = parseDrumStepVelocity(groove.drums.hatOpen[stepIndex] ?? '.');
        if (openVel > 0) {
          this.drums.triggerHatOpen(event.time, openVel);
        }
      }
    }

    if (this.activeStemSet.has('bass')) {
      const bassNote = groove.bass[stepIndex] ?? null;
      if (bassNote !== null) {
        const held = countHeldSteps(groove.bass, stepIndex, 4);
        this.bass.triggerNote(bassNote, Math.max(0.05, held * stepSec * 0.9), event.time, 0.9);
      }
    }

    if (this.activeStemSet.has('keys')) {
      const keysStep = groove.keys[stepIndex] ?? null;
      if (keysStep !== null) {
        const held = countHeldSteps(groove.keys, stepIndex, 8);
        this.keys.triggerChord(keysStep, Math.max(0.08, held * stepSec * 0.88), event.time, 0.82);
      }
    }

    if (this.activeStemSet.has('lead')) {
      const leadNote = groove.lead[stepIndex] ?? null;
      if (leadNote !== null) {
        const held = countHeldSteps(groove.lead, stepIndex, 4);
        this.lead.triggerNote(leadNote, Math.max(0.06, held * stepSec * 0.92), event.time, 0.85);
      }
    }
  }

  private commitQueuedStems(): void {
    if (this.queuedStems === null) {
      return;
    }
    const next = this.queuedStems;
    this.queuedStems = null;
    this.applyActiveStems(next);
  }

  private applyActiveStems(stems: readonly StemId[]): void {
    this.activeStems = [...stems];
    const nextSet = new Set<StemId>(stems);
    this.activeStemSet = nextSet;
    for (const id of STEM_IDS) {
      this.mixer.setStemActive(id, nextSet.has(id));
    }
  }

  private clearPendingStemTransition(): void {
    if (this.pendingStemBarEventId !== null) {
      this.barScheduler.cancelScheduled(this.pendingStemBarEventId);
      this.pendingStemBarEventId = null;
    }
  }

  private syncFireAmbience(): void {
    if (!this.initialized) {
      return;
    }
    const controls = this.mixer.getControlState();
    const sfxMuted = controls.masterMuted || controls.sfxMuted;
    if (this.isDialoguePaused || this.isGamePaused || this.levelEnded || sfxMuted) {
      this.sfx.silenceAmbience();
      return;
    }
    this.sfx.setFireProximity(this.urgency);
  }
}
