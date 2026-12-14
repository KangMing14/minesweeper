import { isIP } from 'node:net';
import { z } from 'zod';
import { normalizeOrigin } from './net/origin.js';

/** The logging levels of pino, from the quietest message to the loudest, plus `silent`. */
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** One of the logging levels in `LOG_LEVELS`. */
export type LogLevel = (typeof LOG_LEVELS)[number];

/** The settings of the server process, read once at start-up from the environment. */
export interface ServerConfig {
  /** The TCP port to listen on. 0 lets the operating system choose a free one. */
  readonly port: number;
  /** The interface to bind to. The default is the loopback interface, so nothing else can connect. */
  readonly host: string;
  /** The origins that may open a WebSocket, as `normalizeOrigin` writes them. */
  readonly allowedOrigins: readonly string[];
  /** The least important message that is logged. */
  readonly logLevel: LogLevel;
}

/**
 * The origins allowed when `ALLOWED_ORIGINS` is not set: the Vite dev server (5173) and `vite preview` (4173,
 * the port of the end-to-end tests), under both names of the loopback interface.
 */
export const DEFAULT_ALLOWED_ORIGINS: readonly string[] = Object.freeze([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
]);

const DEFAULTS = {
  PORT: '3000',
  HOST: '127.0.0.1',
  ALLOWED_ORIGINS: DEFAULT_ALLOWED_ORIGINS.join(','),
  LOG_LEVEL: 'info',
} as const;

const PORT_MESSAGE = 'must be a whole number from 0 to 65535 (0 lets the operating system choose)';
const HOST_MESSAGE =
  'must be a host name or an IP address, such as 127.0.0.1 (this machine only) or 0.0.0.0 (every interface)';
const ORIGIN_MESSAGE =
  'must be an origin such as http://localhost:5173: http or https, a host and an optional port, with no path and no *';
const LOG_LEVEL_MESSAGE = `must be one of ${LOG_LEVELS.join(', ')}`;

// A host name is dot-separated labels of letters, digits and inner hyphens; no underscore, port or scheme.
const HOST_NAME =
  /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i;

const EnvSchema = z.object({
  PORT: z
    .string()
    .regex(/^\d{1,5}$/, PORT_MESSAGE)
    .transform(Number)
    .pipe(z.number().max(65535, PORT_MESSAGE)),
  HOST: z.string().refine((value) => isIP(value) !== 0 || HOST_NAME.test(value), HOST_MESSAGE),
  ALLOWED_ORIGINS: z
    .string()
    .transform((value) =>
      value
        .split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry !== ''),
    )
    .pipe(
      z
        .array(z.string().refine((entry) => normalizeOrigin(entry) !== undefined, ORIGIN_MESSAGE))
        .min(1, 'must list at least one origin'),
    )
    // `normalizeOrigin` cannot fail here: the refinement above has already checked every entry.
    .transform((list) => [...new Set(list.map((entry) => normalizeOrigin(entry) ?? entry))]),
  LOG_LEVEL: z.enum(LOG_LEVELS, { error: LOG_LEVEL_MESSAGE }),
});

/**
 * Thrown by `loadConfig` when the environment holds a value the server cannot use. The message is meant to
 * be printed as it is: it names every problem and what would be accepted.
 */
export class ConfigError extends Error {
  /** One line per problem, each starting with the name of the variable. */
  readonly problems: readonly string[];

  /**
   * Creates the error for a list of problems.
   *
   * @param problems - One line per problem, each starting with the name of the variable.
   */
  constructor(problems: readonly string[]) {
    super(
      ['Invalid server configuration:', ...problems.map((problem) => `  ${problem}`)].join('\n'),
    );
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

/** Gives the trimmed value of an environment variable, or the default when it is unset or blank. */
function valueOrDefault(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === '' ? fallback : trimmed;
}

/**
 * Reads the server's settings from environment variables.
 *
 * @remarks `PORT` (default 3000; 0 lets the system choose), `HOST` (default `127.0.0.1`; use `0.0.0.0` to
 * be reachable from another device, for a LAN test), `ALLOWED_ORIGINS` (comma-separated, default the local
 * Vite origins) and `LOG_LEVEL` (default `info`). A variable that is unset, empty or only spaces counts as
 * not set. Every problem is collected before the error is thrown, so one failed start shows all of them. The
 * message never repeats a rejected value: a later variable may hold a secret, and this function treats every
 * variable alike.
 *
 * @param env - The environment, usually `process.env`. Variables that are not listed here are ignored.
 * @returns A frozen configuration.
 * @throws ConfigError if a value is invalid.
 *
 * @example
 * ```ts
 * const config = loadConfig({ PORT: '8080', HOST: '0.0.0.0' });
 * config.port; // 8080
 * ```
 */
export function loadConfig(env: Readonly<Record<string, string | undefined>>): ServerConfig {
  const result = EnvSchema.safeParse({
    PORT: valueOrDefault(env.PORT, DEFAULTS.PORT),
    HOST: valueOrDefault(env.HOST, DEFAULTS.HOST),
    ALLOWED_ORIGINS: valueOrDefault(env.ALLOWED_ORIGINS, DEFAULTS.ALLOWED_ORIGINS),
    LOG_LEVEL: valueOrDefault(env.LOG_LEVEL, DEFAULTS.LOG_LEVEL),
  });
  if (!result.success) {
    throw new ConfigError(
      result.error.issues.map((issue) => {
        const [name, entry] = issue.path;
        const where = typeof entry === 'number' ? `entry ${entry + 1} ` : '';
        return `${String(name)}: ${where}${issue.message}`;
      }),
    );
  }
  const { PORT, HOST, ALLOWED_ORIGINS, LOG_LEVEL } = result.data;
  return Object.freeze({
    port: PORT,
    host: HOST,
    allowedOrigins: Object.freeze(ALLOWED_ORIGINS),
    logLevel: LOG_LEVEL,
  });
}

/**
 * Tells whether a host means "every network interface", so the server can be reached from other devices.
 *
 * @param host - A value of `ServerConfig.host`.
 * @returns `true` for `0.0.0.0`, `::` and the long spelling of `::`.
 */
export function isWildcardHost(host: string): boolean {
  return host === '0.0.0.0' || (isIP(host) === 6 && /^[0:]+$/.test(host));
}
