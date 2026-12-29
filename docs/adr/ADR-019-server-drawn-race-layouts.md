# ADR-019: The server draws the mine layout of a race at random

- Status: Accepted
- Date: 2026-12-26
- Task: M5-T13
- Settles: none (opens D-15)
- Supersedes: in part, [ADR-002](ADR-002-deterministic-engine.md) and the "Generator stability (M2-T02)" note of `DECISIONS.md`

## Context

A race board is derived from a seed of 32 bits by a generator that is public and ships in the client, and every player receives the opening in `started.view`. A client can therefore try every seed and keep the one whose board gives that opening. The M5 review did this for one intermediate board on one CPU core within 270 seconds, and the one candidate it found matched the seed and all 40 mines (`docs/reviews/M5-review.md`, I1). No frame carries a mine, so no leak test can see it, and D-14 ([ADR-010](ADR-010-race-rules.md)) is defeated all the same.

The cause is that a small number identifies the whole board. Replays stored from M7 on would fix that format in a database, so it has to change before then.

## Decision

**In a server-run game the layout is not derived from a seed.** The server draws the opening and the mines from the operating system's secure random source, keeps them in memory for the match, and builds both players' games from them. No number that a client could search for stands for the board.

**The engine stays pure.** The placement algorithm of `SeededBoardGenerator` (the opening draw of `SafeOpeningPolicy`, then the partial Fisher-Yates shuffle) becomes a function of an injected `Prng`: `drawBoard(config, prng, policy?): GeneratedBoard`. `SeededBoardGenerator.generate(config, seed)` is `drawBoard(config, createPrng(seed), policy)`, so no seeded board changes. The server passes a `Prng` over `crypto.randomInt`. The engine still reads no random source and no clock of its own.

**`ReplayLog` gets version 2, which stores the board.**

- `SeededReplayLog`: today's `{ version: 1; config; seed; commands }`, unchanged.
- `LayoutReplayLog`: `{ version: 2; config; opening; mines; commands }`, where `opening` and `mines` are lists of `CellIndex`.
- `ReplayLog` is the union of the two.

A version 2 log is valid if the config is valid; `opening` is a non-empty list of cells of the board, ascending and distinct; `mines` is a list of exactly `mineCount` cells of the board, ascending and distinct; no mine lies on an opening cell or next to one; and the commands pass the same checks as in version 1. `replay` plays both versions. Its optional `generator` argument applies to version 1 only. Version 1 stays replayable.

**A game is made from a drawn board through the mode.** `GameMode` gets `createGameOn(board: GeneratedBoard): Game`, which records the 3BV as `createGame(seed)` does, and throws `RangeError` for a board whose config is not the mode's.

**A version 2 log is made by the server only.** It says what board was played, not that the board was fair: anyone can write one with an easy layout. No route accepts one from a client, so `ReplayLogSchema` of `protocol` stays version 1 only.

**Solo play and the ghost race are unchanged.** They run in the client on seeded boards and write version 1 logs. The player holds the seed, and it is the player's own game.

## Consequences

- A race client can learn nothing about the mines beyond what the revealed cells imply. Solver bots stay a known limit.
- For server-run games, ADR-002's `(seed, config, commands) -> state` reads `(board, config, commands) -> state`. Determinism and replay validation are unaffected. The spec's "seeded board" for a race now means one board shared by both players.
- A server-run board cannot be shared or recreated from one number. It must be stored with its logs. Stored logs hold mine positions, so a replay is served to a player only when D-14 allows it.
- M7 stores the board and not a seed (`MatchRecord`, `replays`).
- `ReplayLog` becomes a union, so a reader of `log.seed` must narrow it first.
- The canonical names gain `drawBoard`, `SeededReplayLog`, `LayoutReplayLog` and `GameMode.createGameOn`, in the tasks that build them.
- The wire messages and `PROTOCOL_VERSION` do not change.
- **Until M5-T14 and M5-T15 are done, the weakness stays.** The server must be exposed to a trusted network only.
- **Not covered: ranked solo (D-15).** M8 as written sends the seed of a ranked run to the client, which then knows every mine. This ADR does not change that. M8-T02 decides it before it is built.

## Alternatives

- **A seed of at least 128 bits with a ChaCha20 generator in the engine.** Also stops the search, and keeps "seed plus commands". It needs cryptographic code of our own and changes the seed's type in the engine, protocol, server and web. Not chosen.
- **A seed of 128 bits that fills the `sfc32` state.** Smaller, but `sfc32` is not designed to resist recovery of its state from its output. Not chosen.
- **Record the weakness as a known limit.** Leaves D-14 unenforced, and changing the replay format after M7 would be expensive. Not chosen.
