# Fire Sale: Aisle 41 — Antigravity Repository Rules & Guardrails

These rules are non-negotiable across all sprints and subagent lanes.

1. **Pixel Grid Lock & Nearest-Neighbor Scaling**
   - World tile grid is locked to `32×32` px while Brandon's character atlas (`brandon-atlas.png`) uses native `48×48` px grid frames (1:1 pixel density with transparent padding around his `32×48` silhouette so arms and stride never clip, rendered strictly at integer scale `1`).
   - Render exclusively with `pixelArt: true` (`antialias: false`, `antialiasGL: false`, `roundPixels: true`) and CSS `image-rendering: pixelated`.
   - Use integer-only sprite and UI scales (`1`, `2`, `3`, …)—never apply fractional scaling (e.g., `1.5`), mixed pixel densities, or bilinear smoothing.

2. **Logical Canvas Resolution**
   - Logical game viewport is locked to `960×540` (16:9), scaling via `Phaser.Scale.FIT` + `Phaser.Scale.CENTER_BOTH`.

3. **100% Procedural Web Audio / Tone.js Synthesis**
   - All music and SFX must be synthesized procedurally via Web Audio / Tone.js.
   - Never introduce external licensed audio sample packs or pre-recorded music loops.
   - Defer Tone.js audio node allocation (`Tone.Gain`, `Tone.Volume`, `Tone.Limiter`, synths) until user gesture (`AudioEngine.init()`) so browsers emit zero autoplay warnings on page load.

4. **Melinda Protection Rule (Music & Approved Art Boundary)**
   - **Never** overwrite, reformat, or refactor any file in `src/audio/grooves/` containing `author: "melinda"` (unless explicitly instructed by Andrew/Melinda).
   - **Never** overwrite approved final Brandon sprite sheets matching `assets/sprites/brandon-final.*`.

5. **Mandatory Verification Gate**
   - Every task must pass:
     ```bash
     npm run typecheck && npm run lint && npm run test
     ```
     before completion. Keep `tsconfig.json` strict (`"noEmit": true`, `"erasableSyntaxOnly": true`, `"verbatimModuleSyntax": true`).

6. **Single Source of Truth & Scope Discipline**
   - Keep `docs/project-bible.md` as the canonical design & technical specification.
   - Log any intentional scope or balance deviations explicitly.

7. **Context & Search Hygiene (Anti-Stall Guard)**
   - **Never** run recursive `grep` / `rg` or read large bundled/type files inside `node_modules/` (e.g., `phaser.json` / `phaser.d.ts`).
   - Use Context7 MCP (`context7_context7`) for library API lookups instead.
