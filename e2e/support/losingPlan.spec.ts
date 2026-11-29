import { PRESETS, SeededBoardGenerator, createGame } from '@minesweeper/engine';
import { expect, test } from '@playwright/test';
import { SMOKE_SEED } from './seed.js';
import { planLoss, seedWithSafeCell } from './losingPlan.js';

// M3-T14. No browser in this file: it checks the helpers that the loss and retry specs rely on, so a wrong
// plan fails here with a clear message and not as a puzzling failure in Chromium.

const CONFIG = PRESETS.beginner;

test.describe('planLoss', () => {
  test('names a mine of the smoke board that is still hidden when the game starts', () => {
    const plan = planLoss(CONFIG, SMOKE_SEED);
    const { board } = new SeededBoardGenerator().generate(CONFIG, SMOKE_SEED);
    expect(board.isMine(plan.mine)).toBe(true);
    expect(createGame(CONFIG, SMOKE_SEED).view().cells[plan.mine]?.state).toBe('hidden');
  });

  test('revealing that cell first loses the game, with the progress the plan reports', () => {
    const plan = planLoss(CONFIG, SMOKE_SEED);
    const game = createGame(CONFIG, SMOKE_SEED);
    expect(game.view().revealedCount).toBe(plan.openingRevealed);
    expect(game.apply({ type: 'reveal', index: plan.mine, t: 0 }).map((e) => e.type)).toEqual([
      'gameLost',
    ]);
    expect(game.view().status).toBe('lost');
    expect(game.result()?.safeCellsRevealed).toBe(plan.openingRevealed);
    expect(plan.totalSafeCells).toBe(81 - 10);
  });

  test('is a game that is not won or lost at creation, and is the same plan every time', () => {
    const plan = planLoss(CONFIG, SMOKE_SEED);
    expect(plan.openingRevealed).toBeGreaterThan(0);
    expect(plan.openingRevealed).toBeLessThan(plan.totalSafeCells);
    expect(planLoss(CONFIG, SMOKE_SEED)).toEqual(plan);
  });
});

test.describe('seedWithSafeCell', () => {
  test('finds another seed on which the mine of the smoke board is a safe click', () => {
    const { mine } = planLoss(CONFIG, SMOKE_SEED);
    const other = seedWithSafeCell(CONFIG, mine, SMOKE_SEED);
    expect(other).not.toBe(SMOKE_SEED);
    const game = createGame(CONFIG, other);
    expect(game.view().status).toBe('ready'); // not cleared at creation
    expect(game.view().cells[mine]?.state).toBe('hidden'); // not part of the free opening either
    expect(game.apply({ type: 'reveal', index: mine, t: 0 }).map((e) => e.type)).not.toContain(
      'gameLost',
    );
    expect(game.view().status).not.toBe('lost');
  });
});
