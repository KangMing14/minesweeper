import { PRESETS, SeededBoardGenerator, createGame } from '@minesweeper/engine';
import type { BoardConfig } from '@minesweeper/engine';
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { RACE_SEED } from './support/seed.js';
import { planWin, type WinningPlan } from './support/winningPlan.js';

// M5-T08. Two real browsers race on one board through the real server (`support/raceServer.ts`: the compiled
// `apps/server` with a scripted random source, so the board of every match is `RACE_SEED`'s). Nothing here
// reads the board from the page: the clicks come from the engine (`planWin`), as in the smoke tests.
//
// What the first spec proves, beyond "a race works": both players see the same result from their own seats and
// the same layout, and no frame that reaches either browser before `result` carries anything about where the
// mines are (D-14, ADR-010, ADR-017, ADR-018). The frames are read from the browser's own WebSocket.
//
// The second spec, tagged @latency, plays the whole expert board and reads the round-trip line that the result
// screen shows (`RemoteSession.roundTrip()`); playwright.config.ts runs it alone, after everything else, so
// that other tests do not load the machine while it measures. It reports the figure and guards it loosely: the
// server's 50 ms bound is checked without a browser in `server-latency.spec.ts`.

interface Frame {
  readonly direction: 'sent' | 'received';
  readonly text: string;
}

interface Player {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly frames: Frame[];
  readonly errors: string[];
}

async function newPlayer(browser: Browser): Promise<Player> {
  // Tall enough for the expert board (30 by 16 cells of up to 40 pixels, under a header): the mouse cannot
  // click outside the viewport, and a click there would silently do nothing.
  const context = await browser.newContext({ viewport: { width: 1440, height: 1400 } });
  const page = await context.newPage();
  const frames: Frame[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('websocket', (socket) => {
    socket.on('framesent', (frame) =>
      frames.push({ direction: 'sent', text: String(frame.payload) }),
    );
    socket.on('framereceived', (frame) =>
      frames.push({ direction: 'received', text: String(frame.payload) }),
    );
  });
  return { context, page, frames, errors };
}

const board = (page: Page): Locator =>
  page.getByRole('application', { name: /^Minesweeper board/ });

/** Opens the online screen and waits for the server's welcome. */
async function openOnline(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Race online' }).click();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
}

/** The creator's side: makes a match on `preset` and returns the code that the lobby shows. */
async function createMatch(page: Page, preset: string): Promise<string> {
  await openOnline(page);
  await page.getByLabel('Difficulty').selectOption(preset);
  await page.getByRole('button', { name: 'Create match' }).click();
  const group = page.getByRole('group', { name: 'Match code, shared with your friend' });
  await expect(group).toBeVisible();
  const code = ((await group.textContent()) ?? '').trim();
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  return code;
}

async function joinMatch(page: Page, code: string): Promise<void> {
  await openOnline(page);
  await page.getByLabel('Match code').fill(code);
  await page.getByRole('button', { name: 'Join match' }).click();
  await expect(page.getByRole('region', { name: 'Match lobby' })).toBeVisible();
}

const ready = (page: Page): Promise<void> =>
  page.getByRole('button', { name: /^I.m ready$/ }).click();

/** Both players in one lobby and ready; returns when both boards are on screen. */
async function startRace(a: Player, b: Player, preset: string): Promise<void> {
  const code = await createMatch(a.page, preset);
  await joinMatch(b.page, code);
  await ready(a.page);
  await ready(b.page);
  await expect(board(a.page)).toBeVisible();
  await expect(board(b.page)).toBeVisible();
}

/** Clicks the given cells of the play board with the mouse, as in the smoke tests. */
async function click(page: Page, config: BoardConfig, cells: readonly number[]): Promise<void> {
  const box = await board(page).boundingBox();
  if (box === null) throw new Error('the board has no box');
  const gap = 1;
  const side = (box.width - (config.width - 1) * gap) / config.width;
  expect(side).toBeGreaterThanOrEqual(16);
  for (const index of cells) {
    const column = index % config.width;
    const row = Math.floor(index / config.width);
    await page.mouse.click(
      box.x + column * (side + gap) + side / 2,
      box.y + row * (side + gap) + side / 2,
    );
  }
}

/** Every key that appears anywhere in a parsed JSON value. */
function keysOf(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) keysOf(item, into);
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, inner] of Object.entries(value)) {
      into.add(key);
      keysOf(inner, into);
    }
  }
  return into;
}

const parse = (frame: Frame): Record<string, unknown> =>
  JSON.parse(frame.text) as Record<string, unknown>;

/**
 * The most that the 95th percentile of the round trip, as the browser sees it, may be, in milliseconds. This is a
 * guard against a gross regression (commands queued behind a timer, say), not the 50 ms sanity bound: that one
 * is about the server and is checked without a browser in `server-latency.spec.ts`. The first CI run on `main`
 * measured 55 ms here (median 12 ms, slowest 87 ms) on a shared runner, a developer's machine 21 ms, and a
 * one-core sandbox up to 195 ms, because the figure also contains what the browser does between the frame and
 * the page. `RACE_P95_BUDGET_MS` changes the bound for a machine slower than that; CI does not set it.
 */
const P95_BUDGET_MS = ((): number => {
  const text = process.env['RACE_P95_BUDGET_MS'];
  if (text === undefined || text === '') return 250;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0)
    throw new Error('RACE_P95_BUDGET_MS must be a positive number');
  return value;
})();

const players: Player[] = [];

test.afterEach(async () => {
  for (const player of players.splice(0)) {
    expect(player.errors).toEqual([]);
    await player.context.close();
  }
});

async function twoPlayers(browser: Browser): Promise<[Player, Player]> {
  const a = await newPlayer(browser);
  const b = await newPlayer(browser);
  players.push(a, b);
  return [a, b];
}

test('two browsers create, join and race on one board and agree on the result', async ({
  browser,
}) => {
  const config = PRESETS.beginner;
  const plan: WinningPlan = planWin(config, RACE_SEED);
  const [a, b] = await twoPlayers(browser);

  await startRace(a, b, 'beginner');

  // B plays two clicks of the plan and stops; A sees B's progress as a count and nothing else.
  const stopped = plan.clicks.slice(0, 2);
  const game = createGame(config, RACE_SEED);
  for (const [t, index] of stopped.entries()) game.apply({ type: 'reveal', index, t });
  const bCleared = game.view().revealedCount;
  await click(b.page, config, stopped);
  await expect(a.page.getByRole('progressbar', { name: 'Other player' })).toHaveAttribute(
    'aria-valuenow',
    String(bCleared),
  );

  // A clears the board. The server ends the match at once (ADR-017) and both players get the result.
  await click(a.page, config, plan.clicks);
  await expect(a.page.getByRole('heading', { level: 2, name: 'You won' })).toBeVisible();
  await expect(
    b.page.getByRole('heading', { level: 2, name: 'The other player won' }),
  ).toBeVisible();

  // The same two numbers on both screens, seen from opposite seats.
  for (const page of [a.page, b.page]) {
    const table = page.getByRole('table', { name: 'Match summary' });
    await expect(table.getByText(`${plan.safeCells} of ${plan.safeCells}`)).toBeVisible();
    await expect(table.getByText(`${bCleared} of ${plan.safeCells}`)).toBeVisible();
  }
  await expect(a.page.getByRole('img', { name: 'Finished board, 9 by 9. You won.' })).toBeVisible();
  await expect(
    b.page.getByRole('img', { name: 'Finished board, 9 by 9. The other player won.' }),
  ).toBeVisible();

  // What travelled. Every received frame up to `result` is free of layout data, and the `result` frames of the
  // two players carry the same, real layout.
  const layout: unknown[] = [];
  for (const player of [a, b]) {
    const received = player.frames.filter((f) => f.direction === 'received').map(parse);
    const at = received.findIndex((m) => m['type'] === 'result');
    expect(at, 'a result frame arrived').toBeGreaterThan(0);
    for (const message of received.slice(0, at)) {
      const keys = keysOf(message);
      for (const secret of ['exposedMines', 'explodedMine', 'mineIndex', 'threeBV']) {
        expect(keys.has(secret), `${String(message['type'])} frame has no ${secret}`).toBe(false);
      }
    }
    const result = received[at] as { view: { exposedMines?: number[] } };
    layout.push(result.view.exposedMines);

    // The client sends commands and never a time (the server stamps it).
    for (const frame of player.frames.filter((f) => f.direction === 'sent').map(parse)) {
      if (frame['type'] !== 'cmd') continue;
      expect(Object.keys(frame).sort()).toEqual(['action', 'seq', 'type']);
    }
  }
  const { board: real } = new SeededBoardGenerator().generate(config, RACE_SEED);
  const mines = Array.from({ length: config.width * config.height }, (_, i) => i).filter((i) =>
    real.isMine(i),
  );
  expect(layout[0]).toEqual(mines);
  expect(layout[1]).toEqual(mines);
});

test('a race on the expert board reports the round trip of every command @latency', async ({
  browser,
}) => {
  const config = PRESETS.expert;
  const plan = planWin(config, RACE_SEED);
  const [a, b] = await twoPlayers(browser);

  await startRace(a, b, 'expert');
  await click(a.page, config, plan.clicks);
  await expect(a.page.getByRole('heading', { level: 2, name: 'You won' })).toBeVisible();

  const line = (await a.page.getByTestId('online-round-trip').textContent()) ?? '';
  const numbers =
    /median ([\d.]+) ms, 95th percentile ([\d.]+) ms, slowest ([\d.]+) ms, over (\d+) commands/.exec(
      line,
    );
  expect(numbers, `the round-trip line was: ${line}`).not.toBeNull();
  const [, p50, p95, , count] = (numbers ?? []).map(Number);
  test.info().annotations.push({ type: 'round trip', description: line });
  console.log(`[latency] localhost, expert board: ${line}`);

  // Every click of the plan was acknowledged before the result, so each one is a sample.
  expect(count).toBe(plan.clicks.length);
  expect(p50).toBeLessThanOrEqual(p95 ?? Infinity);
  // Reported above and guarded loosely; the server's own 50 ms bound is `server-latency.spec.ts`.
  expect(p95).toBeLessThan(P95_BUDGET_MS);
});
