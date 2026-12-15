// The server's two sources of time, behind interfaces so that tests move time by hand (M5-T04). The engine
// never reads a clock (ADR-002); the match reads this one and passes the difference to the engine as `t`.

/** Where the server reads the time. Milliseconds on a clock that never goes back; its zero means nothing. */
export interface ServerClock {
  /** The current time in milliseconds. */
  nowMs(): number;
}

/**
 * The real clock: `performance.now()`, which is monotonic, so a change of the system time cannot make a
 * race clock jump. Its origin is the start of the process, so clients learn the offset from `welcome`.
 *
 * @example
 * ```ts
 * const clock = new SystemClock();
 * clock.nowMs() <= clock.nowMs(); // true
 * ```
 */
export class SystemClock implements ServerClock {
  /** The milliseconds since the process started, with a fraction. */
  nowMs(): number {
    return performance.now();
  }
}

/** What `Timers.set` gives back. Opaque: only the `Timers` that made it can clear it. */
export type TimerHandle = unknown;

/** One-shot timers behind an interface, so that a test can count the timers that are left running. */
export interface Timers {
  /** Runs `callback` once after `delayMs` milliseconds and returns a handle for `clear`. */
  set(callback: () => void, delayMs: number): TimerHandle;
  /** Cancels a timer that has not run yet. A handle that already ran or was cleared is ignored. */
  clear(handle: TimerHandle): void;
}

/**
 * The real timers. A timer is `unref`ed, so one that is still waiting never keeps the process alive (the
 * server's own shutdown decides when it ends, not a forgotten countdown).
 */
export const systemTimers: Timers = {
  set(callback, delayMs) {
    const handle = setTimeout(callback, delayMs);
    handle.unref();
    return handle;
  },
  clear(handle) {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};
