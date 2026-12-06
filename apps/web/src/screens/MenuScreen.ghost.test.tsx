import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MenuScreen } from './MenuScreen.js';

// M4-T05. The "Race your ghost" part of the menu: one way in for each difficulty that has a ghost, and a
// plain sentence for each that has none.

const noop = (): void => undefined;

describe('MenuScreen: race your ghost', () => {
  it('has no ghost section unless the app says how to find ghosts', () => {
    render(<MenuScreen onStart={noop} />);
    expect(screen.queryByRole('heading', { level: 3, name: 'Race your ghost' })).toBeNull();
  });

  it('with no ghost anywhere, explains how to get one and adds no button', () => {
    render(<MenuScreen onStart={noop} ghosts={() => null} onRaceGhost={noop} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Race your ghost' })).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Ghost races' });
    expect(within(list).queryAllByRole('button')).toHaveLength(0);
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      'Beginner: no ghost yet. Win a game to set one.',
      'Intermediate: no ghost yet. Win a game to set one.',
      'Expert: no ghost yet. Win a game to set one.',
    ]);
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  it('offers a race on each difficulty that has a ghost, with the ghost’s time', () => {
    render(
      <MenuScreen
        onStart={noop}
        onRaceGhost={noop}
        ghosts={(id) => (id === 'beginner' ? 12_345 : id === 'expert' ? 99_000 : null)}
      />,
    );
    const list = screen.getByRole('list', { name: 'Ghost races' });
    const buttons = within(list).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Race on Beginner Your ghost: 12.345 s',
      'Race on Expert Your ghost: 1:39.000',
    ]);
    expect(
      within(list).getByText('Intermediate: no ghost yet. Win a game to set one.'),
    ).toBeTruthy();
  });

  it('keeps the solo buttons findable by name: no ghost button starts with a difficulty', () => {
    render(<MenuScreen onStart={noop} onRaceGhost={noop} ghosts={() => 5_000} />);
    expect(screen.getAllByRole('button', { name: /^Beginner/ })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /^Race on Beginner/ })).toHaveLength(1);
  });

  it('starts the ghost race of the chosen difficulty, and not a solo game', () => {
    const onStart = vi.fn();
    const onRaceGhost = vi.fn();
    render(<MenuScreen onStart={onStart} onRaceGhost={onRaceGhost} ghosts={() => 5_000} />);
    fireEvent.click(screen.getByRole('button', { name: /^Race on Intermediate/ }));
    expect(onRaceGhost).toHaveBeenCalledWith('intermediate');
    expect(onStart).not.toHaveBeenCalled();
  });

  it('keeps the heading as the only level 2 heading that takes the focus', () => {
    render(<MenuScreen onStart={noop} ghosts={() => null} onRaceGhost={noop} />);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2 }));
  });
});
