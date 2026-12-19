import type { JSX } from 'react';

// M5-T07. One lane of the online race: a name, a bar of safe cells cleared, and the same as words. The same look
// as the ghost race's lane; that one is private to its screen and M5-T07 leaves it alone (`CLAUDE.md`, rule 1).

/** Props of `Lane`. */
export interface LaneProps {
  /** Who the lane is for; also the accessible name of the bar. */
  readonly name: string;
  /** Safe cells cleared so far. */
  readonly cleared: number;
  /** Safe cells on the board. */
  readonly total: number;
  /** The Tailwind class of the filled part. */
  readonly fill: string;
}

/**
 * A progress bar for one player. It is a count and nothing else: the other player's lane never knows which
 * cells they opened (D-14).
 *
 * @param props - The name, the count and the fill class.
 * @returns The lane.
 * @example
 * ```tsx
 * <Lane name="Other player" cleared={12} total={31} fill="bg-ink-muted" />
 * ```
 */
export function Lane(props: LaneProps): JSX.Element {
  const percent = props.total === 0 ? 0 : Math.min(100, (props.cleared / props.total) * 100);
  return (
    <div className="grid grid-cols-[7.5rem_1fr_6.5rem] items-center gap-3">
      <span className="font-semibold">{props.name}</span>
      <div
        role="progressbar"
        aria-label={props.name}
        aria-valuemin={0}
        aria-valuemax={props.total}
        aria-valuenow={props.cleared}
        aria-valuetext={`${props.cleared} of ${props.total} safe cells`}
        className="h-3 overflow-hidden rounded-sm border border-cell-hidden bg-raised"
      >
        <div className={`h-full ${props.fill}`} style={{ width: `${percent}%` }} />
      </div>
      <span className="text-right text-sm tabular-nums text-ink-muted">
        {props.cleared} of {props.total}
      </span>
    </div>
  );
}
