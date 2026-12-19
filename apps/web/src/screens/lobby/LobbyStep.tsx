import { useState, type JSX } from 'react';
import { PRIMARY_BUTTON, SCREEN_HEADING, SECONDARY_BUTTON } from '../styles.js';
import { useFocusOnMount } from '../useFocusOnMount.js';
import type { LobbyPlayer } from './onlineFlow.js';

// M5-T07. The lobby: the code to share, who is here and who is ready. The server decides when the countdown
// starts (both ready); this screen only shows what the `lobby` frames say and sends `ready`.

/** Props of `LobbyStep`. */
export interface LobbyStepProps {
  /** The join code. */
  readonly code: string;
  /** The players in join order. */
  readonly players: readonly LobbyPlayer[];
  /** This player's id. */
  readonly youId: string | null;
  /** Called when the player says they are ready. */
  readonly onReady: () => void;
  /** Called when the player leaves the match. */
  readonly onLeave: () => void;
  /** Said by the announcer, for the copy button. */
  readonly announce: (text: string) => void;
  /** What to tell the player about a refusal, if anything. */
  readonly notice: string | null;
}

type CopyState = 'idle' | 'copied' | 'failed';

/** What the lobby is waiting for, in one sentence. */
function waitingText(ready: boolean, others: number, otherReady: boolean): string {
  if (ready) {
    return others === 0
      ? 'You’re ready. Waiting for another player to join.'
      : 'You’re ready. Waiting for the other player.';
  }
  if (others === 0) return 'Waiting for another player to join.';
  return otherReady
    ? 'The other player is ready. Press ready to start.'
    : 'Both players are here. Press ready when you are.';
}

/**
 * The lobby of an online match.
 *
 * @param props - The code, the players and the actions.
 * @returns The step.
 * @example
 * ```tsx
 * <LobbyStep code="ABC234" players={players} youId="p1" onReady={ready} onLeave={leave} announce={say} notice={null} />
 * ```
 */
export function LobbyStep(props: LobbyStepProps): JSX.Element {
  const { code, players, youId, onReady, onLeave, announce, notice } = props;
  const heading = useFocusOnMount<HTMLHeadingElement>();
  const [copy, setCopy] = useState<CopyState>('idle');
  const me = players.find((player) => player.id === youId);
  const other = players.find((player) => player.id !== youId);
  const ready = me?.ready === true;

  const copyCode = (): void => {
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
    if (clipboard === undefined) {
      setCopy('failed');
      return;
    }
    clipboard.writeText(code).then(
      () => {
        setCopy('copied');
        announce('Code copied.');
      },
      () => {
        setCopy('failed');
      },
    );
  };

  return (
    <section aria-label="Match lobby" className="flex flex-col gap-5">
      <h2 ref={heading} tabIndex={-1} className={SCREEN_HEADING}>
        Match lobby
      </h2>

      {notice !== null && (
        <p
          role="alert"
          className="max-w-prose rounded-md border border-danger px-3 py-2 text-danger"
        >
          {notice}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-4 rounded-lg border-2 border-dashed border-cell-hidden bg-raised px-5 py-4">
        <div>
          <p className="text-sm text-ink-muted">Share this code with your friend</p>
          <div role="group" aria-label="Match code, shared with your friend">
            <span className="select-all font-mono text-4xl font-bold tracking-[0.3em]">{code}</span>
          </div>
        </div>
        <button type="button" className={SECONDARY_BUTTON} onClick={copyCode}>
          {copy === 'copied' ? 'Code copied' : 'Copy code'}
        </button>
      </div>
      {copy === 'failed' && (
        <p className="text-sm text-ink-muted">
          Couldn’t copy. Select the code and copy it by hand.
        </p>
      )}

      <ul role="list" aria-label="Players" className="grid max-w-lg gap-2">
        {[me, other].map((player) =>
          player === undefined ? null : (
            <li
              key={player.id}
              className="flex items-center justify-between rounded-lg border border-cell-hidden bg-raised px-4 py-3"
            >
              <span className="font-semibold">{player.id === youId ? 'You' : 'Other player'}</span>
              <span className="flex items-center gap-2 text-sm text-ink-muted">
                <span
                  aria-hidden="true"
                  className={`inline-block size-2.5 rounded-full ${
                    player.ready ? 'bg-accent' : 'border border-ink-muted'
                  }`}
                />
                <span>{player.ready ? 'Ready' : 'Not ready'}</span>
              </span>
            </li>
          ),
        )}
      </ul>

      <p className="max-w-prose text-ink-muted">
        {waitingText(ready, other === undefined ? 0 : 1, other?.ready === true)}
      </p>

      <div className="flex flex-wrap gap-3">
        {!ready && (
          <button type="button" className={PRIMARY_BUTTON} onClick={onReady}>
            I’m ready
          </button>
        )}
        <button type="button" className={SECONDARY_BUTTON} onClick={onLeave}>
          Leave match
        </button>
      </div>
    </section>
  );
}
