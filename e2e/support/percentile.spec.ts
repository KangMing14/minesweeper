import { expect, test } from '@playwright/test';
import { summarize } from './percentile.js';

// M5-T08 (CI fix). No browser in this file. The nearest-rank arithmetic of the latency specs, the same rule as
// `summarizeRoundTrips` in `apps/web` (the e2e code does not import the app).

test.describe('summarize', () => {
  test('has nothing to say about no samples', () => {
    expect(summarize([])).toBeUndefined();
  });

  test('uses the nearest-rank rule: 1 to 100 gives 50, 95 and 100', () => {
    const samples = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(summarize(samples)).toEqual({ count: 100, p50: 50, p95: 95, max: 100 });
  });

  test('rounds the rank up and does not depend on the order of the input', () => {
    expect(summarize([4, 1, 3, 2])).toEqual({ count: 4, p50: 2, p95: 4, max: 4 });
  });

  test('does not change its input', () => {
    const samples = [9, 1, 5];
    summarize(samples);
    expect(samples).toEqual([9, 1, 5]);
  });
});
