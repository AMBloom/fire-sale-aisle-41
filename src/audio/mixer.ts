import * as Tone from 'tone';
import { BUS_IDS, type BusId, type StemChannelState, type StemId } from './types.ts';

const MIN_DB = -60;
const MAX_DB = 6;
const STEM_FADE_SEC = 0.04;

interface ChannelEntry {
  state: StemChannelState;
  inputGain: Tone.Gain | null;
  gateGain: Tone.Gain | null;
  volumeNode: Tone.Volume | null;
}

const DEFAULT_CHANNEL_SPECS: ReadonlyArray<{ id: BusId; label: string; active: boolean }> = [
  { id: 'drums', label: 'Drums', active: true },
  { id: 'bass', label: 'Sub-Bass', active: true },
  { id: 'keys', label: 'Electric Keys', active: false },
  { id: 'hats', label: 'Hi-Hats & Claps', active: false },
  { id: 'lead', label: 'G-Funk Lead', active: false },
  { id: 'sfx', label: 'Arcade SFX', active: true },
];

function clampDb(db: number): number {
  if (!Number.isFinite(db)) {
    return 0;
  }
  return Math.max(MIN_DB, Math.min(MAX_DB, db));
}

/**
 * Multi-stem mixer managing the 5 musical stems (`drums`, `bass`, `keys`, `hats`, `lead`)
 * plus the `sfx` bus. Allocates Tone.js nodes lazily inside `init(masterBus)`.
 */
export class StemMixer {
  private readonly channels = new Map<BusId, ChannelEntry>();
  private masterMuted = false;

  constructor() {
    for (const spec of DEFAULT_CHANNEL_SPECS) {
      this.channels.set(spec.id, {
        state: {
          id: spec.id,
          label: spec.label,
          active: spec.active,
          muted: false,
          volume: 0,
        },
        inputGain: null,
        gateGain: null,
        volumeNode: null,
      });
    }
  }

  /**
   * Lazily allocates Tone.js gain/volume nodes for each bus and connects them to `masterBus`.
   */
  init(masterBus: Tone.ToneAudioNode): void {
    this.dispose();

    for (const id of BUS_IDS) {
      const entry = this.requireChannel(id);
      const inputGain = new Tone.Gain(1);
      const gateGain = new Tone.Gain(entry.state.active ? 1 : 0);
      const volumeNode = new Tone.Volume(entry.state.volume);
      volumeNode.mute = entry.state.muted || this.masterMuted;

      inputGain.connect(gateGain);
      gateGain.connect(volumeNode);
      volumeNode.connect(masterBus);

      entry.inputGain = inputGain;
      entry.gateGain = gateGain;
      entry.volumeNode = volumeNode;
    }
  }

  getBusInput(id: BusId): Tone.ToneAudioNode | null {
    return this.requireChannel(id).inputGain;
  }

  setStemActive(id: StemId, active: boolean): void {
    const entry = this.requireChannel(id);
    if (entry.state.active === active) {
      return;
    }
    entry.state.active = active;
    if (entry.gateGain) {
      entry.gateGain.gain.rampTo(active ? 1 : 0, STEM_FADE_SEC);
    }
  }

  setMute(id: BusId, muted: boolean): void {
    const entry = this.requireChannel(id);
    entry.state.muted = muted;
    if (entry.volumeNode) {
      entry.volumeNode.mute = entry.state.muted || this.masterMuted;
    }
  }

  setMasterMute(muted: boolean): void {
    this.masterMuted = muted;
    for (const entry of this.channels.values()) {
      if (entry.volumeNode) {
        entry.volumeNode.mute = entry.state.muted || this.masterMuted;
      }
    }
  }

  isMasterMuted(): boolean {
    return this.masterMuted;
  }

  setVolume(id: BusId, db: number, rampTime?: number): void {
    const entry = this.requireChannel(id);
    const clamped = clampDb(db);
    entry.state.volume = clamped;

    if (!entry.volumeNode) {
      return;
    }

    if (rampTime !== undefined && rampTime > 0) {
      entry.volumeNode.volume.rampTo(clamped, rampTime);
    } else {
      entry.volumeNode.volume.value = clamped;
    }
  }

  getChannelState(id: BusId): StemChannelState {
    return { ...this.requireChannel(id).state };
  }

  getAllChannels(): StemChannelState[] {
    return BUS_IDS.map((id) => ({ ...this.requireChannel(id).state }));
  }

  dispose(): void {
    for (const entry of this.channels.values()) {
      entry.inputGain?.dispose();
      entry.gateGain?.dispose();
      entry.volumeNode?.dispose();
      entry.inputGain = null;
      entry.gateGain = null;
      entry.volumeNode = null;
    }
  }

  private requireChannel(id: BusId): ChannelEntry {
    const entry = this.channels.get(id);
    if (!entry) {
      throw new Error(`Unknown mixer bus: ${id}`);
    }
    return entry;
  }
}
