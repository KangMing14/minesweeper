import { PRESETS, replay } from '@minesweeper/engine';
import type { ReplayLog } from '@minesweeper/engine';
import { act, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { winLog } from '../test/ghostKit.js';
import { stubCanvasContext } from '../test/sessionKit.js';
import { App } from './App.js';
import { MemoryGhostStore } from './ghost/MemoryGhostStore.js';
import { playerResultOf } from './ghost/ghostRace.js';
import type { GhostRaceScreen } from './screens/GhostRaceScreen.js';
import { createAppStore } from './state/appStore.js';
import { MemoryStatsStore } from './stats/MemoryStatsStore.js';

// M4-T08 (review M3). `App` drops a report of a race when the store is no longer on the race screen, so a second
// report of one end cannot offer the run to the ghost store twice. The real race screen reports once, so no other
// test reaches that branch: here the race screen is a stand-in that hands its `onFinish` to the test.

type RaceScreenProps = ComponentProps<typeof GhostRaceScreen>;

const captured = vi.hoisted(() => ({ props: null as RaceScreenProps | null }));

vi.mock('./screens/GhostRaceScreen.js', () => ({
  GhostRaceScreen: (props: RaceScreenProps) => {
    captured.props = props;
    return <p>Stand-in race screen</p>;
  },
}));

const SEED = 42;

beforeEach(() => {
  captured.props = null;
  stubCanvasContext();
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** What the real screen hands over at the end of a race that the player won, from two real games. */
function wonRace(ghost: ReplayLog, mine: ReplayLog): Parameters<RaceScreenProps['onFinish']> {
  const game = replay(mine);
  const result = game.result();
  const ghostResult = replay(ghost).result();
  if (result === undefined || ghostResult === undefined) throw new Error('both logs must be wins');
  return [
    {
      presetId: 'beginner',
      seed: SEED,
      outcome: { winnerIndex: 0, reason: 'faster' },
      you: playerResultOf(result),
      ghost: playerResultOf(ghostResult),
      view: game.view(),
      stuck: false,
    },
    mine,
  ];
}

describe.each([
  ['plain', false],
  ['StrictMode', true],
])('App: a second report of one race (%s)', (_name, strict) => {
  function setup() {
    const ghost = winLog(PRESETS.beginner, SEED, 200);
    const mine = winLog(PRESETS.beginner, SEED, 100);
    const store = createAppStore({ newSeed: () => 1 });
    const ghosts = new MemoryGhostStore();
    expect(ghosts.offer('beginner', ghost)).toBe(true);
    const offer = vi.spyOn(ghosts, 'offer');
    const ui = <App store={store} statsStore={new MemoryStatsStore()} ghostStore={ghosts} />;
    render(strict ? <StrictMode>{ui}</StrictMode> : ui);
    act(() => {
      expect(store.getState().startRace('beginner', ghost)).toBe(true);
    });
    expect(screen.getByText('Stand-in race screen')).toBeTruthy();
    const onFinish = captured.props?.onFinish;
    if (onFinish === undefined) throw new Error('the race screen was not rendered');
    return { store, ghosts, offer, onFinish, report: wonRace(ghost, mine) };
  }

  it('offers the run once, and keeps the first report as the result', () => {
    const ctx = setup();
    act(() => ctx.onFinish(...ctx.report));
    expect(ctx.store.getState().screen).toBe('raceResult');
    expect(ctx.store.getState().finishedRace?.newBest).toBe(true);
    expect(ctx.offer).toHaveBeenCalledTimes(1);

    // The same report again, from the closure that the screen still holds: nothing is offered or stored.
    act(() => ctx.onFinish(...ctx.report));
    expect(ctx.offer).toHaveBeenCalledTimes(1);
    expect(ctx.store.getState().screen).toBe('raceResult');
    expect(ctx.store.getState().finishedRace?.newBest).toBe(true);
    expect(ctx.ghosts.best('beginner')?.commands.at(-1)?.t).toBe(ctx.report[1]?.commands.at(-1)?.t);
  });

  it('drops a report that arrives after the player has left the race', () => {
    const ctx = setup();
    act(() => {
      expect(ctx.store.getState().toMenu()).toBe(true);
    });
    act(() => ctx.onFinish(...ctx.report));
    expect(ctx.offer).not.toHaveBeenCalled();
    expect(ctx.store.getState().screen).toBe('menu');
    expect(ctx.store.getState().finishedRace).toBeNull();
  });
});
