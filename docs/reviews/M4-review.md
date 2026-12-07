# M4 Mode Framework and Ghost Race: milestone review

- Date: 2026-12-06
- Scope: snapshot `minesweeper-20261206-0949-gitstate.zip` (whole repository plus `GIT_STATE.txt`, generated 2026-12-06T02:49:37Z). `HEAD` and `origin/main` are both `7053873` (PR #48, M4-T05). The working tree has two uncommitted changes: `ROADMAP.md` and `docs/workflow/sessions/2026-12-06-M4-T05.md`. The uploaded `ARCHITECTURE.md`, `DECISIONS.md` and `ROADMAP.md` are byte-identical to the snapshot's; the uploaded milestone file is `docs/milestones/M4-mode-framework-ghost-race.md`.
- Reviewer: Claude, in a new conversation that wrote none of the M4 work, using the `/requesting-code-review` checklist. No subagent tool was available, so I reviewed in passes: (1) acceptance criteria per task, (2) package boundaries, canonical names, TODOs and TSDoc, (3) a clean-install run of every check this sandbox can run, (4) a read of the engine's `modes/` code, ADR-010, the web ghost store, the race screens, the store and `App`, (5) the tests against the Review Focus cases, (6) consistency of code against `ARCHITECTURE.md`, `DECISIONS.md`, `README.md`, `PROJECT_OVERVIEW.md` and the milestone files of M4 and M5. Read-only: nothing in the repository was changed. Everything ran in a scratch copy.
- Verdict: **no blocking finding. The code is sound, the rules are pinned by tests, and CI is green on the merge commit. Do not tag `7053873` itself**: the close-out is not in git (I1). Two decisions that M5 depends on are not made yet and should be settled before M5-T01 and M5-T04 (I2 and I3). Land the docs-only close-out, then tag its squash commit `m4-complete`, as M1 to M3 did.

## Status after the review was accepted (2026-12-06)

The developer accepted the review and decided: apply M4-T06, M4-T07, M4-T08 and M4-T09 in the review conversation (Prompt F1, one pull request). The review's two questions were answered as follows.

- **Q1, when a race ends (I2): as the reviewer recommended.** The first win ends the match; the other player's run is a DNF scored by its progress at that moment; a forfeit applies only to a player whose game has not ended (so a finished win cannot be overturned by a late disconnect). This is a decision of the developer, **not yet an ADR and not yet in the M5 text**: M4-T10 would write it as a new ADR and correct M5-T04 and M5-T05, and it is not a row in `ROADMAP.md`. Until then ADR-010 stays silent on it.
- **Q2, the shape of the exploded-mine marker (I3): the reviewer's choice.** An optional field on `GameView` (working name `explodedMine`), present only when the game has ended and given out by the same rule as `exposedMines` (to the player's own finished solo game at once; in a race only when the match result is final for both players). It is chosen over a new renderer input because `BoardRenderer.render(view)` stays as fixed in M3-T03 and a mirrored client (`ViewMirror`, M5-T06) keeps one rendering path. It changes the engine's public surface (`api-surface.txt`) and must be known to M5-T01 before the protocol schemas are written. **Not yet an ADR, a task or a change**: M4-T11 would record it and say where it is built.
- **Done in this conversation:** M4-T06 (I1), M4-T07 (M1, M2), M4-T08 (M3), M4-T09 (M4). Left as they are: M5 (the duplicated play-screen code, for M10-T06 or its own conversation) and M6 (nothing to do). M4-T10 and M4-T11 were not rows when this was written; the developer added them as `Not started` the same day (task count 103), to be run in their own conversations.
- The M5 milestone text about when a match ends (M5-T05, "or one wins and the other is still playing, per ADR-010") was **not** changed by M4-T07: ADR-010 does not say it, and M4-T10 owns that correction.

## 1. Evidence: the checks I ran

Clean install in a scratch copy: Node 24.23.0 (from the npm registry; the sandbox's own Node is 22), pnpm 12.15.0, `pnpm install --frozen-lockfile --ignore-scripts`.

| Command | Result |
|---|---|
| `pnpm typecheck` | exit 0 (includes the test projects, tooling and `e2e/`) |
| `pnpm lint` | exit 0, no output, so no warnings either |
| `pnpm format:check` | all files formatted |
| `pnpm check:todos`, `pnpm check:links` | both `ok` |
| `pnpm test:lint-fixtures` / `pnpm test:scripts` | 78 / 15 pass, 0 fail |
| `pnpm docs:api` | exit 0, no warning |
| `pnpm audit:prod` | no known vulnerabilities |
| `pnpm test:coverage` | 73 files, **1,541 tests passed** (the number the M4-T05 notes give), all thresholds met. All files 98.79% statements, 96.47% branches, 99.37% functions, 99.58% lines. `engine/src/modes` 99.07% statements, 98.82% branches, 100% functions and lines. `ghost.ts`, `ghostRace.ts` and `ghostData.ts` are at 100% in every column |
| `pnpm --filter @minesweeper/web build` | OK, JS 277.09 kB (86.07 kB gzip), CSS 16.91 kB |
| `pnpm test:browser`, `pnpm compare:fuzz-digests`, `pnpm test:e2e` | **Not run.** No Chromium here (the same limit as the M2 and M3 reviews). The evidence is CI: run 47598420674 for #48 on `main`, `completed success`, 2m1s, and the four earlier M4 merges are `success` too (47467312861, 47300112124, 47066657628, 46808951065). I read the job conclusions, not the logs |

Mechanical checks:

- **Package boundaries.** Nothing in `apps/web` or `e2e/` imports `@minesweeper/protocol` or `apps/server`. In `apps/web/src` only `LocalSession.ts` calls `createGame`; no screen, component or store calls `createGame`, `new Game(` or `replay(`. The ghost screens use `GhostPlayer`, which wraps a game and exposes views, so "no UI code creates or drives a `Game`" still holds as the M3-T02 convention reads it. The engine's `modes/` files use no `Math.random`, `Date`, `performance`, `window`, `document`, `process` or `node:` import (grep, and lint agrees). Pass.
- **Canonical names.** The table in `ARCHITECTURE.md` and the code agree: `GameMode`, `ModeId`, `PlayerResult`, `MatchOutcome`, `ModeRegistry`, `defaultModes`, `TimeAttackMode`, `RaceMode` and `GhostPlayer` exist with the names and shapes given, and the fixed types of the milestone handoff are exactly as written. The snapshot `api-surface.txt` has 20 values, `index.ts` exports 21 types, and 20 + 21 = 41, the number in "Public API of the engine" and in the table; the list of names in the prose matches the snapshot. `ModeGames` is internal and not exported. The non-canonical web names (`GhostStore`, `GhostRaceScreen`, `RaceResultScreen`, `Readout`, `describeRace`, `RaceDraft`, `FinishedRace`, `raceModeOf`) are listed as non-canonical in `ARCHITECTURE.md`. Pass.
- **TODOs.** None left in code, config or scripts that lack a task ID; in fact none at all. The two `TODO(M4-T02)` and `TODO(M4-T03)` markers in `defaultModes()` were replaced as the milestone said. `check:todos` agrees. Pass.
- **TSDoc.** Lint enforces TSDoc and `@example` on every engine export (error level) and passes. I scanned the new `apps/web` files (`ghost/*`, `GhostRaceScreen`, `RaceResultScreen`, `raceCopy`, `Readout`, `presets`, `appStore`, `screenFlow`): every exported declaration has a doc comment, and the pure helpers carry examples. `docs:api` has no warning. Pass.
- **Mine data (rule 8, D-14).** `RaceMode` and `ModeGames` only score games; `ModeGames` hands the 3BV to the mode and to nothing else. The live-region wording is built from `describeEvent`, which never reads `GameLost.mineIndex`, and the race screen subscribes to the same events. `stripLayout` removes `exposedMines` from the ghost's finished view before the mini board, and `ghostRace.test.ts` and `GhostRaceScreen.test.tsx` pin it. The stored ghost logs hold commands only. The result screen shows mines only if the player's own game ended. Nothing in M4 can leak a position in a networked race; the networked leak test is M5-T05's. Pass.
- **Dates, PRs and SHAs.** The five M4 rows of the working-tree `ROADMAP.md` match `GIT_STATE.txt` (#44 `f005e18` 2026-12-02, #45 `09f661f` 12-03, #46 `f935e2a` 12-04, #47 `6024b86` 12-05, #48 `7053873` 12-06). History is linear (0 merge commits), branch protection unchanged (`ci` required, linear history, `enforce_admins`).
- **Test counts quoted in `ARCHITECTURE.md`** match the run: `race.test.ts` 52, `time-attack.test.ts` 24, `mode-games.test.ts` 12, `ghost.test.ts` 21, `registry.test.ts` 15 (13 + 2), `GhostRaceScreen.test.tsx` 20, `RaceResultScreen.test.tsx` 7, `MenuScreen.ghost.test.tsx` 6, `raceCopy.test.ts` 8, `appStore.race.test.ts` 6, `ghostRace.test.ts` 10, `App.ghost.test.tsx` 20, and the store contract 10 checks on two stores = 20.

## 2. M4 acceptance criteria

| Criterion | Verdict | Evidence |
|---|---|---|
| A player can race their own previous run on the same seed and see a correct winner (handoff item 6) | **Met** | The seed and board come from the stored ghost's log; `GhostRaceScreen.test.tsx` covers a win, a tie, a loss on time, a mine, the ghost first and a stuck game; `e2e/ghost-race.spec.ts` beats a seeded ghost in Chromium (CI green) |
| Rule edge cases (ties, both DNF) are covered by tests | **Met** | `race.test.ts`: 17 `decide` cases, each run in both player orders (so swap symmetry is checked for every case), plus validation, determinism and a three-game race through the mode |
| ADR-010 committed with D-01, D-02, D-03 and D-14 decided | **Met** | `docs/adr/ADR-010-race-rules.md`, `Accepted`; the index and the D rows in `DECISIONS.md` say `Settled by ADR-010`. A gap inside it is I2 |
| M4-T01: register, get, duplicate rejected, unknown id throws, stub round trip, API snapshot updated on purpose, no global state | **Met** | `registry.test.ts`; each registry owns its `Map`; `defaultModes()` builds new objects each call |
| M4-T02: win and loss results, unfinished game gives DNF, M3 e2e still passes | **Met** | `time-attack.test.ts`, `mode-games.test.ts`; the M3 specs are part of the green CI runs |
| M4-T02 expected output: "the menu uses `ModeRegistry`" | **Not met as written, by decision** | The developer chose option A on 2026-12-03: the menu builds one `TimeAttackMode` per difficulty (`PresetInfo.mode`) and does not look it up. Recorded in `DECISIONS.md` and `ARCHITECTURE.md`. The milestone file's own bullets still say otherwise (M1) |
| M4-T03: table-driven tests of every `decide` branch, symmetry, determinism (Review Focus #3) | **Met** | See above. Review Focus #3 for equal times, double DNF and double forfeit is pinned; the M6-T05 part (same server millisecond) belongs to M6 |
| M4-T04: small and large steps agree, no rewind, a loss ends at the logged time, empty log is idle, bad stored data discarded | **Met** | `ghost.test.ts` (including two 300-case fast-check properties) and the store tests (contract on both stores, corrupt, oversize, wrong version, a bad entry dropped alone) |
| M4-T05: component tests with a fake clock; e2e races a seeded ghost and wins; the mini board never shows what the ghost has not revealed | **Met** | `GhostRaceScreen.test.tsx`, `ghost-race.spec.ts` (three specs), `stripLayout` tests |
| CI green; tag `m4-complete` after review | CI **met**, tag pending | This review, then I1 |

Review Focus cases that M4 touches: #3 (ties and DNFs) is pinned, and the "win at `t = 0` on a board the opening clears" tie of the M2-T03 notes is a table row. #1, #2 and #4 are unchanged from M1 to M3 (the ghost applies only logged commands, and refuses a log that the game would not accept). #5 belongs to M6.

## 3. Findings

### Blocking

None.

### Important

**I1. The M4 close-out is not in git and there is no `m4-complete` tag.**

- **What.** `GIT_STATE.txt` lists ` M ROADMAP.md` and ` M docs/workflow/sessions/2026-12-06-M4-T05.md`. The working-tree `ROADMAP.md` shows M4-T05 `Done` with `#48`, `7053873`, 2026-12-06, which can only exist after the merge, so `main` does not have that row (an inference: the snapshot has no `.git`, so I cannot show the diff). The latest tag is `m3-complete`. `README.md` says M4 "waits for its review". This is the same state as M3's I1.
- **Fix.** Task M4-T06 below: a `[chore]` close-out PR (`docs: close out M4 [chore]`, branch `chore/m4-closeout`) that commits the tracker cells and the session log, puts this review on record (`CHANGELOG.md`, `README.md` status), then tag its squash commit. The tag is your step.

**I2. ADR-010 never says when a race ends, and two other documents lean on that.**

- **What.** The ADR decides who wins from two final results and says "a run that is still unfinished when the match ends is a DNF". It says the layout is released "only when the match result is final for both players". But it does not say what ends a match: the first win, both runs over, or a timeout. `M5-first-networked-race.md` (M5-T05) says the server sends `result` "once both are final (or one wins and the other is still playing, per ADR-010)". ADR-010 does not say that. The choice matters:
  - If the first win ends the match at once, rule 2 ("both won, the lower time wins") can only be reached when both finish in the same server tick, and the slower player's progress is cut off at that moment.
  - If the match waits for both runs, a winner waits for a slower player, and the layout stays hidden from the winner for that time, which M5-T05's leak test would have to encode.
  - It also decides whether a player who has already won and then loses the connection can be forfeited. `ModeGames.score(game, true)` makes a forfeit win over everything, "also for a game that has ended" (documented in the `GameMode` contract and in `ARCHITECTURE.md`), and `decide` makes a forfeit lose to any non-forfeit. A finished win could therefore be overturned by a late disconnect. ADR-011 (M6-T03) owns the grace period, but it cannot decide this without the end-of-match rule first.
- **Why important.** M5-T04 (`Match` state machine) and M5-T05 (the command handler and the leak test) have to implement one of these on day one, and ADR-010 is accepted and append-only. No code is wrong today; the gap is in what M5 will be told.
- **Fix.** Task M4-T10 below: put the three options to you, record the choice in a new ADR (or, if you prefer, as the first step of M5-T04 with a new ADR number, since ADR-011 to ADR-016 are taken by the plan), and then correct the M5-T04 and M5-T05 text. My view, for what it is worth: the first win ends the match, and the other player's run becomes a DNF scored by its progress at that moment; and a forfeit applies only to a player whose game has not ended. That keeps `decide`'s four rules, makes rule 2 a same-tick case, and releases the layout to both players at once. It is your decision, not mine.

**I3. The exploded mine has no owner, and M5-T01 will freeze the shape that it needs to change.**

- **What.** The mine that ended a game is not marked on the board (`GameView` has no field for it, and `BoardRenderer.render(view)` takes a view). The M3 review (M4) asked that it go on the agenda of ADR-010; ADR-010 did the part it could (it says a race player sees it only when the match result is final). But no task owns the work: it is not a row in `ROADMAP.md`, not in the M5 or M10 milestone files (grep of `docs/milestones/` finds it only in the M4 file), and `docs/a11y-findings.md` and the `DECISIONS.md` notes only say "still open". The way to show it is either a new field on `GameView` or a new input to the renderer. A new `GameView` field changes `api-surface.txt`, and M5-T01 writes the protocol's `started`, `delta` and snapshot schemas to carry a `GameView`: deciding after the protocol exists means changing a wire format.
- **Fix.** Task M4-T11 below: decide the shape now (a short decision, then record where it is built: with M5-T06, which mirrors the view, or in M10-T01). If it is a `GameView` field, M5-T01's schema is told. It is a decision, so it is not for a batch conversation.

### Minor

**M1. The milestone file still describes the plan that decisions replaced.** `M4-mode-framework-ghost-race.md`: M4-T02's "Expected output" says "web integration so the menu uses `ModeRegistry`" and its "Testing requirements" say "the solo flow from M3 still works through the registry", while the same task's guidance (updated) says the menu does not use the registry (option A of 2026-12-03). M4-T04's description says "saving the last run per preset" while its guidance and M4-T05 say best run, and the code keeps the best run (`DECISIONS.md` says so). A reader who starts from the milestone file's headline sentences gets the old plan. Docs only. (Folded into M4-T07.)

**M2. The M5 handoff states the D-14 rule more weakly than ADR-010 in two places.** `M5-first-networked-race.md` item 6 (acceptance) says the leak test "proves no mine information is sent before game over". ADR-010 and M5-T05's own testing text say "before the match result is final for both players", which is later than a player's own game over. The acceptance sentence is the one a tired reader will check against. Same file: the `result { outcome; results: PlayerResult[] }` frame carries `threeBV` for both players, which is the right place (ADR-010 releases it with the layout); say so in M5-T01 so the schema is not given a looser `delta`. (Folded into M4-T07, once I2 is settled.)

**M3. A defensive guard in `App` has no test.** `App.tsx` line 151, `if (appStore?.getState().screen !== 'race') return;`, protects against a second report of the same race (it would offer the run to the ghost store twice). The lcov output shows its `return` branch is never taken (`BRDA:151,12,0,0`). The author flagged this ("defensive and untested") and `GhostRaceScreen` reports once, so no test reaches it. A test that renders `App` with a stub race screen that calls `onFinish` twice would pin it. Task M4-T08.

**M4. The safe-cell count is derived the long way.** `RaceResultScreen.tsx` and `raceCopy.ts` compute `width * height - (minesRemaining + flagCount)`, which works because `minesRemaining` is `mineCount - flagCount`, but reads like a bug. `RaceResultScreen` already has `preset.config`, and `safeCellCount` is public in the engine. Behavior stays the same and the tests already cover it. Task M4-T09 (optional).

**M5. Two copies of play-screen code.** `Readout` (shared by the race screen only; `PlayScreen` keeps its own) and the effect that creates the `InputController` are copied into `GhostRaceScreen`, as the M4-T05 notes say on purpose. Merging them touches `PlayScreen`, whose restart and leak tests count sessions, intervals and listeners, and the keyboard path is only proved in Chromium, which I cannot run. Leave for M10-T06 or its own conversation; not a batch task.

**M6. Small things that are fine but worth knowing.**
- `ModeGames.create` ends with `if (threeBV === undefined) throw ...`, which cannot happen (the wrapper always runs inside `createGame`). It is the one uncovered branch in `engine/src/modes` (`mode-games.ts:63`). Harmless; leave it.
- `TimeAttackMode` and `RaceMode` have the same constructor check (`typeof` plus `Object.hasOwn`), word for word. Fine for two classes; if a third mode needs it, share a helper.
- The menu calls `ghostTimeMs(log)` for each difficulty each time it is built, and that creates a `GhostPlayer`, which replays the log. The store only re-parses when the text changed, but this call replays again. I did not measure it; three logs are a few milliseconds even on expert, so it is not a finding unless a profile says so (M10-T06).
- `GhostRaceScreen` shows "Your ghost: 12.3 s" from the last logged command's `t`, while the menu uses `ghostTimeMs`. They agree for every log the store accepts (a won run's last command is the winning one). Two derivations of one number; no fix needed.
- The race screen has no skip link or restart keys and the countdown cannot be skipped; these are logged as G1, G2 and the choices in `ARCHITECTURE.md`. The a11y counts in `docs/a11y-findings.md` add up (13 solo + G1 to G6, two Major, the rest Minor).

## 4. What I looked at on purpose

**The race rules (ADR-010 and `RaceMode`).** The code is the ADR, line by line: the four rules in order, symmetric, pure, validated before it decides, `Object.hasOwn` for presets. I found no defect and no case in `race.test.ts` that asserts something the ADR does not say. The only rule I would question is not a code problem: a forfeit beats everything, including a finished win (see I2).

**The ghost screen's timing.** The race ends when the player's game ends, the ghost finishes first, or the game is stuck. The tie fix (`elapsedMs > ghostFinishedAt`, strict) and the "play the ghost to its end before scoring" fix are both correct and both have tests; I traced three cases by hand (the player finishes in the ghost's millisecond, a click read after the ghost's finish but before the next timer tick, and a mine after the ghost's finish) and each ends with the result `decide` gives for the two final results. One consequence to know, not a defect: in the second and third case the player has already clicked after the ghost finished, and the result still names the ghost, which is right by the clock.

**The 3BV record (`ModeGames`).** It is owned per mode instance, so a server must use one registry for both players of a match (`defaultModes()` builds new objects on every call). That is documented in `DECISIONS.md`; M5-T04 should say it in its own text, because a second `defaultModes()` call per player would make an unfinished game unscoreable (it throws `RangeError`, it never guesses).

**The store and storage.** `GhostStore` proves every log by replaying it, drops one bad entry alone, caps the size on read and on write, and never throws. The "equal time keeps the old run" rule is pinned. The nature of a local ghost (anyone can edit their `localStorage` into a perfect run) is stated and nothing relies on it.

## 5. Proposed follow-up tasks (to add to `ROADMAP.md` under M4)

| ID | Title | Covers | Size | Doable in this conversation (Prompt F1)? |
|---|---|---|---|---|
| M4-T06 | M4 close-out: tracker cells, session log, README status, CHANGELOG, review on record | I1 | docs only | **Yes** |
| M4-T07 | Fix milestone-file drift: M4-T02 and M4-T04 bullets, M5 acceptance wording and the `threeBV` note in M5-T01 | M1, M2 | docs only | **Yes** (checks: `check:links`, `format:check`; no code) |
| M4-T08 | Test the second-report guard in `App` (a stub race screen that calls `onFinish` twice; assert one `offer`) | M3 | one test file | **Yes** (jsdom; I can show it fails with the guard removed) |
| M4-T09 | Use the preset's config for the safe-cell count in `RaceResultScreen` and `raceCopy` (optional) | M4 | two small edits, tests exist | **Yes** (`pnpm test` and `test:coverage`; the e2e race specs read the table, so CI is the final check) |
| M4-T10 | Decide when a race match ends and whether a forfeit can overturn a finished win; record it (new ADR) and fix the M5-T04 and M5-T05 text | I2 | a decision, then docs | **No**: needs your decision first |
| M4-T11 | Decide the shape of the exploded-mine marker (a `GameView` field or a renderer input) and where it is built; tell M5-T01 | I3 | a decision, then docs | **No**: needs your decision first, and the build needs a browser |

Notes on feasibility, as Prompt F1 asks me to be plain. M4-T06 to M4-T09 are four tasks (CLAUDE.md allows about five), each small, each verifiable in this sandbox, none needing a decision you have not made and none needing a tool I cannot run. Two honest limits: M4-T09 touches code that the Playwright specs read, and I cannot run Chromium, so CI is the final check for it; if you would rather not risk that for a cosmetic change, drop it and the batch is three tasks. M4-T07's wording of the M5 text must wait for M4-T10 if you want it right the first time: I would do M2 now (the acceptance sentence) and leave the rest of the M5-T05 text to M4-T10. Order for the batch: M4-T07, M4-T08, M4-T09 first, then M4-T06 last so the close-out records them. The tag goes on the squash commit of that PR once you accept it.

Two decisions that are yours and that I did not take: I2 (my view is above) and I3 (a `GameView` field is the simplest for a mirrored client, a renderer input is the smaller change to the engine's public surface; either way decide before M5-T01). Also yours: whether the ghost race should keep racing the same board forever (the next race is always on the ghost's board; the M4-T05 notes list it as "not decided here"), and whether a race or a time-attack run should have records of its own.

## 6. What this review did not check

- Anything in a real browser: layout, the lanes, the countdown, dark mode on the new screens, the expert mini board, and the Playwright specs themselves (their CI result was read, not the log).
- Any screen reader. G1 to G6 in `docs/a11y-findings.md` list what to try.
- `pnpm test:browser` and `pnpm compare:fuzz-digests` (no Chromium); the engine did not change in a way the browser suite reads, and the CI runs of the five M4 merges are green.
- The GitHub repository state of any dependency (M4 added none).
- `M10-polish-alpha.md`, `M6-lifecycle-reconnection.md` and `M8-competitive-layer.md`, for the hand-offs this review proposes; only the M4 and M5 milestone files were read.
