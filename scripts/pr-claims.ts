/**
 * Fails a pull request that claims (`Closes #N` and the like) an issue another open pull request
 * already claims, or one that is already closed. Two people building the same issue is how #84
 * landed twice (#85, #86).
 *
 * Usage (in CI): node scripts/pr-claims.ts
 *   Needs GITHUB_TOKEN, GITHUB_REPOSITORY (owner/name) and PR_NUMBER.
 */
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const CLOSING_REF = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+#(\d+)\b/gi;

/** Issue numbers a pull request body closes, in order, without repeats. */
export function closedIssues(body: string | null | undefined): number[] {
  const found = new Set<number>();
  for (const match of (body ?? '').matchAll(CLOSING_REF)) {
    found.add(Number(match[1]));
  }
  return [...found];
}

export interface OpenPull {
  readonly number: number;
  readonly body: string | null;
  readonly state?: string;
}

export interface Conflict {
  readonly issue: number;
  readonly reason: string;
}

/** Why this pull request's claims clash with other open pulls or with already-closed issues. */
export function findConflicts(
  self: OpenPull,
  others: readonly OpenPull[],
  closedIssueNumbers: ReadonlySet<number>,
): Conflict[] {
  const conflicts: Conflict[] = [];
  for (const issue of closedIssues(self.body)) {
    if (closedIssueNumbers.has(issue)) {
      conflicts.push({ issue, reason: `#${issue} is already closed` });
    }
    for (const other of others) {
      if (other.number !== self.number && closedIssues(other.body).includes(issue)) {
        conflicts.push({ issue, reason: `#${other.number} already closes #${issue}` });
      }
    }
  }
  return conflicts;
}

async function gh<T>(path: string): Promise<T> {
  const res = await fetch(`https://api.github.com/${path}`, {
    headers: {
      authorization: `Bearer ${process.env.GITHUB_TOKEN ?? ''}`,
      accept: 'application/vnd.github+json',
    },
  });
  if (!res.ok) {
    throw new Error(`GET ${path}: ${res.status}`);
  }
  return (await res.json()) as T;
}

async function main(): Promise<void> {
  const repo = process.env.GITHUB_REPOSITORY;
  const prNumber = Number(process.env.PR_NUMBER);
  if (!repo || !Number.isInteger(prNumber)) {
    throw new Error('GITHUB_REPOSITORY and PR_NUMBER are required');
  }
  const self = await gh<OpenPull>(`repos/${repo}/pulls/${prNumber}`);
  // Editing a pull request after it merged re-runs this check, and by then its own issues are
  // closed (#97 closing #82). A merged or closed pull request has nothing left to clash with.
  if (self.state !== undefined && self.state !== 'open') {
    console.warn(`#${prNumber} is ${self.state}: nothing to check`);
    return;
  }
  const others = await gh<OpenPull[]>(`repos/${repo}/pulls?state=open&per_page=100`);
  const closed = new Set<number>();
  for (const issue of closedIssues(self.body)) {
    const info = await gh<{ state: string; pull_request?: unknown }>(`repos/${repo}/issues/${issue}`);
    if (info.state === 'closed') {
      closed.add(issue);
    }
  }
  const conflicts = findConflicts(self, others, closed);
  if (conflicts.length === 0) {
    console.warn(
      `#${prNumber} claims ${
        closedIssues(self.body)
          .map((n) => `#${n}`)
          .join(', ') || 'no issues'
      }: no clash`,
    );
    return;
  }
  for (const c of conflicts) {
    console.error(`::error::${c.reason}. Someone else is on it: coordinate before building it twice.`);
  }
  process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
