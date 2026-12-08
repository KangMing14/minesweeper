# M4 Mode Framework and Ghost Race

**Goal:** pluggable game-mode rules, settled race rules, and a local race against a recorded ghost that exercises the whole race flow without a network.
**Depends on:** M2, M3. **Brief phase:** 4 (reframed from hot-seat multiplayer; see spec section 6).
**Baseline skills for every task:** `/test-driven-development`, `/verification-before-completion`. Run `/requesting-code-review` at milestone end. `/brainstorming` is used in M4-T03 if the race rules need rethinking.

## Conversation Handoff Package

1. **Project context.** Browser-based competitive Minesweeper in TypeScript, OOP, pnpm monorepo (`packages/engine`, `packages/protocol`, `apps/server`, `apps/web`). MVP: 1v1 race on an identical seeded board with a guaranteed shared safe opening, plus solo time-attack. Game-mode rules are a Strategy (`GameMode`) living in the engine. A ghost is a recorded `ReplayLog` played back as a stand-in opponent, which lets race rules be built and tested locally.
2. **Tasks:** M4-T01 to M4-T05, in order; then M4-T06 to M4-T09, which came from the milestone review (`docs/reviews/M4-review.md`). M4 is tagged `m4-complete` after M4-T06 is done. Then M4-T10 (when a race match ends, and whether a forfeit can overturn a finished win) and M4-T11 (the exploded-mine marker): decision records that the review proposed, run in their own conversations; they do not block the tag, but M4-T10 comes before M5-T04 and M4-T11 before M5-T01. M4-T11 ([ADR-018](../adr/ADR-018-exploded-mine-marker.md)) added M4-T12, the task that builds the marker; it does not block the tag either, and it comes before M5-T01.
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

Added after `docs/reviews/M4-review.md` (2026-12-06). Finding IDs (I1 to I3, M1 to M6) are the review's. All four tasks were done in the review conversation (Prompt F1, one pull request), because each is small, checkable in the sandbox and needs no decision that the developer has not made. Developer answers of 2026-12-06 to the review's two questions: **Q1** (when a race ends) as the reviewer recommended: the first win ends the match, the other run is scored as a DNF by its progress at that moment, and a forfeit applies only to a player whose game has not ended; **Q2** (the shape of the exploded-mine marker): the reviewer's choice. Neither is written as an ADR yet: that is M4-T10 and M4-T11 below, added as `Not started` the same day, and until they are done the answers live in the review file's status section.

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

### M4-T10 Record the end-of-match and forfeit rule (review I2)

- **Objective:** one written rule for when a race match ends, so that M5-T04, M5-T05 and M6-T03 implement the same thing and D-14's "final for both players" has a meaning (review I2).
- **Description:** ADR-010 decides who wins from two final results and when the layout may be released ("when the match result is final for both players"), but never says what ends a match. The developer decided on 2026-12-06 (answer to the review's Q1, as the reviewer recommended): **the first win ends the match**, and the other player's run is then a DNF scored by its progress at that moment (`decide` rule 3, "one won", applies; rule 2, "both won", is reached only by two wins that the server sees in the same tick); a match with no winner ends when both runs are over (a mine, a forfeit, or the limit of M2-T07); **a forfeit applies only to a player whose game has not ended**, so a finished win cannot be overturned by a late disconnect. The task writes this down; it is not a new decision.
- **Prerequisites:** M4-T03 (ADR-010), the review accepted.
- **Implementation guidance:** (1) New ADR, the next free number after ADR-016 (check the index; the plan calls it ADR-017), `docs/adr/ADR-017-race-end-and-forfeit.md`, Accepted, in the template of `DECISIONS.md`, `Settles: none` (it completes ADR-010; ADR-010 is append-only and is not edited). Its Context says what ADR-010 left open; its Decision gives the three rules above and says when "the match result is final for both players" is reached (at the end of the match as defined here, for both players at once); its Consequences cover: the layout, `exposedMines`, `GameLost.mineIndex` and the result record are released to both players when the match ends, which for a first win is while the loser's game is still in progress (so the loser's game is ended by the server at that moment and its view is final); the same-tick case and the server's order of arrival; a stuck game (M2-T07) is unfinished and scores by progress; and the match has no timeout of its own in M5 (a slow second player is cut off by the first win; a match with no winner and a player who never moves is M6/M9's concern, say so). Its Alternatives list "wait for both runs to end" (rejected: the winner waits, and the layout stays hidden from the winner) and "forfeit overrides a win" (rejected: a late disconnect could erase a win). (2) **The engine is not changed.** `ModeGames.score(game, true)` still returns a forfeit for a game that has ended, as the `GameMode` contract documents (`mode.ts`, `ARCHITECTURE.md`, "Game modes"); the rule is the match's: `Match` never passes `forfeited` for a player whose game has ended. Say so in the ADR. If the executing conversation thinks the engine should refuse the flag for an ended game instead, that changes a documented contract and its tests: stop and put it to the developer. (3) Correct the text that cited ADR-010 for this: `M5-first-networked-race.md` M5-T04 (state that the first win moves `PlayingState` to `FinishedState`, and the other player's game is ended and scored as a DNF) and M5-T05 (replace "once both are final (or one wins and the other is still playing, per ADR-010)" by the rule, and cite the new ADR); `M6-lifecycle-reconnection.md` M6-T03 (a forfeit is applied only to a player whose game has not ended; its existing test "a player who wins while the opponent is disconnected gets the win" stays, and a second test names a player who has won and then drops). (4) `DECISIONS.md`: the ADR index row (Accepted), a pointer in "Errata to accepted ADRs" (ADR-010 is silent on when a match ends; see the new ADR; the decision itself is unaffected), and, in the "Race rules and ADR-010 (M4-T03)" notes, the lines "For M5-T04" and "For M6-T03" gain the rule. `ARCHITECTURE.md`, "Match lifecycle" (the state diagram says `Playing --> Finished: win / DNF / forfeit`; add the first-win rule next to it).
- **Expected output:** `docs/adr/ADR-017-race-end-and-forfeit.md` (number as above), edits to the two milestone files, `DECISIONS.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `CHANGELOG.md`.
- **Testing requirements:** none (no code). `pnpm check:links`, `pnpm format:check` and `pnpm check:todos` pass; `grep` finds no remaining "per ADR-010" in the M5-T05 sentence about when a match ends.
- **Acceptance criteria:** the ADR is committed and `Accepted`; M5-T04, M5-T05 and M6-T03 say the same thing as the ADR; nothing in the ADR contradicts ADR-010 or `decide`'s four rules; `git diff` touches Markdown only.
- **Relevant skills:** baseline; `/architecture`.
- **Documentation updates:** as listed above.
- **Stop and ask if:** the rule seems to need an engine change, or the first-win rule conflicts with a decision you find in a file that this task did not list.

### M4-T11 Record the exploded-mine marker, tell M5-T01 and name the task that builds it (review I3)

- **Objective:** the mine that ended a game gets one agreed shape and an owner before M5-T01 freezes the protocol's view of a game (review I3; M3 review M4; `docs/a11y-findings.md`).
- **Description:** today the mine that ended a game is not marked on the board: the engine keeps the cell hidden, `GameView` has no field for it and `BoardRenderer.render(view)` is fixed to a view. The developer chose on 2026-12-06 (answer to the review's Q2, the reviewer's choice): **an optional field on `GameView`**, working name `explodedMine?: CellIndex`, present only when `status` is `'lost'`, and given out by the same rule as `exposedMines`: to the player's own finished solo game at once; in a race only when the match result is final for both players (M4-T10 defines when), and the server strips it before then, like `exposedMines` and `GameLost.mineIndex`. Reasons: `render(view)` keeps its fixed shape, and a mirrored client (`ViewMirror`, M5-T06) has one rendering path. The task writes this down and schedules the build; it does not build it.
- **Prerequisites:** M4-T10 (it defines "final for both players"), M3-T03.
- **Implementation guidance:** (1) New ADR, the next free number after M4-T10's (the plan calls it ADR-018), `docs/adr/ADR-018-exploded-mine-marker.md`, Accepted, `Settles: none`. Context: the gap, with the D-14 constraint from ADR-010 ("the exploded mine ... when the match result is final for both players"). Decision: the field, its presence rule (only after a loss; for a losing chord it is the mine that chord reached, which is `GameLost.mineIndex`), its release rule, and that the live-region wording still never names a position (`describeEvent` does not read it; the marker is visual and needs a shape or text cue besides color, WCAG 1.4.1, as the other glyphs have). Consequences: it adds a name to the public surface (`api-surface.txt` changes on purpose, by the building task), `exposedMines` stays as it is, M5-T05's leak test covers it as one more outbound field, the protocol schemas of M5-T01 include it in the view shape and the server strips it with `exposedMines`, `describeRace` and the result screens are unaffected, and a stored ghost is always a win, so its view never has the field (only a lost game does); `stripLayout` in `ghostRace.ts` needs no change, but its test says so. Alternatives: a renderer input (rejected: changes a fixed interface and gives a mirror two paths) and a flag on `GameResult` (rejected: a result exists only for a finished game and not for a view in a snapshot). (2) **Name the building task.** The review's recommendation: build it before M5-T01, as one small task that changes `buildGameView` and the engine's `GameView` (with its tests, the property tests and the API snapshot), `CanvasBoardRenderer` (draw the marker, with a shape cue), a test beside `stripLayout` in `ghostRace.ts`, and the a11y notes. If it is a new row, this task adds it (`M4-T12 Build the exploded-mine marker`, `Not started`) to `ROADMAP.md` and to this file in the usual format, and updates the task count wherever it is written, as Prompt A does; M5-T01's prerequisites then list it. (3) Edit `M5-first-networked-race.md`: M5-T01 (the view shape in `started` and in the resume snapshot carries the field, and the `delta` never does before the release), M5-T05 (the leak test lists `explodedMine`), M5-T06 (`ViewMirror` keeps it). Also `docs/a11y-findings.md` (the exploded mine row points to the ADR and to the building task) and `DECISIONS.md` (index row; the "Board renderer (M3-T03)" note on the exploded mine and the notes of M4-T03 point to the ADR).
- **Expected output:** `docs/adr/ADR-018-exploded-mine-marker.md` (number as above), edits to the M5 milestone file, `docs/a11y-findings.md`, `DECISIONS.md`, `ROADMAP.md`, `CHANGELOG.md`, and the row and section of the building task if it is new.
- **Testing requirements:** none (no code). `pnpm check:links`, `pnpm format:check` and `pnpm check:todos` pass.
- **Acceptance criteria:** the ADR is committed and `Accepted`; the building task exists in `ROADMAP.md` (or the ADR names an existing task that owns it) and is a prerequisite of M5-T01; M5-T01, M5-T05 and M5-T06 mention the field; nothing in the ADR contradicts ADR-010 or ADR-017; `git diff` touches Markdown only.
- **Relevant skills:** baseline; `/architecture`.
- **Documentation updates:** as listed above.
- **Stop and ask if:** the field name or its release rule seems to conflict with `GameView` as it is (`api-surface.txt`), or if building it needs a change to `BoardRenderer`'s fixed interface after all.


### M4-T12 Build the exploded-mine marker (ADR-018)

- **Objective:** the player can see which mine ended a lost game, and the shape of `GameView` that M5-T01 mirrors is final before the protocol is written.
- **Description:** build what [ADR-018](../adr/ADR-018-exploded-mine-marker.md) decided (added by M4-T11, review I3): an optional `explodedMine?: CellIndex` on `GameView`, present only when `status` is `'lost'`, equal to the `mineIndex` of the `gameLost` event that ended the game, always together with `exposedMines`, and drawn by the renderer with a shape cue. No decision is left in this task.
- **Prerequisites:** M4-T11 (ADR-018), M3-T03.
- **Implementation guidance:** (1) Engine: `Game` records the mine that ended the game (the value it already puts in `gameLost.mineIndex`, for a plain reveal and for a losing chord) and passes it to `buildGameView`; the field exists only for `'lost'`; `view()` stays deeply frozen; no `ReplayLog` version change (ADR-018). (2) Tests first: the field is absent in `'ready'`, `'playing'` and `'won'`; for a plain loss it is the clicked mine; for a losing chord it is the mine the chord reached, not a cell the player clicked; it is one of `exposedMines`; `replay(log).view()` equals the live view with the field; the property tests (`game.property.test.ts`) and the differential test (`game.differential.test.ts`) check it after every command; the determinism suite compares views in Node and Chromium, so its digest changes only because the view has a field, and that is read, not edited away. (3) API snapshot: `pnpm exec vitest run --project engine -u`, read the diff (one new member of `GameView`), explain it in the pull request. (4) Renderer: `cellVisuals.ts` gets a visual code for the exploded mine and `CanvasBoardRenderer` draws it with a shape or text cue besides color (WCAG 1.4.1, 1.4.11), using existing tokens; the new colors join `glyphContrast.test.ts`; a view without `explodedMine` is drawn as before, so a race that withholds it draws nothing early. Look at `/frontend-design` for the drawing. (5) `ghostRace.ts`: a test beside `stripLayout` that a stored ghost's final view has no `explodedMine` (the store keeps only wins) and that `stripLayout` leaves such a view alone; no change to `stripLayout` itself. (6) The live region is not changed: `describeEvent` does not read the field, and a test says a loss still names no cell. (7) Notes: `docs/a11y-findings.md` (close the missing-marker item, add whatever the drawing needs to be checked), `DECISIONS.md`, `ARCHITECTURE.md` ("Game state, views and events", the D-14 caveat, "Rendering", the canonical-names note: `GameView` gained a member, no new name).
- **Expected output:** changes to `packages/engine/src/game.ts`, `view.ts` and their tests, `__snapshots__/api-surface.txt`; `apps/web/src/render/cellVisuals.ts`, `CanvasBoardRenderer.ts`, `glyphContrast.test.ts` and their tests; one test file beside `ghostRace.ts`; the docs above.
- **Testing requirements:** the new tests fail first for the right reason (the field is missing); every existing test passes; `pnpm test:coverage` thresholds hold; the fake-canvas test shows that the marker is drawn in the right cell with its cue, and not drawn when the view has no `explodedMine`. The developer looks at a lost board in a real browser, both themes (the sandbox has no browser).
- **Acceptance criteria:** CI green; `GameView` has the field exactly as ADR-018 says; the loss on the result screen marks the mine that was hit; `describeEvent` and the live-region text are unchanged; the API-surface diff is one member.
- **Relevant skills:** baseline; `/frontend-design`.
- **Documentation updates:** as listed in the guidance, `ROADMAP.md`, `CHANGELOG.md`.
- **Stop and ask if:** the marker seems to need a change to `BoardRenderer`'s fixed interface after all, or the field name or its release rule conflicts with `GameView` as it is in `api-surface.txt`.
