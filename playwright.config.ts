import { defineConfig, devices } from '@playwright/test';
import { RACE_SEED } from './e2e/support/seed.js';

// M3-T08. End-to-end tests in Chromium against the production build of the client (`vite preview`), not the
// dev server: the build is what ships. `pnpm test:e2e` builds first, so a stale `dist/` cannot be tested.
// The Chromium comes from `pnpm exec playwright install chromium`; `@playwright/test` must equal `playwright`.

const PORT = 4173;
const ORIGIN = `http://127.0.0.1:${PORT}`;

// M5-T08. The game server of the race specs. The page asks for `ws://<its own host>:3000/ws`, so the port is
// fixed. It listens on loopback only and accepts the page above (the server's default list has it too).
const SERVER_PORT = 3000;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: process.env['CI'] !== undefined,
  // No retries: a test that passes only on the second try is a flaky test, and CI should say so.
  retries: 0,
  reporter: process.env['CI'] === undefined ? 'list' : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: ORIGIN,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, grepInvert: /@latency/ },
    {
      // M5-T08. The latency spec measures round trips, so it runs alone, after every other spec has finished,
      // and not beside them on a loaded machine. (`--no-deps` runs it without the others.)
      name: 'latency',
      use: { ...devices['Desktop Chrome'] },
      grep: /@latency/,
      dependencies: ['chromium'],
    },
  ],
  // Started in order, each when the one before answers: the server first, so that its build is finished
  // before the client build runs `tsc -b` on the same packages.
  webServer: [
    {
      // The compiled `apps/server` with a scripted random source (`e2e/support/raceServer.ts`): the seed of
      // every match is RACE_SEED. Never reused: a real server that a developer left on port 3000 would draw
      // random boards and the race specs would fail in a confusing way, so Playwright refuses to start instead.
      command: 'pnpm build && node e2e/support/raceServer.ts',
      url: `http://127.0.0.1:${SERVER_PORT}/health`,
      reuseExistingServer: false,
      timeout: 180_000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
      env: {
        RACE_SEED: String(RACE_SEED),
        HOST: '127.0.0.1',
        PORT: String(SERVER_PORT),
        ALLOWED_ORIGINS: ORIGIN,
        LOG_LEVEL: 'warn',
      },
    },
    {
      command: `pnpm --filter @minesweeper/web build && pnpm --filter @minesweeper/web preview --host 127.0.0.1 --port ${PORT} --strictPort`,
      url: ORIGIN,
      reuseExistingServer: process.env['CI'] === undefined,
      timeout: 180_000,
    },
  ],
});
