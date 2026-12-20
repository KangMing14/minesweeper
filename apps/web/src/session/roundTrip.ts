// M5-T08. The arithmetic behind the latency figures of a networked game. Pure: a list of milliseconds in, three
// numbers out. The samples themselves are taken by `RemoteSession`, which owns the clock.

/** What is known about how long the server took to answer a player's commands. */
export interface RoundTripSummary {
  /** How many commands were measured. */
  readonly count: number;
  /** The median, by the nearest-rank rule, in milliseconds. */
  readonly p50Ms: number;
  /** The 95th percentile, by the nearest-rank rule, in milliseconds. */
  readonly p95Ms: number;
  /** The slowest answer, in milliseconds. */
  readonly maxMs: number;
}

/**
 * Summarizes round-trip times.
 *
 * @remarks Percentiles use the nearest-rank rule: the value at rank `ceil(p / 100 * n)` of the sorted list, so
 * every figure is a time that was really measured and none is interpolated. A value that is not finite is
 * left out and a negative one (a clock that stepped back) counts as 0.
 *
 * @param samplesMs - Round-trip times in milliseconds, in any order. The list is not changed.
 * @returns The summary, or `undefined` when there is no usable sample.
 * @example
 * ```ts
 * summarizeRoundTrips([4, 1, 3, 2]); // { count: 4, p50Ms: 2, p95Ms: 4, maxMs: 4 }
 * ```
 */
export function summarizeRoundTrips(samplesMs: readonly number[]): RoundTripSummary | undefined {
  const sorted = samplesMs.filter(Number.isFinite).map((ms) => Math.max(0, ms));
  if (sorted.length === 0) return undefined;
  sorted.sort((a, b) => a - b);
  const at = (percent: number): number => {
    const rank = Math.max(1, Math.ceil((percent / 100) * sorted.length));
    return sorted[rank - 1] as number;
  };
  return {
    count: sorted.length,
    p50Ms: at(50),
    p95Ms: at(95),
    maxMs: sorted[sorted.length - 1] as number,
  };
}
