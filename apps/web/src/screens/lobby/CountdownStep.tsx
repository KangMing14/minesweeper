import { useEffect, useRef, useState, type JSX } from 'react';
import { SCREEN_HEADING } from '../styles.js';
import { useFocusOnMount } from '../useFocusOnMount.js';

// M5-T07. The countdown overlay. It is driven by the server's start signal, not by a timer of its own: each
// tick reads the estimated server time and shows how long is left, so a late tick or a slow tab cannot make the
// numbers drift from the start. It only shows the time; the race begins when `started` arrives.

/** Props of `CountdownStep`. */
export interface CountdownStepProps {
  /** The start signal on the server's clock, from `countdown.startsAtServerMs`. */
  readonly startsAtServerMs: number;
  /** The server's clock now, estimated from `welcome` (`client clock + offset`). */
  readonly serverNowMs: () => number;
  /** Said by the announcer. */
  readonly announce: (text: string) => void;
  /** How often the display is refreshed. Tests shorten it; a tenth of a second is plenty. */
  readonly tickMs?: number;
}

/** The number to show for the time that is left: 3, 2, 1, then `Go` while the board is on its way. */
function shown(remainingMs: number): string {
  return remainingMs <= 0 ? 'Go' : String(Math.ceil(remainingMs / 1000));
}

/**
 * The countdown before a race.
 *
 * @param props - The start signal, a clock and the announcer.
 * @returns The step.
 * @example
 * ```tsx
 * <CountdownStep startsAtServerMs={8000} serverNowMs={() => clock.nowMs() + offset} announce={say} />
 * ```
 */
export function CountdownStep(props: CountdownStepProps): JSX.Element {
  const { startsAtServerMs, serverNowMs, announce, tickMs = 100 } = props;
  const heading = useFocusOnMount<HTMLHeadingElement>();
  const [remaining, setRemaining] = useState(() => startsAtServerMs - serverNowMs());
  const nowRef = useRef(serverNowMs);
  nowRef.current = serverNowMs;
  const announceRef = useRef(announce);
  announceRef.current = announce;
  const spokenFirst = useRef(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setRemaining(startsAtServerMs - nowRef.current());
    }, tickMs);
    return () => {
      clearInterval(timer);
    };
  }, [startsAtServerMs, tickMs]);

  const text = shown(remaining);
  useEffect(() => {
    if (text === 'Go') return;
    announceRef.current(spokenFirst.current ? `${text}.` : `Race starts in ${text}.`);
    spokenFirst.current = true;
  }, [text]);

  return (
    <section aria-label="Countdown" className="flex flex-col gap-4">
      <h2 ref={heading} tabIndex={-1} className={SCREEN_HEADING}>
        Get ready
      </h2>
      <div className="flex flex-col items-center gap-2 rounded-lg border border-cell-hidden bg-raised px-4 py-12">
        <p className="text-ink-muted">Race starts in</p>
        <p
          data-testid="online-countdown"
          aria-hidden="true"
          className="text-8xl font-bold tabular-nums"
        >
          {text}
        </p>
      </div>
    </section>
  );
}
