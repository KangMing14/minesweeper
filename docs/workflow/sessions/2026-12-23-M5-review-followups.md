# Session: M5-T09, M5-T10, M5-T11 (M5 review follow-ups)

- Date: 2026-12-23
- Conversation: the one that wrote the M5 review (`docs/reviews/M5-review.md`). A deliberate exception to one task per conversation and per pull request (`CLAUDE.md`, rule 1; Prompt F1).
- Baseline: snapshot `minesweeper-20261221-1022-gitstate.zip` (`HEAD` 2f6a6fb, plus the uncommitted `ROADMAP.md` cells and M5-T08 session log, which this change commits).
- Skills used: `/requesting-code-review` (the review), `/test-driven-development`, `/verification-before-completion`.

## Outcome

M5-T09, M5-T10 and M5-T11 are done. M5-T12 (needs a second device) and M5-T13 (needs a decision) are `Not started`.

## What changed

- **Appended the tasks.** M5-T09 to M5-T13 in `ROADMAP.md` (M5 index 8 to 13, total 104 to 109) and the milestone file; the count in `README.md`, `CLAUDE.md`, `PROJECT_OVERVIEW.md`, `DEVELOPMENT_GUIDE.md`, `HOW_TO_USE.md`, `CHANGELOG.md`.
- **M5-T09.** `vite` 8.3.5 to 8.4.2 (GHSA-p4f5-76q4-ffq7). `postcss` held at 8.5.34 in the lockfile (8.5.35 was 12 days old): installed once with a temporary override, then the override was removed from `pnpm-workspace.yaml` and the lockfile; `pnpm install --frozen-lockfile` accepts the result.
- **M5-T10.** Stale cells in `ARCHITECTURE.md`; rate-limit deviation, pin row and advisory row in `DECISIONS.md`; M5-T06 criterion amended; review and tracker on record.
- **M5-T11.** `M6-lifecycle-reconnection.md` matches the code. No separate `ack` message; error codes `bad-sequence` and `illegal-state`; `LiveGameView`; token binding; the missing un-ready message is stated for M6-T04.
- No source file, public API or canonical name changed.

## Red and green

- **M5-T09:** `pnpm audit:all` exit 1 (1 critical, 2 moderate) before; exit 0 (2 moderate) after.
- **M5-T10, M5-T11:** scratch scripts (not committed) asserting the end state: all assertions failed before, passed after. For M5-T11, putting `seq-gap` back made two assertions fail.

## Verification

Clean install and checks on the final tree, Node 24.24.0, pnpm 12.15.0, one CPU core: `typecheck`, `lint`, `format:check`, `check:todos`, `check:links`, `test:lint-fixtures`, `test:scripts`, `docs:api`, `audit:prod`, `audit:all`, the web build and `test:coverage` (107 files, 2,155 tests; 98.3% statements, 94.25% branches) exit 0. The browser determinism suite (71 tests) and `compare:fuzz-digests` pass in a substitute Chromium (`@sparticuz/chromium`).

End-to-end, same substitute Chromium, throwaway config: 43 of 44 pass. The browser latency guard of `race.spec.ts` (250 ms) failed at 364 ms. Three alternating runs of that spec gave, for 8.3.5, p95 172, 504 and 298 ms, and for 8.4.2, 381, 146 and 546 ms: the machine, not the upgrade. The server-only spec passes (p95 1.8 ms).

**Not run:** Playwright's own Chromium, GitHub CI, husky, commitlint, Windows, the Vite dev server with `--host` on a network.

## Follow-ups

- After the merge: PR and commit cells for M5-T09 to M5-T11; re-upload the four Project files.
- M5-T12, then the re-review (Prompt F2), then the tag `m5-complete`. Record the deferral of M5-T13 if it is not done first.
