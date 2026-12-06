import { PRESETS, createGame } from '@minesweeper/engine';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { SMOKE_SEED } from './support/seed.js';
import { planWin } from './support/winningPlan.js';

// M4-T05. The ghost race in a real browser, on the production build: the countdown, a race won against a seeded
// ghost, the new best kept in the real `localStorage`, a race lost because the ghost finished first, and the
// first ghost coming from a plain solo win.
//
// The ghost is written into `localStorage` by an init script, as a replay log that the engine makes here from
// `planWin`, so the board and the times are known and nothing about the mines comes from the page. A ghost with
// 1.5 s between its clicks takes many seconds, which a mouse beats by a wide margin; one with 0.1 s is over
// before a player who does nothing has moved. The init script writes only when the key is empty, so a reload
// keeps what the app saved.

const CONFIG = PRESETS.beginner;
const plan = planWin(CONFIG, SMOKE_SEED);
const GHOSTS_KEY = 'minesweeper.ghosts';

/** A stored ghost: the winning plan played with `stepMs` between clicks, in the blob format of the ghost store. */
function ghostBlob(stepMs: number): { text: string; timeMs: number } {
  const game = createGame(CONFIG, SMOKE_SEED);
  plan.clicks.forEach((index, i) => game.apply({ type: 'reveal', index, t: stepMs * (i + 1) }));
  const commands = game.log();
  return {
    text: JSON.stringify({
      version: 1,
      ghosts: { beginner: { version: 1, config: CONFIG, seed: SMOKE_SEED, commands } },
    }),
    timeMs: commands.at(-1)?.t ?? 0,
  };
}

const pageErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  // As in the smoke specs, every seed the client draws is SMOKE_SEED (only solo play draws one).
  await page.addInitScript((seed: number) => {
    Object.defineProperty(crypto, 'getRandomValues', {
      configurable: true,
      value: <T extends ArrayBufferView | null>(array: T): T => {
        if (array instanceof Uint32Array) array.fill(seed);
        return array;
      },
    });
  }, SMOKE_SEED);
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
});
test.afterEach(({ page }) => {
  expect(pageErrors.get(page) ?? []).toEqual([]);
});

async function storeGhost(page: Page, text: string): Promise<void> {
  await page.addInitScript(
    ([key, value]) => {
      if (window.localStorage.getItem(key as string) === null) {
        window.localStorage.setItem(key as string, value as string);
      }
    },
    [GHOSTS_KEY, text],
  );
}

const board = (page: Page): Locator =>
  page.getByRole('application', { name: /^Minesweeper board/ });
const seconds = (ms: number): string => `${(ms / 1000).toFixed(3)} s`;

/** Clicks the cells of the winning plan with the mouse; the geometry is read from the canvas box. */
async function clickPlan(page: Page): Promise<void> {
  const box = await board(page).boundingBox();
  if (box === null) throw new Error('the board has no box');
  const gap = 1;
  const side = (box.width - (CONFIG.width - 1) * gap) / CONFIG.width;
  for (const index of plan.clicks) {
    const column = index % CONFIG.width;
    const row = Math.floor(index / CONFIG.width);
    await page.mouse.click(
      box.x + column * (side + gap) + side / 2,
      box.y + row * (side + gap) + side / 2,
    );
  }
}

test('races a seeded ghost and wins, and the new best is the next ghost, also after a reload', async ({
  page,
}) => {
  const slow = ghostBlob(1500);
  await storeGhost(page, slow.text);
  await page.goto('/');

  const entry = page.getByRole('button', { name: /^Race on Beginner/ });
  await expect(entry).toContainText(`Your ghost: ${seconds(slow.timeMs)}`);
  await entry.click();

  // The countdown: no board yet, then the board and the focus.
  await expect(page.getByRole('heading', { level: 2, name: 'Race your ghost' })).toBeVisible();
  await expect(page.getByText('Race starts in')).toBeVisible();
  await expect(board(page)).toHaveCount(0);
  await expect(board(page)).toBeVisible({ timeout: 8_000 });
  await expect(board(page)).toBeFocused();
  await expect(page.getByRole('progressbar', { name: 'Your ghost' })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Your ghost’s board/ })).toBeVisible();

  await clickPlan(page);
  await expect(page.getByRole('heading', { level: 2, name: 'You beat your ghost' })).toBeVisible();
  await expect(
    page.getByText(/New best\. This run is now your ghost for Beginner\./),
  ).toBeVisible();
  const table = page.getByRole('table', { name: 'Race summary' });
  await expect(table.getByRole('row', { name: /^Time / })).toContainText(seconds(slow.timeMs));
  await expect(table.getByRole('row', { name: /^Cells cleared / })).toContainText(
    `${plan.safeCells} of ${plan.safeCells}`,
  );

  // A rematch is against the new ghost: faster than the one seeded, and the same board.
  await page.getByRole('button', { name: 'Race again' }).click();
  const intro = page.getByText(/Your ghost: \d/);
  await expect(intro).toBeVisible();
  const newTime = Number(/Your ghost: (\d+\.\d+) s/.exec((await intro.textContent()) ?? '')?.[1]);
  expect(newTime * 1000).toBeLessThan(slow.timeMs);
  await page.getByRole('button', { name: 'Leave race' }).click();

  // The real localStorage kept it: after a reload the menu offers the faster ghost.
  await page.reload();
  const again = page.getByRole('button', { name: /^Race on Beginner/ });
  await expect(again).toContainText(`Your ghost: ${seconds(newTime * 1000)}`);
});

test('loses when the ghost finishes first, and says so', async ({ page }) => {
  await storeGhost(page, ghostBlob(100).text);
  await page.goto('/');
  await page.getByRole('button', { name: /^Race on Beginner/ }).click();
  await expect(board(page)).toBeVisible({ timeout: 8_000 });
  await expect(
    page.getByRole('heading', { level: 2, name: 'Your ghost finished first' }),
  ).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Did not finish')).toBeVisible();
  // Nothing was saved, and the way back works.
  await page.getByRole('button', { name: 'Change difficulty' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Choose a difficulty' })).toBeVisible();
});

test('a solo win becomes the first ghost, with no ghost before it', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: /^Race on / })).toHaveCount(0);
  await expect(page.getByText('Beginner: no ghost yet. Win a game to set one.')).toBeVisible();
  await page.getByRole('button', { name: /^Beginner/ }).click();
  await expect(board(page)).toBeFocused();
  await clickPlan(page);
  await expect(
    page.getByRole('heading', { level: 2, name: 'You cleared the board' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Change difficulty' }).click();
  await expect(page.getByRole('button', { name: /^Race on Beginner/ })).toContainText(
    /Your ghost: /,
  );
});
