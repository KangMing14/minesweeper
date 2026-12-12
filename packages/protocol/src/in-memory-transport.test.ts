import { describe, expect, it } from 'vitest';
import { InMemoryTransport } from './index.js';
import type { Transport } from './index.js';

// M5-T02. The protocol has no timers and no Node types, so "let the microtasks run" is a few awaited
// promises: each `await` lets every microtask that was queued before it run first.
const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

/** Records everything a transport hands to its handlers. */
function listen(transport: Transport): { messages: string[]; closes: number[] } {
  const seen = { messages: [] as string[], closes: [] as number[] };
  transport.onMessage((message) => seen.messages.push(message));
  transport.onClose((code) => seen.closes.push(code));
  return seen;
}

const DELIVERIES = ['sync', 'microtask'] as const;

describe.each(DELIVERIES)('InMemoryTransport.pair, %s delivery', (delivery) => {
  const make = () => InMemoryTransport.pair({ delivery });
  /** Sync delivery is done when `send` returns; microtask delivery needs the queue to run. */
  const settle = async (): Promise<void> => {
    if (delivery === 'microtask') await flush();
  };

  it('returns two linked, open transports', () => {
    const [a, b] = make();
    expect(a).not.toBe(b);
    expect(a.isOpen).toBe(true);
    expect(b.isOpen).toBe(true);
  });

  it('delivers what one side sends to the other, in order, in both directions', async () => {
    const [a, b] = make();
    const atA = listen(a);
    const atB = listen(b);
    a.send('1');
    b.send('x');
    a.send('2');
    b.send('y');
    a.send('3');
    await settle();
    expect(atB.messages).toEqual(['1', '2', '3']);
    expect(atA.messages).toEqual(['x', 'y']);
  });

  it('never delivers a message to the side that sent it', async () => {
    const [a, b] = make();
    const atA = listen(a);
    listen(b);
    a.send('hello');
    await settle();
    expect(atA.messages).toEqual([]);
  });

  it('keeps pairs apart', async () => {
    const [a1, b1] = make();
    const [a2, b2] = make();
    const at1 = listen(b1);
    const at2 = listen(b2);
    listen(a1);
    listen(a2);
    a1.send('one');
    await settle();
    expect(at1.messages).toEqual(['one']);
    expect(at2.messages).toEqual([]);
  });

  it('keeps messages that arrive before a handler exists and delivers them, in order, when it is set', async () => {
    const [a, b] = make();
    a.send('early 1');
    a.send('early 2');
    await flush();
    const got: string[] = [];
    b.onMessage((message) => got.push(message));
    expect(got).toEqual(['early 1', 'early 2']);
    a.send('late');
    await settle();
    expect(got).toEqual(['early 1', 'early 2', 'late']);
  });

  it('lets a second handler replace the first', async () => {
    const [a, b] = make();
    const first: string[] = [];
    const second: string[] = [];
    b.onMessage((message) => first.push(message));
    b.onMessage((message) => second.push(message));
    a.send('m');
    await settle();
    expect(first).toEqual([]);
    expect(second).toEqual(['m']);
  });

  it('close() closes both sides at once and tells both, once, with code 1000 by default', async () => {
    const [a, b] = make();
    const atA = listen(a);
    const atB = listen(b);
    a.close();
    expect(a.isOpen).toBe(false);
    expect(b.isOpen).toBe(false);
    await settle();
    expect(atA.closes).toEqual([1000]);
    expect(atB.closes).toEqual([1000]);
  });

  it('closing from the other side works the same way, and a code is passed to both sides', async () => {
    const [a, b] = make();
    const atA = listen(a);
    const atB = listen(b);
    b.close(4001);
    expect(a.isOpen).toBe(false);
    expect(b.isOpen).toBe(false);
    await settle();
    expect(atA.closes).toEqual([4001]);
    expect(atB.closes).toEqual([4001]);
  });

  it('ignores a second close(): no second event, the first code stays', async () => {
    const [a, b] = make();
    const atA = listen(a);
    const atB = listen(b);
    a.close(1001);
    b.close(4000);
    a.close();
    await flush();
    expect(atA.closes).toEqual([1001]);
    expect(atB.closes).toEqual([1001]);
  });

  it('ignores send() after close, on the side that closed and on the side that was closed', async () => {
    const [a, b] = make();
    const atA = listen(a);
    const atB = listen(b);
    a.close();
    await flush();
    expect(() => a.send('from closer')).not.toThrow();
    expect(() => b.send('from closed')).not.toThrow();
    await flush();
    expect(atA.messages).toEqual([]);
    expect(atB.messages).toEqual([]);
  });

  it('delivers a message sent before close, and then the close', async () => {
    const [a, b] = make();
    const order: string[] = [];
    b.onMessage((message) => order.push(`message ${message}`));
    b.onClose((code) => order.push(`close ${code}`));
    a.send('last words');
    a.close(4002);
    await settle();
    expect(order).toEqual(['message last words', 'close 4002']);
  });

  it('tells a handler that is set after the close, at once, and still delivers kept messages', async () => {
    const [a, b] = make();
    a.send('kept');
    a.close(4003);
    await flush();
    const closes: number[] = [];
    b.onClose((code) => closes.push(code));
    expect(closes).toEqual([4003]);
    const got: string[] = [];
    b.onMessage((message) => got.push(message));
    expect(got).toEqual(['kept']);
  });

  it('delivers a close that is set before it happens only once', async () => {
    const [a, b] = make();
    const atB = listen(b);
    a.close();
    await settle();
    await flush();
    expect(atB.closes).toEqual([1000]);
  });

  it('lets a handler close the transport while a message is being delivered', async () => {
    const [a, b] = make();
    const atA = listen(a);
    const closes: number[] = [];
    b.onMessage(() => b.close(4004));
    b.onClose((code) => closes.push(code));
    a.send('trigger');
    a.send('after');
    await settle();
    await flush();
    expect(closes).toEqual([4004]);
    expect(atA.closes).toEqual([4004]);
    expect(a.isOpen).toBe(false);
  });

  it('lets a handler send a reply while a message is being delivered', async () => {
    const [a, b] = make();
    const atA = listen(a);
    b.onMessage((message) => b.send(`echo ${message}`));
    a.send('ping');
    await settle();
    await flush();
    expect(atA.messages).toEqual(['echo ping']);
  });
});

describe('InMemoryTransport delivery modes', () => {
  it('defaults to synchronous delivery', () => {
    const [a, b] = InMemoryTransport.pair();
    const got = listen(b);
    a.send('now');
    expect(got.messages).toEqual(['now']);
  });

  it('microtask delivery waits for the queue and keeps the order of both directions', async () => {
    const [a, b] = InMemoryTransport.pair({ delivery: 'microtask' });
    const log: string[] = [];
    a.onMessage((message) => log.push(`a got ${message}`));
    b.onMessage((message) => log.push(`b got ${message}`));
    a.send('1');
    b.send('2');
    a.send('3');
    expect(log).toEqual([]);
    await flush();
    expect(log).toEqual(['b got 1', 'a got 2', 'b got 3']);
  });

  it('microtask delivery: both sides are closed at once, the events come later', async () => {
    const [a, b] = InMemoryTransport.pair({ delivery: 'microtask' });
    const atA = listen(a);
    const atB = listen(b);
    a.close();
    expect(a.isOpen).toBe(false);
    expect(b.isOpen).toBe(false);
    expect(atA.closes).toEqual([]);
    expect(atB.closes).toEqual([]);
    await flush();
    expect(atA.closes).toEqual([1000]);
    expect(atB.closes).toEqual([1000]);
  });

  it('an options object without a delivery is synchronous', () => {
    const [a, b] = InMemoryTransport.pair({});
    const got = listen(b);
    a.send('now');
    expect(got.messages).toEqual(['now']);
  });
});

describe('InMemoryTransport and a handler that throws (a bug in the handler, not in the transport)', () => {
  it('sync delivery: the error comes out of send(), and the transport stays usable', () => {
    const [a, b] = InMemoryTransport.pair();
    const got: string[] = [];
    b.onMessage((message) => {
      if (message === 'bad') throw new Error('handler bug');
      got.push(message);
    });
    expect(() => a.send('bad')).toThrow('handler bug');
    a.send('good');
    expect(got).toEqual(['good']);
    expect(a.isOpen).toBe(true);
  });

  it('sync delivery: a throwing close handler on one side does not stop the other side from hearing it', () => {
    const [a, b] = InMemoryTransport.pair();
    const atB = listen(b);
    a.onClose(() => {
      throw new Error('close handler bug');
    });
    expect(() => a.close()).toThrow('close handler bug');
    expect(atB.closes).toEqual([1000]);
    expect(a.isOpen).toBe(false);
  });
});
