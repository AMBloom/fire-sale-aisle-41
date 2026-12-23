# Hands-On QA Issue Log (Sprint 5 Playtest -> Sprint 6 Backlog)

Structured log of findings from Andrew's hands-on QA pass on the Sprint 5 build. This document drives Sprint 6 prioritization and verification.

## Summary

> All seven Sprint 5 QA entries (`QA-001`–`QA-007`) are now resolved on `main` ahead of `v1.0.1`. Live issue history remains on the GitHub issue tracker; the numbers below link each entry to its closing issue(s).

| ID       | Severity            | Area                      | Summary                                                                                         | Status     | Tracker       |
| :------- | :------------------ | :------------------------ | :---------------------------------------------------------------------------------------------- | :--------- | :------------ |
| `QA-001` | P0 — Major Gameplay | Level Generation / Fire   | Cake spawns too close to initial fire fronts, causing unfairly fast `cake_burned` losses        | `Resolved` | #2            |
| `QA-002` | P1 — High           | Audio                     | Audio silent on initial load until hard refresh (`AudioContext` autoplay/unlock race)           | `Resolved` | #3, #127      |
| `QA-003` | P1 — High           | Viewport & HUD Layout     | Fixed HUD overlays obscure playfield edges while `960×540` canvas leaves unused sidebars        | `Resolved` | #20           |
| `QA-004` | P1 — High           | UI Overlap                | Cat points popup and Forty's cat-rescue flavor quip collide in world space                      | `Resolved` | #21           |
| `QA-005` | P2 — Polish         | Character Art / Animation | Brandon sprite movement frames do not strongly convey pushing the shopping cart                 | `Resolved` | #36           |
| `QA-006` | P2 — Investigation  | Dev Environment           | `npm run dev` (`localhost:3000`) renders blank while `npm run preview` (`localhost:4173`) works | `Resolved` | #25           |
| `QA-007` | P2 — Polish         | UI Polish (Sprint 5 Nits) | Pause double arrows, narrow thermal receipt spacing, and clipboard fallback toast accuracy      | `Resolved` | #22, #23, #24 |

---

## P0 — Blocker / Major

### `QA-001` — Cake Spawns Too Close to Fire Fronts (Unfairly Fast Cake-Burn Losses)

- **ID:** `QA-001`
- **Tracker:** #2
- **Severity:** P0 — Major Gameplay
- **Area:** Level Generation / Fire Progression
- **Status:** `Resolved` (closed via #2; cake placement & fair-fire invariants shipped prior to `v1.0.0`).
- **Observed Issue:**
  On multiple levels, the birthday cake spawns too close to initial flame fronts, causing rapid `cake_burned` losses before the player has reasonable time to rescue cats, collect shopping list items, and reach the cake.
- **Suspected Root Cause / Target Files:**
  - `src/game/world/MazeGenerator.ts` (`pickSpawnAndCake`)
  - `src/game/world/FireEngine.ts` (`seedInitialFronts`)
  - Pattern mismatches across levels:
    - **Level 2 (`DUAL_CORNER`):** Burns NW/SE, but cake can spawn in NW/SE.
    - **Level 3 (`NORTH_SPARKS`):** Burns North edge, but cake spawns in NE/NW.
    - **Level 4 (`EAST_WEST_PINCER`):** Burns both E/W edges, but cake spawns near E/W corners instead of the center column.
    - **Level 5 (`THREE_SIDED`):** Burns W/N/S, but cake spawns near N/S walls instead of mid-East.
    - **Level 6 (`GREASE_WAVE`):** Burns W/NW, but cake can spawn in NW/SW instead of far SE.
- **Proposed Resolution:**
  Recalculate spawn and cake placement per `FirePattern` (or score walkable tiles by BFS/Manhattan distance from the seeded fire front) so the cake is placed in the last region of the map the fire reaches, giving the player maximal objective time and guaranteeing a fair clear window even as flames consume the warehouse. Add Vitest invariants in `tests/` (`MazeGenerator.test.ts` / `FireEngine.test.ts`) verifying cake-to-fire distance and time-to-cake-burn margins across all 7 levels.

---

## P1 — High

### `QA-002` — Audio Silent on Initial Load Until Hard Refresh

- **ID:** `QA-002`
- **Tracker:** #3
- **Severity:** P1 — High
- **Area:** Audio / Web Audio Autoplay Unlock
- **Status:** `Resolved` (closed via #3; cold-load synchronous `AudioContext` unlock and ambient Title lobby groove further hardened in #127 / PR #143).
- **Observed Issue:**
  On `npm run preview` (`localhost:4173`), both music and SFX remained completely silent on initial load even with audio enabled and the browser tab unmuted; audio started working only after a browser hard refresh. Chrome DevTools logged `The AudioContext was not allowed to start` warnings from `tone-*.js` on load.
- **Suspected Root Cause / Target Files:**
  - `src/audio/engine.ts`
  - `src/audio/director.ts`
  - `src/app/audioBridge.ts`
  - `src/app/main.ts`
  - Investigate both:
    1. Any early Tone.js `getTransport()` / `getContext()` access occurring before a user gesture.
    2. The unlock race where `AudioDirector.applyGrooveAndStart()` clears `pendingStart` while `AudioEngine._state !== 'running'`, leaving the transport stopped once a user gesture finally unlocks audio.
- **Proposed Resolution:**
  Audit all Tone.js calls prior to `unlock()`, ensure `AudioDirector` cleanly starts or resumes whenever `AudioContext` transitions to `'running'` on any user gesture, and verify first-load audio playback in a fresh Chrome session (without `--autoplay-policy=no-user-gesture-required`).

### `QA-003` — HUD Elements Obscure Critical Playfield Space & Unused Sidebars on Laptop Screen

- **ID:** `QA-003`
- **Tracker:** #20
- **Severity:** P1 — High
- **Area:** Viewport & HUD Layout
- **Status:** `Resolved` (closed via #20; camera padding keeps outer fire lanes clear of fixed HUD overlays and is covered by `tests/e2e/hudPadding.spec.ts`).
- **Observed Issue:**
  Fixed HUD overlays (`Member Badge`, `Shopping List`, `Minimap`, `Cooldowns`) obscure critical edge areas of the playfield—especially incoming fire fronts—while the `960×540` `Phaser.Scale.FIT` canvas leaves large unused side bars on wider/16:10 laptop monitors.
- **Suspected Root Cause / Target Files:**
  - `src/game/config.ts`
  - `src/app/base.css`
  - `src/game/scenes/HudScene.ts`
  - `src/game/scenes/WarehouseScene.ts`
- **Proposed Resolution:**
  Evaluate responsive full-viewport utilization (e.g., expanding canvas/camera framing or relocating HUD widgets into dedicated side/outer UI rails when extra screen real estate is available, plus adding camera edge-scroll padding so HUD elements do not cover outer fire lanes) while preserving crisp integer pixel rendering.

### `QA-004` — Cat Points Popup & Forty Cat-Pickup Flavor Text Collide

- **ID:** `QA-004`
- **Tracker:** #21
- **Severity:** P1 — High
- **Area:** UI Overlap / World-Space Floating Text
- **Status:** `Resolved` (closed via #21; `WarehouseScene.spawnCatRescueQuip` merges the score line and Forty's quip into one floating callout, now personalized per cat name in #135 / PR #147).
- **Observed Issue:**
  Rescuing a stray cat displays both the `+350 CAT SAVED!` floating popup and Forty's cat-rescue flavor quip in the same world-space spot simultaneously, causing overlapping text boxes.
- **Suspected Root Cause / Target Files:**
  - `src/game/entities/StrayCat.ts` (emits `FLOATING_QUIP` at `y - 16`)
  - `src/game/scenes/WarehouseScene.ts` (`CAT_RESCUED` handler emits a second `FLOATING_QUIP` at `y - 28`)
- **Proposed Resolution:**
  Combine the points and quip into a single clean notification, or move score/points gain indicators to a dedicated sidelined HUD/ticker area (e.g., near the Score readout) so world-space speech quips never collide with score popups.

---

## P2 — Polish / Investigation

### `QA-005` — Brandon Sprite Animation Should Visibly "Push" the Cart in Each Direction

- **ID:** `QA-005`
- **Tracker:** #36
- **Severity:** P2 — Polish
- **Area:** Character Art / Animation
- **Status:** `Resolved` (closed via #36; cardinal push frames shipped showing arms gripping the cart handle in all four directions).
- **Observed Issue:**
  Brandon's movement frames do not strongly sell the physical posture of gripping and pushing the shopping cart in each cardinal direction.
- **Suspected Root Cause / Target Files:**
  - `scripts/build-brandon-atlas.py`
  - `public/assets/sprites/brandon-atlas.png`
  - `src/game/entities/Brandon.ts`
- **Proposed Resolution:**
  Refine `push_down`, `push_up`, `push_left`, and `push_right` frames in `build-brandon-atlas.py` (and align cart anchor offsets in `Brandon.ts`) so Brandon's arms visibly reach forward onto the cart handle in every direction while preserving his silhouette, striped henley, and mismatched red/cyan sneakers.

### `QA-006` — `npm run dev` (`localhost:3000`) Renders Blank While `npm run preview` (`localhost:4173`) Works

- **ID:** `QA-006`
- **Tracker:** #25
- **Severity:** P2 — Investigation
- **Area:** Dev Environment / Vite
- **Status:** `Resolved` (closed via #25; `npm run dev` on `localhost:3000` resolved).
- **Observed Issue:**
  Running `npm run dev` boots Vite on `http://localhost:3000/` cleanly, but navigating to `localhost:3000` shows nothing, whereas `npm run preview` (`localhost:4173`) loads and runs the game.
- **Suspected Root Cause / Target Files:**
  - `vite.config.ts`
  - `index.html`
  - Likely IPv4/IPv6 `localhost` host binding mismatch or Vite 8 dev-mode pre-bundling of `phaser`/`tone`.
- **Proposed Resolution:**
  Reproduce and fix Vite dev server startup so `npm run dev` renders reliably on `localhost:3000`.

### `QA-007` — Pause Double Arrows & Narrow Thermal Receipt Polish (Pre-Logged Sprint 5 Nits)

- **ID:** `QA-007`
- **Tracker:** #22, #23, #24
- **Severity:** P2 — Polish
- **Area:** UI Polish (Pause & End Scenes)
- **Status:** `Resolved` (closed via #22, #23, and #24; pause mix labels, narrow receipt wrapping/width, and clipboard fallback toast honesty verified in E2E).
- **Observed Issue:**
  1. `PauseScene.ts` shows clickable `<`/`>` arrows alongside literal `< ... >` characters in `MUSIC MIX` / `SFX MIX` labels.
  2. On `EndScene.ts`, long receipt lines sit very tight against the right margin when the 388px receipt shares space with the Birthday Note.
  3. Clipboard fallback reports `"COPIED TO CLIPBOARD!"` even if `navigator.clipboard` is unavailable.
- **Suspected Root Cause / Target Files:**
  - `src/game/scenes/PauseScene.ts`
  - `src/game/scenes/EndScene.ts`
  - `src/game/data/receiptFormatter.ts`
- **Proposed Resolution:**
  Clean up duplicate brackets on pause mix labels, tighten narrow-receipt line widths, and add a real textarea-copy fallback or accurate failure toast when clipboard access is unavailable.
