import type { JSX } from 'react';
import type { OnlinePhase } from './onlineFlow.js';

// M5-T07. The connection status indicator: a dot and a word, so it never relies on color alone. It is plain
// text and not a live region: the changes that matter are spoken by the announcer, and a live region here
// would say them twice.

/** What the indicator says in each phase. */
export function statusLabel(phase: OnlinePhase): string {
  switch (phase) {
    case 'connecting':
      return 'Connecting to the server…';
    case 'failed':
      return 'Not connected';
    case 'closed':
      return 'Disconnected';
    default:
      return 'Connected';
  }
}

/**
 * The indicator of the connection to the server.
 *
 * @param props - The phase of the online screen.
 * @returns A dot and a word.
 * @example
 * ```tsx
 * <ConnectionStatus phase="choose" /> // "Connected"
 * ```
 */
export function ConnectionStatus({ phase }: { readonly phase: OnlinePhase }): JSX.Element {
  const up = phase !== 'connecting' && phase !== 'failed' && phase !== 'closed';
  const dot = up
    ? 'bg-accent'
    : phase === 'connecting'
      ? 'border border-ink-muted bg-transparent'
      : 'bg-danger';
  return (
    <p className="flex items-center gap-2 text-sm text-ink-muted">
      <span aria-hidden="true" className={`inline-block size-2.5 rounded-full ${dot}`} />
      <span>{statusLabel(phase)}</span>
    </p>
  );
}
