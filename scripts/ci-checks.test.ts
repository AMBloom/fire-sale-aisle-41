import { describe, expect, it } from 'vitest';
import { checksToRun, globToRegExp } from './ci-checks.ts';

describe('globToRegExp', () => {
  it('lets ** cross folders and keeps * inside one', () => {
    expect(globToRegExp('src/**').test('src/game/scenes/HudScene.ts')).toBe(true);
    expect(globToRegExp('src/*.ts').test('src/game/x.ts')).toBe(false);
    expect(globToRegExp('src/*.ts').test('src/main.ts')).toBe(true);
  });

  it('treats dots literally', () => {
    expect(globToRegExp('.nvmrc').test('xnvmrc')).toBe(false);
    expect(globToRegExp('.nvmrc').test('.nvmrc')).toBe(true);
  });
});

describe('checksToRun', () => {
  it('skips verify and e2e for a docs-only change, but still checks formatting', () => {
    expect(checksToRun(['docs/project-bible.md', 'README.md'])).toEqual({
      format: true,
      verify: false,
      e2e: false,
    });
  });

  it('runs everything for a source change', () => {
    expect(checksToRun(['src/game/scenes/HudScene.ts'])).toEqual({ format: true, verify: true, e2e: true });
  });

  it('runs only e2e (and format) when only the Playwright config changed', () => {
    expect(checksToRun(['playwright.config.ts'])).toEqual({ format: true, verify: false, e2e: true });
  });

  it('runs everything when the CI workflow changes', () => {
    expect(checksToRun(['.github/workflows/ci.yml'])).toEqual({ format: true, verify: true, e2e: true });
  });

  it('runs everything when the changed files are unknown', () => {
    expect(checksToRun(null)).toEqual({ format: true, verify: true, e2e: true });
  });

  it('runs nothing for an empty diff', () => {
    expect(checksToRun([])).toEqual({ format: false, verify: false, e2e: false });
  });
});
