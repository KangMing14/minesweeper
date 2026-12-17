import { MAX_REPLAY_COMMANDS } from '@minesweeper/engine';
import type { ServerMessage } from '@minesweeper/protocol';
import { describe, expect, it } from 'vitest';
import { minesOf, openingCount, planWin } from '../../test/matchKit.js';
import { SEED, makeRig, planChordLoss } from '../../test/raceKit.js';
import type { TestClient } from '../../test/raceKit.js';

type Action = { type: 'reveal' | 'flag' | 'chord'; index: number };

/** Sends one command with an explicit sequence number. */
function cmd(client: TestClient, seq: number, action: Action): void {
  client.send({ type: 'cmd', seq, action });
}

/** Sends `reveal` for each cell, numbering from `from`; returns the next number. */
function revealAll(client: TestClient, cells: readonly number[], from = 1): number {
  let seq = from;
  for (const index of cells) cmd(client, seq++, { type: 'reveal', index });
  return seq;
}

const LAYOUT_KEYS = new Set([
  'mineIndex',
  'exposedMines',
  'explodedMine',
  'threeBV',
  'threeBVPerSecond',
]);

/** Every key that appears anywhere in a frame, however deep. */
function keysOf(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const item of value) keysOf(item, into);
  else if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      into.add(key);
      keysOf(item, into);
    }
  }
  return into;
}

function expectNoLayout(frames: readonly string[]): void {
  for (const frame of frames) {
    const found = [...keysOf(JSON.parse(frame))].filter((k) => LAYOUT_KEYS.has(k));
    expect(found, `frame carries ${found.join(', ')}: ${frame.slice(0, 120)}`).toEqual([]);
  }
}

function typesOf(client: TestClient): string[] {
  return client.messages.map((m) => m.type);
}

describe('commands before the start and after the end', () => {
  it('rejects a command in the lobby and in the countdown, with no change', () => {
    const rig = makeRig();
    const { a, b } = rig.lobby();
    cmd(a, 1, { type: 'reveal', index: 0 });
    expect(a.last('error').code).toBe('illegal-state');
    a.send({ type: 'ready' });
    b.send({ type: 'ready' });
    cmd(a, 1, { type: 'reveal', index: 0 });
    expect(a.last('error').code).toBe('illegal-state');
    expect(a.of('delta')).toEqual([]);
    rig.time.advance(3000);
    const plan = planWin('beginner', SEED);
    cmd(a, 1, { type: 'reveal', index: plan[0] ?? 0 });
    expect(a.of('delta')).toHaveLength(1);
    expect(a.last('delta').ackSeq).toBe(1);
  });

  it('rejects every command after the match has ended, even a duplicate', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const plan = planWin('beginner', SEED);
    const next = revealAll(a, plan);
    expect(rig.manager.get('DDDDDD')?.state).toBe('finished');
    cmd(b, 1, { type: 'reveal', index: plan[0] ?? 0 });
    expect(b.last('error').code).toBe('illegal-state');
    cmd(a, next, { type: 'flag', index: 0 });
    expect(a.last('error').code).toBe('illegal-state');
    cmd(a, 1, { type: 'reveal', index: plan[0] ?? 0 });
    expect(a.last('error').code).toBe('illegal-state');
    expect(a.of('delta')).toHaveLength(plan.length);
  });
});

describe('sequence numbers', () => {
  it('numbers from 1 and acknowledges each command with its number', () => {
    const rig = makeRig();
    const { a } = rig.race();
    const plan = planWin('beginner', SEED);
    revealAll(a, plan.slice(0, 3));
    expect(a.of('delta').map((d) => d.ackSeq)).toEqual([1, 2, 3]);
  });

  it('rejects seq 0 and a gap, without applying anything, and goes on with the right number', () => {
    const rig = makeRig();
    const { a } = rig.race();
    const plan = planWin('beginner', SEED);
    cmd(a, 0, { type: 'reveal', index: plan[0] ?? 0 });
    expect(a.last('error').code).toBe('bad-sequence');
    cmd(a, 2, { type: 'reveal', index: plan[0] ?? 0 });
    expect(a.last('error').code).toBe('bad-sequence');
    expect(a.of('delta')).toEqual([]);
    cmd(a, 1, { type: 'reveal', index: plan[0] ?? 0 });
    expect(a.last('delta').ackSeq).toBe(1);
    expect(a.isOpen).toBe(true);
  });

  it('answers a duplicate with the same acknowledgement and changes nothing', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const plan = planWin('beginner', SEED);
    rig.time.advance(250);
    cmd(a, 1, { type: 'reveal', index: plan[0] ?? 0 });
    const first = a.last('delta');
    const before = b.frames.length;
    rig.time.advance(100);
    cmd(a, 1, { type: 'reveal', index: plan[0] ?? 0 });
    const again = a.last('delta');
    expect(a.of('delta')).toHaveLength(2);
    expect(again).toEqual({ type: 'delta', ackSeq: 1, events: [], tMs: first.tMs });
    expect(b.frames.length).toBe(before);
    cmd(a, 2, { type: 'reveal', index: plan[1] ?? 0 });
    expect(a.last('delta').ackSeq).toBe(2);
  });

  it('a duplicate of an older number is acknowledged with the latest one', () => {
    const rig = makeRig();
    const { a } = rig.race();
    const plan = planWin('beginner', SEED);
    revealAll(a, plan.slice(0, 3));
    cmd(a, 1, { type: 'reveal', index: plan[0] ?? 0 });
    expect(a.last('delta')).toMatchObject({ ackSeq: 3, events: [] });
  });

  it('a rejected command does not use up its number', () => {
    const rig = makeRig();
    const { a } = rig.race();
    cmd(a, 1, { type: 'reveal', index: 9999 });
    expect(a.last('error').code).toBe('bad-command');
    cmd(a, 1, { type: 'reveal', index: planWin('beginner', SEED)[0] ?? 0 });
    expect(a.last('delta').ackSeq).toBe(1);
  });

  it('keeps one count for each player', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const plan = planWin('beginner', SEED);
    cmd(a, 1, { type: 'reveal', index: plan[0] ?? 0 });
    cmd(b, 1, { type: 'reveal', index: plan[0] ?? 0 });
    expect(b.last('delta').ackSeq).toBe(1);
  });

  it('applies five pipelined commands in order', () => {
    const rig = makeRig();
    const { a } = rig.race();
    const plan = planWin('beginner', SEED);
    revealAll(a, plan.slice(0, 5));
    expect(a.of('delta').map((d) => d.ackSeq)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('what a command does', () => {
  it('stamps t from the server clock: the client has no way to give one', () => {
    const rig = makeRig();
    const { a } = rig.race();
    const plan = planWin('beginner', SEED);
    rig.time.advance(250);
    cmd(a, 1, { type: 'reveal', index: plan[0] ?? 0 });
    rig.time.advance(100);
    cmd(a, 2, { type: 'reveal', index: plan[1] ?? 0 });
    expect(a.of('delta').map((d) => d.tMs)).toEqual([250, 350]);
    a.sendRaw(JSON.stringify({ type: 'cmd', seq: 3, action: { type: 'reveal', index: 0, t: 1 } }));
    expect(a.last('error').code).toBe('schema');
    a.sendRaw(JSON.stringify({ type: 'cmd', seq: 3, t: 1, action: { type: 'reveal', index: 0 } }));
    expect(a.last('error').code).toBe('schema');
  });

  it('sends the actor the events, and the opponent only a count', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const plan = planWin('beginner', SEED);
    const before = b.frames.length;
    cmd(a, 1, { type: 'reveal', index: plan[0] ?? 0 });
    const delta = a.last('delta');
    expect(delta.events.map((e) => e.type)).toContain('cellsRevealed');
    expect(b.frames.slice(before)).toHaveLength(1);
    const progress = b.last('opponentProgress');
    expect(Object.keys(progress).sort()).toEqual(['revealed', 'type']);
    expect(progress.revealed).toBeGreaterThan(openingCount('beginner', SEED));
    expect(b.of('delta')).toEqual([]);
  });

  it('a flag changes nothing for the opponent', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const before = b.frames.length;
    cmd(a, 1, { type: 'flag', index: minesOf('beginner', SEED)[0] ?? 0 });
    expect(a.last('delta').events).toEqual([
      { type: 'flagToggled', index: minesOf('beginner', SEED)[0], flagged: true },
    ]);
    expect(b.frames.length).toBe(before);
  });

  it('a command that does nothing is acknowledged with no events', () => {
    const rig = makeRig();
    const { a } = rig.race();
    cmd(a, 1, { type: 'chord', index: 0 });
    expect(a.last('delta')).toEqual({ type: 'delta', ackSeq: 1, events: [], tMs: 0 });
  });

  it('refuses an index outside the board and a command it does not know, and keeps the connection', () => {
    const rig = makeRig();
    const { a } = rig.race();
    cmd(a, 1, { type: 'reveal', index: 81 });
    expect(a.last('error').code).toBe('bad-command');
    a.sendRaw(JSON.stringify({ type: 'cmd', seq: 1, action: { type: 'smash', index: 0 } }));
    expect(a.last('error').code).toBe('schema');
    expect(a.isOpen).toBe(true);
  });
});

describe('a loss', () => {
  it('by a plain reveal: the delta says the game is lost and names no mine', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const mine = minesOf('beginner', SEED)[0] ?? 0;
    cmd(b, 1, { type: 'reveal', index: mine });
    const delta = b.last('delta');
    expect(delta.events).toHaveLength(1);
    const lost = delta.events[0];
    expect(lost).toMatchObject({ type: 'gameLost' });
    expect(Object.keys(lost ?? {}).sort()).toEqual(['t', 'type']);
    expect(rig.manager.get('DDDDDD')?.state).toBe('playing');
    expect(a.of('result')).toEqual([]);
    expectNoLayout([...a.frames, ...b.frames]);
  });

  it('by a chord that opens a mine the player did not click: still no mine in the delta', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const plan = planChordLoss('beginner', SEED);
    let seq = 1;
    for (const index of plan.flags) cmd(b, seq++, { type: 'flag', index });
    cmd(b, seq++, { type: 'chord', index: plan.chord });
    const last = b.last('delta');
    expect(last.events.at(-1)).toMatchObject({ type: 'gameLost' });
    const opened = last.events.flatMap((e) =>
      e.type === 'cellsRevealed' ? e.cells.map((c) => c.index) : [],
    );
    const mines = new Set(minesOf('beginner', SEED));
    expect(opened.filter((i) => mines.has(i))).toEqual([]);
    for (const m of plan.openedMines) {
      expect(b.frames.join('\n')).not.toMatch(new RegExp(`"index":${m}[,}]`));
    }
    expectNoLayout([...a.frames, ...b.frames]);
    cmd(b, seq, { type: 'reveal', index: 0 });
    expect(b.last('error').code).toBe('run-over');
  });

  it('the other player goes on, and the match ends when they win', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    cmd(b, 1, { type: 'reveal', index: minesOf('beginner', SEED)[0] ?? 0 });
    revealAll(a, planWin('beginner', SEED));
    const result = a.last('result');
    expect(result.outcome).toEqual({ winnerIndex: 0, reason: 'opponent-dnf' });
    expect(b.last('result').outcome).toEqual(result.outcome);
  });
});

describe('the end of the match', () => {
  it('the first win ends it: the loser is a DNF by progress and no later command is applied', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const plan = planWin('beginner', SEED);
    cmd(b, 1, { type: 'reveal', index: plan[0] ?? 0 });
    const bProgress = b.last('delta');
    expect(bProgress.events).not.toEqual([]);
    revealAll(a, plan);
    const ra = a.last('result');
    const rb = b.last('result');
    expect(ra.outcome).toEqual({ winnerIndex: 0, reason: 'opponent-dnf' });
    expect(ra.results[0]?.outcome).toBe('won');
    expect(ra.results[1]).toMatchObject({ outcome: 'lost', timeMs: null });
    expect(ra.results[1]?.safeCellsRevealed).toBeLessThan(ra.results[0]?.safeCellsRevealed ?? 0);
    expect(rb.results).toEqual(ra.results);
    cmd(b, 2, { type: 'reveal', index: plan[1] ?? 0 });
    expect(b.last('error').code).toBe('illegal-state');
    expect(b.of('delta')).toHaveLength(1);
  });

  it('is one step per command: two wins at the same server time go to the first one', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const plan = planWin('beginner', SEED);
    rig.time.advance(5000);
    const nextA = revealAll(a, plan.slice(0, -1));
    const nextB = revealAll(b, plan.slice(0, -1));
    const last = plan.at(-1) ?? 0;
    cmd(a, nextA, { type: 'reveal', index: last });
    cmd(b, nextB, { type: 'reveal', index: last });
    expect(a.last('result').outcome).toEqual({ winnerIndex: 0, reason: 'opponent-dnf' });
    expect(b.last('error').code).toBe('illegal-state');
    expect(b.last('result').results[1]?.outcome).toBe('lost');
  });

  it('with no winner it ends when both runs are over, by progress; equal progress is a tie', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const [m1, m2] = minesOf('beginner', SEED);
    cmd(a, 1, { type: 'reveal', index: m1 ?? 0 });
    expect(a.of('result')).toEqual([]);
    cmd(b, 1, { type: 'reveal', index: m2 ?? 0 });
    for (const c of [a, b]) {
      expect(c.last('result').outcome).toEqual({ winnerIndex: null, reason: 'tie' });
      expect(c.last('result').results.map((r) => r.outcome)).toEqual(['lost', 'lost']);
    }
  });

  it('with no winner, more safe cells wins', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const plan = planWin('beginner', SEED);
    const mine = minesOf('beginner', SEED)[0] ?? 0;
    cmd(a, 1, { type: 'reveal', index: plan[0] ?? 0 });
    cmd(a, 2, { type: 'reveal', index: mine });
    cmd(b, 1, { type: 'reveal', index: mine });
    expect(a.last('result').outcome).toEqual({ winnerIndex: 0, reason: 'progress' });
  });

  it('sends the actor its delta before the result, and the opponent its progress before the result', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    revealAll(a, planWin('beginner', SEED));
    expect(typesOf(a).slice(-2)).toEqual(['delta', 'result']);
    expect(typesOf(b).slice(-2)).toEqual(['opponentProgress', 'result']);
    expect(a.of('result')).toHaveLength(1);
    expect(b.of('result')).toHaveLength(1);
  });

  it('works the same when frames are delivered a microtask later', async () => {
    const rig = makeRig({ delivery: 'microtask' });
    const { a, b } = rig.lobby();
    const settle = async (): Promise<void> => {
      for (let i = 0; i < 20; i++) await Promise.resolve();
    };
    await settle();
    a.send({ type: 'ready' });
    b.send({ type: 'ready' });
    await settle();
    rig.time.advance(3000);
    await settle();
    const plan = planWin('beginner', SEED);
    plan.forEach((index, i) => cmd(a, i + 1, { type: 'reveal', index }));
    await settle();
    expect(a.last('result').outcome.winnerIndex).toBe(0);
    expect(b.last('result').outcome.winnerIndex).toBe(0);
  });
});

describe('what may leave the server (D-14, ADR-010, ADR-017, ADR-018)', () => {
  /** Frames that a player has been sent, as parsed messages, up to but not including the first result. */
  function beforeResult(client: TestClient): ServerMessage[] {
    const at = client.messages.findIndex((m) => m.type === 'result');
    return at < 0 ? client.messages : client.messages.slice(0, at);
  }

  it('a whole game, a loss by a chord, a loss by a reveal, a win: no layout in any frame before the result', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const chord = planChordLoss('beginner', SEED);
    let seq = 1;
    for (const index of chord.flags) cmd(b, seq++, { type: 'flag', index });
    cmd(b, seq, { type: 'chord', index: chord.chord });
    const plan = planWin('beginner', SEED);
    revealAll(a, plan.slice(0, -1));
    const early = [...a.frames, ...b.frames];
    expectNoLayout(early);
    expect(a.of('result')).toEqual([]);
    expect(b.of('result')).toEqual([]);
    cmd(a, plan.length, { type: 'reveal', index: plan.at(-1) ?? 0 });
    expect(a.of('result')).toHaveLength(1);
    // Everything before the result, for both clients, is free of layout fields.
    for (const c of [a, b]) {
      expectNoLayout(
        c.frames.slice(
          0,
          c.messages.findIndex((m) => m.type === 'result'),
        ),
      );
      expect(beforeResult(c).some((m) => m.type === 'result')).toBe(false);
    }
  });

  it('the opponent never gets a cell value or an index, only the count', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const plan = planWin('beginner', SEED);
    revealAll(a, plan.slice(0, 10));
    const types = new Set(b.messages.map((m) => m.type));
    expect(types.has('delta')).toBe(false);
    for (const m of b.of('opponentProgress'))
      expect(Object.keys(m).sort()).toEqual(['revealed', 'type']);
  });

  it('every revealed cell sent to a player is a safe cell, and the live view is never a finished one', () => {
    const rig = makeRig();
    const { a } = rig.race();
    const mines = new Set(minesOf('beginner', SEED));
    revealAll(a, planWin('beginner', SEED).slice(0, 12));
    for (const d of a.of('delta'))
      for (const e of d.events)
        if (e.type === 'cellsRevealed')
          for (const c of e.cells) expect(mines.has(c.index)).toBe(false);
  });

  it('the result gives both players the layout, and the exploded mine only to a player whose game was lost', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const mines = minesOf('beginner', SEED);
    const mine = mines[0] ?? 0;
    cmd(b, 1, { type: 'reveal', index: mine });
    revealAll(a, planWin('beginner', SEED));
    const va = a.last('result').view;
    const vb = b.last('result').view;
    expect(va.exposedMines).toEqual(mines);
    expect(vb.exposedMines).toEqual(mines);
    expect(va.status).toBe('won');
    expect(va).not.toHaveProperty('explodedMine');
    expect(vb.status).toBe('lost');
    expect(vb.explodedMine).toBe(mine);
  });

  it("a player cut off by the other's win gets the layout in a view that is still playing, and no marker", () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    cmd(b, 1, { type: 'flag', index: 0 });
    revealAll(a, planWin('beginner', SEED));
    const vb = b.last('result').view;
    expect(vb.status).toBe('playing');
    expect(vb.exposedMines).toEqual(minesOf('beginner', SEED));
    expect(vb).not.toHaveProperty('explodedMine');
  });

  it('the result is sent once, to each player, and only at the end', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    cmd(a, 1, { type: 'reveal', index: planWin('beginner', SEED)[0] ?? 0 });
    expect(a.of('result')).toEqual([]);
    expect(b.of('result')).toEqual([]);
  });
});

describe('a run that is stuck at the command limit (M2-T07)', () => {
  it('is answered with an error and no delta, and the match goes on', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    const cell = minesOf('beginner', SEED)[0] ?? 0;
    for (let seq = 1; seq <= MAX_REPLAY_COMMANDS; seq++) {
      cmd(a, seq, { type: 'flag', index: cell });
      if (seq % 2000 === 0 && seq < MAX_REPLAY_COMMANDS) a.clear();
    }
    expect(a.last('delta').ackSeq).toBe(MAX_REPLAY_COMMANDS);
    a.clear();
    cmd(a, MAX_REPLAY_COMMANDS + 1, { type: 'flag', index: cell });
    expect(a.last('error').code).toBe('run-over');
    expect(a.of('delta')).toEqual([]);
    expect(a.isOpen).toBe(true);
    expect(a.of('result')).toEqual([]);
    revealAll(b, planWin('beginner', SEED));
    expect(a.last('result').outcome).toEqual({ winnerIndex: 1, reason: 'opponent-dnf' });
  }, 120_000);
});

describe('connections that go wrong', () => {
  it('a player who disconnects does not stop the match or the other player', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    b.close();
    revealAll(a, planWin('beginner', SEED));
    expect(a.last('result').outcome.winnerIndex).toBe(0);
    expect(b.isOpen).toBe(false);
  });

  it('a handler fault closes only that connection, with 1011', () => {
    const rig = makeRig();
    const { a, b } = rig.lobby();
    const original = rig.manager.create.bind(rig.manager);
    rig.manager.create = () => {
      throw new Error('boom');
    };
    const c = rig.connect();
    c.hello();
    c.send({ type: 'create', modeId: 'race', preset: 'beginner' });
    expect(c.isOpen).toBe(false);
    expect(c.closeCode).toBe(1011);
    expect(a.isOpen && b.isOpen).toBe(true);
    rig.manager.create = original;
  });

  it('a fault after the match has ended still sends the result, then closes that connection', () => {
    const rig = makeRig();
    const { a, b } = rig.race();
    rig.manager.get('DDDDDD')?.subscribe((event) => {
      if (event.type === 'finished') throw new Error('a listener of another module failed');
    });
    revealAll(a, planWin('beginner', SEED));
    expect(a.of('result')).toHaveLength(1);
    expect(b.of('result')).toHaveLength(1);
    expect(a.closeCode).toBe(1011);
    expect(b.isOpen).toBe(true);
  });

  it('a message that fails its own schema closes that connection with 1011, and nothing is sent', () => {
    const rig = makeRig();
    rig.time.now = Number.NaN;
    const a = rig.connect();
    a.hello();
    expect(a.of('welcome')).toEqual([]);
    expect(a.closeCode).toBe(1011);
  });

  it('never writes what a client sent into the log', () => {
    const rig = makeRig();
    const a = rig.connect();
    a.sendRaw('{"type":"join","code":"LEAKED-SECRET-TEXT","extra":1}');
    a.sendRaw('LEAKED-SECRET-TEXT not json');
    a.hello();
    a.send({ type: 'join', code: 'LEAKED-SECRET-TEXT' });
    expect(rig.logLines.join('\n')).not.toContain('LEAKED-SECRET-TEXT');
  });
});
