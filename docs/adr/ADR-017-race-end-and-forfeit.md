# ADR-017: When a race match ends, and when a forfeit applies

- Status: Accepted
- Date: 2026-12-07
- Task: M4-T10
- Settles: none

## Context

[ADR-010](ADR-010-race-rules.md) decides who wins from two final results (`RaceMode.decide`) and when the mine layout may be released: "only when the match result is final for both players" (D-14). It says that "a run that is still unfinished when the match ends is a DNF". It never says **what ends a match**: the first win, both runs being over, or a timeout. Three later tasks have to implement one answer on their first day, and ADR-010 is accepted and append-only.

- `M5-T04` (`Match` state machine) must know when `PlayingState` becomes `FinishedState`.
- `M5-T05` (command handling and the leak test) must know when `result` is sent and when the layout, `exposedMines`, `GameLost.mineIndex` and the result record may leave the server.
- `M6-T03` (disconnect and forfeit, ADR-011) must know whether a player who has already won can be forfeited.

The last point is a real hazard. `ModeGames.score(game, true)` makes a forfeit win over everything, "also for a game that has ended" (the `GameMode` contract in `modes/mode.ts` and `ARCHITECTURE.md`, "Game modes"), and `decide` makes a forfeit lose to any non-forfeit (ADR-010, rule 1). Together they would let a late disconnect turn a finished win into a forfeit.

The milestone review (`docs/reviews/M4-review.md`, I2) put the choice to the developer. The developer decided on 2026-12-06, as the reviewer recommended. This ADR writes that decision down; it is not a new decision.

## Decision

**The first win ends the match.** A match is `Playing` until one player's game is won. At that moment the match ends, for both players at once. The other player's run is then a did-not-finish, scored by its progress (`safeCellsRevealed`) at that moment, and `RaceMode.decide` rule 3 ("one won") applies: the winner wins with reason `'opponent-dnf'`, however far the other got.

**A match with no winner ends when both runs are over.** A run is over when its player hit a mine, forfeited, or has a game that is stuck at the command limit (M2-T07). When both runs are over and neither won, `decide` rule 4 ("neither won", by progress) or rule 1 (a forfeit) applies. While one run is still going and nobody has won, the match goes on.

**A forfeit applies only to a player whose game has not ended.** A player whose game is won or lost has a finished result, and no later disconnect, grace expiry or other event changes it. A player who has won and then drops is still the winner.

**When the match result is final for both players (D-14).** It is reached when the match ends, as defined above, and for both players at once. Before that moment no layout-derived data leaves the server (ADR-010, "Mine release"). At that moment the server may send both players the layout, `exposedMines`, the `mineIndex` of each `gameLost` and the result records, including `threeBV` and `threeBVPerSecond`. Rule 8 of `CLAUDE.md` is unchanged.

**The engine is not changed.** `ModeGames.score(game, true)` still returns a forfeit for a game that has ended, as the `GameMode` contract documents, and its tests stand. The rule above belongs to the match: `Match` never passes `forfeited` for a player whose game has ended. `decide` is not changed either; its four rules and their order are those of ADR-010.

## Consequences

- **The layout is released while the loser is still playing.** For a first win the match ends while the other player's game is in progress. The server therefore ends that game at that moment: it accepts no further command for it, and its view and progress are final. The engine's game of that player is still `'playing'`, so its own view has no `exposedMines` and `result()` is `undefined`; the layout that the server sends then comes from the match's board, and the `PlayerResult` of that player is built by the mode (`playerResult(game)`: `outcome: 'lost'`, `timeMs: null`, progress from the view, `threeBV` from the mode's record, ADR-010 and M4-T01). M5-T01's `result` frame carries these numbers.
- **The winner does not wait.** The winner gets the layout and the result at the moment of the win. The slower player's run is cut off, which is the price of the rule and is intended: a race is decided by who clears the board first.
- **Rule 2 ("both won") is a same-tick case.** Because the first win ends the match, rule 2 is reached only when the server sees two wins in one processing step, that is, when it has applied the finishing commands of both players before it evaluates the end of the match (or, on a board that the opening clears, when both players have won at `t = 0` at creation, M2-T03). The server stamps `t` on receipt (M5 handoff, item 4), so within such a step the lower `timeMs` wins and equal times are a draw (`'tie'`). Outside such a step the order of arrival decides: the win that the server processes first ends the match, and a finishing command that arrives after that is rejected like any command after the end. M5-T05 chooses the size of the step (one message or one server tick) and pins it with a test; whichever it chooses, the outcome must be what `decide` returns for the results of that step.
- **A stuck game is unfinished.** A game that holds `MAX_REPLAY_COMMANDS` commands without ending (M2-T07) is a run that is over and unfinished: it scores as a DNF by its progress, as ADR-010 already says. It cannot win, so it never ends the match by itself; if the other player is still playing, the match goes on.
- **No match timeout in M5.** A slow second player is cut off by the first win. A match in which nobody wins and one player never moves (or never ends their run) has no end in M5. That is the concern of M6 (disconnects and the grace period, ADR-011) and M9 (limits and abuse handling); this ADR does not add a timer.
- **A forfeit has a narrower reach.** M6-T03 applies a forfeit only to a player whose game is still running. A disconnect after a player's own win or loss changes nothing. ADR-010's draw rule for two forfeits and its rule that a forfeit loses to any non-forfeit are unchanged and still apply when both runs are unfinished at expiry.
- **Leak test (M5-T05).** The test can state one moment: before the match ends no frame to either client carries layout data, and a `delta` after a DNF carries none either. The moment of release is the same for both players.
- **Rating (M8).** A first-win match gives a winner and a DNF by progress. The rating system sees a normal outcome and does not need the reason beyond `winnerIndex` and the draw case.

## Alternatives

- **Wait for both runs to end.** Rejected: the winner would wait for a slower player, and the layout would stay hidden from the winner for that time, which the leak test would have to encode. A player who cannot finish, or who stops, would also hold a decided race open.
- **A forfeit overrides a win.** Rejected: a late disconnect, or a connection that drops a moment after the winning click, could erase a win that the server has already seen. A finished result is final.
- **Change the engine so `ModeGames.score` refuses the forfeit flag for an ended game.** Not chosen: it would change a documented `GameMode` contract and its tests, and the rule is a property of the match, not of scoring. If a later task finds that the match cannot hold the rule, it proposes a new ADR.
- **A match timeout in M5.** Not chosen: it adds a timer, a value to tune and a result reason that `MatchOutcome` does not have. Left to M6 and M9, which own disconnects and abuse limits.
