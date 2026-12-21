import { PRESETS } from '@minesweeper/engine';
import { expect, test } from '@playwright/test';
import { summarize } from './support/percentile.js';
import { RawClient } from './support/rawClient.js';
import { RACE_SEED } from './support/seed.js';
import { planWin } from './support/winningPlan.js';

// M5-T08 (CI fix). How fast the server answers, measured with no browser in the way: two plain WebSocket
// clients play the expert race of `race.spec.ts` and each command is timed from the send to the `delta` that
// acknowledges it. This is the figure that the 50 ms sanity bound is about. The same bound on the number that
// the browser reports (`race.spec.ts`, @latency) failed on a loaded CI runner at 55 ms, because that figure
// also contains everything the runner's browser does between the frame and the page: it is reported there and
// only guarded loosely. Tagged @latency so that it runs in the quiet project, alone and last.

const SERVER_URL = 'ws://127.0.0.1:3000/ws';
/** Loopback, the real server, no rendering: milliseconds. The production target is 150 ms in one region. */
const P95_BUDGET_MS = 50;
const PROTOCOL = 1; // PROTOCOL_VERSION; a drift is answered by an `error` frame and fails this spec loudly

test('the server answers every command of an expert race within 50 ms at the 95th percentile, with no browser @latency', async () => {
  const plan = planWin(PRESETS.expert, RACE_SEED);
  const a = await RawClient.connect(SERVER_URL);
  const b = await RawClient.connect(SERVER_URL);
  try {
    a.send({ type: 'hello', protocol: PROTOCOL });
    await a.next('welcome');
    a.send({ type: 'create', modeId: 'race', preset: 'expert' });
    const code = (await a.next('lobby'))['code'];
    expect(code).toEqual(expect.any(String));

    b.send({ type: 'hello', protocol: PROTOCOL });
    await b.next('welcome');
    b.send({ type: 'join', code });
    await b.next('lobby');

    a.send({ type: 'ready' });
    b.send({ type: 'ready' });
    await a.next('started');
    await b.next('started');

    // One command at a time, so that each sample is one round trip and not a queue.
    const samples: number[] = [];
    for (const [i, index] of plan.clicks.entries()) {
      const seq = i + 1;
      const sentAt = performance.now();
      a.send({ type: 'cmd', seq, action: { type: 'reveal', index } });
      await a.next('delta', (message) => message['ackSeq'] === seq);
      samples.push(performance.now() - sentAt);
    }

    // The last click cleared the board: the first player (index 0) won, and both players are told.
    const result = await a.next('result');
    expect((result['outcome'] as { winnerIndex: number | null }).winnerIndex).toBe(0);
    await b.next('result');

    const summary = summarize(samples);
    expect(summary).toBeDefined();
    if (summary === undefined) return;
    const line =
      `median ${summary.p50.toFixed(1)} ms, 95th percentile ${summary.p95.toFixed(1)} ms, ` +
      `slowest ${summary.max.toFixed(1)} ms, over ${String(summary.count)} commands`;
    test.info().annotations.push({ type: 'server round trip', description: line });
    console.log(`[latency] localhost, server only, expert board: ${line}`);
    expect(summary.count).toBe(plan.clicks.length);
    expect(summary.p95).toBeLessThan(P95_BUDGET_MS);
  } finally {
    a.close();
    b.close();
  }
});
