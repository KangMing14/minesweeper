import { PRESETS } from '@minesweeper/engine';
import type { BoardConfig, ReplayLog } from '@minesweeper/engine';
import { describe, expect, it } from 'vitest';
import { lossLog, winLog, winTime } from '../../test/ghostKit.js';
import {
  EMPTY_GHOSTS,
  GHOSTS_VERSION,
  MAX_GHOST_STORAGE_CHARS,
  bestGhost,
  ghostFromLog,
  offerGhost,
  parseGhosts,
  serializeGhosts,
} from './ghostData.js';

// M4-T04. The rules that every ghost store shares, on plain data.
const TINY: BoardConfig = { width: 3, height: 3, mineCount: 0 };

describe('ghostFromLog', () => {
  it('gives the time of a winning log for the expected board', () => {
    const log = winLog(PRESETS.beginner, 42, 100);
    expect(ghostFromLog(PRESETS.beginner, log)?.timeMs).toBe(winTime(log));
  });

  it('gives nothing for a win on another board, a loss or a log that does not replay', () => {
    expect(ghostFromLog(PRESETS.intermediate, winLog(PRESETS.beginner, 42, 100))).toBeNull();
    expect(ghostFromLog(PRESETS.beginner, lossLog())).toBeNull();
    expect(ghostFromLog(PRESETS.beginner, { version: 3 } as unknown as ReplayLog)).toBeNull();
  });

  it('gives nothing for a win at time 0: a board that the opening clears has nothing to race', () => {
    const log: ReplayLog = { version: 1, config: TINY, seed: 1, commands: [] };
    expect(ghostFromLog(TINY, log)).toBeNull();
  });

  it('compares the board by its numbers, not by object identity', () => {
    const log = winLog(PRESETS.beginner, 42, 100);
    const copy: ReplayLog = { ...log, config: { ...PRESETS.beginner } };
    expect(ghostFromLog(PRESETS.beginner, copy)).not.toBeNull();
  });
});

describe('offerGhost and bestGhost', () => {
  it('does not change the data it is given, and gives nothing back for a refusal', () => {
    const log = winLog(PRESETS.beginner, 42, 100);
    const next = offerGhost(EMPTY_GHOSTS, 'beginner', log);
    expect(next).not.toBeNull();
    expect(EMPTY_GHOSTS.size).toBe(0);
    expect(bestGhost(next ?? EMPTY_GHOSTS, 'beginner')).toEqual(log);
    expect(offerGhost(next ?? EMPTY_GHOSTS, 'beginner', log)).toBeNull();
  });
});

describe('serializeGhosts and parseGhosts', () => {
  it('round-trips, with a version and one log per preset', () => {
    const beginner = winLog(PRESETS.beginner, 42, 100);
    const data = offerGhost(EMPTY_GHOSTS, 'beginner', beginner) ?? EMPTY_GHOSTS;
    const text = serializeGhosts(data);
    expect(JSON.parse(text)).toMatchObject({ version: GHOSTS_VERSION, ghosts: { beginner } });
    expect(bestGhost(parseGhosts(text) ?? EMPTY_GHOSTS, 'beginner')).toEqual(beginner);
  });

  it('reads nothing from text that is missing, not JSON, another version or the wrong shape', () => {
    const good = serializeGhosts(
      offerGhost(EMPTY_GHOSTS, 'beginner', winLog(PRESETS.beginner, 42, 100)) ?? EMPTY_GHOSTS,
    );
    const parsed = JSON.parse(good) as Record<string, unknown>;
    const texts: (string | null)[] = [
      null,
      '',
      'not json',
      '[]',
      'null',
      '7',
      JSON.stringify({ ...parsed, version: 2 }),
      JSON.stringify({ version: GHOSTS_VERSION }),
      JSON.stringify({ version: GHOSTS_VERSION, ghosts: [] }),
      JSON.stringify({ version: GHOSTS_VERSION, ghosts: null }),
    ];
    for (const text of texts) expect(parseGhosts(text)).toBeNull();
  });

  it('drops a bad entry and keeps the good ones', () => {
    const beginner = winLog(PRESETS.beginner, 42, 100);
    const text = JSON.stringify({
      version: GHOSTS_VERSION,
      ghosts: {
        beginner,
        intermediate: { ...beginner }, // the wrong board for this preset
        expert: lossLog(PRESETS.expert, 3), // a loss
        huge: beginner, // not a preset
        constructor: beginner,
      },
    });
    const data = parseGhosts(text);
    expect(bestGhost(data ?? EMPTY_GHOSTS, 'beginner')).toEqual(beginner);
    expect(data?.size).toBe(1);
  });

  it('reads a preset named __proto__ as an ordinary key, so it is dropped, and pollutes nothing', () => {
    const beginner = winLog(PRESETS.beginner, 42, 100);
    const text = `{"version":${GHOSTS_VERSION},"ghosts":{"__proto__":${JSON.stringify(beginner)}}}`;
    expect(parseGhosts(text)?.size).toBe(0);
    expect(Object.hasOwn(Object.prototype, 'commands')).toBe(false);
  });

  it('discards text above the size cap without reading it', () => {
    expect(parseGhosts(' '.repeat(MAX_GHOST_STORAGE_CHARS + 1))).toBeNull();
    const good = serializeGhosts(
      offerGhost(EMPTY_GHOSTS, 'beginner', winLog(PRESETS.beginner, 42, 100)) ?? EMPTY_GHOSTS,
    );
    expect(parseGhosts(good + ' '.repeat(MAX_GHOST_STORAGE_CHARS))).toBeNull();
  });
});
