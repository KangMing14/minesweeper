// M5-T08 (CI fix). The latency specs' arithmetic: nearest-rank percentiles of real samples, the rule of
// `summarizeRoundTrips` in `apps/web/src/session/roundTrip.ts`. Repeated here because the e2e code is not part
// of the app and imports none of it.

/** Milliseconds, three figures and the count. */
export interface Summary {
  readonly count: number;
  readonly p50: number;
  readonly p95: number;
  readonly max: number;
}

/**
 * Summarizes samples with the nearest-rank rule: the value at rank `ceil(p / 100 * n)` of the sorted list.
 *
 * @param samples - Milliseconds, in any order. Not changed.
 * @returns The summary, or `undefined` for no samples.
 */
export function summarize(samples: readonly number[]): Summary | undefined {
  if (samples.length === 0) return undefined;
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (percent: number): number =>
    sorted[Math.max(1, Math.ceil((percent / 100) * sorted.length)) - 1] as number;
  return {
    count: sorted.length,
    p50: at(50),
    p95: at(95),
    max: sorted[sorted.length - 1] as number,
  };
}
