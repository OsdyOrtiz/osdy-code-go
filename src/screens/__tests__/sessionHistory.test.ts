import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
import App from '../../../App';
import { Connection, RemoteError } from '../../connection';
import { listDesktops } from '../../desktops';
import type { Session, Workspace } from '../../protocol';
import { strings } from '../../strings';
import { DesktopScreen } from '../DesktopScreen';
import { DesktopsScreen } from '../DesktopsScreen';
import { SessionsScreen } from '../SessionsScreen';
import { TabBar } from '../../ui/TabBar';
import { WorkspaceDrawer } from '../WorkspaceDrawer';

jest.mock('react', () => ({ ...jest.requireActual('react'), useCallback: jest.fn(), useEffect: jest.fn(),
  useLayoutEffect: jest.fn(), useRef: jest.fn(), useState: jest.fn(),
  useSyncExternalStore: jest.fn((_: unknown, get: () => unknown) => get()) }));
jest.mock('react-native', () => ({ Button: 'Button', FlatList: 'FlatList', Pressable: 'Pressable', ScrollView: 'ScrollView',
  Text: 'Text', TextInput: 'TextInput', View: 'View', SafeAreaView: 'SafeAreaView', Platform: { OS: 'android' }, StatusBar: {},
  Animated: { View: 'AnimatedView' }, Keyboard: { isVisible: () => false },
  AppState: { addEventListener: () => ({ remove() {} }) }, BackHandler: { addEventListener: jest.fn(() => ({ remove() {} })) },
  StyleSheet: { create: (styles: unknown) => styles } }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('../../ui/Intro', () => ({ Intro: 'Intro' }));
jest.mock('../../ui/Brand', () => ({ AnimatedLogo: 'AnimatedLogo', AnimatedBanner: 'AnimatedBanner' }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Path: 'Path', Ellipse: 'Ellipse', Rect: 'Rect', Circle: 'Circle' }));
jest.mock('expo-status-bar', () => ({ StatusBar: 'StatusBar' }));
jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), getItemAsync: jest.fn(), setItemAsync: jest.fn() }));
jest.mock('../../ui/useWideLayout', () => ({ useWideLayout: () => false }));
jest.mock('../../desktops', () => ({ listDesktops: jest.fn(), readToken: jest.fn().mockResolvedValue('fixture') }));
jest.mock('../AgentScreen', () => ({ AgentScreen: 'AgentScreen' }));
jest.mock('../DesktopsScreen', () => ({ DesktopsScreen: 'DesktopsScreen' }));
jest.mock('../PairingScreen', () => ({ PairingScreen: 'PairingScreen' }));
jest.mock('../ScanScreen', () => ({ ScanScreen: 'ScanScreen' }));

const session: Session = { id: 'saved', title: 'Saved', modified: '2026-12-09T12:00:00Z', messageCount: 0, tabId: 't' };
const workspace: Workspace = { id: 'w', name: 'Workspace', root: '/workspace', tabs: [{ id: 't', title: 'Tab', started: false, agents: [] }] };
const inventory = { generation: 1, workspaces: [workspace] };
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

type Node = { type?: unknown; props?: { children?: unknown; title?: string; onPress?: () => void;
  accessibilityLabel?: string; accessibilityRole?: string; accessibilityState?: { selected?: boolean }; style?: unknown;
  ListHeaderComponent?: unknown; ListFooterComponent?: unknown;
  renderItem?: (props: { item: unknown; index: number }) => unknown; data?: unknown[] } };
function find(tree: unknown, match: (node: Node) => boolean): Node | undefined {
  if (Array.isArray(tree)) return tree.map((child) => find(child, match)).find(Boolean);
  if (!tree || typeof tree !== 'object') return;
  const node = tree as Node;
  return match(node) ? node : find(node.props?.children, match) ?? find(node.props?.ListHeaderComponent, match)
    ?? find(node.props?.ListFooterComponent, match);
}
const press = (tree: unknown, title: string) => find(tree, (node) => node.props?.title === title)!.props!.onPress!();
const flatList = (tree: unknown) => find(tree, (node) => node.type === 'FlatList')!.props!;

class Socket {
  static last: Socket;
  sent: string[] = [];
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number }) => void;
  constructor() { Socket.last = this; }
  send(frame: string) { this.sent.push(frame); }
  close() {}
  open() {
    this.onopen!();
    const { id } = JSON.parse(this.sent[0]);
    this.onmessage!({ data: JSON.stringify({ id, result: { device: { id: 'd' }, desktop: { name: 'Mac', version: '1' } } }) });
  }
}

const originalSocket = globalThis.WebSocket;
afterEach(() => { globalThis.WebSocket = originalSocket; });

let hooks: unknown[];
let slot: number;
let mount: (() => void)[];
let effect: (() => void)[];
beforeEach(() => {
  hooks = [];
  slot = 0;
  mount = [];
  effect = [];
  jest.mocked(useCallback).mockImplementation((callback) => callback);
  jest.mocked(useLayoutEffect).mockImplementation((callback) => { mount.push(callback); });
  jest.mocked(useEffect).mockImplementation((callback) => { effect.push(callback); });
  jest.mocked(useRef).mockImplementation(((initial: unknown) => {
    const index = slot++;
    return hooks[index] ??= { current: initial };
  }) as typeof useRef);
  jest.mocked(useState).mockImplementation(((initial?: unknown) => {
    const index = slot++;
    if (!(index in hooks)) hooks[index] = initial;
    return [hooks[index], (update: unknown) => {
      hooks[index] = typeof update === 'function' ? update(hooks[index]) : update;
    }];
  }) as typeof useState);
});

function history(request: jest.Mock, workspaces = [workspace], selected = workspace) {
  const connection = { generation: 1, request };
  const onResume = jest.fn();
  const render = () => {
    slot = 0;
    const props = { workspace: selected, workspaces, generation: 1, connection: connection as unknown as Connection,
      onBack: jest.fn(), onResume };
    return SessionsScreen(props);
  };
  render();
  mount[0]!();
  effect[0]!();
  return { render, onResume, connection };
}

const rows = (tree: unknown) => {
  const list = flatList(tree);
  return (list.data ?? []).map((item, index) => list.renderItem!({ item, index }));
};
const withText = (tree: unknown, value: string) => find(tree, (node) => node.type === 'Text' && node.props?.children === value);
const scope = (tree: unknown, label: string) => find(tree, (node) => node.type === 'Pressable' && !!withText(node.props?.children, label));

test('scope merges projects by day, paginates by workspace, and resumes using the source project', async () => {
  const other = { ...workspace, id: 'other', name: 'Otro proyecto', tabs: [] };
  const second = { ...session, title: 'Sesión de otro proyecto', modified: '2026-12-10T12:00:00Z' };
  const request = jest.fn().mockResolvedValueOnce({ sessions: [session], nextCursor: 'this-page' })
    .mockResolvedValueOnce({ sessions: [second], nextCursor: 'other-page' })
    .mockResolvedValueOnce({ sessions: [] }).mockResolvedValueOnce({ sessions: [] })
    .mockResolvedValueOnce({ tabId: 'u', agentIds: [] });
  const { render, onResume } = history(request, [workspace, other]);
  await flush();
  expect(scope(render(), 'Este proyecto')?.props?.accessibilityState?.selected).toBe(true);
  expect(rows(render())).toHaveLength(1);
  expect(request.mock.calls).toEqual([['list_sessions', { workspaceId: 'w' }, { generation: 1 }]]);
  scope(render(), 'Todos los proyectos')!.props!.onPress!();
  render();
  effect.at(-1)!();
  await flush();
  expect(scope(render(), 'Todos los proyectos')?.props?.accessibilityState?.selected).toBe(true);
  const [first, secondRow] = rows(render());
  expect(withText(first, second.title)).toBeDefined();
  expect(withText(first, other.name)).toBeDefined();
  expect(withText(secondRow, session.title)).toBeDefined();
  press(render(), strings.loadMore);
  await flush();
  expect(rows(render())).toHaveLength(2);
  expect(find(render(), (node) => node.props?.title === strings.loadMore)).toBeUndefined();
  find(rows(render())[0], (node) => node.type === 'Pressable')!.props!.onPress!();
  await flush();
  expect(onResume).toHaveBeenCalledWith(undefined);
  scope(render(), 'Este proyecto')!.props!.onPress!();
  expect(rows(render())).toHaveLength(1);
  expect(withText(rows(render())[0], session.title)).toBeDefined();
  expect(request.mock.calls).toEqual([
    ['list_sessions', { workspaceId: 'w' }, { generation: 1 }],
    ['list_sessions', { workspaceId: 'other' }, { generation: 1 }],
    ['list_sessions', { workspaceId: 'w', cursor: 'this-page' }, { generation: 1 }],
    ['list_sessions', { workspaceId: 'other', cursor: 'other-page' }, { generation: 1 }],
    ['resume_session', { workspaceId: 'other', sessionId: second.id }, { generation: 1 }],
  ]);
});

test('history groups by local day and marks only the matching open desktop tab', async () => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 10, 15));
  try {
    const project = { ...workspace, tabs: [{ ...workspace.tabs[0], started: true },
      { id: 'restored', title: 'Restored', started: false, agents: [] }] };
    const today = { ...session, modified: new Date(2026, 11, 10, 12).toISOString() };
    const yesterday = { id: 'y', title: 'Yesterday', modified: new Date(2026, 11, 9, 12).toISOString(), tabId: 'missing' };
    const older = { id: 'o', title: 'Older', modified: new Date(2026, 11, 8, 12).toISOString(), tabId: 'restored' };
    const { render } = history(jest.fn().mockResolvedValue({ sessions: [today, yesterday, older] }), [project], project);
    await flush();
    const [first, second, third] = rows(render());
    expect(withText(first, 'Hoy')).toBeDefined();
    expect(withText(second, 'Ayer')).toBeDefined();
    expect(withText(third, new Date(older.modified).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }))).toBeDefined();
    expect(withText(first, 'actual')).toBeDefined();
    expect(withText(second, 'actual')).toBeUndefined();
    expect(withText(third, 'actual')).toBeUndefined();
    const time = new Date(today.modified).toLocaleTimeString('es-ES', { hour: 'numeric', minute: '2-digit' });
    expect(withText(first, `0 mensajes · ${time}`)).toBeDefined();
    expect(withText(second, time)).toBeDefined();
  } finally {
    jest.useRealTimers();
  }
});

const flat = (style: unknown): Record<string, unknown> =>
  Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : (style as Record<string, unknown>) ?? {};

test('history rows sit on opaque cards and the text on the backdrop keeps a calm halo', async () => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 10, 15));
  try {
    const { render } = history(jest.fn().mockResolvedValue({ sessions: [{ ...session, modified: new Date(2026, 11, 10, 12).toISOString() }] }));
    await flush();
    const [row] = rows(render());
    const card = find(row, (node) => node.type === 'Pressable')!.props!.style as (state: { pressed: boolean }) => unknown;
    // A solid theme color: the scene does not show through the session's title and details.
    expect(flat(card({ pressed: false })).backgroundColor).toMatch(/^#[0-9a-f]{6}$/i);
    expect(flat(card({ pressed: true })).backgroundColor).toMatch(/^#[0-9a-f]{6}$/i);
    for (const text of [find(render(), (node) => node.props?.accessibilityRole === 'header' && node.props?.children === strings.history),
      withText(row, 'Hoy')]) {
      expect(flat(text!.props!.style)).toMatchObject({ textShadowColor: '#15112b', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 10 });
    }
  } finally {
    jest.useRealTimers();
  }
});

test('loads more with the opaque cursor and replaces the list when the cursor expires', async () => {
  const replacement = { ...session, id: 'new', title: 'Replacement' };
  const request = jest.fn().mockResolvedValueOnce({ sessions: [session], nextCursor: 'opaque' })
    .mockRejectedValueOnce(new RemoteError('bad_request')).mockResolvedValueOnce({ sessions: [replacement] });
  const { render } = history(request);
  await flush();
  press(render(), strings.loadMore);
  await flush();
  expect(request.mock.calls).toEqual([
    ['list_sessions', { workspaceId: 'w' }, { generation: 1 }],
    ['list_sessions', { workspaceId: 'w', cursor: 'opaque' }, { generation: 1 }],
    ['list_sessions', { workspaceId: 'w' }, { generation: 1 }],
  ]);
  expect(rows(render())).toHaveLength(1);
  expect(withText(rows(render())[0], replacement.title)).toBeDefined();
  expect(find(render(), (node) => node.props?.title === strings.loadMore)).toBeUndefined();
});

test('not_ready offers Retry and not_found reports that the workspace is gone', async () => {
  const request = jest.fn().mockRejectedValueOnce(new RemoteError('not_ready'))
    .mockRejectedValueOnce(new RemoteError('not_found'));
  const { render } = history(request);
  await flush();
  press(render(), strings.retry);
  await flush();
  expect(request.mock.calls).toEqual([
    ['list_sessions', { workspaceId: 'w' }, { generation: 1 }],
    ['list_sessions', { workspaceId: 'w' }, { generation: 1 }],
  ]);
  expect(find(render(), (node) => node.props?.children === strings.workspaceGone)).toBeDefined();
  expect(find(render(), (node) => node.props?.title === strings.retry)).toBeUndefined();
});

test.each([{ agentIds: ['a1', 'a2'] }, { agentIds: [] }])('resumes a saved session returning $agentIds', async ({ agentIds }) => {
  const request = jest.fn().mockResolvedValueOnce({ sessions: [session] }).mockResolvedValueOnce({ tabId: 't', agentIds });
  const { render, onResume } = history(request);
  await flush();
  const [row] = rows(render());
  expect(withText(row, session.title)).toBeDefined();
  find(row, (node) => node.type === 'Pressable')!.props!.onPress!();
  await flush();
  expect(request.mock.calls).toEqual([
    ['list_sessions', { workspaceId: 'w' }, { generation: 1 }],
    ['resume_session', { workspaceId: 'w', sessionId: 'saved' }, { generation: 1 }],
  ]);
  expect(onResume.mock.calls).toEqual(agentIds.length ? [[{ id: agentIds[0], title: session.title }]] : [[undefined]]);
});

test('Start still sends on the current socket but a queued Start cannot use a replacement', async () => {
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  const connection = new Connection({ host: '100.64.0.1', port: 47615 }, { token: 'fixture' }, {});
  connection.start();
  const first = Socket.last;
  first.open();
  hooks = [inventory];
  const onHistory = jest.fn();
  const tree = DesktopScreen({ name: 'Desktop', connection, status: 'connected', dialogs: new Map(),
    listen: () => () => {}, onBack: jest.fn(), onDropDialog: jest.fn(), onOpen: jest.fn(), onHistory, drawerOpen: true });
  const bar = find(tree, (node) => node.type === TabBar)!.props as unknown as Parameters<typeof TabBar>[0];
  const barTree = TabBar(bar);
  find(barTree, (node) => node.props?.accessibilityLabel === strings.history)!.props!.onPress!();
  expect(onHistory.mock.calls).toEqual([[{ id: 'w', name: 'Workspace' }, 1]]);
  const drawer = find(tree, (node) => node.type === WorkspaceDrawer)!.props as unknown as Parameters<typeof WorkspaceDrawer>[0];
  const drawerTree = WorkspaceDrawer(drawer);
  const start = find(drawerTree, (node) => node.props?.accessibilityLabel === `Tab · ${strings.startTab}`)!.props!.onPress!;
  start();
  expect(JSON.parse(first.sent[1])).toEqual({ id: '2', method: 'start_tab', params: { tabId: 't' } });
  first.onclose!({ code: 1006 });
  connection.retryNow();
  Socket.last.open();
  start();
  await flush();
  expect(Socket.last.sent.map((frame) => JSON.parse(frame).method)).toEqual(['hello']);
  connection.close();
});

test('resume opens the Agent route or returns to Desktop with a notice when no agent is ready', async () => {
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  jest.mocked(listDesktops).mockResolvedValue([{ id: 'd', name: 'Desktop', host: '100.64.0.1', port: 47615 }]);
  const render = () => { slot = 0; return App(); };
  render();
  const disconnect = effect[0]!();
  await flush();
  Socket.last.open();
  const desktops = find(render(), (node) => node.type === DesktopsScreen)!.props as Parameters<typeof DesktopsScreen>[0];
  const desktop = () => find(render(), (node) => node.type === DesktopScreen)!.props as Parameters<typeof DesktopScreen>[0];
  desktops.onOpen('d');
  desktop().onDesktops!();
  expect(desktop().showDesktops).toBe(true);
  expect(find(desktop().desktopsContent!(2), (node) => node.type === DesktopsScreen)?.props)
    .toMatchObject({ currentDesktop: { id: 'd', tabCount: 2 } });
  desktop().onAccount!();
  expect(desktop().showAccount).toBe(true);
  expect(desktop().showDesktops).toBe(false);
  desktop().onHistory!(workspace, 1);
  expect(desktop().showAccount).toBe(false);
  desktop().selectedHistory!.onResume({ id: 'a1', title: session.title });
  expect(desktop().selectedAgent).toEqual({ id: 'a1', title: session.title, resumedGeneration: 1 });
  desktop().onBack();
  desktop().selectedHistory!.onResume();
  expect(desktop().selectedHistory).toBeUndefined();
  expect(desktop().selectedAgent).toBeUndefined();
  expect(desktop().notice).toBe(strings.openingOnDesktop);
  if (typeof disconnect === 'function') (disconnect as () => void)();
});

test('back closes the workspace drawer before leaving the selected desktop', async () => {
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  jest.mocked(listDesktops).mockResolvedValue([{ id: 'd', name: 'Desktop', host: '100.64.0.1', port: 47615 }]);
  const render = () => { slot = 0; return App(); };
  render();
  const disconnect = effect[0]!();
  await flush();
  Socket.last.open();
  const picker = () => find(render(), (node) => node.type === DesktopsScreen);
  const desktop = () => find(render(), (node) => node.type === DesktopScreen)!.props as Parameters<typeof DesktopScreen>[0];
  const hardwareBack = () => {
    const listener = jest.mocked(BackHandler.addEventListener);
    listener.mockClear();
    const firstEffect = effect.length;
    render();
    effect[firstEffect + 2]!(); // Back registration follows the connection and push effects.
    expect(listener).toHaveBeenCalledWith('hardwareBackPress', expect.any(Function));
    return listener.mock.lastCall![1]({ type: 'hardwareBackPress', timeStamp: 0 });
  };
  (picker()!.props as Parameters<typeof DesktopsScreen>[0]).onOpen('d');
  desktop().onOpenDrawer!();
  expect(desktop().drawerOpen).toBe(true);
  expect(hardwareBack()).toBe(true);
  expect(desktop().drawerOpen).toBe(false);
  expect(hardwareBack()).toBe(true);
  expect(picker()).toBeDefined();
  if (typeof disconnect === 'function') (disconnect as () => void)();
});

const originalAgent = { id: 'current', title: 'Current session' };

async function openHistoryFromAgent() {
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  jest.mocked(listDesktops).mockResolvedValue([{ id: 'd', name: 'Desktop', host: '100.64.0.1', port: 47615 }]);
  const render = () => { slot = 0; return App(); };
  render();
  const disconnect = effect[0]!();
  await flush();
  Socket.last.open();
  const desktops = find(render(), (node) => node.type === DesktopsScreen)!.props as Parameters<typeof DesktopsScreen>[0];
  const desktop = () => find(render(), (node) => node.type === DesktopScreen)!.props as Parameters<typeof DesktopScreen>[0];
  desktops.onOpen('d');
  desktop().onOpen(originalAgent);
  expect(desktop().selectedAgent).toEqual(originalAgent);
  desktop().onHistory!(workspace, 1);
  return { desktop, disconnect: disconnect as (() => void) | undefined };
}

test('history from an agent opens for its workspace and Back returns to that agent', async () => {
  const { desktop, disconnect } = await openHistoryFromAgent();
  try {
    expect(desktop().selectedHistory).toMatchObject({ workspace, generation: 1 });
    expect(desktop().selectedAgent).toBeUndefined();
    desktop().onBack();
    expect(desktop().selectedHistory).toBeUndefined();
    expect(desktop().selectedAgent).toEqual(originalAgent);
  } finally {
    if (typeof disconnect === 'function') disconnect();
  }
});

test('resuming from agent history opens the resumed agent above history', async () => {
  const { desktop, disconnect } = await openHistoryFromAgent();
  try {
    const resumedAgent = { id: 'resumed', title: session.title };
    desktop().selectedHistory!.onResume(resumedAgent);
    expect(desktop().selectedAgent).toEqual({ ...resumedAgent, resumedGeneration: 1 });
    expect(desktop().selectedHistory).toBeUndefined();
    desktop().onBack();
    expect(desktop().selectedHistory).toMatchObject({ workspace, generation: 1 });
  } finally {
    if (typeof disconnect === 'function') disconnect();
  }
});

test('resuming from agent history without a ready agent returns to Desktop with a notice', async () => {
  const { desktop, disconnect } = await openHistoryFromAgent();
  try {
    desktop().selectedHistory!.onResume();
    expect(desktop().selectedHistory).toBeUndefined();
    expect(desktop().selectedAgent).toBeUndefined();
    expect(desktop().notice).toBe(strings.openingOnDesktop);
  } finally {
    if (typeof disconnect === 'function') disconnect();
  }
});

test('opening another session from an agent replaces only the agent route', async () => {
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  jest.mocked(listDesktops).mockResolvedValue([{ id: 'd', name: 'Desktop', host: '100.64.0.1', port: 47615 }]);
  const render = () => { slot = 0; return App(); };
  render();
  const disconnect = effect[0]!();
  await flush();
  Socket.last.open();
  const desktops = find(render(), (node) => node.type === DesktopsScreen)!.props as Parameters<typeof DesktopsScreen>[0];
  const desktop = () => find(render(), (node) => node.type === DesktopScreen)!.props as Parameters<typeof DesktopScreen>[0];
  desktops.onOpen('d');
  desktop().onHistory!(workspace, 1);
  desktop().selectedHistory!.onResume({ id: 'a1', title: session.title });
  desktop().onOpen({ id: 'a2', title: 'Other' });
  expect(desktop().selectedAgent).toEqual({ id: 'a2', title: 'Other' });
  desktop().onBack();
  expect(desktop().selectedAgent).toBeUndefined();
  expect(desktop().selectedHistory?.workspace).toEqual(workspace);
  if (typeof disconnect === 'function') (disconnect as () => void)();
});
