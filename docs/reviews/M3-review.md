# M3 Local Solo Client: milestone review

- Date: 2026-11-28
- Scope: snapshot `minesweeper-20261128-1617-gitstate.zip` (whole repository plus `GIT_STATE.txt`, generated 2026-11-28T09:17:04Z). `HEAD` and `origin/main` are both `f39fced` (PR #38, M3-T08). The working tree has two uncommitted changes: `ROADMAP.md` and `docs/workflow/sessions/2026-11-28-M3-T08.md`. The uploaded `ARCHITECTURE.md`, `DECISIONS.md`, `ROADMAP.md` and the milestone file are identical to the snapshot's.
- Reviewer: Claude, in a new conversation that wrote none of the M3 work, using the `/requesting-code-review` checklist. No subagent tool was available, so I reviewed in passes: (1) acceptance criteria per task, (2) package boundaries, canonical names, TODOs, TSDoc, (3) a clean-install run of every check this sandbox can run, (4) a read of the session, input, store, screen, accessibility and e2e code, (5) consistency of code against `ARCHITECTURE.md`, `DECISIONS.md`, `README.md`, `DEVELOPMENT_GUIDE.md`. Read-only: nothing in the repository was changed. Everything ran in a scratch copy.
- Verdict: **no blocking finding. The code is sound and CI is green on the merge commit. Do not tag `f39fced` itself**: the close-out is not in git (I1), and four documents still carry statements that the merge made false (I2). Land them in a docs-only close-out PR, as M0, M1 and M2 did, then tag its squash commit `m3-complete`. The three things you asked me to look at are in section 4.

## Status after the review was accepted (2026-11-28)

The developer accepted the review and decided: apply M3-T09, M3-T10 and M3-T13 in the review conversation (Prompt F1); do M3-T11 before the tag `m3-complete`; and fix the multi-message announcement (M2) if it contradicts no document and costs nothing, otherwise document it. It contradicts no document and costs nothing (no timer, no queue), so it was fixed as **M3-T15**. Result: M3-T09, M3-T10, M3-T13 and M3-T15 are done in one pull request (`chore/m3-review-followups`); M3-T11, M3-T12 and M3-T14 stay `Not started`, because each needs a real browser or a person. I1, I2, I5, M1, M2, M6 and M7 are addressed by the four done tasks; I3 waits for M3-T11, I4 for M3-T12, M3 for M3-T14; M4 and M5 stay open as written (ADR-010 and M10-T05).

## 1. Evidence: the checks I ran

Clean install in a scratch copy: Node 24.22.1 (from the npm registry; the sandbox's own Node is 22), pnpm 12.15.0, `pnpm install --frozen-lockfile --ignore-scripts`.

| Command | Result |
|---|---|
| `pnpm typecheck` | exit 0 (includes `apps/web` tests and `e2e/`) |
| `pnpm lint` | exit 0, no output, so no warnings either |
| `pnpm format:check` | all files formatted |
| `pnpm check:todos`, `pnpm check:links` | both `ok` |
| `pnpm test:lint-fixtures` / `pnpm test:scripts` | 78 / 15 pass, 0 fail |
| `pnpm docs:api` | exit 0, no warning |
| `pnpm audit:prod` | no known vulnerabilities |
| `pnpm test:coverage` | 56 files, **1,264 tests passed** (the number the M3-T08 log and `ARCHITECTURE.md` give). Engine 100% in all columns. `apps/web`: 98.8% statements, 96.5% branches overall; `main.tsx` 0% (mounts the app, no test), `App.tsx` 95.8% branches, `PlayScreen.tsx` 93.1%, `presets.ts` 50% branches |
| `pnpm --filter @minesweeper/web build` | OK, JS 257.8 kB (81.3 kB gzip), CSS 16.2 kB |
| `pnpm test:browser`, `pnpm compare:fuzz-digests`, `pnpm test:e2e` | **Not run.** No Chromium here (the same limit as the M2 review). The evidence is CI: run 46129502125 for #38 on `main`, `completed success`, 1m47s, and `ci.yml` has the Chromium install, `test:browser`, the digest comparison and `test:e2e` as steps with no `continue-on-error`. I did not read the log, only the job's conclusion |

Mechanical checks:

- **Package boundaries.** No file in `apps/web` imports `@minesweeper/protocol` or anything in `apps/server`. Imports of `@minesweeper/engine` are types, plus three values: `createGame` and `MAX_REPLAY_COMMANDS` (only in `LocalSession.ts`) and `PRESETS` (the store and `presets.ts`, allowed by the M3-T02 convention). `createGame`, `new Game(` and `replay(` appear in no screen or component. Pass.
- **Canonical names.** The table in `ARCHITECTURE.md` is unchanged since M3-T02 and the code agrees: `GameSession`, `PlayerAction`, `LocalSession`, `SystemClock`, `BoardRenderer`, `CanvasBoardRenderer`, `InputController`, `StatsStore`, `Clock` all exist with the names and shapes given. The three interface growths (`isStuck()`, `setCursor()`, `replayLog()`) were each approved and are written in the milestone file. Pass.
- **TODOs.** None in `apps/web`, `e2e/` or the config files, and `check:todos` agrees. Pass.
- **TSDoc.** A scan of `apps/web/src` found 91 exported declarations, all with a doc comment. Four helpers in `stats/statsData.ts` (`addResult`, `summarize`, `serializeStats`, `parseStats`) have no `@example`, which is only required in `engine` and `protocol`. The lint rule for `apps/*` is `warn` until M5-T03 and printed nothing.
- **Mine data (rule 8, D-14).** `describeEvent` never reads `GameLost.mineIndex`. The store keeps a replay log (commands only), the stats blob holds numbers only, and the board draws mines only when the view carries `exposedMines`. Nothing in M3 can leak a position in a race; M5 is where that is tested.
- **Dates, PRs and SHAs** of the eight M3 rows in the working-tree `ROADMAP.md` match `GIT_STATE.txt` (#31 `ce451d6` to #38 `f39fced`, 2026-11-24 to 2026-11-28). History is linear, 0 merge commits, branch protection unchanged (`ci` required, linear history, `enforce_admins`).

## 2. M3 acceptance criteria

| Criterion (milestone handoff, item 6) | Verdict | Evidence |
|---|---|---|
| Pick a preset, play to a win or loss | **Met** | `App.test.tsx` flow tests (plain and StrictMode); the Playwright mouse win in CI |
| Play with mouse and keyboard; keyboard-only works | **Met** | `InputController.component.test.tsx` (keyboard win in jsdom); the Playwright keyboard-only win, green in CI |
| See time and mines remaining | **Met** in tests | `PlayScreen` HUD tests; not seen in a browser by anyone on record (I3) |
| Restart | **Met** | R, Shift+R, buttons; leak tests count sessions, intervals and listeners over 30 restarts |
| See persisted best times | **Met** in jsdom | `LocalStorageStatsStore` tests; real `localStorage` never used (M5) |
| CI runs the smoke test | **Met** | `ci.yml` step, run 46129502125 green |
| M3-T03: "manual check on an expert board is smooth" | **No record** | I3 |
| M3-T05: "a manual play-through works for all three presets" | **No record** | I3 |
| M3-T08: tag after review | Pending | this review, then I1 |

Review Focus cases that M3 can touch: #1 (no-op commands do not throw; the controller never sends an action that cannot act, and `LocalSession` ignores dispatch after the end) and #2 (before start, after the end, stuck, after dispose) are pinned in `LocalSession.test.ts` (37 tests, including the 100,000-dispatch stuck case). #4 (config extremes) is covered in `LocalSession` (bad config and bad seed throw, session stays not started). #3 and #5 belong to M4 to M6.

## 3. Findings

### Blocking

None.

### Important

**I1. The M3 close-out is not in git and there is no `m3-complete` tag.**

- **What.** `GIT_STATE.txt` lists ` M ROADMAP.md` and ` M docs/workflow/sessions/2026-11-28-M3-T08.md`. The snapshot's `ROADMAP.md` shows M3-T08 `Done` with `#38`, `f39fced`, 2026-11-28, which can only exist after the merge, so `main` does not have those cells (an inference: the snapshot has no `.git`, so I cannot show the diff). `README.md` still says "M3 Local solo client has started" and "M3 is complete and waits for its review". This is the same state as M2's N3.
- **Fix.** Task M3-T09 below: a `[chore]` close-out PR (`docs: close out M3 [chore]`, branch `chore/m3-closeout`), then tag its squash commit, as `m1-complete` and `m2-complete` sit on their close-out commits. The tag is your step.

**I2. Statements that the merge of #38 made false, and one that was never true after M3-T08.**

- **CI evidence.** `DECISIONS.md:243` says GitHub CI was not checked and that "whether the first CI run of the e2e step passes is the first real test". Run 46129502125 passed. Replace with the run, its date and conclusion, and say, as `ARCHITECTURE.md` does for M2, that only the job's conclusion was read. The "Limits (1)" bullet of "Accessibility and end-to-end tests" in `ARCHITECTURE.md` says the Playwright specs were run by the developer, not the author; add that CI ran them. The "reported, not seen" sentence stays true for the developer's local run.
- **Restart keys on the window.** `DEVELOPMENT_GUIDE.md:252` (the M3-T06 test bullet) still says the tests press keys "on the window". The restart handler is on the game region since M3-T08. `src/input/restartKeys.ts` lines 1 to 3 say the keys are "handled on the window ... whatever has the focus", which is the opposite of the decision of 2026-11-27 and of the TSDoc a few lines below it in the same file. `restartKeys.test.ts` (header, and `attachRestartKeys(window, ...)` at line 12) still uses the window as its target. The tests are valid for the function, but the header describes a design that was removed.
- **Fix.** Task M3-T10 below. Comments and docs only.

**I3. Two acceptance criteria that only a person can meet have no record.**

- **What.** M3-T03 asks for "a manual check on an expert board is smooth" and M3-T05 for "a manual play-through works for all three presets". The session logs of M3-T03 to M3-T08 all say "not verified in a real browser", and none records that you did it afterwards. The Playwright run covers Beginner with a fixed seed and nothing else. Nothing has shown the layout, the dark theme, the focus ring or an expert board at a real window width, in any document. `DEVELOPMENT_GUIDE.md` has the checklist (the "Playing the app by hand" bullet).
- **Fix.** Task M3-T11 below (a manual check, not code). It needs you, not me.

**I4. After a click on non-interactive content inside the game, `R` stops working.**

- **What.** `GameRegion` is a plain `<section>`. In a browser, a click on something that cannot take the focus moves it to `body`, which is outside the region. The decision of 2026-11-27 accepted this for the empty page background. But the same happens on a click inside the region: on the result screen the finished board is a `role="img"` canvas that is not focusable, and the stats, the HUD and the hint are text. A player who clicks the finished board and then presses R gets nothing, while the hint right there says "Press R for a new board", with no mention of the condition. `docs/a11y-findings.md` O1 says the hint exists as if that settled it. This is from reading the code (`App.tsx:GameRegion`, `RestartHint.tsx`); I could not run it in a browser, and jsdom does not move focus on a click, so no existing test can see it.
- **Fix.** Task M3-T12 below: give the region `tabIndex={-1}` (a click inside then focuses the region, and the listener stays scoped, so WCAG 2.1.4 is still met), remove the focus outline for that element, and add an e2e check that clicking the finished board and pressing R starts a new game. The code change is two lines; the proof needs Chromium.

**I5. `apps/web` has no coverage threshold.**

- **What.** `vitest.config.ts` sets thresholds for `packages/engine/src/**` only, with a comment saying to add an entry for each package "when it does" have real code. `apps/web` now has about 4,000 lines of source and 94% to 100% coverage in every folder, so a future task could drop it without CI noticing.
- **Fix.** Task M3-T13 below: add an entry for `apps/web/src/**` set just under today's numbers (90% statements, 85% branches, 95% functions, 90% lines; `main.tsx` is the one uncovered file). One edit to the config, explained in the PR.

### Minor

**M1. `BoardCanvas` TSDoc is out of date.** The `@remarks` end with "Keyboard play and screen-reader support arrive with M3-T04 and M3-T08; for now the canvas has a name only." Both arrived, and the component now has `interactive`, `label`, `canvasId` and `describedBy`. (Folded into M3-T10.)

**M2. Two messages of one command: only the last is spoken.** The winning reveal produces `cellsRevealed` then `gameWon`, and a losing chord produces `cellsRevealed` then `gameLost`. `PlayScreen` calls `announce` for each, and `AnnouncerProvider` sets one message state, so two calls in the same tick batch into one render and the first is lost. In practice the player hears "You cleared the board in 12.3 seconds" or "You hit a mine. Game over." and not "Opened 14 cells." before it. That is probably what you want at the end of a game, but it is by accident and nobody decided it, and it applies to any future event pair. From reading the code, not run. If you want it on purpose, add one test and one sentence to `docs/a11y-findings.md` R2; if not, queue the messages. Listening with a screen reader (section 4) is the real check.

**M3. The end-to-end suite has no loss and no persistence.** The four browser specs are a mouse win, a keyboard win, the skip link and the scoped R. Nothing in a browser covers a loss, a retry, the "Your records" table, or a reload keeping the numbers, and the real `localStorage` of Chromium is used by nothing (both M3-T07 and `DECISIONS.md` say so). The jsdom tests are thorough, so this is a gap in kind, not in logic. Task M3-T14, after I4 so the two share a Chromium session.

**M4. The exploded mine is not marked.** Known and logged (`docs/a11y-findings.md`, M3-T03 note): after a loss the board shows every mine except the one that ended the game. It needs a change to `GameView` or to the `BoardRenderer.render` signature and touches D-14 in a race. Not a task for M3. Put it on the agenda of ADR-010 (M4-T03), where D-14 is settled, and say so in `M4-mode-framework-ghost-race.md`.

**M5. The records table dash.** Open and minor, already in `docs/a11y-findings.md`. Leave it for M10-T05.

**M6. `README.md` status paragraph.** It narrates M3 task by task in one 900-character sentence. Replace with "M0 to M3 done and tagged" in the close-out PR. (Folded into M3-T09.)

**M7. `docs/a11y-findings.md` R1 and O2 are labelled Major.** That is right, but the file's summary says "7 open", and O1 (closed) and several "Pass" rows sit in the same tables. Count the open ones in the summary: R1, O2 (Major), and P1, P2, P3, O3, U2, R2, R3 (Minor) is nine, not seven. Fix the count in M3-T10.

## 4. The three things you asked me to look at

**1. The "not verified" items (screen readers, the real `:focus-visible`).**
They are correctly labelled everywhere and nothing claims otherwise; I found no sentence that says a screen reader was used. What the repository can prove, it does: the Playwright keyboard test reads the cursor from the live region, so "a key moves the cursor and the region says where" is checked in real Chromium in CI. What it cannot prove: that NVDA, JAWS or VoiceOver read a polite live region while the focus is on a `role="application"` element, which is the main risk (many screen readers pass keys to an application and may or may not announce the region), and the `:focus-visible` rule that decides whether the ring shows on arrival. The e2e start-up test (`openBeginner`, keyboard) does click through that path in Chromium and passes, which is some evidence for `:focus-visible` after a keyboard start in Chrome only. Verdict: **not a reason to hold the tag**. M3's acceptance asks for keyboard-only play and a CI smoke test, and both are met. Do the screen reader pass (M3-T11, second half) before M10-T05 plans any redesign, as `docs/a11y-findings.md` says.

**2. The self-review in place of a subagent review.**
It was done and was careful about code: I found no defect in `InputController`, `LocalSession`, the store or the announcer functions that the author's eight mutation checks and tests missed. It missed documentation drift, which is what a fresh reader catches first: I2 (a comment and a guide paragraph that contradict the decision of the same task) and M1 (a TSDoc that is a milestone out of date) were all written or left by M3-T08. So the self-review was adequate for correctness and weak for consistency. This review is the real `/requesting-code-review` for M3 that the milestone file asks for at its end; no further review of M3-T08 is needed beyond the F2 re-review of the follow-ups.

**3. The two open Major findings in `docs/a11y-findings.md`.**
- **O2 (touch target size).** Correctly classified and correctly owned by M10-T04 (ADR-015), where touch controls are decided. The milestone says "no touch support yet". It does fail a WCAG 2.2 criterion that is AA in 2.2 but not in 2.1, which the file states. Not an M3 defect; keep it in M10-T04's handoff. Confirm that `M10-polish-alpha.md` names it (I did not open that file).
- **R1 (`role="application"`).** The decision is reasoned and reversible (a mirrored offscreen grid is the fallback, written down). It is "Major until tried" and cannot be settled from a sandbox. Keep it Major, owned by M3-T11 (a real screen reader) and then M10-T05.

## 5. Proposed follow-up tasks (to add to `ROADMAP.md` under M3)

| ID | Title | Covers | Size | Doable in this conversation (Prompt F1)? |
|---|---|---|---|---|
| M3-T09 | M3 close-out: tracker cells, session log, README status, CHANGELOG, review on record | I1, M6 | docs only | **Yes** (done) |
| M3-T10 | Fix documentation drift after M3-T08: CI evidence, `restartKeys.ts` header, `DEVELOPMENT_GUIDE.md:252`, `BoardCanvas` TSDoc, a11y finding count | I2, M1, M7 | comments and docs, no behavior | **Yes** (checks: `format:check`, `lint`, `check:links`, `docs:api`; no test changes needed) |
| M3-T13 | Coverage threshold for `apps/web` | I5 | one config edit | **Yes** (I can run `test:coverage` and show it passes, and show it fails when a threshold is raised above today's value) |
| M3-T11 | Manual check: expert board, three presets, both themes, and a screen reader pass of the board and live region; record the result in `docs/a11y-findings.md` | I3, section 4.1 | a person with a browser | **No**: needs a real browser and a screen reader |
| M3-T12 | `GameRegion` takes the focus on a click inside it, so R keeps working; e2e check | I4 | two lines plus an e2e test | **No**: the behavior can only be shown in Chromium; run it in its own conversation or with your local `pnpm test:e2e` |
| M3-T14 | E2E: a loss, a retry, and the records surviving a reload in real `localStorage` | M3 | one spec file | **No**: needs Chromium |

Notes on feasibility, as Prompt F1 asks me to be plain: three tasks are feasible here (M3-T09, M3-T10, M3-T13), none needs a decision from you, none needs a tool I cannot run. M3-T09 and M3-T10 can be one pull request with M3-T13, as rule 1 of `CLAUDE.md` allows (`chore/m3-review-followups`, "up to about five tasks, each small"). Order: M3-T10 and M3-T13 first, then M3-T09 last so the close-out records them. The tag goes on the squash commit of that PR once the F2 re-review has passed, or earlier if you prefer to tag after the docs-only PR alone, as M2 did.

Two decisions that are yours and that I did not take: whether M3-T11 must happen before `m3-complete` (my view: no, but do it before M10-T05, and write in the PR that M3's two manual criteria were checked on a date), and whether the multi-message behavior in M2 is intended (a one-line answer closes it).

## 6. What this review did not check

- Anything in a real browser: layout, themes, the ring, `:focus-visible`, performance of the expert board, the Playwright specs (their CI result was read, not the log).
- Any screen reader.
- The contrast ratios by eye; I read that they are computed by tests and that those tests pass.
- `M10-polish-alpha.md` and `M4-mode-framework-ghost-race.md` for the hand-offs I propose; `M5-first-networked-race.md` for the `replayLog()` note (the milestone file says it is there).
- The GitHub repository state (archived flag, open issues) of `@playwright/test` and the new packages, as the earlier tasks also did not.
