import { describe, expect, it } from 'vitest';
import { formatGrooveModuleSource, parseMidiToGroove } from './midiParser.ts';
import { validateGroovePreset } from './types.ts';

function encodeVlq(value: number): number[] {
  const bytes: number[] = [];
  let v = value >>> 0;
  bytes.unshift(v & 0x7f);
  v >>>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  return bytes;
}

function u16(value: number): number[] {
  return [(value >> 8) & 0xff, value & 0xff];
}

function u32(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

function ascii(text: string): number[] {
  return [...text].map((ch) => ch.charCodeAt(0));
}

function buildTrackChunk(events: readonly number[]): number[] {
  const withEot = [...events, 0x00, 0xff, 0x2f, 0x00];
  return [...ascii('MTrk'), ...u32(withEot.length), ...withEot];
}

function buildSmf(format: 0 | 1, division: number, tracks: readonly (readonly number[])[]): Uint8Array {
  const header = [...ascii('MThd'), ...u32(6), ...u16(format), ...u16(tracks.length), ...u16(division)];
  const chunks = tracks.flatMap((t) => buildTrackChunk(t));
  return Uint8Array.from([...header, ...chunks]);
}

describe('midiParser', () => {
  it('parses SMF Format 0 with tempo meta, SysEx, running status, and GM drums', () => {
    // PPQ = 480 -> 16th step = 120 ticks.
    // Tempo = 100 BPM -> 600_000 us/quarter = 0x0927C0.
    const trackBytes: number[] = [
      // Tick 0: Tempo 100 BPM
      ...encodeVlq(0),
      0xff,
      0x51,
      0x03,
      0x09,
      0x27,
      0xc0,
      // Tick 0: SysEx message to verify skip logic
      ...encodeVlq(0),
      0xf0,
      0x03,
      0x7e,
      0x7f,
      0x09,
      // Tick 0: GM Kick (36) vel 120 -> 'X'
      ...encodeVlq(0),
      0x99,
      36,
      120,
      // Tick 0 (delta 0): running status GM Closed Hat (42) vel 80 -> 'x'
      ...encodeVlq(0),
      42,
      80,
      // Tick 240 (delta 240 -> step 2): running status GM Hat (42) vel 50 -> 'o'
      ...encodeVlq(240),
      42,
      50,
      // Tick 480 (delta 240 -> step 4): GM Snare (38) vel 110 -> 'X', Clap (39) vel 90 -> 'x'
      ...encodeVlq(240),
      38,
      110,
      ...encodeVlq(0),
      39,
      90,
      // Tick 720 (delta 240 -> step 6): GM Open Hat (46) vel 85 -> 'x'
      ...encodeVlq(240),
      46,
      85,
    ];

    const midi = buildSmf(0, 480, [trackBytes]);
    const groove = parseMidiToGroove(midi, { level: 3, author: 'melinda', drumStyle: 'gfunk' });

    expect(validateGroovePreset(groove)).toEqual([]);
    expect(groove.bpm).toBe(100);
    expect(groove.level).toBe(3);
    expect(groove.author).toBe('melinda');
    expect(groove.drumStyle).toBe('gfunk');
    expect(groove.bars).toBe(1);
    expect(groove.drums.kick[0]).toBe('X');
    expect(groove.drums.snare[4]).toBe('X');
    expect(groove.drums.clap?.[4]).toBe('x');
    expect(groove.drums.hatClosed[0]).toBe('x');
    expect(groove.drums.hatClosed[2]).toBe('o');
    expect(groove.drums.hatOpen?.[6]).toBe('x');
  });

  it('parses SMF Format 1 multi-track into bass, grouped keys chords, lead, and 2-bar length', () => {
    // PPQ = 96 -> 16th step = 24 ticks.
    // Tempo = 118 BPM -> round(60_000_000 / 118) = 508475 = 0x07C23B.
    const metaTrack: number[] = [
      ...encodeVlq(0),
      0xff,
      0x51,
      0x03,
      0x07,
      0xc2,
      0x3b,
      // Program change (1 data byte!) on channel 0 to test 0xC0 handling
      ...encodeVlq(0),
      0xc0,
      33,
    ];

    const bassTrack: number[] = [
      // Step 0: E2 (40) vel 100
      ...encodeVlq(0),
      0x90,
      40,
      100,
      // Step 18 (delta 18 * 24 = 432 ticks -> triggers bars: 2): G2 (43) vel 95
      ...encodeVlq(432),
      0x90,
      43,
      95,
    ];

    const keysAndLeadTrack: number[] = [
      // Step 0: C4 (60), E4 (64), G4 (67) plus duplicate E4 -> sorted unique chord ['C4', 'E4', 'G4']
      ...encodeVlq(0),
      0x91,
      67,
      90,
      ...encodeVlq(0),
      0x91,
      60,
      90,
      ...encodeVlq(0),
      0x91,
      64,
      90,
      ...encodeVlq(0),
      0x91,
      64,
      85,
      // Step 4 (delta 96): single key note D4 (62) -> string 'D4'
      ...encodeVlq(96),
      0x91,
      62,
      88,
      // Step 4 (delta 0): Lead C5 (72) vel 70 and E5 (76) vel 115 -> 'E5' wins by velocity
      ...encodeVlq(0),
      0x92,
      72,
      70,
      ...encodeVlq(0),
      0x92,
      76,
      115,
    ];

    const midi = buildSmf(1, 96, [metaTrack, bassTrack, keysAndLeadTrack]);
    const groove = parseMidiToGroove(midi, {
      level: 7,
      id: 'level7-custom',
      name: 'Custom Aisle',
      drumStyle: 'hyphy',
    });

    expect(validateGroovePreset(groove)).toEqual([]);
    expect(groove.bpm).toBe(118);
    expect(groove.bars).toBe(2);
    expect(groove.bass).toHaveLength(32);
    expect(groove.bass[0]).toBe('E2');
    expect(groove.bass[18]).toBe('G2');
    expect(groove.keys[0]).toEqual(['C4', 'E4', 'G4']);
    expect(groove.keys[4]).toBe('D4');
    expect(groove.lead[4]).toBe('E5');
  });

  it('formats valid TypeScript groove module source', () => {
    const midi = buildSmf(0, 480, [[...encodeVlq(0), 0x99, 36, 110]]);
    const groove = parseMidiToGroove(midi, {
      level: 4,
      id: 'level4-melinda-demo',
      author: 'melinda',
      bpm: 102,
      drumStyle: 'mobb',
    });

    const source = formatGrooveModuleSource(groove);
    expect(source).toContain("import type { GroovePreset } from './types.ts';");
    expect(source).toContain('export const LEVEL4_MELINDA_DEMO_GROOVE: GroovePreset = {');
    expect(source).toContain("author: 'melinda',");
    expect(source).toContain('bpm: 102,');
  });

  it('rejects malformed or non-MIDI buffers cleanly', () => {
    expect(() => parseMidiToGroove(Uint8Array.from([1, 2, 3]))).toThrow();
    expect(() => parseMidiToGroove(Uint8Array.from(ascii('RIFF0000WAVEfmt ')))).toThrow();
  });
});
