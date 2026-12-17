// Test kit for the connection layer (M5-T05): a rig that wires a real `MatchManager` and the connection
// handler to in-memory transports, and a client that records every frame the server sends it, decoded and
// also as raw text (the leak test scans the raw text).
import type { Transport } from '@minesweeper/protocol';
import {
  InMemoryTransport,
  PROTOCOL_VERSION,
  ServerMessageSchema,
  decodeMessage,
  encodeMessage,
} from '@minesweeper/protocol';
import type { ClientMessage, ServerMessage } from '@minesweeper/protocol';
import type { BoardConfig, Game, GameMode, MatchOutcome, PlayerResult } from '@minesweeper/engine';
import { PRESETS, RaceMode, createGame } from '@minesweeper/engine';
import { pino } from 'pino';
import { createConnectionHandler } from '../src/match/connection-handler.js';
import { MatchManager } from '../src/match/match-manager.js';
import { FakeTime, minesOf, scriptedPrng } from './matchKit.js';

/** The seed of the first match that `makeRig` makes; tests work out the board from it with the engine. */
export const SEED = 4242;
/** The countdown of the rig's matches. */
export const COUNTDOWN_MS = 3000;
/** The join code that `scriptedPrng` below makes for the first match: six times index 3 of the alphabet. */
export const CODE = 'DDDDDD';

type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

/** One end of a connection, as a client sees it. */
export class TestClient {
  /** Every frame received, as text. */
  readonly frames: string[] = [];
  /** Every frame received, decoded and checked against the server schema. */
  readonly messages: ServerMessage[] = [];
  /** The close code once the connection has closed. */
  closeCode: number | undefined;
  readonly #transport: Transport;
  /** The id from `welcome`, once received. */
  playerId = '';

  /** Starts recording what `transport` receives. */
  constructor(transport: Transport) {
    this.#transport = transport;
    transport.onMessage((frame) => {
      this.frames.push(frame);
      const decoded = decodeMessage(frame, ServerMessageSchema);
      if (decoded instanceof Error)
        throw new Error(`server sent an invalid frame: ${decoded.message}`);
      this.messages.push(decoded);
      if (decoded.type === 'welcome') this.playerId = decoded.playerId;
    });
    transport.onClose((code) => {
      this.closeCode = code;
    });
  }

  /** Sends a valid message. */
  send(message: ClientMessage): void {
    this.#transport.send(encodeMessage(message));
  }

  /** Sends text as it is, for frames that no valid message produces. */
  sendRaw(frame: string): void {
    this.#transport.send(frame);
  }

  /** Sends `hello` with the current protocol version. */
  hello(): void {
    this.send({ type: 'hello', protocol: PROTOCOL_VERSION });
  }

  /** The received messages of one type, oldest first. */
  of<T extends ServerMessage['type']>(type: T): Of<T>[] {
    return this.messages.filter((m): m is Of<T> => m.type === type);
  }

  /** The latest received message of one type; throws if there is none. */
  last<T extends ServerMessage['type']>(type: T): Of<T> {
    const found = this.of(type).at(-1);
    if (found === undefined) throw new Error(`no ${type} frame received`);
    return found;
  }

  /** Forgets the frames so far (a long test keeps memory small). */
  clear(): void {
    this.frames.length = 0;
    this.messages.length = 0;
  }

  get isOpen(): boolean {
    return this.#transport.isOpen;
  }

  /** Closes the connection from the client's side. */
  close(): void {
    this.#transport.close();
  }
}

/** A race on a 1x1 board with no mine: the opening clears it, so both players have won at `t = 0`. */
export class OneCellMode implements GameMode {
  /** The registry slot of a race. */
  readonly id = 'race' as const;
  /** A name for the log. */
  readonly displayName = 'One cell';
  readonly #race = new RaceMode('beginner');

  /** A single cell with no mine. */
  boardConfig(): BoardConfig {
    return { width: 1, height: 1, mineCount: 0 };
  }

  /** A game that is already won. */
  createGame(seed: number): Game {
    return createGame(this.boardConfig(), seed);
  }

  /** The record of a finished game, as a player result. */
  playerResult(game: Game): PlayerResult {
    const record = game.result();
    if (record === undefined) throw new Error('OneCellMode: the game must be over');
    return {
      outcome: record.outcome,
      timeMs: record.timeMs,
      safeCellsRevealed: record.safeCellsRevealed,
      threeBV: record.threeBV,
    };
  }

  /** The race rules. */
  decide(results: readonly PlayerResult[]): MatchOutcome {
    return this.#race.decide(results);
  }
}

/**
 * A real `MatchManager` and connection handler on a hand-moved clock. `connect()` gives a client wired to the
 * server through in-memory transports; `lobby()` and `race()` bring two clients to those states.
 */
export function makeRig(
  options: {
    delivery?: 'sync' | 'microtask';
    script?: number[];
    createMode?: ConstructorParameters<typeof MatchManager>[0]['createMode'];
  } = {},
) {
  const time = new FakeTime();
  const manager = new MatchManager({
    clock: time,
    timers: time,
    rng: scriptedPrng(options.script ?? [...Array<number>(6).fill(3), SEED]),
    countdownMs: COUNTDOWN_MS,
    ...(options.createMode === undefined ? {} : { createMode: options.createMode }),
  });
  let n = 0;
  const handler = createConnectionHandler({
    manager,
    clock: time,
    newId: () => `P${++n}`,
    newToken: () => `token-${n}`,
  });
  const logLines: string[] = [];
  const log = pino({ level: 'trace' }, { write: (line: string) => void logLines.push(line) });
  const clients: TestClient[] = [];

  /** A new, silent client. */
  function connect(): TestClient {
    const [clientEnd, serverEnd] = InMemoryTransport.pair({ delivery: options.delivery ?? 'sync' });
    const client = new TestClient(clientEnd);
    clients.push(client);
    handler(serverEnd, {
      connectionId: `c${clients.length}`,
      log: log as never,
      origin: undefined,
      remoteAddress: undefined,
    });
    return client;
  }

  /** Two greeted clients in one match, in the lobby: `a` created it, `b` joined. */
  function lobby(preset = 'beginner'): { a: TestClient; b: TestClient } {
    const a = connect();
    const b = connect();
    a.hello();
    b.hello();
    a.send({ type: 'create', modeId: 'race', preset });
    b.send({ type: 'join', code: CODE });
    return { a, b };
  }

  /** Both ready, countdown over: the race is on. */
  function race(preset = 'beginner'): { a: TestClient; b: TestClient } {
    const pair = lobby(preset);
    pair.a.send({ type: 'ready' });
    pair.b.send({ type: 'ready' });
    time.advance(COUNTDOWN_MS);
    return pair;
  }

  return { time, manager, connect, lobby, race, clients, logLines };
}

/** The cells a player must flag and then chord to lose by a chord: one flag is on a safe cell, so the chord opens a mine. */
export interface ChordLossPlan {
  /** Flags to place, in order: `value - 1` mines and one safe neighbor. */
  readonly flags: readonly number[];
  /** The revealed numbered cell to chord. */
  readonly chord: number;
  /** The mines around `chord` that the player did not flag, and so the ones the chord can open. */
  readonly openedMines: readonly number[];
}

/** Worked out from the engine's own board, as `planWin` is: the match is never asked. */
export function planChordLoss(preset: keyof typeof PRESETS, seed: number): ChordLossPlan {
  const config = PRESETS[preset];
  const game = createGame(config, seed);
  const mines = new Set(minesOf(preset, seed));
  const view = game.view();
  for (let i = 0; i < view.cells.length; i++) {
    const cell = view.cells[i];
    if (cell === undefined || cell.state !== 'revealed' || cell.value < 1) continue;
    const x = i % config.width;
    const y = Math.floor(i / config.width);
    const around: number[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if ((dx === 0 && dy === 0) || nx < 0 || ny < 0 || nx >= config.width || ny >= config.height)
          continue;
        around.push(ny * config.width + nx);
      }
    }
    const hiddenSafe = around.filter((n) => !mines.has(n) && view.cells[n]?.state === 'hidden');
    const aroundMines = around.filter((n) => mines.has(n));
    const wrong = hiddenSafe[0];
    if (wrong === undefined || aroundMines.length !== cell.value) continue;
    const flaggedMines = aroundMines.slice(0, cell.value - 1);
    return {
      flags: [...flaggedMines, wrong],
      chord: i,
      openedMines: aroundMines.slice(cell.value - 1),
    };
  }
  throw new Error('planChordLoss: no suitable cell on this board');
}
