// Test kit for M4-T04: replay logs of real games, made with the engine, for the ghost store's tests.
import { PRESETS, SeededBoardGenerator, createGame } from '@minesweeper/engine';
import type { BoardConfig, ReplayLog } from '@minesweeper/engine';

/** The log of a game that `play` drives on `config` and `seed`. */
function logOf(
  config: BoardConfig,
  seed: number,
  play: (game: ReturnType<typeof createGame>) => void,
): ReplayLog {
  const game = createGame(config, seed);
  play(game);
  return { version: 1, config, seed, commands: game.log() };
}

/**
 * A won game: every safe cell that is still hidden is revealed in index order, `gapMs` apart, so the win
 * happens at `gapMs` times the number of reveals. `toggles` (an even number) flag toggles on the first hidden
 * cell go first, at t = 1, to make a log long without changing the board or the result.
 */
export function winLog(
  config: BoardConfig = PRESETS.beginner,
  seed = 42,
  gapMs = 100,
  toggles = 0,
): ReplayLog {
  const { board } = new SeededBoardGenerator().generate(config, seed);
  return logOf(config, seed, (game) => {
    const first = game.view().cells.findIndex((cell) => cell.state === 'hidden');
    for (let n = 0; n < toggles; n += 1) game.apply({ type: 'flag', index: first, t: 1 });
    let t = Math.max(gapMs, 1);
    for (let index = 0; index < config.width * config.height; index += 1) {
      if (board.isMine(index) || game.view().cells[index]?.state !== 'hidden') continue;
      game.apply({ type: 'reveal', index, t });
      t += gapMs;
    }
  });
}

/** A lost game: one safe cell, then the lowest-index mine. */
export function lossLog(config: BoardConfig = PRESETS.beginner, seed = 42): ReplayLog {
  const { board } = new SeededBoardGenerator().generate(config, seed);
  return logOf(config, seed, (game) => {
    let safe = 0;
    while (board.isMine(safe) || game.view().cells[safe]?.state !== 'hidden') safe += 1;
    let mine = 0;
    while (!board.isMine(mine)) mine += 1;
    game.apply({ type: 'reveal', index: safe, t: 200 });
    game.apply({ type: 'reveal', index: mine, t: 400 });
  });
}

/** The time at which `winLog` wins: the t of its last command. */
export function winTime(log: ReplayLog): number {
  return log.commands.at(-1)?.t ?? 0;
}
