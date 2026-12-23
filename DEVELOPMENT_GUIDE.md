# Development Guide

How to work in this repository. Spec section 7 is the source for the rules; this guide is the practical version. If this guide and an ADR disagree, the ADR wins.

Contents: [Getting started](#getting-started), [The task loop](#the-task-loop), [Skills](#skills), [Git workflow](#git-workflow), [Tooling and enforcement](#tooling-and-enforcement-m0-t03), [Tests, API docs and CI](#tests-api-docs-and-ci-m0-t04), [Keeping the documents current](#keeping-the-documents-current).

## Getting started

Requirements: Git, Node 24 LTS (`>=24.15.0`, see `.nvmrc`) and pnpm, which Corepack provides at the exact version pinned in `package.json`.

```bash
git clone https://github.com/KangMing14/minesweeper.git
cd minesweeper
corepack enable
pnpm install --frozen-lockfile
git config core.hooksPath      # must print .husky/_ ; if it prints nothing, run: pnpm prepare
pnpm typecheck && pnpm lint && pnpm test
```

**Windows note.** If `npm i -g pnpm` blocks its install script and `pnpm` then fails to start, use `corepack enable`, or install with `npm install -g --allow-scripts=pnpm pnpm@12.15.0`.

## The task loop

One task is one conversation, one branch and one pull request (spec section 7; the per-task loop in the master plan, section F; the developer's checklist in `docs/workflow/HOW_TO_USE.md`).

1. **Pick the task.** The first row of `ROADMAP.md` that is not `Done`. Tasks in a milestone run in numeric order.
2. **Start a conversation.** Attach the milestone file and a snapshot (`tools/snapshot.sh`), and paste Prompt A from `docs/workflow/PROMPT_TEMPLATES.md`. The assistant reads `CLAUDE.md`, the handoff package and the task, and reports any mismatch with the real code before writing anything.
3. **Implement test first.** Failing test, run it, implement, run it again (`/test-driven-development`). Use `/systematic-debugging` on any failure.
4. **Verify.** `pnpm install --frozen-lockfile && pnpm typecheck && pnpm lint && pnpm format:check && pnpm check:todos && pnpm check:links && pnpm test:lint-fixtures && pnpm test && pnpm docs:api` (`/verification-before-completion`). Do not keep per-task verification scripts in the repository: they assert the state of one moment (task counts, which files exist) and turn red when a later task changes it. A one-off check belongs in the task's own tests, or in a script deleted at close-out. The M0 scripts `tools/verify-t02.mjs` to `verify-t06.mjs` were removed in M0-T09 and remain in history (`git show 3aa4c1b:tools/verify-t06.mjs`). `tools/verify-t01.sh` stays: it checks repository settings that do not change.
5. **Branch, commit, push.** Branch `m<n>/<task-id>-<slug>`; commit `type(scope): subject [Mn-Tnn]`. Open a PR with the same title and wait for the `ci` check.
6. **Review and merge.** Run `/requesting-code-review` at the end of a milestone. Squash-merge, delete the branch, pull `main`.
7. **Close out.** Set the task's row in `ROADMAP.md` (status, PR number, commit SHA, date); update `CHANGELOG.md`, `ARCHITECTURE.md` if an interface changed, and `DECISIONS.md` (with a new `docs/adr/` file) if a decision was made; save the session log in `docs/workflow/sessions/`. When the milestone's last task is done, tag `m<n>-complete`.

If a task conflicts with an ADR, an open decision or the canonical names, stop and settle it first; do not work around it.

## Skills

Skills the project uses, and when. Each task names its own; the baseline for every task is the first two.

| Skill | Use it for |
|---|---|
| `/test-driven-development` | Every task that adds behavior or tooling: failing test first |
| `/verification-before-completion` | Before saying a task is done: run the checks, read the output |
| `/systematic-debugging` | Any failing test or unexpected behavior, before proposing a fix |
| `/requesting-code-review` | Once at the end of each milestone |
| `/using-git-worktrees` | Optional isolated workspace for a task (`.worktrees/` is git-ignored) |
| `/documentation` | Documentation tasks (M0-T05) and doc updates |
| `/architecture` | Writing ADRs |
| `/frontend-design` | UI work in M3 and M10 |
| `/accessibility-review` | The accessibility pass in M10 |
| `/deploy-checklist` | Staging and launch in M9 and M11 |
| `/testing-strategy` | Test layout (light in M0-T04) and launch testing in M11 |
| `/brainstorming` | Before any post-launch item (backlog P10-A to P10-H) |



## Git workflow

Source: spec section 7.1. Rules are enforced by GitHub settings (`tools/github/protect-main.sh`) and, from M0-T03, by hooks and CI.

### Branches
- `main` is protected and always green. History on `main` is never rewritten. No direct pushes, no force pushes, no branch deletion, linear history required. The rules apply to admins too.
- Trunk-based development: one task = one short-lived branch = one pull request.
- Branch name: `m<n>/M<n>-T<nn>-<slug>`, for example `m1/M1-T04-flood-fill`; the milestone number repeats in the task ID. Work that belongs to no task: `chore/<slug>`. Lower case and hyphens only. CI checks the name of every pull request's branch (`scripts/check-branch-name.mjs`).

### Commits
- Conventional Commits: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `ci`.
- Scope is the package (`engine`, `protocol`, `server`, `web`, `docs`); repository-wide changes may omit it.
- The task ID goes in the subject: `feat(engine): iterative flood fill [M1-T04]`. Work that belongs to no task uses `[chore]`.
- Enforced by commitlint in the `commit-msg` hook (see "Tooling and enforcement"). The check also runs on the PR title through CI from M0-T04.

### Pull requests and merging
- Open a PR from the task branch. The PR template lists the acceptance criteria, verification output and docs checklist.
- The PR title is a Conventional Commit with the task ID. Squash-merge is the only merge method, and GitHub uses the PR title as the commit subject, so each task is one commit on `main`.
- The PR is the review gate even for a solo developer: CI (required from M0-T04) and `/requesting-code-review` run here.
- Branches are deleted automatically after merge.

### Tags and releases
- Tag each completed milestone `m<n>-complete`.
- Pre-launch releases are `v0.<n>.0`; semantic versioning starts at `v1.0.0` at public launch.
- Handoff packages cite the baseline tag or commit SHA.

### Hygiene
- `.gitignore`, `.gitattributes` (LF line endings everywhere), `.editorconfig`.
- No secrets in git. `.env.example` documents variables with placeholders; real values live in host secrets.
- No generated artifacts committed: build output, TypeDoc output (`docs/api/`), coverage.
- Local worktrees live in `.worktrees/` (ignored).

### Changelog
Drafted from conventional commits at task close-out, then curated by hand.

### Maintainer setup
Run once per repository, as an admin, with an authenticated `gh`:

```bash
tools/github/protect-main.sh OWNER/REPO            # before CI exists
tools/github/protect-main.sh OWNER/REPO ci           # after the first CI run (M0-T04): also require the `ci` check
tools/verify-t01.sh --remote OWNER/REPO            # verify
```

## Tooling and enforcement (M0-T03)

Hooks give fast feedback; CI (M0-T04) is the authority.

### First-time setup

```bash
pnpm install
git config core.hooksPath      # must print .husky/_ ; if it prints nothing, run: pnpm prepare
```

`pnpm install` skips the `prepare` step (which installs the hooks) when nothing changed, so run `pnpm prepare` yourself after cloning or if `core.hooksPath` is empty.

### Commands

| Command | What it does |
|---|---|
| `pnpm lint` | ESLint over the whole repo: TSDoc syntax, doc comments on exports, dependency boundaries, engine purity |
| `pnpm format` / `pnpm format:check` | Prettier write / check (code and config files; not Markdown) |
| `pnpm check:todos` | Fails on any TODO that does not name a task |
| `pnpm check:links` | Fails on a broken relative link or `#anchor` in any Markdown file (external links are not fetched) |
| `pnpm test:lint-fixtures` | Proves each rule above fires on a known-bad sample and stays quiet on a good one |
| `pnpm typecheck` | `tsc -b` for all packages |

### Hooks

- `pre-commit` (lint-staged): ESLint, Prettier check and the TODO check on staged files, plus `tsc -b` for every package that has a staged TypeScript file.
- `commit-msg`: commitlint.
- `pre-push`: `pnpm test:affected`, which runs only the tests affected by your changes since `origin/main` (see "Tests, API docs and CI").

### Commit message rule (commitlint)

`type(scope): subject [Mn-Tnn]`

- Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `ci`. Scopes (optional): `engine`, `protocol`, `server`, `web`, `docs`.
- The subject must end with a task ID (`[M1-T04]`) or `[chore]`. GitHub's ` (#12)` suffix after a squash-merge is allowed.
- Subjects may start with an acronym (`PRNG`, `ADR-001`); the type must be lower case.
- Good: `feat(engine): iterative flood fill [M1-T04]`. Bad: `fix stuff`, `feat(engine): flood fill`, `feat(tools): ... [M1-T04]`.

### Documentation comment rules (spec section 7.2)

- Every exported class, function, interface, type alias, enum and constant needs a `/** ... */` comment. This is an **error** everywhere: in `packages/engine` and `packages/protocol`, and, since M5-T03, in `apps/*` (it was a warning there before).
- Comment syntax is checked everywhere by `tsdoc/syntax`: use `@param name - text` (with the hyphen), standard tags only (`@remarks`, `@example`, `@throws`, `@returns`, `@internal`, `@deprecated`), and close every `{@link ...}`.
- In `packages/engine` and `packages/protocol` every exported symbol also needs an `@example` with content (error, `jsdoc/require-example`). Apps do not need one. Test files (`*.test.ts`) and the protocol's test kit (`packages/protocol/test/`) are exempt from the `@example` and summary rules. A symbol that is exported only for other engine files or for tests, not through `index.ts`, is tagged `@internal`: it keeps its summary comment but needs no `@example`, and TypeDoc leaves it out. Declare and export in one statement (`export function ...`, `export const ...`): a symbol exported later with `export { name }` is only covered by the doc-comment rule, not the `@example` rule.
- In `packages/engine` and `packages/protocol` every exported declaration also needs a summary line (error, `jsdoc/require-description`): a comment that holds only `/** @internal */` fails. Put `@internal` on its own line, below the summary; `/** Helper. @internal */` on one line is not recognized as the tag and still asks for an `@example` (M1-T08).
- Not machine-enforced: `@param`/`@returns` completeness. Reviewers check it.
- Every TODO, FIXME, XXX and HACK names a task: `// TODO(M6-T04): ...`. A bare one fails the commit and `pnpm check:todos`. The scan reads code, workflow and shell files (`.ts .tsx .mts .cts .js .jsx .mjs .cjs .yml .yaml .sh`), not Markdown.

### Architecture and engine-purity rules

- `packages/engine` may import nothing project-internal and no Node built-ins. Lint bans the package names, paths into `packages` and `apps`, and `node:` imports; the compiler (`types: []`, no DOM lib, `rootDir`) rejects the rest (bare `fs`, relative paths into another package, `setTimeout`). Neither sees aliasing such as `const M = Math; M.random()`; the determinism tests of M2-T06 run with throwing stubs to catch that.
- `packages/protocol` may import only `@minesweeper/engine` and third-party packages (`zod`), no Node built-ins, and from the engine **types only**: use `import type` (M5-T01, ADR-001 and spec 4.1). `@typescript-eslint/no-restricted-imports` with `allowTypeImports` fails a value import in `packages/protocol/src`; the protocol's test files (`*.test.ts` and `packages/protocol/test/`) are exempt, so a test can compare a schema with the real engine.
- `apps/server` and `apps/web` may not import each other, by package name or relative path. `ws` is a dependency of `apps/server` only; `apps/web` has it as a devDependency for the test server of `WebSocketTransport.test.ts` and must not import it from `src` (M5-T02; a convention, not a lint rule).
- Inside `packages/engine` (tests excepted) these are errors: `Math.random`, `Date`, `performance`, `window`, `document`, `process`, and the same names through `globalThis`. Time enters only as `t` on a `Command`.

### Dependency advisories

- `ci` runs `pnpm audit:prod` on every pull request: an advisory of moderate severity or higher in a production dependency fails it. Fix by moving to the patched version, with a new pin and the 14-day rule's security exception (see `DECISIONS.md`).
- The `audit` workflow runs weekly and on demand: it prints the full report and fails on high or critical severity anywhere, including development tools.
- A moderate advisory in a development tool that has no fixed release yet is recorded in `DECISIONS.md` under "Dependency advisories" with its reason and review date, not silenced.

### Changing a rule

Add or change a fixture in `tools/lint-fixtures/cases/` and its entry in `tools/lint-fixtures/manifest.mjs` first, watch `pnpm test:lint-fixtures` fail, then change `eslint.config.js`. Fixture files use the `.fixture` extension so the normal lint ignores them; the test lints them as if they lived at the `virtualPath` given in the manifest.

## Tests, API docs and CI (M0-T04)

### Commands

| Command | What it does |
|---|---|
| `pnpm test` | Vitest, all four projects (`engine`, `protocol`, `server`, `web`), once, no watch; never needs a browser (`*.browser.test.ts` files are excluded) |
| `pnpm test:coverage` | The same with v8 coverage: terminal table plus `coverage/` (`lcov.info`, `coverage-summary.json`) |
| `pnpm test:browser` | The determinism suite in Chromium (Vitest browser mode, `vitest.browser.config.ts`); needs the browser installed once (see "Running the browser tests") |
| `pnpm test:scripts` | `node:test` tests of the cross-environment digest comparison (`scripts/compare-fuzz-digests.test.mjs`); no browser needed (M2-T10) |
| `pnpm compare:fuzz-digests` | Compares `reports/fuzz-digest/node.json` (written by `pnpm test` or `pnpm test:coverage`) with `browser.json` (written by `pnpm test:browser`); exits 1 if they differ or a file is missing (M2-T10) |
| `pnpm test:affected` | Only tests affected by changes since `origin/main` (what `pre-push` runs); the whole suite if `origin/main` is missing |
| `pnpm typecheck` | `tsc -b` for the packages, then `pnpm typecheck:tests` |
| `pnpm typecheck:tests` | Type-checks test files (`packages/*/tsconfig.test.json`, `apps/server/tsconfig.test.json`, `apps/web/tsconfig.test.json`) and `vitest.config.ts`, `vitest.browser.config.ts` and `apps/web/vite.config.ts` (`tsconfig.tooling.json`) |
| `pnpm docs:api` | TypeDoc API reference for `engine` and `protocol` into `docs/api/` (ignored by git); any warning is an error |
| `pnpm exec vitest --project engine` | Run one project; add `--watch` while developing |

### Where tests live
- Unit tests sit next to the code: `src/**/*.test.ts` (or `.spec.ts`). Shared and integration tests go in a package's `test/` directory (the `engine` determinism suite since M2-T06, server fault tests in M6). A module there that is not named `*.test.ts` is not collected by itself and is linted like source code; the runners are the `*.test.ts` files that call it.
- Golden data (known-good outputs that pin a contract, such as `prng-vectors.json`) sits in `packages/<name>/fixtures/` and is imported from tests with `import data from '../fixtures/x.json' with { type: 'json' }`; the package's `tsconfig.test.json` sets `resolveJsonModule` for it, and engine code may not read files with `node:fs`. A fixture says in its own `generatedBy` field how it was produced, and it must not be produced by the code it checks. Editing a golden value is a contract change (ADR-002), not a test fix.
- Playwright end-to-end specs live in `e2e/` (M3-T08) and are never picked up by Vitest. Browser-mode Vitest tests are different: they are `packages/*/test/**/*.browser.test.ts` files, run by `pnpm test:browser`.
- `vitest.config.ts` defines one project per package. Workspace files (`vitest.workspace.ts`) were removed in Vitest 4, so projects are declared in `test.projects`.
- Tests import workspace packages by name (`@minesweeper/engine`). Vitest resolves those names to the package **source**, so tests run on a fresh clone without `tsc -b`. TypeScript still reads types from the built output, which is why `typecheck` builds first.
- `*.test.ts` files are excluded from the `tsc -b` build of `engine` and `protocol` (they are not shipped, and those packages compile without Node types). The `tsconfig.test.json` next to each checks them instead.
- Coverage thresholds apply to `packages/engine` (M1-T07), `apps/web` (M3-T13), `packages/protocol` (M5-T01) and `apps/server` (M5-T02), the same numbers for all of them (95% statements, functions and lines; 90% branches), and `index.ts` barrels are excluded (`vitest.config.ts`). `apps/server` has had an entry since M5-T02 (`ServerSocket` is its first code). `apps/web/src/main.tsx` has no test and is the one file near 0%; the folder as a whole was at 98.3% statements and 95.1% branches when the threshold was set. `pnpm test:coverage` runs in CI, so they gate every pull request. Changing a number is a deliberate edit of that file, explained in the pull request.
- The engine's public surface is locked by `packages/engine/src/api-surface.test.ts` against `packages/engine/src/__snapshots__/api-surface.txt`, and the protocol's (M5-T01) by `packages/protocol/src/api-surface.test.ts` against its own `__snapshots__/api-surface.txt` (a Zod schema is recorded by the type it produces, not by Zod's generics). A task that adds, renames or reshapes an export updates the snapshot with `pnpm exec vitest run --project engine -u` (or `--project protocol -u`), reads the diff and explains it in the pull request. CI never writes snapshots. An internal helper that its file exports for other engine modules (`ModeGames`, M4-T02) goes into the denylist of the same test, so that it cannot reach `index.ts` by accident.
- Engine test files see the ES2023 library only: no DOM and no Node types (`types: []`), so `structuredClone`, `setTimeout` and similar names fail `pnpm typecheck` even though Vitest runs them. In a test, copy plain data with `JSON.parse(JSON.stringify(x))` (found in M4-T02).

### Running the browser tests
- One-time per machine, and again after `playwright` changes version: `pnpm exec playwright install chromium`. On a bare Linux machine or container use `pnpm exec playwright install --with-deps chromium` (CI does), which also installs the system libraries.
- Run: `pnpm test:browser`. It starts Chromium headless, runs `packages/engine/test/determinism.browser.test.ts` (the same suite as the Node runner, `determinism.shared.ts`) and prints the usual Vitest report. Run only the Node side with `pnpm exec vitest run --project engine packages/engine/test/determinism.node`.
- Cross-environment check (M2-T10): run `pnpm test`, then `pnpm test:browser`, then `pnpm compare:fuzz-digests`. Each run writes the SHA-256 of its 500 fuzz outcomes to `reports/fuzz-digest/` (ignored by git); the last command fails if Node and Chromium ended any game differently. The digest is never committed. A difference is a real finding: use `/systematic-debugging`, and start by comparing a few games between the two runs. Delete `reports/` first if a browser run crashed, so an old `browser.json` is not compared.
- **Windows: `listen EACCES: permission denied ::1:63315`** before any test runs (M5-T02, reported by the developer): Vitest's browser server uses port 63315 and Windows refuses it when Hyper-V, WSL or Docker has reserved a range that contains it. Check with `netsh interface ipv4 show excludedportrange protocol=tcp` (and `ipv6`), then run `pnpm test:browser --api.port=64123 --api.host=127.0.0.1` with a port outside every listed range. The flags are `--api.*`: `--browser.api.*` is deprecated in Vitest 5 and ignored. The reserved ranges move after a reboot or a Docker or WSL restart; `net stop winnat` then `net start winnat` in an administrator shell also clears them. CI (Linux) is not affected.
- "Executable doesn't exist" means the browser is not installed (or is the revision of another `playwright` version): run the install command above. A failure in the browser run only means a real difference between Node and Chromium (or a stub that Chromium will not let the test install, which is reported by name), so read the first failing test before changing anything; never edit a golden fixture to turn it green (ADR-002).
- The browser tests run the TypeScript source through Vite, not the built `dist/`. They are not part of `pnpm test`, `pnpm test:coverage` or the `pre-push` hook, so a machine without Chromium can still do everything else.
- Changing the suite: the checks live in `packages/engine/test/determinism.shared.ts` (one file for both environments), the stubs and the fuzz player in `determinism.support.ts`. The module is subject to the engine's purity lint, so the names `Date`, `performance` and `Math.random` may only appear as strings there.

### Running the end-to-end tests (M3-T08)
- `pnpm test:e2e` runs the Playwright specs in `e2e/` in Chromium. `playwright.config.ts` first builds the client (`pnpm --filter @minesweeper/web build`) and serves `apps/web/dist/` with `vite preview` on `127.0.0.1:4173`, so the tests exercise the production build and a stale `dist/` cannot be tested. A server that is already running on that port is reused locally, never in CI. Since M5-T08 it starts the game server for the race specs first (`pnpm build`, then `node e2e/support/raceServer.ts`, on `127.0.0.1:3000`), and that one is never reused; see "The race end-to-end test (M5-T08)" below.
- The Chromium is the one of `pnpm exec playwright install chromium` (the same as for `pnpm test:browser`). `@playwright/test` must equal `playwright` (1.65.0); bump both together, on purpose, in their own task.
- `e2e/smoke.spec.ts` plays a seeded Beginner board to a win with the mouse, plays it again with the keyboard alone (reading the cursor from the live region, as a screen reader user would), and checks the skip link and that `R` is heard only inside the game region. Since M3-T12 it also clicks the finished board, the result text and the HUD and checks that the region takes the focus and `R` or `Shift+R` still restarts (a click outside the region still leaves `R` doing nothing, and the region is neither a tab stop nor outlined); jsdom does not move the focus on a click, so only a browser can show this. The tests learn where the mines are from the engine (`e2e/support/winningPlan.ts` imports `@minesweeper/engine` through the `paths` entry of `e2e/tsconfig.json`, so no `dist/` is needed), never from the page. The client draws its seed from `crypto.getRandomValues`; an init script makes that call answer `SMOKE_SEED` (`e2e/support/seed.ts`). There is deliberately no seed parameter in the product.
- `e2e/loss-retry-records.spec.ts` (M3-T14) covers a loss, a retry and the records. A mine on the first click gives the result screen and a live region that says only `You hit a mine. Game over.`; `Shift+R` and the "Retry this board" button give the same board (the same cell loses again) and are not counted in "Your records"; `R` gives another board; after a win the table shows one game and one win, the blob `minesweeper.stats` is in Chromium's real `localStorage` and a reload keeps it; junk written to that key through the page (not JSON, another version, numbers that do not add up) is ignored. Its init script answers the first seed draw with `SMOKE_SEED` and every later one with a second seed, so a retry and a new board differ; the mines come from the engine (`e2e/support/losingPlan.ts`). When you change the records table, the restart keys or the loss wording, expect these specs to fail first.
- `e2e/support/winningPlan.spec.ts` and `e2e/support/losingPlan.spec.ts` need no browser and run wherever the runner runs, so `pnpm exec playwright test e2e/support` is a quick check on a machine without Chromium.
- A failure leaves a trace in `test-results/` (`pnpm exec playwright show-trace <file>`) and, in CI, an HTML report; both go into the `ci-reports` artifact. The suite has no retries on purpose.
- Click positions are computed from the canvas box (cell side = (width − (columns − 1)) / columns, a one-pixel gap), not from the app's layout code. If the gap or the cell limits change, this arithmetic in `smoke.spec.ts` changes with them.
- E2E specs are not part of `pnpm test`, `pnpm test:coverage` or the `pre-push` hook.

### API reference (TypeDoc)
- `typedoc.json` documents `packages/engine` and `packages/protocol` (spec section 7.2). `treatWarningsAsErrors` makes unresolved `{@link}`s, unknown tags and unexported references fail `pnpm docs:api`, locally and in CI.
- Open `docs/api/index.html` after a run to read the reference as a consumer would. The output is never committed.
- `@internal` symbols are left out of the reference. An empty package is not a warning (`protocol` was one until M5-T01).

### Continuous integration
- Workflow: `.github/workflows/ci.yml`, one job named `ci`, on every pull request to `main` and every push to `main`.
- Steps, in order: install with `--frozen-lockfile` (pnpm store cached), `typecheck`, `lint`, `format:check`, `check:todos`, `check:links` (added in M0-T05), `test:lint-fixtures`, `test:scripts` (M2-T10), `test:coverage`, the Vite build of the client (`pnpm --filter @minesweeper/web build`, M3-T01), `playwright install --with-deps chromium` and `test:browser` (added in M2-T06), `compare:fuzz-digests` (M2-T10), `test:e2e` (M3-T08, a step of the single `ci` job, using the Chromium installed above), `docs:api`, and on pull requests a commitlint check of the **PR title**. Coverage, `docs/api` and `reports/` (the fuzz digests) are uploaded as the `ci-reports` artifact (7 days), which since M3-T08 also holds `playwright-report/` and `test-results/` when an end-to-end test ran.
- Third-party actions are pinned to full commit SHAs (tag in a comment). Versions and dates are in `DECISIONS.md`. Update them on purpose, one at a time.
- Running everything CI runs, locally: `pnpm install --frozen-lockfile && pnpm typecheck && pnpm lint && pnpm format:check && pnpm check:todos && pnpm check:links && pnpm test:lint-fixtures && pnpm test:scripts && pnpm test:coverage && pnpm --filter @minesweeper/web build && pnpm test:browser && pnpm compare:fuzz-digests && pnpm test:e2e && pnpm docs:api` (run `pnpm exec playwright install chromium` once before `pnpm test:browser`).
- Checking a PR title locally: `printf '%s\n' 'ci: add test tooling [M0-T04]' | pnpm exec commitlint`.

### Making CI a required check
After the first CI run exists on GitHub (open the M0-T04 pull request), run once as a repository admin:

```bash
tools/github/protect-main.sh OWNER/REPO ci
tools/verify-t01.sh --remote OWNER/REPO
```

The required check is the job name, `ci`. Rename the job only together with this command.

## Running the web app (M3-T01)

The browser client is `apps/web` (package `@minesweeper/web`: React, Vite, Tailwind, Zustand). Run these from the repository root.

| Command | What it does |
|---|---|
| `pnpm --filter web dev` | Vite dev server at `http://localhost:5173` with hot reload. No prior `tsc -b` is needed: `apps/web/vite.config.ts` resolves `@minesweeper/engine` and `@minesweeper/protocol` to their source, like the Vitest config does. |
| `pnpm --filter web build` | `tsc -b` (type check), then the production build into `apps/web/dist/` (ignored by git). CI runs it. The root `pnpm build` is only `tsc -b` and does not run Vite. |
| `pnpm --filter web preview` | Serves the last build locally. |
| `pnpm exec vitest run --project web` | The component and token tests only; add `--watch` while developing. |

- **Design tokens.** `apps/web/src/styles/tokens.css` is the only place that holds colors, spacing, radii and type sizes (`--ms-*` variables). `app.css` maps them to Tailwind names (`bg-surface`, `text-num-3`, ...) with `@theme inline`. Components use those utilities and never a literal color.
- **Themes.** The light values are the default; dark applies by `prefers-color-scheme`, and the `data-theme="light"` or `data-theme="dark"` attribute on `<html>` forces one (`src/theme.ts`; the header button cycles system, light, dark). The dark values are written twice in `tokens.css` (system-dark and forced-dark); a test fails if the two copies differ.
- **Changing a color.** Edit `tokens.css`, run `pnpm exec vitest run --project web`. `tokens.test.ts` checks that every token exists in both themes, that the eight number colors are distinct, and that numbers, text, accent and danger meet 4.5:1 on their backgrounds (WCAG 2.x, computed in `src/styles/contrast.ts`).
- **Component tests** run in jsdom with React Testing Library; `apps/web/test/setup.ts` cleans up after each test. A test that reads files (such as `tokens.test.ts`) starts with `// @vitest-environment node`, and so does one that needs a real `WebSocket` (`apps/web/src/net/WebSocketTransport.test.ts`, M5-T02): under jsdom the global `WebSocket` is Node's own and fails on jsdom's `Event`.
- **Network tests** (M5-T02) start a `ws` server on `127.0.0.1` with port 0, so the system picks a free port, and never use a fixed port; every client and server is closed in `afterEach`. `apps/server` tests run in the `server` project (Node); its `tsconfig.json` leaves test files out of the build and `tsconfig.test.json` checks them.
- **Types.** `tsconfig.json` of `apps/web` has `types: []` and excludes test files; `tsconfig.test.json` adds Node types and checks them. Test files are checked by `pnpm typecheck`.
- **Fonts.** The type stack is system fonts only (`--ms-font-sans`). A web font would be a new dependency and needs the developer's approval.
- **Board renderer tests (M3-T03).** jsdom has no canvas, so `apps/web/test/fakeCanvas.ts` gives a recording `FakeContext2D` and `makeCanvasRig` (a canvas in a container with a width, a settable pixel ratio and screen position). Tests assert which calls were made, in which color and inside which cell; they do not show pixels. To see the board, run `pnpm --filter web dev`: a change to the renderer needs a look at an expert board in the browser, in light and dark, because no test does that. The renderer takes its colors from the tokens, so a color change is a `tokens.css` change and not a renderer change. `CanvasBoardRenderer.test.ts` holds the documented draw budget for a full redraw of an expert board; if a change makes it fail, find out why before raising a number.
- **Input controller tests (M3-T04).** `InputController.test.ts` runs the controller against a fake session and a fake renderer written in the file, with mouse events from `fireEvent`; point at cell `n` with `clientX: n`. `InputController.component.test.tsx` is the acceptance test: it plays a seeded game with key presses only, through `LocalSession` with a fake clock and the real renderer on `FakeContext2D`. The controller's ring is visible only in a browser: after a change to the controller or to `setCursor`, look at it on the dev server once the play screen exists (M3-T05).
- **Screens and state tests (M3-T05).** `src/state/` holds the transition table (every pair of screen and event is checked, with the allowed ones listed in the test), the store and the seed source; `src/screens/` holds one test file per screen. `apps/web/test/sessionKit.ts` is the shared kit: `FakeClock`, `boardFacts(config, seed)` (the safe cells and mines of a seeded board, from the same generator the session uses), `stubCanvasContext()` (so the real renderer runs in jsdom), `TestSession` and `sessionFactory` (a `LocalSession` that can be told it is stuck and counts disposals) and `trackIntervals()` (counts the intervals a component left running; use it, not `vi.getTimerCount()`, because React keeps a fake timer of its own under `vi.useFakeTimers()`). To play a game in a test, call `session.dispatch` inside `act` for the cells `boardFacts` gives; the screen reacts to the events. `App` takes an optional `store` and `createSession`, so a flow test controls the seeds and the sessions.
- **Restart and retry tests (M3-T06).** `restartKeys.test.ts` attaches the handler to `window` (as a handy `EventTarget`) and dispatches `keydown` events on it and on elements, and checks which ones the handler takes (R, Shift+R) and which it leaves alone (modifiers, repeat, text fields, keys already handled). Since M3-T08 the app attaches the handler to the game region, not to the window: `App.test.tsx` has the flow tests in plain and StrictMode, presses the keys on the focused canvas and on buttons inside the region, checks that a key sent from outside it does nothing and that no `keydown` listener is on the window, and plays a loss through `sessionFactory` to compare the mines of two boards. `trackListeners()` in `apps/web/test/sessionKit.ts` counts the event listeners that were added and not removed, on every target including `window` (jsdom gives `window` its own `addEventListener`, so it is patched too); call `restore()` in a `finally`, and use it together with `trackIntervals()` and `vi.useFakeTimers()` to prove that a restart leaves nothing running. A class that implements `GameSession` in a test (the fake session of `InputController.test.ts`) needs all nine members, `replayLog()` included.
- **Remote session tests (M5-T06).** `apps/web/test/remoteKit.ts` has `FakeRaceServer`, a stand-in for one player's side of the server: it plays the real engine, answers `cmd` frames the way `handleCommand` does (a `delta` per command with the engine's events and no mine index, a re-acknowledgement of a duplicate, `bad-sequence` for a gap) and sends `welcome`, `lobby`, `countdown`, `started` and `result` on request. Build a pair with `InMemoryTransport.pair()`, give one end to `RemoteSession` and the other to the fake; `hold: true` keeps commands until `flush()` so a test can pipeline several before any answer, and `autoResult: true` sends `result` when the game ends. The web app may not import the server (ADR-001), so the real server is never in these tests; the whole-race check over real sockets is M5-T08. A test of a `GameSession` listener types its events as `SessionEvent` (`GameEvent | DeltaEvent`), not `GameEvent`.
- **Online race tests (M5-T07).** `src/screens/lobby/OnlineScreen.test.tsx` runs the whole online flow against `FakeRaceServer` (see above) over `InMemoryTransport.pair()`: pass `createConnection={() => Promise.resolve(connectionOver(clientEnd, clock))}` and the same `FakeClock` as `clock`, flush the connection with `await act(async () => { await Promise.resolve(); })`, and then make the server speak with `server.welcome('p1')`, `server.send({ type: 'lobby', ... })`, `server.send({ type: 'countdown', startsAtServerMs })`, `server.start()` and a `result` frame (the test builds a `FinishedGameView` from `liveViewOf(server.game.view())` plus `exposedMines`). The server's clock reads 5000 when the client's reads 1000, so a countdown to 8000 starts at 3 seconds; to move it on, `clock.advance(1000)` and `vi.advanceTimersByTime(100)` in one `act`. Count the timers a screen left with `trackIntervals()`, not `vi.getTimerCount()`. The reducer (`onlineFlow.test.ts`), the words (`lobbyCopy.test.ts`) and the connection helper (`net/connect.test.ts`) have plain unit tests. Open a screen on a connection that fails with `createConnection={() => Promise.reject(new Error('could not connect to the server'))}`.
- **Statistics tests (M3-T07).** `src/stats/` has one contract test that runs the same checks against `MemoryStatsStore` and `LocalStorageStatsStore`, and a test file for what only the storage-backed store has (one blob under one key, another tab, corrupt and wrong-shape blobs, a version mismatch, storage that throws). Use `FakeStorage` and `gameResult()` / `lostResult()` from `apps/web/test/statsKit.ts`: `FakeStorage` has `failReads` and `failWrites` switches. `apps/web/test/setup.ts` clears `localStorage` after every test, so a test that plays through the real `App` without a `statsStore` prop cannot leave records for the next one; pass a `MemoryStatsStore` when a test wants to read the numbers. `App.stats.test.tsx` runs in plain and StrictMode and includes a board that the opening clears at creation, which is how StrictMode's double report of one game reaches the store.
- **Ghost tests (M4-T04).** `ghost.test.ts` checks `GhostPlayer` against a plain `Game` driven by hand (`viewAt(log, t)` applies the commands up to `t` to a fresh game), never against another ghost, and builds its logs from the engine (`winningLog` plays every safe cell from the generator's board, `losingLog` steps on the lowest mine, `randomLog` plays noisy games from `createPrng`) so no log is typed by hand. `src/ghost/` has one contract test that runs the same checks against `MemoryGhostStore` and `LocalStorageGhostStore`, and a test file for what only the storage-backed store has; `FakeStorage` comes from `apps/web/test/statsKit.ts` and the logs from `apps/web/test/ghostKit.ts` (`winLog(config, seed, gapMs, toggles)`, `lossLog`, `winTime`). To make a log longer than the size cap without changing the board, pass an even `toggles` count: flag toggles on one hidden cell are accepted and logged, and the cell ends hidden. A mutation check of a store rule must change the rule in `ghostData.ts`; a test that only empties the caller's array does not prove that command objects are copied (it was the one mutation that survived at first).
- **Playing the app by hand (M3-T05 to M3-T07).** `pnpm --filter web dev`, then play each difficulty with the mouse and again with the keyboard alone (the board has the focus when a game starts), once in each theme, and check: the clock and mines left, a loss, a win, "New board", "Retry this board", "Change difficulty", and that the expert board is usable at your window width. Then check the restart keys: `R` during a game gives another board, `Shift+R` gives the same one again (lose on the same cell twice and compare the mines), both work from the result screen and with the board focused, holding `R` restarts once, and `Ctrl+R` (or `Cmd+R`) still reloads the page. Also click on the clock, on the mine counter and, on the result screen, on the finished board and on the result figures, and press `R` each time: it must start a new board and draw no frame around the game (M3-T12); then click the page heading or the empty page below the game and check that `R` does nothing. Then check the records (M3-T07): after a finished game the menu shows a "Your records" table; a win sets the best time; `Shift+R` and "Retry this board" change nothing in the table and "New board" does; reload the page and the numbers are still there; in the browser's developer tools set the key `minesweeper.stats` in local storage to some junk and reload: the table is gone, there is no error, and the next game starts the numbers again. No test looks at the real board. When a screen reader is part of the run, write down its mode and the role it announces for the board (the M3-T11 run missed both), and the browser, OS and window width.
- **Ghost race tests (M4-T05).** `GhostRaceScreen.test.tsx` drives the player and the ghost with one hand-moved clock: `tick(ms)` advances the clock and the fake timers together, and the countdown is three `tick(1000)` calls, one at a time, because each timeout is scheduled by an effect that runs after the act that fired the last (a single `tick(3000)` moves it one number). The ghost log comes from `winLog(config, seed, gapMs)` in `apps/web/test/ghostKit.ts`, so its time is `gapMs` times the number of its commands (`winTime(log)`); to beat it play the board with a shorter gap, to tie it use the same gap. `winCells()` in that test lists the cells a win needs, in the order `winLog` plays them. The mini board is checked through the `createMiniRenderer` prop with a recording renderer, not through pixels. `App.ghost.test.tsx` runs each case plain and under StrictMode with a `MemoryGhostStore` and a spy on `offer`. `e2e/ghost-race.spec.ts` writes the ghost into `localStorage` with an init script that does nothing if the key is already set, so a reload keeps what the app saved; it needs a slow ghost (1.5 s between clicks) to be beaten by a mouse and a fast one (0.1 s) to finish first. A mutation check of a race rule changes `GhostRaceScreen.tsx` (the strict `>` of the ghost's finish, the `advanceTo(Infinity)` before the results, the `stripLayout` call) or `App.tsx` (the offer of a solo win), and restores the file afterwards.
- **Playing the ghost race by hand (M4-T05).** `pnpm --filter web dev`. Win a game on Beginner; "Change difficulty" shows "Race on Beginner" with your time. Race it: the 3-2-1 shows no board, then the board has the focus and the clock runs; the "Your ghost" bar and the small board move on their own; clear the board faster to see "You beat your ghost" and "New best", and "Race again" shows the new time. Race again and do nothing: when the ghost finishes the result says "Your ghost finished first". Step on a mine to see "You hit a mine". Check that the small board never shows a mine or a flag the ghost has not placed, even when the ghost has finished; that `R` and `Shift+R` do nothing in a race; that "Leave race" works during the countdown and during the race; that the expert board and its small board fit your window; both themes; and, when a screen reader is part of the run, the countdown numbers, the cell messages and the result heading (`docs/a11y-findings.md`, G1 to G6). Delete the key `minesweeper.ghosts` in local storage: the menu goes back to "no ghost yet" with no error.
- **Playing the online race by hand (M5-T07).** On one machine, with the defaults: terminal 1 `pnpm --filter server dev`, terminal 2 `pnpm --filter web dev`, then open `http://localhost:5173` in two tabs (or one normal and one private window). In the first tab: "Race online", pick a difficulty, "Create match"; the lobby shows a six-character code. In the second: "Race online", type the code in lowercase with a space around it, "Join match". Both lobbies list two players; press "I'm ready" in both and watch the 3-2-1, then the board. Check: the other player's lane moves when they reveal a cell and shows nothing but a number; a mine ends your run with the message and no mine position until the match ends; the first player to clear the board ends the match for both and each result page says who won in that player's own words, with the finished board showing the mines; "New match" opens a fresh lobby. Also try a wrong code, a code from a match that already has two players, the server stopped (the page says it cannot reach it and offers "Try again"), the server stopped during a race ("Connection lost"), and "Copy code" (it needs `localhost` or `https`; on a plain `http` address it says it could not copy). For a second device see "Running the server", "For a second device on the LAN".
- **Using the board in a screen.** `<BoardCanvas view={view} onRenderer={...} />` from `src/render/BoardCanvas.tsx`; put it in a container that has a width (the cell size follows it). It takes a `GameView`, never a session.

## Running the server (M5-T03)

The game server is `apps/server` (package `@minesweeper/server`: Fastify, `ws`, pino, Zod). Run these from the repository root.

| Command | What it does |
|---|---|
| `pnpm --filter server dev` | `tsc -b`, then `node dist/main.js`. The server runs the **compiled** output (its workspace dependencies point at `dist/`), so run it again after a change; there is no watch mode. |
| `pnpm --filter server start` | Starts the last build without building. |
| `pnpm exec vitest run --project server` | The server tests only. |

- **Settings** come from environment variables, read once at start-up; the scripts also load a `.env` file at the repository root if there is one (copy `.env.example`; every variable is optional). `PORT` (default 3000; 0 lets the system choose), `HOST` (default `127.0.0.1`, this machine only), `ALLOWED_ORIGINS` (comma-separated web origins that may open `/ws`; default the Vite dev server and `vite preview` on localhost and 127.0.0.1) and `LOG_LEVEL` (default `info`). A bad value prints every problem, without repeating the value, and exits with code 1; so does a port that is already in use.
- **Endpoints.** `GET /health` answers `{"status":"ok"}` (503 while the server shuts down). `/ws` upgrades to a WebSocket: 403 for an origin that is not allowed, 404 for any other path, 503 during shutdown. A request with no `Origin` header (a script, a test tool) is allowed. Frames larger than `MAX_CLIENT_FRAME_BYTES` close the connection with code 1009. Since M5-T05 a connection speaks the protocol: `hello`, then `create` or `join`, `ready` and `cmd` (see `ARCHITECTURE.md`, "Authoritative command handling"); a frame that does not decode gets an `error` and the connection stays open.
- **Trying it** (PowerShell on Windows; on macOS and Linux use `curl` for the same URLs). Terminal 1: `pnpm --filter server dev`; it ends with a line `Server listening at http://127.0.0.1:3000`. Terminal 2, from anywhere:
  - `curl.exe http://127.0.0.1:3000/health` prints `{"status":"ok"}`. Plain `curl` in Windows PowerShell 5.1 is an alias of `Invoke-WebRequest` and asks for `-UseBasicParsing`; `curl.exe` is the real curl, and `Invoke-RestMethod http://127.0.0.1:3000/health` (a table with `status` `ok`) or `Invoke-WebRequest -UseBasicParsing http://127.0.0.1:3000/health` also work.
  - A WebSocket opens: `node -e "const w=new WebSocket('ws://127.0.0.1:3000/ws');w.onopen=()=>{console.log('open');w.close()};w.onerror=()=>console.log('refused')"` prints `open`. (Node has a global `WebSocket` from version 22.)
  - A client can say hello: `node -e "const w=new WebSocket('ws://127.0.0.1:3000/ws');w.onopen=()=>w.send(JSON.stringify({type:'hello',protocol:1}));w.onmessage=e=>{console.log(e.data);w.close()}"` prints a `welcome` frame (`playerId`, `resumeToken`, `serverTimeMs`).
  - A page from another origin is refused: `curl.exe -i -H "Origin: http://evil.example" -H "Connection: Upgrade" -H "Upgrade: websocket" -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" http://127.0.0.1:3000/ws` starts with `HTTP/1.1 403 Forbidden`.
  - Press Ctrl+C in terminal 1. The server logs `shutting down` and ends. Windows may first ask `Terminate batch job (Y/N)?`, because pnpm is a `.cmd` file: answer `Y`. Then `curl.exe http://127.0.0.1:3000/health` fails with `Failed to connect`, which shows that the port is free again.
- **For a second device on the LAN (M5-T07, M5-T08).** Set `HOST=0.0.0.0` and add the origin of the page that the devices open to `ALLOWED_ORIGINS` (each origin that a page is opened from needs its own entry, written as the browser's address bar shows it, for example `http://192.168.1.20:5173`); start the web app so that it listens on the network too (`pnpm --filter web dev --host`; not tried by the author) and open `http://<the host machine's address>:5173` on both devices. The page asks for `ws://<its own host>:3000/ws`, so no client setting is needed; to point the page elsewhere set `VITE_SERVER_URL` (for example `VITE_SERVER_URL=ws://192.168.1.20:3000/ws pnpm --filter web dev --host`) when starting or building it. A 403 in the browser's network tab means that the page's origin is not in `ALLOWED_ORIGINS`; the lobby then says it could not reach the server. The server warns at start-up that it listens on every interface. Windows may ask to allow Node through the firewall. Do not leave `HOST=0.0.0.0` on a machine on a network you do not trust: there is no rate limit yet (M9-T03).
- **The race end-to-end test (M5-T08).** `e2e/race.spec.ts` plays two browsers against the real server. `playwright.config.ts` now starts two servers, in this order: the game server (`pnpm build`, then `node e2e/support/raceServer.ts`, on `127.0.0.1:3000`) and the built client (`vite preview`, on `127.0.0.1:4173`). The game server is the compiled `apps/server` with one difference, the random source: `e2e/support/scriptedRng.ts` gives every match the seed `RACE_SEED` (`e2e/support/seed.ts`) and join codes that count up, so the spec can compute the winning clicks with `planWin` while the product keeps drawing seeds from `crypto.randomInt` and has no seed parameter. Things to know: (1) **port 3000 must be free**, and the config never reuses a server there; a real `pnpm --filter server dev` left running makes Playwright stop with "already used" instead of drawing random boards. (2) The spec tagged `@latency` is its own Playwright project (`latency`) that depends on the `chromium` project, so it runs alone after every other spec; a consequence is that `pnpm test:e2e e2e/race.spec.ts` also runs all the other specs first. Add `--no-deps` to run only the file you named. (3) Two `@latency` specs run alone, last. `e2e/server-latency.spec.ts` plays the expert race with two plain WebSocket clients and asserts that the server's 95th percentile round trip is under 50 ms (a loopback sanity bound; the target of 150 ms is for one region). `e2e/race.spec.ts` plays it in the browser and reports the round trip that the page shows, guarded at 250 ms: that figure also contains the browser's own delay, which on a shared CI runner reached 55 ms at the 95th percentile, so it is not held to 50 ms. On a machine slower than that, set `RACE_P95_BUDGET_MS` (a positive number of milliseconds) for the browser guard; CI does not set it, and the server's 50 ms bound has no override. (4) The spec reads frames from the browser's own WebSocket: every frame before `result` must be free of `exposedMines`, `explodedMine`, `mineIndex` and `threeBV`, a client `cmd` has only `type`, `seq` and `action`, and both players' `result` frames carry the layout of the real board. (5) The viewport of the race players is 1440 by 1400, because the expert board is taller than the default one and the mouse cannot click outside the viewport.
- **Measuring the race by hand (M5-T08).** The result screen of an online match ends with one line, "Round trip to the server: median ... ms, 95th percentile ... ms, slowest ... ms, over N commands.", measured by `RemoteSession` from the call of `dispatch` to the arrival of the `delta` that acknowledges that command. It is on every device, so a phone needs no tool. To measure a second device on the LAN: follow "For a second device on the LAN" above, create an expert match on one device, join from the other, race, and read the line on the result screen of each device (the player who clears the board makes the most commands, so make that the device you want a number from). Write the date, the devices, the network (Wi-Fi band, distance to the router) and the line into the table "D-10 measurements" under "Known limits" in `ARCHITECTURE.md`. A number from a loaded or low-power machine is a number about that machine: say what it was.
- **Logs** are one JSON line each. Every request line carries `reqId`, every connection line `connId`. A frame is never logged, only its size. `/health` is logged only from `warn` up.
- **Tests** of the connection layer (M5-T05) run a real `MatchManager` and the real handler over `InMemoryTransport` on a hand-moved clock: `apps/server/test/raceKit.ts` has `makeRig()` (`connect()`, `lobby()`, `race()`), a `TestClient` that records every frame as text and decoded, and `planChordLoss`; the plans of a board come from the engine's generator (`test/matchKit.ts`), never from the match. `src/match/race.socket.test.ts` plays one race over real sockets. Other tests start a real server on `127.0.0.1` with port 0 and talk to it with `ws` and `fetch`; `src/app.test.ts` has helpers (`start`, `connect`, `rawUpgrade` for a client that does not follow the close handshake, `expectNoProcessErrors`). A test that needs to start the process uses `main(proc)` from `src/main.ts` with a fake process (`src/main.test.ts`).

## Keeping the documents current

The documents carry context between conversations, so a task is not done until they are right.

| Document | Holds | Changes when |
|---|---|---|
| `README.md` | Setup, scripts, where everything is | A script or setup step changes |
| `PROJECT_OVERVIEW.md` | Concept, MVP, scope, glossary | Scope or vocabulary changes (rare; scope changes need an ADR) |
| `ROADMAP.md` | Milestone index and the status of all 109 tasks, the only status table | Every task close-out |
| `ARCHITECTURE.md` | Diagrams, canonical names, public interfaces, known limits | An interface, package or limit changes |
| `DECISIONS.md` | ADR index, open decisions, dependency pins | A decision is made or a dependency is added |
| `CHANGELOG.md` | What changed, by task | Every task close-out |
| `DEVELOPMENT_GUIDE.md` | This guide | A rule, command or workflow changes |
| `CLAUDE.md` | Read order and rules for assistants | The workflow changes |
| `docs/milestones/` | Handoff package and tasks per milestone | A task is split or corrected on purpose |
| `docs/handoffs/TEMPLATE.md` | The handoff package format | The format changes |
| `docs/adr/` | One file per decision, append-only | A decision is made (never edited afterwards) |
| `docs/workflow/sessions/` | One log per conversation | Every task close-out |

`pnpm check:links` keeps the links between these files honest; CI runs it on every pull request. The spec and the master plan are approved documents: correct a typo in them only deliberately and say so in the changelog.
