import { Connection, ConnectionStatus, RemoteError } from '../connection';
import { TerminalSession } from '../features/terminal/session';
import { CloseCode, type Tab, type Terminal } from '../protocol';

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

  it.each([
    ['100.64.0.0', 'tailscale'], ['100.127.255.255', 'tailscale'],
    ['100.63.255.255', 'local'], ['100.128.0.0', 'local'], ['192.168.1.20', 'local'],
  ])('names the route of %s as %s', (host, route) => {
    expect(new Connection({ host, port: 47615 }, { token: 'tok' }, {}).route).toBe(route);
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

describe('TerminalSession', () => {
  const size = { cols: 48, rows: 30 };
  const terminalId = 't4';
  const request = (method: string, params: object) => ({ id: expect.any(String), method, params });
  const command = (method: string, params = {}) => request(method, { terminalId, ...params });
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
  const frame = (event: string, data = {}, socket = latest()) => socket.receive({
    event, data: { terminalId, ...data },
  });
  async function snapshot(offset: number, text: string) {
    const socket = latest();
    socket.receive({ id: socket.last.id, result: { offset, snapshot: text, future: true } });
    await flush();
  }
  async function start() {
    const { connection, events } = setup({ token: 'tok' });
    const emulator = { reset: jest.fn(), write: jest.fn(), resize: jest.fn() };
    const onState = jest.fn();
    const session = new TerminalSession(connection, terminalId, emulator, onState);
    connection.start();
    await authenticate();
    expect(latest().sent).toHaveLength(1);
    session.resize(size);
    return { connection, emulator, events, onState, session };
  }

  it('opens and closes using the documented terminal inventory shape', async () => {
    const { connection } = setup({ token: 'tok' });
    connection.start();
    await authenticate();
    const open = connection.request('term_open', { workspaceId: 'w1', ...size });
    expect(latest().last).toEqual(request('term_open', { workspaceId: 'w1', ...size }));
    const terminal: Terminal = { id: terminalId, title: 'zsh', cwd: '/project', cols: 640, rows: 360 };
    latest().receive({ id: latest().last.id, result: { terminal } });
    await expect(open).resolves.toEqual({ terminal });
    const tab: Tab = { id: 'tab', title: 'zsh', started: true, agents: [], terminals: [terminal] };
    const list = connection.request('list_agents');
    latest().receive({ id: latest().last.id, result: { workspaces: [{ id: 'w1', name: 'project', root: '/project', tabs: [tab] }] } });
    await expect(list).resolves.toMatchObject({ workspaces: [{ tabs: [{ terminals: [terminal] }] }] });
    const close = connection.request('term_close', { terminalId });
    expect(latest().last).toEqual(command('term_close'));
    latest().receive({ id: latest().last.id, result: {} });
    await expect(close).resolves.toEqual({});
  });

  it('resets from the attach reply before writing consecutive raw byte frames', async () => {
    const { emulator, onState, session } = await start();
    expect(latest().last).toEqual(command('term_attach', size));
    expect(onState.mock.lastCall).toEqual([{ kind: 'connecting' }]);
    const attached = snapshot(512, '\x1b[H\x1b[2Jprompt');
    frame('term_output', { offset: 512, data: 'ww==', future: 'ignored' });
    frame('term_output', { offset: 513, data: 'gP8N' });
    await attached;
    expect(emulator.reset.mock.calls).toEqual([['\x1b[H\x1b[2Jprompt', size]]);
    expect(emulator.write.mock.calls).toEqual([
      [Uint8Array.of(0xc3)],
      [Uint8Array.of(0x80, 0xff, 0x0d)],
    ]);
    expect(emulator.reset.mock.invocationCallOrder[0]).toBeLessThan(emulator.write.mock.invocationCallOrder[0]);
    expect(onState.mock.lastCall).toEqual([{ kind: 'attached' }]);
    session.dispose();
  });

  it('re-attaches for a gap and for term_resync without writing skipped bytes', async () => {
    const { emulator, session } = await start();
    await snapshot(512, 'initial');
    frame('term_output', { offset: 513, data: 'WA==' });
    frame('term_output', { offset: 514, data: 'WQ==' });
    await flush();
    expect(latest().sent.slice(1)).toEqual([command('term_attach', size), command('term_attach', size)]);
    expect(emulator.write).not.toHaveBeenCalled();
    await snapshot(900, 'after gap');
    frame('term_output', { offset: 900, data: 'QQ==' });
    frame('term_resync');
    await flush();
    expect(latest().sent.slice(1)).toEqual(Array(3).fill(command('term_attach', size)));
    await snapshot(1000, 'after resync');
    frame('term_output', { offset: 1000, data: 'Qg==' });
    await flush();
    expect(emulator.reset.mock.calls).toEqual([['initial', size], ['after gap', size], ['after resync', size]]);
    expect(emulator.write.mock.calls).toEqual([[Uint8Array.of(65)], [Uint8Array.of(66)]]);
    session.dispose();
  });

  it('applies desktop size without echoing it and sends phone resize and UTF-8 input', async () => {
    const { emulator, session } = await start();
    await snapshot(0, '');
    const desktopSizes = [{ cols: 500, rows: 1 }, { cols: 640, rows: 360 }, { cols: 1, rows: 1 }];
    for (const desktopSize of desktopSizes) frame('term_size', desktopSize);
    await flush();
    expect(emulator.resize.mock.calls).toEqual(desktopSizes.map((desktopSize) => [desktopSize]));
    expect(latest().sent.slice(1)).toEqual([command('term_attach', size)]);
    session.input('é\x1b[A');
    session.resize({ cols: 2, rows: 300 });
    expect(latest().sent.slice(2)).toEqual([
      command('term_input', { data: 'é\x1b[A' }),
      command('term_resize', { cols: 2, rows: 300 }),
    ]);
    session.dispose();
  });

  it('applies a layout change that happened while the attach reply was pending', async () => {
    const { emulator, session } = await start();
    const resized = { cols: 32, rows: 12 };
    session.resize(resized);
    expect(latest().sent.slice(1)).toEqual([command('term_attach', size)]);
    await snapshot(0, 'snapshot at original size');
    expect(latest().sent.slice(1)).toEqual([command('term_attach', size), command('term_resize', resized)]);
    expect(emulator.reset.mock.calls).toEqual([['snapshot at original size', size]]);
    expect(emulator.resize.mock.calls).toEqual([[resized]]);
    expect(emulator.reset.mock.invocationCallOrder[0]).toBeLessThan(emulator.resize.mock.invocationCallOrder[0]);
    session.dispose();
  });

  it('ignores unknown or malformed events and rejects out-of-contract local input and size', async () => {
    const { emulator, onState, session } = await start();
    await snapshot(10, '');
    frame('term_future', { offset: 10, data: 'eA==' });
    frame('term_output', { terminalId: 'elsewhere', offset: 10, data: 'eA==' });
    frame('term_output', { offset: -1, data: 'eA==' });
    frame('term_output', { offset: 10, data: '??==' });
    frame('term_output', { offset: 10, data: 'AAAA'.repeat(10_923) });
    frame('term_size', { cols: 0, rows: 30 });
    frame('term_size', { cols: 48, rows: 0 });
    frame('term_size', { cols: 48.5, rows: 30 });
    frame('term_size', { cols: 48, rows: -1 });
    frame('term_size', { cols: 48, rows: '30' });
    frame('term_exit', { code: '1' });
    frame('term_output', { offset: 10, data: 'YQ==' });
    session.input('é'.repeat(32_769));
    session.resize({ cols: 1, rows: 30 });
    session.resize({ cols: 501, rows: 30 });
    session.resize({ cols: 48, rows: 301 });
    await flush();
    expect(latest().sent.slice(1)).toEqual([command('term_attach', size)]);
    expect(emulator.reset.mock.calls).toEqual([['', size]]);
    expect(emulator.write.mock.calls).toEqual([[Uint8Array.of(97)]]);
    expect(emulator.resize).not.toHaveBeenCalled();
    expect(onState.mock.lastCall).toEqual([{ kind: 'attached' }]);
    session.dispose();
  });

  it.each([7, null])('stops sending and re-attaching after exit (%s)', async (code) => {
    const { connection, emulator, onState, session } = await start();
    await snapshot(0, '');
    frame('term_exit', { code });
    frame('term_output', { offset: 0, data: 'WA==' });
    await flush();
    session.input('x');
    session.resize({ cols: 49, rows: 31 });
    const old = latest();
    old.drop(1006);
    connection.retryNow();
    await authenticate();
    session.dispose();
    expect(old.sent.slice(1)).toEqual([command('term_attach', size)]);
    expect(latest().sent.map(({ method }) => method)).toEqual(['hello']);
    expect(emulator.write).not.toHaveBeenCalled();
    expect(onState.mock.lastCall).toEqual([{ kind: 'exited', code }]);
  });

  it('re-attaches at the terminal current size, without taking it over, only after a new generation authenticates', async () => {
    const { connection, emulator, onState, session } = await start();
    await snapshot(0, 'old snapshot');
    frame('term_size', { cols: 100, rows: 40 });
    await flush();
    const old = latest();
    old.drop(1006);
    expect(onState.mock.lastCall).toEqual([{ kind: 'connecting' }]);
    session.input('disconnected');
    connection.retryNow();
    expect(latest().sent).toEqual([]);
    await authenticate();
    const desktop = { cols: 100, rows: 40 };
    expect(latest().sent.slice(1)).toEqual([command('term_attach', desktop)]);
    frame('term_output', { offset: 123, data: 'WA==' }, old);
    await snapshot(123, 'new snapshot');
    frame('term_output', { offset: 123, data: 'WQ==' });
    await flush();
    expect(old.sent.slice(1)).toEqual([command('term_attach', size)]);
    expect(emulator.reset.mock.calls).toEqual([['old snapshot', size], ['new snapshot', desktop]]);
    // No term_resize follows: the desktop keeps the size it had.
    expect(latest().sent.slice(1).map(({ method }: { method: string }) => method)).toEqual(['term_attach']);
    expect(emulator.write.mock.calls).toEqual([[Uint8Array.of(89)]]);
    expect(onState.mock.lastCall).toEqual([{ kind: 'attached' }]);
    session.dispose();
  });

  it('re-attaches after term_resync at the terminal current size, then follows the phone again when it resizes', async () => {
    const { emulator, session } = await start();
    await snapshot(0, 'first');
    frame('term_size', { cols: 100, rows: 40 });
    frame('term_resync', {});
    await flush();
    const desktop = { cols: 100, rows: 40 };
    expect(latest().sent.slice(-1)).toEqual([command('term_attach', desktop)]);
    await snapshot(9, 'again');
    expect(emulator.reset.mock.lastCall).toEqual(['again', desktop]);
    session.resize({ cols: 50, rows: 30 });
    await flush();
    expect(latest().sent.slice(-1)).toEqual([command('term_resize', { cols: 50, rows: 30 })]);
    session.dispose();
  });

  it('applies a phone resize made during a passive re-attach once it lands', async () => {
    const { emulator, session } = await start();
    await snapshot(0, 'first');
    frame('term_size', { cols: 100, rows: 40 });
    frame('term_resync', {});
    await flush();
    session.resize({ cols: 50, rows: 31 });
    await snapshot(9, 'again');
    await flush();
    expect(latest().sent.slice(-2)).toEqual([
      command('term_attach', { cols: 100, rows: 40 }),
      command('term_resize', { cols: 50, rows: 31 }),
    ]);
    expect(emulator.resize.mock.lastCall).toEqual([{ cols: 50, rows: 31 }]);
    session.dispose();
  });

  it('takes the phone size back before the first keystroke after a passive re-attach', async () => {
    const { emulator, session } = await start();
    await snapshot(0, 'first');
    frame('term_size', { cols: 100, rows: 40 });
    frame('term_resync', {});
    await flush();
    await snapshot(9, 'again');
    session.input('l');
    session.input('s');
    await flush();
    expect(latest().sent.slice(-4)).toEqual([
      command('term_attach', { cols: 100, rows: 40 }),
      command('term_resize', size),
      command('term_input', { data: 'l' }),
      command('term_input', { data: 's' }),
    ]);
    expect(emulator.resize.mock.lastCall).toEqual([size]);
    session.dispose();
  });

  it('detaches when leaving, including during attach, without replacing the existing event callback', async () => {
    const { emulator, events, session } = await start();
    const attach = latest().last;
    session.dispose();
    session.dispose();
    latest().receive({ id: attach.id, result: { offset: 0, snapshot: 'too late' } });
    frame('term_output', { offset: 0, data: 'WA==' });
    await flush();
    expect(latest().sent.slice(1)).toEqual([command('term_attach', size), command('term_detach')]);
    expect(emulator.reset).not.toHaveBeenCalled();
    expect(emulator.write).not.toHaveBeenCalled();
    expect(events).toEqual([{ event: 'term_output', data: { terminalId, offset: 0, data: 'WA==' } }]);
  });

  it.each([
    ['unknown_method', { kind: 'desktop-too-old' }],
    ['not_found', { kind: 'exited', code: null }],
  ])('reports %s without writing or sending additional terminal requests', async (code, state) => {
    const { emulator, onState, session } = await start();
    latest().receive({ id: latest().last.id, error: { code, message: code } });
    await flush();
    session.input('x');
    session.dispose();
    expect(onState.mock.lastCall).toEqual([state]);
    expect(emulator.reset).not.toHaveBeenCalled();
    expect(emulator.write).not.toHaveBeenCalled();
    expect(latest().sent.slice(1)).toEqual([command('term_attach', size)]);
  });
});
