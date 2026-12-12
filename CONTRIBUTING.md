# Contributing

The house rules live in [`.antigravity/rules.md`](.antigravity/rules.md). They apply to everyone and every tool, not only the agent the file is named for. Read them before your first change; they are short. The ones people trip over:

- Leave Melinda's groove files in `src/audio/grooves/` and the approved `brandon-final.*` sprites alone.
- Keep the 960×540 canvas and integer pixel scales.
- `docs/project-bible.md` is the design and technical source of truth.

## Workflow

- One branch and one pull request per issue, with `Closes #N` in the description.
- CI (`verify`, then `e2e`) must be green before merging.

## Before you push

```bash
npm run typecheck && npm run lint && npm run format:check && npm test && npm run build
npm run test:e2e   # when you touch scenes, audio or src/app
```

`npm run test:e2e` needs the Playwright browser once: `npx playwright install chromium`.
