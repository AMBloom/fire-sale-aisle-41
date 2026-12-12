# Fire Sale: Aisle 41 — Project Bible & Development Roadmap (v1.1)

| Field | Value |
| :--- | :--- |
| **Title** | *Fire Sale: Aisle 41* |
| **Occasion** | Brandon's 41st Birthday Gift (created by Andrew & Melinda) |
| **Genre** | Retro 3/4 Top-Down Arcade Maze-Escape |
| **Target Platform** | Desktop/Laptop Browser (Keyboard primary; mouse supported for menus) |
| **Hosting Target** | `WhaleGames.net` (static bundle handed off to Sam; `base: './'`) |
| **Repository** | Public GitHub (`AMBloom/fire-sale-aisle-41`) + Repomix context lock |
| **Dev Environment** | System76 Pangolin ("Pango", Ubuntu 24), Antigravity v2.38 (Orchestration mode) |
| **Reference Architecture** | Adapted from `ambloom/drunken-robot` |

---

## 1. Vision, Tone & Narrative Pillars

**Elevator Pitch:** *Fire Sale: Aisle 41* is a lightweight retro arcade browser game set inside a sprawling wholesale club that is actively burning down. Playing as Brandon, you push a squeaky-wheeled shopping cart through escalating department mazes, scoop up wandering stray cats for stacking speed boosts and musical stems, brave chaotic Free Sample retirees, cross off an absurd persistent shopping list, and reach the birthday cake clearing before the encroaching inferno catches you—all while a disembodied Bay Area hip-hop tribute sidekick hypes you up over the warehouse intercom.

### Comedy & Characterization Pillars
* **Brandon (Playable Protagonist):** Rendered in expressive 3/4 top-down pixel art faithful to his real-life likeness—compact, stocky build, warm golden-brown complexion, short curly fade with neat stubble, a distinct rounded belly and prominently contoured rear end that give his cart-pushing hustle immediate silhouette comedy, and **high-contrast mismatched sneakers** visibly alternating on every stride.
* **The Nebulous Legal Career:** Nobody is completely sure whether Brandon is a paralegal, legal assistant, compliance specialist, or rogue notary. The game leans into this ambiguity throughout: his wholesale club ID badge reads `TITLE: LEGAL-ADJACENT (UNVERIFIED)`, sample elders ask him to review liability waivers mid-fire, and the endgame receipt disclaims any attorney-client relationship.
* **"Forty" on the Warehouse PA (Disembodied Sidekick):** An affectionate pixel-art tribute to Bay Area hip-hop legend E-40 (thick frames, gold chain, glowing green/amber CRT intercom scanlines). He checks in via retro dialogue boxes between levels and at major milestones with original Bay Area / Hyphy-inspired hype lines (*"Captain Save-a-Cat!"*, *"Ghost-ride the shopping cart!"*, *"Choices, Brandon—CHOICES!"*, *"Still don't know if you're a paralegal or a judge, playa, but you're legally obligated to reach that cake!"*). All dialogue is original tribute writing with no copyrighted lyrics.
* **Wholesale Club Surrealism:** Raging flames close in from the aisles while smiling retirees in hairnets cheerfully offer lukewarm appetizers, the rotisserie dome glows serenely, and overhead announcements promote bulk deals on 40-count boxes of 41st-birthday candles.

---

## 2. Core Gameplay Mechanics & Controls

*All numeric parameters below (hitboxes, cooldowns, durations, buff weights, and speed multipliers) are starting design targets intended for playtest tuning in Sprints 1–6.*

### Input Specification (Desktop Primary)
Keyboard covers the complete gameplay loop; mouse clicks work across menus, pause controls, and dialogue advancement.

| Action | Primary Key | Alternate Key | Gameplay Effect |
| :--- | :--- | :--- | :--- |
| **Move / Steer Cart** | `Arrow Keys` | `W A S D` | 8-directional movement with subtle cart momentum and corner-slide assist around rack ends. |
| **Cart Drift / Shove** | `Space` | `Z` | Short forward speed burst + powerslide around pallet corners (~0.45s burst, ~2.5s cooldown) with an 8-bit squeaky front-left wheel SFX. Can nudge past pursuing sample elders. |
| **Pspsps Cat Call** | `E` | `Shift` / `X` | Emits an animated `pspsps...` pixel sound ring (~6-tile radius, ~4.0s cooldown). Pings nearby stray cats on the minimap and lures them toward Brandon—at the risk of briefly attracting nearby Free Sample elders. |
| **Power-Up (Slot 3)** | `Q` | `F` | Fires the power-up picked up off the floor (#77, ~10s cooldown, reusable all level; one held at a time, a different pickup swaps it). **Rotisserie Decoy** (from Level 2) drops a hot chicken for ~5s that pursuing Sample Elders chase instead of Brandon and that lures stray cats within ~6 tiles. **Mini Foam Spritz** (from Level 3) foams a 3-tile cone ahead of the cart. No drops on Level 1. |
| **Confirm / Advance Dialogue** | `Enter` | `Space` / Click | Advances retro dialogue modals and confirms menu selections. |
| **Pause / Menu** | `Esc` | `P` | Opens Pause overlay (Resume, Restart Level, Unlocked Level Select, Audio Mix/Mute, Controls). |

### Core World & Entity Systems
* **Cart Handling & Corner Forgiveness:** Pure rigid-body box collisions snag constantly in tile mazes. Use a compact rounded hitbox (~`22×22` px inside a `32×32` tile) with automatic ~6 px corner-nudging when brushing shelf edges, paired with mild inertial drift so the cart feels weighty yet responsive.
* **Persistent Floor Tracks (Memory-Safe):** Stamp subtle cart wheel grooves and tiny stray-cat paw prints onto a single persistent offscreen Phaser `RenderTexture` layered directly above the floor tiles. This avoids spawning unbounded trail sprites and keeps frame times and browser heap usage flat across large maps.
* **Stray Cats (3 Per Level):**
  * Each level spawns 3 animated stray cats with distinct coat patterns (e.g., Tuxedo, Orange Tabby, Calico, Void, plus customizable name hooks).
  * Cats wander aisles, occasionally pause to loaf or groom, and dash around corners. Touching a cat scoops it into Brandon's cart basket.
  * **Fireproof by Design:** Stray cats intentionally wander freely through smoldering tiles and active flames unharmed (canonically fireproof and thrilled to be engulfed). This is intended risk-reward design—not a pathfinding bug—giving real weight to choosing whether to brave a burning lane, douse flames, or lure a cat out from safety.
  * **Payoff:** Rescued cat heads and ears visibly peek out of the cart basket and bob in time with the active hip-hop BPM. Each cat grants a stacking **~+12% movement speed boost** (up to ~+36% with all 3 aboard), unlocks a new instrumental stem in the live soundtrack, and awards bonus points.
* **Encroaching Fire Engine:**
  * Tile-based cellular heat grid with three animated visual states:
    1. `Clear` — Normal concrete floor.
    2. `Smolder / Embers` — ~2.0s animated telegraph warning before ignition; safe to skim across briefly without instant death.
    3. `Active Flame` — Multi-frame animated pixel fire; lethal on contact unless shielded.
  * **Solvability Guard:** During level generation, run a Breadth-First Search (BFS) from Player Spawn → Required Shopping List Item(s) → Birthday Cake Clearing to verify an open path and calibrate fire tick rates relative to path length, preventing unwinnable spawns.
  * Special tiles introduced in later levels (freezer ice patches, sputtering sprinkler puddles, flammable toilet paper pallets) modify spread rates and create tactical routing choices.
* **Free Sample Elders (Surrealist Roulette):**
  * Chipper animated older men and women in aprons and hairnets stationed beside glowing sample tables, blissfully oblivious to the burning warehouse.
  * **Pacing Rule:** The **first sample pickup per run** pauses briefly for a classic retro dialogue modal introducing the mechanic; **subsequent pickups** trigger a crisp, non-blocking floating speech-bubble quip above the attendant plus a HUD status pill so escape flow stays tight.
  * Each pickup rolls an unknown buff or nerf (starting around 60% helpful / 40% chaotic on early levels, shifting toward 50/50 by endgame):

| Sample Item | Type | Target Duration | Effect & Comedy Hook |
| :--- | :--- | :--- | :--- |
| **Suspiciously Warm Espresso Bite** | Buff | ~7s | +30% speed burst + subtle caffeine screen jitter. |
| **3-Gallon Cold-Pressed Aloe Sample** | Buff | ~6s | Glowing green shield; Brandon can push straight through active flames unharmed. |
| **Artisanal Catnip Gouda** | Buff | ~10s | Magnetic pull—any stray cat within ~10 tiles sprints directly into Brandon's cart. |
| **Bulk Foam Fire-Extinguisher Taste** | Buff | Instant | Blasts a ~5-tile safe corridor through nearby flames, resetting tiles to wet concrete. |
| **Wobbly Front-Wheel Curse** | Nerf | ~7s | Cart pulls noticeably left; player must counter-steer around pallets. |
| **12-Toothpick Sample Coma** | Nerf | ~5s | -25% speed with floating pixel `Zzz` bubbles until timer expires or shaken off via Drift. |
| **Coupon Pitch Pursuit** | Nerf | ~6s | Attendant power-walks enthusiastically after Brandon, briefly dragging turn speed if they catch up. |
| **Reversed Aisles ("Where's the Exit?")** | Nerf | ~4.5s | Temporarily mirrors directional input with spinning dizzy stars over Brandon's head and a clear warning SFX. |

* **Persistent Obscure Shopping List:**
  * Run-spanning list of 17 absurd wholesale items (1 placed on level 1, 2 on levels 2–4, 3 on levels 5–7, highlighted by a subtle golden aisle glint; #78). Seventeen is enough that a player who collects everything still gets a full list on every level, and the most the end-of-run receipt can print. Collecting at least one list item per level crosses it off the HUD notepad and applies a score multiplier.
  * Editable starter item pool (`src/game/data/shoppingList.ts`):
    1. *48-Pack of Strictly Left-Handed Scissors*
    2. *5-Gallon Drum of Unidentified Beige Sauce*
    3. *1,000-Pack of "Not Technically Legal Advice" Disclaimer Stamps*
    4. *Refurbished 2004 LaserDisc Player (2-Pack)*
    5. *Industrial Pallet of Tiny Cocktail Umbrellas*
    6. *64-oz Vat of Notary-Adjacent Ink (Expired 2019)*
    7. *14-Pound Wheel of "Questionable" Cheddar*
    8. *12-Pack of Matching Shoes (Returned: Mismatched)*
    9. *Emergency 96-Roll Toilet Paper Fortress Kit*
    10. *41st Birthday Candles (40-Count Box — "Close Enough")*
    11–17. Placeholders added for #78, for Andrew to replace (#100).

* **Progression & Level-Retry Model:**
  * Reaching the Birthday Cake clearing triggers a celebratory freeze-frame, candle-blowout SFX, level summary popup, and an intercom check-in from Forty before loading the next department.
  * Touching active flames or letting fire consume the cake ends the **attempt** with a comedic *"TOASTED IN AISLE X"* screen offering **Instant Retry Level (`Enter`)** or **Cash Out Receipt**—without resetting unlocked level progress.
  * Highest unlocked level and personal best scores persist in `localStorage`, enabling a Pause/Title **Level Select** for any reached department.

---

## 3. Level Architecture & Map Scale Escalation

The campaign consists of **6 progressively larger themed department levels** (~30 seconds up to ~2.5 minutes) culminating in **Level 7: Aisle 41**, an intense full-complex finale (~2.5–3 minutes) that stitches all six department wings around a central Food Court arena. Grid dimensions and clear times below are starting balance targets.

| Lvl | Department Theme | Grid Size (`32px` Tiles) | Target Clear Time | Signature Landmarks | Fire Pattern & Twist | Hip-Hop Style & BPM |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Produce & Entry** | `26 × 20` | ~30–45s | *Pyramid of Loose Avocados*; Pallet of Giant Bananas | Single gentle wall advancing from West edge; wide cross-aisles for effortless onboarding. | Laid-back 90s Boom-Bap (88 BPM) |
| **2** | **Bakery & Rotisserie** | `34 × 26` | ~55–75s | *Glowing Rotisserie Chicken Dome*; 10-Foot Croissant Bin | Dual-corner creep (NW & SE); tighter shelving loops. | Warm Lo-Fi Jazz-Hop / Rhodes (94 BPM) |
| **3** | **Tech & TV Wall** | `42 × 32` | ~80–100s | *Wall of 85" Flickering Birthday TVs*; Bulk Cable Jungle | Advancing North wall + periodic electrical spark pockets telegraphing ahead of the line. | West Coast G-Funk Synth Lead (98 BPM) |
| **4** | **Apparel & Home** | `50 × 38` | ~105–125s | *Folding Table Labyrinth*; Giant Sweatshirt Mountain | Flanking East + West pincer walls; stray cats dart quickly through rack shortcuts. | Classic Bay Area Mobb Funk (102 BPM) |
| **5** | **Pet Supplies & Paper** | `58 × 44` | ~125–145s | *30-Foot Toilet Paper Monolith* (burns rapidly once lit); Cat Tree Spire | Three-sided enclosure; paper-aisle pallets accelerate flame spread when ignited, rewarding early rerouting. | Hyphy Slap / Snappy Claps (106 BPM) |
| **6** | **Butcher & Cold Storage** | `66 × 50` | ~140–165s | *Walk-In Freezer Curtain*; Industrial Deli Slicer Island | Fast grease-fire waves + slippery freezer ice patches (extended cart drift!) + cold zones that briefly stall fire. | Heavy 808 Sub-Bass Trap-Hop (112 BPM) |
| **7** | **FINAL: Aisle 41 — Full Complex Meltdown** | `88 × 66` | ~150–180s (**INTENSE**) | **All 6 department wings** radiating around the **Central Food Court**, a **$1.50 Hot Dog Monolith**, and the **41-Candle Mega-Cake** | **Shrinking 4-edge ring of fire** closing inward toward center; sputtering overhead sprinklers creating temporary safe puddles; **2 rogue patrolling Forklifts** with flashing amber beacons circling the central ring aisle. | Full-Throttle Hyphy Climax + Double-Time 808s & Brass Stabs (118 BPM) |

**Bump Quips (#83):** Running the cart into a signature landmark floats a short line above the stand (`src/game/data/landmarkQuips.ts`, cycling in order). Each landmark rests 4.5s before quipping again, so brushing past doesn't stack bubbles.

**Scope Efficiency on Level 7:** Stitching together tileset chunks and landmarks already created for Levels 1–6 (adding only the central Food Court / Checkout hub and Forklift sprites) delivers an epic sense of complex-wide scale without multiplying art asset production.

---

## 4. Art Direction, Brandon Character Bible & UI/HUD

### Visual Specification
* **Perspective & Scale:** 3/4 top-down pixel art (Pokémon GBA / Stardew Valley angle), locked to native `32×32` world tiles with tall shelving facades for readable depth. Rendered crisp using `pixelArt: true` / nearest-neighbor scaling (no bilinear blur).
* **Logical Viewport & Camera:** `960 × 540` logical 16:9 canvas scaling cleanly onto 1080p/4K desktop monitors, with smooth lerp camera tracking and gentle directional lookahead so players can read approaching aisles and fire edges.
* **Master Palette Discipline (`src/game/art/palette.ts`):** Curated ~48-color shared palette keeping concrete floors (`#8E949E` / `#787E88`) and warehouse racking (`#3E4E68`) cool and muted so warm flames (`#FF5A1F` / `#FFD166`), stray cats, landmarks, and Brandon's mismatched sneakers pop immediately.

### Brandon Character & Sprite Bible (v1.1)
Calibrated directly to Brandon's visual reference photos so sub-agents and artists share a strict visual contract:

* **Complexion & Shading:** Warm medium golden-brown skin tone with terracotta shadow pixels and subtle warm brow/cheek highlights.
* **Head, Hair & Expression:** Short, tight dark curly crop on top with clean closely faded/tapered sides, neat close-cropped stubble beard and mustache, thick expressive arched dark eyebrows, and a wide, mischievous grin.
* **Silhouette & Proportions (`32×48` px frame):** Compact, stocky build with broad shoulders and arms, a distinct rounded belly curve in side profile, and a prominently contoured rear end—giving his rear-view and side-view cart hustle unmistakable silhouette personality.
* **Primary Outfit:** Light oatmeal/cream long-sleeve henley with dark V-placket trim, three dark buttons, and double dark horizontal sleeve stripes, paired with relaxed taupe-grey joggers and a crisp 1px dark outline (`#1A1C2C`) for high contrast against concrete floors. *(A fitted charcoal V-neck tee can serve as an optional alternate skin or Level 4 Apparel gag.)*
* **Mismatched Sneakers:** High-contrast bright footwear so each footstep visibly alternates during the 4-frame walk/push cycle (e.g., Crimson Red left sneaker, Electric Cyan or Gold right sneaker).
* **Required Sprite Atlas States (`32×48` px per frame):**
  * `idle_down / up / left / right` (2 frames, subtle breathing bounce)
  * `push_down / up / left / right` (4 frames each, expressive stride + silhouette hustle + alternating mismatched sneakers)
  * `drift_boost` (2 frames, forward lean with wheel spark particles)
  * `toasted` (3 frames, cartoon soot-puff + shocked reaction)
  * `victory_cake` (4 frames, celebratory dance beside the cake)
  * `idle_special` (Easter egg after 3+ seconds of no input: glances toward the camera with a deadpan smirk and gives his belly a quick pat before gripping the cart again)
* **Synced Shopping Cart Layer:** Separate sprite layer anchored in front of Brandon per facing direction with 4 fill states (`0`, `1`, `2`, `3` animated cats bobbing in sync with the soundtrack BPM + tiny sparkling groceries).
* **Photo-Direct Portrait & Key-Art Hooks:**
  * **HUD Member Badge (`48×48`):** Warm side-eyed grin facing slightly left-of-center inside a laminated club ID (`TITLE: PROBABLY PARALEGAL`).
  * **Spotlight Pose:** Dramatic two-hands-raised spotlight stance—used on the Title Screen under a flickering warehouse spotlight, on Free Sample ambushes, or on the Aisle 41 victory card.

#### Starter Character Color Ramp (to verify against floor contrast in Sprint 3)

| Feature | Highlight | Base | Shadow |
| :--- | :--- | :--- | :--- |
| **Skin Tone** | `#D89C6A` | `#B57445` | `#7E4728` |
| **Hair & Stubble** | `#3B3538` | `#221E22` | `#121014` |
| **Cream Striped Henley** | `#EAE4D7` | `#CFC7B8` | `#9A9284` *(trim/stripes: `#2A2D34`)* |
| **Relaxed Joggers** | `#9B9189` | `#7A7068` | `#524A44` |
| **Mismatched Sneakers** | L: `#FF6B6B` / R: `#72EFDD` | L: `#E63946` / R: `#00BBF9` | L: `#9E1F2A` / R: `#0077B6` |

### UI, Retro Dialogue & Thermal Receipt Endgame
* **Live HUD (`HudScene.ts`):**
  * *Top-Left:* Brandon pixel portrait + Member Badge, Level/Department name, Score, and `Cats Rescued [0/3]` icons.
  * *Top-Center:* Compact yellow notepad strip showing current target Shopping List item(s) (strikethrough animation on pickup) + active Free Sample buff/nerf timer pills.
  * *Top-Right:* Compact **Store Directory Minimap** (explored cart grooves, pulsing red fire frontier, cake beacon, temporary `Pspsps` cat pings) + Pause/Mute buttons.
  * *Bottom-Left:* Cooldown indicators for `SPACE: Drift`, `E: Pspsps` and `Q: <power-up>` (dimmed `Q: --` until a pickup fills the slot).
* **Retro Dialogue & Intercom (`DialogueScene.ts`):** Double-bordered pixel dialogue box (Pokémon/Animal Crossing aesthetic) with typewriter text blips and a `48×48` animated speaker portrait (Forty on green CRT scanlines or a smiling Free Sample elder).
* **Thermal Receipt Endgame (`EndScene.ts`):**
  * Scrolls down from the top of the viewport with synthesized dot-matrix printer SFX.
  * Prints Store #41 header, Member Info (`BRANDON — TITLE: PROBABLY PARALEGAL`), itemized obscure goods with absurd prices, `STRAY CATS SAVED x N .... PRICELESS`, `FREE SAMPLES SURVIVED`, `AISLE FOOTAGE DRIFTED`, `EST. FIRE DAMAGE LIABILITY ($4,100,000.00)`, legal non-advice disclaimer, and an **Executive Member Rank** (e.g., *Gold Star Survivor*, *Supreme Cat Counsel*, *Executive Flame-Walker*).
  * Includes a **"Copy Score Receipt"** clipboard button (emoji/ASCII receipt formatted for group chats) and an unlockable **41st Birthday Note from Andrew & Melinda** upon clearing Aisle 41.

---

## 5. Procedural Web Audio & Melinda Handoff Architecture

All music and sound effects run via **pure Web Audio + Tone.js procedural synthesis**—keeping asset size tiny, avoiding external sample-pack licensing overhead, and giving bar-exact dynamic control by adapting the scheduling and mixing architecture from `drunken-robot` (`src/audio/director.ts`, `mixer.ts`, `scheduling/barScheduler.ts`, `arrangement/arranger.ts`).

### Procedural Hip-Hop Synth Rack (`src/audio/synths/`)
* **`hiphopDrums.ts`:** Synthesized pitch-envelope sub-kick (boom-bap punch + sustained 808 modes), body+noise snare, layered handclap, metallic FM closed/open hi-hats with programmable swing, and subtle vinyl crackle.
* **`subBass.ts`:** Warm low-pass saw/sine hybrid with glide/portamento for Bay Area mobb & trap basslines.
* **`electricKeys.ts`:** FM Rhodes/Wurlitzer chord voice + detuned brass-stab synth for climax hits.
* **`gFunkLead.ts`:** Classic high-register portamento sine/triangle whistle lead + plucked bell/clavinet counter-melodies.
* **`vinylFx.ts`:** Filtered noise + pitch-bent resonant scratch bursts for level transitions and Forty's PA drop-ins.
* **`sfx.ts` (8-Bit Arcade SFX):** Dedicated procedural Web Audio voice pool for cart wheel squeak (drift), `pspsps` chirp + ascending cat meow arpeggio, item pickup jingle, retro typewriter dialogue blips, sample buff chime / nerf wah-trombone, proximity-scaled fire crackle ambience, forklift warning beep, and dot-matrix receipt printer.

### Reactive Intensity Layering
The audio director quantizes all stem transitions to bar boundaries:
* **Layer 0 (0 Cats):** Drums + Bassline only (clean, head-nodding groove).
* **Layer 1 (1 Cat):** Adds Electric Keys / Chord progression.
* **Layer 2 (2 Cats):** Adds syncopated Hi-Hats, claps, and counter-melody.
* **Layer 3 (3 Cats — Full Stack):** Unlocks G-Funk / Brass Lead + drum fills.
* **Urgency Modulator (Fire Proximity / Final 30s):** Opens master low-pass filter, inserts double-time hi-hat rolls on turnaround bars, and intensifies subtle resonance—peaking in a celebratory full-stack drop on Aisle 41.

### Melinda's Protected Music Contribution Boundary
To let Melinda contribute beat sketches, chord progressions, or melodies without wrestling engine code or risking automated overwrites:
* Isolate per-level musical data inside **`src/audio/grooves/`** (e.g., `level1-produce.groove.ts` … `level7-aisle41.groove.ts`) accompanied by a plain-English `README-MUSIC.md`.
* Format grooves with readable 16-step drum grids (`"x...x...x..x...."`) and standard pitch names (`["F2", null, "Ab2", "Bb2"]`).
* Provide a lightweight CLI utility (`scripts/midi-to-groove.ts`) so any `.mid` sketch exported from a DAW or MIDI keyboard converts cleanly into a drop-in groove preset.
* Enforce an Antigravity repo guardrail protecting any file tagged `author: "melinda"` inside `src/audio/grooves/` from automated edits or refactors.

---

## 6. Technical Architecture, Codebase Reuse & Agent Tooling

### Stack & Deployment
* **Core Stack:** TypeScript, Phaser 4 *(verify current Phaser 4 release APIs via Context7 during Sprint 0)*, Tone.js, Vite (`base: './'` for clean static hosting on `WhaleGames.net`).
* **Testing & Context:** Vitest (unit tests for maze BFS solvability, fire spread fairness, scoring, audio scheduling), Playwright (E2E keyboard + smoke verification), ESLint/Prettier, and `repomix.config.json` (excluding `node_modules`, `dist`, and large binary assets).

### Proposed Repository Layout
Items marked *(Adapt from `drunken-robot`)* reuse proven module boundaries from your prior repo:

```text
fire-sale-aisle-41/
├── .antigravity/rules.md        # Agent guardrails (pixel lock, test gates, Melinda file protection)
├── docs/project-bible.md        # This specification
├── repomix.config.json          # Context flattening config for architect/review sessions
├── scripts/
│   └── midi-to-groove.ts        # CLI helper converting .mid sketches to Tone.js groove presets
├── src/
│   ├── app/                     # main.ts, audioBridge.ts, flags.ts, debug/ (Adapt from drunken-robot)
│   ├── state/                   # store.ts, eventBus.ts (Adapt from drunken-robot)
│   ├── util/                    # Rng.ts (Adapt from drunken-robot)
│   ├── audio/
│   │   ├── director.ts, engine.ts, mixer.ts (Adapt from drunken-robot)
│   │   ├── scheduling/barScheduler.ts, arrangement/arranger.ts (Adapt from drunken-robot)
│   │   ├── synths/              # hiphopDrums, subBass, electricKeys, gFunkLead, vinylFx, sfx
│   │   └── grooves/             # level1..level7 presets + README-MUSIC.md (Melinda drop-in zone)
│   └── game/
│       ├── scenes/              # BootScene, TitleScene, WarehouseScene, HudScene,
│       │                        # DialogueScene, PauseScene, EndScene (Adapt pattern)
│       ├── world/               # MazeGenerator, FireEngine, TrackCanvas, LevelBlueprints
│       ├── entities/            # Brandon, StrayCat, SampleElder, ForkliftHazard, BirthdayCake
│       ├── art/                 # palette.ts, textureFactory.ts (Adapt), sprites/
│       └── data/                # shoppingList.ts, sampleEffects.ts, fortyLines.ts
└── tests/
    └── e2e/smoke.spec.ts        # Playwright smoke suite (Adapt from drunken-robot)
```

### Antigravity v2.38 Orchestration & MCP Provisioning (Pango / Ubuntu 24)
Verify server compatibility during Sprint 0 setup:
1. **Chrome DevTools MCP (`chrome-devtools-mcp`)** — Live canvas visual verification, console monitoring, FPS and heap-memory inspection during fire spread and retries.
2. **Context7 MCP** — Keeps agents grounded in current Phaser 4 and Tone.js documentation to avoid outdated Phaser 3 API hallucinations.
3. **Playwright MCP (`microsoft/playwright-mcp`)** — Headless keyboard simulation (movement, Drift, Pspsps, Pause, Retry) across all 7 levels.
4. **Pixel Art MCP (PixelLab MCP or local Aseprite `pixel-mcp`)** — Palette-locked `32×32` / `32×48` spritesheet generation and export.
5. **Repo Guardrails (`.antigravity/rules.md`):** Enforce `32×32` tile grid + `pixelArt: true`, require `npm run typecheck && npm run test` before completing tasks, and lock `author: "melinda"` groove files and approved Brandon sprite sheets from unapproved overwrites.

### Logged Tech Debt / Post-Birthday Backlog
* **Mobile / Touch UX:** Virtual thumbstick + Drift/Pspsps touch buttons (can adapt `TouchControls.ts` from `drunken-robot`) plus responsive portrait/landscape HUD layout.
* **Global Leaderboard API:** Optional `WhaleGames.net` backend endpoint (v1 ships with `localStorage` personal bests + copy-paste shareable score receipts).
* **In-Browser MIDI Tester:** Drag-and-drop MIDI audition tool (v1 uses CLI converter script).

---

## 7. Self-Paced Development Roadmap (Sprints 0–6)

Progress at your own pace; promote to the next sprint only after the current Exit Gate passes cleanly. Each sprint is structured for 2–3 parallel Antigravity orchestration lanes.

### Sprint 0 — Repo Foundation, Bible & Agent Harness
* **Deliverables:**
  * Initialize `AMBloom/fire-sale-aisle-41` with Vite, TypeScript, Phaser 4, Tone.js, Vitest, Playwright, ESLint/Prettier, and `repomix.config.json`.
  * Port reusable foundations from `drunken-robot`: `store.ts`, `eventBus.ts`, `Rng.ts`, `barScheduler.ts`, `mixer.ts`, `flags.ts`, and `textureFactory.ts`.
  * Commit `docs/project-bible.md`, `.antigravity/rules.md`, and `src/game/art/palette.ts`.
  * Verify MCP servers (Chrome DevTools, Context7, Playwright, Pixel Art) on Pango.
* **Exit Gate:** Canvas boots smoothly at 60 FPS with clean console output; `npm run typecheck`, `npm run test`, and `npm run build` all pass.

### Sprint 1 — Greybox Core Loop, Cart Physics & Fire Engine
* **Parallel Agent Lanes:**
  * *Lane A (World):* `MazeGenerator.ts` (braided warehouse aisles + cross-corridors + BFS solvability validator + unit tests) and `TrackCanvas.ts` (`RenderTexture` cart grooves and paw prints).
  * *Lane B (Player):* `Brandon.ts` 8-directional cart movement, rounded corner-slide collision assist, `Space` Cart Drift/Shove with cooldown, and `E` Pspsps pulse.
  * *Lane C (Fire & Loop):* `FireEngine.ts` cellular `Clear → Smolder → Active Flame` simulation, cake win condition, and instant level-retry flow retaining unlocked level progress.
* **Exit Gate:** Pushing a placeholder cart through a burning greybox maze feels crisp around shelf corners, leaves persistent floor grooves, maintains fair fire pressure, and cleanly handles Retry and Level Clear without runtime errors.

### Sprint 2 — Cats, Free Sample Roulette, Shopping List & Intercom UI
* **Parallel Agent Lanes:**
  * *Lane A (Cats & List):* `StrayCat.ts` wandering/loafing/lured AI, cart-basket stacking speed boost (+12%/cat), and `shoppingList.ts` spawns & HUD notepad tracking.
  * *Lane B (Samples):* `SampleElder.ts` NPCs, full 8-effect buff/nerf engine (`sampleEffects.ts`), first-pickup modal vs. non-blocking floating speech bubble quips.
  * *Lane C (HUD & Forty):* `DialogueScene.ts` retro bordered typewriter modals, starter `fortyLines.ts` intercom script bank, and `HudScene.ts` with live Store Directory Minimap (`Pspsps` cat pings + pulsing fire frontier).
* **Exit Gate:** Full gameplay sandbox plays cleanly end-to-end on a test level—3 rescued cats visibly accelerate Brandon, Free Samples trigger buffs/nerfs with quips, and dialogue pauses/resumes without physics artifacts.

### Sprint 3 — Pixel Art Pipeline & Brandon's Likeness
* **Parallel Agent Lanes:**
  * *Lane A (Hero & Cast):* Produce Brandon's `32×48` sprite atlas and `48×48` Member Badge / spotlight portraits matching Section 4 (warm golden-brown skin, curly fade, stubble, striped cream henley, silhouette hustle, mismatched sneakers, idle belly-pat), synced cart overlay with 0–3 BPM-bobbing cats, animated Sample Elders, and Forty's green-CRT portrait.
  * *Lane B (Biomes & Landmarks):* `32×32` tile atlases for all 6 departments plus 1–2 oversized signature landmarks per department and the central Food Court / 41-Candle Mega-Cake.
  * *Lane C (VFX):* Multi-frame smolder/flame animations, drifting wheel sparks, sprinkler puddles, `pspsps` sound rings, and dizzy/aloe/caffeine status overlays.
* **Exit Gate:** Chrome DevTools visual inspection confirms consistent nearest-neighbor pixel scale, strong figure-ground readability against active flames, and no sprite clipping or z-ordering glitches.

### Sprint 4 — Procedural Hip-Hop Engine, Melinda Hook & 8-Bit SFX
* **Parallel Agent Lanes:**
  * *Lane A (Synth Rack):* Build `hiphopDrums.ts`, `subBass.ts`, `electricKeys.ts`, `gFunkLead.ts`, and `vinylFx.ts` wired into the bar-quantized `director.ts`.
  * *Lane B (Grooves & Melinda Handoff):* Author 7 distinct department groove presets in `src/audio/grooves/` (88 BPM Boom-Bap → 118 BPM Hyphy climax), wire 0→3 cat stem layering and fire-proximity urgency filtering, and add `scripts/midi-to-groove.ts` + `README-MUSIC.md`.
  * *Lane C (8-Bit SFX):* Synthesize cart wheel squeak, `pspsps` + meow arpeggio, item pickup jingle, typewriter dialogue blips, sample buff/nerf stingers, proximity-scaled fire crackle, forklift warning beep, and dot-matrix receipt printer.
* **Exit Gate:** Clean bar-aligned stem transitions with no audio clipping, reliable Web Audio unlock on first keypress/click, and responsive music/SFX mute and volume controls in Pause.

### Sprint 5 — Full 7-Level Campaign, Aisle 41 Finale & Thermal Receipt
* **Parallel Agent Lanes:**
  * *Lane A (Levels 1–6 Scaling):* Wire expanding map grids (`26×20` → `66×50`), department-specific fire patterns (single wall, dual corner, electrical sparks, pincer, fast-burning TP monolith, freezer ice patches), and Forty's inter-level intercom check-ins.
  * *Lane B (Level 7 — Aisle 41 Finale):* Assemble the `88×66` interconnected full-complex map, shrinking 4-edge ring of fire, sputtering sprinkler safe zones, and 2 patrolling `ForkliftHazard.ts` units with flashing amber beacons.
  * *Lane C (Frontend & Receipt Endgame):* Build `TitleScene.ts` (animated burning warehouse logo + spotlight Brandon hero), `PauseScene.ts` (unlocked Level Select + controls), and `EndScene.ts` scrolling Wholesale Thermal Receipt with Clipboard Share and unlockable birthday message from Andrew & Melinda.
* **Exit Gate:** Automated BFS unit checks and full manual playthroughs confirm Levels 1–7 are winnable, with Level 7 delivering sustained ~2.5–3 minute intensity and fair routing options.

### Sprint 6 — Playtest Comedy Pass, Memory Soak & WhaleGames.net Launch
* **Scope:**
  * Joint playtest with Melinda to punch up Forty's intercom lines, Sample Elder quips, shopping list inside jokes, and drop in any custom Melinda grooves.
  * Final balance pass on fire tick speeds, Drift/Pspsps cooldowns, and Forklift patrol timing so difficulty scales smoothly from effortless (Level 1) to intense (Level 7).
  * Run Playwright E2E suite (`tests/e2e/smoke.spec.ts`) covering Title → Gameplay → Pause → Retry → Level Advance → Thermal Receipt, plus Chrome DevTools heap checks across repeated retries to verify `RenderTexture` tracks and Tone.js nodes do not leak memory.
  * Build production bundle (`npm run build`), verify locally via `vite preview`, tag `v1.0.0` on GitHub, and deliver `dist/` / repo link to Sam for deployment on **WhaleGames.net**.
* **Exit Gate:** Verified production build live and smoke-tested on `WhaleGames.net`.
* **Launch notes (deviations, logged per house rule 6):** The game is served at `https://firesale.whalegames.net`, with a card on the `WhaleGames.net` index. `v1.0.0` is tagged before Andrew's playtests: findings from #37 and #13 ship as `v1.0.1`. The HUD edge fix (#20, the HUD covering the outer fire lanes) is deferred until #19 is settled.
