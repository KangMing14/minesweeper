import { safeCellCount } from '@minesweeper/engine';
import type { BoardConfig, GameView } from '@minesweeper/engine';
import { useEffect, useRef, useState, type JSX } from 'react';
import { useAnnounce } from '../../a11y/Announcer.js';
import { describeCell, describeEvent } from '../../a11y/announcements.js';
import { PLAY_BOARD_HELP_ID, PLAY_BOARD_ID } from '../../a11y/ids.js';
import { formatClock } from '../../format.js';
import { InputController } from '../../input/InputController.js';
import { BoardCanvas } from '../../render/BoardCanvas.js';
import type { BoardRenderer } from '../../render/BoardRenderer.js';
import type { RemoteSession } from '../../session/RemoteSession.js';
import { describeBoard } from '../presets.js';
import { Readout } from '../Readout.js';
import { SCREEN_HEADING, SECONDARY_BUTTON } from '../styles.js';
import { useFocusOnMount } from '../useFocusOnMount.js';
import { Lane } from './Lane.js';

// M5-T07. The online race: the player's own board, a clock, and the other player as a bar. The match is over
// when the server says so (`session.onMatchEnd`, which the parent screen listens to), not when the player's own
// game ends, so this screen never reports a finish itself and never disposes the session: both belong to
// `OnlineScreen`. D-14: nothing here can show the other player's cells, because the protocol sends only a count
// (`opponentProgress`); and nothing shows a mine, because the session's view has none until `result`.

/** Props of `OnlineRaceScreen`. */
export interface OnlineRaceScreenProps {
  /** The started session. Owned by the parent. */
  readonly session: RemoteSession;
  /** The board of the match, from `started`. */
  readonly config: BoardConfig;
  /** Called when the player leaves. The parent closes the connection. */
  readonly onLeave: () => void;
}

/** How often the clock and the other player's count are read. A tenth of a second matches the HUD. */
const CLOCK_TICK_MS = 100;

interface Snapshot {
  readonly view: GameView;
  readonly elapsedMs: number;
  readonly opponent: number;
}

/** Reads what the screen shows; `undefined` while the session has no board yet. */
function read(session: RemoteSession): Snapshot | undefined {
  try {
    return {
      view: session.view(),
      elapsedMs: session.elapsedMs(),
      opponent: session.opponentRevealed(),
    };
  } catch {
    return undefined;
  }
}

/**
 * The race screen of an online match.
 *
 * @param props - The session, the board and the way out.
 * @returns The screen.
 * @example
 * ```tsx
 * <OnlineRaceScreen session={connection.session} config={state.config} onLeave={leave} />
 * ```
 */
export function OnlineRaceScreen({ session, config, onLeave }: OnlineRaceScreenProps): JSX.Element {
  const { width, height, mineCount } = config;
  const totalSafe = safeCellCount(config);
  const heading = useFocusOnMount<HTMLHeadingElement>();
  const announce = useAnnounce();
  const announceRef = useRef(announce);
  announceRef.current = announce;

  const [snapshot, setSnapshot] = useState(() => read(session));
  const [renderer, setRenderer] = useState<BoardRenderer | null>(null);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);

  useEffect(() => {
    announceRef.current(
      `Go. Racing on a ${width} by ${height} board with ${mineCount} ${mineCount === 1 ? 'mine' : 'mines'}.`,
    );
  }, [width, height, mineCount]);

  useEffect(() => {
    const sync = (): void => {
      setSnapshot(read(session));
    };
    const unsubscribe = session.subscribe(sync);
    // Words for the live region come from the player's own events only. A loss arrives without a mine
    // position, and `describeEvent` never reads one anyway (D-14).
    const unsubscribeSpeech = session.subscribe((event) => {
      announceRef.current(describeEvent(event, width));
    });
    // `opponentProgress` is not a game event, so the count is picked up by the timer.
    const timer = setInterval(sync, CLOCK_TICK_MS);
    sync();
    return () => {
      clearInterval(timer);
      unsubscribe();
      unsubscribeSpeech();
    };
  }, [session, width]);

  // Mouse and keyboard, as on the play screen: the controller needs the session, the renderer and the canvas.
  useEffect(() => {
    if (renderer === null || canvas === null) return undefined;
    let starting = true;
    const controller = new InputController({
      session,
      renderer,
      onCursorChange: (index) => {
        if (!starting) announceRef.current(describeCell(session.view(), index));
      },
    });
    controller.attach(canvas);
    canvas.focus({ preventScroll: true });
    starting = false;
    return () => {
      controller.detach();
    };
  }, [session, renderer, canvas]);

  const status = snapshot?.view.status;
  const stuck = session.isStuck();
  return (
    <section aria-label="Online race" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 ref={heading} tabIndex={-1} className={SCREEN_HEADING}>
            Race
          </h2>
          <p className="mt-1 text-sm text-ink-muted">{describeBoard(config)}</p>
        </div>
        <dl className="flex gap-3">
          <Readout label="Time" value={formatClock(snapshot?.elapsedMs ?? 0)} />
          <Readout label="Mines left" value={String(snapshot?.view.minesRemaining ?? mineCount)} />
        </dl>
      </div>

      {snapshot !== undefined && (
        <>
          <div className="flex flex-col gap-2">
            <Lane
              name="You"
              cleared={snapshot.view.revealedCount}
              total={totalSafe}
              fill="bg-accent"
            />
            <Lane
              name="Other player"
              cleared={snapshot.opponent}
              total={totalSafe}
              fill="bg-ink-muted"
            />
          </div>

          {status === 'lost' && (
            <p className="max-w-prose font-semibold">
              You hit a mine. The match ends when the other player finishes or hits a mine.
            </p>
          )}
          {status === 'won' && (
            <p className="max-w-prose font-semibold">
              You cleared the board. Waiting for the result.
            </p>
          )}
          {stuck && (
            <p
              role="alert"
              className="max-w-prose rounded-md border border-danger px-3 py-2 text-danger"
            >
              Your game reached its move limit and can’t take another move.
            </p>
          )}

          <BoardCanvas
            view={snapshot.view}
            onRenderer={setRenderer}
            onCanvas={setCanvas}
            interactive
            canvasId={PLAY_BOARD_ID}
            describedBy={PLAY_BOARD_HELP_ID}
          />
        </>
      )}
      <p id={PLAY_BOARD_HELP_ID} className="sr-only">
        Arrow keys move around the board. Space reveals a cell, F flags it, C or Enter chords. The
        race ends when the server says so: when someone clears the board, or both of you have hit a
        mine.
      </p>

      <div>
        <button type="button" className={SECONDARY_BUTTON} onClick={onLeave}>
          Leave race
        </button>
      </div>
    </section>
  );
}
