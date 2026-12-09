import { Connection, ConnectionStatus, RemoteError } from '../connection';
import { CloseCode } from '../protocol';

class FakeSocket {
  static all: FakeSocket[] = [];
  sent: any[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.closed = true;
  }
  // test helpers
  open() {
    this.onopen?.();
  }
  receive(frame: object) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
  drop(code: number) {
    this.onclose?.({ code, reason: '' });
  }
  get last() {
    return this.sent[this.sent.length - 1];
  }
}

const latest = () => FakeSocket.all[FakeSocket.all.length - 1];
const desktop = { host: '100.64.0.1', port: 47615 };
const desktopInfo = { name: 'Mac', version: '2.9.0' };

function setup(opening: ConstructorParameters<typeof Connection>[1]) {
  const statuses: ConnectionStatus[] = [];
  const events: unknown[] = [];
  const paired: unknown[] = [];
  const opened: unknown[] = [];
  const connection = new Connection(desktop, opening, {
    onStatus: (s) => statuses.push(s),
    onEvent: (e) => events.push(e),
    onPaired: (token, result) => paired.push({ token, result }),
    onOpened: (result) => opened.push(result),
  });
  return { connection, statuses, events, paired, opened };
}

async function authenticate(socket = latest()) {
  socket.open();
  const hello = socket.last;
  socket.receive({ id: hello.id, result: { device: { id: 'd-1' }, desktop: desktopInfo } });
  await Promise.resolve();
}

beforeEach(() => {
  FakeSocket.all = [];
  (globalThis as any).WebSocket = FakeSocket;
  jest.useFakeTimers();
});

afterEach(() => jest.useRealTimers());

describe('Connection', () => {
  it('opens ws://host:port/v1 and sends hello with the token first', () => {
    const { connection, statuses } = setup({ token: 'tok' });
    connection.start();
    expect(latest().url).toBe('ws://100.64.0.1:47615/v1');
    expect(statuses).toEqual(['connecting']);
    latest().open();
    expect(latest().sent).toEqual([
      { id: expect.any(String), method: 'hello', params: { protocol: 1, token: 'tok' } },
    ]);
  });

  it('is connected once hello succeeds and reports the desktop', async () => {
    const { connection, statuses, opened } = setup({ token: 'tok' });
    connection.start();
    await authenticate();
    expect(statuses).toEqual(['connecting', 'connected']);
    expect(opened).toEqual([{ device: { id: 'd-1' }, desktop: desktopInfo }]);
  });

  it('matches responses to requests by id, in any order', async () => {
    const { connection } = setup({ token: 'tok' });
    connection.start();
    await authenticate();
    const a = connection.request('list_agents', {});
    const b = connection.request('stop', { agentId: 'a1' });
    const [reqA, reqB] = latest().sent.slice(-2);
    expect(reqA.id).not.toBe(reqB.id);
    latest().receive({ id: reqB.id, result: {} });
    latest().receive({ id: reqA.id, result: { workspaces: [] } });
    await expect(a).resolves.toEqual({ workspaces: [] });
    await expect(b).resolves.toEqual({});
  });

  it('rejects a request with the desktop error', async () => {
    const { connection } = setup({ token: 'tok' });
    connection.start();
    await authenticate();
    const p = connection.request('stop', { agentId: 'nope' });
    latest().receive({ id: latest().last.id, error: { code: 'not_found', message: 'No agent nope' } });
    await expect(p).rejects.toEqual(new RemoteError('not_found', 'No agent nope'));
  });

  it('rejects a request the desktop never answers', async () => {
    const { connection } = setup({ token: 'tok' });
    connection.start();
    await authenticate();
    const p = connection.request('list_agents', {});
    jest.advanceTimersByTime(15_000);
    await expect(p).rejects.toEqual(new RemoteError('timeout', 'No answer from the desktop'));
  });

  it('refuses requests before it is connected', async () => {
    const { connection } = setup({ token: 'tok' });
    connection.start();
    await expect(connection.request('list_agents', {})).rejects.toEqual(
      new RemoteError('disconnected', 'Not connected'),
    );
  });

  it('passes events on', async () => {
    const { connection, events } = setup({ token: 'tok' });
    connection.start();
    await authenticate();
    latest().receive({ event: 'agents_changed', data: { workspaces: [] } });
    expect(events).toEqual([{ event: 'agents_changed', data: { workspaces: [] } }]);
  });

  it('reconnects with hello after an unexpected drop, failing pending requests', async () => {
    const { connection, statuses } = setup({ token: 'tok' });
    connection.start();
    await authenticate();
    const pending = connection.request('list_agents', {});
    latest().drop(1006);
    await expect(pending).rejects.toEqual(new RemoteError('disconnected', 'Connection lost'));
    expect(statuses[statuses.length - 1]).toBe('waiting');
    expect(FakeSocket.all).toHaveLength(1);
    jest.advanceTimersByTime(1_000);
    expect(FakeSocket.all).toHaveLength(2);
    await authenticate();
    expect(statuses[statuses.length - 1]).toBe('connected');
  });

  it('waits longer after each failed attempt, and starts over after connecting', async () => {
    const { connection } = setup({ token: 'tok' });
    connection.start();
    latest().drop(1006);
    jest.advanceTimersByTime(1_000);
    latest().drop(1006);
    jest.advanceTimersByTime(1_999);
    expect(FakeSocket.all).toHaveLength(2);
    jest.advanceTimersByTime(1);
    expect(FakeSocket.all).toHaveLength(3);
    await authenticate();
    latest().drop(1006);
    jest.advanceTimersByTime(1_000);
    expect(FakeSocket.all).toHaveLength(4);
  });

  it('retries at once when asked while waiting', () => {
    const { connection } = setup({ token: 'tok' });
    connection.start();
    latest().drop(1006);
    connection.retryNow();
    expect(FakeSocket.all).toHaveLength(2);
    jest.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it.each([
    [CloseCode.Unauthorized, 'revoked'],
    [CloseCode.PairingFailed, 'pairing_failed'],
    [CloseCode.UnsupportedProtocol, 'unsupported_protocol'],
  ])('stops for good on close code %i (%s)', (code, reason) => {
    const { connection, statuses } = setup({ token: 'tok' });
    connection.start();
    latest().open();
    latest().drop(code);
    expect(statuses[statuses.length - 1]).toBe(`closed:${reason}`);
    jest.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it('does not reconnect after close()', async () => {
    const { connection, statuses } = setup({ token: 'tok' });
    connection.start();
    await authenticate();
    connection.close();
    expect(latest().closed).toBe(true);
    latest().drop(1000);
    jest.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(statuses[statuses.length - 1]).toBe('closed');
  });

  it('binds requests to an authenticated generation and rejects stale generations after reconnect', async () => {
    const { connection } = setup({ token: 'tok' });
    connection.start();
    expect(connection.generation).toBe(0);
    await authenticate();
    const generation = connection.generation;
    expect(generation).toBe(1);
    latest().drop(1006);
    connection.retryNow();
    latest().open();
    expect(connection.generation).toBe(generation);
    await expect(connection.request('stop', { agentId: 'a1' }, { generation })).rejects.toMatchObject({
      code: 'disconnected', message: 'Not connected',
    });
    expect(latest().sent.map(({ method }) => method)).toEqual(['hello']);

    latest().receive({ id: latest().last.id, result: { device: { id: 'd-1' }, desktop: desktopInfo } });
    expect(connection.generation).toBe(generation + 1);
    const stale = connection.request('stop', { agentId: 'a1' }, { generation });
    const rejected = expect(stale).rejects.toMatchObject({ code: 'disconnected', message: 'Not connected' });
    expect(latest().sent.map(({ method }) => method)).toEqual(['hello']);
    await rejected;

    const current = connection.request('stop', { agentId: 'a1' }, { generation: connection.generation });
    expect(latest().last).toEqual({ id: '3', method: 'stop', params: { agentId: 'a1' } });
    latest().receive({ id: '3', result: {} });
    await expect(current).resolves.toEqual({});
    connection.close();
  });

  it.each([0, 1])('measures the serialized UTF-8 frame at 1 MiB plus %i bytes', async (overflow) => {
    const { connection, statuses } = setup({ token: 'tok' });
    connection.start();
    await authenticate();
    const socket = latest();
    for (let id = 2; id < 10; id++) {
      const call = connection.request('list_agents');
      socket.receive({ id: String(id), result: { workspaces: [] } });
      await call;
    }

    const params = { agentId: 'a1', requestId: 'req', value: '\n"\\é' };
    const encoder = new TextEncoder();
    const limit = 1_048_576;
    const frame = { id: '10', method: 'answer', params };
    const available = limit + overflow - encoder.encode(JSON.stringify(frame)).length;
    params.value += '😀'.repeat(Math.floor(available / 4)) + 'x'.repeat(available % 4);
    expect(encoder.encode(JSON.stringify(frame))).toHaveLength(limit + overflow);
    const call = connection.request('answer', params);
    if (overflow) {
      const rejected = expect(call).rejects.toMatchObject({ code: 'too_large' });
      expect(socket.sent).toHaveLength(9);
      await rejected;
      expect(statuses).toEqual(['connecting', 'connected']);
      const next = connection.request('list_agents');
      expect(socket.last).toEqual({ id: '10', method: 'list_agents' });
      socket.receive({ id: '10', result: { workspaces: [] } });
      await expect(next).resolves.toEqual({ workspaces: [] });
    } else {
      expect(socket.sent).toHaveLength(10);
      expect(socket.last).toEqual(frame);
      socket.receive({ id: '10', result: {} });
      await expect(call).resolves.toEqual({});
    }
    connection.close();
  });

  describe('pairing', () => {
    const pairing = { code: 'CODE', device: { name: 'Pixel 8', platform: 'android' as const } };

    it('sends pair, hands over the token, and reconnects with hello', async () => {
      const { connection, paired, statuses } = setup({ pairing });
      connection.start();
      latest().open();
      const pair = latest().last;
      expect(pair).toEqual({
        id: expect.any(String),
        method: 'pair',
        params: { protocol: 1, code: 'CODE', device: { name: 'Pixel 8', platform: 'android' } },
      });
      const result = { token: 'new-token', device: { id: 'd-9' }, desktop: desktopInfo };
      latest().receive({ id: pair.id, result });
      await Promise.resolve();
      expect(paired).toEqual([{ token: 'new-token', result }]);
      expect(statuses[statuses.length - 1]).toBe('connected');
      latest().drop(1006);
      jest.advanceTimersByTime(1_000);
      latest().open();
      expect(latest().last).toEqual({
        id: expect.any(String),
        method: 'hello',
        params: { protocol: 1, token: 'new-token' },
      });
    });

    it('waits up to the desktop confirmation (2 minutes) for pair', async () => {
      const { connection, statuses } = setup({ pairing });
      connection.start();
      latest().open();
      jest.advanceTimersByTime(119_000);
      expect(statuses[statuses.length - 1]).toBe('connecting');
      expect(latest().closed).toBe(false);
    });

    it('never retries a failed pairing: the code works once', () => {
      const { connection, statuses } = setup({ pairing });
      connection.start();
      latest().open();
      latest().drop(1006);
      expect(statuses[statuses.length - 1]).toBe('closed:pairing_failed');
      jest.advanceTimersByTime(60_000);
      expect(FakeSocket.all).toHaveLength(1);
    });
  });
});
