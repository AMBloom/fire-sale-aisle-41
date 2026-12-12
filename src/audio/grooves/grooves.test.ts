import { describe, expect, it } from 'vitest';
import { ALL_GROOVES, getGrooveForLevel } from './index.ts';
import { parseDrumStepVelocity, validateGroovePreset } from './types.ts';

function hasActiveDrumHit(pattern: string): boolean {
  return [...pattern].some((char) => parseDrumStepVelocity(char) > 0);
}

describe('department grooves', () => {
  it('provides 7 ordered grooves with exact Bible BPMs and system authorship', () => {
    expect(ALL_GROOVES).toHaveLength(7);
    expect(ALL_GROOVES.map((g) => g.level)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(ALL_GROOVES.map((g) => g.bpm)).toEqual([88, 94, 98, 102, 106, 112, 118]);

    for (const groove of ALL_GROOVES) {
      expect(groove.author).toBe('system');
      expect(validateGroovePreset(groove)).toEqual([]);
    }
  });

  it('gives level 7 a 2-bar (32-step) arrangement and turnaround fill', () => {
    const level7 = getGrooveForLevel(7);
    expect(level7.id).toBe('level7-aisle41');
    expect(level7.bars).toBe(2);
    expect(level7.drums.kick).toHaveLength(32);
    expect(level7.drums.snare).toHaveLength(32);
    expect(level7.drums.clap).toHaveLength(32);
    expect(level7.drums.hatClosed).toHaveLength(32);
    expect(level7.drums.hatOpen).toHaveLength(32);
    expect(level7.bass).toHaveLength(32);
    expect(level7.keys).toHaveLength(32);
    expect(level7.lead).toHaveLength(32);
    expect(level7.turnaroundFill?.snare).toHaveLength(16);
    expect(level7.turnaroundFill?.hatRoll).toHaveLength(16);
  });

  it('ensures every groove has non-empty musical stems and distinct patterns', () => {
    const kickSignatures = new Set<string>();
    const bassSignatures = new Set<string>();
    const keysSignatures = new Set<string>();
    const leadSignatures = new Set<string>();

    for (const groove of ALL_GROOVES) {
      expect(hasActiveDrumHit(groove.drums.kick)).toBe(true);
      expect(hasActiveDrumHit(groove.drums.snare)).toBe(true);
      expect(hasActiveDrumHit(groove.drums.hatClosed)).toBe(true);
      expect(groove.bass.some((step) => step !== null)).toBe(true);
      expect(groove.keys.some((step) => step !== null)).toBe(true);
      expect(groove.lead.some((step) => step !== null)).toBe(true);

      kickSignatures.add(groove.drums.kick);
      bassSignatures.add(JSON.stringify(groove.bass));
      keysSignatures.add(JSON.stringify(groove.keys));
      leadSignatures.add(JSON.stringify(groove.lead));
    }

    expect(kickSignatures.size).toBe(7);
    expect(bassSignatures.size).toBe(7);
    expect(keysSignatures.size).toBe(7);
    expect(leadSignatures.size).toBe(7);
  });

  it('clamps out-of-range levels cleanly in getGrooveForLevel', () => {
    expect(getGrooveForLevel(-5).level).toBe(1);
    expect(getGrooveForLevel(0).level).toBe(1);
    expect(getGrooveForLevel(Number.NaN).level).toBe(1);
    expect(getGrooveForLevel(3).id).toBe('level3-tech');
    expect(getGrooveForLevel(8).level).toBe(7);
    expect(getGrooveForLevel(99).id).toBe('level7-aisle41');
  });
});
