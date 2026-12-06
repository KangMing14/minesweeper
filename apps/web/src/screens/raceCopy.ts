import { PRESETS, safeCellCount } from '@minesweeper/engine';
import { formatDuration } from '../format.js';
import type { FinishedRace } from '../state/appStore.js';

// M4-T05. The words of a finished ghost race, in one place so a test can pin every case. The vocabulary is the
// rest of the app's: "board" for the layout, "ghost" for the recorded run, sentence case, no exclamation marks.
// `MatchOutcome.reason` is a closed set that was written for two live players (ADR-010), so what it means in a
// ghost race is worded here: `'opponent-dnf'` is "the other side did not finish", and it is the ghost that
// finishes, so the player's own end (a mine, the ghost coming first, the move limit) is read from the final view.

/** The two lines that say how a race ended: the heading of the result screen and the sentence under it. */
export interface RaceCopy {
  /** What happened, in a few words. */
  readonly headline: string;
  /** Why, with the numbers. */
  readonly detail: string;
}

const gap = (a: number | null, b: number | null): string =>
  a === null || b === null ? '' : formatDuration(Math.abs(a - b));

/**
 * Words for a finished race.
 *
 * @param race - The race that ended.
 * @returns The headline and the detail line.
 * @example
 * ```ts
 * describeRace(race).headline; // 'You beat your ghost'
 * ```
 */
export function describeRace(race: FinishedRace): RaceCopy {
  const { outcome, you, ghost, view } = race;
  const ghostTime = ghost.timeMs === null ? null : formatDuration(ghost.timeMs);

  if (outcome.winnerIndex === 0) {
    const detail =
      outcome.reason === 'faster' && you.timeMs !== null
        ? `You cleared the board in ${formatDuration(you.timeMs)}, ${gap(you.timeMs, ghost.timeMs)} faster than your ghost.`
        : outcome.reason === 'opponent-dnf'
          ? 'Your ghost didn’t finish.'
          : outcome.reason === 'progress'
            ? 'You cleared more of the board than your ghost.'
            : 'Your ghost forfeited.';
    return { headline: 'You beat your ghost', detail };
  }

  if (outcome.winnerIndex === 1) {
    if (outcome.reason === 'faster' && you.timeMs !== null && ghostTime !== null) {
      return {
        headline: 'Your ghost won',
        detail: `Your ghost cleared the board in ${ghostTime}, ${gap(you.timeMs, ghost.timeMs)} ahead of you.`,
      };
    }
    if (outcome.reason === 'opponent-dnf' && ghostTime !== null) {
      if (view.status === 'lost') {
        return {
          headline: 'You hit a mine',
          detail: `Your ghost cleared the board in ${ghostTime}.`,
        };
      }
      if (race.stuck) {
        return {
          headline: 'Your ghost won',
          detail: `Your game reached its move limit and couldn’t go on. Your ghost cleared the board in ${ghostTime}.`,
        };
      }
      const safeCells = safeCellCount(PRESETS[race.presetId]);
      return {
        headline: 'Your ghost finished first',
        detail: `It cleared the board in ${ghostTime}, when you had cleared ${you.safeCellsRevealed} of ${safeCells} safe cells.`,
      };
    }
    return {
      headline: outcome.reason === 'progress' ? 'Your ghost got further' : 'Your ghost won',
      detail:
        outcome.reason === 'progress'
          ? 'Your ghost cleared more of the board than you.'
          : 'You forfeited.',
    };
  }

  return {
    headline: 'It’s a tie',
    detail:
      you.timeMs !== null && ghostTime !== null
        ? `You and your ghost both finished in ${ghostTime}.`
        : 'You and your ghost got equally far.',
  };
}
