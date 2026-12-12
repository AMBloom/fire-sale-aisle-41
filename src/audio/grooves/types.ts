export const DRUM_STYLES = ['boombap', 'lofi', 'gfunk', 'mobb', 'hyphy', 'trap808'] as const;

export type DrumStyle = (typeof DRUM_STYLES)[number];

export type KeysStep = string | readonly string[] | null;

export interface GroovePreset {
  readonly level: number;
  readonly id: string;
  readonly name: string;
  readonly style: string;
  readonly author: 'system' | 'melinda' | (string & {});
  readonly bpm: number;
  readonly swing: number; // 0..0.35
  readonly bars: 1 | 2; // 16 or 32 16th-note steps
  readonly drumStyle: DrumStyle;
  readonly drums: {
    readonly kick: string;
    readonly snare: string;
    readonly clap?: string;
    readonly hatClosed: string;
    readonly hatOpen?: string;
  };
  readonly bass: readonly (string | null)[];
  readonly keys: readonly KeysStep[];
  readonly lead: readonly (string | null)[];
  readonly turnaroundFill?: {
    readonly snare?: string; // 16-char pattern used on bar 4 / turnaround bar
    readonly hatRoll?: string; // 16-char urgency double-time hat pattern
  };
}

const SCIENTIFIC_PITCH_RE = /^[A-G][#b]?[0-8]$/;
const DRUM_GRID_RE = /^[Xxo.-]+$/;

/**
 * Maps a single character from a 16-step drum grid string into normalized velocity [0..1].
 */
export function parseDrumStepVelocity(char: string): number {
  switch (char) {
    case 'X':
      return 1.0;
    case 'x':
      return 0.82;
    case 'o':
      return 0.42;
    case '.':
    case '-':
    default:
      return 0;
  }
}

/**
 * Checks whether a string is a valid scientific pitch name (e.g. "F2", "Ab3", "C#5").
 */
export function isValidScientificPitch(pitch: string): boolean {
  return SCIENTIFIC_PITCH_RE.test(pitch);
}

function validateDrumPattern(
  label: string,
  pattern: string | undefined,
  expectedLength: number,
  errors: string[],
  required: boolean,
): void {
  if (pattern === undefined) {
    if (required) {
      errors.push(`${label} is required`);
    }
    return;
  }
  if (pattern.length !== expectedLength) {
    errors.push(`${label} must have length ${expectedLength}, got ${pattern.length}`);
  }
  if (pattern.length > 0 && !DRUM_GRID_RE.test(pattern)) {
    errors.push(`${label} contains invalid grid characters (allowed: X, x, o, ., -)`);
  }
}

/**
 * Validates a GroovePreset schema, returning an empty array when valid.
 */
export function validateGroovePreset(groove: GroovePreset): readonly string[] {
  const errors: string[] = [];

  if (!Number.isInteger(groove.level) || groove.level < 1 || groove.level > 7) {
    errors.push(`level must be an integer between 1 and 7, got ${groove.level}`);
  }
  if (typeof groove.id !== 'string' || groove.id.trim().length === 0) {
    errors.push('id must be a non-empty string');
  }
  if (typeof groove.name !== 'string' || groove.name.trim().length === 0) {
    errors.push('name must be a non-empty string');
  }
  if (typeof groove.style !== 'string' || groove.style.trim().length === 0) {
    errors.push('style must be a non-empty string');
  }
  if (typeof groove.author !== 'string' || groove.author.trim().length === 0) {
    errors.push('author must be a non-empty string');
  }
  if (!Number.isFinite(groove.bpm) || groove.bpm < 40 || groove.bpm > 240) {
    errors.push(`bpm must be in 40..240, got ${groove.bpm}`);
  }
  if (!Number.isFinite(groove.swing) || groove.swing < 0 || groove.swing > 0.5) {
    errors.push(`swing must be in 0..0.5, got ${groove.swing}`);
  }
  if (groove.bars !== 1 && groove.bars !== 2) {
    errors.push(`bars must be 1 or 2, got ${String(groove.bars)}`);
  }
  if (!DRUM_STYLES.includes(groove.drumStyle)) {
    errors.push(`drumStyle "${String(groove.drumStyle)}" is not valid`);
  }

  const expectedSteps = (groove.bars === 2 ? 2 : 1) * 16;

  validateDrumPattern('drums.kick', groove.drums.kick, expectedSteps, errors, true);
  validateDrumPattern('drums.snare', groove.drums.snare, expectedSteps, errors, true);
  validateDrumPattern('drums.clap', groove.drums.clap, expectedSteps, errors, false);
  validateDrumPattern('drums.hatClosed', groove.drums.hatClosed, expectedSteps, errors, true);
  validateDrumPattern('drums.hatOpen', groove.drums.hatOpen, expectedSteps, errors, false);

  if (groove.turnaroundFill) {
    validateDrumPattern('turnaroundFill.snare', groove.turnaroundFill.snare, 16, errors, false);
    validateDrumPattern('turnaroundFill.hatRoll', groove.turnaroundFill.hatRoll, 16, errors, false);
  }

  if (groove.bass.length !== expectedSteps) {
    errors.push(`bass must have ${expectedSteps} steps, got ${groove.bass.length}`);
  }
  groove.bass.forEach((step, idx) => {
    if (step !== null && !isValidScientificPitch(step)) {
      errors.push(`bass[${idx}] has invalid pitch "${String(step)}"`);
    }
  });

  if (groove.keys.length !== expectedSteps) {
    errors.push(`keys must have ${expectedSteps} steps, got ${groove.keys.length}`);
  }
  groove.keys.forEach((step, idx) => {
    if (step === null) {
      return;
    }
    if (typeof step === 'string') {
      if (!isValidScientificPitch(step)) {
        errors.push(`keys[${idx}] has invalid pitch "${step}"`);
      }
      return;
    }
    if (!Array.isArray(step) || step.length === 0) {
      errors.push(`keys[${idx}] chord array must be non-empty`);
      return;
    }
    step.forEach((note, noteIdx) => {
      if (typeof note !== 'string' || !isValidScientificPitch(note)) {
        errors.push(`keys[${idx}][${noteIdx}] has invalid pitch "${String(note)}"`);
      }
    });
  });

  if (groove.lead.length !== expectedSteps) {
    errors.push(`lead must have ${expectedSteps} steps, got ${groove.lead.length}`);
  }
  groove.lead.forEach((step, idx) => {
    if (step !== null && !isValidScientificPitch(step)) {
      errors.push(`lead[${idx}] has invalid pitch "${String(step)}"`);
    }
  });

  return errors;
}
