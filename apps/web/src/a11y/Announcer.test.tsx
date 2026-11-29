import { act, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it } from 'vitest';
import { AnnouncerProvider, useAnnounce } from './Announcer.js';

// M3-T08. One polite live region for the whole app. It must exist before the first message (a screen
// reader only reports changes to a region that is already there) and must speak the same text twice.

let announce: (text: string) => void = () => {};
function Probe(): null {
  announce = useAnnounce();
  return null;
}
const region = (): HTMLElement => screen.getByRole('status');

describe('AnnouncerProvider', () => {
  it('renders a polite, atomic, visually hidden status region that starts empty', () => {
    render(
      <AnnouncerProvider>
        <Probe />
      </AnnouncerProvider>,
    );
    expect(region().getAttribute('aria-live')).toBe('polite');
    expect(region().getAttribute('aria-atomic')).toBe('true');
    expect(region().className).toContain('sr-only');
    expect(region().textContent).toBe('');
  });

  it('shows the latest message', () => {
    render(
      <AnnouncerProvider>
        <Probe />
      </AnnouncerProvider>,
    );
    act(() => announce('Flag placed at row 1, column 1.'));
    expect(region().textContent).toBe('Flag placed at row 1, column 1.');
    act(() => announce('Opened 4 cells.'));
    expect(region().textContent).toBe('Opened 4 cells.');
  });

  it('replaces the text node for a repeated message, so it is spoken again', () => {
    render(
      <AnnouncerProvider>
        <Probe />
      </AnnouncerProvider>,
    );
    act(() => announce('Opened 4 cells.'));
    const first = region().firstElementChild;
    act(() => announce('Opened 4 cells.'));
    const second = region().firstElementChild;
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    expect(region().textContent).toBe('Opened 4 cells.');
  });

  it('keeps the same region element across messages', () => {
    render(
      <AnnouncerProvider>
        <Probe />
      </AnnouncerProvider>,
    );
    const before = region();
    act(() => announce('one'));
    act(() => announce('two'));
    expect(region()).toBe(before);
  });
});

// M3-T15 (M3 review, M2). One command can produce two events (the winning reveal opens cells and then wins;
// a chord opens cells and then hits a mine). Both reach `announce` in the same tick, and a status region that
// keeps only the last one drops the first. Messages of one tick are spoken together, in order, as one message.
describe('messages sent in the same tick', () => {
  const show = (strict = false): void => {
    const tree = (
      <AnnouncerProvider>
        <Probe />
      </AnnouncerProvider>
    );
    render(strict ? <StrictMode>{tree}</StrictMode> : tree);
  };

  it('are all spoken, in the order they were sent, as one message', () => {
    show();
    act(() => {
      announce('Opened 14 cells.');
      announce('You cleared the board in 12.3 seconds.');
    });
    expect(region().textContent).toBe('Opened 14 cells. You cleared the board in 12.3 seconds.');
    expect(region().childElementCount).toBe(1);
  });

  it('keep the order for three or more messages', () => {
    show();
    act(() => {
      announce('one');
      announce('two');
      announce('three');
    });
    expect(region().textContent).toBe('one two three');
  });

  it('are not carried into the next tick: the next message starts afresh', () => {
    show();
    act(() => {
      announce('one');
      announce('two');
    });
    act(() => announce('three'));
    expect(region().textContent).toBe('three');
  });

  it('do not repeat a message that is sent twice in a row in the same tick', () => {
    // StrictMode runs the effect that announces a new game twice, in one tick.
    show();
    act(() => {
      announce('New game: Beginner, 9 by 9, 10 mines.');
      announce('New game: Beginner, 9 by 9, 10 mines.');
    });
    expect(region().textContent).toBe('New game: Beginner, 9 by 9, 10 mines.');
  });

  it('still speak a message again when it comes in a later tick', () => {
    show();
    act(() => announce('Opened 4 cells.'));
    const first = region().firstElementChild;
    act(() => announce('Opened 4 cells.'));
    expect(region().firstElementChild).not.toBe(first);
    expect(region().textContent).toBe('Opened 4 cells.');
  });

  it('repeat a message that is not the one just before it', () => {
    show();
    act(() => {
      announce('a');
      announce('b');
      announce('a');
    });
    expect(region().textContent).toBe('a b a');
  });

  it('work the same under StrictMode', () => {
    show(true);
    act(() => {
      announce('Opened 2 cells.');
      announce('You hit a mine. Game over.');
    });
    expect(region().textContent).toBe('Opened 2 cells. You hit a mine. Game over.');
  });
});

describe('useAnnounce outside a provider', () => {
  it('does nothing and does not throw', () => {
    render(<Probe />);
    expect(() => announce('nobody listens')).not.toThrow();
  });
});
