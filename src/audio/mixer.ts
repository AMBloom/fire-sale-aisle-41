import type * as Tone from 'tone';
import { tone } from './tone.ts';
import {
  BUS_IDS,
  STEM_IDS,
  type AudioBusControlState,
  type BusId,
  type StemChannelState,
  type StemId,
} from './types.ts';

const MIN_DB = -60;
const MAX_DB = 6;
const MIN_FILTER_HZ = 200;
const MAX_FILTER_HZ = 18000;
const DEFAULT_FILTER_HZ = 1800;
const STEM_FADE_SEC = 0.04;
const DUCK_FADE_SEC = 0.08;
const DUCK_GAIN = 0.32;
const LOBBY_GAIN = 0.5;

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

const STEM_SET: ReadonlySet<BusId> = new Set<BusId>(STEM_IDS);

function clampDb(db: number): number {
  if (!Number.isFinite(db)) {
    return 0;
  }
  return Math.max(MIN_DB, Math.min(MAX_DB, db));
}

function clampFilterHz(freqHz: number): number {
  if (!Number.isFinite(freqHz)) {
    return DEFAULT_FILTER_HZ;
  }
  return Math.max(MIN_FILTER_HZ, Math.min(MAX_FILTER_HZ, freqHz));
}

/**
 * Multi-stem mixer managing the 5 musical stems (`drums`, `bass`, `keys`, `hats`, `lead`)
 * routed through a shared music sub-bus (ducking gain + urgency low-pass filter + music volume),
 * plus the `sfx` bus wired directly to `masterBus` so music filtering never dulls 8-bit SFX.
 * Allocates zero Tone.js nodes until `init(masterBus)` is invoked.
 */
export class StemMixer {
  private readonly channels = new Map<BusId, ChannelEntry>();
  private masterMuted = false;
  private musicMuted = false;
  private sfxMuted = false;
  private musicVolumeDb = 0;
  private sfxVolumeDb = 0;
  private musicDucking = false;
  private lobbyMode = false;
  private musicFilterCutoffHz = DEFAULT_FILTER_HZ;

  private musicBusInput: Tone.Gain | null = null;
  private musicFilter: Tone.Filter | null = null;
  private musicBusVolume: Tone.Volume | null = null;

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
   * Lazily allocates Tone.js gain/filter/volume nodes for each bus and connects them to `masterBus`.
   */
  init(masterBus: Tone.ToneAudioNode): void {
    this.dispose();

    const musicBusInput = new (tone().Gain)(this.targetMusicBusGain());
    const musicFilter = new (tone().Filter)({
      frequency: this.musicFilterCutoffHz,
      type: 'lowpass',
      rolloff: -12,
      Q: 0.9,
    });
    const musicBusVolume = new (tone().Volume)(this.musicVolumeDb);
    musicBusVolume.mute = this.musicMuted || this.masterMuted;
    musicBusInput.chain(musicFilter, musicBusVolume, masterBus);

    this.musicBusInput = musicBusInput;
    this.musicFilter = musicFilter;
    this.musicBusVolume = musicBusVolume;

    for (const id of BUS_IDS) {
      const entry = this.requireChannel(id);
      const isStem = STEM_SET.has(id);
      const inputGain = new (tone().Gain)(1);
      const gateGain = new (tone().Gain)(entry.state.active ? 1 : 0);
      const volumeNode = new (tone().Volume)(isStem ? entry.state.volume : this.sfxVolumeDb);

      if (!isStem) {
        entry.state.volume = this.sfxVolumeDb;
        entry.state.muted = this.sfxMuted;
      }

      volumeNode.mute = isStem
        ? entry.state.muted || this.masterMuted
        : entry.state.muted || this.sfxMuted || this.masterMuted;

      inputGain.connect(gateGain);
      gateGain.connect(volumeNode);
      volumeNode.connect(isStem ? musicBusInput : masterBus);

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
    if (id === 'sfx') {
      this.sfxMuted = muted;
    }
    this.syncChannelMute(id, entry);
  }

  setMasterMute(muted: boolean): void {
    this.masterMuted = muted;
    if (this.musicBusVolume) {
      this.musicBusVolume.mute = this.musicMuted || this.masterMuted;
    }
    for (const [id, entry] of this.channels.entries()) {
      this.syncChannelMute(id, entry);
    }
  }

  isMasterMuted(): boolean {
    return this.masterMuted;
  }

  setMusicMute(muted: boolean): void {
    this.musicMuted = muted;
    if (this.musicBusVolume) {
      this.musicBusVolume.mute = this.musicMuted || this.masterMuted;
    }
  }

  isMusicMuted(): boolean {
    return this.musicMuted;
  }

  setSfxMute(muted: boolean): void {
    this.sfxMuted = muted;
    const sfxEntry = this.requireChannel('sfx');
    sfxEntry.state.muted = muted;
    this.syncChannelMute('sfx', sfxEntry);
  }

  isSfxMuted(): boolean {
    return this.sfxMuted;
  }

  setMusicVolume(db: number, rampTime?: number): void {
    const clamped = clampDb(db);
    this.musicVolumeDb = clamped;
    if (!this.musicBusVolume) {
      return;
    }
    if (rampTime !== undefined && rampTime > 0) {
      this.musicBusVolume.volume.rampTo(clamped, rampTime);
    } else {
      this.musicBusVolume.volume.value = clamped;
    }
  }

  setSfxVolume(db: number, rampTime?: number): void {
    const clamped = clampDb(db);
    this.sfxVolumeDb = clamped;
    this.setVolume('sfx', clamped, rampTime);
  }

  setMusicFilterCutoff(freqHz: number, rampTime: number = 0.12): void {
    const clamped = clampFilterHz(freqHz);
    this.musicFilterCutoffHz = clamped;
    if (!this.musicFilter) {
      return;
    }
    if (rampTime > 0) {
      this.musicFilter.frequency.rampTo(clamped, rampTime);
    } else {
      this.musicFilter.frequency.value = clamped;
    }
  }

  setMusicDucking(ducked: boolean): void {
    this.musicDucking = ducked;
    this.syncMusicBusGain();
  }

  setLobbyMode(active: boolean): void {
    this.lobbyMode = active;
    this.syncMusicBusGain();
  }

  private targetMusicBusGain(): number {
    if (this.musicDucking) {
      return DUCK_GAIN;
    }
    if (this.lobbyMode) {
      return LOBBY_GAIN;
    }
    return 1;
  }

  private syncMusicBusGain(): void {
    if (!this.musicBusInput) {
      return;
    }
    this.musicBusInput.gain.rampTo(this.targetMusicBusGain(), DUCK_FADE_SEC);
  }

  setVolume(id: BusId, db: number, rampTime?: number): void {
    const entry = this.requireChannel(id);
    const clamped = clampDb(db);
    entry.state.volume = clamped;
    if (id === 'sfx') {
      this.sfxVolumeDb = clamped;
    }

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

  getControlState(): AudioBusControlState {
    return {
      masterMuted: this.masterMuted,
      musicMuted: this.musicMuted,
      sfxMuted: this.sfxMuted,
      musicVolumeDb: this.musicVolumeDb,
      sfxVolumeDb: this.sfxVolumeDb,
    };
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
    this.musicBusInput?.dispose();
    this.musicFilter?.dispose();
    this.musicBusVolume?.dispose();
    this.musicBusInput = null;
    this.musicFilter = null;
    this.musicBusVolume = null;
  }

  private syncChannelMute(id: BusId, entry: ChannelEntry): void {
    if (!entry.volumeNode) {
      return;
    }
    const isStem = STEM_SET.has(id);
    entry.volumeNode.mute = isStem
      ? entry.state.muted || this.masterMuted
      : entry.state.muted || this.sfxMuted || this.masterMuted;
  }

  private requireChannel(id: BusId): ChannelEntry {
    const entry = this.channels.get(id);
    if (!entry) {
      throw new Error(`Unknown mixer bus: ${id}`);
    }
    return entry;
  }
}
