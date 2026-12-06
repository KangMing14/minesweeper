import type { JSX } from 'react';

/**
 * One figure of a HUD: a small label over a large number in tabular figures, so it does not jitter. The same
 * look as the play screen's readouts (M4-T05 uses it for the race; the play screen keeps its own copy).
 *
 * @param props - The label and the value.
 * @returns A term and its description, to sit inside a `<dl>`.
 * @example
 * ```tsx
 * <dl><Readout label="Time" value="3.4" /></dl>
 * ```
 */
export function Readout(props: { readonly label: string; readonly value: string }): JSX.Element {
  return (
    <div className="min-w-28 rounded-lg border border-cell-hidden bg-raised px-4 py-2">
      <dt className="text-sm text-ink-muted">{props.label}</dt>
      <dd className="text-2xl font-bold tabular-nums">{props.value}</dd>
    </div>
  );
}
