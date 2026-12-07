# Session: M4-T06, M4-T07, M4-T08, M4-T09 (M4 review follow-ups)

- Date: 2026-12-06
- Conversation: the one that wrote the M4 review (`docs/reviews/M4-review.md`). A deliberate exception to one task per conversation and per pull request (`CLAUDE.md`, rule 1; Prompt F1), as M2-T07 to M2-T09 and the M3 follow-ups were.
- Baseline: snapshot `minesweeper-20261206-0949-gitstate.zip` (`HEAD` 7053873, plus the uncommitted `ROADMAP.md` M4-T05 cells and the M4-T05 session log, which this change commits).
- Skills used: `/requesting-code-review` (the review), `/test-driven-development` and `/verification-before-completion` (both followed in this conversation).

## Outcome

All four follow-ups done in the sandbox: M4-T06, M4-T07, M4-T08, M4-T09. Nothing was left `Not started` among them. Feasibility, as asked: four small tasks, each checkable here, none needing a decision that the developer had not made (the review's two questions were answered before the work began), none needing a tool the sandbox lacks. One caveat, stated before the work: M4-T09 changes two files that the Playwright race specs read, and the sandbox has no Chromium, so CI is the final check for it.

Not done on purpose, and not rows in `ROADMAP.md` (the developer named only the four): M4-T10 (write the end-of-match rule as an ADR and correct M5-T04 and M5-T05) and M4-T11 (record the exploded-mine marker and tell M5-T01). The review's M5 (duplicated play-screen code) stays for M10-T06 or its own conversation.

Developer answers of 2026-12-06 to the review's questions, recorded in `docs/reviews/M4-review.md` ("Status after the review was accepted") and here: **Q1** as the reviewer recommended: the first win ends the match, the other run is a DNF scored by its progress at that moment, and a forfeit applies only to a player whose game has not ended. **Q2** the reviewer's choice, which was: an optional `GameView` field (working name `explodedMine`), released by the same rule as `exposedMines`. Neither is an ADR yet, so by `CLAUDE.md` rule 2 the review file and this log are where they live until M4-T10 and M4-T11 are run.

## What changed

- **Appended the tasks.** `ROADMAP.md` (four rows, M4 index 5 to 9, total 97 to 101, a note on the tag), `docs/milestones/M4-mode-framework-ghost-race.md` (handoff item 2 and four task sections), and the count in `README.md`, `CLAUDE.md`, `PROJECT_OVERVIEW.md`, `DEVELOPMENT_GUIDE.md`, `docs/workflow/HOW_TO_USE.md` and `CHANGELOG.md`. `grep` finds no "97 tasks" outside historical entries.
- **M4-T07 (docs only).** `M4-mode-framework-ghost-race.md` (M4-T02 expected output and testing, M4-T04 description) and `M5-first-networked-race.md` (acceptance sentence 6 says "before the match result is final for both players"; M5-T01 notes where the layout-derived numbers travel). The M5-T05 sentence "or one wins and the other is still playing, per ADR-010" is left as it is, because ADR-010 does not say it (M4-T10).
- **M4-T08.** New `apps/web/src/App.raceReport.test.tsx` (4 tests, plain and StrictMode). No product change.
- **M4-T09.** `apps/web/src/screens/raceCopy.ts` and `RaceResultScreen.tsx` use `safeCellCount` of the difficulty's config instead of the final view's counters; one new test in each of `raceCopy.test.ts` and `RaceResultScreen.test.tsx`.
- **M4-T06.** `ROADMAP.md` M4-T05 cells and `docs/workflow/sessions/2026-12-06-M4-T05.md` (both uncommitted in the snapshot, taken as they are), `docs/reviews/M4-review.md` (committed, with the status section), the README status paragraph, `CHANGELOG.md`, `ARCHITECTURE.md` (the Ghost race tests paragraph: the guard test, the new counts 9 and 8, the safe-cell total) and `DECISIONS.md` (the M4 review note (c)).
- Public API of `engine` and `protocol`: none. No canonical name. No dependency. No `.ts` or `.tsx` file outside `apps/web`.

## Verification

Clean install (`rm -rf node_modules apps/*/node_modules packages/*/node_modules`, `pnpm install --frozen-lockfile --ignore-scripts`, Node 24.23.0 from the npm registry, pnpm 12.15.0, scratch copy of the snapshot), after the last code edit: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm check:todos`, `pnpm check:links`, `pnpm test:lint-fixtures` (78 pass), `pnpm test:scripts` (15 pass), `pnpm docs:api` and `pnpm audit:prod` (no known vulnerabilities) exit 0; `pnpm test:coverage` exits 0 with **74 files and 1,547 tests** (was 73 and 1,541: +4 in `App.raceReport.test.tsx`, +1 each in `raceCopy.test.ts` and `RaceResultScreen.test.tsx`), all thresholds met, all files 98.85% statements, 96.66% branches, 99.37% functions, 99.58% lines (was 98.79, 96.47, 99.37, 99.58); `pnpm --filter @minesweeper/web build` OK (JS 277.01 kB, 86.04 kB gzip). The uncovered branches of `App.tsx` went from lines 126, 151, 159, 170, 186 to 126, 170, 186. The session log and the final `check:links`, `format:check` and `check:todos` were run again after it was written (see the last line of this section).

- **M4-T08, green first, then mutated.** The guard already exists, so the tests passed at once (4 of 4): that is stated, not hidden. Mutation: the line `if (appStore?.getState().screen !== 'race') return;` was removed from `App.tsx`; all four tests failed, with `expected "offer" to be called 1 times, but got 2 times` and `expected "offer" to not be called at all, but actually been called 1 times`; `App.tsx` was restored and compared byte for byte with the snapshot (identical).
- **M4-T09, red first.** The two new tests failed for the right reason before the change: `Expected: "... you had cleared 40 of 71 safe cells." Received: "... 40 of 81 safe cells."` and `Unable to find an element with the text: 71 of 71` (the table showed 81). After the change they pass, and the 211 tests of `apps/web/src/screens` and `App*` pass. **Mutation:** `safeCellCount(PRESETS[race.presetId])` replaced by `PRESETS.beginner` in `raceCopy.ts`: the expert assertion failed (`Received: ... of 71`); restored.
- **M4-T07 and M4-T06** are documents: `pnpm check:links` and `pnpm format:check` are their tests, and the two milestone files were compared with the snapshot with `diff` (only the intended lines differ).
- **Not verified:** `pnpm test:browser`, `pnpm compare:fuzz-digests` and `pnpm test:e2e` (no Chromium in the sandbox). None of the engine, the digest or the browser suites changed, but **`RaceResultScreen.tsx` and `raceCopy.ts` did**, and `e2e/ghost-race.spec.ts` reads the result table, so its first run on this change is CI and your local `pnpm test:e2e`. Also not verified: husky hooks, commitlint, GitHub CI, a real browser or a screen reader.

## Decisions and deviations

- No ADR and no new open decision. The batch recorded two developer answers (Q1, Q2) in the review file; they are not settled by an ADR.
- Order of work: M4-T07, M4-T08, M4-T09, then M4-T06 last, so the close-out records what was done.
- `ROADMAP.md` marks M4-T06 to M4-T09 `Done` with empty PR, commit and date cells, to be filled after the merge. The tag `m4-complete` is set on the squash commit of this pull request (the row text says so).
- `GhostRaceScreen.tsx` has a third derivation of the safe-cell total (`width * height - mineCount` from its own config). It is already right and was not in the review's finding, so it was not touched.
- The M4-T08 test replaces `GhostRaceScreen` with a stand-in through `vi.mock`; the real screen's single report is tested in `GhostRaceScreen.test.tsx` and `App.ghost.test.tsx`, which are unchanged.

## Git

- Branch: `chore/m4-review-followups`
- PR: chore: apply M4 review follow-ups (M4-T06 to M4-T09) [chore] (#49)
- Merge commit: 34efd7b

## Follow-ups

- Merge, then tag `m4-complete` on the squash commit; run the re-review (Prompt F2) if you want one before M5.
- Decide whether to add M4-T10 (the end-of-match rule as an ADR, and the M5-T04 and M5-T05 text) and M4-T11 (the exploded-mine marker, before M5-T01 writes the protocol schemas) as rows. Both are written up in section 5 of the review; the answers to their questions are in its status section.
- After the merge: PR, commit and date cells for M4-T06 to M4-T09 in `ROADMAP.md` (in the pull request of the next task, as every earlier row was); replace `CLAUDE.md`, `ROADMAP.md`, `ARCHITECTURE.md` and `DECISIONS.md` in the Claude Project.
