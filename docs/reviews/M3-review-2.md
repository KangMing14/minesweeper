# M3 Local Solo Client: re-review

- Date: 2026-12-01
- Scope: snapshot `minesweeper-20261130-2216-gitstate.zip` (whole repository plus `GIT_STATE.txt`, generated 2026-11-30T15:16:09Z). `HEAD` and `origin/main` are both `5016987` (PR #42, M3-T11). The working tree has two uncommitted changes: `ROADMAP.md` and `docs/workflow/sessions/2026-11-29-M3-T11.md`. The uploaded `ARCHITECTURE.md`, `DECISIONS.md`, `ROADMAP.md` and the milestone file are byte-identical to the snapshot's (same sizes as the copies in the snapshot).
- Reviewer: Claude, in a conversation that wrote none of the M3 work, following the `/requesting-code-review` checklist. No subagent tool was available, so this is an inline review, as the first one was. The first review is `docs/reviews/M3-review.md` (2026-11-28, `f39fced`). Read-only: nothing in the repository was changed; everything ran in a scratch copy.
- Verdict: **not ready to tag `5016987`. No blocking finding, no code defect.** Every check that can run here is green, and all 12 findings of the first review are resolved, except two that were left open on purpose (M4, M5). One thing stands between this tree and the tag: the M3-T11 close-out is not in git (N1), the same state the first review found for M3-T08. Land it in a docs-only close-out PR, then tag that squash commit `m3-complete`.

## 1. Resolution table (first review)

| ID | Finding | Status | Evidence |
|---|---|---|---|
| I1 | M3 close-out not in git, no tag | **Resolved for M3-T01 to T10, T12 to T15; recurs for M3-T11 (N1)** | M3-T09 (PR #39) committed the M3-T08 cells and the review. Every M3 row in `ROADMAP.md` matches `GIT_STATE.txt` (T01 #31 `ce451d6` to T08 #38 `f39fced`; T09, T10, T13, T15 #39 `185bb03`; T12 #40 `5d26a70`; T14 #41 `d52f6f6`; dates agree). `docs/reviews/M3-review.md` exists (137 lines). The task count is 97 everywhere: `grep -rn "90 tasks"` finds only the M3-T09 acceptance text itself. No `m3-complete` tag yet, as intended |
| I2 | Statements the merge made false | **Resolved** | `DECISIONS.md` has no "first real test" sentence (grep: no match) and records run 46129502125 with "only the job's conclusion was read". `restartKeys.ts` lines 1 to 4 now say the app attaches the handler to the game region and that there is no listener on the window. `restartKeys.test.ts` lines 3 to 6 say `window` is only "a handy `EventTarget`". `DEVELOPMENT_GUIDE.md:253` says the same and that the app uses the region. The `ARCHITECTURE.md` "Accessibility and end-to-end tests" limits cite CI run 46129502125 |
| I3 | No record of the two manual acceptance criteria | **Resolved, with limits** | `docs/workflow/sessions/2026-11-29-M3-T11.md` lines 45 and 31: the three presets were played with mouse and keyboard and recorded as done on 2026-11-29 and 2026-11-30; expert smoothness is "the developer reports smooth". `docs/a11y-findings.md` line 5 and the "Results of M3-T11" section record browser (Brave 1.100.58, Windows 11) and one NVDA pass. R1 stays open with a reason (role and mode not written down), which M3-T11's acceptance allows. The limits are honest in the file: NVDA browser uncertain, developer not fluent, window width not recorded |
| I4 | `R` stops working after a click inside the game | **Resolved** (proof is CI, not run here) | `App.tsx:63` `<section ref={setRegion} aria-label="Game" tabIndex={-1} className="outline-none">`. `App.test.tsx:384` and `:388` assert `tabindex="-1"` on the play and the result region. `README.md:60` states the condition. CI run 46244501378 (PR #40) `success`. A side effect is logged as O7 (blank areas) |
| I5 | No coverage threshold for `apps/web` | **Resolved** | `vitest.config.ts:94-99` has `'apps/web/src/**/*.{ts,tsx}'` with 95 / 90 / 95 / 95. `pnpm test:coverage` exit 0 below. `DEVELOPMENT_GUIDE.md:190` documents it. These numbers are stricter than the 90 / 85 I proposed and match the engine's |
| M1 | `BoardCanvas` TSDoc out of date | **Resolved** | `grep "arrive with M3"` in `BoardCanvas.tsx`: no match; lines 70 to 71 describe `interactive`, `label`, `canvasId` |
| M2 | Two messages of one command, only the last heard | **Resolved** | `Announcer.tsx:46,61` join the messages of one tick in order and drop an identical neighbor. `Announcer.test.tsx` has 12 tests. R2 in `docs/a11y-findings.md` is updated. NVDA heard the win message once (R2 row), so the longer message was not reported as noisy |
| M3 | E2E has no loss, no persistence | **Resolved** (proof is CI) | `e2e/loss-retry-records.spec.ts`: 8 specs (5 literal `test(` plus the retry pair and the junk loop of 3). Helpers `e2e/support/losingPlan.ts` and `losingPlan.spec.ts` (4). CI run 46271262427 (PR #41) `success`. Whole e2e suite is 25 specs, as `ARCHITECTURE.md` says |
| M4 | Exploded mine not marked | **Open, as written** | Still in `docs/a11y-findings.md`; `grep -i exploded docs/milestones/M4-mode-framework-ghost-race.md` finds nothing, so the agenda note I asked for (ADR-010) was not added. See N2 |
| M5 | Records table dash | **Open, as written; now U3** | Confirmed with NVDA in M3-T11 (it skips the dash). Proposed fix is small (a hidden "none yet"); see N3 |
| M6 | README status paragraph | **Partly resolved** | The paragraph was replaced, but line 7 of `README.md` is still one 798-character sentence list of tasks and follow-ups, not "M0 to M3 done and tagged". It will be rewritten anyway by the close-out (N1) |
| M7 | Wrong count of open a11y findings | **Resolved** | Summary says 13 open, 2 major, 11 minor. I counted the table rows that are not Pass or closed: P1, P2, P3, O2, O3, O6, O7, U2, U3, U4, R1, R2, R3 = 13. Major: O2 and R1 = 2. Correct |

The three questions in section 4 of the first review (the "not verified" items, self-review versus subagent, the two Major accessibility findings) need no new answer: O2 stays with M10-T04 and R1 with M10-T05, and M3-T11 has now done the first NVDA pass that I asked for.

## 2. Evidence: the checks I ran

Clean install in a scratch copy: Node 24.22.1 (npm package `node`; the sandbox's own Node is 22), pnpm 12.15.0, `pnpm install --frozen-lockfile --ignore-scripts` (exit 0, 4.8 s).

| Command | Result |
|---|---|
| `pnpm typecheck` | exit 0 (`tsc -b`, then tests and tooling, `apps/web` tests and `e2e/`) |
| `pnpm lint` | exit 0, no output |
| `pnpm format:check` | "All matched files use Prettier code style!" |
| `pnpm check:todos` / `pnpm check:links` | `ok` / `ok` |
| `pnpm test:lint-fixtures` | 78 pass, 0 fail |
| `pnpm test:scripts` | 15 pass, 0 fail |
| `pnpm audit:prod` | "No known vulnerabilities found" |
| `pnpm docs:api` | exit 0, no warning (TypeDoc, engine and protocol) |
| `pnpm test:coverage` | exit 0. **56 files, 1,281 tests passed** (1,264 at the first review; 17 more since, which I did not attribute task by task). All files 98.83% statements, 96.47% branches, 99.57% functions, 99.55% lines. `apps/web/src` root folder 94.36 / 90.69: only `main.tsx` is at 0% (mounts the app). `App.tsx` 95.83% branches, `PlayScreen.tsx` 93.1%, `presets.ts` 50% branches. All thresholds, including the new `apps/web` one, hold |
| `pnpm --filter @minesweeper/web build` | exit 0. `index.html` 0.45 kB, CSS 16.27 kB (4.19 gzip), JS 258.01 kB (81.39 gzip) |
| `pnpm test:browser`, `pnpm compare:fuzz-digests`, `pnpm test:e2e` | **Not run.** `playwright install chromium` fails here ("Failed to download Chrome for Testing 158.0.8127.18"; the network blocks it). The evidence is CI: the last five runs of `ci` on `main` are all `success` (46129502125, 46220120229, 46244501378, 46271262427, 46363635629; the last is for `5016987`, 1m55s). I read the conclusions from `GIT_STATE.txt`, not the logs |

I did not re-run the three threshold experiments that M3-T13 reports (red at 100%, green at 95/90, red without the screen tests). I read the config and ran the green case only, so those two numbers (72.5% and 70.1%) are the author's.

## 3. Git state (the blocking items of the first review)

| Check | Result |
|---|---|
| `origin/main` equals `HEAD` | Yes, both `5016987e86...`. The file warns to run `git fetch` first; I cannot tell whether that was done, but the two values agree with the CI list |
| Linear history | **Pass.** "merge commits reachable from HEAD: 0". The 40-line first-parent list is one squash commit per PR, `#1` to `#42` in order |
| Tags | `m0-complete` on `0606c99`, `m1-complete` on `d8c91eb`, `m2-complete` on `9ee9955`: each on the docs-only close-out commit, and each an annotated tag (the tag object differs from the commit). **No `m3-complete`**, which is correct today. The file lists local tags; it does not show that they are pushed |
| Branch protection of `main` | **Pass, unchanged.** Required check `ci` (strict, so a branch must be up to date), linear history required, `enforce_admins` true, force pushes and deletions off, conversation resolution required. `required_approving_review_count` is 0 and signatures are not required: acceptable for a one-developer repository, but it means the review is a convention and not a gate |
| Working tree | **Not clean:** ` M ROADMAP.md`, ` M docs/workflow/sessions/2026-11-29-M3-T11.md`. See N1 |
| Tracker cells versus history | All 15 M3 rows agree with the first-parent list (PR number, short SHA, date). M3-T11's row says `#42`, `5016987`, 2026-11-30, which matches the top commit, and which can only be written after that merge |

## 4. The follow-up changes: acceptance criteria and new problems

| Task | Met its own criteria? | Notes |
|---|---|---|
| M3-T09 close-out | **Yes** | Rows match `GIT_STATE.txt`; review committed; no stray "90 tasks". Its closing note "the tag waits for M3-T11" was honoured |
| M3-T10 doc drift | **Yes** (end state checked) | Each of the five statements of I2 and M1 is gone (table above). The criterion "`git diff` of `*.ts` shows comments only" cannot be shown: the snapshot has no `.git`. The end state is consistent with it, and CI was green |
| M3-T11 manual check | **Yes, with honest limits** | Criteria (T03 expert smooth, T05 three presets) recorded with dates; R1 kept open with a reason. The check found four minor items (O6, O7, U3, U4). It has a weakness it states itself: NVDA's browser and mode are unknown, so R1 and U2 stay open |
| M3-T12 region focus | **Yes** | Implementation and jsdom tests as required; e2e specs in `smoke.spec.ts` (click the finished board, the result text and the HUD, then R). The M3-T11 check exercised the case and found the side effect O7 |
| M3-T13 coverage | **Yes** (green case re-run) | Config as the task says; documented in two places |
| M3-T14 e2e | **Yes** (CI) | Uses two seeds on purpose so that a retry that draws a new seed fails; one place where the task text and the code differed (`planWin` has no mine facts) is stated and handled with `planLoss`. No retries in Playwright |
| M3-T15 announcements | **Yes** | Fix in `Announcer.tsx` only; 12 tests; the e2e assertion was changed from "starts with" to "ends with", and was first run in CI |

I read the changed code for new problems (`Announcer.tsx`, `App.tsx` `GameRegion`, `restartKeys.ts`, the new e2e files, the config) and found no defect. The new findings are all about the repository's process and documents.

## 5. New findings

### Blocking

None.

### Important

**N1. The M3-T11 close-out is not in git, so `5016987` cannot carry the tag.**

- **What.** `GIT_STATE.txt` lists ` M ROADMAP.md` and ` M docs/workflow/sessions/2026-11-29-M3-T11.md`. The `ROADMAP.md` row of M3-T11 holds `#42`, `5016987` and `2026-11-30`, which exist only after the merge of PR #42, so `main` cannot contain them (an inference: the snapshot has no `.git`, so I cannot show the diff). The session log itself says "After the merge: the PR, commit and date cells of M3-T11; the tag". This is the third time in a row (M2 N3, M3 I1, now), and each time the cure was a docs-only close-out PR with the tag on its squash commit.
- **Fix.** One `[chore]` PR, `docs: close out M3 [chore]`, branch `chore/m3-closeout`, with: the two uncommitted files as they are; this review (`docs/reviews/M3-review-2.md`); a `CHANGELOG.md` entry that says what happened to the first review's 12 findings (as `M2 close-out (re-review)` did); the README status paragraph rewritten as "M0 to M3 done and tagged" (M6); and `ROADMAP.md` unchanged otherwise. Tag the squash commit `m3-complete` and push the tag, as for `m2-complete`. Do not tag `5016987`.

### Minor

**N2. The exploded-mine note never reached the M4 file (first review M4).**
`docs/milestones/M4-mode-framework-ghost-race.md` has the two mine outputs (`exposedMines`, `mineIndex`) in the ADR-010 guidance (line 55) but no mention of marking the mine that ended the game, which needs a change to `GameView` or the `BoardRenderer.render` signature and is a D-14 question in a race. Add one sentence to M4-T03's guidance so the ADR settles it. Put it in the close-out PR (N1).

**N3. The proposed follow-ups of M3-T11 are not on the roadmap and nobody has decided about them.**
The session log (lines 48 to 56) lists O6 (a second focus frame on the board), O7 (blank areas and `R`), U3 (the dash, "none yet"), U4 (copy of "Mines left" and "3BV") and two items for M10. None is a task in `ROADMAP.md`. The log asks the developer whether any should be done before the tag. My view: none is a reason to hold the tag. O6 and O7 are side effects of M3-T08 and M3-T12 that a player can see, but they are minor and already logged with causes. Put them in the M10-T05 handoff (they are in `docs/a11y-findings.md`) or give U3 a small task of its own. The decision is the developer's.

**N4. Evidence for the browser-level tasks is CI conclusions only.**
M3-T12, T14 and T15 rest on runs of `pnpm test:e2e`, `pnpm test:browser` and `pnpm compare:fuzz-digests` that I could not repeat. I read only the job conclusions, as the earlier reviews did. This is a limit of this review and not a finding about the code.

**N5. README status is still a long task list (first review M6, partly).**
Covered by the fix of N1.

### Observations, no action

- `required_approving_review_count` 0: fine for a solo project (section 3).
- The a11y findings that the manual check added (O6, O7, U3, U4) are minor, have causes, and belong to M10-T05; they do not change the M3 acceptance criteria.
- `CHANGELOG.md` lists the M3 entries in the order they were merged (T11, T14, T12, T09, T13, T15), not by task number. Harmless.

## 6. Is M3 ready to tag?

**Not at `5016987`; ready after one docs-only PR.** The code is sound: 1,281 tests pass, every static check is green from a clean install, the production build works, CI is green on every merge since the first review, history is linear, and branch protection is as it was. The first review's 12 findings are resolved except M4 and M5, which were left open on purpose and are logged (M4 needs the one-sentence note of N2). The two acceptance criteria that needed a person are recorded with dates. What is missing is the same as last time: the M3-T11 tracker cells and session log, and this re-review, are not in git (N1). Land the close-out PR, then tag its squash commit `m3-complete`. N3 is a decision for you, and it does not block the tag.

## 7. What this review did not check

- Anything in a real browser, any screen reader, and the Playwright specs (no Chromium; their result is the CI conclusion).
- The log of the CI runs (only the conclusions) and whether the tags are pushed to `origin`.
- The three threshold experiments of M3-T13 beyond the green run, and the claim that M3-T10 changed comments only (no `.git` in the snapshot).
- `M5-first-networked-race.md` for the `replayLog()` note, and `M10-polish-alpha.md` for the touch-target handoff beyond a search for the keywords.
