import { GhostPlayer } from '@minesweeper/engine';
import type { BoardConfig, GameView, RaceMode, ReplayLog } from '@minesweeper/engine';
import { useEffect, useRef, useState, type JSX } from 'react';
import { useAnnounce } from '../a11y/Announcer.js';
import { describeCell, describeEvent } from '../a11y/announcements.js';
import { PLAY_BOARD_HELP_ID, PLAY_BOARD_ID } from '../a11y/ids.js';
import { formatClock, formatDuration } from '../format.js';
import {
  ghostPlayerResult,
  playerResultOf,
  stripLayout,
  unfinishedResult,
} from '../ghost/ghostRace.js';
import { InputController } from '../input/InputController.js';
import { BoardCanvas } from '../render/BoardCanvas.js';
import type { BoardRenderer } from '../render/BoardRenderer.js';
import type { GameSession } from '../session/GameSession.js';
import { LocalSession } from '../session/LocalSession.js';
import { SystemClock } from '../session/SystemClock.js';
import type { FinishedRace } from '../state/appStore.js';
import { describeBoard } from './presets.js';
import { Readout } from './Readout.js';
import { SCREEN_HEADING, SECONDARY_BUTTON } from './styles.js';
import { useFocusOnMount } from './useFocusOnMount.js';

// M4-T05. The ghost race: the player's own game on the board of a recorded run, with that run playing beside
// it. The ghost is a `GhostPlayer` driven by the player's session clock, so both start at the start signal
// (ADR-010) and the countdown moves neither. A local race has no opponent who could use the mine layout
// (ADR-010), but the mini board still never draws it: it shows only what the ghost has revealed.

/** What the screen reports when the race ends: a `FinishedRace` before the app knows whether it is a new best. */
export type RaceDraft = Omit<FinishedRace, 'newBest'>;

/** Props of `GhostRaceScreen`. */
export interface GhostRaceScreenProps {
  /** The name of the difficulty, for the heading. */
  readonly presetName: string;
  /** The rules and the board of the race: `new RaceMode(preset)` of this difficulty (not the registry's one). */
  readonly mode: RaceMode;
  /** The run to race. Its seed is the board's seed. It must come from the ghost store, which has proved it. */
  readonly ghostLog: ReplayLog;
  /**
   * Called once when the race is over: the player finished (a win or a mine), the ghost finished first, or the
   * player's game is stuck. The second argument is the player's replay log, only if the player's game ended.
   */
  readonly onFinish: (race: RaceDraft, replayLog: ReplayLog | undefined) => void;
  /** Called when the player leaves the race. Nothing is recorded. */
  readonly onMenu: () => void;
  /** Makes the player's session. Defaults to a `LocalSession` on the system clock; tests give their own. */
  readonly createSession?: (config: BoardConfig, seed: number) => GameSession;
  /** Makes the renderer of the mini board; tests give a recording one. */
  readonly createMiniRenderer?: () => BoardRenderer;
  /** How long each number of the countdown shows. Defaults to one second; tests shorten it. */
  readonly countdownStepMs?: number;
}

/** How often the clock and the ghost are read. A tenth of a second matches the HUD's precision. */
const CLOCK_TICK_MS = 100;

/** The numbers of the countdown, from the first shown. */
const COUNTDOWN_FROM = 3;

/** What the screen shows of the race, read from the session and the ghost. */
interface Snapshot {
  readonly view: GameView;
  readonly elapsedMs: number;
  readonly ghostView: GameView;
}

const defaultCreateSession = (config: BoardConfig, seed: number): GameSession =>
  new LocalSession(config, seed, new SystemClock());

/** One lane of the race: a name, a bar of safe cells cleared, and the same as words. */
function Lane(props: {
  readonly name: string;
  readonly cleared: number;
  readonly total: number;
  readonly fill: string;
}): JSX.Element {
  const percent = props.total === 0 ? 0 : Math.min(100, (props.cleared / props.total) * 100);
  return (
    <div className="grid grid-cols-[6.5rem_1fr_6.5rem] items-center gap-3">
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

/**
 * The ghost race screen: a 3-2-1 countdown, then the player's game on the ghost's board with the ghost's
 * progress beside it as a bar and a small read-only board. The race ends when the player's game ends or the
 * ghost finishes first, and the screen reports it once; deciding who won is `RaceMode.decide`.
 *
 * @remarks
 * No board and no session exist during the countdown: a real race reveals the seed at the start signal, and
 * the clock of both sides starts there. The ghost is advanced to the player's elapsed time on a timer and on
 * every event, so it never runs ahead of the clock; when the player's own game ends it is advanced to its end,
 * so that a slower win is a loss on time and not a did-not-finish.
 *
 * @param props - The mode, the ghost and the two ways out.
 * @returns The screen.
 * @example
 * ```tsx
 * <GhostRaceScreen presetName="Beginner" mode={new RaceMode('beginner')} ghostLog={log}
 *   onFinish={finish} onMenu={toMenu} />
 * ```
 */
export function GhostRaceScreen(props: GhostRaceScreenProps): JSX.Element {
  const { presetName, mode, ghostLog, onMenu, countdownStepMs = 1000 } = props;
  const config = mode.boardConfig();
  const { width, height, mineCount } = config;
  const seed = ghostLog.seed;
  const totalSafe = width * height - mineCount;
  const heading = useFocusOnMount<HTMLHeadingElement>();

  const [count, setCount] = useState<number | null>(COUNTDOWN_FROM);
  const [session, setSession] = useState<GameSession | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [renderer, setRenderer] = useState<BoardRenderer | null>(null);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);

  // The effects below must see the latest callbacks without running again when the parent re-renders.
  const latest = useRef(props);
  latest.current = props;
  const announce = useAnnounce();
  const announceRef = useRef(announce);
  announceRef.current = announce;

  // The countdown. One timer per number; the live region says each, and the start.
  useEffect(() => {
    if (count === null) {
      announceRef.current(`Go. Racing your ghost on ${latest.current.presetName}.`);
      return undefined;
    }
    announceRef.current(
      count === COUNTDOWN_FROM ? `Ghost race starting in ${count}.` : String(count),
    );
    const timer = setTimeout(() => {
      setCount((n) => (n === null || n <= 1 ? null : n - 1));
    }, countdownStepMs);
    return () => {
      clearTimeout(timer);
    };
  }, [count, countdownStepMs]);

  const racing = count === null;
  useEffect(() => {
    if (!racing) return undefined;
    // Rebuilt from its numbers: the effect must restart for a different board and never for a new object.
    const board: BoardConfig = { width, height, mineCount };
    const current = (latest.current.createSession ?? defaultCreateSession)(board, seed);
    current.start();
    const ghost = new GhostPlayer(ghostLog);
    let timer: ReturnType<typeof setInterval> | undefined;
    let reported = false;

    const sync = (): void => {
      const view = current.view();
      const stuck = current.isStuck();
      const youEnded = view.status === 'won' || view.status === 'lost';
      const elapsedMs = current.elapsedMs();
      // When the player's own game has ended the ghost plays to its end: a slower win is a loss on time.
      const ghostView = stripLayout(ghost.advanceTo(youEnded ? Infinity : elapsedMs));
      setSnapshot({ view, elapsedMs, ghostView });
      // The ghost has won the race only once the clock is past its finish: a player who finishes in the very
      // millisecond of the ghost ties it, and the timer must not end the race before that click is read.
      const ghostFinishedAt = ghost.result()?.timeMs;
      const ghostFirst = ghostFinishedAt !== undefined && elapsedMs > ghostFinishedAt;
      if (!youEnded && !stuck && !ghostFirst) return;

      clearInterval(timer);
      timer = undefined;
      if (reported) return;
      reported = true;
      // The ghost's result is its whole run, however early the race ended (a stuck player, say).
      ghost.advanceTo(Infinity);
      const ghostResult = ghostPlayerResult(ghost);
      const record = youEnded ? current.result() : undefined;
      const you =
        record === undefined ? unfinishedResult(view, ghostResult.threeBV) : playerResultOf(record);
      latest.current.onFinish(
        {
          presetId: latest.current.mode.preset,
          seed,
          outcome: latest.current.mode.decide([you, ghostResult]),
          you,
          ghost: ghostResult,
          view,
          stuck,
        },
        record === undefined ? undefined : current.replayLog(),
      );
    };

    const unsubscribe = current.subscribe(sync);
    // Words for the live region come from the player's own events only: no mine position (D-14).
    const unsubscribeSpeech = current.subscribe((event) => {
      announceRef.current(describeEvent(event, width));
    });
    setSession(current);
    timer = setInterval(sync, CLOCK_TICK_MS);
    sync();

    return () => {
      clearInterval(timer);
      unsubscribe();
      unsubscribeSpeech();
      current.dispose();
    };
  }, [racing, width, height, mineCount, seed, ghostLog]);

  // Mouse and keyboard, as on the play screen: the controller needs the session, the renderer and the canvas.
  useEffect(() => {
    if (session === null || renderer === null || canvas === null) return undefined;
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

  const ghostTime = ghostLog.commands.at(-1)?.t;
  return (
    <section aria-label="Ghost race" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 ref={heading} tabIndex={-1} className={SCREEN_HEADING}>
            Race your ghost
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            {presetName}, {describeBoard(config)}
            {ghostTime === undefined ? '' : `. Your ghost: ${formatDuration(ghostTime)}.`}
          </p>
        </div>
        {racing && (
          <dl className="flex gap-3">
            <Readout label="Time" value={formatClock(snapshot?.elapsedMs ?? 0)} />
            <Readout
              label="Mines left"
              value={String(snapshot?.view.minesRemaining ?? mineCount)}
            />
          </dl>
        )}
      </div>

      {!racing && (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-cell-hidden bg-raised px-4 py-12">
          <p className="text-ink-muted">Race starts in</p>
          <p data-testid="countdown" aria-hidden="true" className="text-8xl font-bold tabular-nums">
            {count}
          </p>
        </div>
      )}

      {racing && snapshot !== null && (
        <>
          <div className="flex flex-col gap-2">
            <Lane
              name="You"
              cleared={snapshot.view.revealedCount}
              total={totalSafe}
              fill="bg-accent"
            />
            <Lane
              name="Your ghost"
              cleared={snapshot.ghostView.revealedCount}
              total={totalSafe}
              fill="bg-ink-muted"
            />
          </div>
          <BoardCanvas
            view={snapshot.view}
            onRenderer={setRenderer}
            onCanvas={setCanvas}
            interactive
            canvasId={PLAY_BOARD_ID}
            describedBy={PLAY_BOARD_HELP_ID}
          />
          <div className="mx-auto max-w-full">
            <p aria-hidden="true" className="mb-1 text-center text-sm text-ink-muted">
              Your ghost’s board
            </p>
            <div
              className="max-w-full"
              // Small: 16 pixel cells, the smallest the renderer draws. The wrapper's width sets the cell size.
              style={{ width: `${width * 17}px` }}
            >
              <BoardCanvas
                view={snapshot.ghostView}
                label={`Your ghost’s board, ${width} by ${height}`}
                {...(props.createMiniRenderer === undefined
                  ? {}
                  : { createRenderer: props.createMiniRenderer })}
              />
            </div>
          </div>
        </>
      )}
      <p id={PLAY_BOARD_HELP_ID} className="sr-only">
        Arrow keys move around the board. Space reveals a cell, F flags it, C or Enter chords. The
        race ends when you finish or your ghost does.
      </p>

      <div>
        <button type="button" className={SECONDARY_BUTTON} onClick={onMenu}>
          Leave race
        </button>
      </div>
    </section>
  );
}
