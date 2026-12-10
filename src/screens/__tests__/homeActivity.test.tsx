import { act } from 'react';
import { createRoot, type Root, type TestInstance } from 'test-renderer';
import type { Connection } from '../../connection';
import type { Activity, Agent, Workspace } from '../../protocol';
import { setLanguage } from '../../strings';
import { DesktopScreen } from '../DesktopScreen';
import { HomeScreen } from '../HomeScreen';
import type { Listen, RemoteFrame } from '../remoteEvents';

jest.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: jest.fn() }) },
  BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
  Keyboard: { isVisible: () => false, addListener: () => ({ remove: jest.fn() }) },
  FlatList: 'FlatList', Image: 'Image', KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal',
  Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
  Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392 }),
  PanResponder: { create: (panHandlers: object) => ({ panHandlers }) },
  Animated: { View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } },
    timing: () => ({ start: jest.fn(), stop: jest.fn() }), sequence: jest.fn(), loop: () => ({ start: jest.fn(), stop: jest.fn() }) },
  Easing: { cubic: jest.fn(), inOut: (value: unknown) => value, out: (value: unknown) => value },
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Path: 'Path', Ellipse: 'Ellipse',
  Rect: 'Rect', Circle: 'Circle', G: 'G', Defs: 'Defs', LinearGradient: 'LinearGradient', RadialGradient: 'RadialGradient', Stop: 'Stop' }));
jest.mock('../../features/composer', () => ({
  AttachmentTray: 'AttachmentTray', AttachSheet: () => null, ComposerBar: 'ComposerBar', ContextMeter: 'ContextMeter',
  ContextSheet: () => null, EffortSheet: () => null, ModelSheet: () => null,
  useAttachments: () => ({ chips: [], uploadIds: [] }),
  useLiveComposer: () => ({ setSheet: () => {}, errorFor: () => undefined }),
}));
jest.mock('../../ui/Brand', () => ({ AnimatedLogo: 'AnimatedLogo' }));
jest.mock('../../ui/brand/PairingArt', () => ({ PairingSky: 'PairingSky', PulseRing: 'PulseRing' }));
jest.mock('../../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('../../ui/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('expo-local-authentication', () => ({}));

const generation = 4;
const base: Agent = { id: 'w1', title: 'Composer', state: 'ready', running: true, light: 'working',
  mode: 'normal', cwd: '/w', dialogs: [] };
const agents: Agent[] = [
  base,
  { ...base, id: 's1', title: 'Con subagentes', light: 'subagents' },
  { ...base, id: 'j1', title: 'Con procesos', light: 'jobs' },
  { ...base, id: 'n1', title: 'Espera', light: 'needs_you' },
  { ...base, id: 'i1', title: 'Quieto', light: 'idle', running: false },
];
const workspaceWith = (list: Agent[]): Workspace => ({ id: 'w', name: 'Proyecto', root: '/w',
  tabs: [{ id: 't', title: 'Tab', started: true, agents: list }] });
const activity: Activity = {
  subagents: [
    { id: 'a', name: 'reviewer', status: 'running', lastStep: 'writing tests', elapsedMs: 62000 },
    { id: 'b', name: 'explorer', status: 'running' },
    { id: 'c', name: 'reader', status: 'done' },
  ],
  jobs: [{ id: 'x', label: 'npm test', status: 'running' }, { id: 'y', label: 'npm ci', status: 'running' },
    { id: 'z', label: 'tsc', status: 'exited', exitCode: 0 }],
  todos: [],
};

let root: Root;
let listeners: Set<(frame: RemoteFrame) => void>;
let request: jest.Mock;
let connection: Connection;
let listen: Listen;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  setLanguage('es');
  root = createRoot({ textComponentTypes: ['Text'] });
  listeners = new Set();
  request = jest.fn((method: string) => Promise.resolve(method === 'list_agents' ? { workspaces: [workspaceWith(agents)] } : {}));
  connection = { generation, request } as unknown as Connection;
  listen = (_, listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
});
afterEach(() => act(() => root.unmount()));

const emit = (frame: RemoteFrame) => act(() => { for (const listener of [...listeners]) listener(frame); });
const snapshot = (agentId: string, fields: object = { activity }) =>
  emit({ event: 'snapshot', data: { agentId, epoch: 1, omitted: 0, items: [], ...fields } });
const calls = () => request.mock.calls.map(([method, params]) => [method, params?.agentId]);
const textOf = (node: TestInstance | string): string =>
  typeof node === 'string' ? node : node.children.map(textOf).join('');
const lines = () => root.container.queryAll((node) => node.type === 'Text').map(textOf);
const count = (label: string) => root.container.queryAll((node) => node.type === 'View' &&
  typeof node.props.accessibilityLabel === 'string' && node.props.accessibilityLabel.startsWith(`${label}: `))
  .map((node) => node.props.accessibilityLabel);
const card = (title: string) => root.container.queryAll((node) => node.type === 'Pressable' &&
  node.queryAll((child) => child.type === 'Text' && textOf(child) === title).length > 0)[0];
const home = (list = agents) => act(() => root.render(<HomeScreen name="Mac" status="connected"
  connection={connection} listen={listen} loadFailed={false} workspaces={[workspaceWith(list)]}
  dialogs={new Map()} onDropDialog={jest.fn()} onOpen={jest.fn()} />));

test('Inicio subscribes only to agents in progress and keeps the light counts until activity arrives', () => {
  home();
  expect(calls()).toEqual([['subscribe', 'w1'], ['subscribe', 's1'], ['subscribe', 'j1']]);
  expect(count('Subagentes')).toEqual(['Subagentes: 1']);
  expect(count('Procesos')).toEqual(['Procesos: 1']);
});

test('Inicio counts running subagents and jobs from activity and lists the subagents on the card', () => {
  home();
  snapshot('w1');
  // w1 reports two running of each; s1 and j1 still stand in with their light.
  expect(count('Subagentes')).toEqual(['Subagentes: 3']);
  expect(count('Procesos')).toEqual(['Procesos: 3']);
  const rows = card('Composer').queryAll((node) => node.type === 'Text').map(textOf);
  expect(rows).toEqual(expect.arrayContaining(['reviewer · En ejecución · writing tests', '1:02',
    'explorer · En ejecución', 'reader · Completado']));
  snapshot('s1', { activity: { subagents: [], jobs: [], todos: [] } });
  snapshot('j1', { activity: { subagents: [], jobs: [], todos: [] } });
  expect(count('Subagentes')).toEqual(['Subagentes: 2']);
  expect(count('Procesos')).toEqual(['Procesos: 2']);
  emit({ event: 'patch', data: { agentId: 'w1', epoch: 1, from: 0, items: [], running: true,
    activity: { ...activity, subagents: Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, name: `helper ${i}`, status: 'running' })) } } });
  expect(count('Subagentes')).toEqual(['Subagentes: 6']);
  expect(lines()).toEqual(expect.arrayContaining(['helper 3 · En ejecución', '+2 más']));
  expect(lines()).not.toContain('helper 4 · En ejecución');
});

test('Inicio diffs the set on inventory changes and unsubscribes everything on unmount', () => {
  home();
  request.mockClear();
  home(agents.map((agent) => ({ ...agent })));
  expect(calls()).toEqual([]);
  home(agents.map((agent) => agent.id === 's1' ? { ...agent, light: 'idle' as const } : agent));
  expect(calls()).toEqual([['unsubscribe', 's1']]);
  act(() => root.unmount());
  expect(calls().slice(1)).toEqual([['unsubscribe', 'w1'], ['unsubscribe', 'j1']]);
  root = createRoot({ textComponentTypes: ['Text'] });
});

test('opening a chat from Inicio unsubscribes before the chat subscribes the same agent, and back', async () => {
  const props = { name: 'Desktop', status: 'connected' as const, connection, listen, dialogs: new Map(),
    onDropDialog: jest.fn(), onBack: jest.fn(), onOpen: jest.fn() };
  await act(async () => root.render(<DesktopScreen {...props} />));
  expect(calls()).toEqual([['list_agents', undefined], ['subscribe', 'w1'], ['subscribe', 's1'], ['subscribe', 'j1']]);
  request.mockClear();
  await act(async () => root.render(<DesktopScreen {...props} selectedAgent={{ id: 'w1', title: 'Composer' }} />));
  // Desktop subscriptions are per connection: the chat's subscribe must come last.
  expect(calls()).toEqual([['unsubscribe', 'w1'], ['unsubscribe', 's1'], ['unsubscribe', 'j1'], ['subscribe', 'w1']]);
  request.mockClear();
  await act(async () => root.render(<DesktopScreen {...props} />));
  expect(calls()).toEqual([['unsubscribe', 'w1'], ['subscribe', 'w1'], ['subscribe', 's1'], ['subscribe', 'j1']]);
});
