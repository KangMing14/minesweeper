# Competitive Minesweeper

[![CI](https://github.com/KangMing14/minesweeper/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/KangMing14/minesweeper/actions/workflows/ci.yml)

A browser-based competitive Minesweeper: 1v1 races on an identical seeded board with a guaranteed safe opening, plus solo time-attack with leaderboards. TypeScript, pnpm monorepo, a deterministic engine and a server-authoritative backend. Inspired by the competitive feel of TETR.IO, not a copy of it.

**Status:** M0 Foundations, M1 Engine core, M2 Deterministic engine, M3 Local solo client and M4 Mode framework and ghost race are done and tagged; the next milestone is M5, the first networked race. The game can be played in the browser against the three classic difficulties, with the mouse and the keyboard, restart keys, local records, a live region for screen readers and Playwright end-to-end tests in CI; the board is a Canvas 2D renderer behind the `GameSession` seam, so the same UI will later run against a server. The M3 review and re-review are on record ([docs/reviews/M3-review.md](docs/reviews/M3-review.md), [docs/reviews/M3-review-2.md](docs/reviews/M3-review-2.md)); open accessibility items are in [docs/a11y-findings.md](docs/a11y-findings.md). The M4 review and re-review are on record ([docs/reviews/M4-review.md](docs/reviews/M4-review.md), [docs/reviews/M4-review-2.md](docs/reviews/M4-review-2.md)): no blocking finding, and the review's two decisions for the networked race are recorded: when a match ends ([ADR-017](docs/adr/ADR-017-race-end-and-forfeit.md)) and how the exploded mine is marked ([ADR-018](docs/adr/ADR-018-exploded-mine-marker.md), an optional `GameView.explodedMine`, built in M4-T12: a lost board marks the mine that was hit with a ring). What M4 built: the `GameMode` interface and the `ModeRegistry` (M4-T01) and the solo `TimeAttackMode` (M4-T02) exist in the engine, and the three difficulties of the menu now come from it; `RaceMode` and the race rules (M4-T03) are in the engine and settled in [ADR-010](docs/adr/ADR-010-race-rules.md); `GhostPlayer` (a recorded run played back as an opponent) and the store of best runs, `GhostStore` (M4-T04), are what the ghost race (M4-T05) plays against and keeps: after a win the menu offers "Race your ghost", a countdown and then your game on the board of your fastest win with that run playing beside it, decided by the race rules. M4-T06 to M4-T12 were the review's follow-ups, all done. M5 has started: `packages/protocol` (M5-T01) holds the validated messages of the networked race, a codec that refuses hostile frames, and a schema for replay logs; the transport (M5-T02), the server skeleton (M5-T03), the `Match` model (M5-T04) and the authoritative connection layer (M5-T05) are built, so a server started with `pnpm --filter server dev` can host a race over WebSocket frames; the client side of the same `GameSession` interface, `RemoteSession` and `ViewMirror` (M5-T06), is built and tested against a stand-in server, and the lobby (M5-T07) uses it: the menu has "Race online", with create or join by code, a lobby, a countdown, the race and a result screen, tested against the same stand-in server; M5-T08 runs it against the real server: two Chromium browsers create, join and race on a known board in Playwright, and the result screen shows the round trip of the player's commands. All eight tasks of M5 are built and reviewed ([M5 review](docs/reviews/M5-review.md)); the first run on a second device (M5-T12) is still a manual check whose numbers go in [ARCHITECTURE.md](ARCHITECTURE.md), "D-10 measurements". [ROADMAP.md](ROADMAP.md) has the status of every task. License: all rights reserved until launch ([ADR-008](docs/adr/ADR-008-license.md), [LICENSE](LICENSE)).

## Setup

Requires Node 24 LTS (`>=24.15.0`, see `.nvmrc`; an older Node makes `pnpm install` fail) and Git. pnpm is pinned by `packageManager` in `package.json` and provided by Corepack.

```bash
corepack enable
pnpm install
git config core.hooksPath   # must print .husky/_ ; if it prints nothing, run: pnpm prepare
```

On Windows, if pnpm fails to start after `npm i -g pnpm`, see the Windows note in [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md#getting-started).

## Scripts

| Command | What it does |
|---|---|
| `pnpm typecheck` | Type-check every package and every test file |
| `pnpm lint` / `pnpm format:check` | ESLint (TSDoc, boundaries, engine purity) / Prettier |
| `pnpm build` | `tsc -b`, the same build `typecheck` starts with |
| `pnpm --filter web dev` / `pnpm --filter web build` | The browser client: Vite dev server at `http://localhost:5173` / type check and production build into `apps/web/dist/` (CI runs the build) |
| `pnpm --filter server dev` / `pnpm --filter server start` | The game server (M5-T03): `dev` builds with `tsc -b` and starts it, `start` only starts the last build. It listens on `127.0.0.1:3000` (`GET /health`, WebSocket at `/ws`); settings are in `.env.example` |
| `pnpm format` | Prettier, writing changes |
| `pnpm check:todos` | Fails on any TODO, FIXME, XXX or HACK that does not name a task (code, workflow and shell files) |
| `pnpm check:links` | Fails on a broken relative link or anchor in any Markdown file |
| `pnpm test:lint-fixtures` | Proves each lint, TODO, branch-name and commit-message rule fires for the intended reason |
| `pnpm test` | Vitest, once |
| `pnpm test:browser` | The determinism suite in Chromium (Vitest browser mode); run `pnpm exec playwright install chromium` once first |
| `pnpm test:e2e` | The Playwright smoke tests (M3-T08): builds the client, serves it with `vite preview` and plays a seeded game in Chromium with the mouse and with the keyboard, checks a loss, a retry and the records after a reload, races a seeded ghost, and races two browsers through a test game server on port 3000 (M5-T08, which must be free); same Chromium as `test:browser` |
| `pnpm test:scripts`, `pnpm compare:fuzz-digests` | The tests of, and the run of, the Node-versus-Chromium comparison of the fuzz digests (after `pnpm test` and `pnpm test:browser`) |
| `pnpm test:affected` | Vitest on tests affected since `origin/main` (the pre-push hook) |
| `pnpm audit:prod` / `pnpm audit:all` | Dependency advisories: moderate or higher in production dependencies (CI) / high or higher anywhere (weekly workflow) |
| `pnpm test:coverage` | Vitest with coverage reports in `coverage/` |
| `pnpm docs:api` | TypeDoc API reference in `docs/api/` |

CI runs all of these on every pull request. Details, the git workflow and the doc-comment rules are in [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md).

## Controls

Implemented by the input controller (M3-T04) on the play screen (M3-T05). Start the app with `pnpm --filter web dev`, pick a difficulty, and play.

| Input | Action |
|---|---|
| Left click | Reveal the cell. On a revealed number: chord (open its neighbors when the flags around it match the number) |
| Right click | Flag or unflag a hidden cell |
| Middle click, or left and right together | Chord |
| Arrow keys | Move the keyboard cursor (stops at the edges). If you reached the board by keyboard (a game started with Enter, Tab, or the skip link) the cursor is already showing; after a mouse click, the first key you press only shows it |
| Space | Reveal the cursor cell |
| F | Flag or unflag the cursor cell |
| Enter or C | Chord at the cursor cell |
| R | Start a new board of the same difficulty (new seed), while the focus is in the game (the board, or anything on the play and result screens). A game in progress is dropped without asking |
| Shift+R | Retry the same board (same seed, same mines): start again from the opening |

The mouse acts when you release the button, over the cell where you release it. Releasing over a gap between cells does nothing. Ctrl+click is ignored. R and Shift+R (M3-T06) work only while the focus is inside the game area, which is the board on the play screen and anything on the play and result screens, including a click on the clock, the mine counter, the result figures or the finished board (M3-T08 and M3-T12, WCAG 2.1.4 Character Key Shortcuts); with the focus on the theme button, the page heading or the page outside the game they do nothing, and they never act on the menu. They are also ignored with Ctrl, Cmd or Alt held (Ctrl+R still reloads the page), while a key is held down, and in a text field. The result screen has buttons for both.

**Screen readers and keyboard.** The board is one focusable canvas (`role="application"`, named "Minesweeper board, 9 by 9") with a hidden key help. A polite live region says each move: the cell under the cursor (`Row 3, column 4, hidden`), what a reveal opened, flags placed and removed, a new game, a win with its time, and a loss (never where the mine was). A "Skip to board" link appears on the first Tab during a solo game (not in a ghost race or an online race). The live region, the board's role and the keyboard ring are covered by jsdom tests and by the Playwright smoke tests (`pnpm test:e2e`); nobody has tried them with a screen reader yet, see [docs/a11y-findings.md](docs/a11y-findings.md).

## How a game goes

1. **Menu.** Choose Beginner (9 × 9, 10 mines), Intermediate (16 × 16, 40 mines) or Expert (30 × 16, 99 mines). Each game gets a new random board. Once you have finished a game, a "Your records" table shows, for each difficulty, your games, wins, best time and average 3BV per second; the numbers are kept in this browser only, and a retry of the same board is not counted.
2. **Play.** The clock starts as soon as the board appears, not at your first click (solo play and races use the same start signal; decided in M4-T02, recorded in ADR-010). The HUD shows the clock and the mines left, which goes below zero if you place more flags than there are mines. The board has the keyboard focus from the start. Press R for a new board or Shift+R to retry this one while the focus is in the game; the game in progress is dropped without asking. "Change difficulty" returns to the menu and abandons the game.
3. **Result.** The heading says whether you cleared the board or hit a mine, with your time, the board's 3BV, 3BV per second and how many safe cells you cleared, and the finished board with its mines. "New board" plays the same difficulty on a new board, and "Retry this board" plays the same board again.
4. **Race your ghost.** After you have won a difficulty, the menu lists "Race on <difficulty>" with the time of your fastest win, which is your ghost: a recording of that run. A 3-2-1 countdown comes first; then you play the same board as the ghost, from the same start signal, while a bar and a small board show how far the ghost has got (it shows only cells the ghost has opened, never the mines). The race ends when you finish, hit a mine, or your ghost finishes first. The result says who won and why: faster time, a mine, or the ghost coming first; the same time is a tie. If you beat the ghost, your run becomes the new ghost, and "Race again" races it. Ghost races are not counted in your records, and R and Shift+R do nothing in a race; "Leave race" and "Change difficulty" go back to the menu. Ghosts are kept in this browser only.
5. **Race a friend online (M5-T07).** "Race online" on the menu opens the lobby. One of you picks a difficulty and presses "Create match"; the lobby shows a six-character code, with a "Copy code" button. The other types the code and presses "Join match" (capitals and spaces around the code do not matter). When both of you have pressed "I'm ready", a 3-2-1 counts down to a start signal that the server sets, and then you race on the same board. You see your own board and the other player's progress as a bar and a number, never their cells. Hitting a mine ends your run; the first player to clear the board ends the match, or it ends when both runs are over. The result page says who won and why, in your terms, and shows the finished board with its mines. "New match" opens a fresh lobby. If the connection to the server is lost, the match ends on your screen (there is no resuming yet). R and Shift+R do nothing in an online race.
6. **Stuck game.** A game that reaches the engine's limit of 100,000 commands without ending cannot go on; the play screen says so and offers "New board".

## Race a friend on your network

You need two browsers that can reach the machine that runs the server. The commands run from the repository root (see [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md), "Running the server", for every setting).

1. **Same machine, two tabs.** `pnpm --filter server dev` in one terminal and `pnpm --filter web dev` in another; open `http://localhost:5173` twice and follow "Race a friend online" above. The default settings allow exactly this.
2. **Two devices on one network.** On the machine that runs the server, find its address on the network (for example `192.168.1.20`) and start the server so that it listens on every interface and accepts the page's origin: `HOST=0.0.0.0` and `ALLOWED_ORIGINS=http://192.168.1.20:5173` (put them in `.env`, copied from `.env.example`, or in the environment; on Windows PowerShell use `$env:HOST = '0.0.0.0'`). Start the web app so that it listens on the network too (`pnpm --filter web dev --host`) and open `http://192.168.1.20:5173` on both devices. The page connects to port 3000 of the machine it came from; to point it elsewhere build or start it with `VITE_SERVER_URL=ws://<address>:3000/ws`. The first device creates a match, the second joins with the code. Windows may ask to allow Node through the firewall. "Copy code" does not work on a plain `http` address that is not `localhost`; select the code by hand.
3. **If it does not connect**, the lobby says it could not reach the server and names the address. Check that the server is running and that the page's address, exactly as in the browser's address bar, is in `ALLOWED_ORIGINS`.

Do not leave `HOST=0.0.0.0` on a network you do not trust: there is no rate limit yet (M9-T03). The two-browser race is tested end to end (`pnpm test:e2e`, M5-T08). After a match the result screen ends with a line, "Round trip to the server: median ... ms, 95th percentile ... ms", measured on that device; [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md), "Measuring the race by hand", says how to record a run on a second device.

## Repository layout

| Path | Role |
|---|---|
| `packages/engine` | Pure, deterministic game logic (no DOM, Node APIs, clocks or `Math.random`) |
| `packages/protocol` | Wire-message schemas and shared types |
| `apps/server` | Authoritative game server (Fastify and `ws`) |
| `apps/web` | Browser client (React, Vite, Canvas 2D) |
| `docs/` | Spec, master plan, milestone files, ADRs, workflow guides |
| `tools/`, `scripts/` | Verification scripts, lint fixtures, repository checks |

## Documentation

| Read this | For |
|---|---|
| [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) | The concept, the MVP, what is out of scope, a glossary |
| [ROADMAP.md](ROADMAP.md) | Milestone index and the status of all 109 tasks |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Diagrams, package layout, dependency rule, canonical names |
| [DECISIONS.md](DECISIONS.md) | ADR index, open decisions, dependency pins |
| [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md) | Git workflow, tooling, tests, CI, the task loop |
| [CHANGELOG.md](CHANGELOG.md) | What changed, by task |
| [CLAUDE.md](CLAUDE.md) | Read order and rules for AI assistants working here |
| [docs/workflow/HOW_TO_USE.md](docs/workflow/HOW_TO_USE.md) | The developer's guide to running the project one task at a time |
| [Design spec](docs/superpowers/specs/2026-11-04-competitive-minesweeper-design.md) and [master plan](docs/superpowers/plans/2026-11-04-competitive-minesweeper-roadmap.md) | The approved source documents |
