# M5 milestone review: first networked race

- Date: 2026-12-23
- Range: `m4-complete` (`e17f62c`) to `2f6a6fb` (M5-T01 to M5-T08; #56 to #63 and #65)
- Snapshot: `minesweeper-20261221-1022-gitstate.zip`
- Reviewer: Claude, following `requesting-code-review`. No subagent tool was available, so this is a single-reviewer pass by the reviewing conversation.
- No repository file was changed. Experiments ran in scratch copies.

## Verdict

**Do not tag `m5-complete` yet.** The architecture, the frame-level leak rules and the tests are in good shape, and I found no functional defect in the race flow. One dependency advisory blocks (B1), the second-device acceptance run is still open (I2), and the review found a way around the mine-secrecy rule that the leak tests cannot see (I1).

## Blocking

### B1. Vite 8.3.5 has a critical advisory, and the LAN instructions expose the dev server

- [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7): a network-exposed Vite development server permits remote code execution. Patched in 8.3.7. Public reports say it is being exploited (Beazley Security, BSL-A1264).
- `package.json` and `apps/web/package.json` pin `vite` 8.3.5. `README.md` and `DEVELOPMENT_GUIDE.md` tell the developer to run the client with `--host` for the LAN race.
- `pnpm audit:all` exits non-zero today. `DECISIONS.md` records it green on 2026-12-10. `pnpm audit:prod` is green.
- With 8.3.7 in a scratch copy: `audit:all` passes (two moderate advisories remain), typecheck and the web build pass, and all 2,155 tests pass. The end-to-end and browser suites were not rerun on 8.3.7.
- **Fix:** M5-T09. Do not run the dev server with `--host` before it.

## Important

### I1. The mine layout can be computed from the opening

The seed is a uint32, the PRNG and generator are public and shipped in the client, and every player receives the opening in `started.view`. A client can therefore try all 2^32 seeds and keep the one whose board gives the observed opening.

Demonstrated: from the 60 opened cells of one random intermediate board, a small C port of the generator, run for at most 270 s on one CPU core, printed exactly one candidate. Its seed and all 40 mines matched the real board. This is one trial on one preset; several cores or a GPU would be much faster.

- This defeats the intent of `CLAUDE.md` rule 8 and the Global Constraint on mine positions, although no frame carries a mine. No leak test can catch it.
- It also affects any later ranked solo mode that gives the client the opening before the run ends.
- It is not listed in `ARCHITECTURE.md`, "Known limits". "Solver bots" is a different thing: deduction cannot reveal the whole layout.
- A fix changes how a board is derived, so it needs an ADR that supersedes the generator-stability note (and the relevant part of ADR-002) and a new `ReplayLog` version. One option: draw the board from a seed of at least 128 bits from a cryptographic source, through a generator that cannot be searched.
- **Severity:** Important rather than Blocking because M5 is casual LAN play and the attack needs a custom client. You may reasonably raise it. Decide before M7 stores replays, when changing the format becomes expensive.
- **Fix:** M5-T13.

### I2. The second-device run is not done

The handoff's acceptance says the race works from a second device on the LAN, and M5-T08 requires a documented manual run. The second-device row of "D-10 measurements" in `ARCHITECTURE.md` is empty. **Fix:** M5-T12, after M5-T09.

### I3. "Rate-limited" is not met

The Global Constraints require every inbound message to be validated, size-limited and rate-limited. The first two hold. There is no rate limit and no connection or match cap. `DECISIONS.md` and `README.md` say so and point to M9-T03, but M9-T03 depends on M9-T02, which deploys staging first. Six-character join codes can also be guessed without limit.

**Fix:** record it as an accepted deviation, with the condition that nothing is exposed beyond a trusted network before M9-T03 (part of M5-T10).

### I4. The M6 milestone file no longer matches what M5 built

- The protocol additions give `snapshot.view` as `GameView`. It must be `LiveGameView`; `GameView` allows `exposedMines`.
- M6-T01 names the error `seq-gap`; the server sends `bad-sequence`. It also says to re-send `ack`; the server re-sends an empty `delta`.
- M6-T04 names `not-started`; the server sends `illegal-state`.
- M6-T01's resend rule does not mention that `RemoteSession` stops sending after `bad-sequence`.
- The locked decisions list ADR-001..010; ADR-017 and ADR-018 matter to M6.

**Fix:** M5-T11. My recommendation is to keep the implemented codes and correct the text.

## Minor

- **m1.** A match nobody finishes is never removed (only finished matches have a TTL), and a player whose opponent left and who then hits a mine gets no result. M6-T03 and M6-T04 already cover lobby, countdown and playing. No new task.
- **m2.** M5-T06 says no UI file imports `RemoteSession` directly. `OnlineRaceScreen` takes it as a prop type, and other lobby files import its result type. This follows from the decision of 2026-12-17 (class-only members), but the criterion was not amended. (M5-T10)
- **m3.** `ARCHITECTURE.md`, "Public interfaces today", has stale "Arrives" cells: `protocol` "is next (M5-T01)" in the engine row, and "M5-T06" in the server row. (M5-T10)
- **m4.** `ROADMAP.md` and `docs/workflow/sessions/2026-12-20-M5-T08.md` are uncommitted. (M5-T10)
- **m5.** M5-T08 took two pull requests (#63, #65) and `main` was red in between. The fix is green on `main`. The "localhost p95 under 50 ms" requirement now holds for the server-only figure, not the browser figure; this is documented. No action.
- **m6.** Under coverage on a one-core machine, one `protocol` and one `server` test exceeded Vitest's default 5 s timeout. Both pass with a longer timeout. No action unless CI shows it.

## Acceptance criteria

| Criterion | Result |
|---|---|
| Two browser contexts create, join by code, race, and get the same winner | Met (`e2e/race.spec.ts`, rerun here) |
| Automated leak test: no mine information before the result is final | Met for frames; see I1 for what frames cannot show |
| Race works from a second device on the LAN | **Not shown** (I2) |
| `/code-review` on M5-T05 | Recorded in its session log, two findings fixed |
| CI green | Latest `main` run green (`GIT_STATE.txt`) |

## Review checklist

| Area | Result |
|---|---|
| Package boundaries | Clean. Lint passes; `protocol` imports engine types only; no app imports the other. |
| Canonical names | The M5 names (`Transport`, `InMemoryTransport`, `Match`, `MatchState`, `MatchManager`, `RemoteSession`, `ViewMirror`, `SystemClock`) exist as listed. |
| TSDoc | `jsdoc/require-jsdoc` is an error in the apps; lint and `docs:api` pass. |
| TODOs without task IDs | None; `check:todos` passes. No `eslint-disable`, `ts-ignore`, `.skip` or `.only` found in sources. |
| Code against `ARCHITECTURE.md` | The server, protocol, transport, session and lobby sections agree with the code I read. Exception: m3. |

### Review Focus

| # | Case | Result |
|---|---|---|
| 1 | No-op commands | Earlier milestones; tests pass. |
| 2 | Out-of-phase and out-of-order commands | Covered for M5: lobby, countdown, after the end, duplicate, gap, `seq` 0. Three deliberate breakages of these rules were each caught by the tests. M6 owns the rest. |
| 3 | Simultaneous finish and ties | Pinned: one command is one step, so the first processed wins; a board cleared by its opening is a draw. Consistent with ADR-017. M6-T05 owns the fault case. |
| 4 | Config extremes | Earlier milestones; tests pass. |
| 5 | Reconnect edge cases | M6. |

## Checks run

Node 24, pnpm 12.15.0, one CPU core.

| Check | Result |
|---|---|
| `typecheck`, `lint`, `format:check`, `check:todos`, `check:links` | Pass |
| `test:lint-fixtures`, `test:scripts`, `docs:api`, `audit:prod` | Pass |
| `audit:all` | **Fails** (B1) |
| Vitest | 2,155 of 2,155 pass, run in parts, with a longer timeout under coverage (m6) |
| Coverage (statements / branches) | server `src` 98.8 / 94.4; server `match` 98.0 / 92.1; protocol 97.4 / 96.1; web lobby 98.6 / 86.7; web session 96.4 / 92.4 |
| Playwright, substitute Chromium | 43 of 44 pass. The browser latency guard failed (p95 3,135 ms against a 1,000 ms override) on software rendering with one core; the server-only latency spec passed. |
| Not run | `test:browser`, `compare:fuzz-digests`, Playwright's own Chromium, a second device, a screen reader |

## Proposed tasks

Rows for the M5 table in `ROADMAP.md` (the task count goes from 104 to 109):

| Task | Title | Status |
|---|---|---|
| M5-T09 | Upgrade Vite to a patched release (review B1) | Not started |
| M5-T10 | M5 close-out: tracker, session log, review on record, stale cells, rate-limit deviation, M5-T06 criterion (review I3, m2 to m4) | Not started |
| M5-T11 | Align the M6 milestone file with what M5 built (review I4) | Not started |
| M5-T12 | Manual LAN run on a second device and record its numbers (review I2) | Not started |
| M5-T13 | Make the mine layout unrecoverable from the opening: ADR, then build tasks (review I1) | Not started |

**Small enough for Prompt F1, in this order: M5-T09, M5-T10, M5-T11.** One branch `chore/m5-review-followups`, title `chore: apply M5 review follow-ups (M5-T09 to M5-T11) [chore]`. T11 needs only your yes to keeping the implemented error codes. T09 must follow the pin rules of `DECISIONS.md` (the security exception allows the patched version) and rerun the end-to-end suite.

**Not for F1:** M5-T12 needs your hardware. M5-T13 needs your decision and its own conversation.

**Tag:** after M5-T09 to M5-T12. M5-T13 need not block the tag if you record the decision to defer it, but it should be settled before M7.

## Status after the review was accepted (2026-12-23)

The developer accepted the review and asked for M5-T09, M5-T10 and M5-T11 in the reviewing conversation.

- **B1** closed by M5-T09 with `vite` 8.4.2, not the 8.3.7 tried above: the pin rule takes the newest release that is at least 14 days old.
- **I3, m2, m3, m4** closed by M5-T10. **I4** closed by M5-T11, keeping the implemented error codes.
- **I1** (M5-T13) and **I2** (M5-T12) are open.
