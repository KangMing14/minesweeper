# M3 Local Solo Client

**Goal:** a playable single-player Minesweeper in the browser, built on `GameSession` so networking can be added without UI changes.
**Depends on:** M2. **Brief phase:** 3 (plus the design tokens and accessibility basics from the polish phase).
**Baseline skills for every task:** `/test-driven-development` (logic and components), `/verification-before-completion`. UI tasks also use `/frontend-design`. Run `/requesting-code-review` at milestone end.

## Conversation Handoff Package

1. **Project context.** Browser-based competitive Minesweeper in TypeScript, OOP, pnpm monorepo (`packages/engine`, `packages/protocol`, `apps/server`, `apps/web`). MVP: 1v1 race on an identical seeded board with a guaranteed shared safe opening, plus solo time-attack. The client's UI talks only to a `GameSession` interface; `LocalSession` runs the engine in the browser now and `RemoteSession` will talk to the server in M5. The engine is pure and deterministic.
2. **Tasks:** M3-T01 to M3-T08, in order; then M3-T09 to M3-T15, which came from the milestone review (`docs/reviews/M3-review.md`). M3 is tagged `m3-complete` only after M3-T11 is done (developer decision of 2026-11-28); M3-T12 and M3-T14 do not block the tag.
3. **Prerequisites and baseline:** tag `m2-complete`. Copy the actual exported signatures of `createGame`, `Game`, `GameView`, `GameEvent`, `Command`, `PRESETS`, `GameResult` from `packages/engine/src/index.ts` before starting.
4. **Locked decisions:** ADR-001..009; React + Vite + Zustand + Tailwind with CSS-variable tokens; Canvas 2D board behind `BoardRenderer`; the `GameSession` shape in the roadmap plan's canonical names; time is stamped by the session, never by the engine; desktop-first (D-08 working assumption).
5. **Deliverables:** web app shell with design tokens; `GameSession`, `LocalSession`, `Clock`; `CanvasBoardRenderer`; `InputController`; screens (menu, play, result); restart and retry; local stats; accessibility basics; Playwright smoke test in CI.
6. **Acceptance:** a person can pick a preset, play to a win or loss with mouse and keyboard, see time and mines remaining, restart, and see persisted best times; keyboard-only play works; CI runs the smoke test.
7. **Skills:** baseline; `/frontend-design`; `/ux-copy` for user-facing strings; `/accessibility-review` (light check in T08).
8. **Documents:** spec 4.1 and 4.8; `ARCHITECTURE.md`. Update: `ARCHITECTURE.md` (web section), `DEVELOPMENT_GUIDE.md` (running the web app), `ROADMAP.md`, `CHANGELOG.md`.

**Interfaces fixed for this milestone:**
- `interface Clock { nowMs(): number }` (declared in `engine` as an interface only; `SystemClock` implemented in `apps/web`).
- `type PlayerAction = { type: Command['type']; index: CellIndex }`.
- `interface BoardRenderer { mount(canvas: HTMLCanvasElement): void; render(view: GameView): void; hitTest(clientX: number, clientY: number): CellIndex | null; setCursor(index: CellIndex | null): void; resize(): void; unmount(): void }`. `setCursor` was added in M3-T04 with the developer's approval (2026-11-25): it shows the keyboard cursor as a ring on one cell, or removes it with `null`.
- `interface GameSession { start(): void; dispatch(action: PlayerAction): void; subscribe(listener: SessionListener): () => void; /* (event: GameEvent | DeltaEvent) => void since M5-T06 */ view(): GameView; elapsedMs(): number; result(): GameResult | undefined; isStuck(): boolean; replayLog(): ReplayLog | undefined; dispose(): void }`. `isStuck()` was added in M3-T02 with the developer's approval (2026-11-24): true when the game accepted `MAX_REPLAY_COMMANDS` commands without ending, so the UI can offer a new game. `replayLog()` was added in M3-T06 with the developer's approval (2026-11-26): `undefined` until the game is won or lost, then the `ReplayLog` of the game (`replay` plays it back to the same result).

---

### M3-T01 Web scaffold and design tokens

- **Objective:** a running app shell with a themeable token system.
- **Description:** Vite + React + Tailwind in `apps/web`, workspace dependency on `engine`, CSS-variable tokens.
- **Prerequisites:** M2.
- **Implementation guidance:** tokens for color (surface, text, accent, number colors 1-8 chosen for contrast), spacing, radius, type scale; light and dark via `prefers-color-scheme` and a data attribute. A minimal layout shell with header and main region. Wire Vitest + React Testing Library for components. The `eslint-plugin-jsdoc` rule for `apps/web` stays at `warn` until M5-T03, but document new exports anyway.
- **Expected output:** `apps/web` app, `src/styles/tokens.css`, `src/App.tsx`, test setup.
- **Testing requirements:** a render test of `App`; token file contains every number color 1-8 in both themes; contrast ratios of number colors on the cell background are computed in a unit test and meet 4.5:1 for text sizes used.
- **Acceptance criteria:** `pnpm --filter web dev` serves the app; build passes; tests pass.
- **Relevant skills:** baseline; `/frontend-design`.
- **Documentation updates:** `DEVELOPMENT_GUIDE.md`; `ARCHITECTURE.md` (web layout).

### M3-T02 `GameSession` and `LocalSession`

- **Objective:** the adapter seam between UI and game logic.
- **Description:** implement the interface above, plus `LocalSession` and `SystemClock`.
- **Prerequisites:** M3-T01.
- **Implementation guidance:** `new LocalSession(config: BoardConfig, seed: number, clock: Clock)`. `start()` creates the game with `createGame` and records `clock.nowMs()` as t0; `dispatch` stamps `t = Math.round(clock.nowMs() - t0)` (never below the previous `t`) and calls `game.apply`; events are forwarded to subscribers. The timer starts at `start()` (race semantics) in this milestone; whether solo time starts on first click is settled in M4 with time-attack rules. `dispose()` unsubscribes everything. A game accepts at most `MAX_REPLAY_COMMANDS` (100,000) commands (M2-T07): after that `apply` returns `[]` for everything, so `dispatch` must not loop or retry, and the session reports the game as stuck (the UI offers a new game). Use a fake clock in tests.
- **Expected output:** `src/session/GameSession.ts`, `LocalSession.ts`, `SystemClock.ts`, tests.
- **Testing requirements:** with a fake clock, a scripted game produces a log with the expected `t` values; dispatch before `start()` is ignored; dispatch after game end is ignored (Review Focus #2); `elapsedMs()` freezes at game end; `dispose()` stops events.
- **Acceptance criteria:** tests pass; no UI code imports `engine` directly except through the session and view types.
- **Relevant skills:** baseline.
- **Documentation updates:** TSDoc; `ARCHITECTURE.md` (session contract).

### M3-T03 Canvas board renderer

- **Objective:** a fast, crisp board.
- **Description:** `BoardRenderer` interface and `CanvasBoardRenderer`.
- **Prerequisites:** M3-T02.
- **Implementation guidance:** `interface BoardRenderer { mount(canvas: HTMLCanvasElement): void; render(view: GameView): void; hitTest(clientX: number, clientY: number): CellIndex | null; resize(): void; unmount(): void }` (M3-T04 adds `setCursor`, see the interfaces fixed for this milestone). Handle `devicePixelRatio`, redraw only changed cells (diff against the previous view), draw hidden, revealed, flagged, mine (after game over) and wrong-flag states using tokens. Cell size adapts to container, with a minimum size.
- **Expected output:** `src/render/BoardRenderer.ts`, `CanvasBoardRenderer.ts`, a `BoardCanvas` React component, tests.
- **Testing requirements:** `hitTest` maps pixel coordinates to indices for several sizes and DPRs, including edges and gaps (returns `null` outside); render smoke test using a canvas mock or `node-canvas`; benchmark test: full expert redraw under a documented budget.
- **Acceptance criteria:** tests pass; manual check on an expert board is smooth.
- **Relevant skills:** baseline; `/frontend-design`.
- **Documentation updates:** TSDoc; `ARCHITECTURE.md` (rendering).

### M3-T04 Input controller

- **Objective:** mouse and keyboard play mapped to `PlayerAction`.
- **Description:** `InputController` translating DOM events into session actions.
- **Prerequisites:** M3-T03.
- **Implementation guidance:** left click reveals, right click flags (suppress the context menu on the canvas), middle click or left+right together chords, click on a revealed number chords as an option. Keyboard: arrow keys move a visible cursor; Space reveals; F flags; Enter or C chords. The controller depends on `BoardRenderer.hitTest` and `GameSession.dispatch` only. No touch support yet (M10-T04). *(Done in M3-T04 with two approved additions: `BoardRenderer.setCursor` draws the cursor, and the controller reads the read-only `session.view()` and `isStuck()` for the board size and to ignore input after the end.)*
- **Expected output:** `src/input/InputController.ts`, tests.
- **Testing requirements:** simulated pointer and keyboard events yield the expected `PlayerAction`s; context menu prevented; cursor clamps at board edges; input ignored when the game is over.
- **Acceptance criteria:** tests pass; keyboard-only completion of a seeded game works in a component test.
- **Relevant skills:** baseline.
- **Documentation updates:** `ARCHITECTURE.md`; user-facing key bindings in `README.md`.

### M3-T05 Game lifecycle, screens and difficulty

- **Objective:** a complete flow from menu to result.
- **Description:** menu with presets, play screen with HUD, result screen.
- **Prerequisites:** M3-T04.
- **Implementation guidance:** a screen state machine (`menu`, `playing`, `result`) held in Zustand with an explicit transition table (an enum plus switch is enough on the client). HUD: elapsed time, mines remaining, preset name. Result screen shows `GameResult` fields (time, 3BV, 3BV/s, outcome). Seeds come from `crypto.getRandomValues` (uint32). Use `/ux-copy` for button and message text. When `session.isStuck()` is true (M3-T02), the play screen offers a new game; the timer has already stopped.
- **Expected output:** `src/screens/`, `src/state/appStore.ts`, tests.
- **Testing requirements:** component tests for each screen; transition table tests including invalid transitions rejected; HUD updates from session events.
- **Acceptance criteria:** a manual play-through works for all three presets.
- **Relevant skills:** baseline; `/frontend-design`; `/ux-copy`.
- **Documentation updates:** `ARCHITECTURE.md` (screen flow); `README.md`.
- *(Done in M3-T05: `BoardCanvas` got the optional prop `onCanvas` so that the screen can attach the `InputController` to the canvas; the store is made by `createAppStore` and has `startGame`, `newGame`, `finishGame` and `toMenu`; the clock starts when the board appears, as M3-T02 says. See `DECISIONS.md`, "Screens and state (M3-T05)".)*

### M3-T06 Restart, retry same board, new board

- **Objective:** fast iteration, which is what competitive players expect.
- **Description:** restart controls with hotkeys.
- **Prerequisites:** M3-T05.
- **Implementation guidance:** `R` starts a new board with the same preset and a new seed; `Shift+R` retries the same seed; both available as buttons on the result screen. A restart disposes the old session before creating the next. Keep the last finished game's `ReplayLog` in memory for ghost use in M4. `GameSession` exposes no command log (M3-T02); decide how to reach it, and ask the developer first if that means a new interface member.
- **Expected output:** controls, store actions, tests.
- **Testing requirements:** retrying the same seed yields an identical opening and layout; a new board differs with overwhelming probability; rapid repeated restarts leave no leaked subscriptions (count listeners).
- **Acceptance criteria:** tests pass; hotkeys documented.
- **Relevant skills:** baseline.
- **Documentation updates:** `README.md` key bindings.
- *(Done in M3-T06: the screen event `retry` and the store action `retryGame()` (same preset and seed, `gameId` still rises); `GameSession.replayLog()` (a ninth member, approved 2026-11-26) and the store field `lastReplayLog`, which keeps the last finished game's log across restarts and the menu; `attachRestartKeys` for R and Shift+R, active on the play and result screens (on the window until M3-T08, which moved it to the game region), ignoring Ctrl, Meta, Alt, key-repeat and text fields; a "Retry this board" button on the result screen. Single-character shortcuts that are active everywhere were a WCAG 2.1.4 finding, settled in M3-T08; see `DECISIONS.md`, "Restart, retry and the replay log (M3-T06)".)*
- *(Note from M3-T05: the store already has `newGame()` (same preset, new seed). Retry of the same seed needs a new store event, and the replay log still needs a decision; both are written up in `DECISIONS.md`, "Screens and state (M3-T05)". `PlayScreen` is keyed by the store's `gameId`, so a retry that raises `gameId` gets a fresh session.)*

### M3-T07 Local statistics

- **Objective:** basic per-preset stats persisted locally.
- **Description:** `StatsStore` interface and a `localStorage` implementation.
- **Prerequisites:** M3-T06.
- **Implementation guidance:** `interface StatsStore { record(preset: string, result: GameResult): void; summary(preset: string): PresetStats }` with `PresetStats = { games; wins; bestTimeMs: number | null; averageThreeBVPerSecond: number }`. Store a versioned JSON blob under one key; wrap every read and write in try/catch and behave correctly when storage is unavailable or corrupt (fall back to an in-memory store). Stats view in the menu.
- **Expected output:** `src/stats/StatsStore.ts`, `LocalStorageStatsStore.ts`, `MemoryStatsStore.ts`, UI, tests.
- **Testing requirements:** win and loss recording; best time updates only on wins; corrupt JSON ignored; storage that throws falls back without crashing; version mismatch resets safely.
- **Acceptance criteria:** tests pass.
- **Relevant skills:** baseline.
- **Documentation updates:** TSDoc; `ARCHITECTURE.md` (persistence boundary: local stats are replaced by server stats in M7).
- *(Done in M3-T07: `StatsStore`, `MemoryStatsStore`, `LocalStorageStatsStore` and `createStatsStore()` in `apps/web/src/stats/`, a "Your records" table on the menu, and recording in `App`'s `onFinish` path. The developer decided on 2026-11-27 that retries of the same board are not counted: the store state has the flag `isRetry`, set by `retryGame()` and cleared by `newGame()`, `startGame()` and `toMenu()`. Wins-only average and the time-0 rule are in `DECISIONS.md`, "Local statistics (M3-T07)", with findings for M3-T08.)*

### M3-T08 Accessibility basics and end-to-end smoke test

- **Objective:** a baseline that stays accessible, and a regression test for the whole flow.
- **Description:** ARIA live announcements, focus management, Playwright smoke test in CI.
- **Prerequisites:** M3-T07.
- **Implementation guidance:** a visually hidden live region announces status changes (game started, cell revealed value, flag placed, win, loss); visible focus ring on the cursor cell (the ring itself exists since M3-T04, `BoardRenderer.setCursor`; this task decides when it shows); skip-to-board link. Add Playwright (Chromium) with a test that plays a fixed-seed game: the test computes safe cells with the engine and clicks them to a win, then checks the result screen. Add the job to CI. Run `/accessibility-review` as a quick pass and log findings for M10-T05.
- **Expected output:** accessibility code, `e2e/smoke.spec.ts`, CI job, findings list in `docs/a11y-findings.md`.
- **Testing requirements:** component test asserts live-region messages; the Playwright test passes in CI; keyboard-only variant of the smoke test.
- **Acceptance criteria:** CI green with the browser job; tag `m3-complete` after review.
- **Relevant skills:** baseline; `/accessibility-review`; `/requesting-code-review`.
- **Documentation updates:** `DEVELOPMENT_GUIDE.md` (running e2e), `ROADMAP.md`, `CHANGELOG.md`.
- *(Done in M3-T08: a live region (`AnnouncerProvider`, `useAnnounce`, `src/a11y/announcements.ts`) for game started, cursor cell, reveal, flag, win and loss; the play board as an `application` with a key help, the ring on keyboard focus (`InputControllerOptions.onCursorChange`), a skip link; R and Shift+R only inside the game region (developer decision of 2026-11-27); `@playwright/test` 1.65.0, `playwright.config.ts`, `e2e/smoke.spec.ts` (mouse win, keyboard-only win, skip link, scoped R) and `e2e/support/winningPlan.ts`, run by `pnpm test:e2e` as a step of the `ci` job instead of a second job; `docs/a11y-findings.md` with 9 open findings for M10-T05 (written as 7, counted again in M3-T10). No canonical name and no fixed interface changed. The sandbox of the task had no Chromium, so the browser specs were run by the developer; see `DECISIONS.md`, "Accessibility basics and the end-to-end test (M3-T08)". M3 is now waiting for its review (Prompt F), then the tag `m3-complete`.)*

---

## Tasks from the milestone review

Added after `docs/reviews/M3-review.md` (2026-11-28). Finding IDs (I1 to I5, M1 to M7) are the review's. M3-T09, M3-T10, M3-T13 and M3-T15 were done in the review conversation (Prompt F1, one pull request); the other three need a real browser or a person and are done in their own conversations.

### M3-T09 M3 close-out: tracker cells, session log, README status, CHANGELOG, review on record

- **Objective:** `main` carries the M3 close-out, so the tag can sit on a tree that tells the truth (review I1, M6).
- **Description:** documentation only, as `d8c91eb` was for M1 and `9ee9955` for M2.
- **Prerequisites:** M3-T08 merged.
- **Implementation guidance:** commit the `ROADMAP.md` cells of M3-T08 and the session log `docs/workflow/sessions/2026-11-28-M3-T08.md` as they are in the snapshot; add `docs/reviews/M3-review.md`; replace the README status paragraph; add the seven follow-up rows and change the task count everywhere it is written (90 to 97); CHANGELOG entries.
- **Expected output:** changed docs only.
- **Testing requirements:** none (no code). `pnpm check:links` and `pnpm format:check` pass.
- **Acceptance criteria:** the M3-T01 to M3-T08 rows have PR, commit and date that match `GIT_STATE.txt`; the review is committed; `grep` finds no "90 tasks" outside historical entries.
- **Relevant skills:** baseline.
- **Documentation updates:** `ROADMAP.md`, `CHANGELOG.md`, `README.md`, `CLAUDE.md`, `PROJECT_OVERVIEW.md`, `DEVELOPMENT_GUIDE.md`, `docs/workflow/HOW_TO_USE.md`.
- *(Done in the review conversation. After the merge, fill the PR, commit and date cells of M3-T09, T10, T13 and T15; the tag waits for M3-T11.)*

### M3-T10 Fix documentation drift after M3-T08

- **Objective:** no comment or document says the opposite of the code (review I2, M1, M7).
- **Description:** comments and docs only; no behavior changes.
- **Prerequisites:** M3-T08.
- **Implementation guidance:** `restartKeys.ts` and `restartKeys.test.ts` headers (the handler is on the game region, not the window); the `BoardCanvas` TSDoc (it has `interactive`, `label`, `canvasId`, `describedBy`); `DEVELOPMENT_GUIDE.md`, the M3-T06 test bullet; `ARCHITECTURE.md` and `DECISIONS.md` on what CI proved for PR #38 (run 46129502125, `success`, conclusion only); the count of open findings in `docs/a11y-findings.md` (9: 2 major, 7 minor) and the two places that repeated 7.
- **Expected output:** edited comments and docs.
- **Testing requirements:** `pnpm format:check`, `pnpm lint`, `pnpm check:links`, `pnpm docs:api` and the whole suite still pass; no test file changes except a header comment.
- **Acceptance criteria:** none of the five statements of the review's I2 and M1 survives; `git diff` of `*.ts` and `*.tsx` shows comments only.
- **Relevant skills:** baseline.
- **Documentation updates:** as above.
- *(Done in the review conversation.)*

### M3-T11 Manual check before the tag

- **Objective:** the acceptance criteria that only a person can meet have a record (review I3, section 4.1 of the review).
- **Description:** a checklist run by the developer in a real browser, and a first pass with a real screen reader. No code, unless it finds a defect, which becomes its own task.
- **Prerequisites:** M3-T10 and M3-T15; M3-T12 first if it is done, so the check sees the final behavior.
- **Implementation guidance:** (1) `pnpm --filter web dev` (or `build` and `preview`), the "Playing the app by hand" list in `DEVELOPMENT_GUIDE.md`: each of the three difficulties, to a win and to a loss, with the mouse and again with the keyboard alone; both themes; the expert board at your usual window width and with the window made narrower (does it stay smooth, does the wrapper scroll); the restart keys, including that `R` does nothing with the focus on the theme button or after a click on the page heading, that `Ctrl+R` reloads, and (M3-T12) that `R` starts a new board after a click on the clock, the mine counter, the result figures and the finished board, with no frame drawn around the game; the records table after a reload and after junk in `minesweeper.stats`. (2) A screen reader (NVDA with Firefox or Chrome on Windows, or VoiceOver with Safari on macOS), the "Screen reader (expected, not heard)" table of `docs/a11y-findings.md`: does the board read as "application", is the key help too long to hear on every focus, does the live region say the cell on each arrow key, is the end of the game said once or twice and is that noisy (R1, R2, U2). (3) Write what was seen, with the date, browser and screen reader, in `docs/a11y-findings.md` (change the "Pass on paper" cells that were tried) and in the session log.
- **Expected output:** an edited `docs/a11y-findings.md`, a session log entry, and a list of defects found (each a proposed task).
- **Testing requirements:** none (manual). Say plainly what was not tried.
- **Acceptance criteria:** the "manual check on an expert board is smooth" (M3-T03) and "a manual play-through works for all three presets" (M3-T05) criteria are recorded as done, with the date; R1 is either confirmed, changed or kept open with a reason.
- **Relevant skills:** baseline; `/accessibility-review`.
- **Documentation updates:** `docs/a11y-findings.md`, `ROADMAP.md`, `CHANGELOG.md`.
- *(Done in M3-T11 by the developer, 2026-11-29 and 2026-11-30: play-through of the three presets with mouse and keyboard, both themes, the restart keys, the records table, one NVDA pass. Findings in `docs/a11y-findings.md` (new: O6, O7, U3, U4; R1 partly tried, R2 and U2 heard, R3 and P2 confirmed) and proposed tasks in `docs/workflow/sessions/2026-11-29-M3-T11.md`. M3 waits for its re-review, then the tag `m3-complete`.)*

### M3-T12 The game region takes the focus on a click inside it

- **Objective:** `R` and `Shift+R` keep working after a click on something inside the game that cannot take the focus (review I4).
- **Description:** the restart handler is on `GameRegion` (M3-T08, WCAG 2.1.4). A click on text, the HUD or the finished board (a non-focusable `img`) moves the focus to `body`, outside the region, so the key stops working while the hint beside it says to press it.
- **Prerequisites:** M3-T08.
- **Implementation guidance:** give `GameRegion` `tabIndex={-1}` so a click inside it focuses the region and the listener stays scoped to it (no window listener, so 2.1.4 still holds); remove the focus outline for that element only (it is not a control); state the condition in `RestartHint` ("while the focus is in the game") if the wording stays short; update `docs/a11y-findings.md` O1 and the `README.md` sentence. Check with Chromium before and after: jsdom does not move the focus on a click.
- **Expected output:** `App.tsx`, `RestartHint.tsx`, an e2e check, docs.
- **Testing requirements:** an e2e test: finish a game, click the finished board, press `R`, a new game starts; a jsdom test that the region has `tabindex="-1"` and no `keydown` listener is on the window; the existing scoped-R tests still pass.
- **Acceptance criteria:** tests pass in CI; the manual check of M3-T11 includes this case.
- **Relevant skills:** baseline; `/accessibility-review`.
- **Documentation updates:** `ARCHITECTURE.md`, `docs/a11y-findings.md`, `README.md`.
- *(Needs Chromium to show the behavior, so it is done in its own conversation, ideally before M3-T11.)*

### M3-T13 Coverage threshold for `apps/web`

- **Objective:** a task that ships client logic without a test turns CI red, as it does for the engine (review I5).
- **Description:** one entry in the `thresholds` of `vitest.config.ts`.
- **Prerequisites:** M3-T08.
- **Implementation guidance:** the same numbers as the engine (95% statements, functions and lines; 90% branches), which sit 3 to 5 points under the real values (98.3% statements, 95.1% branches, 99.5% functions, 99.3% lines). `main.tsx` has no test and stays as it is.
- **Expected output:** `vitest.config.ts`, `DEVELOPMENT_GUIDE.md`, `ARCHITECTURE.md`.
- **Testing requirements:** set the entry too high first and see the run fail naming `apps/web`; set the real numbers and see it pass; take away the tests of the screens, the app shell and the statistics and see it fail again.
- **Acceptance criteria:** `pnpm test:coverage` passes with the entry and fails without those tests.
- **Relevant skills:** baseline.
- **Documentation updates:** as above.
- *(Done in the review conversation: red at 100% (98.27 / 95.09 / 99.46 / 99.33), green at 95/90/95/95, and 72.5% statements, 70.1% branches without the tests of the screens, the app shell and the statistics.)*

### M3-T14 End-to-end: a loss, a retry and the records after a reload

- **Objective:** the browser covers what only jsdom covers now (review M3).
- **Description:** more Playwright specs against the production build.
- **Prerequisites:** M3-T08.
- **Implementation guidance:** with the fixed seed of `e2e/support/seed.ts`: click a mine (from `planWin`'s board facts) and check the result screen and that the live region says the loss and no position; `Shift+R` and "Retry this board" give the same board (the same cell loses again) and leave the records table unchanged; after a win, "Your records" shows one game and one win, a reload keeps it, and junk in `minesweeper.stats` set through the page is ignored. Keep no retries.
- **Expected output:** `e2e/*.spec.ts`, helpers if needed.
- **Testing requirements:** the specs pass locally and in CI; each fails when the behavior it checks is broken (try one mutation).
- **Acceptance criteria:** CI green with the new specs.
- **Relevant skills:** baseline.
- **Documentation updates:** `DEVELOPMENT_GUIDE.md` (what the e2e specs cover), `ARCHITECTURE.md`, `CHANGELOG.md`.
- *(Done in M3-T14: `e2e/loss-retry-records.spec.ts` (eight specs) with the helpers `e2e/support/losingPlan.ts` (`planLoss`, `seedWithSafeCell`) and `losingPlan.spec.ts`. `planWin` has no mine facts, so the loss helper asks the generator; the first board has `SMOKE_SEED` and a later new board another seed, so a retry and a new board can be told apart. The product did not change. See `DECISIONS.md`, "End-to-end: a loss, a retry and the records (M3-T14)".)*
- *(Needs Chromium, so it is done in its own conversation.)*

### M3-T15 Announce every message of one command, in order

- **Objective:** a command with two events is heard in full (review M2).
- **Description:** the winning reveal sends `cellsRevealed` then `gameWon`, and a chord that reaches a mine sends `cellsRevealed` then `gameLost`. `PlayScreen` announces each, React renders once, and the region showed only the last.
- **Prerequisites:** M3-T08.
- **Implementation guidance:** the fix lives in `AnnouncerProvider` and nowhere else: the messages of one tick are joined with a space in order; a message identical to the one just before it in the tick is dropped (StrictMode runs the start-of-game announcement twice); the list is emptied in a layout effect after the commit, so nothing reaches the next tick. No timer and no queue: a queue could delay or pile up messages behind a fast typist, and a timer would add a source of flakiness to every test. The developer's rule was: fix it unless a document contradicts it or it costs something; no document does (`ARCHITECTURE.md` and `docs/a11y-findings.md` only said what each message is), and nothing is delayed, so it was fixed.
- **Expected output:** `src/a11y/Announcer.tsx`, tests, the e2e check of the win message, docs.
- **Testing requirements:** in `Announcer.test.tsx`, messages of one tick are one message in order, three messages keep their order, the next tick starts afresh, an identical neighbor is dropped but a repeat later is kept, a repeated message of a later tick is a new element, StrictMode behaves the same; in `App.a11y.test.tsx`, the winning reveal and a chord that opens a cell and then hits a mine, through the real app. Hand mutations: batch never cleared, no duplicate check, last message only, no separator.
- **Acceptance criteria:** tests fail on the old provider for the right reason and pass on the new one; each mutation fails a test; `e2e/smoke.spec.ts` no longer anchors the win message at its start.
- **Relevant skills:** baseline; `/accessibility-review`.
- **Documentation updates:** `ARCHITECTURE.md` ("One live region"), `docs/a11y-findings.md` (R2 and the screen reader table), `CHANGELOG.md`.
- *(Done in the review conversation. Known and accepted: the end-of-game message is longer now, which is for the screen reader pass of M3-T11 to judge. The e2e spec change was not run by the author (no Chromium); CI is the first run.)*
