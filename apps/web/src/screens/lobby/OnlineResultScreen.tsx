import { safeCellCount } from '@minesweeper/engine';
import type { BoardConfig } from '@minesweeper/engine';
import type { JSX } from 'react';
import { formatDuration } from '../../format.js';
import { BoardCanvas } from '../../render/BoardCanvas.js';
import type { RemoteMatchResult } from '../../session/RemoteSession.js';
import type { RoundTripSummary } from '../../session/roundTrip.js';
import { describeBoard } from '../presets.js';
import { PRIMARY_BUTTON, SCREEN_HEADING, SECONDARY_BUTTON } from '../styles.js';
import { useFocusOnMount } from '../useFocusOnMount.js';
import { describeOnlineResult, describeRoundTrip } from './lobbyCopy.js';

// M5-T07. The result of an online match: who won and why in the player's own words, both players' numbers, and
// the finished board. The board is the one the server sent in `result`, so it carries the layout: the match is
// over for both players now, which is when ADR-010, ADR-017 and ADR-018 allow it. There is still no board of the
// other player, only their numbers.

/** Props of `OnlineResultScreen`. */
export interface OnlineResultScreenProps {
  /** The result from the session. */
  readonly match: RemoteMatchResult;
  /** The board that was raced. */
  readonly config: BoardConfig;
  /** How fast the server answered the player's commands, if any were sent (M5-T08). */
  readonly roundTrip?: RoundTripSummary | undefined;
  /** Called to play another match, on a new connection. */
  readonly onNewMatch: () => void;
  /** Called to go back to the menu. */
  readonly onMenu: () => void;
}

/** What a result entry says about the time. */
function timeText(entry: RemoteMatchResult['results'][number]): string {
  if (entry.timeMs !== null) return formatDuration(entry.timeMs);
  return entry.outcome === 'forfeit' ? 'Left the match' : 'Did not finish';
}

/**
 * The result of an online match.
 *
 * @param props - The match result, the board and the two ways on.
 * @returns The screen.
 * @example
 * ```tsx
 * <OnlineResultScreen match={session.matchResult()!} config={config} onNewMatch={again} onMenu={toMenu} />
 * ```
 */
export function OnlineResultScreen({
  match,
  config,
  roundTrip,
  onNewMatch,
  onMenu,
}: OnlineResultScreenProps): JSX.Element {
  const heading = useFocusOnMount<HTMLHeadingElement>();
  const { headline, detail } = describeOnlineResult(match);
  const total = safeCellCount(config);
  const cell = 'px-3 py-2 text-right tabular-nums';
  // The player's column first; if the server did not say which result is theirs, the match's own order.
  const order: readonly number[] =
    match.you === undefined ? [0, 1] : [match.you, match.you === 0 ? 1 : 0];
  const names =
    match.you === undefined ? ['First player', 'Second player'] : ['You', 'Other player'];
  const columns = order.map((index, position) => ({
    name: names[position] ?? '',
    entry: match.results[index],
  }));

  return (
    <section aria-label="Match result" className="flex flex-col gap-5">
      <div>
        <h2 ref={heading} tabIndex={-1} className={SCREEN_HEADING}>
          {headline}
        </h2>
        <p className="mt-1 max-w-prose text-ink-muted">{detail}</p>
        <p className="mt-1 text-sm text-ink-muted">{describeBoard(config)}</p>
      </div>

      <table className="w-full max-w-lg border-collapse text-base">
        <caption className="sr-only">Match summary</caption>
        <thead className="text-sm text-ink-muted">
          <tr>
            <td className="px-3 py-2" />
            {columns.map(({ name }) => (
              <th key={name} scope="col" className="px-3 py-2 text-right font-normal">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-cell-hidden">
            <th scope="row" className="px-3 py-2 text-left font-semibold">
              Time
            </th>
            {columns.map(({ name, entry }) => (
              <td key={name} className={cell}>
                {entry === undefined ? '–' : timeText(entry)}
              </td>
            ))}
          </tr>
          <tr className="border-t border-cell-hidden">
            <th scope="row" className="px-3 py-2 text-left font-semibold">
              Cells cleared
            </th>
            {columns.map(({ name, entry }) => (
              <td key={name} className={cell}>
                {entry === undefined ? '–' : `${entry.safeCellsRevealed} of ${total}`}
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      {roundTrip !== undefined && (
        <p data-testid="online-round-trip" className="max-w-prose text-sm text-ink-muted">
          {describeRoundTrip(roundTrip)}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <button type="button" className={PRIMARY_BUTTON} onClick={onNewMatch}>
          New match
        </button>
        <button type="button" className={SECONDARY_BUTTON} onClick={onMenu}>
          Back to menu
        </button>
      </div>

      <BoardCanvas
        view={match.view}
        label={`Finished board, ${match.view.width} by ${match.view.height}. ${headline}.`}
      />
    </section>
  );
}
