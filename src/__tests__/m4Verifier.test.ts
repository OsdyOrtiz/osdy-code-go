import * as auth from 'expo-local-authentication';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import App from '../../App';
import { Connection, fitsUtf8, RemoteError } from '../connection';
import type { Agent, Dialog, PermissionMode } from '../protocol';
import { MAX_FRAME_BYTES } from '../protocol';
import { listDesktops, readToken, saveDesktop } from '../desktops';
import { PairedScreen } from '../screens/PairedScreen';
import { ScanScreen } from '../screens/ScanScreen';
import { DesktopScreen } from '../screens/DesktopScreen';
import { DesktopsScreen } from '../screens/DesktopsScreen';
import { AgentScreen } from '../screens/AgentScreen';
import { DialogCard } from '../screens/DialogCard';
import { PermissionPicker } from '../screens/PermissionPicker';
import { WorkspaceDrawer } from '../screens/WorkspaceDrawer';
import { strings } from '../strings';
import { feedback } from '../feedback';

jest.mock('expo-local-authentication', () => ({ hasHardwareAsync: jest.fn(), isEnrolledAsync: jest.fn(), authenticateAsync: jest.fn() }));
jest.mock('react', () => ({ ...jest.requireActual('react'), useState: jest.fn(), useRef: jest.fn(),
  useCallback: (cb: unknown) => cb, useMemo: (compute: () => unknown) => compute(),
  useLayoutEffect: jest.fn(), useEffect: jest.fn(),
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
jest.mock('react-native', () => ({ Button: 'Button', Pressable: 'Pressable', FlatList: 'FlatList', KeyboardAvoidingView: 'KeyboardAvoidingView',
  ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View', Platform: { OS: 'android', constants: {} }, StatusBar: {}, SafeAreaView: 'SafeAreaView',
  Animated: { View: 'AnimatedView', Value: class {}, createAnimatedComponent: (component: unknown) => component }, Keyboard: { isVisible: () => false, addListener: () => ({ remove() {} }) },
  AppState: { addEventListener: () => ({ remove() {} }) }, BackHandler: { addEventListener: () => ({ remove() {} }) },
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 0.5 }, useWindowDimensions: jest.fn() }));
jest.mock('../ui/Button', () => ({ Button: 'Button', IconButton: 'Button' }));

jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('../ui/Intro', () => ({ Intro: 'Intro' }));
jest.mock('../features/composer/pickers', () => ({ pickFiles: jest.fn(), openFile: jest.fn() }));
jest.mock('../ui/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('expo-status-bar', () => ({ StatusBar: 'StatusBar' }));
jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), getItemAsync: jest.fn().mockResolvedValue(null), setItemAsync: jest.fn() }));
jest.mock('../desktops', () => ({ listDesktops: jest.fn(), readToken: jest.fn().mockResolvedValue('fixture'), saveDesktop: jest.fn() }));
jest.mock('../screens/DesktopsScreen', () => ({ DesktopsScreen: 'DesktopsScreen' }));
jest.mock('../screens/PairingScreen', () => ({ PairingScreen: 'PairingScreen' }));
jest.mock('../screens/ScanScreen', () => ({ ScanScreen: 'ScanScreen' }));
jest.mock('../feedback', () => ({ ...jest.requireActual('../feedback'), feedback: jest.fn() }));

const hardware = jest.mocked(auth.hasHardwareAsync);
const enrolled = jest.mocked(auth.isEnrolledAsync);
const authenticate = jest.mocked(auth.authenticateAsync);
let state: { value: unknown; set: jest.Mock }[];
let cleanup: () => void;
const fakeConnection = (request: jest.Mock) => ({
  generation: 1,
  request: (method: unknown, params: unknown, options: { generation?: number }) => {
    if (options?.generation !== 1) return Promise.reject(new RemoteError('disconnected'));
    return request(method, params);
  },
}) as unknown as Connection;
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

type Node = { type?: unknown; props?: { title?: string; children?: unknown; send?: unknown; disabled?: boolean; accessibilityRole?: string; accessibilityLabel?: string; onPress?: () => void } };
function find(tree: unknown, match: (node: Node) => boolean): Node | undefined {
  if (Array.isArray(tree)) return tree.map((n) => find(n, match)).find(Boolean);
  if (!tree || typeof tree !== 'object') return undefined;
  const node = tree as Node;
  // The shallow harness does not render ComposerBar, so visit its caller-owned action slot.
  return match(node) ? node : find(node.props?.children, match) ?? find(node.props?.send, match);
}
const button = (node: unknown, title: string) => find(node, (n) => n.type === 'Button' && n.props?.title === title)?.props;
const press = (node: unknown, title: string) => button(node, title)!.onPress!();
function choose(connection: Connection, next: PermissionMode, mode: PermissionMode = 'normal') {
  state = [{ value: true, set: jest.fn() }];
  const node = PermissionPicker({ agentId: 'a1', mode, connection, generation: connection.generation, summary: null });
  press(node, strings.mode[next]);
  return node;
}

class Socket {
  static last: Socket;
  static all: Socket[] = [];
  sent: string[] = [];
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number }) => void;
  constructor() { Socket.last = this; Socket.all.push(this); }
  receive(frame: object) { this.onmessage!({ data: JSON.stringify(frame) }); }
  send(frame: string) { this.sent.push(frame); }
  close() {}
  opened() {
    this.onopen!();
    const { id } = JSON.parse(this.sent[0]);
    this.onmessage!({ data: JSON.stringify({ id, result: { device: { id: 'd' }, desktop: { name: 'Mac', version: '1' } } }) });
  }
}
function connected() {
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  const connection = new Connection({ host: '100.64.0.1', port: 47615 }, { token: 'fixture' }, {});
  connection.start();
  Socket.last.opened();
  return connection;
}
function reconnect(connection: Connection, old = Socket.last) {
  old.onclose!({ code: 1006 });
  connection.retryNow();
  Socket.last.opened();
}

const originalWebSocket = globalThis.WebSocket;
beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(useWindowDimensions).mockReturnValue({ width: 599, height: 800, scale: 1, fontScale: 1 });
  jest.useFakeTimers();
  state = [];
  Socket.all = [];
  cleanup = () => {};
  jest.mocked(useState).mockImplementation(((initial?: unknown) => {
    const slot = state.shift();
    return slot ? [slot.value, slot.set] : [typeof initial === 'function' ? initial() : initial, jest.fn()];
  }) as typeof useState);
  jest.mocked(useRef).mockImplementation(((current: unknown) => ({ current })) as typeof useRef);
  jest.mocked(useLayoutEffect).mockImplementation((mount) => { cleanup = mount() || (() => {}); });
  hardware.mockResolvedValue(true);
  enrolled.mockResolvedValue(true);
  authenticate.mockResolvedValue({ success: true });
});
afterEach(() => { globalThis.WebSocket = originalWebSocket; jest.useRealTimers(); });

test.each(['normal', 'auto'] as const)('%s changes without calling local auth, even with a stale displayed mode', async (mode) => {
  const request = jest.fn().mockResolvedValue({ mode, persisted: true });
  choose(fakeConnection(request), mode, 'super-yolo');
  await flush();
  expect(request).toHaveBeenCalledWith('set_permission_mode', { agentId: 'a1', mode });
  expect(hardware).not.toHaveBeenCalled();
  expect(enrolled).not.toHaveBeenCalled();
  expect(authenticate).not.toHaveBeenCalled();
});

test.each(['yolo', 'super-yolo'] as const)('%s uses the selected mode and waits for one successful auth despite double tap', async (mode) => {
  let finish!: () => void;
  authenticate.mockImplementation(() => new Promise((resolve) => { finish = () => resolve({ success: true }); }));
  const request = jest.fn().mockResolvedValue({ mode, persisted: false });
  const node = choose(fakeConnection(request), mode, 'auto');
  press(node, strings.mode[mode]);
  await flush();
  expect(hardware).toHaveBeenCalledTimes(1);
  expect(enrolled).toHaveBeenCalledTimes(1);
  expect(authenticate).toHaveBeenCalledTimes(1);
  expect(request).not.toHaveBeenCalled();
  finish();
  await flush();
  expect(request.mock.calls).toEqual([['set_permission_mode', { agentId: 'a1', mode }]]);
});

test.each(['hardware', 'enrollment', 'cancel', 'exception', 'unmount'])('%s: no elevated request', async (condition) => {
  const request = jest.fn();
  if (condition === 'hardware') hardware.mockResolvedValue(false);
  if (condition === 'enrollment') enrolled.mockResolvedValue(false);
  if (condition === 'cancel') authenticate.mockResolvedValue({ success: false, error: 'user_cancel' });
  if (condition === 'exception') authenticate.mockRejectedValue(new Error('native failure'));
  let finish = () => {};
  if (condition === 'unmount') authenticate.mockImplementation(() => new Promise((resolve) => {
    finish = () => resolve({ success: true });
  }));
  choose(fakeConnection(request), 'super-yolo');
  await flush();
  if (condition === 'hardware') expect(enrolled).not.toHaveBeenCalled();
  if (condition === 'hardware' || condition === 'enrollment') expect(authenticate).not.toHaveBeenCalled();
  if (condition === 'unmount') { cleanup(); finish(); await flush(); }
  expect(request).not.toHaveBeenCalled();
});

test('pending biometric selection cannot follow a replacement socket before UI cleanup', async () => {
  const connection = connected();
  let finish!: () => void;
  authenticate.mockImplementation(() => new Promise((resolve) => { finish = () => resolve({ success: true }); }));
  choose(connection, 'yolo');
  await flush();
  reconnect(connection);
  finish();
  await flush();
  expect(Socket.last.sent.map((frame) => JSON.parse(frame).method)).toEqual(['hello']);
});

const confirm: Dialog = { id: 'req', kind: 'confirm', title: 'Original', message: 'Continue?' };

test.each(['stale_request', 'not_found', 'not_ready'])('dialog reply after %s', async (code) => {
  const request = jest.fn().mockRejectedValue(new RemoteError(code));
  const onStale = jest.fn();
  const connection = fakeConnection(request);
  const node = DialogCard({ agentId: 'a1', dialog: confirm, connection, generation: connection.generation, onStale });
  press(node, strings.no);
  await flush();
  expect(request.mock.calls).toEqual([['answer', { agentId: 'a1', requestId: 'req', confirmed: false }]]);
  expect(onStale.mock.calls).toEqual(code === 'not_ready' ? [] : [['req']]);
});

test('dialog controls send exact received select strings and offer only cancellation on a truncated editor', async () => {
  const request = jest.fn().mockResolvedValue({});
  const connection = fakeConnection(request);
  const node = DialogCard({ agentId: 'a1', dialog: { id: 'opt', title: '', kind: 'select', options: ['', '  å😀\n'], truncated: true }, connection, generation: connection.generation, onStale: jest.fn() });
  find(node, (n) => n.type === 'Pressable' && !!find(n.props?.children, (t) => t.type === 'Text' && t.props?.children === '  å😀\n'))!.props!.onPress!();
  const editor = DialogCard({ agentId: 'a1', dialog: { id: 'cut', title: '', kind: 'editor', prefill: 'partial', truncated: true }, connection, generation: connection.generation, onStale: jest.fn() });
  expect(find(editor, (n) => n.type === 'TextInput')).toBeUndefined();
  expect(button(editor, strings.send)).toBeUndefined();
  press(editor, strings.cancel);
  await flush();
  expect(request.mock.calls).toEqual([
    ['answer', { agentId: 'a1', requestId: 'opt', value: '  å😀\n' }],
    ['answer', { agentId: 'a1', requestId: 'cut', cancelled: true }],
  ]);
});

test('a queued press on the old dialog cannot reply over the replacement socket', () => {
  const connection = connected();
  const oldCard = DialogCard({ agentId: 'a1', dialog: confirm, connection, generation: connection.generation, onStale: jest.fn() });
  reconnect(connection);
  press(oldCard, strings.yes);
  expect(Socket.last.sent.map((frame) => JSON.parse(frame).method)).toEqual(['hello']);
});

const agent: Agent = { id: 'a1', cwd: '/workspace', title: 'Current', state: 'ready', light: 'working', running: true, mode: 'normal', dialogs: [] };
function screen(connection: Connection, current?: Agent, draft = 'Read the current task') {
  state = [ { value: { running: true, omitted: 0, epoch: 1, items: [] }, set: jest.fn() },
    { value: undefined, set: jest.fn() }, { value: draft, set: jest.fn() } ];
  return AgentScreen({ agentId: 'a1', gone: false, status: 'connected', agent: current,
    inventoryGeneration: current && connection.generation,
    connection, listen: () => () => {}, onDropDialog: jest.fn() });
}

test('prompt and stop both use the current selected agent connection', () => {
  const connection = connected();
  const current = screen(connection, agent);
  const other = connected();
  const otherSocket = Socket.last;
  const send = connection.request.bind(connection);
  const request = jest.fn();
  jest.spyOn(connection, 'request').mockImplementation((method, params, options) => {
    if (options?.generation === connection.generation) request(method, params);
    return send(method, params, options);
  });
  press(current, strings.steer);
  press(current, strings.stop);
  expect(request.mock.calls).toEqual([
    ['prompt', { agentId: 'a1', text: 'Read the current task' }], ['stop', { agentId: 'a1' }],
  ]);
  expect(otherSocket.sent).toHaveLength(1);
  connection.close();
  other.close();
});

test('old running transcript cannot enable Stop before a new connection inventories the selected agent', () => {
  const connection = connected();
  reconnect(connection);
  const current = screen(connection);
  const stop = button(current, strings.stop);
  if (stop && !stop.disabled) stop.onPress!();
  expect(Socket.last.sent.map((frame) => JSON.parse(frame).method)).toEqual(['hello']);
});

test('UTF-8 cap counts multibyte, astral and escaping-sensitive input', () => {
  expect(fitsUtf8('é😀界\t', 10)).toBe(true);
  expect(fitsUtf8('é😀界\t', 9)).toBe(false);
  expect(fitsUtf8('😀'.repeat(225_000), 900_000)).toBe(true);
  expect(fitsUtf8('😀'.repeat(225_000) + 'x', 900_000)).toBe(false);
});

test.each([0, 1])('editor actual serialized UTF-8 frame at 1 MiB plus %i bytes', (overflow) => {
  const connection = connected();
  const dialog: Dialog = { id: 'req', kind: 'editor', title: 'Edit' };
  const params = { agentId: 'a1', requestId: dialog.id, value: '' };
  const remaining = MAX_FRAME_BYTES + overflow - new TextEncoder().encode(JSON.stringify({ id: '2', method: 'answer', params })).length;
  const value = '😀'.repeat(Math.floor(remaining / 4)) + 'x'.repeat(remaining % 4);
  state = [{ value, set: jest.fn() }];
  const node = DialogCard({ agentId: 'a1', dialog, connection, generation: connection.generation, onStale: jest.fn() });
  press(node, strings.send);
  const sizes = Socket.last.sent.slice(1).map((frame) => new TextEncoder().encode(frame).length);
  expect(sizes).toEqual(overflow ? [] : [MAX_FRAME_BYTES]);
});

test('App clears only the reconnecting desktop queue and rebuilds it from replay, ignoring old sockets and inventory dialogs', async () => {
  const saved = [
    { id: 'A', host: '100.64.0.1', port: 47615, name: 'One' },
    { id: 'B', host: '100.64.0.2', port: 47615, name: 'Two' },
  ];
  jest.mocked(listDesktops).mockResolvedValue(saved);
  jest.mocked(readToken).mockResolvedValue('fixture');
  const { render, mounted } = mountApp();
  await flush();
  const [a, b] = Socket.all;
  a.opened();
  b.opened();
  const open = (socket: Socket, title: string) => socket.receive({ event: 'dialog_opened', data: { agentId: 'a1', dialog: { ...confirm, title } } });
  const desktops = () => find(render(), (node) => node.type === DesktopsScreen)!.props as unknown as Parameters<typeof DesktopsScreen>[0];
  const desktop = () => find(render(), (node) => node.type === DesktopScreen)!.props as unknown as Parameters<typeof DesktopScreen>[0];
  const title = () => desktop().dialogs.get('a1')?.[0]?.title;
  open(a, 'Only on One');
  open(b, 'Only on Two');
  desktops().onOpen('A');
  expect(title()).toBe('Only on One');
  const connection = desktop().connection;
  reconnect(connection, a);
  expect(title()).toBeUndefined();
  a.receive({ event: 'dialog_opened', data: { agentId: 'a1', dialog: { ...confirm, title: 'Wrong socket' } } });
  Socket.last.receive({ event: 'agents_changed', data: { workspaces: [{ id: 'w', name: 'W', root: '/w', tabs: [{ id: 't', title: 'T', started: true, agents: [{ ...agent, dialogs: [{ ...confirm, title: 'Inventory' }] }] }] }] } });
  expect(title()).toBeUndefined();
  open(Socket.last, 'Replayed on One');
  expect(title()).toBe('Replayed on One');
  desktop().onBack();
  desktops().onOpen('B');
  expect(title()).toBe('Only on Two');
  for (const cleanup of mounted) cleanup?.();
});

async function mountSaved() {
  jest.mocked(listDesktops).mockResolvedValue([{ id: 'A', host: '100.64.0.1', port: 47615, name: 'One' }]);
  jest.mocked(readToken).mockResolvedValue('fixture');
  const app = mountApp();
  await flush();
  return { ...app, socket: Socket.all[0] };
}
const cues = () => jest.mocked(feedback).mock.calls.map(([kind]) => kind);

test('App cues once per authenticated connection, again on a genuine reconnect, never on a drop or failed hello', async () => {
  const { render, mounted, socket } = await mountSaved();
  expect(cues()).toEqual([]);
  socket.onopen!();
  socket.receive({ id: '1', result: { malformed: true } });
  expect(cues()).toEqual([]);
  jest.advanceTimersByTime(60_000);
  Socket.last.opened();
  expect(cues()).toEqual(['connected']);
  Socket.last.onclose!({ code: 1006 });
  expect(cues()).toEqual(['connected']);
  jest.advanceTimersByTime(60_000);
  Socket.last.opened();
  expect(cues()).toEqual(['connected', 'connected']);
  render();
  expect(cues()).toEqual(['connected', 'connected']);
  for (const cleanup of mounted) cleanup?.();
  expect(cues()).toEqual(['connected', 'connected']);
});

test('App cues a new approval and a new request once, never for updates, closes, malformed or stale frames, or replay', async () => {
  const { mounted, socket } = await mountSaved();
  socket.opened();
  jest.mocked(feedback).mockClear();
  const opened = (target: Socket, agentId: string, dialog: unknown) =>
    target.receive({ event: 'dialog_opened', data: { agentId, dialog } });
  const input: Dialog = { id: 'ask', kind: 'input', title: 'Name' };
  opened(socket, 'a1', confirm);
  opened(socket, 'a1', { ...confirm, title: 'Updated' });
  opened(socket, 'a1', input);
  opened(socket, 'a1', { id: 'pick', kind: 'select', title: 'Pick', options: ['x'] });
  opened(socket, 'a1', { id: 'edit', kind: 'editor', title: 'Edit' });
  expect(cues()).toEqual(['approval', 'attention', 'attention', 'attention']);
  opened(socket, 'a1', { id: 'bad', kind: 'confirm', title: 'No message' });
  opened(socket, 'a1', { id: 'odd', kind: 'unknown', title: 'Unknown' });
  socket.receive({ event: 'dialog_opened', data: { dialog: { ...confirm, id: 'orphan' } } });
  socket.receive({ event: 'dialog_closed', data: { agentId: 'a1', requestId: 'pick' } });
  expect(cues()).toEqual(['approval', 'attention', 'attention', 'attention']);
  opened(socket, 'a2', confirm);
  expect(cues()).toEqual(['approval', 'attention', 'attention', 'attention', 'approval']);
  jest.mocked(feedback).mockClear();
  const old = Socket.last;
  old.onclose!({ code: 1006 });
  opened(old, 'a1', { ...confirm, id: 'late' });
  jest.advanceTimersByTime(60_000);
  Socket.last.opened();
  expect(cues()).toEqual(['connected']);
  // The desktop replays what is still pending after hello; only a request it never showed cues.
  opened(Socket.last, 'a1', confirm);
  opened(Socket.last, 'a1', input);
  opened(Socket.last, 'a2', confirm);
  opened(Socket.last, 'a1', { ...input, id: 'fresh' });
  opened(Socket.last, 'a1', { id: 'pick', kind: 'select', title: 'Pick', options: ['x'] });
  expect(cues()).toEqual(['connected', 'attention', 'attention']);
  for (const cleanup of mounted) cleanup?.();
});

const input: Dialog = { id: 'ask', kind: 'input', title: 'Name' };
const dropAndReconnect = () => {
  Socket.last.onclose!({ code: 1006 });
  jest.advanceTimersByTime(60_000);
  Socket.last.opened();
};
const openOn = (agentId: string, dialog: Dialog) =>
  Socket.last.receive({ event: 'dialog_opened', data: { agentId, dialog } });

test('App keeps requests pending across reconnects that dropped before any replay, and cues only fresh ones', async () => {
  const { mounted, socket } = await mountSaved();
  socket.opened();
  openOn('a1', confirm);
  openOn('a1', input);
  jest.mocked(feedback).mockClear();
  dropAndReconnect();
  dropAndReconnect();
  openOn('a1', confirm);
  openOn('a1', input);
  expect(cues()).toEqual(['connected', 'connected']);
  openOn('a1', { ...input, id: 'fresh' });
  expect(cues()).toEqual(['connected', 'connected', 'attention']);
  for (const cleanup of mounted) cleanup?.();
});

test('App keeps the unreplayed rest of a partial replay for the next reconnect', async () => {
  const { mounted, socket } = await mountSaved();
  socket.opened();
  openOn('a1', confirm);
  openOn('a1', input);
  jest.mocked(feedback).mockClear();
  dropAndReconnect();
  openOn('a1', confirm);
  dropAndReconnect();
  openOn('a1', confirm);
  openOn('a1', { ...input, title: 'Replaced' });
  expect(cues()).toEqual(['connected', 'connected']);
  for (const cleanup of mounted) cleanup?.();
});

test('App forgets a pending request once the desktop closes it or its inventory no longer lists it', async () => {
  const { mounted, socket } = await mountSaved();
  socket.opened();
  openOn('a1', confirm);
  openOn('a1', input);
  jest.mocked(feedback).mockClear();
  dropAndReconnect();
  Socket.last.receive({ event: 'dialog_closed', data: { agentId: 'a1', requestId: input.id } });
  Socket.last.receive({ event: 'agents_changed', data: { workspaces: [{ id: 'w', name: 'W', root: '/w',
    tabs: [{ id: 't', title: 'T', started: true, agents: [{ ...agent, dialogs: [] }] }] }] } });
  // The same IDs opening again are new requests.
  openOn('a1', confirm);
  openOn('a1', input);
  expect(cues()).toEqual(['connected', 'approval', 'attention']);
  for (const cleanup of mounted) cleanup?.();
});

test('App keeps a pending request its inventory still lists until it is replayed', async () => {
  const { mounted, socket } = await mountSaved();
  socket.opened();
  openOn('a1', confirm);
  jest.mocked(feedback).mockClear();
  dropAndReconnect();
  Socket.last.receive({ event: 'agents_changed', data: { workspaces: [{ id: 'w', name: 'W', root: '/w',
    tabs: [{ id: 't', title: 'T', started: true, agents: [{ ...agent, dialogs: [confirm] }] }] }] } });
  openOn('a1', confirm);
  expect(cues()).toEqual(['connected']);
  for (const cleanup of mounted) cleanup?.();
});

test('App gives no cue when the phone drops a dialog it answered', async () => {
  const { render, mounted, socket } = await mountSaved();
  socket.opened();
  socket.receive({ event: 'dialog_opened', data: { agentId: 'a1', dialog: confirm } });
  const desktops = find(render(), (node) => node.type === DesktopsScreen)!.props as unknown as Parameters<typeof DesktopsScreen>[0];
  desktops.onOpen('A');
  const desktop = find(render(), (node) => node.type === DesktopScreen)!.props as unknown as Parameters<typeof DesktopScreen>[0];
  jest.mocked(feedback).mockClear();
  desktop.onDropDialog('a1', confirm.id, desktop.connection.generation);
  expect(find(render(), (node) => node.type === DesktopScreen)!.props).toMatchObject({ dialogs: new Map() });
  expect(cues()).toEqual([]);
  for (const cleanup of mounted) cleanup?.();
});

function mountApp() {
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  let slot = 0;
  const hooks: unknown[] = [];
  type Change = unknown | ((previous: unknown) => unknown);
  jest.mocked(useState).mockImplementation(((initial?: unknown) => {
    const i = slot++;
    if (!(i in hooks)) hooks[i] = initial;
    return [hooks[i], (update: Change) => { hooks[i] = typeof update === 'function' ? update(hooks[i]) : update; }];
  }) as typeof useState);
  jest.mocked(useRef).mockImplementation(((initial: unknown) => {
    const i = slot++;
    if (!(i in hooks)) hooks[i] = { current: initial };
    return hooks[i];
  }) as typeof useRef);
  const mounted: ReturnType<Parameters<typeof useEffect>[0]>[] = [];
  jest.mocked(useEffect).mockImplementation((effect) => { mounted.push(effect()); });
  const render = () => { slot = 0; return App(); };
  render();
  jest.mocked(useEffect).mockImplementation(() => {});
  return { render, mounted };
}

test.each(['linked', 'rejected', 'save failed'] as const)('App pairing outcome: %s', async (result) => {
  jest.mocked(listDesktops).mockResolvedValue([]);
  const desktop = { id: 'd', name: 'Mac', host: '100.64.0.1', port: 47615 };
  const { render, mounted } = mountApp();
  const screen = (type: unknown) => find(render(), (node) => node.type === type);
  const scan = () => screen(ScanScreen)?.props as unknown as Parameters<typeof ScanScreen>[0];
  try {
    await flush();
    const select = screen(DesktopsScreen)?.props as unknown as Parameters<typeof DesktopsScreen>[0];
    select.onPair();
    scan().onPair({ name: desktop.name, host: desktop.host, port: desktop.port, code: 'fixture' });
    const socket = Socket.last;
    socket.onopen!();
    if (result === 'rejected') socket.onclose!({ code: 1006 });
    else {
      if (result === 'save failed') jest.mocked(saveDesktop).mockRejectedValueOnce(new Error('storage unavailable'));
      else jest.mocked(listDesktops).mockResolvedValue([desktop]);
      socket.receive({ id: '1', result: { token: 'token', device: { id: 'd' }, desktop: { name: 'Mac', version: '1' } } });
    }
    await flush();
    expect(screen(DesktopScreen)).toBeUndefined();
    expect(jest.mocked(saveDesktop).mock.calls).toEqual(result === 'rejected' ? [] : [[desktop, 'token']]);
    const welcome = screen(PairedScreen);
    expect(welcome).toBeDefined();
    const content = PairedScreen(welcome!.props as unknown as Parameters<typeof PairedScreen>[0]);
    const pressOutcome = (label: string) => find(content, (node) => node.props?.accessibilityRole === 'button' &&
      node.props.accessibilityLabel === label)!.props!.onPress!();
    if (result === 'linked') {
      pressOutcome('Abrir escritorio');
      expect(screen(DesktopScreen)?.props).toMatchObject({ name: 'Mac', status: 'connected', selectedAgent: undefined, showDesktops: false });
    } else {
      const error = result === 'rejected' ? strings.status['closed:pairing_failed'] : strings.saveFailed;
      expect(find(content, (node) => node.type === 'Text' && node.props?.children === error)).toBeDefined();
      pressOutcome('Volver a escanear');
      expect(screen(ScanScreen)).toBeDefined();
      expect(Socket.all).toHaveLength(1);
      scan().onPair({ name: desktop.name, host: desktop.host, port: desktop.port, code: 'new-fixture' });
      expect(Socket.all).toHaveLength(2);
    }
  } finally {
    for (const cleanup of mounted) cleanup?.();
  }
});

test('prompt rejects JSON escaping growth despite passing the raw text cap', () => {
  const connection = connected();
  const draft = '\n'.repeat(600_000);
  expect(fitsUtf8(draft, 900_000)).toBe(true);
  const current = screen(connection, agent, draft);
  press(current, strings.steer);
  expect(Socket.last.sent.map((frame) => JSON.parse(frame).method)).toEqual(['hello']);
});

test('new socket subscribes anew and only its own cleanup can unsubscribe', () => {
  const connection = connected();
  const effects: Parameters<typeof useEffect>[0][] = [];
  jest.mocked(useEffect).mockImplementation((effect) => { effects.push(effect); });
  const methods = () => Socket.last.sent.slice(1).map((frame) => {
    const { method, params } = JSON.parse(frame);
    return [method, params];
  });
  const mount = () => {
    screen(connection, agent);
    const cleanups = effects.splice(0).map((effect) => effect());
    return () => cleanups.forEach((leave) => leave?.());
  };
  const leaveOld = mount();
  expect(methods()).toEqual([['subscribe', { agentId: 'a1' }]]);
  reconnect(connection);
  leaveOld();
  const leaveNew = mount();
  expect(methods()).toEqual([['subscribe', { agentId: 'a1' }]]);
  leaveNew();
  expect(methods()).toEqual([['subscribe', { agentId: 'a1' }], ['unsubscribe', { agentId: 'a1' }]]);
  connection.close();
});

test('fresh inventory and replayed dialog can send on the new socket', async () => {
  const connection = connected();
  reconnect(connection);
  const generation = connection.generation;
  const slot = { value: undefined, set: jest.fn() };
  state = [slot];
  let inventoryEffect!: Parameters<typeof useEffect>[0];
  jest.mocked(useEffect).mockImplementation((effect) => { inventoryEffect = effect; });
  const desktopProps: Parameters<typeof DesktopScreen>[0] = {
    name: 'Mac', status: 'connected', connection, listen: () => () => {},
    dialogs: new Map([['a1', [confirm]]]), dialogGeneration: generation,
    selectedAgent: agent, onBack: jest.fn(), onOpen: jest.fn(), onDropDialog: jest.fn(),
  };
  DesktopScreen(desktopProps);
  const cleanupInventory = inventoryEffect();
  const socket = Socket.last;
  const list = JSON.parse(socket.sent[socket.sent.length - 1]!);
  expect(list).toEqual({ id: '3', method: 'list_agents' });
  socket.receive({ id: list.id, result: { workspaces: [{ id: 'w', name: 'W', root: '/w',
    tabs: [{ id: 't', title: 'T', started: true, agents: [agent] }],
  }] } });
  await flush();
  state = [{ value: slot.set.mock.lastCall![0], set: jest.fn() }];
  const props = find(DesktopScreen(desktopProps), (node) => node.type === AgentScreen)!.props as unknown as Parameters<typeof AgentScreen>[0];
  expect(props.inventoryGeneration).toBe(generation);
  state = [ { value: undefined, set: jest.fn() }, { value: undefined, set: jest.fn() },
    { value: 'Continue the task', set: jest.fn() } ];
  const tree = AgentScreen(props);
  press(tree, strings.steer);
  press(tree, strings.stop);
  const card = find(tree, (node) => node.type === DialogCard)!.props as unknown as Parameters<typeof DialogCard>[0];
  press(DialogCard(card), strings.yes);
  choose(connection, 'super-yolo');
  await flush();
  expect(socket.sent.slice(2).map((frame) => JSON.parse(frame))).toEqual([
    { id: '4', method: 'prompt', params: { agentId: 'a1', text: 'Continue the task' } },
    { id: '5', method: 'stop', params: { agentId: 'a1' } },
    { id: '6', method: 'answer', params: { agentId: 'a1', requestId: 'req', confirmed: true } },
    { id: '7', method: 'set_permission_mode', params: { agentId: 'a1', mode: 'super-yolo' } },
  ]);
  cleanupInventory?.();
  connection.close();
});

test('pair increments generation before the connected callback can request inventory', async () => {
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  let generation: number | undefined;
  let inventory: ReturnType<typeof requestInventory> | undefined;
  const requestInventory = () => connection.request('list_agents', undefined, { generation });
  const connection = new Connection({ host: '100.64.0.1', port: 47615 }, {
    pairing: { code: 'fixture', device: { name: 'Phone', platform: 'android' } },
  }, { onStatus: (status) => {
    if (status === 'connected') {
      generation = connection.generation;
      inventory = requestInventory();
    }
  } });
  connection.start();
  Socket.last.onopen!();
  expect(connection.generation).toBe(0);
  Socket.last.receive({ id: '1', result: { token: 'token', device: { id: 'd' }, desktop: { name: 'Mac', version: '1' } } });
  expect(generation).toBe(1);
  expect(JSON.parse(Socket.last.sent[1])).toEqual({ id: '2', method: 'list_agents' });
  Socket.last.receive({ id: '2', result: { workspaces: [] } });
  await expect(inventory).resolves.toEqual({ workspaces: [] });
  connection.close();
});

test.each([0, 1])('prompt UI enforces 900,000 raw UTF-8 bytes plus %i', (overflow) => {
  const connection = connected();
  const text = '😀'.repeat(225_000) + 'x'.repeat(overflow);
  let problem: unknown;
  const setProblem = jest.fn((next: unknown) => { problem = next; });
  const render = () => {
    state = [undefined, undefined, text, false, false, problem]
      .map((value, index) => ({ value, set: index === 5 ? setProblem : jest.fn() }));
    return AgentScreen({ agentId: 'a1', agent, gone: false, status: 'connected', connection,
      inventoryGeneration: connection.generation, listen: () => () => {}, onDropDialog: jest.fn() });
  };
  press(render(), strings.steer);
  expect(setProblem).toHaveBeenCalledTimes(1);
  expect(Boolean(find(render(), (node) => node.props?.children === strings.promptTooLong))).toBe(Boolean(overflow));
  expect(Socket.last.sent.slice(1).map((frame) => {
    const { id, method, params } = JSON.parse(frame);
    return [id, method, params.agentId, new TextEncoder().encode(params.text).length];
  })).toEqual(overflow ? [] : [['2', 'prompt', 'a1', 900_000]]);
  connection.close();
});

const switcherWorkspaces = () => {
  const second = { ...agent, id: 'a2', title: 'Second agent', light: 'needs_you' as const };
  const other = { ...agent, id: 'a3', title: 'Other agent', light: 'idle' as const };
  return [
    { id: 'w', name: 'Workspace', root: '/workspace', tabs: [
      { id: 't1', title: 'Current tab', started: true, agents: [agent] },
      { id: 't2', title: 'Second tab', started: true, agents: [second] },
      { id: 't3', title: 'Empty started tab', started: true, agents: [] },
    ] },
    { id: 'o', name: 'Other workspace', root: '/other', tabs: [{ id: 't4', title: 'Other tab', started: true, agents: [other] }] },
  ];
};
function sessionWithDrawer(connection: Connection, onOpenDrawer = jest.fn(), onOpen = jest.fn(), drawerOpen = false) {
  state = [{ value: { generation: connection.generation, workspaces: switcherWorkspaces() }, set: jest.fn() }];
  const desktop = DesktopScreen({ name: 'Mac', status: 'connected', connection, listen: () => () => {},
    dialogs: new Map(), selectedAgent: agent, onBack: jest.fn(), onOpen, onOpenDrawer, onDropDialog: jest.fn(), drawerOpen });
  return {
    agentScreen: () => AgentScreen(find(desktop, (node) => node.type === AgentScreen)!.props as unknown as Parameters<typeof AgentScreen>[0]),
    drawer: () => WorkspaceDrawer(find(desktop, (node) => node.type === WorkspaceDrawer)!.props as unknown as Parameters<typeof WorkspaceDrawer>[0]),
  };
}

test('the header workspace chip opens the desktop drawer without switching the agent', () => {
  const request = jest.fn();
  const onOpenDrawer = jest.fn();
  const onOpen = jest.fn();
  const tree = sessionWithDrawer(fakeConnection(request), onOpenDrawer, onOpen).agentScreen();
  const labelled = (label: string) => find(tree, (node) =>
    (node.props as { accessibilityLabel?: string } | undefined)?.accessibilityLabel === label);
  expect(labelled('Other tab')).toBeUndefined();
  labelled(strings.switchWorkspace)!.props!.onPress!();
  expect(onOpenDrawer).toHaveBeenCalledTimes(1);
  expect(onOpen).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

test.each([599, 600])('at %i dp started sessions are available in the drawer, not in the agent header', (width) => {
  jest.mocked(useWindowDimensions).mockReturnValue({ width, height: 800, scale: 1, fontScale: 1 });
  const onOpen = jest.fn();
  const { agentScreen, drawer } = sessionWithDrawer(fakeConnection(jest.fn()), jest.fn(), onOpen, true);
  const labelled = (tree: unknown, label: string) => find(tree, (node) => node.props?.accessibilityLabel === label);
  expect(labelled(agentScreen(), 'Second tab')).toBeUndefined();
  const menu = drawer();
  expect(labelled(menu, 'Current tab')?.props).toMatchObject({ accessibilityState: { selected: true } });
  expect(labelled(menu, 'Empty started tab')?.props).toMatchObject({ disabled: true });
  expect(labelled(menu, 'Other tab')).toBeUndefined();
  expect(labelled(menu, 'Empty started tab · Sin iniciar')).toBeUndefined();
  labelled(menu, 'Second tab')!.props!.onPress!();
  expect(onOpen.mock.calls).toEqual([[{ id: 'a2', title: 'Second agent' }]]);
});

test('the composer does not claim Idle or Working before the inventory arrives', () => {
  const connection = fakeConnection(jest.fn());
  const tree = AgentScreen({ agentId: agent.id, gone: false, status: 'connected',
    connection, listen: () => () => {}, onDropDialog: jest.fn() });
  const said = JSON.stringify(tree);
  expect(said).not.toContain(`"${strings.light.idle}"`);
  expect(said).not.toContain(`"${strings.light.working}"`);
});
