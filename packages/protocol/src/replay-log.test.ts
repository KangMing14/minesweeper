import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_REPLAY_COMMANDS, replay, validateReplayLog } from '@minesweeper/engine';
import { ReplayLogSchema } from './index.js';
import { MAX_REPLAY_LOG_COMMANDS } from './limits.js';
import { copy, wonGame } from '../test/support.js';

const accepts = (value: unknown) => ReplayLogSchema.safeParse(value).success;
const engineAccepts = (value: unknown) => {
  try {
    validateReplayLog(value as never);
    return true;
  } catch {
    return false;
  }
};
const edited = (edit: (log: Record<string, unknown>) => void) => {
  const log = copy(wonGame().log) as unknown as Record<string, unknown>;
  edit(log);
  return log;
};
const commands = (log: Record<string, unknown>) => log['commands'] as Record<string, unknown>[];

describe('ReplayLogSchema', () => {
  it('accepts the log of a real game, and replaying what it returns gives the same game', () => {
    const { log, view } = wonGame();
    const parsed = ReplayLogSchema.parse(copy(log));
    expect(parsed).toEqual(log);
    expect(replay(parsed as never).view()).toEqual(view);
  });

  it('has the same command limit as the engine: the literal is checked against MAX_REPLAY_COMMANDS', () => {
    expect(MAX_REPLAY_LOG_COMMANDS).toBe(MAX_REPLAY_COMMANDS);
  });

  it('accepts exactly the limit and rejects one more', () => {
    const log = edited((l) => (l['commands'] = []));
    const many = (n: number) => ({
      ...log,
      commands: Array.from({ length: n }, () => ({ type: 'flag', index: 0, t: 0 })),
    });
    expect(accepts(many(MAX_REPLAY_COMMANDS))).toBe(true);
    expect(accepts(many(MAX_REPLAY_COMMANDS + 1))).toBe(false);
  });

  it('strips an unknown key on a command, as Game.log() would drop it', () => {
    const log = edited((l) => (commands(l)[0]!['extra'] = 'x'));
    const parsed = ReplayLogSchema.parse(log);
    expect(Object.keys(parsed.commands[0] as object).sort()).toEqual(['index', 't', 'type']);
  });

  it('rejects an unknown key on the log and on the config', () => {
    expect(accepts(edited((l) => (l['extra'] = 1)))).toBe(false);
    expect(accepts(edited((l) => ((l['config'] as Record<string, unknown>)['extra'] = 1)))).toBe(
      false,
    );
  });

  it('rejects each kind of bad value', () => {
    const bad: Record<string, (l: Record<string, unknown>) => void> = {
      version: (l) => (l['version'] = 2),
      seed: (l) => (l['seed'] = 4294967296),
      fractionalSeed: (l) => (l['seed'] = 1.5),
      negativeSeed: (l) => (l['seed'] = -1),
      config: (l) => ((l['config'] as Record<string, number>)['mineCount'] = 81),
      wideConfig: (l) => ((l['config'] as Record<string, number>)['width'] = 101),
      index: (l) => (commands(l)[0]!['index'] = 81),
      fractionalIndex: (l) => (commands(l)[0]!['index'] = 1.5),
      type: (l) => (commands(l)[0]!['type'] = 'dig'),
      negativeT: (l) => (commands(l)[0]!['t'] = -1),
      decreasingT: (l) => (commands(l)[2]!['t'] = 0),
      notArray: (l) => (l['commands'] = {}),
    };
    for (const [name, edit] of Object.entries(bad)) {
      expect(accepts(edited(edit)), name).toBe(false);
      expect(engineAccepts(edited(edit)), `${name} (engine)`).toBe(false);
    }
  });
});

describe('ReplayLogSchema is never looser than validateReplayLog', () => {
  const mutators: readonly ((log: Record<string, unknown>, value: unknown, at: number) => void)[] =
    [
      (l, v) => (l['version'] = v),
      (l, v) => (l['seed'] = v),
      (l, v) => ((l['config'] as Record<string, unknown>)['width'] = v),
      (l, v) => ((l['config'] as Record<string, unknown>)['height'] = v),
      (l, v) => ((l['config'] as Record<string, unknown>)['mineCount'] = v),
      (l, v, at) => (commands(l)[at % commands(l).length]!['index'] = v),
      (l, v, at) => (commands(l)[at % commands(l).length]!['t'] = v),
      (l, v, at) => (commands(l)[at % commands(l).length]!['type'] = v),
      (l, v, at) => (commands(l)[at % commands(l).length] = v as Record<string, unknown>),
      (l, v) => (l['commands'] = v),
      (l, v) => (l['config'] = v),
    ];
  const values = fc.oneof(
    fc.integer({ min: -3, max: 120 }),
    fc.constantFrom(
      0,
      1,
      9,
      80,
      81,
      100,
      101,
      2 ** 31,
      2 ** 32 - 1,
      2 ** 32,
      2 ** 53,
      -0,
      1.5,
      NaN,
      Infinity,
    ),
    fc.constantFrom('reveal', 'flag', 'chord', '', 'x', null, undefined, true, [], {}),
    fc.double(),
  );

  it('agrees on 3,000 random edits of a real log', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: mutators.length - 1 }),
        values,
        fc.nat(100),
        (which, value, at) => {
          const log = edited((l) => mutators[which]?.(l, value, at));
          const json = JSON.parse(
            JSON.stringify(log, (_k, v: unknown) => (v === undefined ? null : v)),
          ) as unknown;
          // Compare on JSON-shaped data, which is all that ever reaches the schema.
          return accepts(json) === engineAccepts(json);
        },
      ),
      { numRuns: 3000 },
    );
  });
});
