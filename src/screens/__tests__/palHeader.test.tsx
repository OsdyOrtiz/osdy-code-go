import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { Connection } from '../../connection';
import { setLanguage } from '../../strings';
import { useReducedMotion } from '../../ui/useReducedMotion';
import { DesktopScreen } from '../DesktopScreen';
import type { RemoteFrame } from '../remoteEvents';

jest.mock('react-native', () => {
  class Value {
    value: number;
    constructor(value: number) { this.value = value; }
    setValue(value: number) { this.value = value; }
    interpolate(config: object) { return { animated: this, config }; }
  }
  const animation = () => ({ start: jest.fn(), stop: jest.fn() });
  return {
    AppState: { addEventListener: () => ({ remove: jest.fn() }) },
    BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
    Keyboard: { isVisible: () => false, addListener: () => ({ remove: jest.fn() }) },
    FlatList: 'FlatList', Image: 'Image', KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal',
    Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
    Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392, height: 800 }),
    PanResponder: { create: (panHandlers: object) => ({ panHandlers }) },
    Animated: { View: 'AnimatedView', Value, timing: jest.fn(animation), spring: jest.fn(animation), loop: jest.fn(animation) },
    Easing: { linear: (n: number) => n, cubic: (n: number) => n, sin: (n: number) => n,
      out: (easing: unknown) => easing, inOut: (easing: unknown) => easing },
    StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ bottom: 0 }),
}));
jest.mock('../../ui/Icon', () => ({ Icon: 'Icon' }));
jest.mock('../../ui/brand/BadgeArt', () => ({ BadgeArt: 'BadgeArt' }));
jest.mock('../../ui/Brand', () => ({ AnimatedLogo: 'AnimatedLogo' }));
jest.mock('../../ui/brand/PairingArt', () => ({ PairingSky: 'PairingSky', PulseRing: 'PulseRing' }));
jest.mock('../../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('../../ui/useReducedMotion', () => ({ useReducedMotion: jest.fn(() => false) }));
jest.mock('expo-local-authentication', () => ({}));
jest.mock('../../features/composer/pickers', () => ({ pickFiles: jest.fn(), openFile: jest.fn() }));

// Node's hash without Node's types; the sheet's name is its SHA-256.
type NodeCrypto = { createHash(algorithm: 'sha256'): { update(data: Uint8Array): { digest(encoding: 'hex'): string } } };
const mockSha256 = (bytes: Uint8Array) =>
  jest.requireActual<NodeCrypto>('crypto').createHash('sha256').update(bytes).digest('hex');
const mockFromBase64 = (data: string) => Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
const toBase64 = (bytes: Uint8Array) => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};
const same = (a?: Uint8Array, b?: Uint8Array) => !!a && !!b && a.length === b.length && a.every((byte, i) => byte === b[i]);

// An in-memory disk: uri -> bytes.
const mockDisk = new Map<string, Uint8Array>();
jest.mock('expo-file-system', () => {
  const join = (parts: ({ uri: string } | string)[]) =>
    parts.map((part) => typeof part === 'string' ? part : part.uri).join('/');
  class Directory {
    uri: string;
    constructor(...parts: ({ uri: string } | string)[]) { this.uri = join(parts); }
    create() {}
  }
  class File {
    uri: string;
    constructor(...parts: ({ uri: string } | string)[]) { this.uri = join(parts); }
    get exists() { return mockDisk.has(this.uri); }
    write(content: string, options?: { encoding?: string; append?: boolean }) {
      if (options?.encoding !== 'base64') throw new Error('expected base64');
      const previous = options.append ? mockDisk.get(this.uri) ?? new Uint8Array() : new Uint8Array();
      const bytes = mockFromBase64(content);
      const next = new Uint8Array(previous.length + bytes.length);
      next.set(previous);
      next.set(bytes, previous.length);
      mockDisk.set(this.uri, next);
    }
    async digest() { return mockSha256(mockDisk.get(this.uri) ?? new Uint8Array()); }
    async move(destination: { uri: string }) {
      mockDisk.set(destination.uri, mockDisk.get(this.uri)!);
      mockDisk.delete(this.uri);
      this.uri = destination.uri;
    }
  }
  return { Directory, File, Paths: { cache: new Directory('file:///cache') } };
});

class Socket {
  static current: Socket;
  onopen?: () => void;
  onmessage?: (message: { data: string }) => void;
  sent: { id: string; method: string; params?: Record<string, unknown> }[] = [];
  constructor() { Socket.current = this; }
  send(frame: string) { this.sent.push(JSON.parse(frame)); }
  receive(frame: object) { this.onmessage?.({ data: JSON.stringify(frame) }); }
  close() {}
}

const CHUNK = 524288;
const sheet = new Uint8Array(CHUNK * 2 + 1000).fill(7);
const sprite = mockSha256(sheet);
const otherSheet = new Uint8Array(3000).fill(9);
const otherSprite = mockSha256(otherSheet);
const bit = { id: 'osdy-bit', name: 'Osdy Bit', version: 2, sprite, pose: 'running', row: 7,
  frames: [100, 200, 300], futureField: 'ignored' };
const cellWidth = 40 * 192 / 208;

let root: Root;
let connection: Connection;
let socket: Socket;
let listeners: Set<(frame: RemoteFrame) => void>;
const originalSocket = globalThis.WebSocket;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, WebSocket: Socket });
  jest.useFakeTimers();
  jest.mocked(useReducedMotion).mockReturnValue(false);
  mockDisk.clear();
  setLanguage('es');
  root = createRoot({ textComponentTypes: ['Text'] });
  listeners = new Set();
  connection = new Connection({ host: 'desktop.test', port: 1234 }, { token: 'test-token' }, {
    onEvent: (frame) => { for (const listener of listeners) listener(frame); },
  });
  connection.start();
  socket = Socket.current;
  socket.onopen?.();
  socket.receive({ id: '1', result: { device: { id: 'phone' }, desktop: { name: 'Test', version: '1' } } });
});
afterEach(() => {
  act(() => root.unmount());
  connection.close();
  globalThis.WebSocket = originalSocket;
  jest.useRealTimers();
  jest.restoreAllMocks();
  setLanguage('es');
});

function renderDesktop(showAccount = false) {
  act(() => root.render(<DesktopScreen name="Test" status="connected" connection={connection} dialogs={new Map()}
    showAccount={showAccount} selectedAgent={showAccount ? undefined : { id: 'a1', title: 'Chat' }}
    onDropDialog={jest.fn()} onBack={jest.fn()} onOpen={jest.fn()}
    listen={(_, listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    }} />));
}
const renderChat = () => renderDesktop();
const flush = () => act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); });
const palEvent = (pal: object | null) => act(() => socket.receive({ event: 'pal', data: { pal } }));
const spriteRequests = () => socket.sent.filter(({ method }) => method === 'pal_sprite');
const all = (match: (node: Root['container']) => boolean) => root.container.queryAll(match);
const raccoon = () => all((node) => node.type === 'AnimatedLogo');
const palLogo = () => all((node) => node.props.testID === 'pal-logo')[0];
const image = () => all((node) => node.type === 'Image')[0];
const cell = () => {
  const style = Object.assign({}, ...[image().props.style].flat());
  return { column: Math.round(-style.left / cellWidth), row: Math.round(-style.top / 40) };
};

/** Answers every pal_sprite request for `bytes` until the sheet is complete. */
async function serve(bytes: Uint8Array) {
  for (let answered = 0; ; answered++) {
    const request = spriteRequests()[answered];
    if (!request) return;
    const offset = request.params!.offset as number;
    await act(async () => socket.receive({ id: request.id, result: {
      data: toBase64(bytes.subarray(offset, offset + CHUNK)), offset, total: bytes.length, mime: 'image/webp',
    } }));
    await flush();
  }
}

test('the raccoon stays without a pal event', async () => {
  renderChat();
  await flush();
  expect(raccoon()).toHaveLength(1);
  expect(palLogo()).toBeUndefined();
  expect(spriteRequests()).toEqual([]);
});

test('the raccoon stays after pal: null', async () => {
  palEvent(null);
  renderChat();
  palEvent(null);
  await flush();
  expect(raccoon()).toHaveLength(1);
  expect(palLogo()).toBeUndefined();
  expect(spriteRequests()).toEqual([]);
});

test('the sheet downloads in chunks until total, then the Pal shows its row and column in place of the raccoon', async () => {
  // Sent right after hello, before any chat is open: the connection keeps it.
  palEvent(bit);
  renderChat();
  await flush();
  await serve(sheet);
  expect(spriteRequests().map(({ method, params }) => ({ method, params }))).toEqual([
    { method: 'pal_sprite', params: { sprite, offset: 0 } },
    { method: 'pal_sprite', params: { sprite, offset: CHUNK } },
    { method: 'pal_sprite', params: { sprite, offset: CHUNK * 2 } },
  ]);
  expect(raccoon()).toHaveLength(0);
  const logo = palLogo();
  expect(logo.props.accessibilityLabel).toBe('Pal del escritorio: Osdy Bit');
  expect(logo.props.pointerEvents).toBe('none');
  expect(image().props.source).toEqual({ uri: `file:///cache/pal/${sprite}` });
  const style = Object.assign({}, ...[image().props.style].flat());
  expect(style.width).toBeCloseTo(cellWidth * 8);
  expect(style.height).toBe(40 * 11);
  expect(cell()).toEqual({ column: 0, row: 7 });
  expect(same(mockDisk.get(`file:///cache/pal/${sprite}`), sheet)).toBe(true);
});

test('frames advance by their timings and loop, also for a pose the phone does not know', async () => {
  mockDisk.set(`file:///cache/pal/${sprite}`, sheet);
  palEvent({ ...bit, pose: 'celebrating', row: 4 });
  renderChat();
  await flush();
  expect(cell()).toEqual({ column: 0, row: 4 });
  act(() => jest.advanceTimersByTime(99));
  expect(cell()).toEqual({ column: 0, row: 4 });
  act(() => jest.advanceTimersByTime(1));
  expect(cell()).toEqual({ column: 1, row: 4 });
  act(() => jest.advanceTimersByTime(200));
  expect(cell()).toEqual({ column: 2, row: 4 });
  act(() => jest.advanceTimersByTime(300));
  expect(cell()).toEqual({ column: 0, row: 4 });
  act(() => jest.advanceTimersByTime(100));
  expect(cell()).toEqual({ column: 1, row: 4 });
});

test('reduced motion holds column 0 of row 0', async () => {
  jest.mocked(useReducedMotion).mockReturnValue(true);
  mockDisk.set(`file:///cache/pal/${sprite}`, sheet);
  palEvent(bit);
  renderChat();
  await flush();
  expect(cell()).toEqual({ column: 0, row: 0 });
  act(() => jest.advanceTimersByTime(1000));
  expect(cell()).toEqual({ column: 0, row: 0 });
});

test('a cached sheet is not downloaded again; a new sprite hash is', async () => {
  palEvent(bit);
  renderChat();
  await flush();
  await serve(sheet);
  expect(spriteRequests()).toHaveLength(3);
  // Another chat on the same desktop uses the sheet on disk.
  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text'] });
  renderChat();
  await flush();
  expect(spriteRequests()).toHaveLength(3);
  expect(image().props.source).toEqual({ uri: `file:///cache/pal/${sprite}` });
  // A pose change with the same sheet keeps it.
  palEvent({ ...bit, pose: 'idle', row: 0, frames: [500] });
  await flush();
  expect(spriteRequests()).toHaveLength(3);
  palEvent({ ...bit, id: 'other', name: 'Other', version: 1, sprite: otherSprite });
  await flush();
  expect(spriteRequests().slice(3).map(({ params }) => params)).toEqual([{ sprite: otherSprite, offset: 0 }]);
  await act(async () => socket.receive({ id: spriteRequests()[3].id, result: {
    data: toBase64(otherSheet), offset: 0, total: otherSheet.length, mime: 'image/png' } }));
  await flush();
  expect(image().props.source).toEqual({ uri: `file:///cache/pal/${otherSprite}` });
  expect(palLogo().props.accessibilityLabel).toBe('Pal del escritorio: Other');
  expect(Object.assign({}, ...[image().props.style].flat()).height).toBe(40 * 9);
});

test.each(['not_found', 'unknown_method'])('a %s answer keeps the raccoon', async (code) => {
  palEvent(bit);
  renderChat();
  await flush();
  const [request] = spriteRequests();
  await act(async () => socket.receive({ id: request.id, error: { code, message: code } }));
  await flush();
  expect(raccoon()).toHaveLength(1);
  expect(palLogo()).toBeUndefined();
  expect(spriteRequests()).toHaveLength(1);
});

test('a sheet the image cannot decode brings the raccoon back', async () => {
  mockDisk.set(`file:///cache/pal/${sprite}`, sheet);
  palEvent(bit);
  renderChat();
  await flush();
  act(() => image().props.onError({ nativeEvent: { error: 'decode failed' } }));
  expect(raccoon()).toHaveLength(1);
  expect(palLogo()).toBeUndefined();
});

test('the English label names the Pal', async () => {
  setLanguage('en');
  mockDisk.set(`file:///cache/pal/${sprite}`, sheet);
  palEvent(bit);
  renderChat();
  await flush();
  expect(palLogo().props.accessibilityLabel).toBe('Desktop Pal: Osdy Bit');
});

const controls = (label: string) => all((node) => node.type === 'Pressable' && node.props.accessibilityLabel === label);
const press = (label: string) => {
  expect(controls(label)).toHaveLength(1);
  act(() => controls(label)[0].props.onPress());
};
const settingsText = () => all((node) => node.type === 'Text').map((node) => node.children.join(''));
const catalogRequests = () => socket.sent.filter(({ method }) => method === 'list_pals');
const selectRequests = () => socket.sent.filter(({ method }) => method === 'select_pal');
const answer = (id: string, body: object) => act(async () => socket.receive({ id, ...body }));

test('Settings lists catalog pages and previews, then marks the acknowledged Pal; only pal events change the header', async () => {
  palEvent(null);
  renderDesktop(true);
  press('Osdy Pal');
  expect(settingsText()).toContain('Cargando Pals…');
  expect(catalogRequests().map(({ params }) => params)).toEqual([{}]);
  await answer(catalogRequests()[0].id, { result: {
    pals: [{ id: 'first', name: 'First Pal', preview: null }], selectedId: 'first', nextCursor: 'next:page',
  } });
  expect(controls('First Pal')[0].props.accessibilityState.checked).toBe(true);
  expect(settingsText()).toContain('Seleccionado');
  expect(spriteRequests()).toHaveLength(0);
  press('Cargar más Pals');
  expect(catalogRequests().map(({ params }) => params)).toEqual([{}, { cursor: 'next:page' }]);
  await answer(catalogRequests()[1].id, { result: {
    pals: [{ id: 'other', name: 'Other Pal', preview: { version: 1, sprite: otherSprite } }],
    selectedId: 'first', truncated: true,
  } });
  expect(settingsText()).toEqual(expect.arrayContaining(['First Pal', 'Other Pal', 'Algunos Pals o nombres llegaron recortados.']));
  expect(controls('Cargar más Pals')).toHaveLength(0);
  expect(controls('Other Pal')[0].props.accessibilityState.checked).toBe(false);
  expect(spriteRequests().map(({ params }) => params)).toEqual([{ sprite: otherSprite, offset: 0 }]);
  await serve(otherSheet);
  expect(image().props.source).toEqual({ uri: `file:///cache/pal/${otherSprite}` });
  const atlas = Object.assign({}, ...[image().props.style].flat());
  expect([Math.abs(atlas.left), Math.abs(atlas.top)]).toEqual([0, 0]);

  press('Other Pal');
  expect(selectRequests().map(({ params }) => params)).toEqual([{ palId: 'other' }]);
  expect(controls('First Pal')[0].props.accessibilityState.checked).toBe(true);
  await answer(selectRequests()[0].id, { result: { selectedId: 'other' } });
  expect(controls('Other Pal')[0].props.accessibilityState.checked).toBe(true);
  expect(controls('First Pal')[0].props.accessibilityState.checked).toBe(false);

  renderChat();
  expect(raccoon()).toHaveLength(1);
  expect(palLogo()).toBeUndefined();
  palEvent({ ...bit, id: 'other', name: 'Other Pal', version: 1, sprite: otherSprite });
  await flush();
  expect(palLogo().props.accessibilityLabel).toBe('Pal del escritorio: Other Pal');
  expect(spriteRequests()).toHaveLength(1);
});

test.each([
  ['unknown_method', 'Actualiza Osdy Code Desktop para elegir un Pal.'],
  ['not_ready', 'No se pudieron cargar los Pals.'],
])('Settings reports a catalog %s error', async (code, message) => {
  renderDesktop(true);
  press('Osdy Pal');
  await answer(catalogRequests()[0].id, { error: { code, message: 'desktop detail' } });
  expect(settingsText()).toContain(message);
  expect(settingsText()).not.toContain('Cargando Pals…');
  expect(selectRequests()).toHaveLength(0);
  expect(spriteRequests()).toHaveLength(0);
});

test.each([
  ['unknown_method', 'Actualiza Osdy Code Desktop para elegir un Pal.'],
  ['not_found', 'Ese Pal ya no está disponible.'],
])('a selection %s error does not change the marked Pal', async (code, message) => {
  renderDesktop(true);
  press('Osdy Pal');
  await answer(catalogRequests()[0].id, { result: { pals: [
    { id: 'first', name: 'First Pal', preview: null }, { id: 'other', name: 'Other Pal', preview: null },
  ], selectedId: 'first' } });
  press('Other Pal');
  expect(selectRequests().map(({ params }) => params)).toEqual([{ palId: 'other' }]);
  await answer(selectRequests()[0].id, { error: { code, message: 'desktop detail' } });
  expect(settingsText()).toContain(message);
  expect(controls('First Pal')[0].props.accessibilityState.checked).toBe(true);
  expect(controls('Other Pal')[0].props.accessibilityState.checked).toBe(false);
});
