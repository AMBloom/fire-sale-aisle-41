# Fire Sale: Aisle 41 — Groove Authoring Guide

Welcome to `src/audio/grooves/`, the musical drop-in zone for **Fire Sale: Aisle 41**.
All music in the game runs via **100% procedural Web Audio / Tone.js synthesis**—no external audio sample packs or `.mp3`/`.wav` loops are needed. Each department level reads a clean TypeScript groove preset from this folder.

---

## 1. The 16-Step Groove Grid Schema

Every bar is 4 beats (`4/4` time) divided into **16 sixteenth-note steps** (steps `0` through `15`, four steps per beat):

```text
Beat:    1 . . . 2 . . . 3 . . . 4 . . .
Step:    0 1 2 3 4 5 6 7 8 9 A B C D E F
Kick:    "x...x...x..x...."
Snare:   "....x.......x..."
HiHat:   "x.x.x.x.x.x.x.xx"
```

- `"x"` — Normal hit (triggers the drum voice at full groove velocity)
- `"X"` — Accented hit (optional emphasis on downbeats or clap layers)
- `"o"` — Soft / ghost hit (optional subtle bounce)
- `"."` or `"-"` — Rest (silence on that 16th-note step)

Always keep drum pattern strings **16 characters** long (one bar). Shorter or longer patterns should stay multiples or clean divisions of 16 steps.

---

## 2. Pitch Notation (Bass, Keys & Leads)

Melodic and harmonic parts use **16-step arrays** of standard scientific pitch names (`"F2"`, `"Ab2"`, `"C#4"`) or `null` for rests:

```ts
bass: [
  'F2', null, null, 'F2',
  null, 'Ab2', null, 'Bb2',
  'C3', null, null, 'Bb2',
  'Ab2', null, 'G2', null,
],
```

For **Electric Keys** chords, each active step can hold either a single note or a chord array:

```ts
keys: [
  ['F3', 'Ab3', 'C4', 'Eb4'], null, null, null,
  null, null, null, null,
  ['Db3', 'F3', 'Ab3', 'C4'], null, null, null,
  null, null, ['Eb3', 'G3', 'Bb3', 'Db4'], null,
],
```

Use `null` for sustained space or rests so the synth envelopes breathe naturally.

---

## 3. Reactive 0–3 Cat Stem Layering

Brandon rescues up to **3 stray cats** per level. As each cat hops into the shopping cart, the `StemMixer` and `BarScheduler` unlock the next musical stem cleanly on the next bar boundary:

| Cats in Cart         | Active Stems     | Musical Feel                                          |
| :------------------- | :--------------- | :---------------------------------------------------- |
| **0 Cats (Layer 0)** | `drums` + `bass` | Clean, head-nodding rhythm foundation                 |
| **1 Cat (Layer 1)**  | + `keys`         | Adds Electric Keys / Rhodes or chord stabs            |
| **2 Cats (Layer 2)** | + `hats`         | Adds syncopated Hi-Hats, claps, and rhythmic sparkle  |
| **3 Cats (Layer 3)** | + `lead`         | Full stack! Unlocks G-Funk synth whistle / brass lead |

**Fire Proximity / Final 30s Urgency Modulator:** When flames close in, the audio director opens the master low-pass filter and adds turnaround hi-hat rolls without changing your groove preset.

---

## 4. Department BPM & Style Targets

| Level | Department             | BPM   | Hip-Hop Style                                         |
| :---- | :--------------------- | :---- | :---------------------------------------------------- |
| **1** | Produce & Entry        | `88`  | Laid-back 90s Boom-Bap                                |
| **2** | Bakery & Rotisserie    | `94`  | Warm Lo-Fi Jazz-Hop / Rhodes                          |
| **3** | Tech & TV Wall         | `98`  | West Coast G-Funk Synth Lead                          |
| **4** | Apparel & Home         | `102` | Classic Bay Area Mobb Funk                            |
| **5** | Pet Supplies & Paper   | `106` | Hyphy Slap / Snappy Claps                             |
| **6** | Butcher & Cold Storage | `112` | Heavy 808 Sub-Bass Trap-Hop                           |
| **7** | FINAL: Aisle 41        | `118` | Full-Throttle Hyphy Climax + Double-Time 808s & Brass |

---

## 5. `scripts/midi-to-groove.ts` Workflow

If you sketch a beat, bassline, or melody in a DAW (Ableton, Logic, FL Studio, GarageBand) or record from a MIDI keyboard:

1. Export your 1-bar or 2-bar loop as a standard `.mid` file (SMF Format 0 or Format 1).
2. Run the converter script directly from the repo root using **Node 22+** (zero extra packages required):
   ```bash
   node scripts/midi-to-groove.ts <input.mid> --level N --out src/audio/grooves/levelN-custom.groove.ts [--bpm N] [--author melinda]
   ```
   Optional flags include `--bars 1|2`, `--style <boombap|lofi|gfunk|mobb|hyphy|trap808>`, `--name "..."`, and `--force` (required to overwrite an existing `author: 'melinda'` file).
3. The script quantizes MIDI notes to the 16-step (or 32-step 2-bar) grid, extracts tempo from the MIDI file unless `--bpm` overrides it, maps GM drum channel 10 pitches (kick `35`/`36`, snare `38`/`40`, clap `39`, closed hat `42`/`44`, open hat `46`) into `"X"/"x"/"o"` pattern strings, and splits pitched tracks into `bass` (`< C3`), `keys` (`C3..B4` with chord grouping), and `lead` (`>= C5`).
4. Pass `--author melinda` (or edit the generated file to set `author: 'melinda'`) to lock the file from automated edits and accidental CLI overwrites.

---

## 6. The `author: "melinda"` Protection Rule

Any groove file inside `src/audio/grooves/` containing:

```ts
author: 'melinda';
```

is **strictly protected** by `.antigravity/rules.md`. Coding agents and automated refactors are forbidden from overwriting, reformatting, or modifying Melinda-authored groove files unless explicitly instructed by Andrew or Melinda.
