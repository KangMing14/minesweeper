import { PRESETS, TimeAttackMode } from '@minesweeper/engine';
import { describe, expect, it } from 'vitest';
import { PRESET_LIST, describeBoard, presetInfo } from './presets.js';

// M4-T02: the menu's difficulties come from one `TimeAttackMode` each (developer decision of 2026-12-03,
// option A). What the player sees must not change: same order, same names, same boards.

describe('PRESET_LIST', () => {
  it('lists the three classic difficulties, easiest first, with the names the menu shows', () => {
    expect(PRESET_LIST.map((info) => [info.id, info.name])).toEqual([
      ['beginner', 'Beginner'],
      ['intermediate', 'Intermediate'],
      ['expert', 'Expert'],
    ]);
  });

  it('takes each board from the time-attack mode of that difficulty, and it is the engine preset', () => {
    for (const info of PRESET_LIST) {
      expect(info.mode).toBeInstanceOf(TimeAttackMode);
      expect(info.mode.id).toBe('time-attack');
      expect(info.mode.preset).toBe(info.id);
      expect(info.config).toBe(info.mode.boardConfig());
      expect(info.config).toEqual(PRESETS[info.id]);
    }
  });

  it('gives each difficulty its own mode object', () => {
    expect(new Set(PRESET_LIST.map((info) => info.mode)).size).toBe(PRESET_LIST.length);
  });

  it('finds a difficulty by id and refuses an unknown one', () => {
    expect(presetInfo('expert')).toBe(PRESET_LIST[2]);
    expect(() => presetInfo('huge' as never)).toThrow(RangeError);
  });

  it('describes a board in words', () => {
    expect(describeBoard(presetInfo('beginner').config)).toBe('9 × 9, 10 mines');
    expect(describeBoard(presetInfo('expert').config)).toBe('30 × 16, 99 mines');
  });
});
