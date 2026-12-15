import type { MatchContext } from './match-state.js';
import { BaseState } from './match-state.js';
import { PlayingState } from './playing-state.js';
import type { TimerHandle } from '../clock.js';

/**
 * Both players are ready and the start signal is a fixed time ahead. One timer ends it. Nothing is accepted
 * here: no command, no join, no second "ready". The seed is not used until play begins.
 */
export class CountdownState extends BaseState {
  readonly name = 'countdown' as const;

  #timer: TimerHandle | undefined;

  /** Makes the countdown state for a match. */
  constructor(ctx: MatchContext) {
    super(ctx);
  }

  override enter(): void {
    const { clock, timers, countdownMs, data } = this.ctx;
    const startsAt = clock.nowMs() + countdownMs;
    data.startsAtServerMs = startsAt;
    this.#timer = timers.set(() => {
      this.#timer = undefined;
      // The clock of the race counts from the planned start signal and not from when this timer happened to
      // run, so a late or early timer moves nobody's `t`.
      this.ctx.transition(new PlayingState(this.ctx, startsAt));
    }, countdownMs);
    this.ctx.emit({ type: 'countdown', startsAtServerMs: startsAt });
  }

  override exit(): void {
    if (this.#timer !== undefined) this.ctx.timers.clear(this.#timer);
    this.#timer = undefined;
  }
}
