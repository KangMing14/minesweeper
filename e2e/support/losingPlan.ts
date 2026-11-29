import { SeededBoardGenerator, createGame, safeCellCount } from '@minesweeper/engine';
import type { BoardConfig, CellIndex } from '@minesweeper/engine';

// M3-T14. Facts about a seeded board that a browser test needs to lose it on purpose, and to tell one board
// from another. Like `planWin`, they come from the engine and the generator the client runs, never from the
// page, which must not show where the mines are.

/** What a test needs to lose one board with a single click. */
export interface LosingPlan {
  /** The board. */
  readonly config: BoardConfig;
  /** The seed the client is made to draw. */
  readonly seed: number;
  /** A mine that is still hidden when the game starts: the lowest-index one. */
  readonly mine: CellIndex;
  /** Safe cells that the free opening has revealed when the game starts: "Cells cleared" after a first-click loss. */
  readonly openingRevealed: number;
  /** Safe cells on the board. */
  readonly totalSafeCells: number;
}

/**
 * Finds the click that loses a seeded board at once: the lowest-index mine. The opening is a mine-free zone,
 * so a mine is never part of it and the click is a real reveal of a hidden cell.
 *
 * @param config - The board.
 * @param seed - The seed.
 * @returns The plan.
 * @throws If the board has no mine, or the click does not lose, which would mean the plan and the engine disagree.
 * @example
 * const plan = planLoss(PRESETS.beginner, 4242);
 * plan.mine; // a cell index; revealing it first ends the game
 */
export function planLoss(config: BoardConfig, seed: number): LosingPlan {
  const { board } = new SeededBoardGenerator().generate(config, seed);
  const total = config.width * config.height;
  let mine: CellIndex | undefined;
  for (let index = 0; index < total; index += 1) {
    if (board.isMine(index)) {
      mine = index;
      break;
    }
  }
  if (mine === undefined) throw new Error(`the board of seed ${seed} has no mine to hit`);
  const game = createGame(config, seed);
  const openingRevealed = game.view().revealedCount;
  game.apply({ type: 'reveal', index: mine, t: 0 });
  if (game.view().status !== 'lost') {
    throw new Error(
      `revealing cell ${mine} of seed ${seed} ended as '${game.view().status}', not 'lost'`,
    );
  }
  return { config, seed, mine, openingRevealed, totalSafeCells: safeCellCount(config) };
}

/**
 * Finds a seed, searching upward from `after`, whose board is a different board on which `cell` is hidden at
 * the start and is not a mine. A test uses it as the seed of a "new board": clicking `cell` loses on the old
 * board and does not on the new one, so a retry that drew a new seed by mistake would be seen.
 *
 * @param config - The board.
 * @param cell - The cell that must be a safe, hidden click on the returned board.
 * @param after - The seed to start after; it is never returned.
 * @returns The first such seed above `after`.
 * @throws If none is found within 1,000 seeds.
 * @example
 * const other = seedWithSafeCell(PRESETS.beginner, plan.mine, 4242);
 */
export function seedWithSafeCell(config: BoardConfig, cell: CellIndex, after: number): number {
  const generator = new SeededBoardGenerator();
  for (let seed = after + 1; seed <= after + 1000; seed += 1) {
    const game = createGame(config, seed);
    if (game.view().status !== 'ready' || game.view().cells[cell]?.state !== 'hidden') continue;
    if (generator.generate(config, seed).board.isMine(cell)) continue;
    return seed;
  }
  throw new Error(`no seed after ${after} makes cell ${cell} a safe hidden click`);
}
