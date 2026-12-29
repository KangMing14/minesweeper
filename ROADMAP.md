# ROADMAP: Status Tracker

Single source of truth for progress. Update one row at the end of every task (see `docs/workflow/HOW_TO_USE.md`, section 6).

**Status values:** `Not started`, `In progress`, `Done`, `Blocked`. Fill **PR** with the pull request number, **Commit** with the squash-merge commit short SHA, **Done on** with the date (YYYY-MM-DD).

Full task details live in `docs/milestones/`; the plan is `docs/superpowers/plans/2026-11-04-competitive-minesweeper-roadmap.md`.

## Milestone index

Twelve milestones, 111 tasks. Tasks inside a milestone run in numeric order unless a task's prerequisites say otherwise. A milestone is finished when all its tasks are `Done` and its exit criteria hold; then it is reviewed and tagged (`docs/workflow/HOW_TO_USE.md`, section 7). Dependency graph: master plan, section E.

| ID | Milestone | Tasks | Depends on | Exit criteria | File | Tag |
| --- | --- | --- | --- | --- | --- | --- |
| M0 | Foundations | 11 | spec approved | CI green on wired monorepo; docs and ADR-001..008 committed; tag `m0-complete` | [`M0-foundations.md`](docs/milestones/M0-foundations.md) | `m0-complete` |
| M1 | Engine core | 10 | M0 | Playable-in-tests engine; public API exported and documented | [`M1-engine-core.md`](docs/milestones/M1-engine-core.md) | `m1-complete` |
| M2 | Deterministic engine | 10 | M1 | Seeded boards, command log, replay; golden-seed tests pass in Node and a browser | [`M2-deterministic-engine.md`](docs/milestones/M2-deterministic-engine.md) | `m2-complete` |
| M3 | Local solo client | 15 | M2 | Playable solo game in the browser; Playwright smoke test green; review follow-ups done, including the manual check M3-T11 | [`M3-local-solo-client.md`](docs/milestones/M3-local-solo-client.md) | `m3-complete` |
| M4 | Mode framework and ghost race | 12 | M2, M3 | `GameMode` registry; race against your ghost; ADR-010 | [`M4-mode-framework-ghost-race.md`](docs/milestones/M4-mode-framework-ghost-race.md) | `m4-complete` |
| M5 | First networked race | 15 | M4 | Two browsers race on localhost and a second LAN device | [`M5-first-networked-race.md`](docs/milestones/M5-first-networked-race.md) | `m5-complete` |
| M6 | Match lifecycle and reconnection | 5 | M5 | Fault-injection suite green; ADR-011 | [`M6-lifecycle-reconnection.md`](docs/milestones/M6-lifecycle-reconnection.md) | `m6-complete` |
| M7 | Accounts and persistence | 7 | M5 | Guests and registered users; matches and replays persisted; ADR-012 | [`M7-accounts-persistence.md`](docs/milestones/M7-accounts-persistence.md) | `m7-complete` |
| M8 | Competitive layer | 7 | M6, M7 | Validated solo leaderboards; ranked 1v1; ADR-013 | [`M8-competitive-layer.md`](docs/milestones/M8-competitive-layer.md) | `m8-complete` |
| M9 | Staging and hardening | 6 | M8 | Deployed staging with rate limits, anti-cheat flags, reviewed security; ADR-014 | [`M9-staging-hardening.md`](docs/milestones/M9-staging-hardening.md) | `m9-complete` |
| M10 | Polish and alpha | 7 | M8 (T01 can start after M3) | Accessible, responsive, animated, with sound; alpha released; ADR-015, ADR-016 | [`M10-polish-alpha.md`](docs/milestones/M10-polish-alpha.md) | `m10-complete` |
| M11 | Launch readiness | 6 | M9, M10 | Load tested, monitored, end-to-end suites green; public launch `v1.0.0` | [`M11-launch-readiness.md`](docs/milestones/M11-launch-readiness.md) | `m11-complete` |

## M0 Foundations

File: `docs/milestones/M0-foundations.md`. Tag when finished: `m0-complete`.

| Task   | Title                                         | Status      | PR                               | Commit  | Done on    |
| ------ | --------------------------------------------- | ----------- | -------------------------------- | ------- | ---------- |
| M0-T01 | Initialize the repository and git conventions | Done        | n/a (bootstrap commit on main)   | cc51e30 | 2026-11-05 |
| M0-T02 | Scaffold the monorepo and pin versions        | Done        |#1| 80f3dfc | 2026-11-05 |
| M0-T03 | Lint, format, hooks and documentation lint    | Done        |#2|d90869d|2026-11-07|
| M0-T04 | Test tooling and CI                           | Done        |#5|722bf34|2026-11-07|
| M0-T05 | Documentation skeleton                        | Done        |#6|cab55e4|2026-11-08|
| M0-T06 | ADRs, dependency verification and license     | Done        |#7|3aa4c1b|2026-11-10|
| M0-T07 | Narrow `jsdoc/require-example`: exempt `@internal`, add fixtures | Done |#8|9c6c701|2026-11-11|
| M0-T08 | Carry the full mine-exposure rule into the docs; open D-14 | Done |#8|9c6c701|2026-11-11|
| M0-T09 | Snapshot git state and `--with-git`; remove the per-task verify scripts | Done |#8|9c6c701|2026-11-11|
| M0-T10 | Advisory check in CI, branch-name check, engine-strict, wider marker scan | Done |#8|9c6c701|2026-11-11|
| M0-T11 | Documentation tidy-ups and ADR errata | Done |#8|9c6c701|2026-11-11|

## M1 Engine Core

File: `docs/milestones/M1-engine-core.md`. Tag when finished: `m1-complete`.

| Task   | Title                                                 | Status      | PR  | Commit | Done on |
| ------ | ----------------------------------------------------- | ----------- | --- | ------ | ------- |
| M1-T01 | Core types, presets and config validation             | Done        |#10|ceaeee3|2026-11-13|
| M1-T02 | Board and neighbor math                               | Done        |#11|e2decf7|2026-11-14|
| M1-T03 | Game state, views and events                          | Done        |#12|f357725|2026-11-14|
| M1-T04 | Reveal and iterative flood fill                       | Done        |#13|67159eb|2026-11-15|
| M1-T05 | Flags and chording                                    | Done        |#14|f82d02f|2026-11-15|
| M1-T06 | Win and loss, status transitions, post-game rejection | Done        |#15|143f05b|2026-11-16|
| M1-T07 | Public API surface                                    | Done        |#16|a514a0a|2026-11-16|
| M1-T08 | M1 close-out: tracker cells, CHANGELOG, `@internal` lint gaps | Done |#17|d5ceee0|2026-11-17|
| M1-T09 | Carry `GameLost.mineIndex` into the D-14 docs         | Done |#17|d5ceee0|2026-11-17|
| M1-T10 | Property tests that reach chords: guided play, differential check | Done |#17|d5ceee0|2026-11-17|

## M2 Deterministic Engine

File: `docs/milestones/M2-deterministic-engine.md`. Tag when finished: `m2-complete`.

| Task   | Title                                   | Status      | PR  | Commit | Done on |
| ------ | --------------------------------------- | ----------- | --- | ------ | ------- |
| M2-T01 | In-engine PRNG                          | Done        |#22|aa412cf|2026-11-18|
| M2-T02 | Seeded board generator and safe opening | Done        |#23|0ef1497|2026-11-18|
| M2-T03 | `createGame` and the command log        | Done        |#24|c21bee8|2026-11-19|
| M2-T04 | `ReplayLog` and `replay`                | Done        |#25|6262635|2026-11-19|
| M2-T05 | Results and scoring                     | Done        |#26|6b499bf|2026-11-21|
| M2-T06 | Determinism and cross-environment tests | Done        |#27|6cdc41d|2026-11-21|
| M2-T07 | Bound the command log so every live game replays (review B1) | Done |#28|c73eb1e|2026-11-22|
| M2-T08 | M2 close-out: tracker, CHANGELOG, review on record (review I1, I2) | Done |#28|c73eb1e|2026-11-22|
| M2-T09 | M2 review minors (review M1 to M4, M6) | Done |#28|c73eb1e|2026-11-22|
| M2-T10 | Cross-environment digest of the fuzz outcomes (optional, review M5) | Done |#29|36e7964|2026-11-22|

## M3 Local Solo Client

File: `docs/milestones/M3-local-solo-client.md`. Tag when finished: `m3-complete`.

| Task   | Title                                          | Status      | PR  | Commit | Done on |
| ------ | ---------------------------------------------- | ----------- | --- | ------ | ------- |
| M3-T01 | Web scaffold and design tokens                 | Done        |#31|ce451d6|2026-11-24|
| M3-T02 | `GameSession` and `LocalSession`               | Done        |#32|c53fa73|2026-11-24|
| M3-T03 | Canvas board renderer                          | Done        |#33|4d742f6|2026-11-25|
| M3-T04 | Input controller                               | Done        |#34|14ee400|2026-11-25|
| M3-T05 | Game lifecycle, screens and difficulty         | Done        |#35|25ce9b2|2026-11-26|
| M3-T06 | Restart, retry same board, new board           | Done        |#36|a21870b|2026-11-27|
| M3-T07 | Local statistics                               | Done        |#37|d8b9d13|2026-11-27|
| M3-T08 | Accessibility basics and end-to-end smoke test | Done        |#38|f39fced|2026-11-28|
| M3-T09 | M3 close-out: tracker cells, session log, README status, CHANGELOG, review on record (review I1, M6) | Done |#39|185bb03|2026-11-29|
| M3-T10 | Fix documentation drift after M3-T08 (review I2, M1, M7) | Done |#39|185bb03|2026-11-29|
| M3-T11 | Manual check before the tag: expert board, three presets, both themes, a screen reader (review I3) | Done |#42|5016987|2026-11-30|
| M3-T12 | The game region takes the focus on a click inside it, so R keeps working (review I4) | Done |#40|5d26a70|2026-11-29|
| M3-T13 | Coverage threshold for `apps/web` (review I5) | Done |#39|185bb03|2026-11-29|
| M3-T14 | End-to-end: a loss, a retry and the records after a reload (review M3) | Done |#41|d52f6f6|2026-11-29|
| M3-T15 | Announce every message of one command, in order (review M2) | Done |#39|185bb03|2026-11-29|

M3 is tagged `m3-complete` only after M3-T11 is `Done` (developer decision of 2026-11-28); M3-T11 was done first, and the tag is set on the squash commit of the close-out pull request `docs: close out M3 [chore]`. M3-T12 and M3-T14 did not block the tag.

## M4 Mode Framework and Ghost Race

File: `docs/milestones/M4-mode-framework-ghost-race.md`. Tag when finished: `m4-complete`.

| Task   | Title                                    | Status      | PR  | Commit | Done on |
| ------ | ---------------------------------------- | ----------- | --- | ------ | ------- |
| M4-T01 | `GameMode` interface and registry        | Done        |#44|f005e18|2026-12-02|
| M4-T02 | `TimeAttackMode`                         | Done        |#45|09f661f|2026-12-03|
| M4-T03 | `RaceMode` and tie-break rules (ADR-010) | Done        |#46|f935e2a|2026-12-04|
| M4-T04 | Ghost recorder and player                | Done        |#47|6024b86|2026-12-05|
| M4-T05 | Ghost race UI                            | Done        |#48|7053873|2026-12-06|
| M4-T06 | M4 close-out: tracker cells, session log, README status, CHANGELOG, review on record (review I1) | Done |#49|34efd7b|2026-12-07|
| M4-T07 | Fix milestone-file drift: M4-T02 and M4-T04 wording, M5 acceptance and `threeBV` note (review M1, M2) | Done |#49|34efd7b|2026-12-07|
| M4-T08 | Test the second-report guard in `App` (review M3) | Done |#49|34efd7b|2026-12-07|
| M4-T09 | Safe-cell count from the preset in the race result (review M4) | Done |#49|34efd7b|2026-12-07|
| M4-T10 | Record the end-of-match and forfeit rule (new ADR); fix the M5-T04, M5-T05 and M6-T03 text (review I2) | Done |#52|7418f22|2026-12-07|
| M4-T11 | Record the exploded-mine marker (new ADR), tell M5-T01 and name the task that builds it (review I3) | Done |#53|f668263|2026-12-08|
| M4-T12 | Build the exploded-mine marker: `GameView.explodedMine`, the renderer cue, tests (ADR-018) | Done |#54|90f6362|2026-12-09|

M4-T06 to M4-T12 are the follow-ups of the M4 review and are all `Done`, with their PR, commit and date filled in. M4-T06 to M4-T09 were done in the review conversation (#49); M4-T10 (ADR-017, #52) and M4-T11 (ADR-018, #53) are decision records, and M4-T12 (#54) builds the exploded-mine marker that ADR-018 names. The re-review is `docs/reviews/M4-review-2.md` (2026-12-10): no blocking finding. M4 is tagged `m4-complete` on the squash commit of the close-out pull request `docs: close out M4 [chore]`, which commits what the re-review found missing (N1, N2, N4), as M3 was tagged on `docs: close out M3 [chore]`. M4-T10 came before M5-T04 and M4-T12 before M5-T01, as planned: the first fixes what `Match` does, and the second changed a type that the protocol schemas mirror.

## M5 First Networked Race

File: `docs/milestones/M5-first-networked-race.md`. Tag when finished: `m5-complete`.

| Task   | Title                                       | Status      | PR  | Commit | Done on |
| ------ | ------------------------------------------- | ----------- | --- | ------ | ------- |
| M5-T01 | Protocol package                            | Done        |#56|fd544ce|2026-12-11|
| M5-T02 | Transport abstraction                       | Done        |#57|5c141e9|2026-12-12|
| M5-T03 | Server skeleton                             | Done        |#58|f1947e1|2026-12-14|
| M5-T04 | `Match` state machine and `MatchManager`    | Done        |#59|b794d35|2026-12-15|
| M5-T05 | Authoritative command handling              | Done        |#60|b0e96a5|2026-12-17|
| M5-T06 | `RemoteSession` and `ViewMirror`            | Done        |#61|e90cd5a|2026-12-18|
| M5-T07 | Lobby UI                                    | Done        |#62|62f04d2|2026-12-19|
| M5-T08 | LAN end-to-end test and latency measurement | Done        |#65|2f6a6fb|2026-12-21|
| M5-T09 | Upgrade Vite to a patched release (review B1) |Done|#66|7c4eece|2026-12-23|
| M5-T10 | M5 close-out: tracker, session log, review on record, stale cells, rate-limit deviation, M5-T06 criterion (review I3, m2 to m4) |Done|#66|7c4eece|2026-12-23|
| M5-T11 | Align the M6 milestone file with what M5 built (review I4) |Done|#66|7c4eece|2026-12-23|
| M5-T12 | Manual LAN run on a second device and record its numbers (review I2) | Not started |   |       |         |
| M5-T13 | Make the mine layout unrecoverable from the opening: ADR, then build tasks (review I1) | Not started |   |       |         |
| M5-T14 | Engine: `drawBoard`, `ReplayLog` version 2 and `GameMode.createGameOn` (ADR-019) | Not started |   |       |         |
| M5-T15 | Server: draw the layout of a match at random (ADR-019) | Not started |   |       |         |

M5-T01 to M5-T08 are the milestone's build tasks and are `Done`. M5-T09 to M5-T13 are the follow-ups of the M5 review (`docs/reviews/M5-review.md`). `m5-complete` is tagged after M5-T09 to M5-T12; M5-T13 may be deferred past the tag if that is recorded, and is settled before M7. M5-T14 and M5-T15 build ADR-019 (from M5-T13); they do not block the tag, M5-T15 needs M5-T14, and both are done before M7-T04 stores replays. M4-T11 and M4-T12 come before M5-T01 and are both `Done` (the exploded-mine marker adds the field `explodedMine` to `GameView`, which the protocol schemas mirror; ADR-018). Before M5-T04, do M4-T10 (when a match ends, and when the layout is released). M4-T10 and M4-T11 are M4 decision records and M4-T12 is a build task (`docs/milestones/M4-mode-framework-ghost-race.md`).

## M6 Match Lifecycle and Reconnection

File: `docs/milestones/M6-lifecycle-reconnection.md`. Tag when finished: `m6-complete`.

| Task   | Title                                                   | Status      | PR  | Commit | Done on |
| ------ | ------------------------------------------------------- | ----------- | --- | ------ | ------- |
| M6-T01 | Sequencing, acks and pipelining semantics               | Not started |     |        |         |
| M6-T02 | Resume tokens, snapshots and single-connection takeover | Not started |     |        |         |
| M6-T03 | Disconnect grace period and forfeit (ADR-011)           | Not started |     |        |         |
| M6-T04 | Ready and countdown hardening                           | Not started |     |        |         |
| M6-T05 | `FaultyTransport` and the fault-injection suite         | Not started |     |        |         |

## M7 Accounts and Persistence

File: `docs/milestones/M7-accounts-persistence.md`. Tag when finished: `m7-complete`.

| Task   | Title                                         | Status      | PR  | Commit | Done on |
| ------ | --------------------------------------------- | ----------- | --- | ------ | ------- |
| M7-T01 | PostgreSQL, Drizzle and migrations            | Not started |     |        |         |
| M7-T02 | Better Auth integration with guests (ADR-012) | Not started |     |        |         |
| M7-T03 | Repositories and in-memory fakes              | Not started |     |        |         |
| M7-T04 | Persist matches and replays                   | Not started |     |        |         |
| M7-T05 | Profiles and statistics                       | Not started |     |        |         |
| M7-T06 | Match history                                 | Not started |     |        |         |
| M7-T07 | Client account UI                             | Not started |     |        |         |

## M8 Competitive Layer

File: `docs/milestones/M8-competitive-layer.md`. Tag when finished: `m8-complete`.

| Task   | Title                                 | Status      | PR  | Commit | Done on |
| ------ | ------------------------------------- | ----------- | --- | ------ | ------- |
| M8-T01 | `ReplayValidator`                     | Not started |     |        |         |
| M8-T02 | Solo ranked flow and leaderboard API  | Not started |     |        |         |
| M8-T03 | Leaderboard UI and ranked solo mode   | Not started |     |        |         |
| M8-T04 | `RatingSystem` and Glicko-2 (ADR-013) | Not started |     |        |         |
| M8-T05 | `Matchmaker`                          | Not started |     |        |         |
| M8-T06 | Ranked 1v1 flow                       | Not started |     |        |         |
| M8-T07 | Rating display and ranked leaderboard | Not started |     |        |         |

## M9 Staging Deployment and Hardening

File: `docs/milestones/M9-staging-hardening.md`. Tag when finished: `m9-complete`.

| Task   | Title                                                 | Status      | PR  | Commit | Done on |
| ------ | ----------------------------------------------------- | ----------- | --- | ------ | ------- |
| M9-T01 | Production build and container images                 | Not started |     |        |         |
| M9-T02 | Staging environment and continuous delivery (ADR-014) | Not started |     |        |         |
| M9-T03 | Rate limiting and message limits                      | Not started |     |        |         |
| M9-T04 | Anti-cheat heuristics and audit tool                  | Not started |     |        |         |
| M9-T05 | Security review                                       | Not started |     |        |         |
| M9-T06 | Backups, migrations policy and runbook                | Not started |     |        |         |

## M10 UX/UI Polish and Alpha

File: `docs/milestones/M10-polish-alpha.md`. Tag when finished: `m10-complete`.

| Task    | Title                                          | Status      | PR  | Commit | Done on |
| ------- | ---------------------------------------------- | ----------- | --- | ------ | ------- |
| M10-T01 | Visual identity and design system              | Not started |     |        |         |
| M10-T02 | Animations and transitions                     | Not started |     |        |         |
| M10-T03 | Sound effects and `AudioController`            | Not started |     |        |         |
| M10-T04 | Responsive layout and touch controls (ADR-015) | Not started |     |        |         |
| M10-T05 | Accessibility audit and fixes                  | Not started |     |        |         |
| M10-T06 | Performance optimization                       | Not started |     |        |         |
| M10-T07 | Alpha release and telemetry decision (ADR-016) | Not started |     |        |         |

## M11 Launch Readiness

File: `docs/milestones/M11-launch-readiness.md`. Tag when finished: `m11-complete`.

| Task    | Title                             | Status      | PR  | Commit | Done on |
| ------- | --------------------------------- | ----------- | --- | ------ | ------- |
| M11-T01 | End-to-end test suites            | Not started |     |        |         |
| M11-T02 | Load and performance testing      | Not started |     |        |         |
| M11-T03 | Monitoring and alerting           | Not started |     |        |         |
| M11-T04 | Error reporting and logging       | Not started |     |        |         |
| M11-T05 | Launch checklist and legal basics | Not started |     |        |         |
| M11-T06 | Public launch and feedback loop   | Not started |     |        |         |

_Total tasks: 111._
