import { PRESETS } from '@minesweeper/engine';
import type { ReplayLog } from '@minesweeper/engine';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lossLog, winLog, winTime } from '../test/ghostKit.js';
import { FakeClock, boardFacts, sessionFactory, stubCanvasContext } from '../test/sessionKit.js';
import { App } from './App.js';
import { MemoryGhostStore } from './ghost/MemoryGhostStore.js';
import { createAppStore } from './state/appStore.js';
import { MemoryStatsStore } from './stats/MemoryStatsStore.js';

// M4-T05. The app wires the ghost store: every won game is offered as a ghost, the menu lists the ghosts, and a
// race is played on the ghost's board and decided by `RaceMode.decide`, with a new best saved once.

const GHOST_SEED = 42;

beforeEach(() => {
  vi.useFakeTimers();
  stubCanvasContext();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe.each([
  ['plain', false],
  ['StrictMode', true],
])('App ghost wiring (%s)', (_name, strict) => {
  function setup(ghost?: ReplayLog) {
    const clock = new FakeClock();
    const factory = sessionFactory(clock);
    const seeds: number[] = [];
    let next = 100;
    const store = createAppStore({ newSeed: () => next++ });
    const ghosts = new MemoryGhostStore();
    if (ghost !== undefined) expect(ghosts.offer('beginner', ghost)).toBe(true);
    const offer = vi.spyOn(ghosts, 'offer');
    const ui = (
      <App
        store={store}
        statsStore={new MemoryStatsStore()}
        ghostStore={ghosts}
        createSession={(config, seed) => {
          seeds.push(seed);
          return factory.create(config, seed);
        }}
      />
    );
    render(strict ? <StrictMode>{ui}</StrictMode> : ui);
    return { clock, factory, store, ghosts, offer, seeds };
  }
  const click = (name: string | RegExp): void => {
    fireEvent.click(screen.getByRole('button', { name }));
  };
  const countdown = (): void => {
    for (let n = 0; n < 3; n += 1) act(() => vi.advanceTimersByTime(1000));
  };
  const winNow = (ctx: ReturnType<typeof setup>, seed: number, ms: number): void => {
    const session = ctx.factory.live()[0];
    ctx.clock.advance(ms);
    act(() => {
      for (const index of boardFacts(PRESETS.beginner, seed).safe)
        session?.dispatch({ type: 'reveal', index });
    });
  };

  it('offers a solo win as the ghost of its difficulty, and the menu then lists it', () => {
    const ctx = setup();
    click(/^Beginner/);
    winNow(ctx, 100, 8_000);
    expect(ctx.ghosts.best('beginner')?.seed).toBe(100);
    click('Change difficulty');
    const list = screen.getByRole('list', { name: 'Ghost races' });
    expect(within(list).getByRole('button', { name: /^Race on Beginner/ }).textContent).toContain(
      '8.000 s',
    );
    expect(within(list).getByText(/^Intermediate: no ghost yet/)).toBeTruthy();
  });

  it('does not offer a loss', () => {
    const ctx = setup();
    click(/^Beginner/);
    act(() =>
      ctx.factory
        .live()[0]
        ?.dispatch({ type: 'reveal', index: boardFacts(PRESETS.beginner, 100).mines[0] as number }),
    );
    expect(ctx.ghosts.best('beginner')).toBeNull();
    expect(ctx.offer).not.toHaveBeenCalled();
  });

  it('offers a retry too: a faster win on a known board is the better ghost', () => {
    const ctx = setup();
    click(/^Beginner/);
    winNow(ctx, 100, 8_000);
    click('Retry this board');
    winNow(ctx, 100, 5_000);
    expect(ctx.ghosts.best('beginner') && winTimeOf(ctx.ghosts.best('beginner'))).toBe(5_000);
  });

  it('races the stored ghost on the ghost’s own board and seed, after a countdown', () => {
    const ctx = setup(winLog(PRESETS.beginner, GHOST_SEED, 200));
    click(/^Race on Beginner/);
    expect(screen.getByRole('heading', { level: 2, name: 'Race your ghost' })).toBeTruthy();
    expect(ctx.store.getState().seed).toBe(GHOST_SEED);
    expect(ctx.seeds).toEqual([]);
    countdown();
    // One session: the race effect starts after the countdown, not on mount, so StrictMode does not repeat it.
    expect(ctx.seeds).toEqual([GHOST_SEED]);
    expect(ctx.factory.live()).toHaveLength(1);
  });

  it('a win over the ghost shows the result, saves the run as the new ghost once, and offers a rematch', () => {
    const ghost = winLog(PRESETS.beginner, GHOST_SEED, 200);
    const ctx = setup(ghost);
    click(/^Race on Beginner/);
    countdown();
    winNow(ctx, GHOST_SEED, 1_000);
    expect(screen.getByRole('heading', { level: 2, name: 'You beat your ghost' })).toBeTruthy();
    expect(screen.getByText(/New best/)).toBeTruthy();
    const best = ctx.ghosts.best('beginner');
    expect(best && winTimeOf(best)).toBe(1_000);
    // The ghost store was asked once with this run.
    expect(ctx.offer.mock.calls.filter(([, log]) => winTimeOf(log) === 1_000)).toHaveLength(1);

    click('Race again');
    expect(screen.getByRole('heading', { level: 2, name: 'Race your ghost' })).toBeTruthy();
    expect(screen.getByText(/Your ghost: 1\.000 s/)).toBeTruthy();
    expect(ctx.store.getState().gameId).toBe(2);
  });

  it('a mine against the ghost loses, and leaves the ghost as it was', () => {
    const ghost = winLog(PRESETS.beginner, GHOST_SEED, 200);
    const ctx = setup(ghost);
    click(/^Race on Beginner/);
    countdown();
    act(() =>
      ctx.factory.live()[0]?.dispatch({
        type: 'reveal',
        index: boardFacts(PRESETS.beginner, GHOST_SEED).mines[0] as number,
      }),
    );
    expect(screen.getByRole('heading', { level: 2, name: 'You hit a mine' })).toBeTruthy();
    expect(screen.queryByText(/New best/)).toBeNull();
    expect(ctx.ghosts.best('beginner') && winTimeOf(ctx.ghosts.best('beginner'))).toBe(
      winTime(ghost),
    );
  });

  it('ends the race when the ghost finishes first', () => {
    const ghost = winLog(PRESETS.beginner, GHOST_SEED, 100);
    const ctx = setup(ghost);
    click(/^Race on Beginner/);
    countdown();
    act(() => {
      ctx.clock.advance(winTime(ghost) + 500);
      vi.advanceTimersByTime(winTime(ghost) + 500);
    });
    expect(
      screen.getByRole('heading', { level: 2, name: 'Your ghost finished first' }),
    ).toBeTruthy();
  });

  it('leaves for the menu from the race and from its result, recording nothing', () => {
    const ctx = setup(winLog(PRESETS.beginner, GHOST_SEED, 200));
    click(/^Race on Beginner/);
    countdown();
    click('Leave race');
    expect(ctx.store.getState().screen).toBe('menu');
    expect(ctx.offer).not.toHaveBeenCalled();
    click(/^Race on Beginner/);
    countdown();
    act(() =>
      ctx.factory.live()[0]?.dispatch({
        type: 'reveal',
        index: boardFacts(PRESETS.beginner, GHOST_SEED).mines[0] as number,
      }),
    );
    click('Change difficulty');
    expect(ctx.store.getState().screen).toBe('menu');
    expect(screen.getByRole('heading', { level: 2, name: 'Choose a difficulty' })).toBeTruthy();
  });

  it('does not hear R or Shift+R during a race: those keys are solo play’s', () => {
    const ctx = setup(winLog(PRESETS.beginner, GHOST_SEED, 200));
    click(/^Race on Beginner/);
    countdown();
    const board = screen.getByRole('application');
    fireEvent.keyDown(board, { key: 'r' });
    fireEvent.keyDown(board, { key: 'R', shiftKey: true });
    expect(ctx.store.getState().screen).toBe('race');
    expect(ctx.store.getState().gameId).toBe(1);
  });

  it('ignores a ghost that is not a win: nothing to race', () => {
    const ghosts = new MemoryGhostStore();
    expect(ghosts.offer('beginner', lossLog(PRESETS.beginner, GHOST_SEED))).toBe(false);
  });
});

function winTimeOf(log: ReplayLog | null): number | undefined {
  return log?.commands.at(-1)?.t;
}
