import { describe, expect, it } from 'vitest';
import { closedIssues, findConflicts } from './pr-claims.ts';

describe('closedIssues', () => {
  it('reads GitHub closing keywords, any case, without repeats', () => {
    expect(closedIssues('Closes #84\nfixes #20, resolved: #7 and Closes #84')).toEqual([84, 20, 7]);
  });

  it('ignores plain mentions', () => {
    expect(closedIssues('Part of #4. See #19 and #20.')).toEqual([]);
    expect(closedIssues(null)).toEqual([]);
  });
});

describe('findConflicts', () => {
  const self = { number: 86, body: 'Closes #84' };

  it('flags an issue another open pull request already closes (the #85/#86 case)', () => {
    expect(findConflicts(self, [{ number: 85, body: 'Closes #84' }, self], new Set())).toEqual([
      { issue: 84, reason: '#85 already closes #84' },
    ]);
  });

  it('flags an issue that is already closed', () => {
    expect(findConflicts(self, [self], new Set([84]))).toEqual([
      { issue: 84, reason: '#84 is already closed' },
    ]);
  });

  it('passes when nobody else claims the issue', () => {
    expect(findConflicts(self, [self, { number: 88, body: 'Closes #20' }], new Set())).toEqual([]);
  });
});
