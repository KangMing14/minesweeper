import { PRESETS } from '@minesweeper/engine';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeClock, boardFacts, sessionFactory, stubCanvasContext } from '../test/sessionKit.js';
import { App } from './App.js';
import { PLAY_BOARD_ID } from './a11y/ids.js';
import { createAppStore } from './state/appStore.js';

// M3-T08. The pieces of accessibility that live in the app shell: the one live region, the skip link and
// the names of the boards. Each runs against the real App with a hand-moved clock.

beforeEach(() => {
  stubCanvasContext();
});
afterEach(() => {
  vi.restoreAllMocks();
});

function setup() {
  const factory = sessionFactory(new FakeClock());
  let next = 100;
  const store = createAppStore({ newSeed: () => next++ });
  render(<App store={store} createSession={factory.create} />);
  return { factory, store };
}
const start = (): void => {
  fireEvent.click(screen.getByRole('button', { name: /^Beginner/ }));
};
const status = (): string => screen.getByRole('status').textContent ?? '';

describe('the live region of the app', () => {
  it('exists on the menu, before anything has been said, and outside the main region', () => {
    setup();
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');
    expect(screen.getByRole('main').contains(region)).toBe(false);
  });

  it('says that a game started', () => {
    setup();
    start();
    expect(status()).toBe('New game: Beginner, 9 by 9, 10 mines.');
  });

  it('keeps speaking after the play screen is gone: the loss is still in the region on the result screen', () => {
    const { factory } = setup();
    start();
    const { mines } = boardFacts(PRESETS.beginner, 100);
    act(() => factory.live()[0]?.dispatch({ type: 'reveal', index: mines[0] as number }));
    expect(screen.getByRole('heading', { level: 2, name: 'You hit a mine' })).toBeTruthy();
    expect(status()).toBe('You hit a mine. Game over.');
  });

  it('says that a new game started after a restart key', () => {
    setup();
    start();
    fireEvent.keyDown(screen.getByRole('application'), { key: 'r' });
    expect(status()).toBe('New game: Beginner, 9 by 9, 10 mines.');
  });
});

describe('the skip link', () => {
  const link = (): HTMLElement | null => screen.queryByRole('link', { name: 'Skip to board' });

  it('is not there on the menu, where there is no board to skip to', () => {
    setup();
    expect(link()).toBeNull();
  });

  it('is the first thing in the page during a game, hidden until it has the focus', () => {
    setup();
    start();
    const skip = link();
    expect(skip).not.toBeNull();
    expect(skip?.getAttribute('href')).toBe(`#${PLAY_BOARD_ID}`);
    expect(skip?.className).toContain('sr-only');
    expect(skip?.className).toContain('focus:not-sr-only');
    const first = document.body.querySelector('a, button');
    expect(first).toBe(skip);
  });

  it('moves the focus to the board that the controller is attached to', () => {
    setup();
    start();
    const board = screen.getByRole('application');
    screen.getByRole('button', { name: /^Theme: / }).focus();
    expect(document.activeElement).not.toBe(board);
    fireEvent.click(link() as HTMLElement);
    expect(document.activeElement).toBe(board);
    expect(board.id).toBe(PLAY_BOARD_ID);
  });

  it('does not change the address of the page', () => {
    setup();
    start();
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link()?.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
  });

  it('is gone on the result screen', () => {
    const { factory } = setup();
    start();
    const { mines } = boardFacts(PRESETS.beginner, 100);
    act(() => factory.live()[0]?.dispatch({ type: 'reveal', index: mines[0] as number }));
    expect(link()).toBeNull();
  });
});

describe('the board on the result screen', () => {
  it('is a named image that says what happened, and is not focusable', () => {
    const { factory } = setup();
    start();
    const { mines } = boardFacts(PRESETS.beginner, 100);
    act(() => factory.live()[0]?.dispatch({ type: 'reveal', index: mines[0] as number }));
    const board = screen.getByRole('img', { name: 'Finished board, 9 by 9. You hit a mine.' });
    expect(board.hasAttribute('tabindex')).toBe(false);
    expect(screen.queryByRole('application')).toBeNull();
  });

  it('says that the board was cleared after a win', () => {
    const { factory } = setup();
    start();
    const { safe } = boardFacts(PRESETS.beginner, 100);
    for (const index of safe) act(() => factory.live()[0]?.dispatch({ type: 'reveal', index }));
    expect(
      screen.getByRole('img', { name: 'Finished board, 9 by 9. You cleared the board.' }),
    ).toBeTruthy();
  });
});

// M3-T15. One command, two events, one spoken message: the winning reveal and a chord that opens cells and
// then reaches a mine. Before this task only the last event of the command was heard.
describe('the live region when one command has two events', () => {
  const config = PRESETS.beginner;
  const neighborsOf = (index: number): number[] => {
    const x = index % config.width;
    const y = Math.floor(index / config.width);
    const out: number[] = [];
    for (let dy = -1; dy <= 1; dy += 1)
      for (let dx = -1; dx <= 1; dx += 1) {
        const nx = x + dx;
        const ny = y + dy;
        if ((dx !== 0 || dy !== 0) && nx >= 0 && ny >= 0 && nx < config.width && ny < config.height)
          out.push(ny * config.width + nx);
      }
    return out;
  };

  it('says what the last reveal opened, and then that the board is cleared', () => {
    const { factory } = setup();
    start();
    const { safe } = boardFacts(config, 100);
    for (const index of safe) act(() => factory.live()[0]?.dispatch({ type: 'reveal', index }));
    expect(screen.getByRole('heading', { level: 2, name: 'You cleared the board' })).toBeTruthy();
    expect(status()).toMatch(
      /^(Revealed .+ at row \d+, column \d+\.|Opened \d+ cells\.) You cleared the board in \d/,
    );
  });

  it('says what a losing chord opened, and then that a mine was hit, and still not where', () => {
    const { factory } = setup();
    start();
    const { mines } = boardFacts(config, 100);
    const isMine = (i: number): boolean => mines.includes(i);
    // A numbered cell with at least one more safe neighbor than it has mines: flag that many safe neighbors
    // (wrongly), leave every mine closed, and chord. The chord opens the spare safe neighbor and then a mine.
    const chordCell = Array.from({ length: config.width * config.height }, (_, i) => i).find(
      (i) => {
        if (isMine(i)) return false;
        const around = neighborsOf(i);
        const count = around.filter(isMine).length;
        return count >= 1 && around.length - count >= count + 1;
      },
    );
    if (chordCell === undefined) throw new Error('the board has no cell for this test');
    const around = neighborsOf(chordCell);
    const needed = around.filter(isMine).length;
    const session = (): NonNullable<ReturnType<typeof factory.live>[number]> => {
      const live = factory.live()[0];
      if (live === undefined) throw new Error('no live session');
      return live;
    };
    act(() => session().dispatch({ type: 'reveal', index: chordCell }));
    for (const index of around.filter((i) => !isMine(i)).slice(0, needed))
      act(() => session().dispatch({ type: 'flag', index }));
    act(() => session().dispatch({ type: 'chord', index: chordCell }));
    expect(screen.getByRole('heading', { level: 2, name: 'You hit a mine' })).toBeTruthy();
    expect(status()).toMatch(
      /^(Revealed .+ at row \d+, column \d+\.|Opened \d+ cells\.) You hit a mine\. Game over\.$/,
    );
  });
});
