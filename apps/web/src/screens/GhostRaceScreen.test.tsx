import { GhostPlayer, PRESETS, RaceMode, createGame } from '@minesweeper/engine';
import type { BoardConfig, GameView, ReplayLog } from '@minesweeper/engine';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { lossLog, winLog, winTime } from '../../test/ghostKit.js';
import {
  FakeClock,
  boardFacts,
  sessionFactory,
  stubCanvasContext,
  trackIntervals,
} from '../../test/sessionKit.js';
import { AnnouncerProvider } from '../a11y/Announcer.js';
import type { BoardRenderer } from '../render/BoardRenderer.js';
import { GhostRaceScreen, type RaceDraft } from './GhostRaceScreen.js';

// M4-T05. The ghost race screen: a 3-2-1 countdown, then the player's game against a recorded run on the
// ghost's own board, decided by `RaceMode.decide`. A hand-moved clock drives both sides.

const CONFIG: BoardConfig = PRESETS.beginner;
const SEED = 42;
const mode = new RaceMode('beginner');

let clock: FakeClock;
let factory: ReturnType<typeof sessionFactory>;
let intervals: ReturnType<typeof trackIntervals>;

beforeEach(() => {
  vi.useFakeTimers();
  intervals = trackIntervals();
  stubCanvasContext();
  clock = new FakeClock();
  factory = sessionFactory(clock);
});
afterEach(() => {
  intervals.restore();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Finish = (race: RaceDraft, log: ReplayLog | undefined) => void;
const handlers = (): { onFinish: Mock<Finish>; onMenu: Mock<() => void> } => ({
  onFinish: vi.fn<Finish>(),
  onMenu: vi.fn(),
});

function show(
  h: ReturnType<typeof handlers>,
  ghostLog: ReplayLog,
  options: { strict?: boolean; createMiniRenderer?: () => BoardRenderer } = {},
): void {
  const ui = (
    <AnnouncerProvider>
      <GhostRaceScreen
        presetName="Beginner"
        mode={mode}
        ghostLog={ghostLog}
        createSession={factory.create}
        {...(options.createMiniRenderer === undefined
          ? {}
          : { createMiniRenderer: options.createMiniRenderer })}
        {...h}
      />
    </AnnouncerProvider>
  );
  render(options.strict === true ? <StrictMode>{ui}</StrictMode> : ui);
}

const tick = (ms: number): void => {
  act(() => {
    clock.advance(ms);
    vi.advanceTimersByTime(ms);
  });
};
/** Counts down 3-2-1: the race starts. */
const go = (): void => {
  // One number at a time: each timeout is scheduled by an effect, which runs after the act that fired the last.
  tick(1000);
  tick(1000);
  tick(1000);
};
const session = () => {
  const s = factory.made.at(-1);
  if (s === undefined) throw new Error('no session was made');
  return s;
};
/** The cells that win the board, in order, as `winLog` plays them. */
function winCells(): number[] {
  const { board } = { board: boardFacts(CONFIG, SEED) };
  const mines = new Set(board.mines);
  const game = createGame(CONFIG, SEED);
  const cells: number[] = [];
  for (let i = 0; i < CONFIG.width * CONFIG.height; i += 1) {
    if (mines.has(i) || game.view().cells[i]?.state !== 'hidden') continue;
    game.apply({ type: 'reveal', index: i, t: cells.length });
    cells.push(i);
  }
  return cells;
}
/** Plays the whole board with `gap` ms between clicks. */
function playToWin(gap: number): void {
  for (const index of winCells()) {
    tick(gap);
    act(() => session().dispatch({ type: 'reveal', index }));
  }
}
const lane = (name: string): HTMLElement => screen.getByRole('progressbar', { name });

describe('GhostRaceScreen: the countdown', () => {
  it('counts 3, 2, 1 before any board or session exists', () => {
    show(handlers(), winLog(CONFIG, SEED, 100));
    expect(screen.getByRole('heading', { level: 2, name: 'Race your ghost' })).toBeTruthy();
    expect(screen.getByTestId('countdown').textContent).toBe('3');
    expect(screen.queryByRole('application')).toBeNull();
    expect(factory.made).toHaveLength(0);
    tick(1000);
    expect(screen.getByTestId('countdown').textContent).toBe('2');
    tick(1000);
    expect(screen.getByTestId('countdown').textContent).toBe('1');
    expect(factory.made).toHaveLength(0);
    tick(1000);
    expect(screen.queryByTestId('countdown')).toBeNull();
    expect(factory.made).toHaveLength(1);
    expect(screen.getByRole('application')).toBeTruthy();
  });

  it('starts the session on the ghost’s own seed and board, and gives the board the focus', () => {
    const log = winLog(CONFIG, SEED, 100);
    show(handlers(), log);
    go();
    const view = session().view();
    expect(view.width).toBe(CONFIG.width);
    expect(view.revealedCount).toBe(new GhostPlayer(log).progress());
    expect(document.activeElement).toBe(screen.getByRole('application'));
  });

  it('does not run the clock during the countdown', () => {
    show(handlers(), winLog(CONFIG, SEED, 100));
    go();
    expect(session().elapsedMs()).toBe(0);
    expect(screen.getByText('Time').closest('div')?.querySelector('dd')?.textContent).toBe('0.0');
  });

  it('can be left during the countdown without ever making a session or leaving a timer', () => {
    const h = handlers();
    show(h, winLog(CONFIG, SEED, 100));
    fireEvent.click(screen.getByRole('button', { name: 'Leave race' }));
    expect(h.onMenu).toHaveBeenCalledTimes(1);
    cleanup();
    expect(factory.made).toHaveLength(0);
    expect(intervals.live()).toBe(0);
  });

  it('says the countdown and the start in the live region', () => {
    show(handlers(), winLog(CONFIG, SEED, 100));
    const status = (): string => screen.getByRole('status').textContent;
    expect(status()).toMatch(/starting in 3/i);
    tick(1000);
    expect(status()).toBe('2');
    tick(1000);
    expect(status()).toBe('1');
    tick(1000);
    expect(status()).toMatch(/^Go\./);
  });
});

describe('GhostRaceScreen: the race', () => {
  it('shows both lanes and moves the ghost’s with the clock, never ahead of it', () => {
    const log = winLog(CONFIG, SEED, 100);
    show(handlers(), log);
    go();
    const opening = new GhostPlayer(log).progress();
    expect(Number(lane('Your ghost').getAttribute('aria-valuenow'))).toBe(opening);
    expect(Number(lane('You').getAttribute('aria-valuenow'))).toBe(opening);
    expect(lane('Your ghost').getAttribute('aria-valuemax')).toBe('71');
    tick(500);
    const independent = new GhostPlayer(log);
    independent.advanceTo(500);
    expect(Number(lane('Your ghost').getAttribute('aria-valuenow'))).toBe(independent.progress());
    expect(independent.progress()).toBeGreaterThan(opening);
  });

  it('moves the player’s lane with the player’s own clicks', () => {
    show(handlers(), winLog(CONFIG, SEED, 1000));
    go();
    const before = Number(lane('You').getAttribute('aria-valuenow'));
    act(() => session().dispatch({ type: 'reveal', index: winCells()[0] as number }));
    expect(Number(lane('You').getAttribute('aria-valuenow'))).toBeGreaterThan(before);
  });

  it('wins when the player finishes before the ghost', () => {
    const h = handlers();
    show(h, winLog(CONFIG, SEED, 200));
    go();
    playToWin(100);
    expect(h.onFinish).toHaveBeenCalledTimes(1);
    const [race, log] = h.onFinish.mock.calls[0] as Parameters<Finish>;
    expect(race.outcome).toEqual({ winnerIndex: 0, reason: 'faster' });
    expect(race.you.outcome).toBe('won');
    expect((race.you.timeMs ?? 0) < (race.ghost.timeMs ?? 0)).toBe(true);
    expect(race.seed).toBe(SEED);
    expect(race.presetId).toBe('beginner');
    expect(race.view.status).toBe('won');
    expect(race.stuck).toBe(false);
    expect(log?.seed).toBe(SEED);
  });

  it('is a tie when both finish in the same millisecond', () => {
    const h = handlers();
    const ghost = winLog(CONFIG, SEED, 100);
    show(h, ghost);
    go();
    playToWin(100);
    const [race] = h.onFinish.mock.calls[0] as Parameters<Finish>;
    expect(race.you.timeMs).toBe(winTime(ghost));
    expect(race.outcome).toEqual({ winnerIndex: null, reason: 'tie' });
  });

  it('loses on time when the player’s own last click comes after the ghost has finished', () => {
    const h = handlers();
    show(h, winLog(CONFIG, SEED, 100));
    go();
    const cells = winCells();
    for (const index of cells.slice(0, -1)) {
      tick(10);
      act(() => session().dispatch({ type: 'reveal', index }));
    }
    // No timer runs in between: the first read of the clock after the ghost's finish is the player's own click.
    act(() => clock.advance(5000));
    act(() => session().dispatch({ type: 'reveal', index: cells.at(-1) as number }));
    expect(h.onFinish).toHaveBeenCalledTimes(1);
    const [race] = h.onFinish.mock.calls[0] as Parameters<Finish>;
    expect(race.outcome).toEqual({ winnerIndex: 1, reason: 'faster' });
    expect(race.you.outcome).toBe('won');
    expect((race.you.timeMs ?? 0) > (race.ghost.timeMs ?? 0)).toBe(true);
  });

  it('loses when the player hits a mine, and says so from the final view', () => {
    const h = handlers();
    show(h, winLog(CONFIG, SEED, 1000));
    go();
    tick(300);
    act(() =>
      session().dispatch({ type: 'reveal', index: boardFacts(CONFIG, SEED).mines[0] as number }),
    );
    expect(h.onFinish).toHaveBeenCalledTimes(1);
    const [race] = h.onFinish.mock.calls[0] as Parameters<Finish>;
    expect(race.outcome).toEqual({ winnerIndex: 1, reason: 'opponent-dnf' });
    expect(race.you.outcome).toBe('lost');
    expect(race.view.status).toBe('lost');
    expect(race.ghost.outcome).toBe('won');
  });

  it('ends the race when the ghost finishes first: the player is a did-not-finish with the cells cleared', () => {
    const h = handlers();
    const ghost = winLog(CONFIG, SEED, 100);
    show(h, ghost);
    go();
    act(() => session().dispatch({ type: 'reveal', index: winCells()[0] as number }));
    tick(winTime(ghost) + 200);
    expect(h.onFinish).toHaveBeenCalledTimes(1);
    const [race, log] = h.onFinish.mock.calls[0] as Parameters<Finish>;
    expect(race.outcome).toEqual({ winnerIndex: 1, reason: 'opponent-dnf' });
    expect(race.you.timeMs).toBeNull();
    expect(race.you.safeCellsRevealed).toBe(race.view.revealedCount);
    expect(race.view.status).toBe('playing');
    expect(race.ghost.timeMs).toBe(winTime(ghost));
    expect(log).toBeUndefined();
    // The clock stops: nothing is reported twice, and no timer is left.
    tick(5000);
    expect(h.onFinish).toHaveBeenCalledTimes(1);
    expect(intervals.live()).toBe(0);
  });

  it('ends the race when the player’s game is stuck', () => {
    const h = handlers();
    show(h, winLog(CONFIG, SEED, 1000));
    go();
    session().stuck = true;
    tick(100);
    const [race] = h.onFinish.mock.calls[0] as Parameters<Finish>;
    expect(race.stuck).toBe(true);
    expect(race.you.timeMs).toBeNull();
    expect(race.outcome.winnerIndex).toBe(1);
  });

  it('hands over the replay log of a win, so the ghost store can offer it', () => {
    const h = handlers();
    show(h, winLog(CONFIG, SEED, 200));
    go();
    playToWin(100);
    const [, log] = h.onFinish.mock.calls[0] as Parameters<Finish>;
    expect(log?.commands.length).toBeGreaterThan(0);
  });
});

describe('GhostRaceScreen: the mini board', () => {
  function recordingRenderer(): { make: () => BoardRenderer; views: GameView[] } {
    const views: GameView[] = [];
    const renderer: BoardRenderer = {
      mount: () => undefined,
      render: (view) => {
        views.push(view);
      },
      hitTest: () => null,
      setCursor: () => undefined,
      resize: () => undefined,
      unmount: () => undefined,
    };
    return { make: () => renderer, views };
  }

  it('shows exactly what the ghost has revealed by now, and never the mine layout', () => {
    const log = winLog(CONFIG, SEED, 100);
    const rec = recordingRenderer();
    show(handlers(), log, { createMiniRenderer: rec.make });
    go();
    tick(700);
    tick(5000);
    expect(rec.views.length).toBeGreaterThan(1);
    for (const view of rec.views) expect(view.exposedMines).toBeUndefined();
    const last = rec.views.at(-1) as GameView;
    const independent = new GhostPlayer(log);
    independent.advanceTo(Infinity);
    // The ghost has finished, so its board is fully open, still without the layout.
    expect(last.revealedCount).toBe(independent.progress());
    expect(last.status).toBe('won');
  });

  it('is behind the clock when the ghost is: the first view is only the shared opening', () => {
    const log = winLog(CONFIG, SEED, 100);
    const rec = recordingRenderer();
    show(handlers(), log, { createMiniRenderer: rec.make });
    go();
    expect(rec.views[0]?.revealedCount).toBe(new GhostPlayer(log).progress());
  });

  it('is a named image: the lanes say what it shows', () => {
    show(handlers(), winLog(CONFIG, SEED, 100));
    go();
    const mini = screen.getByRole('img', { name: /your ghost’s board/i });
    expect(mini).toBeTruthy();
  });
});

describe('GhostRaceScreen: lifetime', () => {
  it('disposes the session and clears the timer when it leaves, also under StrictMode', () => {
    show(handlers(), winLog(CONFIG, SEED, 100), { strict: true });
    go();
    expect(factory.live()).toHaveLength(1);
    expect(intervals.live()).toBe(1);
    cleanup();
    expect(factory.live()).toHaveLength(0);
    expect(intervals.live()).toBe(0);
  });

  it('leaves exactly one live session and one timer after the countdown under StrictMode', () => {
    show(handlers(), lossLog(CONFIG, SEED), { strict: true });
    go();
    expect(factory.live()).toHaveLength(1);
    expect(intervals.live()).toBe(1);
  });

  it('asks the menu to take over when the player leaves a race in progress', () => {
    const h = handlers();
    show(h, winLog(CONFIG, SEED, 100));
    go();
    fireEvent.click(screen.getByRole('button', { name: 'Leave race' }));
    expect(h.onMenu).toHaveBeenCalledTimes(1);
    expect(h.onFinish).not.toHaveBeenCalled();
  });
});
