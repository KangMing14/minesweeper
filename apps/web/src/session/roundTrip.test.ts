import { describe, expect, it } from 'vitest';
import { summarizeRoundTrips } from './roundTrip.js';

// M5-T08. The percentile arithmetic behind the latency numbers: pure, so it is tested with plain lists.

describe('summarizeRoundTrips', () => {
  it('has nothing to say about no samples', () => {
    expect(summarizeRoundTrips([])).toBeUndefined();
  });

  it('gives one sample as every figure', () => {
    expect(summarizeRoundTrips([7])).toEqual({ count: 1, p50Ms: 7, p95Ms: 7, maxMs: 7 });
  });

  it('uses the nearest-rank percentile: 1 to 100 gives 50, 95 and 100', () => {
    const samples = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(summarizeRoundTrips(samples)).toEqual({ count: 100, p50Ms: 50, p95Ms: 95, maxMs: 100 });
  });

  it('rounds the rank up: four samples give the 2nd for the median and the 4th for p95', () => {
    expect(summarizeRoundTrips([4, 1, 3, 2])).toEqual({ count: 4, p50Ms: 2, p95Ms: 4, maxMs: 4 });
  });

  it('does not depend on the order of the input and does not change it', () => {
    const samples = [9, 1, 5];
    const copy = [...samples];
    expect(summarizeRoundTrips(samples)).toEqual(summarizeRoundTrips([1, 5, 9]));
    expect(samples).toEqual(copy);
  });

  it('leaves out values that are not numbers of milliseconds and counts a negative one as 0', () => {
    expect(summarizeRoundTrips([Number.NaN, Number.POSITIVE_INFINITY])).toBeUndefined();
    expect(summarizeRoundTrips([Number.NaN, -3, 10])).toEqual({
      count: 2,
      p50Ms: 0,
      p95Ms: 10,
      maxMs: 10,
    });
  });
});
