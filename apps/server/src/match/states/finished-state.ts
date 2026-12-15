import type { CellIndex, Game } from '@minesweeper/engine';
import { SeededBoardGenerator, cellCount } from '@minesweeper/engine';
import type { FinishedGameView, LiveGameView } from '@minesweeper/protocol';
import { MatchError } from '../errors.js';
import { toLiveView } from '../views.js';
import type { MatchContext } from './match-state.js';
import { BaseState } from './match-state.js';

/** A player's game, handed over by `PlayingState`. */
interface FinishedRun {
  readonly id: string;
  readonly game: Game;
}

/**
 * The match is over and the result is final for both players. Nothing changes any more: every command is
 * refused. This is the one state that can hand out the mine layout (D-14, ADR-010, ADR-017).
 */
export class FinishedState extends BaseState {
  readonly name = 'finished' as const;

  readonly #runs: readonly FinishedRun[];
  #layout: readonly CellIndex[] | undefined;

  /** Makes the finished state. `ctx.data.result` must already be set. */
  constructor(ctx: MatchContext, runs: readonly FinishedRun[]) {
    super(ctx);
    this.#runs = runs;
  }

  override enter(): void {
    const { result } = this.ctx.data;
    if (result === undefined) throw new Error('FinishedState entered without a result');
    this.ctx.emit({ type: 'finished', result });
  }

  override liveView(playerId: string): LiveGameView {
    return toLiveView(this.#game(playerId).view());
  }

  override progressOf(playerId: string): number {
    return this.#game(playerId).view().revealedCount;
  }

  override finalView(playerId: string): FinishedGameView {
    const view = this.#game(playerId).view();
    return Object.freeze({
      ...toLiveView(view),
      // From the match's board and not from the player's game: a player who was cut off by the other's win
      // has a game that is still `'playing'`, and the engine gives that game no layout (ADR-017).
      exposedMines: this.#mines(),
      // The engine sets it only for a loss, and it is always one of the mines (ADR-018).
      ...(view.explodedMine === undefined ? {} : { explodedMine: view.explodedMine }),
    });
  }

  #game(playerId: string): Game {
    const run = this.#runs.find((candidate) => candidate.id === playerId);
    if (run === undefined) {
      throw new MatchError('unknown-player', `match ${this.ctx.code}: player is not in the match`);
    }
    return run.game;
  }

  /**
   * Every mine of the match's board, ascending. The board is rebuilt from the seed with the same generator that
   * `ModeGames` hands to the engine (the default one: `ReplayLog.version` 1 is the generator id, ADR-002), and
   * only here, after the end, so no earlier code path holds it.
   */
  #mines(): readonly CellIndex[] {
    if (this.#layout === undefined) {
      const config = this.ctx.mode.boardConfig();
      const { board } = new SeededBoardGenerator().generate(config, this.ctx.seed);
      const mines: CellIndex[] = [];
      for (let i = 0; i < cellCount(config); i++) if (board.isMine(i)) mines.push(i);
      this.#layout = Object.freeze(mines);
    }
    return this.#layout;
  }
}
