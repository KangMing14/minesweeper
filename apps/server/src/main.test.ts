import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import type { ServerApp } from './app.js';
import { describeListenError, main, runIfEntry, type ProcessLike } from './main.js';
import { pathToFileURL } from 'node:url';
import { vi } from 'vitest';

type Signal = 'SIGINT' | 'SIGTERM';

/** A stand-in for `process` that records what `main` does to it. */
class FakeProcess implements ProcessLike {
  readonly stderrText: string[] = [];
  readonly exits: number[] = [];
  readonly listeners = new Map<Signal, () => void>();
  exitCode: number | string | null | undefined = undefined;
  readonly stderr = {
    write: (text: string): boolean => {
      this.stderrText.push(text);
      return true;
    },
  };
  constructor(readonly env: Record<string, string | undefined>) {}
  on(signal: Signal, listener: () => void): this {
    this.listeners.set(signal, listener);
    return this;
  }
  exit(code: number): void {
    this.exits.push(code);
  }
  emit(signal: Signal): void {
    this.listeners.get(signal)?.();
  }
  get stderrAll(): string {
    return this.stderrText.join('');
  }
}

const apps: ServerApp[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

/** Runs `main` and remembers the app so the test run cleans it up. */
async function run(
  env: Record<string, string | undefined>,
  logLines: string[] = [],
): Promise<{ proc: FakeProcess; app: ServerApp | undefined }> {
  const proc = new FakeProcess({ PORT: '0', LOG_LEVEL: 'info', ...env });
  const app = await main(proc, { logStream: { write: (line) => void logLines.push(line) } });
  if (app !== undefined) apps.push(app);
  return { proc, app };
}

describe('main: start-up', () => {
  it('fails fast on an invalid configuration: a readable message, exit code 1, nothing started', async () => {
    const { proc, app } = await run({ PORT: 'abc', LOG_LEVEL: 'loud' });
    expect(app).toBeUndefined();
    expect(proc.exitCode).toBe(1);
    expect(proc.stderrAll).toContain('Invalid server configuration:');
    expect(proc.stderrAll).toContain('PORT: ');
    expect(proc.stderrAll).toContain('LOG_LEVEL: ');
    expect(proc.stderrAll.endsWith('\n')).toBe(true);
    expect(proc.listeners.size).toBe(0);
  });

  it('starts, listens and installs handlers for SIGINT and SIGTERM', async () => {
    const { proc, app } = await run({});
    expect(app).toBeDefined();
    expect(proc.exitCode).toBeUndefined();
    expect([...proc.listeners.keys()].sort()).toEqual(['SIGINT', 'SIGTERM']);
  });

  it('says plainly that the port is taken, and exits with 1', async () => {
    const first = await run({});
    const address = first.app?.fastify.server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    const second = await run({ PORT: String(port) });
    expect(second.app).toBeUndefined();
    expect(second.proc.exitCode).toBe(1);
    expect(second.proc.stderrAll).toContain(`127.0.0.1:${port}`);
    expect(second.proc.stderrAll).toContain('already in use');
  });

  it('warns in the log when it listens on every interface', async () => {
    const lines: string[] = [];
    await run({ HOST: '0.0.0.0' }, lines);
    const warning = lines
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .find((record) => record.level === 40);
    expect(String(warning?.msg)).toContain('every network interface');
    expect(String(warning?.msg)).toContain('ALLOWED_ORIGINS');
  });

  it('does not warn on the default loopback interface', async () => {
    const lines: string[] = [];
    await run({}, lines);
    const warnings = lines
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .filter((record) => record.level === 40);
    expect(warnings).toEqual([]);
  });
});

describe('main: signals', () => {
  it('shuts down gracefully on SIGTERM: clients get 1001, and the exit code stays 0', async () => {
    const { proc, app } = await run({});
    const address = app?.fastify.server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    const client = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    await new Promise<void>((resolve) => client.once('open', () => resolve()));
    const closed = new Promise<number>((resolve) => client.once('close', (code) => resolve(code)));
    proc.emit('SIGTERM');
    expect(await closed).toBe(1001);
    expect(proc.exits).toEqual([]);
    expect(proc.exitCode).toBeUndefined();
  });

  it('handles SIGINT the same way', async () => {
    const { proc, app } = await run({});
    proc.emit('SIGINT');
    await app?.close();
    expect(app?.connectionCount).toBe(0);
    expect(proc.exits).toEqual([]);
  });

  it('forces the exit when a second signal arrives while it is still shutting down', async () => {
    const { proc } = await run({});
    proc.emit('SIGTERM');
    expect(proc.exits).toEqual([]);
    proc.emit('SIGINT');
    expect(proc.exits).toEqual([1]);
  });
});

describe('main: errors that are not a bad configuration', () => {
  it('lets an unexpected error out instead of hiding it', async () => {
    const env = new Proxy(
      {},
      {
        get(): never {
          throw new TypeError('the environment broke');
        },
      },
    );
    const proc = new FakeProcess({});
    const broken = Object.assign(proc, { env });
    await expect(main(broken)).rejects.toThrow('the environment broke');
  });

  it('reports a shutdown that fails, and sets the exit code', async () => {
    const { proc, app } = await run({});
    if (app === undefined) throw new Error('the app did not start');
    const close = app.close.bind(app);
    vi.spyOn(app, 'close').mockRejectedValueOnce(new Error('could not close'));
    proc.emit('SIGTERM');
    await vi.waitFor(() => expect(proc.stderrAll).toContain('Shutdown failed: could not close'));
    expect(proc.exitCode).toBe(1);
    await close();
  });

  it('reports a shutdown that fails with something that is not an Error', async () => {
    const { proc, app } = await run({});
    if (app === undefined) throw new Error('the app did not start');
    const close = app.close.bind(app);
    vi.spyOn(app, 'close').mockRejectedValueOnce('plain text');
    proc.emit('SIGINT');
    await vi.waitFor(() => expect(proc.stderrAll).toContain('Shutdown failed: plain text'));
    await close();
  });
});

describe('describeListenError', () => {
  const config = { port: 80, host: '127.0.0.1', allowedOrigins: [], logLevel: 'info' } as const;

  it('explains a port in use, a refused permission and an address this machine does not have', () => {
    expect(describeListenError({ code: 'EADDRINUSE' }, config)).toContain('already in use');
    expect(describeListenError({ code: 'EACCES' }, config)).toContain('permission denied');
    expect(describeListenError({ code: 'EADDRNOTAVAIL' }, config)).toContain('Check HOST');
  });

  it('names the address in every message', () => {
    for (const code of ['EADDRINUSE', 'EACCES', 'EADDRNOTAVAIL', 'EOTHER']) {
      expect(describeListenError({ code }, config)).toContain('127.0.0.1:80');
    }
  });

  it('falls back to the text of the error, or of whatever was thrown', () => {
    expect(describeListenError(new Error('odd failure'), config)).toContain('odd failure');
    expect(describeListenError('just text', config)).toContain('just text');
    expect(describeListenError(null, config)).toContain('null');
  });
});

describe('runIfEntry', () => {
  const entry = '/tmp/some/dist/main.js';
  const url = pathToFileURL(entry).href;

  it('does nothing when the module is only imported', () => {
    const proc = new FakeProcess({});
    const runner = vi.fn(() => Promise.resolve(undefined));
    expect(runIfEntry(proc, '/tmp/other.js', url, runner)).toBeUndefined();
    expect(runIfEntry(proc, undefined, url, runner)).toBeUndefined();
    expect(runner).not.toHaveBeenCalled();
  });

  it('runs main when the module is the program that node was started with', async () => {
    const proc = new FakeProcess({});
    const runner = vi.fn(() => Promise.resolve(undefined));
    await runIfEntry(proc, entry, url, runner);
    expect(runner).toHaveBeenCalledWith(proc);
    expect(proc.exitCode).toBeUndefined();
  });

  it('prints an unexpected failure with its stack and sets the exit code', async () => {
    const proc = new FakeProcess({});
    await runIfEntry(proc, entry, url, () => Promise.reject(new Error('unexpected')));
    expect(proc.stderrAll).toContain('unexpected');
    expect(proc.exitCode).toBe(1);
  });

  it('prints a failure that is not an Error', async () => {
    const proc = new FakeProcess({});
    await runIfEntry(proc, entry, url, () => Promise.reject('plain'));
    expect(proc.stderrAll).toContain('plain');
  });
});
