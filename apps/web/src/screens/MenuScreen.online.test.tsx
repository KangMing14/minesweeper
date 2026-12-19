import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MenuScreen } from './MenuScreen.js';

// M5-T07. The menu offers an online race only when the app gives it a way to open one, so a menu without the
// prop is the menu of M3 and M4 and its tests stand.

describe('MenuScreen online section', () => {
  it('is absent without the prop', () => {
    render(<MenuScreen onStart={() => {}} />);
    expect(screen.queryByRole('button', { name: /online/i })).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  it('offers one button, with a sentence that says what it is, and calls the handler', () => {
    const onOnline = vi.fn();
    render(<MenuScreen onStart={() => {}} onOnline={onOnline} />);
    expect(screen.getByRole('heading', { name: 'Race another player' })).toBeTruthy();
    const button = screen.getByRole('button', { name: 'Race online' });
    fireEvent.click(button);
    expect(onOnline).toHaveBeenCalledTimes(1);
  });

  it('does not change the solo buttons', () => {
    render(<MenuScreen onStart={() => {}} onOnline={() => {}} />);
    expect(screen.getByRole('button', { name: /^Beginner/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Intermediate/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Expert/ })).toBeTruthy();
  });
});
