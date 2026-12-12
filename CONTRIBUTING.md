# Contributing

The house rules live in [`.antigravity/rules.md`](.antigravity/rules.md). They apply to everyone and every tool, not only the agent the file is named for. Read them before your first change; they are short. The ones people trip over:

- Leave Melinda's groove files in `src/audio/grooves/` and the approved `brandon-final.*` sprites alone.
- Keep the 960×540 canvas and integer pixel scales.
- `docs/project-bible.md` is the design and technical source of truth.

## Workflow

- **Claim an issue before you write code.** Check it first: if it already has an assignee or a linked pull request, someone else is on it, so pick another or ask. Otherwise assign yourself (`gh issue edit N --add-assignee @me`) and open a draft pull request with `Closes #N` straight away, even before it does anything. This applies to agents too.
- One branch and one pull request per issue, with `Closes #N` in the description.
- The `claims` check fails a pull request that closes an issue another open pull request already closes, or an issue that is already closed.
- CI (`verify`, then `e2e`) must be green before merging.

## Before you push

```bash
npm run typecheck && npm run lint && npm run format:check && npm test && npm run build
npm run test:e2e   # when you touch scenes, audio or src/app
```

`npm run test:e2e` needs the Playwright browser once: `npx playwright install chromium`.
