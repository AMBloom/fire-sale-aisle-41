/**
 * Which CI checks a change needs. Each check names its inputs; a check whose inputs did not change
 * is skipped. If the changed files can't be worked out, every check runs.
 *
 * Usage (in CI): node scripts/ci-checks.ts <base-ref>
 *   Diffs <base-ref>...HEAD and appends `<check>=true|false` lines to $GITHUB_OUTPUT (stdout locally).
 *   With no base, or an all-zero one (a new branch push), every check runs.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/** Files every code check reads: the source, its tooling, and this CI setup itself. */
const CODE_INPUTS = [
  'src/**',
  'scripts/**',
  'tests/**',
  'public/**',
  'index.html',
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  'eslint.config.js',
  '.nvmrc',
  '.github/workflows/**',
] as const;

export const CHECK_INPUTS = {
  /** Prettier reads almost every file, docs included. */
  format: ['**'],
  /** typecheck, lint, unit tests, build. */
  verify: [...CODE_INPUTS],
  /** Playwright against the built game. */
  e2e: [...CODE_INPUTS, 'playwright.config.ts'],
} as const satisfies Record<string, readonly string[]>;

export type CheckName = keyof typeof CHECK_INPUTS;

/** Glob to RegExp: `**` spans folders, `*` stays inside one, everything else is literal. */
export function globToRegExp(glob: string): RegExp {
  let out = '';
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob[i];
    if (ch === '*' && glob[i + 1] === '*') {
      out += '.*';
      i += 1;
    } else if (ch === '*') {
      out += '[^/]*';
    } else {
      out += ch.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${out}$`);
}

/** For each check, whether any changed file matches one of its inputs. `null` means unknown: run all. */
export function checksToRun(changedFiles: readonly string[] | null): Record<CheckName, boolean> {
  const result = {} as Record<CheckName, boolean>;
  for (const [name, globs] of Object.entries(CHECK_INPUTS) as Array<[CheckName, readonly string[]]>) {
    if (changedFiles === null) {
      result[name] = true;
      continue;
    }
    const patterns = globs.map(globToRegExp);
    result[name] = changedFiles.some((file) => patterns.some((re) => re.test(file)));
  }
  return result;
}

function changedFilesSince(base: string | undefined): string[] | null {
  if (!base || /^0+$/.test(base)) {
    return null;
  }
  try {
    const out = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { encoding: 'utf8' });
    return out.split('\n').filter((line) => line.length > 0);
  } catch {
    return null;
  }
}

// CI runs Node 22 (.nvmrc), which has no import.meta.main.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const changed = changedFilesSince(process.argv[2]);
  const run = checksToRun(changed);
  const lines = Object.entries(run).map(([name, on]) => `${name}=${on}`);
  const summary =
    changed === null ? 'changed files unknown: running every check' : `${changed.length} changed file(s)`;
  console.warn(`${summary}\n${lines.join('\n')}`);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`);
  }
}
