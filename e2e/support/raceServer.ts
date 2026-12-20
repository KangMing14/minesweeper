import { SystemClock, systemTimers } from '../../apps/server/dist/match/clock.js';
import { createApp } from '../../apps/server/dist/app.js';
import { loadConfig } from '../../apps/server/dist/config.js';
import { createConnectionHandler } from '../../apps/server/dist/match/connection-handler.js';
import { MatchManager } from '../../apps/server/dist/match/match-manager.js';
import { createScriptedRng } from './scriptedRng.ts';

// M5-T08. The game server of the browser tests: the real application (`createApp`, `MatchManager` and the
// connection handler of `apps/server`, as `main.ts` builds them), with one difference, the random source. The
// seed of every match is `RACE_SEED` and the join codes count up, so the specs know every board while the
// product keeps drawing its seeds from `crypto.randomInt` and gives no client a way to choose one (D-14,
// and ranked play later). It is run by `playwright.config.ts` with `node e2e/support/raceServer.ts`, after
// `pnpm build`; it imports the compiled server, so it tests what ships. The countdown is one second, not
// three, to keep the specs short. Nothing here is used by the product.

const seedText = process.env['RACE_SEED'];
if (seedText === undefined) throw new Error('RACE_SEED is not set: playwright.config.ts sets it.');

const config = loadConfig(process.env);
const clock = new SystemClock();
const manager = new MatchManager({
  clock,
  timers: systemTimers,
  rng: createScriptedRng(Number(seedText)),
  countdownMs: 1000,
});
const app = createApp({ config, onConnection: createConnectionHandler({ manager, clock }) });

await app.listen();

const stop = (): void => {
  void app.close().then(() => {
    manager.dispose();
  });
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
