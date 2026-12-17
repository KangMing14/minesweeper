// A whole race over real WebSockets, through `createApp` and the connection handler (M5-T05): what the
// in-memory tests cannot show is that the pieces are wired together and that frames survive a real socket.
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { PROTOCOL_VERSION } from '@minesweeper/protocol';
import type { ClientMessage, ServerMessage } from '@minesweeper/protocol';
import { createPrng } from '@minesweeper/engine';
import { planWin } from '../../test/matchKit.js';
import { createApp } from '../app.js';
import type { ServerApp } from '../app.js';
import { SystemClock, systemTimers } from './clock.js';
import { createConnectionHandler } from './connection-handler.js';
import { MatchManager } from './match-manager.js';

const ORIGIN = 'http://localhost:5173';
const apps: ServerApp[] = [];
const managers: MatchManager[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  for (const manager of managers.splice(0)) manager.dispose();
});

class Client {
  readonly messages: ServerMessage[] = [];
  readonly #socket: WebSocket;

  constructor(socket: WebSocket) {
    this.#socket = socket;
    socket.on('message', (data) => {
      this.messages.push(JSON.parse(String(data)) as ServerMessage);
    });
  }

  send(message: ClientMessage): void {
    this.#socket.send(JSON.stringify(message));
  }

  async next<T extends ServerMessage['type']>(
    type: T,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    const deadline = Date.now() + 5000;
    for (;;) {
      const found = this.messages.find(
        (m): m is Extract<ServerMessage, { type: T }> => m.type === type,
      );
      if (found !== undefined) return found;
      if (Date.now() > deadline) throw new Error(`timed out waiting for ${type}`);
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }
}

async function open(port: number): Promise<Client> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, { origin: ORIGIN });
  await new Promise<void>((resolve, reject) => {
    socket.once('open', () => resolve());
    socket.once('error', reject);
  });
  return new Client(socket);
}

describe('a race over real sockets', () => {
  it('goes from hello to a result, with a 50 ms countdown on the real clock', async () => {
    const clock = new SystemClock();
    const seedSource = createPrng(7);
    const manager = new MatchManager({
      clock,
      timers: systemTimers,
      rng: seedSource,
      countdownMs: 50,
    });
    managers.push(manager);
    const app = createApp({
      config: { port: 0, host: '127.0.0.1', allowedOrigins: [ORIGIN], logLevel: 'silent' },
      onConnection: createConnectionHandler({ manager, clock }),
    });
    apps.push(app);
    const { port } = await app.listen();

    const a = await open(port);
    const b = await open(port);
    a.send({ type: 'hello', protocol: PROTOCOL_VERSION });
    b.send({ type: 'hello', protocol: PROTOCOL_VERSION });
    await a.next('welcome');
    await b.next('welcome');
    a.send({ type: 'create', modeId: 'race', preset: 'beginner' });
    const code = (await a.next('lobby')).code;
    b.send({ type: 'join', code });
    await b.next('lobby');
    a.send({ type: 'ready' });
    b.send({ type: 'ready' });
    const started = await a.next('started');
    await b.next('started');
    expect(started.view.revealedCount).toBeGreaterThan(0);

    // The seed is the manager's, so the plan comes from the finished board's mines only after the fact:
    // play by the engine's own plan for the same seed, which the test reads back from the manager's match.
    const match = manager.get(code);
    expect(match?.state).toBe('playing');
    const seed = createPrng(7);
    for (let i = 0; i < 6; i++) seed.nextInt(31); // the code
    const plan = planWin('beginner', seed.nextUint32());
    plan.forEach((index, i) =>
      a.send({ type: 'cmd', seq: i + 1, action: { type: 'reveal', index } }),
    );
    const result = await a.next('result');
    await b.next('result');
    expect(result.outcome).toEqual({ winnerIndex: 0, reason: 'opponent-dnf' });
    expect(result.view.status).toBe('won');
    expect(result.view.exposedMines?.length).toBe(10);
  });
});
