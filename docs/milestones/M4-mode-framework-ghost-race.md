# M4 Mode Framework and Ghost Race

**Goal:** pluggable game-mode rules, settled race rules, and a local race against a recorded ghost that exercises the whole race flow without a network.
**Depends on:** M2, M3. **Brief phase:** 4 (reframed from hot-seat multiplayer; see spec section 6).
**Baseline skills for every task:** `/test-driven-development`, `/verification-before-completion`. Run `/requesting-code-review` at milestone end. `/brainstorming` is used in M4-T03 if the race rules need rethinking.

## Conversation Handoff Package

1. **Project context.** Browser-based competitive Minesweeper in TypeScript, OOP, pnpm monorepo (`packages/engine`, `packages/protocol`, `apps/server`, `apps/web`). MVP: 1v1 race on an identical seeded board with a guaranteed shared safe opening, plus solo time-attack. Game-mode rules are a Strategy (`GameMode`) living in the engine. A ghost is a recorded `ReplayLog` played back as a stand-in opponent, which lets race rules be built and tested locally.
2. **Tasks:** M4-T01 to M4-T05, in order; then M4-T06 to M4-T09, which came from the milestone review (`docs/reviews/M4-review.md`). M4 is tagged `m4-complete` after M4-T06 is done. The review also proposed M4-T10 (when a race match ends, and whether a forfeit can overturn a finished win) and M4-T11 (the exploded-mine marker); both are decisions for the developer, not tasks of this list yet.
3. **Prerequisites and baseline:** tag `m3-complete`. Copy the actual exported signatures of `createGame`, `Game`, `GameResult`, `ReplayLog`, `replay`, `PRESETS`, and the web `GameSession`, `LocalSession` before starting.
4. **Locked decisions:** ADR-001..009; mode rules are pure and live in `packages/engine/src/modes`; ties and DNFs are resolved deterministically (Review Focus #3); open items D-01 (ranked race preset), D-02 (mine-hit rule) and D-03 (match format, single round for now) are settled in M4-T03 as ADR-010.
5. **Deliverables:** `GameMode`, `ModeRegistry`, `TimeAttackMode`, `RaceMode`, `GhostPlayer`, ghost race UI, ADR-010.
6. **Acceptance:** a player can race their own previous run on the same seed and see a correct winner; rule edge cases (ties, both DNF) are covered by tests; ADR-010 committed.
7. **Skills:** baseline; `/architecture` for ADR-010; `/frontend-design` for the race screen.
8. **Documents:** spec sections 2.2, 3 and 4.5. Update: `ARCHITECTURE.md` (modes), `DECISIONS.md` (ADR-010, D-01, D-02, D-03), `ROADMAP.md`, `CHANGELOG.md`.

**Types fixed for this milestone:**
- `type ModeId = 'race' | 'time-attack'`.
- `type PlayerResult = { outcome: 'won' | 'lost' | 'forfeit'; timeMs: number | null; safeCellsRevealed: number; threeBV: number }`.
- `type MatchOutcome = { winnerIndex: 0 | 1 | null; reason: 'faster' | 'opponent-dnf' | 'progress' | 'tie' | 'forfeit' }`.
- `interface GameMode { readonly id: ModeId; readonly displayName: string; boardConfig(): BoardConfig; createGame(seed: number): Game; playerResult(game: Game, forfeited?: boolean): PlayerResult; decide(results: readonly PlayerResult[]): MatchOutcome }`.

---

### M4-T01 `GameMode` interface and registry

- **Objective:** a Strategy slot for rules so future modes do not touch existing code.
- **Description:** define the interface, types and `ModeRegistry` in the engine.
- **Prerequisites:** M3.
- **Implementation guidance:** put the types above in `packages/engine/src/modes/`. `ModeRegistry.register(mode: GameMode): void`, `get(id: ModeId): GameMode` (throws on unknown id), `list(): readonly GameMode[]`. Registration of built-in modes happens in one `defaultModes()` function, not through global side effects. `playerResult` maps a finished or abandoned `Game` to a `PlayerResult`; an unfinished game that is not forfeited yields `outcome: 'lost'` with `timeMs: null`.
- **Expected output:** `modes/mode.ts`, `modes/registry.ts`, exports from `index.ts`, tests with a stub mode.
- **Testing requirements:** register, get, duplicate registration rejected, unknown id throws; stub mode round-trips through the registry; API-surface snapshot updated deliberately.
- **Acceptance criteria:** tests pass; no global mutable state.
- **Relevant skills:** baseline.
- **Documentation updates:** TSDoc; `ARCHITECTURE.md` (Strategy usage for modes).

### M4-T02 `TimeAttackMode`

- **Objective:** the solo mode's rules.
- **Description:** implement `TimeAttackMode` with preset-based board config.
- **Prerequisites:** M4-T01.
- **Implementation guidance:** `new TimeAttackMode(preset: 'beginner' | 'intermediate' | 'expert')`; `id` is `'time-attack'`; `decide` with one result returns `winnerIndex: 0` if won else `null` with reason `'faster'` or `'opponent-dnf'` as appropriate (document the convention for solo runs). Clock start for solo play is the start signal; record this in ADR-010 along with the race rules, so solo and race share one definition. **3BV of an unfinished game (decided 2026-12-02, `DECISIONS.md`, "Game modes (M4-T01)"):** `createGame(seed)` of a mode wraps `SeededBoardGenerator` in a `BoardGenerator` that changes nothing and records the 3BV of the game it builds, in a `WeakMap` owned by the mode instance; `playerResult` uses `result()` for a finished game and the record otherwise, and throws a `RangeError` for an unfinished game the mode did not create. Write that as one internal helper (not exported from `index.ts`) that `TimeAttackMode` and `RaceMode` share, with its own tests, and register the mode in `defaultModes()` (replacing its `TODO(M4-T02)`). **Decided 2026-12-03 (option A, `DECISIONS.md`, "Time attack mode (M4-T02)"):** `ModeId` has one `'time-attack'` slot and the registry refuses duplicates, so `defaultModes()` registers one `TimeAttackMode` (beginner, the default of `preset`) and the web menu builds the three difficulties itself with `new TimeAttackMode(id)` (`PresetInfo.mode`); it does not look the mode up in the registry. `decide`: a win is `{ 0, 'faster' }`, a loss or a did-not-finish `{ null, 'opponent-dnf' }`, a forfeit `{ null, 'forfeit' }`; any other number of results throws.
- **Expected output:** `modes/time-attack.ts`, `modes/mode-games.ts`, tests, and the web menu holding one `TimeAttackMode` per difficulty (`PresetInfo.mode`). The registry has the one `'time-attack'` slot (beginner) and the menu does not look anything up in it (developer decision of 2026-12-03, option A).
- **Testing requirements:** win and loss results; unfinished game gives DNF; the solo flow from M3 still works with each difficulty's mode in `PRESET_LIST` (names, order, boards and accessible names unchanged).
- **Acceptance criteria:** M3 e2e smoke test still passes.
- **Relevant skills:** baseline.
- **Documentation updates:** TSDoc; `ARCHITECTURE.md`.

### M4-T03 `RaceMode` and tie-break rules (ADR-010)

- **Objective:** a deterministic definition of who wins a race.
- **Description:** implement `RaceMode`, settle D-01, D-02, D-03 and D-14 and record ADR-010.
- **Prerequisites:** M4-T02.
- **Implementation guidance:** working rules from the spec: both players get the same seed and opening; a mine hit ends that player's run (DNF). `decide(results)` for exactly two results: (1) one won and the other did not: winner, reason `'opponent-dnf'`; (2) both won: lower `timeMs` wins, reason `'faster'`; equal `timeMs`: `winnerIndex: null`, reason `'tie'` (a draw); (3) both DNF: more `safeCellsRevealed` wins, reason `'progress'`; equal progress: draw; (4) a forfeit loses to any non-forfeit, reason `'forfeit'`; both forfeit: draw. If playtesting suggests a time penalty instead of DNF, run `/brainstorming` first and revise ADR-010 before coding. Choose the ranked race preset (working assumption: `intermediate`) and list it in the ADR. D-14: both players race the same board, so state in the ADR when mine positions may be released (working assumption: only when the match result is final for both players, and never in a `delta`, even after a DNF). The engine has two mine-position outputs, `exposedMines` and the `mineIndex` of `gameLost` (after a losing chord it names a mine the player did not click); the ADR states what a race DNF frame carries (working assumption: a DNF notice with no mine index) and whether any later ADR should change the engine event instead. The exploded mine (the mine that ended a game) is not marked on the board today, because `GameView` has no field for it and `BoardRenderer.render(view)` is fixed to a view (M3 review, M4; `docs/a11y-findings.md`); marking it needs a new field or a new renderer input, and in a race it is a D-14 question, so the ADR says when a race player may see it (working assumption: with the other mine positions, when the match result is final for both players) and a later task makes the change. Race `boardConfig()` is fixed per match preset. **Decided 2026-12-04 (`DECISIONS.md`, "Race rules and ADR-010 (M4-T03)"):** `new RaceMode(preset = 'intermediate')`; the registry's one `'race'` slot holds the intermediate (ranked) instance, and other difficulties are built with `new RaceMode(preset)`, as for `TimeAttackMode`. D-03 (one round) is settled in ADR-010 as well. Build `createGame` and `playerResult` on the internal `ModeGames` helper (`modes/mode-games.ts`, M4-T02) and replace `TODO(M4-T03)` in `defaultModes()`; `'race'` is one slot, so there is no per-difficulty instance. ADR-010 also records the clock rule that M4-T02 kept: solo and race clocks both start at the start signal, so `timeMs` includes the time before the first click.
- **Expected output:** `modes/race.ts`, `docs/adr/ADR-010-race-rules.md`, tests.
- **Testing requirements:** table-driven tests for every `decide` branch including equal times, equal progress, both DNF, forfeit combinations, and result order symmetry (swapping players swaps the winner) (Review Focus #3); determinism: same inputs always same outcome.
- **Acceptance criteria:** ADR-010 committed with D-01, D-02, D-03, D-14 decided; tests pass.
- **Relevant skills:** baseline; `/architecture`; `/brainstorming` (only if rules change).
- **Documentation updates:** `DECISIONS.md`, `PROJECT_OVERVIEW.md` (race rules in plain language), TSDoc.

### M4-T04 Ghost recorder and player

- **Objective:** replay a recorded run as a live opponent.
- **Description:** `GhostPlayer` over a `ReplayLog`, plus keeping the best run per preset (the fastest win; a loss is never kept). The task first said "the last run"; its own guidance and M4-T05 said best, and the code keeps the best (`DECISIONS.md`, "Ghost recorder and player (M4-T04)").
- **Prerequisites:** M4-T03, M2-T04.
- **Implementation guidance:** `new GhostPlayer(log: ReplayLog)`. `advanceTo(tMs: number): GameView` applies all commands with `t <= tMs`, never moves backward (calling with a smaller `tMs` returns the current view unchanged), and is cheap per call (incremental, not replaying from scratch). A ghost's game comes from `replay`, not from a mode, so it has no recorded 3BV: it reports `progress()` and a finished `result()`, and if scoring an unfinished ghost needs a 3BV, ask the developer for a `Game` member (`DECISIONS.md`, "Game modes (M4-T01)"). Also expose `progress(): number` (safe cells revealed) and `result(): GameResult | undefined`. In `apps/web`, store the best run's `ReplayLog` per preset using the `StatsStore` pattern (versioned JSON, try/catch, size cap).
- **Expected output:** `engine/src/modes/ghost.ts`, `apps/web/src/ghost/GhostStore.ts`, tests.
- **Testing requirements:** advancing in small steps and one big step reach the same final view; non-monotonic calls do not rewind; a ghost of a loss ends in `GameLost` at the logged time; empty log yields an idle ghost; oversize or corrupt stored data is discarded.
- **Acceptance criteria:** tests pass.
- **Relevant skills:** baseline.
- **Documentation updates:** TSDoc; `ARCHITECTURE.md` (ghosts and replay reuse).

### M4-T05 Ghost race UI

- **Objective:** a playable local race that proves the race flow end to end.
- **Description:** a race screen where you play your seed against your previous run.
- **Prerequisites:** M4-T04.
- **Implementation guidance:** menu option "Race your ghost" (the three difficulties of the menu already hold a `TimeAttackMode` each since M4-T02, `PresetInfo.mode`) uses `new RaceMode(preset)` for the chosen difficulty (not the registry's instance, which is intermediate), the same seed as the stored ghost, and a 3-2-1 countdown (a client-side placeholder; the server countdown arrives in M6-T04). Show the ghost's progress as a bar and a small read-only mini board; on finish call `RaceMode.decide` and show a result screen with reason text written with `/ux-copy`. Save a new best run as the ghost after a win. **From M4-T04 (`DECISIONS.md`, "Ghost recorder and player (M4-T04)"):** `createGhostStore()` and `store.offer(preset, session.replayLog())` / `store.best(preset)` exist in `src/ghost/` and nothing uses them yet, so this task wires them; `new GhostPlayer(log)` plays a stored log with `advanceTo(tMs)`; advance the ghost to its end before `decide`; build the ghost's `PlayerResult` from `ghost.result()`; and do not draw `exposedMines` of the ghost's finished view on the mini board while the player is still playing.
- **Expected output:** `src/screens/GhostRaceScreen.tsx`, components, tests, an extension of the Playwright smoke test.
- **Testing requirements:** component tests with a fake clock for win, loss, tie; the e2e test races a seeded ghost and wins; mini board never shows information the ghost has not yet revealed.
- **Acceptance criteria:** CI green; tag `m4-complete` after milestone review.
- **Relevant skills:** baseline; `/frontend-design`; `/ux-copy`; `/requesting-code-review`.
- **Documentation updates:** `README.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `CHANGELOG.md`.

---

Added after `docs/reviews/M4-review.md` (2026-12-06). Finding IDs (I1 to I3, M1 to M6) are the review's. All four tasks were done in the review conversation (Prompt F1, one pull request), because each is small, checkable in the sandbox and needs no decision that the developer has not made. Developer answers of 2026-12-06 to the review's two questions: **Q1** (when a race ends) as the reviewer recommended: the first win ends the match, the other run is scored as a DNF by its progress at that moment, and a forfeit applies only to a player whose game has not ended; **Q2** (the shape of the exploded-mine marker): the reviewer's choice. Neither is written as an ADR or a task yet (M4-T10 and M4-T11 in the review).

### M4-T06 M4 close-out: tracker cells, session log, README status, CHANGELOG, review on record

- **Objective:** `main` carries the M4 close-out, so the tag can sit on a tree that tells the truth (review I1).
- **Description:** documentation only, as `d8c91eb` was for M1, `9ee9955` for M2 and M3-T09 for M3.
- **Prerequisites:** M4-T05 merged.
- **Implementation guidance:** commit the `ROADMAP.md` cells of M4-T05 and the session log `docs/workflow/sessions/2026-12-06-M4-T05.md` as they are in the snapshot; add `docs/reviews/M4-review.md` with a status note; replace the README status paragraph; add the four follow-up rows and change the task count everywhere it is written (97 to 101); CHANGELOG entries; one session log for the batch.
- **Expected output:** changed docs only.
- **Testing requirements:** none (no code). `pnpm check:links` and `pnpm format:check` pass.
- **Acceptance criteria:** the M4-T01 to M4-T05 rows have PR, commit and date that match `GIT_STATE.txt`; the review is committed; `grep` finds no "97 tasks" outside historical entries.
- **Relevant skills:** baseline.
- **Documentation updates:** `ROADMAP.md`, `CHANGELOG.md`, `README.md`, `CLAUDE.md`, `PROJECT_OVERVIEW.md`, `DEVELOPMENT_GUIDE.md`, `docs/workflow/HOW_TO_USE.md`.
- *(Done in the review conversation. After the merge, fill the PR, commit and date cells of M4-T06 to M4-T09, then tag `m4-complete`.)*

### M4-T07 Fix milestone-file drift

- **Objective:** the headline sentences of the milestone files say what the decisions made (review M1, M2).
- **Description:** wording in two milestone files only; no code, no new decision.
- **Prerequisites:** M4-T05.
- **Implementation guidance:** in this file, M4-T02's "Expected output" and "Testing requirements" (the menu builds one `TimeAttackMode` per difficulty and does not look it up in the registry, decision of 2026-12-03) and M4-T04's description (the store keeps the best run, not the last). In `M5-first-networked-race.md`, the acceptance sentence that says no mine information is sent "before game over" (D-14: before the match result is final for both players, ADR-010), and a note in M5-T01 that the `result` frame is where `threeBV` of both players travels and that the `delta` schema gets no looser than that. Leave the rest of the M5-T05 text about when a match ends to M4-T10: ADR-010 does not say it yet.
- **Expected output:** edited milestone files.
- **Testing requirements:** none (no code). `pnpm check:links`, `pnpm format:check` pass.
- **Acceptance criteria:** none of the statements of the review's M1 and M2 survives; `git diff` touches Markdown only.
- **Relevant skills:** baseline.
- **Documentation updates:** the two milestone files.
- *(Done in the review conversation.)*

### M4-T08 Test the second-report guard in `App`

- **Objective:** the guard that stops a second report of one race from offering the run twice is pinned by a test (review M3).
- **Description:** one test file; no product change.
- **Prerequisites:** M4-T05.
- **Implementation guidance:** `App.tsx` drops a report of a race when the store is no longer on the `race` screen (`if (appStore?.getState().screen !== 'race') return;`). `GhostRaceScreen` reports once, so no test reaches it. Render `App` with a stub race screen that hands its `onFinish` to the test, report one winning race twice, and check that the ghost store was offered the run once and that the result shows the first report. The guard already exists, so the test is green at first: prove it with a mutation (remove the guard; the test must fail), then restore.
- **Expected output:** `apps/web/src/App.raceReport.test.tsx`.
- **Testing requirements:** plain and StrictMode; the mutation above.
- **Acceptance criteria:** the branch at `App.tsx:151` is covered; with the guard removed the test fails on the number of `offer` calls.
- **Relevant skills:** baseline.
- **Documentation updates:** `ARCHITECTURE.md` (the "Ghost race" tests paragraph and the note that the guard was untested).
- *(Done in the review conversation.)*

### M4-T09 Safe-cell count from the preset in the race result

- **Objective:** one definition of "safe cells" in the race result code (review M4).
- **Description:** `raceCopy.ts` and `RaceResultScreen.tsx` each compute the total as `width * height - (minesRemaining + flagCount)` from the final view, which works only because `minesRemaining` is the mine count minus the flags. Use the engine's `safeCellCount` on the preset's config instead.
- **Prerequisites:** M4-T05.
- **Implementation guidance:** test first: a final view whose `minesRemaining` and `flagCount` do not add up to the mine count (a bare test view) must still give the preset's total in the sentence and in the table. Then change the two files. No change to behavior for a real view.
- **Expected output:** two small edits and tests.
- **Testing requirements:** the new tests fail first for the right reason (the total came from the view); all existing race tests pass; `pnpm test:coverage` thresholds hold.
- **Acceptance criteria:** neither file mentions `minesRemaining` or `flagCount`; `e2e/ghost-race.spec.ts` reads the same table (not run in the sandbox: CI is its check).
- **Relevant skills:** baseline.
- **Documentation updates:** none beyond `CHANGELOG.md`.
- *(Done in the review conversation.)*

