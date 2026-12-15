import type { CellIndex, Game, PlayerResult } from '@minesweeper/engine';
import { MAX_REPLAY_COMMANDS } from '@minesweeper/engine';
import type { LiveGameView } from '@minesweeper/protocol';
import { MatchError } from '../errors.js';
import type { CommandOutcome, MatchAction } from '../types.js';
import { toDeltaEvent, toLiveView } from '../views.js';
import { FinishedState } from './finished-state.js';
import type { MatchContext } from './match-state.js';
import { BaseState } from './match-state.js';

const COMMAND_TYPES: ReadonlySet<string> = new Set(['reveal', 'flag', 'chord']);

/** Why a player's run is over, or `undefined` while it goes on. A stuck run is one at the command limit. */
type RunEnd = 'won' | 'lost' | 'stuck' | undefined;

/** One player's game and what the match keeps beside it. */
interface Run {
  readonly id: string;
  readonly game: Game;
  /** Commands that took effect, counted here because `Game.log()` copies the whole log on every call. */
  effective: number;
  /** The `t` of this player's last command; the next is never lower (the engine drops a lower one). */
  lastT: number;
  over: RunEnd;
}

/**
 * The race itself. Both players have a game on the same board; each command is stamped with the server's
 * time and applied to its sender's game. The first win ends the match at once, and a match with no winner
 * ends when both runs are over (ADR-017). A command is one step: the end is evaluated after each one.
 *
 * @remarks `FinishedState` takes over the games when the match ends. Forfeits and disconnects are M6.
 */
export class PlayingState extends BaseState {
  readonly name = 'playing' as const;

  readonly #startedAt: number;
  #runs: readonly Run[] = [];

  /** Makes the playing state. `startedAtServerMs` is the time that every `t` counts from. */
  constructor(ctx: MatchContext, startedAtServerMs: number) {
    super(ctx);
    this.#startedAt = startedAtServerMs;
  }

  override enter(): void {
    const { data, mode, seed, roster } = this.ctx;
    data.startedAtServerMs = this.#startedAt;
    // One mode instance made both games, so both are on one board and the mode can score either one.
    this.#runs = roster.ids().map((id) => {
      const game = mode.createGame(seed);
      // A board that the opening clears is already won, by both players, at t = 0 (M2-T03).
      const over: RunEnd = game.view().status === 'won' ? 'won' : undefined;
      return { id, game, effective: 0, lastT: 0, over };
    });
    this.ctx.emit({ type: 'started', startedAtServerMs: this.#startedAt });
    this.#settle();
  }

  override apply(playerId: string, action: MatchAction): CommandOutcome {
    const run = this.#run(playerId);
    if (run.over !== undefined) {
      throw new MatchError('run-over', `match ${this.ctx.code}: this player's run is over`);
    }
    const index = this.#checkAction(action);

    // Never the caller's time: it bounds `timeMs` and 3BV per second. A clock that goes backwards, or
    // reads as not a number, moves nothing; the engine would silently drop a command with a lower `t`.
    const raw = Math.round(this.ctx.clock.nowMs() - this.#startedAt);
    const t = Number.isSafeInteger(raw) ? Math.max(run.lastT, raw, 0) : run.lastT;
    run.lastT = t;

    const events = run.game.apply({ type: action.type, index, t });
    if (events.length > 0) run.effective += 1;
    if (events.some((event) => event.type === 'gameWon')) run.over = 'won';
    else if (events.some((event) => event.type === 'gameLost')) run.over = 'lost';
    else if (run.effective >= MAX_REPLAY_COMMANDS) run.over = 'stuck';

    const ended = this.#settle();
    return {
      playerId,
      t,
      events: events.map(toDeltaEvent),
      progress: run.game.view().revealedCount,
      ended,
    };
  }

  override liveView(playerId: string): LiveGameView {
    return toLiveView(this.#run(playerId).game.view());
  }

  override progressOf(playerId: string): number {
    return this.#run(playerId).game.view().revealedCount;
  }

  /** Ends the match if it is time (ADR-017). Returns whether it did. */
  #settle(): boolean {
    const anyWon = this.#runs.some((run) => run.over === 'won');
    const allOver = this.#runs.every((run) => run.over !== undefined);
    if (!anyWon && !allOver) return false;

    // A run that is still going is cut off here and scored by its progress (`decide` rule 3). `forfeited`
    // is never passed: a forfeit applies only to a game that has not ended, and M6 owns it (ADR-017).
    const { mode, clock, data } = this.ctx;
    const results = this.#runs.map((run) => mode.playerResult(run.game));
    data.result = Object.freeze({
      outcome: mode.decide(results),
      results: Object.freeze(results as PlayerResult[]),
      endedAtServerMs: clock.nowMs(),
    });
    this.ctx.transition(
      new FinishedState(
        this.ctx,
        this.#runs.map(({ id, game }) => ({ id, game })),
      ),
    );
    return true;
  }

  #run(playerId: string): Run {
    const run = this.#runs.find((candidate) => candidate.id === playerId);
    if (run === undefined) {
      throw new MatchError('unknown-player', `match ${this.ctx.code}: player is not in the match`);
    }
    return run;
  }

  #checkAction(action: MatchAction): CellIndex {
    const { type, index } = action as { type: unknown; index: unknown };
    const { width, height } = this.ctx.mode.boardConfig();
    if (
      typeof type !== 'string' ||
      !COMMAND_TYPES.has(type) ||
      typeof index !== 'number' ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= width * height
    ) {
      throw new MatchError(
        'bad-command',
        `match ${this.ctx.code}: the command is not valid on this board`,
      );
    }
    return index;
  }
}
