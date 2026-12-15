// Test kit for the match code (M5-T04): a hand-moved clock that is also the timer facility, and plans that
// are worked out by the engine's own generator, so a test knows the real board without the match telling it.
import type { CellIndex } from '@minesweeper/engine';
import { PRESETS, SeededBoardGenerator, cellCount, createGame } from '@minesweeper/engine';
import type { Prng } from '@minesweeper/engine';
import type { ServerClock, TimerHandle, Timers } from '../src/match/clock.js';

/** A clock and a timer facility in one, moved only by `advance`, so a test never waits. */
export class FakeTime implements ServerClock, Timers {
  now = 10_000;
  #next = 1;
  readonly #timers = new Map<number, { at: number; run: () => void }>();

  nowMs(): number {
    return this.now;
  }

  set(run: () => void, delayMs: number): TimerHandle {
    const id = this.#next++;
    this.#timers.set(id, { at: this.now + delayMs, run });
    return id;
  }

  clear(handle: TimerHandle): void {
    this.#timers.delete(handle as number);
  }

  /** How many timers are waiting. The "no timer left behind" checks read this. */
  get liveTimers(): number {
    return this.#timers.size;
  }

  /** Moves the clock forward and runs every timer that falls due, in order, with the clock at its time. */
  advance(ms: number): void {
    const target = this.now + ms;
    for (;;) {
      let nextId: number | undefined;
      let nextAt = Infinity;
      for (const [id, timer] of this.#timers) {
        if (timer.at <= target && timer.at < nextAt) {
          nextId = id;
          nextAt = timer.at;
        }
      }
      if (nextId === undefined) break;
      const timer = this.#timers.get(nextId);
      this.#timers.delete(nextId);
      this.now = Math.max(this.now, nextAt);
      timer?.run();
    }
    this.now = target;
  }
}

/** A generator of numbers that plays back a script, repeating its last value. */
export function scriptedPrng(values: readonly number[]): Prng {
  let i = 0;
  const next = (): number => values[Math.min(i++, values.length - 1)] ?? 0;
  return {
    nextUint32: () => next(),
    nextInt: (max: number) => next() % max,
  };
}

/** The id of one of the engine's presets. */
export type PresetId = keyof typeof PRESETS;

/** Every mine of the board that `(preset, seed)` makes, ascending. */
export function minesOf(preset: PresetId, seed: number): CellIndex[] {
  const { board } = new SeededBoardGenerator().generate(PRESETS[preset], seed);
  const mines: CellIndex[] = [];
  for (let i = 0; i < cellCount(PRESETS[preset]); i++) if (board.isMine(i)) mines.push(i);
  return mines;
}

/** The reveals that win the board, in order: every safe cell that is still hidden when its turn comes. */
export function planWin(preset: PresetId, seed: number): CellIndex[] {
  const config = PRESETS[preset];
  const game = createGame(config, seed);
  const mines = new Set(minesOf(preset, seed));
  const plan: CellIndex[] = [];
  for (let i = 0; i < cellCount(config); i++) {
    if (mines.has(i) || game.view().cells[i]?.state !== 'hidden') continue;
    plan.push(i);
    game.apply({ type: 'reveal', index: i, t: 0 });
  }
  if (game.view().status !== 'won') throw new Error('planWin: the plan does not win the board');
  return plan;
}

/** The cells that the free opening has revealed (what a player has before any command). */
export function openingCount(preset: PresetId, seed: number): number {
  return createGame(PRESETS[preset], seed).view().revealedCount;
}
