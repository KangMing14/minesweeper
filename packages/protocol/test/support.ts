// Test support for the protocol package (M5-T01): real engine data and one valid sample of every message, so
// the schema tests check what the engine really produces and not a hand-made look-alike. Nothing here is public.
import type { BoardConfig, GameView, ReplayLog } from '@minesweeper/engine';
import { PRESETS, SeededBoardGenerator, createGame } from '@minesweeper/engine';

/** The board and seed used by every sample: a beginner board whose opening is not a whole-board win. */
export const CONFIG: BoardConfig = PRESETS.beginner;
/** The seed of the sample board. */
export const SEED = 7;

/** A mine of the sample board and every cell that is not a mine, from the engine's own generator. */
export function sampleBoard(): {
  readonly mines: readonly number[];
  readonly safe: readonly number[];
} {
  const { board } = new SeededBoardGenerator().generate(CONFIG, SEED);
  const mines: number[] = [];
  const safe: number[] = [];
  for (let i = 0; i < CONFIG.width * CONFIG.height; i++) (board.isMine(i) ? mines : safe).push(i);
  return { mines, safe };
}

/** A game that has just been created: status `'ready'`, no layout. */
export function liveView(): GameView {
  return createGame(CONFIG, SEED).view();
}

/** The view of a lost game: it has `exposedMines` and `explodedMine`. */
export function lostView(): GameView {
  const game = createGame(CONFIG, SEED);
  const mine = sampleBoard().mines[0];
  if (mine === undefined) throw new Error('sample board has no mine');
  game.apply({ type: 'reveal', index: mine, t: 10 });
  return game.view();
}

/** A won game, played cell by cell, with its replay log. */
export function wonGame(): { readonly view: GameView; readonly log: ReplayLog } {
  const game = createGame(CONFIG, SEED);
  let t = 0;
  game.apply({ type: 'flag', index: sampleBoard().mines[0] ?? 0, t: (t += 1) });
  for (const index of sampleBoard().safe) game.apply({ type: 'reveal', index, t: (t += 3) });
  return {
    view: game.view(),
    log: { version: 1, config: CONFIG, seed: SEED, commands: game.log() },
  };
}

/** A game that was cut off by the other player's win: engine status `'playing'`, layout from the match board. */
export function cutOffView(): GameView {
  const game = createGame(CONFIG, SEED);
  game.apply({ type: 'reveal', index: sampleBoard().safe[40] ?? 0, t: 5 });
  return { ...game.view(), exposedMines: sampleBoard().mines };
}

/** One valid message of every client type, as plain data. */
export function clientSamples(): Record<string, unknown> {
  return {
    hello: { type: 'hello', protocol: 1 },
    helloResume: { type: 'hello', protocol: 1, resumeToken: 'resume-token-123' },
    create: { type: 'create', modeId: 'race', preset: 'intermediate' },
    join: { type: 'join', code: 'ABC234' },
    ready: { type: 'ready' },
    cmd: { type: 'cmd', seq: 1, action: { type: 'reveal', index: 12 } },
  };
}

/** One valid message of every server type, as plain data. */
export function serverSamples(): Record<string, unknown> {
  return {
    welcome: {
      type: 'welcome',
      playerId: 'p1',
      resumeToken: 'resume-token-123',
      serverTimeMs: 1234567.5,
    },
    lobby: {
      type: 'lobby',
      code: 'ABC234',
      players: [
        { id: 'p1', ready: true },
        { id: 'p2', ready: false },
      ],
    },
    countdown: { type: 'countdown', startsAtServerMs: 1234600 },
    started: { type: 'started', config: CONFIG, startedAtServerMs: 1234600, view: liveView() },
    delta: {
      type: 'delta',
      ackSeq: 3,
      tMs: 120,
      events: [
        { type: 'cellsRevealed', cells: [{ index: 3, value: 1 }] },
        { type: 'flagToggled', index: 4, flagged: true },
        { type: 'gameLost', t: 120 },
        { type: 'gameWon', t: 121 },
      ],
    },
    opponentProgress: { type: 'opponentProgress', revealed: 14 },
    result: {
      type: 'result',
      outcome: { winnerIndex: 0, reason: 'opponent-dnf' },
      results: [
        { outcome: 'won', timeMs: 1200, safeCellsRevealed: 71, threeBV: 30 },
        { outcome: 'lost', timeMs: null, safeCellsRevealed: 12, threeBV: 30 },
      ],
      view: lostView(),
    },
    error: { type: 'error', code: 'bad-seq', message: 'The command number was not the next one.' },
  };
}

/** Deep copy of plain data, so a test can edit a sample without touching the next test's. */
export function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
