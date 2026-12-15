import type { BoardConfig, GameMode, MatchOutcome, PlayerResult } from '@minesweeper/engine';
import { RaceMode, createGame } from '@minesweeper/engine';
import { describe, expect, it } from 'vitest';
import { FakeTime, minesOf, openingCount, planWin } from '../../test/matchKit.js';
import { MatchError } from './errors.js';
import type { MatchErrorCode } from './errors.js';
import { Match } from './match.js';
import type { MatchEvent } from './types.js';

const SEED = 4242;
const COUNTDOWN_MS = 3000;

function setup(overrides: { mode?: GameMode; countdownMs?: number } = {}) {
  const time = new FakeTime();
  const match = new Match({
    code: 'ABC234',
    mode: overrides.mode ?? new RaceMode('beginner'),
    seed: SEED,
    clock: time,
    timers: time,
    countdownMs: overrides.countdownMs ?? COUNTDOWN_MS,
  });
  const events: MatchEvent[] = [];
  match.subscribe((event) => events.push(event));
  return { time, match, events };
}

/** Two players join and ready up, and the countdown runs out: the match is playing. */
function startPlaying(overrides: Parameters<typeof setup>[0] = {}) {
  const s = setup(overrides);
  s.match.join({ id: 'A' });
  s.match.join({ id: 'B' });
  s.match.ready('A');
  s.match.ready('B');
  s.time.advance(overrides.countdownMs ?? COUNTDOWN_MS);
  return s;
}

function expectCode(fn: () => unknown, code: MatchErrorCode): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(MatchError);
    expect((error as MatchError).code).toBe(code);
    return;
  }
  throw new Error(`expected a MatchError with code ${code}, nothing was thrown`);
}

const reveal = (index: number) => ({ type: 'reveal' as const, index });
const WIN = planWin('beginner', SEED);
const MINES = minesOf('beginner', SEED);
const OPENING = openingCount('beginner', SEED);

/** A mode whose board the opening clears, so both players have won at creation (M2-T03). */
class ClearedMode implements GameMode {
  readonly id = 'race' as const;
  readonly displayName = 'Cleared';
  readonly #race = new RaceMode('beginner');
  boardConfig(): BoardConfig {
    return { width: 3, height: 3, mineCount: 0 };
  }
  createGame(seed: number) {
    return createGame(this.boardConfig(), seed);
  }
  playerResult(game: Parameters<RaceMode['playerResult']>[0], forfeited?: boolean): PlayerResult {
    return this.#race.playerResult(game, forfeited);
  }
  decide(results: readonly PlayerResult[]): MatchOutcome {
    return this.#race.decide(results);
  }
}

describe('Match: the lobby', () => {
  it('starts empty in the lobby', () => {
    const { match } = setup();
    expect(match.code).toBe('ABC234');
    expect(match.state).toBe('lobby');
    expect(match.players).toEqual([]);
    expect(match.startsAtServerMs).toBeUndefined();
    expect(match.startedAtServerMs).toBeUndefined();
    expect(match.config).toEqual({ width: 9, height: 9, mineCount: 10 });
  });

  it('lists the players in join order and tells listeners', () => {
    const { match, events } = setup();
    match.join({ id: 'A' });
    match.join({ id: 'B' });
    expect(match.players).toEqual([
      { id: 'A', ready: false },
      { id: 'B', ready: false },
    ]);
    expect(events).toEqual([{ type: 'lobby' }, { type: 'lobby' }]);
  });

  it('rejects a third player and a player who is already in', () => {
    const { match } = setup();
    match.join({ id: 'A' });
    match.join({ id: 'B' });
    expectCode(() => match.join({ id: 'C' }), 'match-full');
    expectCode(() => match.join({ id: 'A' }), 'already-joined');
    expect(match.players).toHaveLength(2);
  });

  it('rejects ready from someone who is not in the match', () => {
    const { match } = setup();
    match.join({ id: 'A' });
    expectCode(() => match.ready('Z'), 'unknown-player');
  });

  it('stays in the lobby while only one player is ready, and ready twice is harmless', () => {
    const { match, time, events } = setup();
    match.join({ id: 'A' });
    match.join({ id: 'B' });
    match.ready('A');
    const before = events.length;
    match.ready('A');
    expect(events).toHaveLength(before);
    expect(match.state).toBe('lobby');
    expect(match.players.map((p) => p.ready)).toEqual([true, false]);
    expect(time.liveTimers).toBe(0);
  });

  it('does not start with one player, even if that player is ready', () => {
    const { match } = setup();
    match.join({ id: 'A' });
    match.ready('A');
    expect(match.state).toBe('lobby');
  });

  it('refuses commands and views before the match is playing', () => {
    const { match } = setup();
    match.join({ id: 'A' });
    expectCode(() => match.apply('A', reveal(0)), 'illegal-state');
    expectCode(() => match.liveView('A'), 'illegal-state');
    expectCode(() => match.finalView('A'), 'illegal-state');
    expectCode(() => match.progressOf('A'), 'illegal-state');
    expectCode(() => match.result, 'illegal-state');
  });
});

describe('Match: the countdown', () => {
  it('both ready moves to the countdown and sets the start signal', () => {
    const { match, time, events } = setup();
    match.join({ id: 'A' });
    match.join({ id: 'B' });
    match.ready('A');
    match.ready('B');
    expect(match.state).toBe('countdown');
    expect(match.startsAtServerMs).toBe(time.now + COUNTDOWN_MS);
    expect(events.at(-1)).toEqual({ type: 'countdown', startsAtServerMs: time.now + COUNTDOWN_MS });
    expect(time.liveTimers).toBe(1);
  });

  it('refuses a join, a ready and a command during the countdown', () => {
    const { match } = setup();
    match.join({ id: 'A' });
    match.join({ id: 'B' });
    match.ready('A');
    match.ready('B');
    expectCode(() => match.join({ id: 'C' }), 'match-full');
    expectCode(() => match.join({ id: 'A' }), 'already-joined');
    expectCode(() => match.ready('A'), 'illegal-state');
    expectCode(() => match.apply('A', reveal(0)), 'illegal-state');
  });

  it('starts playing exactly at the start signal, not before', () => {
    const { match, time, events } = setup();
    match.join({ id: 'A' });
    match.join({ id: 'B' });
    match.ready('A');
    match.ready('B');
    const startsAt = match.startsAtServerMs as number;
    time.advance(COUNTDOWN_MS - 1);
    expect(match.state).toBe('countdown');
    time.advance(1);
    expect(match.state).toBe('playing');
    expect(match.startedAtServerMs).toBe(startsAt);
    expect(events.at(-1)).toEqual({ type: 'started', startedAtServerMs: startsAt });
    expect(time.liveTimers).toBe(0);
  });

  it('gives both players the same board with only the free opening revealed', () => {
    const { match } = startPlaying();
    const a = match.liveView('A');
    const b = match.liveView('B');
    expect(a).toEqual(b);
    expect(a.status).toBe('ready');
    expect(a.revealedCount).toBe(OPENING);
    expect(a.width).toBe(9);
  });
});

describe('Match: playing', () => {
  it('stamps t from the server clock, never from the caller', () => {
    const { match, time } = startPlaying();
    time.advance(1234);
    const outcome = match.apply('A', reveal(WIN[0] as number));
    expect(outcome.t).toBe(1234);
    expect(outcome.playerId).toBe('A');
    expect(outcome.ended).toBe(false);
    expect(outcome.progress).toBeGreaterThan(OPENING);
  });

  it('never stamps a t below the player’s last one', () => {
    const { match, time } = startPlaying();
    time.advance(500);
    const first = match.apply('A', { type: 'flag', index: MINES[0] as number });
    time.now -= 100; // a clock that goes backwards
    const second = match.apply('A', { type: 'flag', index: MINES[0] as number });
    expect(first.t).toBe(500);
    expect(second.t).toBe(500);
    expect(second.events).toHaveLength(1);
  });

  it('rejects unknown players and bad commands without changing anything', () => {
    const { match } = startPlaying();
    const before = match.liveView('A');
    expectCode(() => match.apply('Z', reveal(0)), 'unknown-player');
    expectCode(() => match.apply('A', reveal(-1)), 'bad-command');
    expectCode(() => match.apply('A', reveal(81)), 'bad-command');
    expectCode(() => match.apply('A', reveal(1.5)), 'bad-command');
    expectCode(() => match.apply('A', { type: 'explode', index: 0 } as never), 'bad-command');
    expect(match.liveView('A')).toEqual(before);
    expect(match.state).toBe('playing');
  });

  it('answers a command that changes nothing with no events', () => {
    const { match } = startPlaying();
    const opened = match.liveView('A').cells.findIndex((c) => c.state === 'revealed');
    const outcome = match.apply('A', reveal(opened));
    expect(outcome.events).toEqual([]);
  });

  it('reports a player’s own loss without any mine index', () => {
    const { match, time } = startPlaying();
    time.advance(50);
    const outcome = match.apply('A', reveal(MINES[0] as number));
    expect(outcome.events).toEqual([{ type: 'gameLost', t: 50 }]);
    expect(JSON.stringify(outcome)).not.toContain('mineIndex');
    expect(match.state).toBe('playing'); // B is still running
  });

  it('a run that is over takes no more commands, and the other player goes on', () => {
    const { match } = startPlaying();
    match.apply('A', reveal(MINES[0] as number));
    const before = match.liveView('A');
    expectCode(() => match.apply('A', reveal(WIN[0] as number)), 'run-over');
    expect(match.liveView('A')).toEqual(before);
    expect(() => match.apply('B', reveal(WIN[0] as number))).not.toThrow();
  });

  it('keeps the layout out of a player’s live view, also after that player’s own loss', () => {
    const { match } = startPlaying();
    match.apply('A', reveal(MINES[0] as number));
    const view = match.liveView('A');
    expect(view.status).toBe('lost');
    expect(view).not.toHaveProperty('exposedMines');
    expect(view).not.toHaveProperty('explodedMine');
    expectCode(() => match.finalView('A'), 'illegal-state');
    expectCode(() => match.result, 'illegal-state');
  });

  it('reports each player’s progress', () => {
    const { match } = startPlaying();
    expect(match.progressOf('B')).toBe(OPENING);
    const outcome = match.apply('A', reveal(WIN[0] as number));
    expect(match.progressOf('A')).toBe(outcome.progress);
    expect(match.progressOf('B')).toBe(OPENING);
    expectCode(() => match.progressOf('Z'), 'unknown-player');
  });
});

describe('Match: the end (ADR-017)', () => {
  it('the first win ends the match at once; the other run is a DNF by its progress', () => {
    const { match, time, events } = startPlaying();
    match.apply('B', reveal(WIN[0] as number)); // B gets a little way
    const bProgress = match.progressOf('B');
    time.advance(2000);
    let last;
    for (const index of WIN) {
      if (match.state !== 'playing') break;
      last = match.apply('A', reveal(index));
    }
    expect(last?.ended).toBe(true);
    expect(match.state).toBe('finished');
    const { outcome, results } = match.result;
    expect(outcome).toEqual({ winnerIndex: 0, reason: 'opponent-dnf' });
    expect(results[0]).toMatchObject({ outcome: 'won', timeMs: 2000 });
    expect(results[1]).toMatchObject({
      outcome: 'lost',
      timeMs: null,
      safeCellsRevealed: bProgress,
    });
    expect(events.filter((e) => e.type === 'finished')).toHaveLength(1);
  });

  it('the second player can win too, and results are in join order', () => {
    const { match } = startPlaying();
    for (const index of WIN) if (match.state === 'playing') match.apply('B', reveal(index));
    expect(match.result.outcome).toEqual({ winnerIndex: 1, reason: 'opponent-dnf' });
    expect(match.result.results[1]?.outcome).toBe('won');
  });

  it('after the end no command of either player is applied', () => {
    const { match } = startPlaying();
    for (const index of WIN) if (match.state === 'playing') match.apply('A', reveal(index));
    const bBefore = match.liveView('B');
    expectCode(() => match.apply('B', reveal(WIN[1] ?? 0)), 'illegal-state');
    expectCode(() => match.apply('A', reveal(0)), 'illegal-state');
    expect(match.liveView('B')).toEqual(bBefore);
  });

  it('one mine hit with the other run still going stays in Playing', () => {
    const { match } = startPlaying();
    match.apply('A', reveal(MINES[0] as number));
    expect(match.state).toBe('playing');
  });

  it('when both runs end in a mine, more progress wins', () => {
    const { match } = startPlaying();
    match.apply('A', reveal(WIN[0] as number));
    match.apply('A', reveal(MINES[0] as number));
    const outcome = match.apply('B', reveal(MINES[0] as number));
    expect(outcome.ended).toBe(true);
    expect(match.result.outcome).toEqual({ winnerIndex: 0, reason: 'progress' });
    expect(match.result.results.map((r) => r.outcome)).toEqual(['lost', 'lost']);
  });

  it('equal progress is a draw', () => {
    const { match } = startPlaying();
    match.apply('A', reveal(MINES[0] as number));
    match.apply('B', reveal(MINES[0] as number));
    expect(match.result.outcome).toEqual({ winnerIndex: null, reason: 'tie' });
  });

  it('a stuck run is over and unfinished; it never ends the match by itself', () => {
    const { match } = startPlaying();
    const cell = MINES[0] as number;
    match.apply('A', reveal(WIN[0] as number));
    for (let i = 0; i < 99_999; i++) match.apply('A', { type: 'flag', index: cell });
    expect(match.state).toBe('playing');
    expectCode(() => match.apply('A', { type: 'flag', index: cell }), 'run-over');
    match.apply('B', reveal(MINES[0] as number));
    expect(match.state).toBe('finished');
    const { outcome, results } = match.result;
    expect(results[0]).toMatchObject({ outcome: 'lost', timeMs: null });
    expect(outcome).toEqual({ winnerIndex: 0, reason: 'progress' });
  });

  it('the command that makes the log exactly the limit can still win, and is then a win and not stuck', () => {
    const { match } = startPlaying();
    const cell = MINES[0] as number;
    const last = WIN.at(-1) as number;
    for (const index of WIN.slice(0, -1)) match.apply('A', reveal(index));
    // Pad the log with flag toggles so that the winning reveal is command number 100,000.
    const padding = 100_000 - WIN.length;
    for (let i = 0; i < padding; i++) match.apply('A', { type: 'flag', index: cell });
    expect(match.state).toBe('playing');
    const outcome = match.apply('A', reveal(last));
    expect(outcome.ended).toBe(true);
    expect(match.result.outcome).toEqual({ winnerIndex: 0, reason: 'opponent-dnf' });
    expect(match.result.results[0]?.outcome).toBe('won');
  });

  it('a board that the opening clears is a draw at the start signal (two wins in one step, rule 2)', () => {
    const { match, events } = startPlaying({ mode: new ClearedMode() });
    expect(match.state).toBe('finished');
    expect(match.result.outcome).toEqual({ winnerIndex: null, reason: 'tie' });
    expect(match.result.results.map((r) => r.timeMs)).toEqual([0, 0]);
    expect(events.map((e) => e.type)).toEqual([
      'lobby',
      'lobby',
      'lobby',
      'lobby',
      'countdown',
      'started',
      'finished',
    ]);
  });
});

describe('Match: what may leave after the end (D-14)', () => {
  it('gives the winner and the cut-off loser the layout from the match’s board', () => {
    const { match } = startPlaying();
    match.apply('B', reveal(WIN[0] as number));
    for (const index of WIN) if (match.state === 'playing') match.apply('A', reveal(index));
    const winner = match.finalView('A');
    const loser = match.finalView('B');
    expect(winner.exposedMines).toEqual(MINES);
    expect(winner.status).toBe('won');
    expect(loser.exposedMines).toEqual(MINES);
    expect(loser.status).toBe('playing'); // cut off, ADR-017
    expect(loser).not.toHaveProperty('explodedMine');
  });

  it('gives a player who hit a mine the exploded mine, at the end and not before', () => {
    const { match } = startPlaying();
    match.apply('A', reveal(MINES[0] as number));
    expectCode(() => match.finalView('A'), 'illegal-state');
    for (const index of WIN) if (match.state === 'playing') match.apply('B', reveal(index));
    const view = match.finalView('A');
    expect(view.status).toBe('lost');
    expect(view.explodedMine).toBe(MINES[0]);
    expect(view.exposedMines).toEqual(MINES);
  });

  it('refuses an unknown player', () => {
    const { match } = startPlaying();
    for (const index of WIN) if (match.state === 'playing') match.apply('A', reveal(index));
    expectCode(() => match.finalView('Z'), 'unknown-player');
  });

  it('still hands out the stripped live view after the end', () => {
    const { match } = startPlaying();
    for (const index of WIN) if (match.state === 'playing') match.apply('A', reveal(index));
    expect(match.liveView('A')).not.toHaveProperty('exposedMines');
  });
});

describe('Match: listeners and disposal', () => {
  it('unsubscribe stops delivery', () => {
    const { match } = setup();
    const seen: MatchEvent[] = [];
    const stop = match.subscribe((e) => seen.push(e));
    match.join({ id: 'A' });
    stop();
    match.join({ id: 'B' });
    expect(seen).toHaveLength(1);
  });

  it('a throwing listener does not stop the others; the first error is rethrown afterwards', () => {
    const { match } = setup();
    const seen: MatchEvent[] = [];
    match.subscribe(() => {
      throw new Error('boom');
    });
    match.subscribe((e) => seen.push(e));
    expect(() => match.join({ id: 'A' })).toThrow('boom');
    expect(seen).toHaveLength(1);
    expect(match.players).toHaveLength(1);
  });

  it('dispose cancels the countdown and makes the match inert', () => {
    const { match, time } = setup();
    match.join({ id: 'A' });
    match.join({ id: 'B' });
    match.ready('A');
    match.ready('B');
    expect(time.liveTimers).toBe(1);
    match.dispose();
    expect(time.liveTimers).toBe(0);
    time.advance(10_000);
    expect(match.state).toBe('countdown');
    expectCode(() => match.join({ id: 'C' }), 'illegal-state');
    expectCode(() => match.ready('A'), 'illegal-state');
    match.dispose(); // twice is fine
  });

  it('dispose while playing leaves no timer and refuses commands', () => {
    const { match, time } = startPlaying();
    match.dispose();
    expect(time.liveTimers).toBe(0);
    expectCode(() => match.apply('A', reveal(WIN[0] as number)), 'illegal-state');
  });
});

describe('Match: construction', () => {
  it.each([0, -1, 1.5, Number.NaN])('rejects a countdown of %s ms', (countdownMs) => {
    const time = new FakeTime();
    expect(
      () =>
        new Match({
          code: 'ABC234',
          mode: new RaceMode('beginner'),
          seed: SEED,
          clock: time,
          timers: time,
          countdownMs,
        }),
    ).toThrow(RangeError);
  });

  it('defaults to a three second countdown', () => {
    const time = new FakeTime();
    const match = new Match({
      code: 'ABC234',
      mode: new RaceMode('beginner'),
      seed: SEED,
      clock: time,
      timers: time,
    });
    match.join({ id: 'A' });
    match.join({ id: 'B' });
    match.ready('A');
    match.ready('B');
    expect((match.startsAtServerMs as number) - time.now).toBe(3000);
  });
});
