import { pathToFileURL } from 'node:url';
import { createApp, type AppOptions, type ServerApp } from './app.js';
import { SystemClock, systemTimers } from './match/clock.js';
import { createConnectionHandler } from './match/connection-handler.js';
import { MatchManager } from './match/match-manager.js';
import { systemRng } from './match/system-rng.js';
import { ConfigError, isWildcardHost, loadConfig, type ServerConfig } from './config.js';

/** The parts of `process` that `main` uses, so a test can give it a stand-in. */
export interface ProcessLike {
  /** The environment variables. */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Where start-up errors are printed, before the logger exists. */
  readonly stderr: { write(text: string): unknown };
  /** The exit code the process ends with once the event loop is empty. */
  exitCode: number | string | null | undefined;
  /** Registers a handler for a termination signal. */
  on(signal: 'SIGINT' | 'SIGTERM', listener: () => void): unknown;
  /** Ends the process at once. Used only when a second signal asks for it. */
  exit(code: number): unknown;
}

/**
 * Turns an error from `listen` into a sentence that says what to do.
 *
 * @param error - Whatever `ServerApp.listen` rejected with.
 * @param config - The configuration that was being bound; its host and port are named in the message.
 * @returns One line, without a trailing newline.
 */
export function describeListenError(error: unknown, config: ServerConfig): string {
  const address = `${config.host}:${config.port}`;
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'EADDRINUSE') {
    return `Cannot listen on ${address}: the port is already in use. Stop the other program or set PORT.`;
  }
  if (code === 'EACCES') {
    return `Cannot listen on ${address}: permission denied. Use a port above 1024 or run with the needed rights.`;
  }
  if (code === 'EADDRNOTAVAIL') {
    return `Cannot listen on ${address}: this machine has no such address. Check HOST.`;
  }
  return `Cannot listen on ${address}: ${error instanceof Error ? error.message : String(error)}`;
}

/**
 * Starts the server for a process: reads the configuration, listens and installs the signal handlers.
 *
 * @remarks A bad configuration or an address that cannot be bound is printed as a plain message on stderr,
 * the exit code is set to 1 and nothing is left running. On SIGINT or SIGTERM the app shuts down
 * gracefully (see `ServerApp.close`) and the process ends by itself once nothing is left to do, with the
 * exit code unchanged; a second signal while that is still going on ends the process at once with code 1.
 * It does not call `exit` otherwise, so what is still open keeps the process alive and shows up.
 *
 * @param proc - The process, or a stand-in in a test.
 * @param options - Hooks for a test: where the log goes.
 * @returns The running app, or `undefined` if it did not start.
 *
 * @example
 * ```ts
 * const app = await main(process);
 * ```
 */
export async function main(
  proc: ProcessLike,
  options: Pick<AppOptions, 'logStream'> = {},
): Promise<ServerApp | undefined> {
  let config: ServerConfig;
  try {
    config = loadConfig(proc.env);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    proc.stderr.write(`${error.message}\n`);
    proc.exitCode = 1;
    return undefined;
  }

  const clock = new SystemClock();
  const manager = new MatchManager({ clock, timers: systemTimers, rng: systemRng });
  const app = createApp({
    config,
    onConnection: createConnectionHandler({ manager, clock }),
    ...options,
  });
  try {
    await app.listen();
  } catch (error) {
    proc.stderr.write(`${describeListenError(error, config)}\n`);
    proc.exitCode = 1;
    await app.close();
    manager.dispose();
    return undefined;
  }
  if (isWildcardHost(config.host)) {
    app.fastify.log.warn(
      `listening on every network interface (${config.host}): other devices can connect; ALLOWED_ORIGINS decides which web pages may use /ws`,
    );
  }

  let stopping = false;
  const stop = (): void => {
    if (stopping) {
      proc.exit(1);
      return;
    }
    stopping = true;
    app
      .close()
      .then(() => {
        manager.dispose();
      })
      .catch((error: unknown) => {
        proc.stderr.write(
          `Shutdown failed: ${error instanceof Error ? error.message : String(error)}\n`,
        );
        proc.exitCode = 1;
      });
  };
  proc.on('SIGINT', stop);
  proc.on('SIGTERM', stop);
  return app;
}

/**
 * Runs `main` if this module is the program that node was started with (`node dist/main.js`), and does
 * nothing when a test or another module only imports it.
 *
 * @param proc - The process.
 * @param entryPath - The path of the program, `process.argv[1]`.
 * @param moduleUrl - The URL of this module, `import.meta.url`.
 * @param run - What to run; `main` unless a test gives another.
 * @returns A promise that settles when `run` has, or `undefined` if this module is not the program. A
 * failure of `run` is printed with its stack and sets the exit code to 1.
 */
export function runIfEntry(
  proc: ProcessLike,
  entryPath: string | undefined,
  moduleUrl: string,
  run: (proc: ProcessLike) => Promise<unknown> = main,
): Promise<void> | undefined {
  if (entryPath === undefined || moduleUrl !== pathToFileURL(entryPath).href) return undefined;
  return run(proc).then(
    () => undefined,
    (error: unknown) => {
      proc.stderr.write(
        `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
      );
      proc.exitCode = 1;
    },
  );
}

void runIfEntry(process, process.argv[1], import.meta.url);
