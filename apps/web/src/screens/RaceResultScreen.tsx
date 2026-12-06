import type { JSX } from 'react';
import { formatDuration } from '../format.js';
import { BoardCanvas } from '../render/BoardCanvas.js';
import type { FinishedRace } from '../state/appStore.js';
import { describeBoard, presetInfo } from './presets.js';
import { describeRace } from './raceCopy.js';
import { PRIMARY_BUTTON, SCREEN_HEADING, SECONDARY_BUTTON } from './styles.js';
import { useFocusOnMount } from './useFocusOnMount.js';

// M4-T05. The result of a ghost race. The words come from `describeRace`; this file lays them out.

/** Props of `RaceResultScreen`. */
export interface RaceResultScreenProps {
  /** The race that just ended. */
  readonly race: FinishedRace;
  /** Called to race the difficulty's ghost again (which is the player's own run if it was a new best). */
  readonly onRaceAgain: () => void;
  /** Called to go back to the menu. */
  readonly onMenu: () => void;
}

/**
 * The result of a ghost race: who won as the heading, why in one sentence, then a table that sets the player
 * against the ghost, and the player's board. It offers a rematch and a change of difficulty.
 *
 * @remarks
 * The board is the player's own, read-only. It has the mines only if the player's own game ended, which is
 * the same rule as the solo result (`CLAUDE.md` rule 8); in a local ghost race there is no opponent to whom
 * the layout would matter (ADR-010).
 *
 * @param props - The finished race and the two ways on.
 * @returns The screen.
 * @example
 * ```tsx
 * <RaceResultScreen race={finishedRace} onRaceAgain={again} onMenu={toMenu} />
 * ```
 */
export function RaceResultScreen({
  race,
  onRaceAgain,
  onMenu,
}: RaceResultScreenProps): JSX.Element {
  const heading = useFocusOnMount<HTMLHeadingElement>();
  const preset = presetInfo(race.presetId);
  const { headline, detail } = describeRace(race);
  const total =
    race.view.width * race.view.height - (race.view.minesRemaining + race.view.flagCount);
  const time = (ms: number | null): string => (ms === null ? 'Did not finish' : formatDuration(ms));
  const cell = 'px-3 py-2 text-right tabular-nums';
  return (
    <section aria-label="Race result" className="flex flex-col gap-5">
      <div>
        <h2 ref={heading} tabIndex={-1} className={SCREEN_HEADING}>
          {headline}
        </h2>
        <p className="mt-1 max-w-prose text-ink-muted">{detail}</p>
        {race.newBest && (
          <p className="mt-2 max-w-prose font-semibold">
            New best. This run is now your ghost for {preset.name}.
          </p>
        )}
        <p className="mt-1 text-sm text-ink-muted">
          {preset.name}, {describeBoard(preset.config)}
        </p>
      </div>
      <table className="w-full max-w-lg border-collapse text-base">
        <caption className="sr-only">Race summary</caption>
        <thead className="text-sm text-ink-muted">
          <tr>
            <td className="px-3 py-2" />
            <th scope="col" className="px-3 py-2 text-right font-normal">
              You
            </th>
            <th scope="col" className="px-3 py-2 text-right font-normal">
              Your ghost
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-cell-hidden">
            <th scope="row" className="px-3 py-2 text-left font-semibold">
              Time
            </th>
            <td className={cell}>{time(race.you.timeMs)}</td>
            <td className={cell}>{time(race.ghost.timeMs)}</td>
          </tr>
          <tr className="border-t border-cell-hidden">
            <th scope="row" className="px-3 py-2 text-left font-semibold">
              Cells cleared
            </th>
            <td className={cell}>
              {race.you.safeCellsRevealed} of {total}
            </td>
            <td className={cell}>
              {race.ghost.safeCellsRevealed} of {total}
            </td>
          </tr>
        </tbody>
      </table>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={PRIMARY_BUTTON} onClick={onRaceAgain}>
          Race again
        </button>
        <button type="button" className={SECONDARY_BUTTON} onClick={onMenu}>
          Change difficulty
        </button>
      </div>
      <BoardCanvas
        view={race.view}
        label={`Finished board, ${race.view.width} by ${race.view.height}. ${headline}.`}
      />
    </section>
  );
}
