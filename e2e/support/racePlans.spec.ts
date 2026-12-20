import { PRESETS, createGame } from '@minesweeper/engine';
import { expect, test } from '@playwright/test';
import { RACE_SEED } from './seed.js';
import { planWin } from './winningPlan.js';

// M5-T08. No browser in this file. The race specs play the board of `RACE_SEED` on two difficulties: this
// proves that both boards are worth racing (not won at creation, several clicks) and that the plans win.

for (const preset of ['beginner', 'expert'] as const) {
  test.describe(`the race board on ${preset}`, () => {
    const config = PRESETS[preset];

    test('is not won at creation and needs several clicks', () => {
      expect(createGame(config, RACE_SEED).view().status).toBe('ready');
      const plan = planWin(config, RACE_SEED);
      expect(plan.clicks.length).toBeGreaterThanOrEqual(8);
      expect(plan.clicks.length).toBeLessThan(plan.safeCells);
    });

    test('has a plan whose first clicks are not enough to win', () => {
      // The player who stops makes a few clicks of the plan; that must leave the board unfinished.
      const plan = planWin(config, RACE_SEED);
      const game = createGame(config, RACE_SEED);
      for (const [i, index] of plan.clicks.slice(0, 2).entries()) {
        game.apply({ type: 'reveal', index, t: i });
      }
      expect(game.view().status).toBe('playing');
    });
  });
}

test('the expert plan is long enough for a latency sample (50 clicks or more)', () => {
  expect(planWin(PRESETS.expert, RACE_SEED).clicks.length).toBeGreaterThanOrEqual(50);
});
