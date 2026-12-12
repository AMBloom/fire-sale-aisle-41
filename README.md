# 🔥🛒 Fire Sale: Aisle 41

> **A retro 3/4 top-down arcade maze-escape game set inside a sprawling wholesale club that is actively burning down—built for Brandon's 41st birthday.**

[![CI](https://github.com/AMBloom/fire-sale-aisle-41/actions/workflows/ci.yml/badge.svg)](https://github.com/AMBloom/fire-sale-aisle-41/actions/workflows/ci.yml)
![Phaser 4](https://img.shields.io/badge/Phaser-4.2-8C52FF?style=flat-square&logo=html5&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tone.js](https://img.shields.io/badge/Tone.js-15-FF5A1F?style=flat-square&logo=webaudio&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-5-6E9F18?style=flat-square&logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-E2E-2EAD33?style=flat-square&logo=playwright&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Prettier](https://img.shields.io/badge/Code_Style-Prettier-F7B93E?style=flat-square&logo=prettier&logoColor=black)

---

## 🎂 What Is This?

The wholesale club is on fire. The rotisserie dome is still glowing. Smiling retirees in hairnets are aggressively offering lukewarm toothpicked appetizers. And somewhere on the other side of Aisle 41 sits Brandon's 41st birthday cake.

Playing as **Brandon**—rocking mismatched sneakers and a laminated club badge that reads `TITLE: LEGAL-ADJACENT (UNVERIFIED)`—you push a squeaky-wheeled shopping cart through **7 escalating warehouse departments**:

- **Scoop up wandering stray cats** (3 per level) into your cart basket for stacking speed boosts and live musical stems.
- **Cross off an absurd persistent shopping list** (_48-Pack of Strictly Left-Handed Scissors_, _5-Gallon Drum of Unidentified Beige Sauce_, _1,000-Pack of "Not Technically Legal Advice" Disclaimer Stamps_, and more).
- **Gamble on Free Sample Elders** for high-reward buffs (_3-Gallon Cold-Pressed Aloe Fire Shield_, _Artisanal Catnip Gouda_) or chaotic nerfs (_Wobbly Front-Wheel Curse_, _12-Toothpick Sample Coma_, _Reversed Aisles_).
- **Get hyped over the warehouse intercom by "Forty"**, a pixel-art Bay Area hip-hop tribute sidekick broadcasting through glowing CRT scanlines.
- **Cash out with a thermal receipt** complete with itemized absurdities, estimated fire damage liability (`$4,100,000.00`), an Executive Member Rank, clipboard-ready share formatting, and an unlockable 41st Birthday Note.

---

## 🕹️ Controls

Keyboard covers the full gameplay loop; mouse clicks work across menus, pause controls, and dialogue boxes.

| Action                 | Primary Key  | Alternate Key   | Effect                                                                                         |
| :--------------------- | :----------- | :-------------- | :--------------------------------------------------------------------------------------------- |
| **Move / Steer Cart**  | `Arrow Keys` | `W A S D`       | 8-directional movement with cart momentum & corner-slide assist                                |
| **Cart Drift / Shove** | `Shift`      | `Z`             | Short speed burst + squeaky-wheel powerslide around pallet corners                             |
| **Pspsps Cat Call**    | `Space`      | `X`             | Emits a pixel sound ring that pings & lures nearby stray cats (and occasionally sample elders) |
| **Power-Up (Slot 3)**  | `E`          | `F`             | Fires the collected ground-loot tool (Rotisserie Decoy or Mini Foam Spritz)                    |
| **Confirm / Advance**  | `Enter`      | `Space` / Click | Advances retro dialogue boxes and confirms menu choices                                        |
| **Pause / Menu**       | `Esc`        | `P`             | Opens Pause overlay (Resume, Restart, Level Select, Audio Mix/Mute)                            |

---

## 🏬 The 7 Departments

Each department ramps up the map size, fire spread pattern, landmarks, and hip-hop BPM—culminating in a full-complex meltdown in **Aisle 41**:

|  Lvl  | Department                 | Grid (`32px`) | Signature Landmarks                                                             | Fire Pattern & Twist                                                      | Soundtrack Groove                    |
| :---: | :------------------------- | :-----------: | :------------------------------------------------------------------------------ | :------------------------------------------------------------------------ | :----------------------------------- |
| **1** | **Produce & Entry**        |   `26 × 20`   | Pyramid of Loose Avocados; Giant Bananas                                        | Gentle West-edge wall                                                     | 90s Boom-Bap (88 BPM)                |
| **2** | **Bakery & Rotisserie**    |   `34 × 26`   | Glowing Rotisserie Dome; 10-Foot Croissant Bin                                  | Dual-corner creep (NW & SE)                                               | Lo-Fi Jazz-Hop / Rhodes (94 BPM)     |
| **3** | **Tech & TV Wall**         |   `42 × 32`   | Wall of 85" Birthday TVs; Bulk Cable Jungle                                     | North wall + electrical spark pockets                                     | West Coast G-Funk Lead (98 BPM)      |
| **4** | **Apparel & Home**         |   `50 × 38`   | Folding Table Labyrinth; Sweatshirt Mountain                                    | East + West pincer walls                                                  | Bay Area Mobb Funk (102 BPM)         |
| **5** | **Pet Supplies & Paper**   |   `58 × 44`   | 30-Foot Toilet Paper Monolith; Cat Tree Spire                                   | 3-sided enclosure + flammable TP pallets                                  | Hyphy Slap / Claps (106 BPM)         |
| **6** | **Butcher & Cold Storage** |   `66 × 50`   | Walk-In Freezer Curtain; Deli Slicer Island                                     | Fast grease-fire waves + slippery ice patches                             | Heavy 808 Trap-Hop (112 BPM)         |
| **7** | **FINAL: Aisle 41**        |   `88 × 66`   | All 6 wings + Central Food Court + $1.50 Hot Dog Monolith + 41-Candle Mega-Cake | Shrinking 4-edge fire ring, sputtering sprinklers & **2 rogue Forklifts** | Full-Throttle Hyphy Climax (118 BPM) |

---

## 🎵 100% Procedural Web Audio & Dynamic Stems

Zero external `.mp3` or `.wav` loops—every beat, bassline, Rhodes chord, G-Funk synth whistle, vinyl scratch, cat meow, squeaky cart wheel, and dot-matrix receipt printer sound is synthesized live in the browser via **Tone.js + Web Audio**.

Rescuing stray cats dynamically layers the soundtrack on bar boundaries:

- **0 Cats:** Drums + Sub-Bass (clean head-nodding groove)
- **1 Cat:** + Electric Keys / Rhodes chords
- **2 Cats:** + Syncopated Hi-Hats, claps & counter-melody
- **3 Cats (Full Stack):** + G-Funk / Brass Lead & drum fills

Want to author or tweak level beats? Check out the [Groove Authoring Guide](src/audio/grooves/README-MUSIC.md) and the MIDI-to-groove converter in `scripts/midi-to-groove.ts`.

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** `>= 22` (see `.nvmrc`)
- **npm** `10+`

### Install & Run

```bash
# 1. Install dependencies
npm install

# 2. Start the Vite dev server (open http://127.0.0.1:3000; http://localhost:3000 also works)
npm run dev

# 3. Or build and preview the production bundle (http://127.0.0.1:4173)
npm run build
npm run preview
```

### Scripts & Quality Checks

| Command                                   | Description                                                                   |
| :---------------------------------------- | :---------------------------------------------------------------------------- |
| `npm run dev`                             | Start Vite development server                                                 |
| `npm run build`                           | Type-check (`tsc`) and build static production bundle (`dist/`, `base: './'`) |
| `npm run preview`                         | Preview the built production bundle locally                                   |
| `npm run typecheck`                       | Run strict TypeScript type checking                                           |
| `npm run lint`                            | Run ESLint across the repository                                              |
| `npm run format` / `npm run format:check` | Format or verify formatting with Prettier                                     |
| `npm test` / `npm run test:watch`         | Run Vitest unit & invariant test suite                                        |
| `npm run test:e2e`                        | Run Playwright headless Chromium E2E smoke tests                              |

---

## 🗂️ Project Structure

```text
fire-sale-aisle-41/
├── docs/
│   ├── project-bible.md        # Full design bible, character sheet & roadmap
│   └── qa-issues.md            # Active hands-on QA issue log (Sprint 6 backlog)
├── public/assets/sprites/      # Pixel-art sprite atlases & dialogue portraits
├── scripts/                    # Python sprite atlas builders & MIDI-to-groove CLI
├── src/
│   ├── app/                    # Entrypoint, audio bridge, URL debug flags & CSS
│   ├── audio/                  # Tone.js engine, bar scheduler, arranger, synths & grooves
│   ├── game/
│   │   ├── art/                # Palette, procedural pixel canvas & tile/VFX factories
│   │   ├── data/               # Shopping list, Forty lines, sample effects & receipt formatter
│   │   ├── entities/           # Brandon, StrayCat, SampleElder, ForkliftHazard, pickups
│   │   ├── scenes/             # Boot, Title, Warehouse, Hud, Dialogue, Pause & End scenes
│   │   ├── systems/            # Cart physics, cat AI & forklift AI
│   │   └── world/              # MazeGenerator, FireEngine, FireRenderer & LevelBlueprints
│   ├── state/                  # Typed event bus & persistent run/unlock store
│   └── util/                   # Deterministic seeded PRNG
└── tests/e2e/                  # Playwright end-to-end tests
```

---

## 📋 Docs & Roadmap

- **[Project Bible & Architecture](docs/project-bible.md)** — Complete vision, Brandon character bible, level progression, and audio design.
- **[Hands-On QA Issue Log](docs/qa-issues.md)** — Prioritized playtest findings tracked for Sprint 6.
- **[Groove Authoring Guide](src/audio/grooves/README-MUSIC.md)** — How to compose 16-step procedural hip-hop tracks for each department.

---

> _DISCLAIMER: Playing Fire Sale: Aisle 41 does not establish an attorney-client relationship, a paralegal-client relationship, or valid wholesale club membership reciprocity. Please keep all rescued cats inside the cart while the warehouse is on fire. Happy 41st, Brandon!_ 🐾🔥🎂
