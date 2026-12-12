import { DRUM_STYLES, validateGroovePreset } from './types.ts';
import type { DrumStyle, GroovePreset, KeysStep } from './types.ts';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export interface MidiToGrooveOptions {
  readonly level?: number;
  readonly id?: string;
  readonly name?: string;
  readonly style?: string;
  readonly author?: string;
  readonly bpm?: number;
  readonly swing?: number;
  readonly bars?: 1 | 2;
  readonly drumStyle?: DrumStyle;
}

export interface FormatGrooveOptions {
  readonly exportName?: string;
  readonly typesImportPath?: string;
}

interface MidiNoteEvent {
  readonly tick: number;
  readonly channel: number;
  readonly note: number;
  readonly velocity: number;
}

interface ParsedMidiData {
  readonly division: number;
  readonly bpm: number | undefined;
  readonly notes: readonly MidiNoteEvent[];
}

class BinaryReader {
  private readonly bytes: Uint8Array;
  private offset = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  get position(): number {
    return this.offset;
  }

  get remaining(): number {
    return this.bytes.length - this.offset;
  }

  seek(pos: number): void {
    if (pos < 0 || pos > this.bytes.length) {
      throw new Error(`MIDI seek out of bounds: ${pos}`);
    }
    this.offset = pos;
  }

  skip(count: number): void {
    this.seek(this.offset + count);
  }

  readU8(): number {
    if (this.offset >= this.bytes.length) {
      throw new Error('Unexpected end of MIDI stream while reading byte');
    }
    const value = this.bytes[this.offset];
    this.offset += 1;
    return value;
  }

  peekU8(): number {
    if (this.offset >= this.bytes.length) {
      throw new Error('Unexpected end of MIDI stream while peeking byte');
    }
    return this.bytes[this.offset];
  }

  readU16BE(): number {
    const b0 = this.readU8();
    const b1 = this.readU8();
    return (b0 << 8) | b1;
  }

  readU32BE(): number {
    const b0 = this.readU8();
    const b1 = this.readU8();
    const b2 = this.readU8();
    const b3 = this.readU8();
    return ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
  }

  readAscii(length: number): string {
    let out = '';
    for (let i = 0; i < length; i += 1) {
      out += String.fromCharCode(this.readU8());
    }
    return out;
  }

  readVlq(): number {
    let value = 0;
    for (let i = 0; i < 4; i += 1) {
      const byte = this.readU8();
      value = (value << 7) | (byte & 0x7f);
      if ((byte & 0x80) === 0) {
        return value;
      }
    }
    throw new Error('Malformed MIDI variable-length quantity (> 4 bytes)');
  }
}

function clampBpm(bpm: number): number {
  if (!Number.isFinite(bpm)) {
    return 100;
  }
  return Math.min(240, Math.max(40, Math.round(bpm)));
}

function clampLevel(level: number | undefined): number {
  if (level === undefined || !Number.isFinite(level)) {
    return 1;
  }
  return Math.min(7, Math.max(1, Math.trunc(level)));
}

function clampSwing(swing: number | undefined): number {
  if (swing === undefined || !Number.isFinite(swing)) {
    return 0.12;
  }
  return Math.min(0.5, Math.max(0, swing));
}

function midiNoteToScientificPitch(midiNote: number): string {
  const clamped = Math.min(119, Math.max(12, Math.trunc(midiNote)));
  const octave = Math.floor(clamped / 12) - 1;
  const name = NOTE_NAMES[clamped % 12] ?? 'C';
  return `${name}${octave}`;
}

function velocityToDrumChar(velocity: number): 'X' | 'x' | 'o' {
  if (velocity >= 105) {
    return 'X';
  }
  if (velocity >= 65) {
    return 'x';
  }
  return 'o';
}

function drumCharRank(char: string): number {
  switch (char) {
    case 'X':
      return 3;
    case 'x':
      return 2;
    case 'o':
      return 1;
    default:
      return 0;
  }
}

function parseSmf(bytes: Uint8Array): ParsedMidiData {
  if (bytes.length < 14) {
    throw new Error('Invalid MIDI file: buffer too short for MThd header');
  }

  const reader = new BinaryReader(bytes);
  const headerId = reader.readAscii(4);
  if (headerId !== 'MThd') {
    throw new Error(`Invalid MIDI header chunk "${headerId}", expected "MThd"`);
  }

  const headerLength = reader.readU32BE();
  if (headerLength < 6) {
    throw new Error(`Invalid MThd header length: ${headerLength}`);
  }

  const format = reader.readU16BE();
  if (format !== 0 && format !== 1) {
    throw new Error(`Unsupported MIDI format ${format}; only SMF Format 0 and 1 are supported`);
  }

  const ntracks = reader.readU16BE();
  const division = reader.readU16BE();
  if ((division & 0x8000) !== 0 || division === 0) {
    throw new Error('Unsupported MIDI time division; PPQ ticks per quarter note required');
  }

  if (headerLength > 6) {
    reader.skip(headerLength - 6);
  }

  let detectedBpm: number | undefined;
  const notes: MidiNoteEvent[] = [];
  let tracksParsed = 0;

  while (reader.remaining >= 8 && tracksParsed < ntracks) {
    const chunkId = reader.readAscii(4);
    const chunkLength = reader.readU32BE();
    if (chunkLength > reader.remaining) {
      throw new Error(`MIDI chunk "${chunkId}" length ${chunkLength} exceeds remaining bytes`);
    }

    const chunkStart = reader.position;
    const chunkEnd = chunkStart + chunkLength;

    if (chunkId !== 'MTrk') {
      reader.seek(chunkEnd);
      continue;
    }

    tracksParsed += 1;
    let absTick = 0;
    let runningStatus = 0;

    while (reader.position < chunkEnd) {
      const delta = reader.readVlq();
      absTick += delta;

      const nextByte = reader.peekU8();
      if (nextByte === 0xff) {
        reader.readU8(); // consume 0xFF
        runningStatus = 0;
        const metaType = reader.readU8();
        const metaLen = reader.readVlq();
        if (reader.position + metaLen > chunkEnd) {
          throw new Error('MIDI meta event exceeds track boundary');
        }
        if (metaType === 0x51 && metaLen === 3 && detectedBpm === undefined) {
          const b0 = reader.readU8();
          const b1 = reader.readU8();
          const b2 = reader.readU8();
          const usPerQuarter = (b0 << 16) | (b1 << 8) | b2;
          if (usPerQuarter > 0) {
            detectedBpm = clampBpm(60_000_000 / usPerQuarter);
          }
        } else {
          reader.skip(metaLen);
        }
        if (metaType === 0x2f) {
          reader.seek(chunkEnd);
          break;
        }
        continue;
      }

      if (nextByte === 0xf0 || nextByte === 0xf7) {
        reader.readU8(); // consume SysEx prefix
        runningStatus = 0;
        const sysexLen = reader.readVlq();
        if (reader.position + sysexLen > chunkEnd) {
          throw new Error('MIDI SysEx event exceeds track boundary');
        }
        reader.skip(sysexLen);
        continue;
      }

      if (nextByte >= 0xf1 && nextByte <= 0xfe) {
        const systemByte = reader.readU8();
        runningStatus = 0;
        if (systemByte === 0xf2) {
          reader.skip(2);
        } else if (systemByte === 0xf1 || systemByte === 0xf3) {
          reader.skip(1);
        }
        continue;
      }

      let data1: number;
      if (nextByte >= 0x80) {
        runningStatus = reader.readU8();
        data1 = reader.readU8();
      } else {
        if (runningStatus < 0x80 || runningStatus >= 0xf0) {
          throw new Error(`Invalid MIDI running status byte: 0x${runningStatus.toString(16)}`);
        }
        data1 = reader.readU8();
      }

      const messageType = runningStatus & 0xf0;
      const channel = runningStatus & 0x0f;

      if (messageType === 0xc0 || messageType === 0xd0) {
        continue;
      }

      const data2 = reader.readU8();
      if (messageType === 0x90 && data2 > 0) {
        notes.push({
          tick: absTick,
          channel,
          note: data1,
          velocity: data2,
        });
      }
    }

    reader.seek(chunkEnd);
  }

  return { division, bpm: detectedBpm, notes };
}

/**
 * Parses a Standard MIDI File (SMF Format 0 or 1) binary buffer and quantizes
 * GM drums (channel 10) plus bass/keys/lead pitched parts into a GroovePreset.
 */
export function parseMidiToGroove(bytes: Uint8Array, options: MidiToGrooveOptions = {}): GroovePreset {
  const parsed = parseSmf(bytes);
  const ticksPerStep = parsed.division / 4;

  const quantizedNotes = parsed.notes.map((event) => ({
    ...event,
    step: Math.round(event.tick / ticksPerStep),
  }));

  const inferredBars: 1 | 2 = quantizedNotes.some((n) => n.step >= 16 && n.step < 32) ? 2 : 1;
  const bars: 1 | 2 = options.bars === 1 || options.bars === 2 ? options.bars : inferredBars;
  const totalSteps = bars * 16;

  const drumStyle: DrumStyle = options.drumStyle ?? 'boombap';
  if (!DRUM_STYLES.includes(drumStyle)) {
    throw new Error(`Invalid drumStyle "${String(drumStyle)}". Expected one of: ${DRUM_STYLES.join(', ')}`);
  }

  const level = clampLevel(options.level);
  const bpm = options.bpm !== undefined ? clampBpm(options.bpm) : (parsed.bpm ?? 100);
  const swing = clampSwing(options.swing);
  const author = options.author?.trim() || 'system';
  const id = options.id?.trim() || `level${level}-custom`;
  const name = options.name?.trim() || `Level ${level} Custom Groove`;
  const style = options.style?.trim() || `Imported MIDI (${drumStyle})`;

  const kick = Array<string>(totalSteps).fill('.');
  const snare = Array<string>(totalSteps).fill('.');
  const clap = Array<string>(totalSteps).fill('.');
  const hatClosed = Array<string>(totalSteps).fill('.');
  const hatOpen = Array<string>(totalSteps).fill('.');
  let hasClap = false;
  let hasHatOpen = false;

  const bassBest = Array<{ note: number; velocity: number } | null>(totalSteps).fill(null);
  const keysStepNotes = Array.from({ length: totalSteps }, () => new Set<number>());
  const leadBest = Array<{ note: number; velocity: number } | null>(totalSteps).fill(null);

  const setDrumChar = (arr: string[], step: number, velocity: number): void => {
    const ch = velocityToDrumChar(velocity);
    if (drumCharRank(ch) > drumCharRank(arr[step] ?? '.')) {
      arr[step] = ch;
    }
  };

  for (const event of quantizedNotes) {
    if (event.step < 0 || event.step >= totalSteps) {
      continue;
    }

    if (event.channel === 9) {
      switch (event.note) {
        case 35:
        case 36:
          setDrumChar(kick, event.step, event.velocity);
          break;
        case 38:
        case 40:
          setDrumChar(snare, event.step, event.velocity);
          break;
        case 39:
          hasClap = true;
          setDrumChar(clap, event.step, event.velocity);
          break;
        case 42:
        case 44:
          setDrumChar(hatClosed, event.step, event.velocity);
          break;
        case 46:
          hasHatOpen = true;
          setDrumChar(hatOpen, event.step, event.velocity);
          break;
        default:
          break;
      }
      continue;
    }

    if (event.note < 48) {
      const current = bassBest[event.step];
      if (
        current === null ||
        event.velocity > current.velocity ||
        (event.velocity === current.velocity && event.note < current.note)
      ) {
        bassBest[event.step] = { note: event.note, velocity: event.velocity };
      }
    } else if (event.note <= 71) {
      keysStepNotes[event.step]?.add(event.note);
    } else {
      const current = leadBest[event.step];
      if (
        current === null ||
        event.velocity > current.velocity ||
        (event.velocity === current.velocity && event.note > current.note)
      ) {
        leadBest[event.step] = { note: event.note, velocity: event.velocity };
      }
    }
  }

  const bass: (string | null)[] = bassBest.map((entry) =>
    entry === null ? null : midiNoteToScientificPitch(entry.note),
  );

  const keys: KeysStep[] = keysStepNotes.map((noteSet) => {
    if (noteSet.size === 0) {
      return null;
    }
    const sortedPitches = [...noteSet].sort((a, b) => a - b).map((n) => midiNoteToScientificPitch(n));
    const uniquePitches = [...new Set(sortedPitches)];
    if (uniquePitches.length === 1) {
      return uniquePitches[0] ?? null;
    }
    return uniquePitches;
  });

  const lead: (string | null)[] = leadBest.map((entry) =>
    entry === null ? null : midiNoteToScientificPitch(entry.note),
  );

  const drums = {
    kick: kick.join(''),
    snare: snare.join(''),
    ...(hasClap ? { clap: clap.join('') } : {}),
    hatClosed: hatClosed.join(''),
    ...(hasHatOpen ? { hatOpen: hatOpen.join('') } : {}),
  };

  const preset: GroovePreset = {
    level,
    id,
    name,
    style,
    author,
    bpm,
    swing,
    bars,
    drumStyle,
    drums,
    bass,
    keys,
    lead,
  };

  const errors = validateGroovePreset(preset);
  if (errors.length > 0) {
    throw new Error(`Generated groove failed validation: ${errors.join('; ')}`);
  }

  return preset;
}

function escapeSingleQuoted(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
}

function toUpperIdentifier(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
  if (cleaned.length === 0) {
    return 'CUSTOM_GROOVE';
  }
  const prefixed = /^[0-9]/.test(cleaned) ? `GROOVE_${cleaned}` : cleaned;
  return prefixed.endsWith('_GROOVE') ? prefixed : `${prefixed}_GROOVE`;
}

function formatNullablePitchArray(steps: readonly (string | null)[], indent: string): string {
  const items = steps.map((step) => (step === null ? 'null' : `'${escapeSingleQuoted(step)}'`));
  return `[\n${indent}  ${items.join(', ')},\n${indent}]`;
}

function formatKeysArray(steps: readonly KeysStep[], indent: string): string {
  const items = steps.map((step) => {
    if (step === null) {
      return 'null';
    }
    if (typeof step === 'string') {
      return `'${escapeSingleQuoted(step)}'`;
    }
    const notes = step.map((n) => `'${escapeSingleQuoted(n)}'`).join(', ');
    return `[${notes}]`;
  });
  return `[\n${indent}  ${items.join(', ')},\n${indent}]`;
}

/**
 * Formats a GroovePreset into a standalone TypeScript module matching src/audio/grooves/.
 */
export function formatGrooveModuleSource(groove: GroovePreset, options: FormatGrooveOptions = {}): string {
  const exportName = options.exportName?.trim() || toUpperIdentifier(groove.id);
  const typesImportPath = options.typesImportPath?.trim() || './types.ts';

  const drumLines = [
    `    kick: '${escapeSingleQuoted(groove.drums.kick)}',`,
    `    snare: '${escapeSingleQuoted(groove.drums.snare)}',`,
    ...(groove.drums.clap !== undefined ? [`    clap: '${escapeSingleQuoted(groove.drums.clap)}',`] : []),
    `    hatClosed: '${escapeSingleQuoted(groove.drums.hatClosed)}',`,
    ...(groove.drums.hatOpen !== undefined
      ? [`    hatOpen: '${escapeSingleQuoted(groove.drums.hatOpen)}',`]
      : []),
  ];

  const turnaroundLines = groove.turnaroundFill
    ? [
        '  turnaroundFill: {',
        ...(groove.turnaroundFill.snare !== undefined
          ? [`    snare: '${escapeSingleQuoted(groove.turnaroundFill.snare)}',`]
          : []),
        ...(groove.turnaroundFill.hatRoll !== undefined
          ? [`    hatRoll: '${escapeSingleQuoted(groove.turnaroundFill.hatRoll)}',`]
          : []),
        '  },',
      ]
    : [];

  return [
    `import type { GroovePreset } from '${escapeSingleQuoted(typesImportPath)}';`,
    '',
    `export const ${exportName}: GroovePreset = {`,
    `  level: ${groove.level},`,
    `  id: '${escapeSingleQuoted(groove.id)}',`,
    `  name: '${escapeSingleQuoted(groove.name)}',`,
    `  style: '${escapeSingleQuoted(groove.style)}',`,
    `  author: '${escapeSingleQuoted(groove.author)}',`,
    `  bpm: ${groove.bpm},`,
    `  swing: ${groove.swing},`,
    `  bars: ${groove.bars},`,
    `  drumStyle: '${groove.drumStyle}',`,
    '  drums: {',
    ...drumLines,
    '  },',
    `  bass: ${formatNullablePitchArray(groove.bass, '  ')},`,
    `  keys: ${formatKeysArray(groove.keys, '  ')},`,
    `  lead: ${formatNullablePitchArray(groove.lead, '  ')},`,
    ...turnaroundLines,
    '};',
    '',
  ].join('\n');
}
