import { act } from 'react';
import { createRoot, type Root, type TestInstance } from 'test-renderer';
import { RemoteError, type Connection } from '../../connection';
import type { Agent, Session, Workspace } from '../../protocol';
import { setLanguage, strings } from '../../strings';
import { HomeScreen } from '../HomeScreen';

jest.mock('react-native', () => ({
  Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
  Platform: { OS: 'android' },
  Animated: { View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } },
    timing: () => ({ start: jest.fn(), stop: jest.fn() }), sequence: jest.fn(), loop: () => ({ start: jest.fn(), stop: jest.fn() }) },
  LayoutAnimation: { configureNext: jest.fn(), Presets: {} },
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
}));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Path: 'Path', Ellipse: 'Ellipse',
  Rect: 'Rect', Circle: 'Circle', G: 'G', Defs: 'Defs', LinearGradient: 'LinearGradient', RadialGradient: 'RadialGradient', Stop: 'Stop' }));
jest.mock('../../ui/Brand', () => ({ AnimatedLogo: 'AnimatedLogo' }));
jest.mock('../../ui/Icon', () => ({ Icon: 'Icon' }));
let mockReducedMotion = true;
jest.mock('../../ui/useReducedMotion', () => ({ useReducedMotion: () => mockReducedMotion }));
jest.mock('../DialogCard', () => ({ DialogCard: 'DialogCard' }));

const agent = (id: string, light: Agent['light']): Agent =>
  ({ id, title: `Agente ${id}`, state: 'ready', running: light !== 'idle', light, mode: 'normal', cwd: '/w', dialogs: [] });
const repo: Workspace = { id: 'w', name: 'Repo', root: '/w', tabs: [
  { id: 't1', title: 'Uno', started: true, agents: [agent('a1', 'idle'), agent('a2', 'needs_you')] },
  { id: 't2', title: 'Dos', started: false, agents: [agent('a3', 'idle')] },
] };
const docs: Workspace = { id: 'd', name: 'Docs', root: '/d', tabs: [
  { id: 't3', title: 'Tres', started: true, agents: [agent('a4', 'idle')] },
] };
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();
const saved = (id: string, minutes: number): Session => ({ id, title: `Sesión ${id}`, modified: minutesAgo(minutes) });

let root: Root;
let request: jest.Mock;
let pages: Record<string, unknown>;
let connection: Connection;
let onOpen: jest.Mock;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  setLanguage('es');
  root = createRoot({ textComponentTypes: ['Text'] });
  pages = {};
  request = jest.fn((method: string, params?: { workspaceId?: string }) => {
    if (method !== 'list_sessions') return Promise.resolve({});
    const page = pages[params!.workspaceId!];
    return page instanceof Error ? Promise.reject(page) : Promise.resolve(page ?? { sessions: [] });
  });
  connection = { generation: 2, request } as unknown as Connection;
  onOpen = jest.fn();
  mockReducedMotion = true;
});
afterEach(() => {
  act(() => root.unmount());
  jest.useRealTimers();
});

const home = (workspaces = [repo, docs]) => act(async () => root.render(<HomeScreen name="Mac" status="connected"
  connection={connection} listen={() => () => {}} loadFailed={false} workspaces={workspaces}
  dialogs={new Map()} onDropDialog={jest.fn()} onOpen={onOpen} />));
const textOf = (node: TestInstance | string): string =>
  typeof node === 'string' ? node : node.children.map(textOf).join('');
const lines = () => root.container.queryAll((node) => node.type === 'Text').map(textOf);
/** The texts after a section header, up to the next header. */
const section = (title: string) => {
  const all = root.container.queryAll((node) => node.type === 'Text');
  const start = all.findIndex((node) => textOf(node) === title);
  const end = all.findIndex((node, index) => index > start && node.props.accessibilityRole === 'header');
  return all.slice(start + 1, end === -1 ? undefined : end).map(textOf);
};
const row = (title: string) => root.container.queryAll((node) => node.type === 'Pressable' &&
  node.queryAll((child) => child.type === 'Text' && textOf(child) === title).length > 0)[0];
const press = (node: TestInstance) => act(async () => node.props.onPress());
const listCalls = () => request.mock.calls.filter(([method]) => method === 'list_sessions');

test('Sesiones abiertas lists every agent of every started tab, idle included, and opens it on tap', async () => {
  await home();
  expect(section('Sesiones abiertas')).toEqual(['Agente a1', 'Repo · En espera', 'Agente a2', 'Repo · Requiere tu atención',
    'Agente a4', 'Docs · En espera']);
  expect(lines()).not.toContain('Agente a3');
  expect(Object.assign({}, ...row('Agente a1').props.style({ pressed: false }).filter(Boolean)).minHeight)
    .toBeGreaterThanOrEqual(44);
  await press(row('Agente a4'));
  expect(onOpen).toHaveBeenCalledWith({ id: 'a4', title: 'Agente a4' });
});

test('Sesiones recientes asks every workspace for its first page, merges newest first and shows five', async () => {
  pages = { w: { sessions: [saved('r1', 3), saved('r2', 200), saved('r3', 3000)], nextCursor: 'more' },
    d: { sessions: [saved('d1', 1), saved('d2', 90), saved('d3', 2000)] } };
  await home();
  expect(listCalls()).toEqual([['list_sessions', { workspaceId: 'w' }, { generation: 2 }],
    ['list_sessions', { workspaceId: 'd' }, { generation: 2 }]]);
  expect(section('Sesiones recientes')).toEqual(['Sesión d1', 'Docs · hace 1 min', 'Sesión r1', 'Repo · hace 3 min',
    'Sesión d2', 'Docs · hace 1 h', 'Sesión r2', 'Repo · hace 3 h', 'Sesión d3', 'Docs · hace 1 d']);
  expect(lines()).not.toContain('Sesión r3');
});

test.each([true, false])('Sesiones recientes ages keep counting with reduced motion %s', async (reduced) => {
  jest.useFakeTimers();
  mockReducedMotion = reduced;
  pages = { d: { sessions: [saved('d1', 3)] } };
  await home([docs]);
  expect(section('Sesiones recientes')).toEqual(['Sesión d1', 'Docs · hace 3 min']);
  await act(async () => { jest.advanceTimersByTime(2 * 60000); });
  expect(section('Sesiones recientes')).toEqual(['Sesión d1', 'Docs · hace 5 min']);
});

test('Sesiones recientes shows short notes while loading, when empty and when every request failed', async () => {
  let finish!: (page: unknown) => void;
  request.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  await home([docs]);
  expect(section('Sesiones recientes')).toEqual(['Cargando sesiones recientes…']);
  await act(async () => finish({ sessions: [] }));
  expect(section('Sesiones recientes')).toEqual(['No hay sesiones guardadas.']);
  request.mockImplementation(() => Promise.reject(new RemoteError('not_ready')));
  await home([{ ...docs, tabs: [] }]);
  expect(section('Sesiones recientes')).toEqual(['No se pudieron cargar las sesiones recientes.']);
});

test('Sesiones recientes reload on reconnect and when the started tabs change, not on light changes', async () => {
  await home();
  expect(listCalls()).toHaveLength(2);
  await home([{ ...repo, tabs: repo.tabs.map((tab) => ({ ...tab, agents: tab.agents.map((a) => ({ ...a, light: 'working' as const })) })) }, docs]);
  expect(listCalls()).toHaveLength(2);
  await home([repo, { ...docs, tabs: [...docs.tabs, { id: 't4', title: 'Cuatro', started: true, agents: [] }] }]);
  expect(listCalls()).toHaveLength(4);
  connection = { generation: 3, request } as unknown as Connection;
  await home();
  expect(listCalls().slice(4)).toEqual([['list_sessions', { workspaceId: 'w' }, { generation: 3 }],
    ['list_sessions', { workspaceId: 'd' }, { generation: 3 }]]);
});

test('tapping a recent session resumes it in its workspace and opens the resumed agent', async () => {
  pages = { d: { sessions: [saved('d1', 5)] } };
  await home();
  request.mockImplementationOnce(() => Promise.resolve({ tabId: 't9', agentIds: ['n1', 'n2'] }));
  await press(row('Sesión d1'));
  expect(request).toHaveBeenLastCalledWith('resume_session', { workspaceId: 'd', sessionId: 'd1' }, { generation: 2 });
  expect(onOpen).toHaveBeenCalledWith({ id: 'n1', title: 'Sesión d1', resumedGeneration: 2 });
});

test.each([
  [() => Promise.resolve({ tabId: 't9', agentIds: [] }), strings.openingOnDesktop],
  [() => Promise.reject(new RemoteError('not_found')), strings.sessionGone],
  [() => Promise.reject(new RemoteError('internal')), strings.resumeFailed],
])('a resume without an agent shows a note instead of opening (%#)', async (reply, note) => {
  pages = { w: { sessions: [saved('r1', 5)] } };
  await home();
  request.mockImplementationOnce(reply);
  await press(row('Sesión r1'));
  expect(onOpen).not.toHaveBeenCalled();
  expect(section('Sesiones recientes')).toContain(note);
});
