import { act, useState } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection } from '../../connection';
import type { Agent, Results, Workspace } from '../../protocol';
import { feedback } from '../../feedback';
import { setLanguage, strings } from '../../strings';
import { AgentScreen } from '../AgentScreen';
import { DesktopScreen } from '../DesktopScreen';
import type { Listen } from '../remoteEvents';

jest.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: jest.fn() }) },
  BackHandler: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  Keyboard: { isVisible: () => false, addListener: jest.fn(() => ({ remove: jest.fn() })) },
  FlatList: 'FlatList', Image: 'Image', KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal',
  Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
  Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392 }),
  PanResponder: { create: (panHandlers: object) => ({ panHandlers }) },
  Animated: { View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } },
    timing: jest.fn(() => ({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() })),
    sequence: jest.fn(), loop: () => ({ start: jest.fn(), stop: jest.fn() }) },
  Easing: { sin: jest.fn(), cubic: jest.fn(), linear: jest.fn(), inOut: (value: unknown) => value, out: (value: unknown) => value },
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'View', SafeAreaView: 'View',
  useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Path: 'Path', Ellipse: 'Ellipse',
  Rect: 'Rect', Circle: 'Circle', G: 'G', Defs: 'Defs', LinearGradient: 'LinearGradient', RadialGradient: 'RadialGradient', Stop: 'Stop' }));
jest.mock('../../ui/brand/Badge', () => ({ Badge: 'Badge' }));
jest.mock('../../ui/Brand', () => ({ AnimatedLogo: 'AnimatedLogo', AnimatedBanner: 'AnimatedBanner' }));
jest.mock('../../ui/brand/PairingArt', () => ({ PairingSky: 'PairingSky', PulseRing: 'PulseRing' }));
jest.mock('../../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('../../ui/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('expo-local-authentication', () => ({}));
jest.mock('../../features/composer/pickers', () => ({ pickFiles: jest.fn(), openFile: jest.fn() }));
jest.mock('../../feedback', () => ({ ...jest.requireActual('../../feedback'), feedback: jest.fn() }));

const NOW = Date.UTC(2026, 9, 10, 12, 0);
const generation = 3;
const request = jest.fn();
const connection = { generation, request } as unknown as Connection;
const listen = jest.fn<ReturnType<Listen>, Parameters<Listen>>(() => jest.fn());
const agent: Agent = { id: 'a3', title: 'Agente', state: 'ready', running: false, light: 'idle',
  mode: 'normal', cwd: '/w', dialogs: [] };
const workspace: Workspace = { id: 'w1', name: 'Proyecto', root: '/w', tabs: [
  { id: 't1', title: 'Primera', started: true, agents: [agent] },
] };

const usage = (range = 'all'): Results['usage_stats'] & { future?: string } => ({
  future: 'ignored',
  subscription: { providers: [{
    id: 'openai-codex', title: 'ChatGPT · Codex', status: 'ok', plan: 'plus', fetchedAt: NOW - 5 * 60_000,
    limits: [{ name: 'codex', limitReached: true, windows: [
      { label: '5h', percent: 130, resetsAt: NOW + 2 * 3_600_000 },
      { label: 'week', percent: 9, used: 1_200_000, budget: 5_000_000 },
    ] }],
  }], others: ['Anthropic'] },
  stats: { range: range as 'all', totals: { tokens: 2_665_000, cost: 3.45, sessions: 3, messages: 4, activeDays: 2,
    input: 1310, output: 155, cacheRead: 1000, cacheWrite: 200 },
  daily: [{ date: '2026-10-08', tokens: 300, cost: 0.25 }, { date: '2026-10-09', tokens: 2365, cost: 1.51 }],
  models: [{ name: 'gpt-5.5', provider: 'openai-codex', messages: 4, tokens: 2665, cost: 1.76, share: 1 }],
  projects: [{ name: '/Users/osdy/project', sessions: 3, messages: 4, tokens: 2665, cost: 1.76 }],
  notes: ['2 session files skipped'] },
});

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  jest.clearAllMocks();
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  setLanguage('es');
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  jest.restoreAllMocks();
  setLanguage('es');
});

const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const texts = () => nodes('Text').map((node) => node.children.join(''));
const labelled = (label: string) => nodes('Pressable').filter((node) => node.props.accessibilityLabel === label ||
  (!node.props.accessibilityLabel && node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length > 0));
async function press(label: string) {
  const targets = labelled(label);
  expect(targets).toHaveLength(1);
  expect(targets[0].props.disabled).not.toBe(true);
  await act(async () => { targets[0].props.onPress(); });
}
const usageCalls = () => request.mock.calls.filter(([method]) => method === 'usage_stats');

function desktop(answer: (method: string, params?: Record<string, unknown>) => unknown) {
  request.mockImplementation(async (method: string, params?: Record<string, unknown>) => {
    const result = answer(method, params);
    if (result instanceof Error) throw result;
    return result ?? (method === 'list_agents' ? { workspaces: [workspace] } : {});
  });
}

async function openUsage() {
  await act(async () => root.render(<AgentScreen agentId={agent.id} agent={agent} inventoryGeneration={generation}
    gone={false} status="connected" connection={connection} listen={listen} onDropDialog={jest.fn()} />));
  await press('Consumo');
}

test('the usage sheet asks for usage_stats on open and shows the provider card, its limit and windows', async () => {
  desktop((method, params) => method === 'usage_stats' ? usage(params?.range as string) : undefined);
  await openUsage();
  expect(usageCalls()).toEqual([['usage_stats', { range: 'all' }, { generation }]]);
  expect(nodes('Modal')).toHaveLength(1);
  expect(texts()).toEqual(expect.arrayContaining(['Consumo', 'Suscripción', 'Estadísticas locales',
    'ChatGPT · Codex', 'plus', 'Al día', 'Actualizado hace 5 min', 'codex', 'Límite alcanzado',
    '5h', '130%', 'Se restablece en 2 h', 'week', '9%', '1.2M / 5M', 'Anthropic', 'Sin datos de uso']));
  // The bar stops at 100 while the text keeps the real number.
  const fills = root.container.queryAll((node) => node.props.testID === 'usage-window-fill');
  expect(fills.map((node) => node.props.style[1].width)).toEqual(['100%', '9%']);
});

test('while the subscription is still loading the sheet asks again, keeping refresh, until it is read', async () => {
  jest.useFakeTimers();
  let reads = 0;
  desktop((method) => {
    if (method !== 'usage_stats') return undefined;
    reads += 1;
    return reads < 3 ? { ...usage(), subscription: { providers: [], loading: true } } : usage();
  });
  try {
    await openUsage();
    await press('Actualizar');
    expect(texts()).toContain('Leyendo el consumo de la suscripción…');
    await act(async () => { jest.advanceTimersByTime(3000); });
    expect(usageCalls()).toEqual([['usage_stats', { range: 'all' }, { generation }],
      ['usage_stats', { range: 'all', refresh: true }, { generation }],
      ['usage_stats', { range: 'all', refresh: true }, { generation }]]);
    expect(texts()).toContain('ChatGPT · Codex');
    await act(async () => { jest.advanceTimersByTime(10_000); });
    expect(usageCalls()).toHaveLength(3);
  } finally {
    jest.useRealTimers();
  }
});

test('closing the sheet stops asking again while the subscription loads', async () => {
  jest.useFakeTimers();
  desktop((method) => method === 'usage_stats' ? { ...usage(), subscription: { providers: [], loading: true } } : undefined);
  try {
    await openUsage();
    expect(usageCalls()).toHaveLength(1);
    await press('Cerrar');
    await act(async () => { jest.advanceTimersByTime(10_000); });
    expect(usageCalls()).toHaveLength(1);
  } finally {
    jest.useRealTimers();
  }
});

test('Refresh asks again with refresh: true', async () => {
  desktop((method) => method === 'usage_stats' ? usage() : undefined);
  await openUsage();
  await press('Actualizar');
  expect(usageCalls()).toEqual([['usage_stats', { range: 'all' }, { generation }],
    ['usage_stats', { range: 'all', refresh: true }, { generation }]]);
});

test('Local stats shows totals, breakdown, models and the project folder name, and re-asks per range', async () => {
  desktop((method, params) => method === 'usage_stats' ? usage(params?.range as string) : undefined);
  await openUsage();
  await press('Estadísticas locales');
  expect(texts()).toEqual(expect.arrayContaining(['Tokens', '2.7M', 'Costo', '$3.45', 'Sesiones', '3', 'Mensajes', '4',
    'Días activos', '2', 'Entrada', '1.3K', 'Salida', '155', 'Lectura de caché', '1K', 'Escritura de caché', '200',
    'gpt-5.5', '100%', 'project', '$1.76', 'ⓘ 2 session files skipped']));
  expect(texts()).not.toContain('/Users/osdy/project');
  expect(root.container.queryAll((node) => node.props.accessibilityLabel?.includes?.('/Users/osdy/project'))).not.toHaveLength(0);
  expect(nodes('Rect').length).toBeGreaterThanOrEqual(2);
  await press('7 días');
  expect(usageCalls().at(-1)).toEqual(['usage_stats', { range: '7d' }, { generation }]);
  await press('30 días');
  expect(usageCalls().at(-1)).toEqual(['usage_stats', { range: '30d' }, { generation }]);
});

test('an older desktop without usage_stats asks to update; not_ready offers retry', async () => {
  desktop((method) => method === 'usage_stats' ? new RemoteError('unknown_method') : undefined);
  await openUsage();
  expect(texts()).toContain('Actualiza Osdy Code Desktop para ver el consumo');
  expect(labelled('Reintentar')).toHaveLength(0);
  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text'] });
  setLanguage('en');
  desktop((method) => method === 'usage_stats' ? new RemoteError('unknown_method') : undefined);
  await act(async () => root.render(<AgentScreen agentId={agent.id} agent={agent} inventoryGeneration={generation}
    gone={false} status="connected" connection={connection} listen={listen} onDropDialog={jest.fn()} />));
  await press('Usage');
  expect(texts()).toContain('Update Osdy Code Desktop to see usage');
  setLanguage('es');
  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text'] });
  let ready = false;
  desktop((method) => method === 'usage_stats' ? ready ? usage() : new RemoteError('not_ready') : undefined);
  await openUsage();
  ready = true;
  await press('Reintentar');
  expect(texts()).toContain('ChatGPT · Codex');
});

function Shell({ onOpen, onBack = jest.fn(), drawer = false }: {
  onOpen: jest.Mock; onBack?: jest.Mock; drawer?: boolean;
}) {
  const [drawerOpen, setDrawerOpen] = useState(drawer);
  return <DesktopScreen name="Desktop" status="connected" connection={connection} listen={listen} dialogs={new Map()}
    onDropDialog={jest.fn()} onBack={onBack} onOpen={onOpen} drawerOpen={drawerOpen}
    onOpenDrawer={() => setDrawerOpen(true)} onCloseDrawer={() => setDrawerOpen(false)} />;
}
const drawerAdd = () => {
  const drawer = nodes('View').find(({ props }) => props.accessibilityViewIsModal);
  const buttons = drawer!.queryAll((node) => node.type === 'Pressable' && node.props.accessibilityLabel === 'Nueva sesión');
  expect(buttons).toHaveLength(1);
  return buttons[0];
};

async function chooseAgent() {
  const callsBefore = request.mock.calls.length;
  await act(async () => { drawerAdd().props.onPress(); });
  const modals = nodes('Modal');
  expect(modals).toHaveLength(1);
  expect(request.mock.calls).toHaveLength(callsBefore);
  const options = modals[0].queryAll((node) => node.type === 'Pressable' && node.props.accessibilityLabel === 'Agente');
  expect(options).toHaveLength(1);
  expect(options[0].props.disabled).not.toBe(true);
  await act(async () => { options[0].props.onPress(); });
}

test("the drawer's Agent choice opens a new session in its workspace and opens the new agent", async () => {
  desktop((method) => method === 'new_session' ? { tabId: 't9', agentIds: ['a12'] } : undefined);
  const onOpen = jest.fn();
  await act(async () => root.render(<Shell onOpen={onOpen} drawer />));
  expect(drawerAdd().props.disabled).toBe(false);
  await chooseAgent();
  expect(nodes('Modal')).toHaveLength(0);
  expect(request).toHaveBeenCalledWith('new_session', { workspaceId: 'w1' }, { generation });
  expect(onOpen).toHaveBeenCalledWith({ id: 'a12', title: 'Nueva sesión', resumedGeneration: generation });
  expect(nodes('View').some(({ props }) => props.accessibilityViewIsModal)).toBe(false);
});

test("a failed new session shows the desktop's reason and enables + again", async () => {
  let answer: (() => void) | undefined;
  let code = 'not_ready';
  request.mockImplementation((method: string) => method === 'new_session'
    ? new Promise((_, reject) => { answer = () => reject(new RemoteError(code)); })
    : Promise.resolve({ workspaces: [workspace] }));
  const onOpen = jest.fn();
  await act(async () => root.render(<Shell onOpen={onOpen} drawer />));
  await chooseAgent();
  expect(drawerAdd().props.disabled).toBe(true);
  await act(async () => { answer!(); });
  expect(texts()).toContain(strings.newSessionNotReady);
  expect(drawerAdd().props.disabled).toBe(false);
  code = 'unknown_method';
  await chooseAgent();
  await act(async () => { answer!(); });
  expect(texts()).toContain('Actualiza Osdy Code Desktop para abrir sesiones nuevas');
  code = 'not_found';
  await chooseAgent();
  await act(async () => { answer!(); });
  expect(texts()).toContain(strings.workspaceGone);
  expect(onOpen).not.toHaveBeenCalled();
});

test("Inicio's center + opens a new session in the current workspace", async () => {
  desktop((method) => method === 'new_session' ? { tabId: 't9', agentIds: ['a12'] } : undefined);
  const onOpen = jest.fn();
  await act(async () => root.render(<Shell onOpen={onOpen} />));
  const add = labelled('Nueva sesión');
  expect(add).toHaveLength(1);
  expect(add[0].props.disabled).toBe(false);
  await act(async () => { add[0].props.onPress(); });
  expect(request).toHaveBeenCalledWith('new_session', { workspaceId: 'w1' }, { generation });
  expect(onOpen).toHaveBeenCalledWith({ id: 'a12', title: 'Nueva sesión', resumedGeneration: generation });
});

const created = () => jest.mocked(feedback).mock.calls.filter(([kind]) => kind === 'created');

test('a new session cues once, only after the desktop answers with the new agent', async () => {
  let answer!: () => void;
  request.mockImplementation((method: string) => method === 'new_session'
    ? new Promise((resolve) => { answer = () => resolve({ tabId: 't9', agentIds: ['a12'] }); })
    : Promise.resolve({ workspaces: [workspace] }));
  const onOpen = jest.fn();
  await act(async () => root.render(<Shell onOpen={onOpen} />));
  await act(async () => { labelled('Nueva sesión')[0].props.onPress(); });
  expect(created()).toEqual([]);
  await act(async () => { answer(); });
  expect(created()).toEqual([['created']]);
  expect(onOpen).toHaveBeenCalledTimes(1);
});

test.each([
  ['no agent yet', { tabId: 't9', agentIds: [] }],
  ['a malformed answer', { tabId: 't9', agentIds: [7] }],
  ['a failure', new RemoteError('not_ready')],
  ['a disconnect', new RemoteError('disconnected')],
])('a new session gives no created cue for %s', async (_, result) => {
  desktop((method) => method === 'new_session' ? result : undefined);
  const onOpen = jest.fn();
  await act(async () => root.render(<Shell onOpen={onOpen} />));
  await act(async () => { labelled('Nueva sesión')[0].props.onPress(); });
  expect(request).toHaveBeenCalledWith('new_session', { workspaceId: 'w1' }, { generation });
  expect(created()).toEqual([]);
  expect(onOpen).not.toHaveBeenCalled();
});

test('a new session answered after a reconnect gives no created cue', async () => {
  let answer!: () => void;
  request.mockImplementation((method: string) => method === 'new_session'
    ? new Promise((resolve) => { answer = () => resolve({ tabId: 't9', agentIds: ['a12'] }); })
    : Promise.resolve({ workspaces: [workspace] }));
  const onOpen = jest.fn();
  await act(async () => root.render(<Shell onOpen={onOpen} />));
  await act(async () => { labelled('Nueva sesión')[0].props.onPress(); });
  const live = connection as unknown as { generation: number };
  live.generation = generation + 1;
  try {
    await act(async () => { answer(); });
  } finally {
    live.generation = generation;
  }
  expect(created()).toEqual([]);
  expect(onOpen).not.toHaveBeenCalled();
});
