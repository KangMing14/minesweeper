import { PRESETS } from '@minesweeper/engine';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { planLoss, seedWithSafeCell } from './support/losingPlan.js';
import { SMOKE_SEED } from './support/seed.js';
import { planWin } from './support/winningPlan.js';

// M3-T14 (review M3). What only a browser can show and jsdom cannot: a lost game, a retry that is the same
// board and is not counted, a new board that is another board, and the records table in the real
// `localStorage` of Chromium, across a reload and against junk. The production build, as the smoke tests.
// Where the mines are comes from the engine (`planLoss`, `planWin`), never from the page.
//
// Seeds. The client draws its seed from `crypto.getRandomValues` (state/seed.ts). The first board of a page
// gets SMOKE_SEED; any later "new board" gets NEW_BOARD_SEED, a seed on which the mine we click is safe. A
// constant seed (as in smoke.spec.ts) could not tell a retry from a new board; two seeds can.

const CONFIG = PRESETS.beginner;
const STATS_KEY = 'minesweeper.stats'; // apps/web/src/stats/LocalStorageStatsStore.ts, STATS_STORAGE_KEY

const loss = planLoss(CONFIG, SMOKE_SEED);
const win = planWin(CONFIG, SMOKE_SEED);
const NEW_BOARD_SEED = seedWithSafeCell(CONFIG, loss.mine, SMOKE_SEED);

const pageErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    ({ first, later }: { first: number; later: number }) => {
      let draws = 0;
      Object.defineProperty(crypto, 'getRandomValues', {
        configurable: true,
        value: <T extends ArrayBufferView | null>(array: T): T => {
          if (array instanceof Uint32Array) {
            array.fill(draws === 0 ? first : later);
            draws += 1;
          }
          return array;
        },
      });
    },
    { first: SMOKE_SEED, later: NEW_BOARD_SEED },
  );
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
});

test.afterEach(({ page }) => {
  expect(pageErrors.get(page) ?? []).toEqual([]);
});

const board = (page: Page): Locator =>
  page.getByRole('application', { name: /^Minesweeper board/ });
const status = (page: Page): Locator => page.getByRole('status');
const menuHeading = (page: Page): Locator =>
  page.getByRole('heading', { level: 2, name: 'Choose a difficulty' });
const lostHeading = (page: Page): Locator =>
  page.getByRole('heading', { level: 2, name: 'You hit a mine' });
const wonHeading = (page: Page): Locator =>
  page.getByRole('heading', { level: 2, name: 'You cleared the board' });
const newGameMessage = 'New game: Beginner, 9 by 9, 10 mines.';

async function openBeginner(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: /^Beginner/ }).click();
  await expect(board(page)).toBeFocused();
  await expect(status(page)).toHaveText(newGameMessage);
}

/** Clicks one cell of the play board. The cell side is read from the canvas box, not from the app's layout code. */
async function clickCell(page: Page, index: number): Promise<void> {
  const box = await board(page).boundingBox();
  if (box === null) throw new Error('the board has no box');
  const gap = 1;
  const side = (box.width - (CONFIG.width - 1) * gap) / CONFIG.width;
  const column = index % CONFIG.width;
  const row = Math.floor(index / CONFIG.width);
  await page.mouse.click(
    box.x + column * (side + gap) + side / 2,
    box.y + row * (side + gap) + side / 2,
  );
}

async function expectLostOnTheMine(page: Page): Promise<void> {
  await expect(lostHeading(page)).toBeVisible();
  await expect(page.getByText(`${loss.openingRevealed} of ${loss.totalSafeCells}`)).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'Finished board, 9 by 9. You hit a mine.' }),
  ).toBeVisible();
}

async function toMenu(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Change difficulty' }).click();
  await expect(menuHeading(page)).toBeVisible();
}

const recordsTable = (page: Page): Locator => page.getByRole('table', { name: 'Your records' });
const beginnerRow = (page: Page): Locator =>
  recordsTable(page).getByRole('row', { name: /^Beginner/ });
/** The four numbers of the Beginner row: games, wins, best time, 3BV/s. */
const beginnerNumbers = (page: Page): Promise<string[]> =>
  beginnerRow(page).getByRole('cell').allTextContents();

test('a mine on the first click ends the game, and the live region says so without a position', async ({
  page,
}) => {
  await openBeginner(page);
  await clickCell(page, loss.mine);
  await expectLostOnTheMine(page);

  // Exactly the loss: no cell, no row or column, no number. In a race the position is withheld (D-14), and the
  // words must not be a way around that (M3-T08).
  await expect(status(page)).toHaveText('You hit a mine. Game over.');
  expect((await status(page).textContent()) ?? '').not.toMatch(/row|column|\d/i);
});

for (const how of ['Shift+R', 'the Retry this board button'] as const) {
  test(`${how} gives the same board: the same cell loses again, and the retry is not counted`, async ({
    page,
  }) => {
    await openBeginner(page);
    await clickCell(page, loss.mine);
    await expectLostOnTheMine(page);

    if (how === 'Shift+R') {
      await page.keyboard.press('Shift+R'); // the focus is on the result heading, inside the game region
    } else {
      await page.getByRole('button', { name: 'Retry this board' }).click();
    }
    await expect(status(page)).toHaveText(newGameMessage);
    await expect(board(page)).toBeFocused();
    await expect(lostHeading(page)).toHaveCount(0);

    // The same seed: the same mine, the same opening, so the same number of cells cleared.
    await clickCell(page, loss.mine);
    await expectLostOnTheMine(page);
    await expect(status(page)).toHaveText('You hit a mine. Game over.');

    // One game: the first attempt counted, the retry did not.
    await toMenu(page);
    await expect(recordsTable(page)).toBeVisible();
    expect(await beginnerNumbers(page)).toEqual(['1', '0', '–', '–']);
  });
}

test('R gives another board: the cell that was a mine is safe on it', async ({ page }) => {
  await openBeginner(page);
  await clickCell(page, loss.mine);
  await expectLostOnTheMine(page);

  await page.keyboard.press('r');
  await expect(status(page)).toHaveText(newGameMessage);
  await expect(board(page)).toBeFocused();

  await clickCell(page, loss.mine);
  await expect(status(page)).toHaveText(
    /^(Revealed .+ at row \d+, column \d+\.|Opened \d+ cells\.)$/,
  );
  await expect(lostHeading(page)).toHaveCount(0);
  await expect(board(page)).toBeVisible();
});

/** Wins the board of SMOKE_SEED with the mouse and goes back to the menu. */
async function winAndGoToMenu(page: Page): Promise<void> {
  await openBeginner(page);
  for (const index of win.clicks) await clickCell(page, index);
  await expect(wonHeading(page)).toBeVisible();
  await toMenu(page);
}

test('after a win the records show one game and one win, and a reload keeps them', async ({
  page,
}) => {
  await page.goto('/');
  await expect(recordsTable(page)).toHaveCount(0); // nothing played, nothing shown

  await winAndGoToMenu(page);
  await expect(recordsTable(page)).toBeVisible();
  const before = await beginnerNumbers(page);
  expect(before[0]).toBe('1');
  expect(before[1]).toBe('1');
  expect(before[2]).toMatch(/\d s$|:\d/); // a best time exists
  expect(before[3]).not.toBe('–'); // and so does the 3BV/s of the win

  // The real localStorage of Chromium holds one versioned blob, and the page rebuilt from it shows the same.
  const blob = await page.evaluate((key) => window.localStorage.getItem(key), STATS_KEY);
  expect(JSON.parse(blob ?? 'null')).toMatchObject({
    version: 1,
    presets: { beginner: { games: 1, wins: 1 } },
  });

  await page.reload();
  await expect(menuHeading(page)).toBeVisible();
  await expect(recordsTable(page)).toBeVisible();
  expect(await beginnerNumbers(page)).toEqual(before);
});

const JUNK: readonly (readonly [string, string])[] = [
  ['text that is not JSON', 'this is not json {'],
  [
    'another version',
    JSON.stringify({
      // Well formed in every way except the version, so only the version check can reject it.
      version: 99,
      presets: { beginner: { games: 7, wins: 7, bestTimeMs: 1000, rateSum: 7, rateCount: 7 } },
    }),
  ],
  [
    'numbers that do not add up',
    JSON.stringify({
      version: 1,
      presets: { beginner: { games: 2, wins: 5, bestTimeMs: 1000, rateSum: 3, rateCount: 5 } },
    }),
  ],
];

for (const [name, junk] of JUNK) {
  test(`junk in ${STATS_KEY} (${name}) is ignored, and the next game replaces it`, async ({
    page,
  }) => {
    await page.goto('/');
    await page.evaluate(
      ([key, value]) => window.localStorage.setItem(key as string, value as string),
      [STATS_KEY, junk],
    );
    await page.reload();
    await expect(menuHeading(page)).toBeVisible();
    await expect(recordsTable(page)).toHaveCount(0); // none of the junk's numbers is shown

    await winAndGoToMenu(page);
    await expect(recordsTable(page)).toBeVisible();
    const numbers = await beginnerNumbers(page);
    expect(numbers.slice(0, 2)).toEqual(['1', '1']);

    const blob = await page.evaluate((key) => window.localStorage.getItem(key), STATS_KEY);
    expect(JSON.parse(blob ?? 'null')).toMatchObject({
      version: 1,
      presets: { beginner: { games: 1, wins: 1 } },
    });

    await page.reload();
    await expect(recordsTable(page)).toBeVisible();
    expect(await beginnerNumbers(page)).toEqual(numbers);
  });
}
