# ADR-018: The exploded-mine marker

- Status: Accepted
- Date: 2026-12-08
- Task: M4-T11
- Settles: none

## Context

When a game is lost, the mine that ended it is not marked on the board. The engine keeps that cell hidden (`CellView` has no mine variant, and counting the mine as revealed would break `revealedCount === safeCellCount`), `GameView` has no field that names it, and `BoardRenderer.render(view)` is fixed to a view (M3-T03). The view lists every mine in `exposedMines` once a game has ended, so the renderer can draw all mines but cannot tell the player which one they hit. The gap has been open since M3-T03 (`DECISIONS.md`, "Board renderer (M3-T03)"; `docs/a11y-findings.md`; M3 review M4; M4 review I3).

Two constraints shape any fix.

- **D-14 ([ADR-010](ADR-010-race-rules.md)).** The exploded mine is a mine position. ADR-010 already says that a task which marks it "must obey" the release rule: a race player sees it with the other mine positions, when the match result is final for both players, and not before. [ADR-017](ADR-017-race-end-and-forfeit.md) says when that is: when the match ends, for both players at once. `CLAUDE.md`, rule 8, covers it.
- **M5-T01 freezes the protocol's view of a game.** The protocol schemas mirror `GameView`. If the marker is a new field, the schemas must know it before they are written; if it is a renderer input, a mirrored client (`ViewMirror`, M5-T06) needs a second way to get it.

The milestone review (`docs/reviews/M4-review.md`, I3) put the shape to the developer. The developer decided on 2026-12-06, as the reviewer recommended: an optional field on `GameView`. This ADR writes that decision down and schedules the build; it is not a new decision, and it builds nothing.

## Decision

**`GameView` gets one optional field, `explodedMine?: CellIndex`.** It is the index of the mine that ended the game.

**Presence.** The field is present only when `status` is `'lost'`. It is absent in `'ready'`, `'playing'` and `'won'`. Its value is the `mineIndex` of the `gameLost` event that ended the game: for a plain `reveal` it is the cell the player chose, and for a losing chord it is the mine that chord reached (the lowest-index mine reached, as `ARCHITECTURE.md`, "Flags and chording", says), which the player did not click. When the view also carries `exposedMines`, `explodedMine` is one of its entries. The cell itself stays `hidden` in `cells`, and `revealedCount`, `flagCount` and `minesRemaining` do not change. `exposedMines` is unchanged. The name `explodedMine` is final; it was a working name until now.

**Release.** The field is released by the same rule as `exposedMines` and `GameLost.mineIndex`, and always together with `exposedMines`: a view never carries one without the other.

- In a player's own finished solo game, and in a local ghost race (which has no opponent who could use the layout), the engine fills it as soon as the game is lost and nothing strips it.
- In a race, the server removes it from every view and frame it sends until the match ends (ADR-017), and sends it, with `exposedMines`, at that moment to both players. A player who lost earlier in the match gets it then and not at their own loss. A `delta` never carries it, before or after a DNF (M5-T01 gives the `delta` schema no variant that could).

**The live region stays silent about positions.** `describeEvent` does not read `GameLost.mineIndex` and will not read `explodedMine`; no spoken message names a cell for a loss (`docs/a11y-findings.md`, R4). The marker is a visual cue. It must differ from the other mines by a shape or a text cue, not by color alone (WCAG 1.4.1 and 1.4.11), as the flag, mine and wrong-flag glyphs already do, and its colors join the contrast checks of `glyphContrast.test.ts`. The exact drawing belongs to the building task.

**No new `ReplayLog` version.** `explodedMine` is derived from the commands: `replay(log).view()` equals the live view of the game that made the log, field included. A view gains a field; no game changes for any stored log, so the promise of `version: 1` (ADR-002) is kept.

**The task that builds it is [M4-T12](../milestones/M4-mode-framework-ghost-race.md)**, added by this task, to be done before M5-T01.

## Consequences

- **A name joins the public surface.** `GameView` is a canonical name; `explodedMine` is a member of it, as `isStuck()` was of `GameSession` and `setCursor` of `BoardRenderer`. The canonical-names table does not change. The developer's choice of 2026-12-06 is the approval such a member needs. The API-surface snapshot (`api-surface.txt`) changes on purpose, in M4-T12, by `pnpm exec vitest run --project engine -u` and a read of the diff.
- **`exposedMines` stays as it is.** Nothing that reads it changes.
- **The engine must remember the mine.** `buildGameView(board, cellStates, status)` has no way to know which mine ended the game today; M4-T12 gives the game that fact (it is already the `mineIndex` of the event the game builds) and passes it in. The engine stays pure and the log stays the truth.
- **M5-T01.** The `GameView` schema used wherever a view travels (`started`, the resume snapshot of M6-T02, and any frame that carries a finished view) has the optional field, with the same bounds as `exposedMines` entries. The rule for the schema is: wherever `exposedMines` can appear, `explodedMine` can, and nowhere else; the `delta` can carry neither. A `started` view or a snapshot sent before the match ends has neither.
- **M5-T05.** The leak test lists `explodedMine` as one more outbound field next to `exposedMines`, `GameLost.mineIndex`, `threeBV` and `threeBVPerSecond`, and checks the release moment of ADR-017: before the match ends no frame to either client carries it, and at that moment both players get it together with `exposedMines`. The server strips it with `exposedMines`.
- **M5-T06.** `ViewMirror` applies events, and the `delta`'s DNF notice carries no mine index (D-14), so the mirror cannot derive the marker. When the server gives a view that has the field, the mirror's `view()` returns it unchanged, so `BoardCanvas` has one rendering path for a local and a remote game.
- **The loser cut off by a first win.** For a first win, the other player's game is ended by the server while the engine's game is still `'playing'` (ADR-017). Such a view has no `explodedMine`, because nobody hit a mine, and there is nothing to mark. The layout that the server sends comes from the match's board, as ADR-017 says.
- **Ghosts.** The ghost store keeps only wins (M4-T04), so a ghost's view never has the field: only a lost game does. `stripLayout` in `ghostRace.ts` removes `exposedMines` and needs no change, and M4-T12 adds a test beside it that says so. The limit is that the guard rests on the store keeping only wins: a task that lets a lost run become a ghost must make `stripLayout` remove `explodedMine` as well, because the mini board shows the board the player is playing.
- **Screens that are unaffected.** `describeRace`, the race result screen and the result screens of solo play do not change. The finished board on a result screen is drawn from the player's own finished view, so it shows the marker with no new code beyond the renderer's.
- **Accessibility.** `docs/a11y-findings.md` no longer lists the missing marker as an open item without an owner: it points to this ADR and to M4-T12. The result board's accessible name (P1) does not name a position and does not change. How the marker looks and whether it reads well is a manual check in a real browser, which the sandbox cannot do.
- **Not decided here.** The shape that the marker is drawn with, and its colors. The size of the build beyond what M4-T12 lists.

## Alternatives

- **A new input of the renderer** (for example `render(view, explodedMine)`, or a `setExploded(index)` member). Rejected: it changes `BoardRenderer`, a fixed interface (M3-T03), and a mirrored client would get the view from one place and the marker from another, so every consumer of a view would have two paths. The D-14 filter would also have to cover a second channel that is not part of the view.
- **A field on `GameResult`.** Rejected: a result exists only for a finished game, and not for a view in a snapshot or in a mirror; the renderer takes views, not results. The result would also tie a position to `threeBV` and the time, and ADR-010 treats the whole record as layout-derived data to release late.
- **A new state in `CellView`** (for example `{ state: 'exploded' }`). Rejected: a `CellView` carries nothing about mines by design, so a hidden cell is the same on a mine and on a safe cell, and a new variant would put mine data into `cells`, the array that a client reads cell by cell. A separate field is easy to strip as one value; a cell state is not.
- **Leave the mine unmarked.** Rejected: the player cannot see which mine they hit, the gap has an a11y finding and two reviews behind it, and the cost of deciding it after M5-T01 is a change to the protocol schemas.
