export type AudioEngineState = 'uninitialized' | 'suspended' | 'running' | 'closed';

export type StemId = 'drums' | 'bass' | 'keys' | 'hats' | 'lead';

export type BusId = StemId | 'sfx';

export interface StemChannelState {
  id: BusId;
  label: string;
  active: boolean;
  muted: boolean;
  volume: number;
}

export type AudioEngineListener = (state: AudioEngineState) => void;

export const STEM_IDS: readonly StemId[] = ['drums', 'bass', 'keys', 'hats', 'lead'];

export const BUS_IDS: readonly BusId[] = ['drums', 'bass', 'keys', 'hats', 'lead', 'sfx'];

export interface MusicDirectorSnapshot {
  readonly isRunning: boolean;
  readonly level: number;
  readonly bpm: number;
  readonly activeStems: readonly StemId[];
  readonly urgency: number;
  readonly currentBar: number;
  readonly currentStep: number;
}

export interface AudioBusControlState {
  readonly masterMuted: boolean;
  readonly musicMuted: boolean;
  readonly sfxMuted: boolean;
  readonly musicVolumeDb: number;
  readonly sfxVolumeDb: number;
}
