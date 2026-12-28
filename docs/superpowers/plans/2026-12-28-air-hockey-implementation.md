# Air Hockey Game — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Breakout with the Air Hockey game (pure logic + React component + tests + docs) while preserving the Free4Talk shell.

**Architecture:** Pure logic in `src/utils/airhockey.ts` (no DOM/audio/React), canvas component `src/components/Game.tsx` owns input, loop, HUD, overlays, audio; persisted state in `src/store/gameStore.ts`; pure tests in `tests/airhockey.test.ts`.

**Tech Stack:** React 19, TypeScript, Vite, Zustand (persist), Vitest, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-28-air-hockey-design.md`

## Global Constraints

- Keep Free4Talk integration, event listeners, mute-on-minimize, message handling untouched.
- Canvas stays **480×640** (0.75 aspect) so the responsive-layout rules and Free4Talk shell don't churn.
- Best is **player's highest goals in a match**, persisted under `air-hockey-store` alongside `muted` and `difficulty`.
- First to **7 goals** wins.
- Difficulty options: EASY / MEDIUM / HARD (indices 0 / 1 / 2).
- No migration of the old `breakout-store` or `antjump-store` — old value is orphaned.
- Keep `App.tsx` Free4Talk wiring, `index.html` Free4Talk script tag, and `docs/*.md` Free4Talk content intact (only Breakout → Air Hockey naming).
- Keep TypeScript strict; `noUnusedLocals` / `noUnusedParameters` / `erasableSyntaxOnly`.

## Review Focus

- Puck escapes the play field without the goal check firing (goal mouth too narrow / puck passes goal entirely) → puck clamps into the goal area; goal detection uses the full goal-mouth band including corner cases.
- Paddle velocity transfer makes the puck shoot off with near-zero minimum speed (non-fun, stun-lock) → minimum puck speed enforced after every paddle hit.
- Difficulty change mid-match must not silently carry over an inconsistent state → `setDifficulty` re-creates nothing mid-match; difficulty applies from the next match or immediately per destination of the source's `paintDiffButtons` (cosmetic state).
- `step` is called with dt up to 2.5 frames and must be robust at the frame cap (substeps).
- Overlays must not fight the rAF loop (HUD state sync once per frame; no state-update storms).

---

### Task 1: New pure Air Hockey module

**Files:**

- Create: `src/utils/airhockey.ts`
- Create: `tests/airhockey.test.ts`
- Delete (after new module passes): `src/utils/breakout.ts`, `tests/breakout.test.ts`
- Test: `tests/airhockey.test.ts` (Vitest)

**Interfaces:**

- Consumes: nothing (self-contained)
- Produces:
  - Constants: `W`, `H` (480, 640), `WALL`, `TOP_H`, `PLAY_L`, `PLAY_R`, `PLAY_T`, `PLAY_B`, `PUCK_R` (6), `PAD_R` (22), `GOAL_HW` (half-width), `WIN_SCORE` (7), `MAX_SPEED`, `MIN_SPEED`, `SUBSTEPS` (3), `DIFFICULTIES: readonly { label, aiSpeed, track, predict, err }[]`
  - Types: `AirHockeyPhase = "ready" | "playing" | "paused" | "over"`, `DifficultyId = 0 | 1 | 2`, `Mallet { x, y, px, py, vx, vy }`, `Puck { x, y, vx, vy }`, `AirHockeyWorld { phase, player, ai, puck, trail, playerScore, aiScore, flashT, flashWho, diff, started, result }`, `AirHockeyEvent { type: "paddle" | "wall" | "score" | "concede" | "win" | "lose" }`, `AirHockeyResult { playerScore, aiScore, won, isRecord, best }`, `AirHockeyInput { left, right, up, down }`
  - Functions: `createWorld({ diff }): AirHockeyWorld`, `serve(world, towardPlayer: boolean): void`, `startMatch(world): void` (sets phase="playing", serve), `setDifficulty(world, id): void`, `step(world, dt, input): { events: AirHockeyEvent[], result: AirHockeyResult | null }`, `finalize(world): AirHockeyResult` (sets phase="over", computes isRecord vs `world.best`)

- [ ] **Step 1: Write the failing tests** in `tests/airhockey.test.ts` (Vitest):
  - `createWorld` starts in ready phase with player at bottom half, AI at top half, `best`=null, puck centered, score 0:0
  - `serve(towardPlayer=true)` places puck at center with non-zero velocity toward player
  - `step` with input.left moves the player mallet left (clamped to PLAY_L + PAD_R) and right edge symmetric
  - `step` puck bounces off the top/bottom walls (non-goal region) and pushes `wall` event
  - `step` goal at top scores for player: place puck inside goal mouth with `vy<0` and assert `playerScore` increments and event `score` fires
  - `step` goal at bottom scores for AI: assert `aiScore` increments and event `concede` fires
  - `step` win at 7 goals: fill world with `playerScore = WIN_SCORE - 1`, place puck in top goal → phase becomes `over`, `result.won === true`
  - `step` paddle bounce reverses puck velocity and zeroes paddle velocity component (player mallet)
  - difficulty setter updates `world.diff` and rejects out-of-range id
- [ ] **Step 2: Run tests to verify they fail**
  - Run: `pnpm vitest run tests/airhockey.test.ts`
  - Expected: fail with "Cannot find module '../src/utils/airhockey'"
- [ ] **Step 3: Implement `src/utils/airhockey.ts`**
  - Start from Breakout's shape (createWorld/step/events/result), re-derive constants to Air Hockey:
    - `W=480, H=640, WALL=10, TOP_H=54, PLAY_L=WALL, PLAY_R=W-WALL, PLAY_T=TOP_H, PLAY_B=H-14`
    - `PUCK_R=13, PAD_R=31, GOAL_HW=89` (source 11/26/74 scaled by 480/400)
    - `MAX_SPEED=15, MIN_SPEED=5, SUBSTEPS=6, WIN_SCORE=7`
    - `DIFFICULTIES = [{ label:"EASY", aiSpeed:5.5, track:0.42, predict:0.10, err:55 }, { label:"MEDIUM", aiSpeed:7.2, track:0.70, predict:0.35, err:29 }, { label:"HARD", aiSpeed:9.4, track:0.92, predict:0.70, err:12 }]`
  - Implement `step(world, dt, input)`:
    - Apply keyboard input to player mallet (velocity toward input direction, clamp to player half: `H/2 + PAD_R ≤ y ≤ PLAY_B - PAD_R`)
    - Update AI mallet (`aiTarget` rule: if puck in top half and not moving down fast, move to puck, else stand near home point in top half); velocity toward target clamped by `aiSpeed * dt`
    - Update mallet velocity (max 16) and puck movement in `SUBSTEPS` sub-steps with collision checks each sub-step
    - Walls: puck clamps/rebounds at PLAY_L/R and PLAY_T/B (away from goal mouths); goal detection at `y < PLAY_T + PUCK_R` and `y > PLAY_B - PUCK_R` inside the goal mouth band (`|x - W/2| < GOAL_HW`) — scoring events `score`/`concede`
    - Paddle collision (circle-vs-mallet-disc): resolve by pushing puck out of mallet along the normal, reflect puck velocity about the normal, add mallet velocity × 0.9, enforce `MIN_SPEED` after hit
    - Trail push (max 12)
    - `score`/`concede` events become phase `paused` with `pauseT = 66` frames; while paused, no AI/puck update but mallet velocity decays; after `pauseT` the puck is served again
    - Win/loss: at `WIN_SCORE` goals, phase `over` and return `result` via `finalize`
- [ ] **Step 4: Run tests to verify they pass**
  - Run: `pnpm vitest run tests/airhockey.test.ts`
  - Expected: all PASS
- [ ] **Step 5: Delete Breakout files and commit**
  - Delete `src/utils/breakout.ts`, `tests/breakout.test.ts`
  - Run: `pnpm test`
  - Commit: `feat: add air hockey pure logic (replaces breakout)`

### Task 2: Rewrite Game.tsx for Air Hockey

**Files:**

- Rewrite: `src/components/Game.tsx`
- Modify: `src/App.css` (replace Breakout colors/titles with Air Hockey palette, keep container-type & responsive clamp rules)
- Modify: `src/App.tsx` (only the game-shell import + share text naming if any — preserve Free4Talk wiring)

**Interfaces:**

- Consumes: `src/utils/airhockey.ts` (from Task 1), `src/store/gameStore.ts` (`best`, `muted`, `setBest`, `toggleMuted` — to be extended in Task 3)
- Produces: the `Game` component (default export) consumed by `App.tsx`; HUD with player and AI scores and WIN_SCORE; start overlay with difficulty picker, best, START; over overlay with result, share, PLAY AGAIN

- [ ] **Step 1: Replace `src/components/Game.tsx`**
  - DPR fit, rAF loop (keep Breakout's dt/visibility pattern), keyboard + pointer drag input on player mallet (pointer drag enables move-to-mallet; keyboard sets `input.left/right/up/down`)
  - Canvas draw function: background gradient (dark navy → blue, like the source), pitch (`COL_SURF` fill, stroke), center line + circle, goal mouths at top and bottom, AI/player half divider, scoreboard top-center (player score left blue, AI score right red, "TO 7" label), puck trail, mallets (gradient disc + highlight ring), puck (white + shadow + inner dot), flash overlay on goal (color by scoring side)
  - HUD: `player 0 — 0 AI` (win target shown) + mute button
  - Overlays:
    - Start overlay: icon 🏒, title "AIR HOCKEY", subtitle, tip ("Drag your mallet · hit the puck with a moving mallet · first to 7 wins"), difficulty picker (EASY/MEDIUM/HARD buttons), best ("Best: n goals" or "First time!"), START button
    - Over overlay: "WIN!" / "LOSE" title, final score split, best, share button, PLAY AGAIN button
  - Share text: `Air Hockey — ${player}:${ai} (${url})`
  - Audio/mute: keep Breakout's `beep` pattern; map Air Hockey events to sounds (paddle → high blip, wall → low blip, score/concede → two-tone, win → rising arpeggio, lose → descending)
- [ ] **Step 2: Update `src/App.css`**
  - Replace Breakout-only tokens (icon colors, medal, etc.) with Air Hockey palette (navy/blue holding player, red/pink AI). Keep `container-type: inline-size`, `.wrap` width rule (480px / max(240px, calc((100svh - 35px) \* 0.75))), clamp() rules, and `.overlay` layout
  - Add difficulty picker styles, score/result/overlay tweaks
- [ ] **Step 3: Smoke-check via dev server**
  - Run: `pnpm dev` and open http://localhost:5173/
  - Expected: canvas renders, start overlay shows, difficulty pickers and START work, playing and scoring loop run without console errors
- [ ] **Step 4: Commit**
  - Commit: `feat: rebuild Game.tsx for air hockey`

### Task 3: gameStore + persistence

**Files:**

- Modify: `src/store/gameStore.ts`
- Modify: `src/App.tsx` (unchanged wiring; verify best sync remains)
- Modify: `src/components/Game.tsx` (difficulty UI binds to store, read best on mount)

**Interfaces:**

- Consumes: `src/utils/airhockey.ts` constants (`WIN_SCORE`, `DIFFICULTIES`)
- Produces: `useGameStore` with `best: number` (player's highest goals), `muted: boolean`, `difficulty: DifficultyId`, `setBest(n)`, `setMuted(m)`, `toggleMuted()`, `setDifficulty(id)` — persisted under `air-hockey-store`

- [ ] **Step 1: Update `src/store/gameStore.ts`**
  - New state shape: `{ best, muted, difficulty, setBest, setMuted, toggleMuted, setDifficulty }`
  - `setDifficulty` validates id 0–2, ignores out-of-range
  - Persist name: `air-hockey-store`; drop the old `breakout-store` reference entirely (no migration)
- [ ] **Step 2: Wire the game store into `Game.tsx`**
  - On `over` result: if `result.isRecord`, call `setBest(result.best)`
  - Read `difficulty` on mount as the initial world difficulty; START/START/NEXT uses current difficulty
  - Difficulty buttons call `setDifficulty(id)` and update the in-memory world's `diff`
- [ ] **Step 3: Update tests that assert game-store behavior**
  - There are no existing game-store tests, so this is a smoke-check, not a new test file
- [ ] **Step 4: Commit**
  - Commit: `feat: persist air hockey difficulty and goals`

### Task 4: Docs and tests cleanup

**Files:**

- Delete: `tests/breakout.test.ts` (Task 1 already deletes), `docs/superpowers/plans/2026-12-28-free4talk-store.md` — keep (Free4Talk-related, not Breakout)
- Modify: `package.json` (name → `f4t-air-hockey`, test script → `node --test tests/free4talkStore.test.mjs tests/responsive-layout.test.mjs && vitest run tests/airhockey.test.ts`)
- Modify: `index.html` (title Air Hockey, 🏒 icon, description)
- Modify: `README.md` (Breakout → Air Hockey throughout, keep Free4Talk sections)
- Modify: `AGENTS.md` (game-related section Rewritten)
- Modify: `FREE4TALK.md` (header/app-name references)
- Modify: `tests/responsive-layout.test.mjs` (fix stale `130px`→`35px` mismatch; rename breakout→air hockey references)
- Modify: `docs/superpowers/specs/2026-12-28-free4talk-store-design.md` (no change; Free4Talk-only)

**Interfaces:**

- Consumes: nothing new
- Produces: docs and manifest consistent with the Air Hockey port

- [ ] **Step 1: Update `package.json`**
  - Name `f4t-air-hockey`, test script points to `tests/airhockey.test.ts`
- [ ] **Step 2: Update `index.html`**
  - Title `Air Hockey`, icon `🏒` SVG data URI, description: "Play Air Hockey free in your browser. Top-down table hockey vs AI — drag the mallet, first to 7 goals wins."
- [ ] **Step 3: Rewrite `README.md`**
  - Overview, feature list, project structure, Free4Talk integration (preserve verbatim structure), publishing email subject/body updated to Air Hockey
- [ ] **Step 4: Rewrite/update `AGENTS.md`**
  - Game store section, game logic section, project structure, checklist, publishing
- [ ] **Step 5: Update `FREE4TALK.md`**
  - Header, app-name line, email subject/body → Air Hockey; preserve protocol content
- [ ] **Step 6: Fix `tests/responsive-layout.test.mjs`**
  - Change expected width regex from `130px` to `35px` (matching `App.css`); rename test description
- [ ] **Step 7: Run the full suite**
  - Run: `pnpm test`
  - Expected: all tests pass
- [ ] **Step 8: Commit**
  - Commit: `docs: rebrand repo as air hockey app`

### Task 5: Final verification

**Files:** none (verification only)

- [ ] **Step 1: Run full checks**
  - Run: `pnpm build`
  - Run: `pnpm lint`
  - Run: `pnpm test`
  - Expected: build clean, lint clean, all tests pass
- [ ] **Step 2: Dev-server smoke test**
  - Confirm start overlay → START → puck serves → mallet drag → goal scoring → win overlay → PLAY AGAIN resets (manual pass against http://localhost:5173/)
- [ ] **Step 3: Final commit(s) and hand off**

---

## Global review

Self-review checklist:

- [x] Spec coverage: replaces breakout with air hockey (logic, component, tests, docs); keeps Free4Talk; 480×640; 3 difficulties; win at 7; best-goals persistence; full port
- [x] Step granularity: one action per step
- [x] Type consistency: `AirHockeyWorld` / `step` / `events` / `result` signatures consistent across tasks
- [x] Review Focus: goal detection, minimum puck speed, mid-match difficulty, frame-cap robustness, HUD sync — each has a test in Task 1 or a review-focus line
- [x] Proportion: plan lists files, signatures, and tests — not full implementation code
