# Session: M3-T09, M3-T10, M3-T13, M3-T15 (M3 review follow-ups); M3-T11, M3-T12, M3-T14 not done

- Date: 2026-11-28
- Conversation: the one that wrote the M3 review (`docs/reviews/M3-review.md`). A deliberate exception to one task per conversation and per pull request (`CLAUDE.md`, rule 1; Prompt F1), as M2-T07 to M2-T09 were.
- Baseline: snapshot `minesweeper-20261128-1617-gitstate.zip` (`HEAD` f39fced, plus the uncommitted `ROADMAP.md` M3-T08 cells and the M3-T08 session log, which this change commits).
- Skills used: `/requesting-code-review` (the review), `/test-driven-development` and `/verification-before-completion` (both followed in this conversation).

## Outcome

Done in the sandbox: M3-T09, M3-T10, M3-T13, M3-T15. **Not started, on purpose:** M3-T11 (a person, a real browser and a screen reader; it blocks the tag by the developer's decision), M3-T12 (the behavior can only be shown in Chromium) and M3-T14 (Chromium). The sandbox has no Chromium.

M3-T15 was not on the review's list. It is the developer's decision of 2026-11-28 on review finding M2 ("announce all messages in order unless a document contradicts it or it costs something"): nothing contradicts it and it costs nothing, so it was done and recorded as a task.

## What changed

- **Appended the tasks.** `ROADMAP.md` (seven rows, M3 index 8 to 15, total 90 to 97, a note that the tag waits for M3-T11), `docs/milestones/M3-local-solo-client.md` (handoff item 2 and seven task sections), the count in `README.md`, `CLAUDE.md`, `PROJECT_OVERVIEW.md`, `DEVELOPMENT_GUIDE.md`, `docs/workflow/HOW_TO_USE.md` and `CHANGELOG.md`.
- **M3-T09.** README status paragraph, CHANGELOG, `ROADMAP.md` M3-T08 cells and `docs/workflow/sessions/2026-11-28-M3-T08.md` (both were uncommitted in the snapshot, taken as they are), `docs/reviews/M3-review.md` (committed, with a status note).
- **M3-T10 (comments and docs only).** `restartKeys.ts` and `restartKeys.test.ts` headers, `BoardCanvas.tsx` TSDoc, `DEVELOPMENT_GUIDE.md` (restart tests), `ARCHITECTURE.md` and `DECISIONS.md` (CI run 46129502125 for #38), `docs/a11y-findings.md` (9 open, not 7), and the two places that repeated 7.
- **M3-T13.** `vitest.config.ts` (an entry for `apps/web/src/**/*.{ts,tsx}`, 95/90/95/95), `DEVELOPMENT_GUIDE.md`, `ARCHITECTURE.md`.
- **M3-T15.** `apps/web/src/a11y/Announcer.tsx` (messages of one tick are joined in order; an identical neighbor is dropped; the list is emptied in a layout effect), `Announcer.test.tsx` (7 tests), `App.a11y.test.tsx` (2 tests), `e2e/smoke.spec.ts` (one regex), `ARCHITECTURE.md`, `DECISIONS.md` ("Announcements of one command (M3-T15)"), `docs/a11y-findings.md` (R2 and the screen reader table), `CHANGELOG.md`.
- Public API of `engine` and `protocol`: none. No canonical name. No dependency.

## Verification

Clean install (`rm -rf node_modules`, `pnpm install --frozen-lockfile --ignore-scripts`, Node 24.22.1, pnpm 12.15.0, scratch copy of the snapshot), after the last edit: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm check:todos`, `pnpm check:links`, `pnpm test:lint-fixtures` (78 pass), `pnpm test:scripts` (15 pass), `pnpm docs:api`, `pnpm audit:prod` (no known vulnerabilities), `pnpm --filter @minesweeper/web build`, all exit 0. `pnpm test:coverage`: 56 files, **1,273 tests passed** (1,264 before, 9 new), thresholds met.

- **M3-T13, red first.** The `apps/web` entry at 100% failed with `Coverage for lines (99.33%) / functions (99.46%) / statements (98.27%) / branches (95.09%) does not meet "apps/web/src/**/*.{ts,tsx}" threshold (100%)`. Set to 95/90/95/95 it passes. **Mutation:** the tests of the screens, the app shell and the statistics moved away (restored afterwards, diff clean): the run failed with lines 73.9%, functions 63.44%, statements 72.46%, branches 70.05%.
- **M3-T15, red first.** Against the old provider, 6 of the 9 new tests failed for the right reason, among them `expected 'You cleared the board in 0.0 seconds.' to match /^(Revealed .+ ...|Opened ...) You cleared the board in .../` and `expected 'You hit a mine. Game over.' to match ...` (only the last message was heard). The other 3 are guards that hold under both. After the change all pass. **Mutants of `Announcer.tsx` (file restored after each, `cmp` clean):** list never emptied, 5 fail; no duplicate check, 1 fails; last message only, 6 fail; joined with no space, 6 fail.
- **M3-T15, the e2e regex.** Checked with `node` against the strings the app produces ("You cleared the board in 4.0 seconds.", "Opened 14 cells. You cleared ...", "Revealed 2 at row 3, column 4. You cleared ...") and against "Opened 3 cells." (no match, as it must). `pnpm typecheck` includes `e2e/`.
- **Not verified:** `pnpm test:browser`, `pnpm compare:fuzz-digests` and `pnpm test:e2e` (no Chromium in the sandbox; none of the engine, the digest or the browser suites changed, but **`e2e/smoke.spec.ts` did**, so its first run is CI and your local `pnpm test:e2e`); husky hooks, commitlint, GitHub CI; a real browser or a screen reader (that is M3-T11).

## Decisions and deviations

- No ADR. M3-T15 is a recorded decision in `DECISIONS.md` (join the messages of one tick; a queue, a region per message and doing nothing were not taken, and why).
- The new task order in this conversation was M3-T10, M3-T13, M3-T15, then M3-T09 last, so the close-out records what was done.
- The threshold numbers (95/90/95/95) are the engine's and not the review's proposal (90/85/95/90): the measured values (98.3/95.1/99.5/99.3) leave 3 to 5 points of room, and one set of numbers is easier to remember. Change them in the pull request if you prefer the lower ones.
- The review's finding I4 (`R` after a click inside the region) and M3 (more e2e) are tasks M3-T12 and M3-T14, not done here.

## Git

- Branch: `m3/M3-T07-local-statistics`
- PR: feat(web): local statistics in localStorage, retries not counted [M3-T07] (#39)
- Merge commit: 185bb03

## Follow-ups

- Run M3-T12 (optional before the tag), M3-T11 (blocks the tag) and M3-T14 in their own conversations, each on a Chromium machine; then the re-review (Prompt F2) and the tag `m3-complete`.
- After the merge: PR, commit and date cells for M3-T09, M3-T10, M3-T13 and M3-T15 in `ROADMAP.md` (in the pull request of the next task, as every earlier row was); replace `CLAUDE.md`, `ROADMAP.md`, `ARCHITECTURE.md` and `DECISIONS.md` in the Claude Project.
