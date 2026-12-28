# Air Hockey Game — Design

## Intent

Replace the Breakout game with the Air Hockey game from `mashukui/web-games/air-hockey`. Keep the
Free4Talk shell, component layout, test harness, and docs conventions intact; replace only game logic
and game UI.

## Goals

- Port Air Hockey game logic and rendering into the React codebase:
  - pure logic module `src/utils/airhockey.ts` (no DOM, no audio, no React)
  - canvas component `src/components/Game.tsx` (rAF loop, input, HUD, overlays, audio)
  - pure-logic tests `tests/airhockey.test.ts`
- Full feature parity with the Air Hockey source:
  - top-down table hockey, goal at each end, first to 7 goals wins
  - player mallet at the bottom (drag with mouse/touch, arrow keys/WASD)
  - AI mallet in the top half, three difficulties (EASY / MEDIUM / HARD)
  - puck physics with paddle velocity transfer, goal flash, puck trail
  - start overlay with difficulty picker, win/loss overlay with score split and share
  - sound toggle and automatic mute when the room is minimized
  - persisted best goals (player's highest goals in a match) + selected difficulty + mute
- Clean Breakout-related code and docs out of the repo (rename, rewrite, update references)

## Non-goals

- No changes to the Free4Talk integration, event listeners, mute-on-minimize, message handling
- No changes to `src/store/free4talkStore.ts`, `App.tsx` Free4Talk wiring, `index.html` Free4Talk
  script tag, or the Free4Talk docs (`docs/Before-You-Start.md`, `docs/Integration-Protocol.md`,
  `docs/Publish.md`, `FREE4TALK.md`) beyond the Breakout → Air Hockey naming
- No changes to the canvas shell/layout rules beyond the canvas/game-specific styles

## Constraints

- Canvas stays **480×640** (0.75 aspect) so the responsive-layout rules and the Free4Talk shell
  don't churn. The source's 400×640 is not used.
- The Air Hockey source file is not fully fetchable from this environment (network policy blocks
  the raw page). Mechanics are ported from the source's visible structure; exact tuning constants
  (puck radius/speed caps, AI difficulty values, goal geometry) are re-derived so behavior matches
  the source's design (first to 7, 3 difficulties, flash/trail, share, best-goals + difficulty
  persistence). If fidelity to specific constants matters, the user can drop the file into the
  workspace and the port can be tightened.
- Best is **player's highest goals in a match** (win by 7, or lose at whatever the player reached),
  persisted in the same game store next to mute.
- Existing Free4Talk store and event flow preserved exactly.

## Approaches

- **Selected: full rename/port.** `src/utils/breakout.ts` → `src/utils/airhockey.ts`,
  `tests/breakout.test.ts` → `tests/airhockey.test.ts`, `package.json` name → `f4t-air-hockey`,
  store key `breakout-store` → `air-hockey-store`, `index.html` title/icon/description, README,
  AGENTS.md, `tests/responsive-layout.test.mjs` updated. Docs stay honest; no stale Breakout references.
- **Rejected: keep file names.** Less churn but stale names in docs, tests, store key, and package
  metadata.
- **Rejected: copy-paste single-file HTML demo.** The repo's React + pure-logic + store conventions
  would be bypassed.

## How it breaks down

- New pure module: `constants` (canvas, play area, mallet radius, puck radius, goal geometry,
  difficulties, max/min puck speed, substeps, win score 7) + types (`AirHockeyWorld`, phases
  ready/playing/paused/over, `DifficultyId`) + functions (`createWorld`, `serve`, `launch`/begin,
  `step`, `goal`, `nextMatch`/`startMatch`, `finalize`). `step(world, dt, input)` mutates the
  world and returns `{ events, result }` mirroring Breakout's shape.
- `Game.tsx`: DPR fit, rAF loop (same dt/visibility pattern), pointer drag + keyboard input,
  draw functions (background, pitch, goal mouths, scoreboard, trail, mallets, puck, flash),
  HUD (player — AI), start overlay (difficulty picker + best + START), over overlay (win/loss,
  score split, best, share, PLAY AGAIN), audio/mute.
- `gameStore.ts`: `best` (player's highest goals), `muted`, `difficulty` — persisted under
  `air-hockey-store` (no migration of the old `breakout-store`; old value is orphaned like
  Breakout's documented behavior).
- Tests: rename + extend to Air Hockey (setup, serve, puck vs paddle bounce, goal at each end,
  win at 7, difficulty selection); keep `free4talkStore.test.mjs` and fix + extend
  `responsive-layout.test.mjs` (the 130px vs 35px mismatch already fails on `main`).
- Docs: `package.json` (name), `index.html` (title, icon 🏒, description), `README.md`, `AGENTS.md`,
  `FREE4TALK.md`, `docs/superpowers/specs` — Breakout → Air Hockey throughout.

## What's left to the builder

- Exact Air Hockey rendering polish (colors, pitch styling, puck/mallet highlights) following the
  source's structure.
- Any small layout tweaks so Air Hockey's longer HUD/overlay content still fits 480×640.

## Approval

_Pending user sign-off before implementation starts._
