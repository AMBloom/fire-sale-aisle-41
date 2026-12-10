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
