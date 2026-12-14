import { describe, expect, it } from 'vitest';
import { ConfigError, DEFAULT_ALLOWED_ORIGINS, isWildcardHost, loadConfig } from './config.js';

/** Runs `loadConfig` and returns the error it throws, failing the test if it does not throw. */
function failure(env: Record<string, string | undefined>): ConfigError {
  try {
    loadConfig(env);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return error as ConfigError;
  }
  throw new Error('loadConfig did not throw');
}

describe('loadConfig: defaults', () => {
  it('needs no variable at all and binds to the loopback interface only', () => {
    expect(loadConfig({})).toEqual({
      port: 3000,
      host: '127.0.0.1',
      allowedOrigins: DEFAULT_ALLOWED_ORIGINS,
      logLevel: 'info',
    });
  });

  it('allows the local dev server and the production preview of the web client by default', () => {
    expect(DEFAULT_ALLOWED_ORIGINS).toEqual([
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:4173',
      'http://127.0.0.1:4173',
    ]);
  });

  it('treats a variable that is set but empty (or only spaces) as not set', () => {
    expect(loadConfig({ PORT: '', HOST: '  ', ALLOWED_ORIGINS: '', LOG_LEVEL: '' })).toEqual(
      loadConfig({}),
    );
  });

  it('returns a frozen object, so a later task cannot change the configuration by accident', () => {
    const config = loadConfig({});
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.allowedOrigins)).toBe(true);
  });
});

describe('loadConfig: values', () => {
  it('reads every variable', () => {
    const config = loadConfig({
      PORT: '8081',
      HOST: '0.0.0.0',
      ALLOWED_ORIGINS: 'https://play.example.com',
      LOG_LEVEL: 'debug',
    });
    expect(config).toEqual({
      port: 8081,
      host: '0.0.0.0',
      allowedOrigins: ['https://play.example.com'],
      logLevel: 'debug',
    });
  });

  it('trims spaces around every value', () => {
    expect(loadConfig({ PORT: ' 4000 ', HOST: ' localhost ', LOG_LEVEL: ' warn ' })).toMatchObject({
      port: 4000,
      host: 'localhost',
      logLevel: 'warn',
    });
  });

  it('splits ALLOWED_ORIGINS on commas, trims each entry and ignores empty entries', () => {
    const config = loadConfig({
      ALLOWED_ORIGINS: ' http://192.168.1.20:5173 ,, http://localhost:5173 , ',
    });
    expect(config.allowedOrigins).toEqual(['http://192.168.1.20:5173', 'http://localhost:5173']);
  });

  it('writes each origin in the form a browser sends: lower case, no trailing slash, no default port', () => {
    const config = loadConfig({
      ALLOWED_ORIGINS: 'HTTP://Example.COM/, https://example.com:443, http://example.com:80',
    });
    expect(config.allowedOrigins).toEqual(['http://example.com', 'https://example.com']);
  });

  it('lists an origin once even if it is given twice', () => {
    const config = loadConfig({ ALLOWED_ORIGINS: 'http://a.test:1,http://a.test:1/' });
    expect(config.allowedOrigins).toEqual(['http://a.test:1']);
  });

  it('accepts every logging level that pino knows', () => {
    for (const level of ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']) {
      expect(loadConfig({ LOG_LEVEL: level }).logLevel).toBe(level);
    }
  });

  it('accepts a host name, an IPv4 address and an IPv6 address', () => {
    for (const host of ['localhost', 'my-box.local', '192.168.1.5', '0.0.0.0', '::', '::1']) {
      expect(loadConfig({ HOST: host }).host).toBe(host);
    }
  });

  it('accepts PORT 0, which lets the operating system choose a free port', () => {
    expect(loadConfig({ PORT: '0' }).port).toBe(0);
  });

  it('accepts the whole range of ports', () => {
    expect(loadConfig({ PORT: '1' }).port).toBe(1);
    expect(loadConfig({ PORT: '65535' }).port).toBe(65535);
  });

  it('ignores variables it does not know', () => {
    expect(loadConfig({ PATH: '/usr/bin', DATABASE_URL: 'postgres://x' })).toEqual(loadConfig({}));
  });
});

describe('loadConfig: invalid values fail fast with a readable message', () => {
  it.each(['abc', '-1', '65536', '80.5', '3000abc', '1e3', '0x50', '99999999999999999999'])(
    'refuses PORT %s',
    (port) => {
      const error = failure({ PORT: port });
      expect(error.problems).toHaveLength(1);
      expect(error.problems[0]).toMatch(/^PORT: /);
      expect(error.problems[0]).toContain('whole number from 0 to 65535');
    },
  );

  it.each(['bad host', 'http://localhost', 'host:3000', 'a_b', '-start.example', 'end-.example'])(
    'refuses HOST %s',
    (host) => {
      const error = failure({ HOST: host });
      expect(error.problems).toHaveLength(1);
      expect(error.problems[0]).toMatch(/^HOST: /);
    },
  );

  it.each([
    '*',
    'localhost:5173',
    'ftp://example.com',
    'http://example.com/app',
    'http://example.com?x=1',
    'http://example.com#top',
    'http://user@example.com',
    'null',
    'not a url',
  ])('refuses ALLOWED_ORIGINS entry %s', (origin) => {
    const error = failure({ ALLOWED_ORIGINS: `http://localhost:5173,${origin}` });
    expect(error.problems).toHaveLength(1);
    expect(error.problems[0]).toMatch(/^ALLOWED_ORIGINS: entry 2 /);
    expect(error.problems[0]).toContain('http://localhost:5173');
  });

  it('refuses a list that holds only commas', () => {
    const error = failure({ ALLOWED_ORIGINS: ' , ,' });
    expect(error.problems[0]).toMatch(/^ALLOWED_ORIGINS: /);
  });

  it.each(['INFO', 'verbose', 'warning', '3'])('refuses LOG_LEVEL %s', (level) => {
    const error = failure({ LOG_LEVEL: level });
    expect(error.problems).toHaveLength(1);
    expect(error.problems[0]).toMatch(
      /^LOG_LEVEL: .*fatal, error, warn, info, debug, trace, silent/,
    );
  });

  it('reports every problem at once, so one start-up attempt shows all of them', () => {
    const error = failure({ PORT: 'x', HOST: 'bad host', LOG_LEVEL: 'loud' });
    expect(error.problems.map((problem) => problem.split(':')[0])).toEqual([
      'PORT',
      'HOST',
      'LOG_LEVEL',
    ]);
  });

  it('writes a message that lists the problems under one heading', () => {
    const error = failure({ PORT: 'x', LOG_LEVEL: 'loud' });
    expect(error.message.split('\n')[0]).toBe('Invalid server configuration:');
    expect(error.message).toContain('\n  PORT: ');
    expect(error.message).toContain('\n  LOG_LEVEL: ');
  });

  it('never repeats a rejected value, because a later variable may hold a secret', () => {
    // Spaces make the value invalid for every variable (a plain word would be a valid host name).
    const value = 'rejected value 7f3a';
    for (const name of ['PORT', 'HOST', 'LOG_LEVEL']) {
      expect(failure({ [name]: value }).message).not.toContain(value);
    }
    expect(failure({ ALLOWED_ORIGINS: `${value}://x` }).message).not.toContain(value);
  });

  it('is an Error with the name ConfigError', () => {
    const error = failure({ PORT: 'x' });
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('ConfigError');
  });
});

describe('isWildcardHost', () => {
  it('is true for the addresses that listen on every interface', () => {
    expect(isWildcardHost('0.0.0.0')).toBe(true);
    expect(isWildcardHost('::')).toBe(true);
    expect(isWildcardHost('0:0:0:0:0:0:0:0')).toBe(true);
  });

  it('is false for loopback and for one specific address', () => {
    for (const host of ['127.0.0.1', '::1', 'localhost', '192.168.1.5']) {
      expect(isWildcardHost(host)).toBe(false);
    }
  });
});
