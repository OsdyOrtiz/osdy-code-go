import { chacha20poly1305 } from '@noble/ciphers/chacha.js';
import { ed25519, x25519 } from '@noble/curves/ed25519.js';
import { expand, extract } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { getRandomValues } from 'expo-crypto';
import { Connection, type ConnectionStatus, RemoteError } from '../../connection';
import { CloseCode } from '../../protocol';
import { createRelayEndpoint, type RelayEndpoint } from '..';
import { MAX_RECORD, Reassembly } from '../records';
import snow from './snow-vector.json';

const random = getRandomValues as unknown as jest.Mock;
const b64 = (hex: string) =>
  btoa(String.fromCharCode(...hexToBytes(hex))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const url = `wss://relay.example.com:8443/v1/phone/${snow.route}`;
const pairing = { code: 'CODE', device: { name: 'Pixel 8', platform: 'android' as const } };
const desktopInfo = { name: 'Mac', version: '2.9.0' };
const empty = new Uint8Array(0);

class FakeRelay {
  static all: FakeRelay[] = [];
  binaryType = 'blob';
  sent: (string | Uint8Array)[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeRelay.all.push(this);
  }
  send(data: string | ArrayBuffer) {
    this.sent.push(typeof data === 'string' ? data : new Uint8Array(data));
  }
  close() {
    this.closed = true;
  }
  open() {
    this.onopen?.();
  }
  text(data: string) {
    this.onmessage?.({ data });
  }
  binary(bytes: Uint8Array) {
    this.onmessage?.({ data: bytes.slice().buffer });
  }
  drop(code: number) {
    this.onclose?.({ code, reason: '' });
  }
  get last() {
    return this.sent[this.sent.length - 1];
  }
}

const latest = () => FakeRelay.all[FakeRelay.all.length - 1];
const endpoint: RelayEndpoint = {
  route: snow.route, key: b64(snow.desktopPublic), invite: b64(snow.invite), privateKey: b64(snow.phoneStatic),
  relay: 'relay.example.com:8443',
};

// A test-only Noise IK responder (the Desktop side), checked below against snow's own bytes.
function respond(m1: Uint8Array, prologue: string, ephemeral = hexToBytes(snow.desktopEphemeral)) {
  const name = utf8ToBytes('Noise_IK_25519_ChaChaPoly_SHA256');
  let h = name;
  let ck = name;
  let k = empty;
  let n = 0;
  const mixHash = (data: Uint8Array) => { h = sha256(concatBytes(h, data)); };
  const kdf = (ikm: Uint8Array) => { const out = expand(sha256, extract(sha256, ikm, ck), empty, 64); return [out.slice(0, 32), out.slice(32)]; };
  const mixKey = (ikm: Uint8Array) => { [ck, k] = kdf(ikm); n = 0; };
  const nonce = (counter: number) => { const out = new Uint8Array(12); new DataView(out.buffer).setUint32(4, counter, true); return out; };
  const decryptAndHash = (c: Uint8Array) => { const p = chacha20poly1305(k, nonce(n++), h).decrypt(c); mixHash(c); return p; };
  const encryptAndHash = (p: Uint8Array) => { const c = chacha20poly1305(k, nonce(n++), h).encrypt(p); mixHash(c); return c; };
  const s = hexToBytes(snow.desktopStatic);
  mixHash(utf8ToBytes(prologue));
  mixHash(x25519.getPublicKey(s));
  const re = m1.slice(0, 32);
  mixHash(re);
  mixKey(x25519.getSharedSecret(s, re));
  const rs = decryptAndHash(m1.slice(32, 80));
  mixKey(x25519.getSharedSecret(s, rs));
  expect(decryptAndHash(m1.slice(80))).toHaveLength(0);
  const ePublic = x25519.getPublicKey(ephemeral);
  mixHash(ePublic);
  mixKey(x25519.getSharedSecret(ephemeral, re));
  mixKey(x25519.getSharedSecret(ephemeral, rs));
  const m2 = concatBytes(ePublic, encryptAndHash(empty));
  const [k1, k2] = kdf(empty);
  let inbound = 0;
  let outbound = 0;
  return {
    m2,
    phone: rs,
    open: (c: Uint8Array) => chacha20poly1305(k1, nonce(inbound++), empty).decrypt(c),
    seal: (p: Uint8Array) => chacha20poly1305(k2, nonce(outbound++), empty).encrypt(p),
  };
}

const prologue = (nonce = snow.nonce) => `relay-v1/${snow.route}/ready ${nonce}`;

function setup(opening: ConstructorParameters<typeof Connection>[1], relay = endpoint) {
  const statuses: ConnectionStatus[] = [];
  const events: unknown[] = [];
  const paired: unknown[] = [];
  const opened: unknown[] = [];
  const connection = new Connection({ relay }, opening, {
    onStatus: (s) => statuses.push(s),
    onEvent: (e) => events.push(e),
    onPaired: (token, result) => paired.push({ token, result }),
    onOpened: (result) => opened.push(result),
  });
  return { connection, statuses, events, paired, opened };
}

/** Admission until `ready`: returns the socket after the phone's first handshake message. */
function admit(socket = latest(), nonce = snow.nonce) {
  socket.open();
  socket.binary(hexToBytes(snow.challenge));
  socket.text(`ready ${nonce}`);
  return socket;
}

/** Through the handshake with a live test responder; returns the Desktop side. */
function secure(socket = latest(), nonce = snow.nonce) {
  admit(socket, nonce);
  const desktop = respond(socket.last as Uint8Array, prologue(nonce));
  socket.binary(desktop.m2);
  const read = () => new TextDecoder().decode(desktop.open(socket.last as Uint8Array));
  const record = (kind: number, body: string | Uint8Array = empty) =>
    socket.binary(desktop.seal(concatBytes(Uint8Array.of(kind), typeof body === 'string' ? utf8ToBytes(body) : body)));
  const reply = (frame: object) => record(0, JSON.stringify(frame));
  return { desktop, read, record, reply };
}

async function connected(socket = latest()) {
  const link = secure(socket);
  const hello = JSON.parse(link.read().slice(1));
  link.reply({ id: hello.id, result: { device: { id: 'd-1' }, desktop: desktopInfo } });
  await Promise.resolve();
  return link;
}

let logs: jest.SpyInstance[] = [];
beforeEach(() => {
  FakeRelay.all = [];
  (globalThis as any).WebSocket = FakeRelay;
  jest.useFakeTimers();
  random.mockClear();
  // The phone's ephemeral Noise key: the synthetic one snow used.
  random.mockImplementation((array: Uint8Array) => array.fill(0x22));
  logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) => jest.spyOn(console, level));
});

afterEach(() => {
  // No key, seed, token or record ever reaches the console.
  for (const spy of logs) expect(spy).not.toHaveBeenCalled();
  for (const spy of logs) spy.mockRestore();
  jest.useRealTimers();
});

describe('createRelayEndpoint', () => {
  it('keeps the QR values but the one-use code and draws a fresh phone Noise private key from expo-crypto', () => {
    const { privateKey: _, ...qr } = endpoint;
    random.mockImplementationOnce((array: Uint8Array) => array.fill(7));
    expect(createRelayEndpoint({ ...qr, code: 'CODE' })).toEqual({ ...qr, privateKey: b64('07'.repeat(32)) });
    expect(random).toHaveBeenCalledTimes(1);
    expect(random.mock.calls[0][0]).toHaveLength(32);
  });
});

describe('Relay records', () => {
  it('does not allocate a retained copy per empty continuation', () => {
    const reassembly = new Reassembly();
    const more = Uint8Array.of(1);
    const copies = jest.spyOn(Uint8Array.prototype, 'slice');
    try {
      for (let i = 0; i < 1000; i++) reassembly.push(more);
      expect(copies).not.toHaveBeenCalled();
    } finally {
      copies.mockRestore();
    }
    expect(reassembly.push(Uint8Array.of(0, 123, 125))).toEqual({ kind: 'text', text: '{}' });
  });

  it('reassembles fragments in order, bounded to one 1 MiB frame', () => {
    const reassembly = new Reassembly();
    expect(reassembly.push(concatBytes(Uint8Array.of(1), utf8ToBytes('{"a":')))).toBeNull();
    expect(reassembly.push(Uint8Array.of(2))).toEqual({ kind: 'ping' });
    expect(reassembly.push(concatBytes(Uint8Array.of(0), utf8ToBytes('"é"}')))).toEqual({ kind: 'text', text: '{"a":"é"}' });
    expect(reassembly.push(Uint8Array.of(4, 0x0f, 0xa1, 0x72))).toEqual({ kind: 'close', code: 4001 });
    const more = concatBytes(Uint8Array.of(1), new Uint8Array(MAX_RECORD - 1).fill(97));
    const bounded = new Reassembly();
    let sent = 0;
    while (sent + MAX_RECORD - 1 <= 1_048_576) { expect(bounded.push(more)).toBeNull(); sent += MAX_RECORD - 1; }
    expect(() => bounded.push(more)).toThrow();
  });

  it.each([
    [[]], [[5]], [[2, 0]], [[3, 0]], [[4, 1]], [[4, 0x0f, 0xa1, 0xff]], [[0, 0xff]], [[0, 0xc3]], [[0, 0xed, 0xa0, 0x80]],
  ])('refuses the malformed record %p', (bytes) => {
    expect(() => new Reassembly().push(Uint8Array.from(bytes))).toThrow();
  });
});

describe('Connection over Relay', () => {
  it('admits, handshakes and says hello with the exact bytes Rust snow and ed25519-dalek produce', async () => {
    const { connection, statuses, opened } = setup({ token: 'synthetic' });
    expect(connection.route).toBe('relay');
    connection.start();
    const socket = latest();
    expect(socket.url).toBe(url);
    expect(socket.binaryType).toBe('arraybuffer');
    expect(statuses).toEqual(['connecting']);
    socket.open();
    expect(socket.sent).toEqual([`connect ${snow.route}`]);
    socket.binary(hexToBytes(snow.challenge));
    expect(bytesToHex(socket.last as Uint8Array)).toBe(snow.signature);
    expect(ed25519.getPublicKey(hexToBytes(snow.invite))).toEqual(hexToBytes(snow.admissionPublic));
    socket.text(`ready ${snow.nonce}`);
    expect(bytesToHex(socket.last as Uint8Array)).toBe(snow.m1);
    expect(random).toHaveBeenCalledTimes(1);
    socket.binary(hexToBytes(snow.m2));
    expect(bytesToHex(socket.last as Uint8Array)).toBe(snow.phoneHello);
    expect(statuses).toEqual(['connecting']);
    socket.binary(hexToBytes(snow.desktopReply));
    await Promise.resolve();
    expect(statuses).toEqual(['connecting', 'connected']);
    expect(opened).toEqual([{ device: { id: 'd-1' }, desktop: desktopInfo }]);
    socket.binary(hexToBytes(snow.desktopPing));
    expect(bytesToHex(socket.last as Uint8Array)).toBe(snow.phonePong);
    socket.binary(hexToBytes(snow.desktopClose));
    expect(statuses[statuses.length - 1]).toBe('closed:revoked');
    expect(socket.closed).toBe(true);
    jest.advanceTimersByTime(60_000);
    expect(FakeRelay.all).toHaveLength(1);
  });

  it('checks the test Desktop against snow before relying on it', () => {
    const desktop = respond(hexToBytes(snow.m1), prologue());
    expect(bytesToHex(desktop.m2)).toBe(snow.m2);
    expect(bytesToHex(desktop.phone)).toBe(snow.phonePublic);
  });

  it('serves requests, events and pending failures inside the encrypted session', async () => {
    const { connection, events } = setup({ token: 'tok' });
    connection.start();
    const link = await connected();
    const call = connection.request('list_agents', {});
    expect(JSON.parse(link.read().slice(1))).toEqual({ id: '2', method: 'list_agents', params: {} });
    link.reply({ event: 'agents_changed', data: { workspaces: [] } });
    link.reply({ id: '2', result: { workspaces: [] } });
    await expect(call).resolves.toEqual({ workspaces: [] });
    expect(events).toEqual([{ event: 'agents_changed', data: { workspaces: [] } }]);
    const pending = connection.request('list_agents', {});
    latest().drop(1006);
    await expect(pending).rejects.toEqual(new RemoteError('disconnected', 'Connection lost'));
  });

  it('fragments a large request into records and reassembles a large event', async () => {
    const { connection, events } = setup({ token: 'tok' });
    connection.start();
    const link = await connected();
    const value = 'é'.repeat(MAX_RECORD);
    void connection.request('answer', { agentId: 'a1', requestId: 'r', value }).catch(() => undefined);
    const records = latest().sent.slice(-3).map((bytes) => link.desktop.open(bytes as Uint8Array));
    expect(records.map((record) => record[0])).toEqual([1, 1, 0]);
    expect(records.every((record) => record.length <= MAX_RECORD)).toBe(true);
    const text = new TextDecoder().decode(concatBytes(...records.map((record) => record.slice(1))));
    expect(JSON.parse(text).params.value).toBe(value);
    const big = JSON.stringify({ event: 'note', data: value });
    const bytes = utf8ToBytes(big);
    const body = MAX_RECORD - 1;
    link.record(1, bytes.subarray(0, body));
    link.record(2);
    link.record(1, bytes.subarray(body, 2 * body));
    expect(events).toEqual([]);
    link.record(0, bytes.subarray(2 * body));
    expect(events).toEqual([{ event: 'note', data: value }]);
    connection.close();
  });

  it('sends pair only inside the finished handshake, then reconnects with hello and the same keys', async () => {
    const { connection, paired, statuses } = setup({ pairing });
    connection.start();
    const socket = admit();
    // Admission request, its proof and the first handshake message: nothing else until the pinned key answers.
    expect(socket.sent.map((frame) => typeof frame === 'string' ? frame : frame.length)).toEqual([`connect ${snow.route}`, 64, 96]);
    const desktop = respond(socket.last as Uint8Array, prologue());
    socket.binary(desktop.m2);
    expect(socket.sent).toHaveLength(4);
    const pair = JSON.parse(new TextDecoder().decode(desktop.open(socket.last as Uint8Array)).slice(1));
    expect(pair).toEqual({ id: '1', method: 'pair', params: { protocol: 1, ...pairing } });
    const result = { token: 'relay-token', device: { id: 'd-9' }, desktop: desktopInfo };
    socket.binary(desktop.seal(utf8ToBytes(`\0${JSON.stringify({ id: pair.id, result })}`)));
    await Promise.resolve();
    expect(paired).toEqual([{ token: 'relay-token', result }]);
    expect(statuses[statuses.length - 1]).toBe('connected');
    socket.drop(1006);
    jest.advanceTimersByTime(1_000);
    expect(latest().url).toBe(url);
    const again = secure(latest(), 'ff'.repeat(16));
    expect(again.desktop.phone).toEqual(desktop.phone);
    expect(JSON.parse(again.read().slice(1))).toEqual({ id: '2', method: 'hello', params: { protocol: 1, token: 'relay-token' } });
  });

  const outer = [1000, 1006, 1009, 4400, 4401, 4404, 4408, 4409,
    CloseCode.Unauthorized, CloseCode.PairingFailed, CloseCode.UnsupportedProtocol];

  it('keeps waiting while the person takes two minutes to allow the pairing', async () => {
    const { connection, statuses } = setup({ pairing });
    connection.start();
    const link = secure();
    const pair = JSON.parse(link.read().slice(1));
    jest.advanceTimersByTime(119_000);
    expect(statuses).toEqual(['connecting']);
    link.reply({ id: pair.id, result: { token: 'relay-token', device: { id: 'd-9' }, desktop: desktopInfo } });
    await Promise.resolve();
    expect(statuses).toEqual(['connecting', 'connected']);
  });

  it.each(outer)('an outer close %i before pair succeeds ends the pairing, without retrying', (code) => {
    const { connection, statuses, paired } = setup({ pairing });
    connection.start();
    secure();
    latest().drop(code);
    expect(statuses).toEqual(['connecting', 'closed:pairing_failed']);
    expect(paired).toEqual([]);
    jest.advanceTimersByTime(60_000);
    expect(FakeRelay.all).toHaveLength(1);
  });

  it.each(outer)('an outer close %i to a saved computer only waits and retries', (code) => {
    const { connection, statuses } = setup({ token: 'tok' });
    connection.start();
    latest().open();
    latest().drop(code);
    expect(statuses).toEqual(['connecting', 'waiting']);
    jest.advanceTimersByTime(999);
    expect(FakeRelay.all).toHaveLength(1);
    jest.advanceTimersByTime(1);
    expect(FakeRelay.all).toHaveLength(2);
    expect(latest().url).toBe(url);
  });

  it('keeps retrying with backoff while the relay takes over its dead circuit, then says hello again', async () => {
    const { connection, statuses } = setup({ token: 'tok' });
    connection.start();
    await connected();
    latest().drop(4409);
    jest.advanceTimersByTime(1_000);
    latest().open();
    latest().binary(hexToBytes(snow.challenge));
    latest().drop(4404);
    expect(statuses[statuses.length - 1]).toBe('waiting');
    jest.advanceTimersByTime(1_999);
    expect(FakeRelay.all).toHaveLength(2);
    jest.advanceTimersByTime(1);
    expect(FakeRelay.all).toHaveLength(3);
    const link = secure();
    const hello = JSON.parse(link.read().slice(1));
    expect(hello).toMatchObject({ method: 'hello', params: { token: 'tok' } });
    link.reply({ id: hello.id, result: { device: { id: 'd-1' }, desktop: desktopInfo } });
    expect(statuses[statuses.length - 1]).toBe('connected');
  });

  it('returning to the app redials at once while waiting and leaves a live session alone, as direct does', async () => {
    const { connection, statuses } = setup({ token: 'tok' });
    connection.start();
    latest().drop(1006);
    connection.retryNow();
    expect(FakeRelay.all).toHaveLength(2);
    await connected();
    connection.retryNow();
    expect(FakeRelay.all).toHaveLength(2);
    expect(latest().closed).toBe(false);
    expect(statuses).toEqual(['connecting', 'waiting', 'connecting', 'connected']);
  });

  it('drops an open session on a text message from the relay', async () => {
    const { connection, statuses, events } = setup({ token: 'tok' });
    connection.start();
    await connected();
    latest().text(JSON.stringify({ event: 'agents_changed', data: { workspaces: [] } }));
    expect(latest().closed).toBe(true);
    expect(statuses[statuses.length - 1]).toBe('waiting');
    expect(events).toEqual([]);
  });

  it('maps an authenticated close record to its terminal status', async () => {
    const { connection, statuses } = setup({ token: 'tok' });
    connection.start();
    const link = await connected();
    link.record(4, concatBytes(Uint8Array.of(0x0f, 0xa3), utf8ToBytes('Unsupported')));
    expect(statuses[statuses.length - 1]).toBe('closed:unsupported_protocol');
  });

  const broken: [string, (socket: FakeRelay) => void][] = [
    ['a text challenge', (s) => { s.open(); s.text('challenge'); }],
    ['a short challenge', (s) => { s.open(); s.binary(new Uint8Array(31)); }],
    ['an unknown control', (s) => { s.open(); s.binary(hexToBytes(snow.challenge)); s.text('Ready 00'); }],
    ['an uppercase nonce', (s) => { s.open(); s.binary(hexToBytes(snow.challenge)); s.text(`ready ${snow.nonce.toUpperCase()}`); }],
    ['a binary message before ready', (s) => { s.open(); s.binary(hexToBytes(snow.challenge)); s.binary(new Uint8Array(48)); }],
    ['a responder message of the wrong size', (s) => { admit(s); s.binary(concatBytes(hexToBytes(snow.m2), Uint8Array.of(0))); }],
    ['a responder message for another circuit', (s) => { admit(s, 'ff'.repeat(16)); s.binary(hexToBytes(snow.m2)); }],
    ['a text control after ready', (s) => { admit(s); s.binary(hexToBytes(snow.m2)); s.text('ready again'); }],
    ['a tampered record', (s) => { admit(s); s.binary(hexToBytes(snow.m2)); const r = hexToBytes(snow.desktopReply); r[3] ^= 1; s.binary(r); }],
    ['an oversized message', (s) => { admit(s); s.binary(hexToBytes(snow.m2)); s.binary(new Uint8Array(65_536)); }],
  ];

  it.each(broken)('drops the attempt on %s without dispatching anything', (_, act) => {
    const { connection, statuses, opened, events } = setup({ token: 'tok' });
    connection.start();
    act(latest());
    expect(latest().closed).toBe(true);
    expect(statuses[statuses.length - 1]).toBe('waiting');
    expect(opened).toEqual([]);
    expect(events).toEqual([]);
  });

  it('drops the session on a replayed record, failing what is pending', async () => {
    const { connection, statuses, events } = setup({ token: 'synthetic' });
    connection.start();
    admit();
    latest().binary(hexToBytes(snow.m2));
    latest().binary(hexToBytes(snow.desktopReply));
    await Promise.resolve();
    expect(statuses[statuses.length - 1]).toBe('connected');
    const pending = connection.request('list_agents', {});
    latest().binary(hexToBytes(snow.desktopReply));
    await expect(pending).rejects.toEqual(new RemoteError('disconnected', 'Connection lost'));
    expect(latest().closed).toBe(true);
    expect(statuses[statuses.length - 1]).toBe('waiting');
    expect(events).toEqual([]);
  });

  it.each([
    ['the challenge', () => latest().open()],
    ['ready', () => { latest().open(); latest().binary(hexToBytes(snow.challenge)); }],
    ['the handshake reply', () => admit()],
  ])('gives up after 10 seconds without %s', (_, act) => {
    const { connection, statuses } = setup({ token: 'tok' });
    connection.start();
    act();
    jest.advanceTimersByTime(9_999);
    expect(latest().closed).toBe(false);
    jest.advanceTimersByTime(1);
    expect(latest().closed).toBe(true);
    expect(statuses[statuses.length - 1]).toBe('waiting');
  });

  it('drops a session the Desktop stops proving alive, even while the relay socket stays up', async () => {
    const { connection, statuses } = setup({ token: 'tok' });
    connection.start();
    const link = await connected();
    jest.advanceTimersByTime(44_000);
    link.record(2);
    jest.advanceTimersByTime(44_999);
    expect(statuses[statuses.length - 1]).toBe('connected');
    jest.advanceTimersByTime(1);
    expect(latest().closed).toBe(true);
    expect(statuses[statuses.length - 1]).toBe('waiting');
  });

  it('cancels an opening at close(), ignoring anything that arrives afterwards', () => {
    const { connection, statuses } = setup({ token: 'tok' });
    connection.start();
    admit();
    connection.close();
    expect(latest().closed).toBe(true);
    latest().binary(hexToBytes(snow.m2));
    jest.advanceTimersByTime(60_000);
    expect(statuses).toEqual(['connecting', 'closed']);
    expect(latest().sent).toHaveLength(3);
    expect(FakeRelay.all).toHaveLength(1);
  });

  it.each([
    { privateKey: 'not a key' }, { key: 'not a key' }, { invite: '' }, { route: snow.route.toUpperCase() },
    { relay: '127.0.0.1:8787' }, { relay: 'relay.example.com/path' },
  ])('treats a corrupt stored endpoint as a failed attempt without opening a socket: %o', (corrupt) => {
    const { connection, statuses } = setup({ token: 'tok' }, { ...endpoint, ...corrupt });
    connection.start();
    expect(FakeRelay.all).toHaveLength(0);
    expect(statuses).toEqual(['waiting']);
  });
});
