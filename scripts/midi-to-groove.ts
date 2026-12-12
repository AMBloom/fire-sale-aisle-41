import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { DRUM_STYLES } from '../src/audio/grooves/types.ts';
import type { DrumStyle } from '../src/audio/grooves/types.ts';
import { formatGrooveModuleSource, parseMidiToGroove } from '../src/audio/grooves/midiParser.ts';

interface CliArgs {
  help: boolean;
  inputPath?: string;
  outPath?: string;
  level: number;
  bpm?: number;
  author: string;
  bars?: 1 | 2;
  drumStyle?: DrumStyle;
  name?: string;
  force: boolean;
}

const MELINDA_AUTHOR_RE = /author:\s*['"]melinda['"]/;

function printHelp(): void {
  process.stdout.write(
    [
      'Usage: node scripts/midi-to-groove.ts <input.mid> --level N --out <path> [options]',
      '',
      'Options:',
      '  --level <1..7>        Department level (default: 1)',
      '  --out <path>          Output .groove.ts file path (required)',
      '  --bpm <40..240>       Override BPM detected from MIDI tempo meta event',
      '  --author <name>       Groove author tag (default: system; e.g. melinda)',
      '  --bars <1|2>          Force 1-bar (16 steps) or 2-bar (32 steps)',
      `  --style <drumStyle>   Drum style (${DRUM_STYLES.join('|')})`,
      '  --name "<title>"      Human-readable groove name',
      '  --force               Allow overwriting an existing author: "melinda" file',
      '  -h, --help            Show this help message',
      '',
    ].join('\n'),
  );
}

function takeValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('-')) {
    throw new Error(`Missing value for ${flag}`);
  }
  return value;
}

function parseArgs(argv: readonly string[]): CliArgs {
  const parsed: CliArgs = {
    help: false,
    level: 1,
    author: 'system',
    force: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === undefined) {
      continue;
    }

    if (arg === '-h' || arg === '--help') {
      parsed.help = true;
      continue;
    }
    if (arg === '--force') {
      parsed.force = true;
      continue;
    }
    if (arg === '--level') {
      const val = Number(takeValue(argv, i, arg));
      if (!Number.isInteger(val) || val < 1 || val > 7) {
        throw new Error(`--level must be an integer between 1 and 7, got "${argv[i + 1]}"`);
      }
      parsed.level = val;
      i += 1;
      continue;
    }
    if (arg === '--out') {
      parsed.outPath = takeValue(argv, i, arg);
      i += 1;
      continue;
    }
    if (arg === '--bpm') {
      const val = Number(takeValue(argv, i, arg));
      if (!Number.isFinite(val) || val < 40 || val > 240) {
        throw new Error(`--bpm must be between 40 and 240, got "${argv[i + 1]}"`);
      }
      parsed.bpm = Math.round(val);
      i += 1;
      continue;
    }
    if (arg === '--author') {
      parsed.author = takeValue(argv, i, arg);
      i += 1;
      continue;
    }
    if (arg === '--bars') {
      const val = Number(takeValue(argv, i, arg));
      if (val !== 1 && val !== 2) {
        throw new Error(`--bars must be 1 or 2, got "${argv[i + 1]}"`);
      }
      parsed.bars = val;
      i += 1;
      continue;
    }
    if (arg === '--style') {
      const styleVal = takeValue(argv, i, arg);
      if (!DRUM_STYLES.includes(styleVal as DrumStyle)) {
        throw new Error(`--style must be one of ${DRUM_STYLES.join(', ')}, got "${styleVal}"`);
      }
      parsed.drumStyle = styleVal as DrumStyle;
      i += 1;
      continue;
    }
    if (arg === '--name') {
      parsed.name = takeValue(argv, i, arg);
      i += 1;
      continue;
    }
    if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    }
    if (parsed.inputPath !== undefined) {
      throw new Error(`Unexpected extra positional argument: ${arg}`);
    }
    parsed.inputPath = arg;
  }

  return parsed;
}

function deriveGrooveId(outPath: string, level: number): string {
  const filename = outPath.split(/[\\/]/).pop() ?? '';
  const stripped = filename.replace(/\.groove\.ts$/i, '').replace(/\.ts$/i, '');
  return stripped.length > 0 ? stripped : `level${level}-custom`;
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  if (!args.inputPath) {
    throw new Error('Missing <input.mid> path. Run with --help for usage.');
  }
  if (!args.outPath) {
    throw new Error('Missing --out <path>. Run with --help for usage.');
  }

  const inputAbs = resolve(process.cwd(), args.inputPath);
  const outAbs = resolve(process.cwd(), args.outPath);

  if (existsSync(outAbs) && !args.force) {
    const existing = readFileSync(outAbs, 'utf8');
    if (MELINDA_AUTHOR_RE.test(existing)) {
      throw new Error(
        `Refusing to overwrite protected Melinda-authored groove file: ${args.outPath} (pass --force to override)`,
      );
    }
  }

  const midiBytes = new Uint8Array(readFileSync(inputAbs));
  const groove = parseMidiToGroove(midiBytes, {
    level: args.level,
    id: deriveGrooveId(outAbs, args.level),
    author: args.author,
    ...(args.bpm !== undefined ? { bpm: args.bpm } : {}),
    ...(args.bars !== undefined ? { bars: args.bars } : {}),
    ...(args.drumStyle !== undefined ? { drumStyle: args.drumStyle } : {}),
    ...(args.name !== undefined ? { name: args.name } : {}),
  });

  const source = formatGrooveModuleSource(groove);
  mkdirSync(dirname(outAbs), { recursive: true });
  writeFileSync(outAbs, source, 'utf8');

  process.stdout.write(
    `Wrote ${args.outPath} (level ${groove.level}, ${groove.bpm} BPM, ${groove.bars} bar(s), author: ${groove.author})\n`,
  );
}

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Error: ${message}\n`);
  process.exitCode = 1;
}
