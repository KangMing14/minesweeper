import { describe, expect, it } from 'vitest';
import { SystemClock, systemTimers } from './clock.js';

describe('SystemClock', () => {
  it('reads a number that never goes back', () => {
    const clock = new SystemClock();
    const a = clock.nowMs();
    const b = clock.nowMs();
    expect(Number.isFinite(a)).toBe(true);
    expect(b).toBeGreaterThanOrEqual(a);
  });
});

describe('systemTimers', () => {
  it('runs a callback after the delay', async () => {
    await new Promise<void>((resolve) => {
      systemTimers.set(resolve, 5);
    });
  });

  it('does not run a callback that was cleared', async () => {
    let ran = false;
    const handle = systemTimers.set(() => {
      ran = true;
    }, 5);
    systemTimers.clear(handle);
    await new Promise<void>((resolve) => setTimeout(resolve, 30));
    expect(ran).toBe(false);
  });

  it('does not keep the process alive', () => {
    const handle = systemTimers.set(() => undefined, 60_000) as { hasRef(): boolean };
    expect(handle.hasRef()).toBe(false);
    systemTimers.clear(handle);
  });
});
