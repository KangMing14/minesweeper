# M5 First Networked Race

**Goal:** two browsers race on an identical board through an authoritative server, on localhost and across a LAN.
**Depends on:** M4. **Brief phases:** 5 and 6 (first half).
**Baseline skills for every task:** `/test-driven-development`, `/verification-before-completion`. Run `/requesting-code-review` at milestone end; use `/systematic-debugging` for synchronization bugs (this is the highest-risk milestone). Use `/system-design` before T04 if the match/connection model needs rethinking.

## Conversation Handoff Package

1. **Project context.** Browser-based competitive Minesweeper in TypeScript, OOP, pnpm monorepo (`packages/engine`, `packages/protocol`, `apps/server`, `apps/web`). MVP: 1v1 race on an identical seeded board with a guaranteed shared safe opening. The server is authoritative: it holds the real board, runs the engine, and sends clients only revealed cells; mine positions never leave the server mid-match. Clients may pipeline commands. `RemoteSession` implements the same `GameSession` interface as `LocalSession`.
2. **Tasks:** M5-T01 to M5-T08, in order; then the follow-ups of the M5 review, M5-T09 to M5-T13 (M5-T09 before M5-T12), then the build tasks of ADR-019, M5-T14 and M5-T15.
3. **Prerequisites and baseline:** tag `m4-complete`. Copy the actual exported signatures of `GameMode`, `ModeRegistry`, `RaceMode`, `createGame`, `Game`, `GameEvent`, `GameView`, `Command`, `ReplayLog`, and the web `GameSession`, `PlayerAction`, `LocalSession` before starting.
4. **Locked decisions:** ADR-001..010; Fastify + `ws` in one process (no framework like Colyseus); Zod for all message validation; single-round matches (D-03); server timestamps each command on receipt as `t = serverNow - match.startedAtServerMs`; no Redis; in-memory match storage for now.
5. **Deliverables:** protocol schemas, `Transport` abstraction with in-memory and WebSocket implementations, server skeleton, `Match` state machine and `MatchManager`, authoritative command handling, `RemoteSession`, lobby UI, LAN end-to-end test.
6. **Acceptance:** two browser contexts create and join a match by code, race, and receive the same winner; an automated leak test proves no mine information is sent before the match result is final for both players (D-14, ADR-010; a player's own game over is earlier than that); the race also works from a second device on the LAN.
7. **Skills:** baseline; `/system-design`; `/code-review` on T05 (security-sensitive); `/frontend-design` for T07.
8. **Documents:** spec sections 4.3, 4.4 and 4.6; `ARCHITECTURE.md`. Update: `ARCHITECTURE.md` (protocol, server, remote session, known limit D-10), `DEVELOPMENT_GUIDE.md` (running server and LAN), `ROADMAP.md`, `CHANGELOG.md`. In this milestone switch `eslint-plugin-jsdoc` to `error` for `apps/*` (M5-T03).

**Message vocabulary fixed for this milestone** (field names are canonical):
- Client to server: `hello { protocol: number; resumeToken?: string }`, `create { modeId: ModeId; preset: string }`, `join { code: string }`, `ready {}`, `cmd { seq: number; action: PlayerAction }`.
- Server to client: `welcome { playerId: string; resumeToken: string; serverTimeMs: number }`, `lobby { code: string; players: { id: string; ready: boolean }[] }`, `countdown { startsAtServerMs: number }`, `started { config: BoardConfig; startedAtServerMs: number; view: LiveGameView }`, `delta { ackSeq: number; events: DeltaEvent[]; tMs: number }`, `opponentProgress { revealed: number }`, `result { outcome: MatchOutcome; results: PlayerResult[]; view: FinishedGameView }`, `error { code: string; message: string }`.
- **Changed in M5-T01 (developer decision of 2026-12-11, option A).** `result` has a required `view`, the recipient's own final view, the one frame that may carry `exposedMines` and `explodedMine` (ADR-017, ADR-018). `LiveGameView` is `GameView` without those two fields; `DeltaEvent` is `GameEvent` with `GameLost.mineIndex` removed. Both are types of `@minesweeper/protocol`, built from the engine's types.
- All encoded as JSON text frames via `encodeMessage`/`decodeMessage`; maximum frame size 4 KB for client messages.

---

### M5-T01 Protocol package

- **Objective:** one validated message vocabulary shared by client and server.
- **Description:** Zod schemas, inferred types, encode/decode helpers, and the replay-log schema. D-14 note (ADR-010): the `result` frame is the one place where the layout-derived numbers of both players (the `threeBV` of each `PlayerResult`, and `threeBVPerSecond` if a result record is sent) travel, and only when the match result is final for both players; no earlier frame, the `delta` included, may carry one, so its schema must not be looser than that.
- **Prerequisites:** M4, including M4-T12 (the exploded-mine marker adds a field to `GameView`, which the schemas mirror; [ADR-018](../adr/ADR-018-exploded-mine-marker.md)).
- **Implementation guidance:** `PROTOCOL_VERSION = 1`. `ClientMessageSchema` and `ServerMessageSchema` as discriminated unions on `type`. `decodeMessage(raw: string, schema)` returns a typed message or a `ProtocolError` (invalid JSON, oversize, unknown type, schema violation) and never throws on hostile input. Add `ReplayLogSchema` mirroring the engine's `ReplayLog`, with bounds (command count, index range): the command count is `MAX_REPLAY_COMMANDS`, a public engine value since M2-T07, and the schema must not be looser than `validateReplayLog`; unknown keys on a command are rejected or stripped (the engine ignores them and `Game.log()` drops them, M2-T09). Reuse engine types where possible; do not duplicate engine logic. The `delta` schema must not be able to carry a mine position: it has a variant for a player's DNF that has no `mineIndex`, and the mine layout appears only in `result` (D-14, ADR-010). The `GameView` schema has the optional `explodedMine` (a cell index of the board, like the entries of `exposedMines`; ADR-018): wherever `exposedMines` can appear, `explodedMine` can, and nowhere else, so the `delta` has no way to carry it, and a `started` view or a resume snapshot sent before the match ends has neither (ADR-017). Settle in this task whether `protocol` may import engine values (for example constants for the `ReplayLogSchema` bounds) or only types, then make spec 4.1, ADR-001's wording in `ARCHITECTURE.md` and the lint rule agree (`import type` enforcement if types only).
- **Expected output:** `packages/protocol/src/` messages, schemas, codec, tests; exports from `index.ts`; API-surface test.
- **Testing requirements:** every message type round-trips (a finished view with `explodedMine` and `exposedMines` included, and a `delta` that tries to carry `explodedMine` rejected); each of: invalid JSON, 5 KB frame, missing field, wrong type, extra unknown type, negative `seq`, non-integer index is rejected with a `ProtocolError`; fuzz test: random strings never throw.
- **Acceptance criteria:** tests pass; TypeDoc clean.
- **Relevant skills:** baseline.
- **Documentation updates:** `ARCHITECTURE.md` (message table); TSDoc.

### M5-T02 Transport abstraction

- **Objective:** make networking testable without sockets.
- **Description:** `Transport` interface with in-memory and WebSocket implementations.
- **Prerequisites:** M5-T01.
- **Implementation guidance:** `interface Transport { send(message: string): void; onMessage(handler: (message: string) => void): void; onClose(handler: (code: number) => void): void; close(code?: number): void; readonly isOpen: boolean }` in `protocol`. `InMemoryTransport.pair()` returns two linked transports with configurable synchronous or microtask delivery. `WebSocketTransport` (browser) and a server-side wrapper over `ws` live in the apps.
- **Expected output:** `protocol/src/transport.ts`, `in-memory-transport.ts`, `apps/web/src/net/WebSocketTransport.ts`, `apps/server/src/net/ServerSocket.ts`, tests.
- **Testing requirements:** in-memory pair delivers in order; closing one side closes the other and fires `onClose`; sending after close throws or is ignored consistently (document which); WebSocket adapters tested against a local `ws` server.
- **Acceptance criteria:** tests pass.
- **Relevant skills:** baseline.
- **Documentation updates:** TSDoc; `ARCHITECTURE.md` (Adapter use).
- **Done in M5-T02 (choices and what later tasks rely on).** Sending after close is ignored, never thrown; one handler per event (a second call replaces the first; frames and a close that come before a handler are kept for it); `close` ends both ends and `onClose` gets the code once; `InMemoryTransport.pair({ delivery })` is `'sync'` by default or `'microtask'`; `WebSocketTransport.connect(url)` resolves with an open transport; `ServerSocket` must be created in the same tick as the `ws` `connection` event. `ws` 8.23.1 and `@types/ws` 8.18.2 are already installed (developer decision of 2026-12-12), so M5-T03 does not add them. Details: `ARCHITECTURE.md`, "Transport", and `DECISIONS.md`, "Transport abstraction (M5-T02)".

### M5-T03 Server skeleton

- **Objective:** a running server that accepts WebSocket connections and exposes health.
- **Description:** Fastify app, config, logging, `ws` upgrade endpoint, graceful shutdown.
- **Prerequisites:** M5-T02.
- **Implementation guidance:** config via a Zod-validated environment schema (`PORT`, `HOST`, `ALLOWED_ORIGINS`, `LOG_LEVEL`); pino logging with request and connection IDs; `GET /health`; `/ws` endpoint with origin check; each connection becomes a `Transport`. Graceful shutdown closes sockets with code 1001. Bind to `0.0.0.0` only when configured (LAN testing). Flip `eslint-plugin-jsdoc` to `error` for `apps/*` and fix warnings.
- **Expected output:** `apps/server/src/main.ts`, `config.ts`, `app.ts`, `.env.example`, tests.
- **Testing requirements:** health check responds; invalid config fails fast with a readable message; a disallowed origin is rejected; shutdown closes connections; no unhandled rejections on abrupt client disconnect.
- **Acceptance criteria:** `pnpm --filter server dev` starts; tests pass; lint at `error` for apps.
- **Relevant skills:** baseline.
- **Documentation updates:** `DEVELOPMENT_GUIDE.md` (running the server); `README.md`; `.env.example`.
- **Done in M5-T03 (choices and what later tasks rely on).** `createApp({ config, onConnection })` in `apps/server/src/app.ts` is the seam: M5-T04 passes a handler `(transport, context) => void` that runs in the same tick as the socket's `connection` event, and may set `onMessage` and `onClose` at once; the server's own bookkeeping uses the raw socket, so the `Transport`'s one close handler is the match code's. Without a handler the skeleton drops frames (size logged only). `loadConfig` reads `PORT` (3000), `HOST` (`127.0.0.1`), `ALLOWED_ORIGINS` (the local Vite origins) and `LOG_LEVEL` (`info`); a request with no `Origin` header is allowed; `/ws` answers 503, 404 and 403 before the upgrade; frames over `MAX_CLIENT_FRAME_BYTES` close the connection with 1009; a handler that throws gets 1011; shutdown closes with 1001 after refusing new upgrades. `pnpm --filter server dev` builds and runs `dist/main.js` (no watch mode). For the LAN test (M5-T08): `HOST=0.0.0.0` and the web client's address in `ALLOWED_ORIGINS`. `fastify` 5.12.8, `pino` 10.4.0 and `zod` 4.6.7 are installed in `apps/server`, and `jsdoc/require-jsdoc` is an error in `apps/*`. Details: `ARCHITECTURE.md`, "Server skeleton", and `DECISIONS.md`, "Server skeleton (M5-T03)".

### M5-T04 `Match` state machine and `MatchManager`

- **Objective:** the server's model of a race.
- **Description:** State-pattern `Match`, in-memory `MatchManager`, join codes.
- **Prerequisites:** M5-T03.
- **Implementation guidance:** `MatchState` implementations `LobbyState`, `CountdownState`, `PlayingState`, `FinishedState` (disconnect handling arrives in M6). `MatchManager.create(modeId, preset): Match` generates a short join code (unambiguous alphabet, 6 characters, collision-checked), `join(code, player): Match`, `get(code)`, `remove`. Inject `ServerClock { nowMs(): number }` and an RNG for seeds (`crypto.randomInt`) so tests are deterministic. Matches hold at most two players; extra joiners get an `error`. Settle D-03 as single-round in a comment and `DECISIONS.md`. When a match ends is [ADR-017](../adr/ADR-017-race-end-and-forfeit.md): the first win moves `PlayingState` to `FinishedState` at once, and the other player's game is ended by the server and scored as a DNF by its progress at that moment (`decide` rule 3); a match with no winner moves to `FinishedState` when both runs are over (a mine, a forfeit, or the command limit of M2-T07); `Match` never passes `forfeited` for a player whose game has ended; there is no match timeout in M5. Run `/system-design` first if the object model feels wrong.
- **Expected output:** `apps/server/src/match/` (`match.ts`, `states/*.ts`, `match-manager.ts`), tests.
- **Testing requirements:** legal and illegal transitions; the first win ends the match and the other player's game is scored as a DNF by its progress (ADR-017); a match with one mine hit and one run still going stays in `Playing`; third player rejected; join with an unknown code rejected; both ready moves to countdown; code collisions retried; completed matches removed after a configurable TTL.
- **Acceptance criteria:** tests pass with a fake clock; no timers left running after `remove`.
- **Relevant skills:** baseline; `/system-design`.
- **Documentation updates:** `ARCHITECTURE.md` (match lifecycle as implemented), `DECISIONS.md`.
- **Done in M5-T04 (choices and what later tasks rely on).** `apps/server/src/match/` holds `Match` (the four states `LobbyState`, `CountdownState`, `PlayingState`, `FinishedState`; one round, D-03), `MatchManager`, `ServerClock`, `Timers`, `SystemClock`, `MatchError` (a `code` per refusal) and a test kit in `apps/server/test/matchKit.ts`; `apps/server/src/index.ts` is still empty. `Match.apply(playerId, { type, index })` stamps `t` itself (from its clock and the planned start signal, never lower than the player's last) and returns `{ playerId, t, events, progress, ended }` with `events` already free of `mineIndex`; `liveView` never has the layout; `finalView` and `result` exist only after the match has ended (D-14, ADR-017, ADR-018). A command is one step (the end is evaluated after each command; M5-T05 chooses and pins it). A match builds its own `RaceMode(preset)`; `'time-attack'` is refused. Listeners hear `lobby`, `countdown`, `started` and `finished`. Not built: the handler that plugs the match into `createApp({ onConnection })` (the M5-T03 note above says M5-T04, this task's text does not list it, M5-T05 lists only `command-handler.ts`): the developer decides which task builds it, recommended M5-T05; see `DECISIONS.md`, "Match state machine and MatchManager (M5-T04)". Details: `ARCHITECTURE.md`, "Match and MatchManager".

### M5-T05 Authoritative command handling

- **Objective:** the heart of fairness and security.
- **Description:** validate and apply `cmd` messages, send deltas and progress, finish the match.
- **Prerequisites:** M5-T04.
- **Implementation guidance:** on `cmd`: decode, check the match is `Playing`, check `seq` is exactly the player's last `seq + 1` (duplicates are re-acked without effect; gaps rejected; full semantics hardened in M6-T01), stamp `t` from the server clock (never take `t` from the client: it bounds `timeMs` and `threeBVPerSecond`, and the wall-clock bound of M8-T01 applies to a race too), call the player's `Game.apply` (it returns `[]` for every command once the game holds `MAX_REPLAY_COMMANDS` commands, M2-T07: answer such a command with an `error` and no `delta`, and let the rate limit and the match clock end the game), send `delta` to the actor (the engine's events with `mineIndex` removed from `gameLost` until D-14 allows it, plus `ackSeq` and `tMs`) and `opponentProgress { revealed }` to the opponent. The opponent never receives cell values or indices. On a finish or DNF, compute `PlayerResult` via the mode and, when the match ends (the first win, which ends the other player's game as a DNF by its progress, or, with no winner, both runs over; [ADR-017](../adr/ADR-017-race-end-and-forfeit.md)), call `decide` and send `result` to both, with the finished game's `exposedMines` only inside that player's own view and only once the release rule of D-14 (ADR-010) allows it; `delta` and `opponentProgress` never carry mine data, even after a DNF. Commands before `Playing` or after a player's game ended are rejected without state change (Review Focus #2). Do not log raw user input verbatim at info level.
- **Expected output:** `apps/server/src/match/command-handler.ts`, wiring into `PlayingState`, tests.
- **Testing requirements:** with `InMemoryTransport`, a scripted race completes with the expected `result`; **leak test (M3-T08: the text of the client's live region is built from `GameEvent` and never reads `mineIndex`; `RemoteSession` must feed it the same filtered events; `explodedMine` is one more outbound field next to `exposedMines`, `mineIndex` and the `threeBV` numbers):** serialize every outbound frame of a full game and assert that before the match result is final for both players (D-14) no frame to either client contains a mine index or an `explodedMine` (ADR-018: it is released with `exposedMines`, to both players at the moment the match ends, and not before), including the `delta` that reports a player's own DNF (by a plain reveal and by a chord that loses, whose engine event names a mine the player did not click) or an unrevealed cell value (scan messages for fields beyond the allowed shape); commands before start rejected; commands after finish rejected; duplicate `seq` is idempotent; schema-invalid frames are dropped with an `error` and the connection survives; tie on equal `tMs` resolves per ADR-010; the first win ends the match and no later command of either player is applied (ADR-017); the step in which the server evaluates the end of a match (one message or one tick) is chosen here and pinned by a test, so that two wins in one step go to `decide` rule 2.
- **Acceptance criteria:** tests pass; `/code-review` run with findings resolved.
- **Relevant skills:** baseline; `/code-review`; `/systematic-debugging`.
- **Documentation updates:** `ARCHITECTURE.md` (authoritative flow), spec cross-reference, TSDoc.

- **Done in M5-T05 (choices and what later tasks rely on).** The connection layer was built here too (developer decision of 2026-12-16): `apps/server/src/match/connection-handler.ts` (`createConnectionHandler`, wired in `main.ts`), `command-handler.ts` (`handleCommand`), `room.ts` (`MatchRoom`, `Seat`, `Peer`), `client-errors.ts` and `system-rng.ts`, with tests and `apps/server/test/raceKit.ts`. `seq` starts at 1 (`ackSeq: 0` means nothing yet); a duplicate is re-acknowledged with the latest `ackSeq` and no events; a gap or `seq` 0 is `bad-sequence`; a rejected command does not use up its number; the step is one command. The actor's `delta` always comes before the `result`; the opponent only ever gets `opponentProgress { revealed }`, and only when it changed. The layout, `explodedMine` and the `threeBV` numbers leave only in `result` (D-14), validated by `encodeMessage` before every send. `welcome` issues a resume token that is ignored until M6-T02; a dropped connection keeps its seat and nothing forfeits (M6). `result.results` and `outcome.winnerIndex` use join order, which is the order of `lobby.players`. The notes for M5-T06 and M5-T07 are in `DECISIONS.md`, "Authoritative command handling (M5-T05)".

### M5-T06 `RemoteSession` and `ViewMirror`

- **Objective:** the client side of the same `GameSession` interface.
- **Description:** implement `RemoteSession` over `Transport`, with a view mirror that applies server events.
- **Prerequisites:** M5-T05.
- **Implementation guidance:** `new RemoteSession(transport: Transport, clock: Clock)`. `dispatch(action)` assigns the next `seq`, sends `cmd`, and keeps the command in a pending queue (pipelining: do not wait for acks). `ViewMirror` applies `CellsRevealed`, `FlagToggled`, `GameWon`, `GameLost` events to a local `GameView`; flags are applied locally immediately (they are not hidden information) and reconciled on `delta`. The mirror cannot derive the exploded mine from events (the `delta`'s DNF notice carries no mine index, D-14); when the server gives a view that has `explodedMine` (ADR-018), the mirror's `view()` returns it unchanged, so the board has one rendering path for a local and a remote game. `elapsedMs()` uses an estimated offset from `welcome.serverTimeMs` and the countdown start. `subscribe`, `view`, `result` as in the interface, `isStuck()` as in `LocalSession` (M3-T02; the server's game is the same engine and has the same command limit), and `replayLog()` (M3-T06: `undefined` until the match has a log to give; the log holds the player's own commands and no mine position, and it must not be handed out in a way that releases the mine layout before the match result is final for both players, D-14). Errors from the server surface as a session event or callback (`onError`).
- **Expected output:** `apps/web/src/session/RemoteSession.ts`, `ViewMirror.ts`, tests.
- **Testing requirements:** with an in-memory server pair, a scripted game yields the same final `GameView` as `LocalSession` for the same seed; pipelined commands (five dispatches before any ack) are applied in order; out-of-order or duplicate deltas are ignored safely; a server view with `explodedMine` and `exposedMines` comes out of `view()` unchanged, and a mirror that has only seen deltas has neither; `dispose()` closes the transport; the UI components from M3 run unchanged against `RemoteSession`.
- **Acceptance criteria:** tests pass; no UI file imports `RemoteSession` directly (only through `GameSession`). **Amended 2026-12-23 (M5 review, m2):** the end of a match reaches the UI through class-only members of `RemoteSession` (developer decision of 2026-12-17), so the online screens under `apps/web/src/screens/lobby/` may import its types (`RemoteSession`, `RemoteMatchResult`); everything about playing the board still goes through `GameSession`.
- **Relevant skills:** baseline.
- **Documentation updates:** `ARCHITECTURE.md` (session adapters); TSDoc.
- **Done in M5-T06 (choices and what later tasks rely on).** `apps/web/src/session/RemoteSession.ts`, `ViewMirror.ts`, tests, and the kit `apps/web/test/remoteKit.ts`. Developer decisions of 2026-12-17: `GameSession.subscribe` takes `GameEvent | DeltaEvent` (a server's `gameLost` has no `mineIndex`); `replayLog()` is always `undefined` for a remote game (the seed is never sent, D-14); the end-of-match signal and the lobby hand-off are class-only members of `RemoteSession` (`onMatchEnd`, `matchResult()`, `onServerMessage`, `onError`, `opponentRevealed()`), not interface members. `RemoteSession` owns the transport's one message handler from `start()`: the lobby must **not** set a handler, it sends `hello`, `create`, `join` and `ready` with `transport.send(encodeMessage(...))` and watches `welcome`, `lobby`, `countdown` and `error` through `onServerMessage`. `view()` throws before `started`. `result()` is a `GameResult` only after the `result` frame and only for a player whose own game was won or lost; a player cut off by the other's win has no `GameResult`, a `'playing'` view with the layout, and `matchResult()` (`you` is the position in `results` and `winnerIndex`). **The `result` frame is not a game event**, so the M3 `PlayScreen` never reports a finish for a remote game; the race screen of M5-T07 must use `onMatchEnd`. Details: `ARCHITECTURE.md`, "Remote session"; `DECISIONS.md`, "Remote session (M5-T06)".

### M5-T07 Lobby UI

- **Objective:** a usable flow from menu to a live race.
- **Description:** create or join by code, ready up, countdown, race, result.
- **Prerequisites:** M5-T06.
- **Implementation guidance:** screens: "Create match", "Join match" (code input), lobby (players and ready state, copyable code), countdown overlay driven by `countdown.startsAtServerMs`, race screen reusing the ghost race layout with the opponent's `opponentProgress` as a bar, result screen from `result`. Connection status indicator. Copy written with `/ux-copy`. Server URL from build-time config.
- **Expected output:** `src/screens/lobby/`, `src/net/connect.ts`, tests.
- **Note from M5-T06:** see "Done in M5-T06" above. Build the race screen on `onMatchEnd` and `matchResult()`, not on `PlayScreen`'s finish report; give the lobby no transport handler of its own; show `opponentRevealed()` as the opponent bar; word "the other player won" yourself (`describeRace` is about a ghost).
- **Testing requirements:** component tests with an in-memory server; error states (invalid code, full match, connection refused) display useful messages; the race screen never shows opponent cell data.
- **Acceptance criteria:** manual two-tab race works.
- **Relevant skills:** baseline; `/frontend-design`; `/ux-copy`.
- **Documentation updates:** `README.md` (how to play a LAN race), `ARCHITECTURE.md`.
- **Done in M5-T07 (choices and what later tasks rely on).** `apps/web/src/net/connect.ts` (`serverUrl()`, `connectionOver`, `connectToServer`) and `apps/web/src/screens/lobby/` (`OnlineScreen`, `onlineFlow.ts`, `ChooseStep`, `LobbyStep`, `CountdownStep`, `OnlineRaceScreen`, `OnlineResultScreen`, `Lane`, `ConnectionStatus`, `lobbyCopy.ts`), tests, and the store and menu entries (`online` screen, `startOnline`, `MenuScreen.onOnline`). The online race is one screen of the client with phases inside it; it owns the connection (opened on appearing, disposed on leaving) and listens only through the session's taps. The server address is `VITE_SERVER_URL`, else port 3000 on the page's host. The result is worded from the player's seat and tells a mine from being cut off by the player's own final view. Not done here: seeing it in a real browser, a screen reader, the real server (M5-T08), resume (M6). Details: `ARCHITECTURE.md`, "Online race screen"; `DECISIONS.md`, "Online race screen (M5-T07)"; `docs/a11y-findings.md`, L1 to L6.

### M5-T08 LAN end-to-end test and latency measurement

- **Objective:** prove the first networked race works for real, and measure it.
- **Description:** Playwright two-context race plus a documented LAN run and latency numbers.
- **Prerequisites:** M5-T07.
- **Note from M5-T07:** see "Done in M5-T07" above and `DECISIONS.md`, "Online race screen (M5-T07)", "For M5-T08". The server draws the seed of a match and no client sees it, so the test cannot compute the winning cells with `planWin`: decide with the developer how the test gets a known board (a test-only server entry with a scripted `Prng`; not a seed parameter in the product). The names to find in the page are listed there. The page asks for `ws://<its own host>:3000/ws`, so `vite preview` on `127.0.0.1:4173` and a server on port 3000 work with the default `ALLOWED_ORIGINS`.
- **Implementation guidance:** Playwright starts the server and the built client; two browser contexts create, join, ready, race with the engine-driven strategy from M3-T08 (one player clears the board, the other stops), and assert both see the same result. Add timing instrumentation: log round-trip `cmd` to `delta` latency per command; the test reports p50 and p95 on localhost. Manually run on a second device over Wi-Fi (server bound to `0.0.0.0`) and record results in `ARCHITECTURE.md` under "Known limits (D-10)".
- **Expected output:** `e2e/race.spec.ts`, CI job, latency note, LAN instructions.
- **Testing requirements:** the e2e test passes in CI; localhost p95 under 50 ms (a sanity bound, not the production target of 150 ms regional).
- **Acceptance criteria:** CI green; manual LAN run documented; tag `m5-complete` after review.
- **Relevant skills:** baseline; `/requesting-code-review`.
- **Documentation updates:** `ARCHITECTURE.md` (D-10 measurement), `DEVELOPMENT_GUIDE.md`, `ROADMAP.md`, `CHANGELOG.md`.
- **Done in M5-T08 (choices and what later tasks rely on).** `e2e/race.spec.ts` races two browsers on the beginner board and reads the round-trip line on the expert board (`@latency`); the board is known because `e2e/support/raceServer.ts` runs the compiled server with a scripted `Prng` (`RACE_SEED`), not because the product has a seed parameter. `RemoteSession` records the round trip of each command (`roundTripSamplesMs()`, `roundTrip()`, class-only) and the online result screen shows it. `playwright.config.ts` starts the game server on port 3000 (never reused) and then the client, and runs `@latency` as its own project after the others (`--no-deps` to run one file). The manual LAN run and its numbers are the developer's: `ARCHITECTURE.md`, "D-10 measurements", has the empty rows, and `DEVELOPMENT_GUIDE.md`, "Measuring the race by hand", the steps. The 50 ms bound is held by `e2e/server-latency.spec.ts` (the server alone, no browser); the browser's own figure is reported and guarded at 250 ms, because it failed the 50 ms bound on the first CI run on `main` (55 ms). The spec covers no disconnect, resume or forfeit (M6). See `DECISIONS.md`, "Race end-to-end test and the round trip (M5-T08)".

### M5-T09 Upgrade Vite to a patched release

- **Objective:** no development server of this repository has the critical advisory GHSA-p4f5-76q4-ffq7.
- **Description:** review finding B1. `vite` 8.3.5 allows remote code execution on a network-exposed dev server, and the LAN instructions expose it.
- **Prerequisites:** M5-T08.
- **Implementation guidance:** change the exact pin in `package.json` and `apps/web/package.json` following the pin rules of `DECISIONS.md` (ADR-005): the newest eligible stable release that is patched.
- **Expected output:** both `package.json` files, `pnpm-lock.yaml`.
- **Testing requirements:** `pnpm audit:all` fails before and exits 0 after; the unit tests, the web build and the end-to-end specs pass.
- **Acceptance criteria:** no critical or high advisory in `pnpm audit:all`; CI green.
- **Relevant skills:** baseline.
- **Documentation updates:** `DECISIONS.md` (pin table, advisories), `CHANGELOG.md`.

### M5-T10 M5 close-out

- **Objective:** the repository says what is true about M5.
- **Description:** review findings I3 and m2 to m4.
- **Prerequisites:** M5-T09.
- **Implementation guidance:** commit the tracker cells of M5-T08 and its session log as they are in the snapshot; commit the review; fix the stale "Arrives" cells of `ARCHITECTURE.md`; record the missing rate limit as an accepted deviation until M9-T03, with its condition; amend the M5-T06 criterion on UI imports of `RemoteSession`.
- **Expected output:** documents only.
- **Testing requirements:** `pnpm check:links`, `check:todos` and `format:check`; every item above is found in its file.
- **Acceptance criteria:** each finding named in the description is closed in a file.
- **Relevant skills:** baseline.
- **Documentation updates:** `ARCHITECTURE.md`, `DECISIONS.md`, `README.md`, `CHANGELOG.md`, this file.

### M5-T11 Align the M6 milestone file with what M5 built

- **Objective:** M6 starts from true statements.
- **Description:** review finding I4.
- **Prerequisites:** M5-T10.
- **Implementation guidance:** in `M6-lifecycle-reconnection.md`, use the implemented error codes and types (`bad-sequence`, `illegal-state`, `LiveGameView`, an empty `delta` as the re-acknowledgement) and list ADR-017 and ADR-018. No code changes.
- **Expected output:** `docs/milestones/M6-lifecycle-reconnection.md`.
- **Testing requirements:** each corrected name is compared with the source file that defines it; `pnpm check:links`.
- **Acceptance criteria:** the M6 file names no error code or type that contradicts the code.
- **Relevant skills:** baseline.
- **Documentation updates:** the M6 file, `CHANGELOG.md`.

### M5-T12 Manual LAN run on a second device

- **Objective:** the last acceptance criterion of the milestone is shown.
- **Description:** review finding I2. Needs the developer's hardware.
- **Prerequisites:** M5-T09.
- **Implementation guidance:** follow `DEVELOPMENT_GUIDE.md`, "Measuring the race by hand", on a trusted network.
- **Expected output:** the second-device row of "D-10 measurements" in `ARCHITECTURE.md`.
- **Testing requirements:** a race between two devices finishes and both show the same winner.
- **Acceptance criteria:** the row is filled.
- **Relevant skills:** baseline.
- **Documentation updates:** `ARCHITECTURE.md`.

### M5-T13 Make the mine layout unrecoverable from the opening

- **Objective:** a client cannot compute the mines from what it is given.
- **Description:** review finding I1: the seed is a uint32 and the generator is public, so the opening identifies the board.
- **Prerequisites:** M5-T10, and a decision of the developer.
- **Implementation guidance:** write an ADR that supersedes the generator-stability note (and what it touches of ADR-002), with a new `ReplayLog` version; then add the build tasks. Settle before M7 stores replays.
- **Expected output:** a new ADR and new task rows.
- **Testing requirements:** none for the ADR; the build tasks carry theirs.
- **Acceptance criteria:** the ADR is accepted and the build tasks are listed.
- **Relevant skills:** baseline; `/architecture`.
- **Documentation updates:** `DECISIONS.md`, `ARCHITECTURE.md`, `ROADMAP.md`.

### M5-T14 Engine support for server-drawn boards

- **Objective:** the engine can draw a board from any `Prng`, play it and replay it.
- **Description:** the engine half of [ADR-019](../adr/ADR-019-server-drawn-race-layouts.md).
- **Prerequisites:** M5-T13.
- **Implementation guidance:** `drawBoard(config, prng, policy?)`, used by `SeededBoardGenerator`, which still validates the config before it creates the `Prng` (a bad config is reported before a bad seed); `SeededReplayLog`, `LayoutReplayLog` and `ReplayLog` as their union; `validateReplayLog` and `replay` for both versions; `GhostPlayer` plays both; `GameMode.createGameOn(board)` in `RaceMode` and `TimeAttackMode` through `ModeGames`. Narrow the readers of `log.seed` in `apps/web` (ghost store, store, ghost race) so they accept version 1 only; no behavior changes there. `ReplayLogSchema` stays version 1 only. Never edit `fixtures/boards.json`.
- **Expected output:** `packages/engine/src/`, the API-surface snapshot, the narrowing in `apps/web/src/`, tests.
- **Testing requirements:** `drawBoard(config, createPrng(seed))` equals `SeededBoardGenerator.generate(config, seed)` and the golden boards are unchanged; a game on a drawn board and its version 2 log replay to the same view and result, also through JSON; each rule of a version 2 log is refused with `InvalidReplayError`; `ReplayLogSchema` rejects a version 2 log; the ghost store refuses one; `createGameOn` refuses a board of another config.
- **Acceptance criteria:** tests pass; every version 1 test passes with no change of meaning; TypeDoc clean.
- **Relevant skills:** baseline.
- **Documentation updates:** `ARCHITECTURE.md` (generation, replay, modes, canonical names), `CHANGELOG.md`.

### M5-T15 The server draws the layout

- **Objective:** no seed stands behind a race board.
- **Description:** the server half of [ADR-019](../adr/ADR-019-server-drawn-race-layouts.md); closes review finding I1.
- **Prerequisites:** M5-T14.
- **Implementation guidance:** remove the seed from `Match`, `MatchOptions` and `MatchData`. `MatchManager` gets an option that makes a board, by default `drawBoard(config, rng)` over `systemRng`; join codes keep using `rng`. The board is drawn when play begins and held by the match; `createGameOn` builds both games; `finalView` reads the mines from that board and no longer rebuilds them. `e2e/support/raceServer.ts` passes `drawBoard(config, createPrng(RACE_SEED))`, a new generator for each match, which gives the boards the specs expect today.
- **Expected output:** `apps/server/src/match/`, `e2e/support/`, tests.
- **Testing requirements:** both players of a match share one board; two matches ask for two boards; no board exists before play begins; the leak tests and the end-to-end specs pass.
- **Acceptance criteria:** no seed remains in `apps/server/src/`; tests pass; `/code-review` run (security-sensitive).
- **Relevant skills:** baseline; `/code-review`.
- **Documentation updates:** `ARCHITECTURE.md` (match, race end-to-end test, known limits), `M7-accounts-persistence.md` (M7-T04 records the board, not a seed, and builds version 2 logs), `CHANGELOG.md`.
