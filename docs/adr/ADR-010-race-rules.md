# ADR-010: Race rules, presets and mine release

- Status: Accepted
- Date: 2026-12-04
- Task: M4-T03
- Settles: D-01, D-02, D-03, D-14

## Context

A race is two players on one seeded board. Several rules are needed before the engine, the server (M5) and the ghost race (M4-T05) can agree on who won, and none of them is obvious.

- **D-02.** What a mine hit does to a run, and how a race ends when nobody wins.
- **D-01.** Which board a ranked race uses.
- **D-03.** How many rounds a match has.
- **D-14.** Both players share one board, so any information about the layout that reaches a player early helps that player. The engine has three outputs that depend on the layout: `exposedMines` in the view, the `mineIndex` of `gameLost` (after a losing chord it names a mine the player did not click), and `GameResult.threeBV`. Without a rule the server would have to guess when each may leave it.

Two facts from earlier tasks shape the tie-break. A board that the opening already clears is won at `t = 0` by both players (M2-T03). And `safeCellsRevealed` includes the shared opening, and after a losing chord it includes the safe neighbors that chord opened (M2-T05).

## Decision

**A mine hit ends that player's run (D-02).** It is a did-not-finish (DNF); there is no time penalty. A run that is still unfinished when the match ends is a DNF too.

**Who wins.** `RaceMode.decide` takes exactly two results and applies these rules in this order. `winnerIndex` is the position in the list given to `decide`; `null` is a draw.

1. A forfeit loses to any result that is not a forfeit, whatever else happened: `reason: 'forfeit'`. Two forfeits are a draw, `reason: 'tie'`.
2. Both won: the lower `timeMs` wins, `reason: 'faster'`. Equal times are a draw, `reason: 'tie'`. This covers two wins at `timeMs` 0 on a board that the opening clears.
3. One won: that player wins, `reason: 'opponent-dnf'`, however far the other got.
4. Neither won: the player with more `safeCellsRevealed` wins, `reason: 'progress'`. Equal progress is a draw, `reason: 'tie'`. The time of a mine hit does not count.

Swapping the two results swaps `winnerIndex` and changes nothing else. A draw has no winner and the reason `'tie'`, including the double DNF and the double forfeit; `MatchOutcome.reason` has no other word for it. A result that cannot be ordered (a win without a finite time, a progress count that is not a whole number, an unknown outcome, a number of results other than two) is a `RangeError`, never a guess.

**The clock (shared with solo play).** The clock of a race and of a solo run starts at the start signal, not at the first click. `timeMs` is therefore the time from the start signal to the finishing command and includes the time before the first click. One definition serves both modes, so stored solo times and race times mean the same.

**Solo convention (from M4-T02, recorded here).** `TimeAttackMode.decide` with one result: a win is `{ 0, 'faster' }`, a loss or DNF is `{ null, 'opponent-dnf' }`, a forfeit is `{ null, 'forfeit' }`. In a solo run `'opponent-dnf'` means "the run did not finish", and a solo screen words it itself.

**The ranked board (D-01).** The ranked race preset is `intermediate` (16 x 16, 40 mines). `RaceMode` takes the preset as a constructor argument and defaults to `intermediate`, and `defaultModes()` registers that instance in the single `'race'` slot. Other difficulties exist for the ghost race (M4-T05), which builds `new RaceMode(preset)` itself, as the menu does for `TimeAttackMode`. A ranked match always uses the registered instance.

**One round (D-03).** A match is a single round. Best-of-N, if it comes, is a configurable `MatchRules` value added later (revisited in M8-T06) and does not change `decide`, which decides one round.

**Mine release (D-14).** The layout of a race board is released to a player, in any form, only when the match result is final for both players. Until then no frame carries it.

- It covers `exposedMines`, the `mineIndex` of `gameLost`, `GameResult.threeBV` and `threeBVPerSecond`, and anything else derived from the whole layout, including the result record of the player's own finished game.
- A player who hits a mine or finishes early gets a DNF or finish notice with no mine index and no layout-derived number: the player's own state (the cells revealed and their values) and the end of their own run, nothing more. This holds for a `delta` after a DNF too.
- When the match result is final, the server may send both players the full layout, `exposedMines`, the `mineIndex` of each `gameLost`, and the result records.
- The engine is not changed: it still fills these outputs when a player's own game ends, because that is correct for solo play and for local replays. The filter belongs to the server (M5-T05), and its leak test covers the `view`, the `delta`, the `gameLost` event, the result record and the live-region text. If a later decision prefers an engine event that never carries a mine index, a new ADR supersedes this one.
- **The exploded mine.** The mine that ended a game is not marked on the board today, because `GameView` has no field for it. A task that adds one (a new field, or a new renderer input) must obey this rule: a race player sees it with the other mine positions, when the match result is final for both players. In solo play and in a local ghost race it may be shown at once, because no opponent shares the layout.
- **Ghost race.** The ghost race is local and has no opponent who can use the layout, so it is not bound by this rule; the client still withholds nothing it already holds.

## Consequences

- `decide` is a pure function of two results, so it is table-testable, symmetric, and the same on the server and in the client. A server that is told a result cannot be made to disagree with a client by timing.
- Two clean wins at the same millisecond are a draw, and so are two wins at `t = 0` on a board that the opening clears. Rating (M8) must treat a draw as a draw. The chance of an exact tie is small; a cleared opening is rare on the preset boards (M2-T03), but the rule is complete.
- A player who hits a mine early can still win if the opponent also fails and got less far. Reading the board better beats speed on a bad board, which is intended. The cost is that a careless first click on a ranked board ends the run.
- A forfeit cannot beat a loss, so leaving a lost race is never better than losing it; the disconnect grace period and the forfeit rule are ADR-011 (M6-T03).
- The server holds the result records and the layout until the match is final, so a long match keeps both for its length. Players see their own progress only; the opponent sees a progress count (the data flow of the spec) and no layout.
- A solo loss reuses the reason `'opponent-dnf'`. It is a naming stretch, accepted because `MatchOutcome.reason` is a fixed closed set.
- `RaceMode` instances keep their own 3BV record, so an unfinished game must be scored by the instance that built it (see the notes in `DECISIONS.md`, "Game modes (M4-T01)").

## Alternatives

- **Time penalty and continue on a mine hit.** Closer to some speed-running rules, but it needs a new engine rule (a mine that does not end the game), a penalty value to tune and a new `ReplayLog` version. Not chosen: DNF is simpler, needs no engine change, and keeps `decide` a function of two results. The working assumption of the spec stands. Revisit only after playtesting, with a new ADR.
- **Compare time of death when both lose.** A longer survival is not better play on a board that both can read; progress is a fairer measure of how far each got. Not chosen.
- **A forfeit decided by progress.** A player who leaves would sometimes beat one who lost, which rewards leaving. Not chosen.
- **A draw with its own reason** (adding a member to `MatchOutcome.reason`). Cleaner, but it changes a fixed type for a word that `winnerIndex: null` already says. Not chosen.
- **Release the layout to a player when that player's own game ends.** This is the engine's behavior and is right for solo play, but in a race it hands the slower player the faster player's layout while the match is still open. Not chosen (D-14).
- **A different ranked board.** Beginner is too small and short (a race is decided in seconds and by luck of the opening); expert is long and punishing for a first ranked match. Intermediate is the middle. Revisit with real match data (M11-T02).
