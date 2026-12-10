# M4 Mode Framework and Ghost Race: re-review

- Date: 2026-12-10
- Scope: snapshot `minesweeper-20261209-1628-gitstate.zip` (whole repository plus `GIT_STATE.txt`, generated 2026-12-09T09:28:21Z). `HEAD` and `origin/main` are both `90f6362` (PR #54, M4-T12). The working tree has two uncommitted changes: `ROADMAP.md` and `docs/workflow/sessions/2026-12-09-M4-T12.md`. The uploaded `ARCHITECTURE.md`, `DECISIONS.md`, `ROADMAP.md` and the milestone file are byte-identical to the snapshot's (`diff` printed nothing). The first review is `docs/reviews/M4-review.md` (2026-12-06, `7053873`).
- Reviewer: Claude, in a conversation that wrote none of the M4 work, following the `/requesting-code-review` checklist. No subagent tool was available, so this is an inline review, as the first one was. Nothing in the repository was changed: everything ran in a scratch copy, and the one source edit I made (a mutation of `App.tsx`, section 3) was restored from a saved copy.
- Verdict: **ready to tag, after one housekeeping step.** All three Important findings and all four Minor findings that were meant to be fixed are resolved, and every check that can run here is green, including the browser suite, the fuzz-digest comparison and all 28 Playwright specs (section 2). There is **no blocking finding and no code defect**. What stands between this tree and the tag is N1: the `m4-complete` tag does not exist yet (the M5 handoff requires it as its first prerequisite), and the M4-T12 tracker cells are only in the working tree, not on `main`. Separately, N2 is a red scheduled `audit` run that nobody has recorded a decision about; it does not block the tag, but it should be settled before M5 adds server dependencies.

## 1. Resolution table (first review)

| ID | Finding | Status | Evidence |
|---|---|---|---|
| I1 | M4 close-out not in git, no tag | **Partly resolved** | The close-out is on `main`: PR #49 `34efd7b` (2026-12-07, `chore: apply M4 review follow-ups (M4-T06 to M4-T09) [chore]`). Rows M4-T01 to T05 match `GIT_STATE.txt` (#44 `f005e18` 12-02, #45 `09f661f` 12-03, #46 `f935e2a` 12-04, #47 `6024b86` 12-05, #48 `7053873` 12-06); T06 to T09 #49 `34efd7b` 12-07; T10 #52 `7418f22` 12-07; T11 #53 `f668263` 12-08; T12 #54 `90f6362` 12-09. `docs/reviews/M4-review.md` exists; `CHANGELOG.md:16` records it. The count is 104 everywhere it is written (README:88, ROADMAP:11, CLAUDE:10, PROJECT_OVERVIEW:40, DEVELOPMENT_GUIDE:270, HOW_TO_USE:43); the M4-T06 acceptance grep for "97 tasks" finds only its own text and two session logs. **Still open:** `GIT_STATE.txt` lists tags `m3-complete`, `m2-complete`, `m1-complete`, `m0-complete` and no `m4-complete`. See N1 |
| I2 | ADR-010 never says when a race ends | **Resolved** | `docs/adr/ADR-017-race-end-and-forfeit.md`, `Accepted`, `Settles: none`: the first win ends the match; a match with no winner ends when both runs are over; a forfeit applies only to a player whose game has not ended; "final for both players" is reached when the match ends. It leaves the engine and `decide` alone, as the task required, and states the same-tick case, the stuck game and the absence of a timeout. It does not contradict ADR-010's four rules (I read both). `M5` text now agrees: M5-T04 testing line ("the first win ends the match ... ADR-017"), M5-T05 line 78 ("when the match ends (the first win ... ADR-017)"); `grep "per ADR-010"` on that sentence finds nothing. M6-T03 line 51 and 53 carry the forfeit rule and the second test ("a player who has won (or lost) and then drops is not forfeited"). `DECISIONS.md` has the index row, an erratum for ADR-010 and the "For M5-T04 / M6-T03" lines. `ARCHITECTURE.md`, "Match lifecycle", states the rule |
| I3 | Exploded mine has no owner | **Resolved** | Decided in `ADR-018-exploded-mine-marker.md` (M4-T11), built in M4-T12. `view.ts:85` `readonly explodedMine?: CellIndex`; `game.ts:62,298,449` remembers the mine in `#settle` and passes it to `buildGameView`; `view.ts:182-188` adds it only for `'lost'` and throws `RangeError` for an index that is not a mine. `api-surface.txt:78` has exactly one new line, `readonly explodedMine?: number`. M5-T01 prerequisites (line 29) list M4-T12; M5-T01 testing (line 32), M5-T05 (line 80) and M5-T06 (line 92) name the field. A real browser check is in N3 |
| M1 | Milestone file still describes the old plan | **Resolved** | M4-T02 "Expected output" and "Testing requirements" now say the menu holds one `TimeAttackMode` per difficulty and does not look anything up in the registry (option A, 2026-12-03); M4-T04's description says best run, "the task first said 'the last run'" |
| M2 | M5 handoff states the D-14 rule too weakly | **Resolved** | `M5-first-networked-race.md:14` now says "no mine information is sent before the match result is final for both players (D-14, ADR-010; a player's own game over is earlier than that)". M5-T01 line 28 says the `result` frame is the one place `threeBV` of both players travels and the `delta` gets no looser |
| M3 | Guard in `App` has no test | **Resolved** | `apps/web/src/App.raceReport.test.tsx` (4 tests, plain and StrictMode). Mutation, run by me: with `App.tsx:151` replaced by a comment, 4 of 4 fail (`expected "offer" to be called 1 times, but got 2 times`; `expected "offer" to not be called at all, but actually been called 1 times`); restored, 4 of 4 pass |
| M4 | Safe-cell count derived the long way | **Resolved** | `grep -nE "minesRemaining|flagCount"` on `RaceResultScreen.tsx` and `raceCopy.ts`: no match. `RaceResultScreen.tsx:47` `safeCellCount(preset.config)`; `raceCopy.ts:68` `safeCellCount(PRESETS[race.presetId])` |
| M5 | Two copies of play-screen code | **Open, as written** | Left for M10-T06 or its own conversation, as the first review proposed and the developer accepted |
| M6 | Small things that are fine | **No action** | As proposed |

## 2. Evidence: the checks I ran

Clean install in a scratch copy: Node 24.23.0 (npm package `node`; the sandbox's own Node is 22), pnpm 12.15.0, `pnpm install --frozen-lockfile --ignore-scripts` (exit 0).

| Command | Result |
|---|---|
| `pnpm typecheck` | exit 0 (build, test projects, tooling, `e2e/`) |
| `pnpm lint` | exit 0, no output |
| `pnpm format:check` | "All matched files use Prettier code style!" |
| `pnpm check:todos`, `pnpm check:links` | both `ok` |
| `pnpm test:lint-fixtures` / `pnpm test:scripts` | 78 / 15 pass, 0 fail |
| `pnpm docs:api` | exit 0, no warning |
| `pnpm audit:prod` | "No known vulnerabilities found" |
| `pnpm audit` (all dependencies) | **5 vulnerabilities: 1 critical, 2 high, 2 moderate** (development tools only). See N2 |
| `pnpm test:coverage` | 75 files, **1,588 tests passed**, all thresholds met. All files 98.86% statements, 96.71% branches, 99.37% functions, 99.59% lines. `engine/src/modes` 99.07 / 98.82 / 100 / 100; `ghost.ts`, `ghostData.ts`, `ghostRace.ts` 100% in every column. 1,588 is the number the M4-T12 notes give |
| `pnpm --filter @minesweeper/web build` | exit 0, JS 277.54 kB (86.20 kB gzip), CSS 16.91 kB |
| `pnpm test:browser` | 71 tests passed in Chromium (`determinism.browser.test.ts`) |
| `pnpm compare:fuzz-digests` | "node and browser ended 500 games the same way (e098662f...4042e)". The digest differs from the one the M2-T10 notes quote because lost views now carry `explodedMine`; nothing is committed, so nothing was edited, as the task said |
| `pnpm test:e2e` | **28 of 28 passed** (serial, 43 s) |

Two things about the browser runs, so the numbers are not over-read. Playwright's own Chromium cannot be downloaded here, so I used the Chromium of the `@sparticuz/chromium` npm package through throwaway configs that I deleted afterwards. It is a different build from the one Playwright 1.65.0 installs; CI is the check in Playwright's own build. My **first** e2e run, with `--single-process` and parallel workers, failed 10 specs; the cause was my launch flags, not the product: serially and with ordinary flags all 28 pass. I report it because a reader of the log would otherwise wonder.

GitHub: `GIT_STATE.txt` lists the last five runs of `ci` on `main`: #54 `90f6362` (run 48269259699), #53 `f668263` (48059392677), #52 `7418f22` (47788223763) and #50 `d9c6728` (47739673751) are `success`. #49 `34efd7b` is older than the five shown, so **I could not read its conclusion**. I read conclusions only, not logs. Branch protection is unchanged from the first review: `ci` required and strict, linear history, `enforce_admins`, no force pushes, no deletions, conversation resolution required. Merge commits reachable from `HEAD`: 0.

## 3. The follow-up tasks against their own acceptance criteria

| Task | Criteria | Verdict | Evidence |
|---|---|---|---|
| M4-T06 close-out | M4-T01 to T05 rows match `GIT_STATE.txt`; review committed; no stale "97 tasks" | **Met** | Section 1, I1. The tag is not part of this task's criteria (the task says "then tag") |
| M4-T07 wording | None of the review's M1 and M2 statements survives; Markdown only | **Met** (Markdown-only not provable: the snapshot has no `.git`, so I read the files, not the diff) | Section 1, M1 and M2 |
| M4-T08 guard test | Branch at `App.tsx:151` covered; with the guard removed the test fails on the number of `offer` calls | **Met** | Mutation run above, with the exact message the criterion names |
| M4-T09 safe cells | Neither file mentions `minesRemaining` or `flagCount`; e2e reads the same table | **Met** | grep above; `ghost-race.spec.ts` passes 3 of 3 here |
| M4-T10 ADR-017 | ADR committed and `Accepted`; M5-T04, M5-T05, M6-T03 say what it says; no contradiction with ADR-010 or `decide`; Markdown only | **Met** (Markdown-only not provable, as above) | Section 1, I2 |
| M4-T11 ADR-018 | ADR committed and `Accepted`; building task in `ROADMAP.md` and a prerequisite of M5-T01; M5-T01, T05, T06 mention the field; no contradiction with ADR-010 or ADR-017; Markdown only | **Met** | ADR-018 read in full. It says the field is released like `exposedMines` and always with it, which is what ADR-017's release moment gives. The only wording to watch: ADR-017 says the server sends the layout to the cut-off loser from "the match's board" while that loser's engine game is still `'playing'`, and ADR-018 says such a view has no `explodedMine`. They agree; M5-T05 must test both |
| M4-T12 build | CI green; `GameView` has the field exactly as ADR-018 says; the loss on the result screen marks the mine that was hit; `describeEvent` and the live region unchanged; API diff is one member; the developer looks at a lost board in a real browser, both themes | **Met, with the manual look still the developer's** | CI run 48269259699 `success`. Field and API line: I3 above. Tests exist for every item of the guidance: `game.exploded.test.ts` (new), `view.test.ts`, `game.property.test.ts`, `game.differential.test.ts`, `cellVisuals.test.ts`, `CanvasBoardRenderer.test.ts` (no ring when the view has no `explodedMine`), `glyphContrast.test.ts` (3:1), `ghostRace.test.ts:52` (a stored ghost has no `explodedMine`), `announcements.test.ts`, `ResultScreen.test.tsx:178`. The determinism suite passes in Node and Chromium with equal digests. I looked at the real build myself: see N3 |

## 4. New findings

### Blocking

None.

### Important

**N1. The `m4-complete` tag does not exist, and the M4-T12 close-out is only in the working tree.**

- **What.** `GIT_STATE.txt` tags: `m3-complete`, `m2-complete`, `m1-complete`, `m0-complete`. No `m4-complete`. `M5-first-networked-race.md:11` says its baseline is "tag `m4-complete`", so M5-T01 cannot start by the book. Working tree: ` M ROADMAP.md` and ` M docs/workflow/sessions/2026-12-09-M4-T12.md`. The working-tree `ROADMAP.md` has the M4-T12 row filled (`#54`, `90f6362`, 2026-12-09), which can only exist after the merge, so `main` has the row as `Not started`-era text or empty cells (an inference: no `.git` in the snapshot, I cannot show the diff). The footnote under the M4 table (`ROADMAP.md:123`) still says "fill their PR, commit and date cells after the merge" for T06 to T09 and for T12, although the cells are filled. `README.md:7` says M4 "is tagged `m4-complete` once its close-out pull request is merged"; that PR merged on 2026-12-07.
- **Which commit to tag.** Two readings, and they are yours to choose. The docs say the tag sits on the squash commit of the close-out PR, `34efd7b`; T10 to T12 "do not block the tag". But the M4 row of the milestone index says 12 tasks, and at `90f6362` all 12 are `Done`, so a tag on `34efd7b` is a tag on a tree that still lists T10 and T11 as `Not started` while the code already moved on. My recommendation: land one small `[chore]` PR that commits the M4-T12 cells and session log and fixes the two footnote sentences and the README status line, then tag its squash commit, as M1, M2 and M3 did. If you prefer the literal reading, tag `34efd7b`; I could not read its `ci` conclusion (section 2), so check it first.
- **Fix.** The chore PR above (no code), then the tag. The tag is your step.

**N2. The scheduled `audit` workflow is red, and no decision is recorded.**

- **What.** `GIT_STATE.txt` lists `completed failure audit audit main schedule 47899459292 15s 2026-12-07T19:11:29Z`. The workflow's gate is `pnpm audit:all` (high or critical anywhere, development tools included, `.github/workflows/audit.yml`). I read the conclusion, not the log, so that the failure is this one is an inference, but it matches: `pnpm audit` here reports `cross-spawn` 7.0.6 with GHSA-ghv9-86vm-4v8m (critical, patched 7.1.0), GHSA-m6qr-m48x-3xhh (high, patched 7.1.0) and GHSA-w3gc-668g-rf8f (high, patched 7.1.1), 19 paths from `eslint` and `typescript-eslint`, and `minimatch` 10.2.6 with GHSA-g3hv-75wg-m249 (moderate, accepted in `DECISIONS.md`) and GHSA-c859-jr93-m5j4 (moderate, patched 11.0.8, 48 paths). `DECISIONS.md`, "Dependency advisories", has one row (the first minimatch one). Its own rule says to review "on the first red `audit` run". None of the other four advisories is written down.
- **Why important.** All five are in development tools, and the `cross-spawn` ones are about Windows spawning, so the production risk is nil today and `ci` stays green (`audit:prod` passes). But the workflow is the repo's only advisory alarm; it will fail again on Monday 2026-12-14 and every week until someone acts, and a permanently red alarm teaches people to ignore it. M5 adds `fastify`, `ws`, `zod` and `pino` to production; the alarm should work before then.
- **Fix.** A small `[chore]` task: either take a patched version (a `pnpm.overrides` entry for `cross-spawn` and `minimatch`, or newer `eslint`/`typescript-eslint` if they now pull patched ones; I did not check, and the 14-day rule and the security exception in `DECISIONS.md` apply), or record each advisory as accepted with a reason and a review date. It is a dependency decision, so it is the developer's.

### Minor

**N3. The manual look at the exploded mine (E1) is partly done here, and still open for the smallest cell.** I played the lost seed of `planLoss` on the production build in Chromium (npm build, 3x device scale) in the light and in the dark theme. The mine that was hit (row 0, column 3, index 3 of the 9 by 9 board) is the one inside a red ring; the other mines are plain; the ring is clearly readable in both themes at a beginner cell size. I did **not** check the 16-pixel cell of the expert board, which is where `docs/a11y-findings.md` E1 expects the ring to be about 2 pixels wide, and I did not use a screen. E1 stays open for that case and for a person's eye. The screenshots are not committed.

**N4. Small stale numbers and sentences.** (a) `ARCHITECTURE.md` opens with "Status after M4-T05", although the file describes M4-T12. (b) Its "Ghost race" tests paragraph says `ghostRace.test.ts` (10); the run shows 13 tests in that file (three came with M4-T12's guard that a stored ghost has no marker and related cases). (c) The ROADMAP footnote and README sentence of N1. All docs only; fold into the N1 chore PR.

**N5. No browser spec shows the marker.** The marker is covered by fake-canvas tests, jsdom screen tests and my one-off look, but `e2e/loss-retry-records.spec.ts` checks the loss text and the table, not the board. A canvas pixel check is awkward, and M4-T12's criteria do not ask for one, so this is a note for M10 (visual work), not a task now.

## 5. Questions that are yours

- **N1:** which commit gets `m4-complete` (my recommendation above: the squash commit of the small close-out PR).
- **N2:** patch or accept the five dev-tool advisories, and who owns the weekly alarm until then.

## 6. What this review did not check

- Anything on a person's screen: the expert board's 16-pixel ring, dark mode on the race screens, touch, and any screen reader (`docs/a11y-findings.md`, E1 and G1 to G6).
- Playwright's own Chromium: CI is its evidence; I used a different Chromium build.
- The log of any GitHub run (conclusions only), and the `ci` conclusion for `34efd7b` (#49), which the snapshot does not list.
- `git diff` of the follow-up PRs ("Markdown only"): the snapshot has no `.git`, so I read the resulting files.
- Husky hooks and commitlint (the install ran with `--ignore-scripts`).
- The files of M6, M8 and M10 beyond the lines named above.

## 7. Resolution (M4 close-out, 2026-12-10)

Applied in the pull request `docs: close out M4 [chore]`; the findings above are left as written.

| ID | Resolution |
|---|---|
| N1 | The M4-T12 row of `ROADMAP.md` and `docs/workflow/sessions/2026-12-09-M4-T12.md` are committed; the footnote under the M4 table and the `README.md` status no longer say "fill after the merge" or "once the close-out is merged". The tag `m4-complete` is set on the squash commit of this pull request (the second reading of N1, as recommended) |
| N2 | `pnpm-workspace.yaml` has `overrides: cross-spawn: 7.1.1`; the lockfile changes in three lines. `pnpm audit:all` and `pnpm audit:prod` exit 0; typecheck, lint, `docs:api`, 1,588 tests and the web build pass. A second override, `minimatch` 11.0.9, was tried and reverted: it breaks TypeDoc (`mini.matchOne is not a function`). The two `minimatch` advisories (moderate, low) have no patched 10.x release and are accepted in `DECISIONS.md`, "Dependency advisories", with the reason and the review trigger. Two moderate and low advisories stay in `pnpm audit`; the gate of the weekly workflow is `high` |
| N3 | E1 in `docs/a11y-findings.md` records the look at the 9 by 9 board in both themes; the 16 pixel cell and a person's eye stay open |
| N4 | `ARCHITECTURE.md` status line and the `ghostRace.test.ts` count; the ROADMAP footnote and README sentence under N1 |
| N5 | Not applied: a browser spec for the marker is a note for M10 |
