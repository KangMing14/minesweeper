import { PRESETS, createGame } from '@minesweeper/engine';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stubCanvasContext } from '../../test/sessionKit.js';
import type { FinishedRace } from '../state/appStore.js';
import { RaceResultScreen } from './RaceResultScreen.js';

// M4-T05. What the player reads when a ghost race ends.

beforeEach(() => {
  stubCanvasContext();
});

const base = (): FinishedRace => ({
  presetId: 'beginner',
  seed: 42,
  outcome: { winnerIndex: 0, reason: 'faster' },
  you: { outcome: 'won', timeMs: 10_000, safeCellsRevealed: 71, threeBV: 20 },
  ghost: { outcome: 'won', timeMs: 12_345, safeCellsRevealed: 71, threeBV: 20 },
  view: createGame(PRESETS.beginner, 42).view(),
  stuck: false,
  newBest: false,
});

function show(race: FinishedRace) {
  const onRaceAgain = vi.fn();
  const onMenu = vi.fn();
  render(<RaceResultScreen race={race} onRaceAgain={onRaceAgain} onMenu={onMenu} />);
  return { onRaceAgain, onMenu };
}

describe('RaceResultScreen', () => {
  it('says who won and why, as a heading and a sentence, and takes the focus', () => {
    show(base());
    const heading = screen.getByRole('heading', { level: 2, name: 'You beat your ghost' });
    expect(document.activeElement).toBe(heading);
    expect(
      screen.getByText('You cleared the board in 10.000 s, 2.345 s faster than your ghost.'),
    ).toBeTruthy();
  });

  it('compares both sides in a table: time and cells cleared', () => {
    show(base());
    const table = screen.getByRole('table', { name: 'Race summary' });
    const rows = within(table)
      .getAllByRole('row')
      .map((row) => [...row.querySelectorAll('th, td')].map((c) => c.textContent));
    expect(rows).toEqual([
      ['', 'You', 'Your ghost'],
      ['Time', '10.000 s', '12.345 s'],
      ['Cells cleared', '71 of 71', '71 of 71'],
    ]);
  });

  it('shows “Did not finish” for a side that has no time', () => {
    show({
      ...base(),
      outcome: { winnerIndex: 1, reason: 'opponent-dnf' },
      you: { outcome: 'lost', timeMs: null, safeCellsRevealed: 40, threeBV: 20 },
    });
    expect(screen.getByText('Did not finish')).toBeTruthy();
    expect(screen.getByText('40 of 71')).toBeTruthy();
  });

  it('takes the number of safe cells from the difficulty, not from the final view’s counters', () => {
    // M4-T09. The counters of this view say nothing about the board; the table still says 71 and 381.
    const bare = { ...createGame(PRESETS.beginner, 42).view(), minesRemaining: 0, flagCount: 0 };
    const { unmount } = render(
      <RaceResultScreen race={{ ...base(), view: bare }} onRaceAgain={vi.fn()} onMenu={vi.fn()} />,
    );
    expect(screen.getAllByText('71 of 71')).toHaveLength(2);
    unmount();
    render(
      <RaceResultScreen
        race={{
          ...base(),
          presetId: 'expert',
          view: bare,
          you: { outcome: 'lost', timeMs: null, safeCellsRevealed: 40, threeBV: 20 },
          outcome: { winnerIndex: 1, reason: 'opponent-dnf' },
        }}
        onRaceAgain={vi.fn()}
        onMenu={vi.fn()}
      />,
    );
    expect(screen.getByText('40 of 381')).toBeTruthy();
  });

  it('tells the player when the run is the new ghost, and only then', () => {
    const { unmount } = render(
      <RaceResultScreen
        race={{ ...base(), newBest: true }}
        onRaceAgain={vi.fn()}
        onMenu={vi.fn()}
      />,
    );
    expect(screen.getByText(/new best/i)).toBeTruthy();
    expect(screen.getByText(/now your ghost for Beginner/i)).toBeTruthy();
    unmount();
    show(base());
    expect(screen.queryByText(/new best/i)).toBeNull();
  });

  it('offers a rematch and the way back, and calls them', () => {
    const { onRaceAgain, onMenu } = show(base());
    fireEvent.click(screen.getByRole('button', { name: 'Race again' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change difficulty' }));
    expect(onRaceAgain).toHaveBeenCalledTimes(1);
    expect(onMenu).toHaveBeenCalledTimes(1);
  });

  it('draws the player’s board as a named image that cannot take the focus', () => {
    show(base());
    const board = screen.getByRole('img', {
      name: /^Finished board, 9 by 9\. You beat your ghost\.$/,
    });
    expect(board.getAttribute('tabindex')).toBeNull();
  });

  it('has no restart-key hint: R and Shift+R belong to solo play', () => {
    show(base());
    expect(screen.queryByText(/Shift/)).toBeNull();
  });
});
