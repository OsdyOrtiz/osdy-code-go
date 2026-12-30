import { PermissionStatus, useCameraPermissions } from 'expo-camera';
import { useFonts } from 'expo-font';
import * as LocalAuthentication from 'expo-local-authentication';
import { getItemAsync, setItemAsync } from 'expo-secure-store';
import { act, createElement, Fragment, useEffect, useImperativeHandle, useState } from 'react';
import { Alert, Animated, AppState, BackHandler, Easing, Keyboard, type KeyboardEvent, type KeyboardEventName } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import App from '../../../App';
import { RemoteError, type Connection } from '../../connection';
import { setAppLock } from '../../appLock';
import { forgetDesktop, listDesktops, readRelay, readToken, renameDesktop, saveDesktop, saveRelayDesktop } from '../../desktops';
import { AppSettingsProvider } from '../../features/account';
import { feedback } from '../../feedback';
import { openFile, pickFiles } from '../../features/composer/pickers';
import type { Activity, Agent, Composer, Git, Terminal, Workspace } from '../../protocol';
import type { RelayEndpoint } from '../../relay';
import type { LinkHandlers } from '../../relay/link';
import { setLanguage, strings } from '../../strings';
import type { TranscriptEvent } from '../../transcript';
import { colors, DEFAULT_THEME, setTheme } from '../../ui/theme';
import { AgentScreen } from '../AgentScreen';
import { DesktopScreen } from '../DesktopScreen';
import { DesktopsScreen } from '../DesktopsScreen';
import { HomeScreen } from '../HomeScreen';
import { PairedScreen } from '../PairedScreen';
import { PairingScreen } from '../PairingScreen';
import type { Listen } from '../remoteEvents';
import { ScanScreen } from '../ScanScreen';

jest.mock('expo-camera', () => ({ CameraView: 'CameraView', useCameraPermissions: jest.fn(),
  PermissionStatus: { GRANTED: 'granted', DENIED: 'denied' } }));

jest.mock('expo-font', () => ({ useFonts: jest.fn() }));
jest.mock('../../desktops', () => ({
  listDesktops: jest.fn().mockResolvedValue([]), readToken: jest.fn(), forgetDesktop: jest.fn(), saveDesktop: jest.fn(),
  readRelay: jest.fn(), saveRelayDesktop: jest.fn(), renameDesktop: jest.fn(),
}));
const mockRelayLinks: { endpoint: RelayEndpoint; handlers: LinkHandlers; send: jest.Mock; close: jest.Mock }[] = [];
jest.mock('../../relay/link', () => ({ RelayLink: class {
  send = jest.fn();
  close = jest.fn();
  constructor(endpoint: RelayEndpoint, handlers: LinkHandlers) { mockRelayLinks.push(Object.assign(this, { endpoint, handlers })); }
} }));
jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), getItemAsync: jest.fn(), setItemAsync: jest.fn() }));
jest.mock('../../ui/Intro', () => ({ Intro: 'Intro' }));
jest.mock('../../ui/Backdrop', () => ({ Backdrop: 'Backdrop' }));
jest.mock('expo-status-bar', () => ({ StatusBar: 'StatusBar' }));
jest.mock('expo-constants', () => ({
  __esModule: true, default: { expoConfig: { extra: { eas: { projectId: 'fixture' } } } },
}));
const expoToken = 'ExponentPushToken[test]';
const mockGetExpoPushTokenAsync = jest.fn().mockResolvedValue({ data: expoToken });
const defaultNotificationAction = 'expo.modules.notifications.actions.DEFAULT';
const notificationResponse = (data: Record<string, unknown>, actionIdentifier = defaultNotificationAction) => ({
  actionIdentifier, notification: { request: { identifier: 'test-push', content: { data } } },
});
const mockGetLastNotificationResponse = jest.fn<ReturnType<typeof notificationResponse> | null, []>();
const mockClearLastNotificationResponse = jest.fn();
const mockAddNotificationResponseListener = jest.fn((_listener: (response: ReturnType<typeof notificationResponse>) => void) =>
  ({ remove: jest.fn() }));
const mockNotificationModule = jest.fn(() => ({
  setNotificationHandler: jest.fn(),
  DEFAULT_ACTION_IDENTIFIER: defaultNotificationAction,
  addNotificationResponseReceivedListener: mockAddNotificationResponseListener,
  getLastNotificationResponse: mockGetLastNotificationResponse,
  clearLastNotificationResponse: mockClearLastNotificationResponse,
  setNotificationChannelAsync: jest.fn().mockResolvedValue(null),
  AndroidImportance: { HIGH: 4 },
  getPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
  addPushTokenListener: () => ({ remove: jest.fn() }),
  getExpoPushTokenAsync: mockGetExpoPushTokenAsync,
}));
jest.mock('expo-notifications', () => mockNotificationModule());

let mockWidth = 392;
let mockReducedMotion = true;
const mockScrollToEnd = jest.fn();
const mockScrollToOffset = jest.fn();
const mockReact = { createElement, useImperativeHandle };
jest.mock('react-native', () => ({
  Alert: { alert: jest.fn() },
  AppState: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  BackHandler: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  Keyboard: { dismiss: jest.fn(), isVisible: () => false, addListener: jest.fn(() => ({ remove: jest.fn() })) },
  // Host node for inspecting the list configuration and explicit scroll requests.
  FlatList: jest.requireActual<typeof import('react')>('react').forwardRef(function MockFlatList(props: object, ref) {
    mockReact.useImperativeHandle(ref, () => ({ scrollToEnd: mockScrollToEnd, scrollToOffset: mockScrollToOffset }));
    return mockReact.createElement('FlatList', props);
  }), Image: 'Image', KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal',
  Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
  Platform: { OS: 'android', constants: {} }, useWindowDimensions: () => ({ width: mockWidth, height: 800 }),
  PanResponder: { create: (panHandlers: object) => ({ panHandlers }) },
  Animated: { View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } },
    createAnimatedComponent: (component: unknown) => component,
    timing: jest.fn(() => ({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() })),
    sequence: jest.fn(), loop: () => ({ start: jest.fn(), stop: jest.fn() }) },
  Easing: { sin: jest.fn(), cubic: jest.fn(), inOut: (value: unknown) => value, out: (value: unknown) => value },
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'View', SafeAreaView: 'View',
  useSafeAreaInsets: () => ({ bottom: 12 }) }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', SvgXml: 'SvgXml', Path: 'Path', Ellipse: 'Ellipse',
  Rect: 'Rect', Circle: 'Circle', G: 'G', Defs: 'Defs', LinearGradient: 'LinearGradient', RadialGradient: 'RadialGradient', Stop: 'Stop' }));
jest.mock('../../ui/brand/Badge', () => ({ Badge: 'Badge' }));
jest.mock('../../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('../../ui/useReducedMotion', () => ({ useReducedMotion: () => mockReducedMotion }));
jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn(), isEnrolledAsync: jest.fn(), authenticateAsync: jest.fn(),
  SecurityLevel: { NONE: 0 }, getEnrolledLevelAsync: jest.fn(async () => 1),
}));
jest.mock('react-native-webview', () => ({
  WebView: jest.requireActual<typeof import('react')>('react').forwardRef(function MockTerminalWebView(props: object, ref) {
    mockReact.useImperativeHandle(ref, () => ({ injectJavaScript: jest.fn() }));
    return mockReact.createElement('WebView', props);
  }),
}));
jest.mock('../../features/composer/pickers', () => ({ pickFiles: jest.fn(), openFile: jest.fn() }));
jest.mock('../../feedback', () => ({ ...jest.requireActual('../../feedback'), feedback: jest.fn() }));

const generation = 3;
const request = jest.fn();
const connection = { generation, request } as unknown as Connection;
const unlisten = jest.fn();
const listen = jest.fn<ReturnType<Listen>, Parameters<Listen>>(() => unlisten);
const onOpen = jest.fn();
const onBack = jest.fn();
const onOpenDrawer = jest.fn();
const onDropDialog = jest.fn();
const agent: Agent = {
  id: 'active', title: 'Agente activo', state: 'ready', running: true, light: 'working',
  mode: 'normal', cwd: '/workspace', dialogs: [],
};
const other: Agent = { ...agent, id: 'other', title: 'Otro agente', light: 'idle', running: false };
const workspace: Workspace = { id: 'w', name: 'Proyecto', root: '/workspace', tabs: [
  { id: 'first', title: 'Primera', started: true, agents: [agent] },
  { id: 'second', title: 'Segunda', started: true, agents: [other] },
] };
const activity: Activity = {
  subagents: [
    { id: 'explore', name: 'Repository explorer', status: 'running', elapsedMs: 62000, lastStep: 'Read AgentScreen.tsx' },
    { id: 'review', name: 'Reviewer', status: 'done' },
  ],
  jobs: [{ id: 'test', label: 'npm test', status: 'running' }],
  todos: [],
};
const todoTitle = 'Revisar cambios de la sesión';
const todoActivity: Activity = {
  subagents: [], jobs: [], todos: [
    { id: 1, title: 'Leer el protocolo', status: 'done' },
    { id: 2, title: todoTitle, status: 'in_progress' },
    { id: 3, title: 'Probar la sincronización', status: 'pending' },
    { id: 4, title: 'Confirmar el diseño', status: 'blocked' },
  ],
};

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockGetLastNotificationResponse.mockReset().mockReturnValue(null);
  request.mockResolvedValue({ workspaces: [workspace] });
  mockWidth = 392;
  mockReducedMotion = true;
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  jest.restoreAllMocks();
  setLanguage('es');
  jest.useRealTimers();
});

const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const brand = (kind: 'logo' | 'banner') => nodes('View').filter(({ props }) => props.testID === `animated-${kind}`);
const texts = () => nodes('Text').map((node) => node.children.join(''));
// Home's recent sessions read `list_sessions`; flows that check the live inventory leave it out.
const inventoryCalls = () => request.mock.calls.filter(([method]) => method !== 'list_sessions');
/** `scope` narrows the search, e.g. to the drawer when Home lists the same agent in Sesiones abiertas. */
function press(label: string, scope?: { queryAll: typeof root.container.queryAll }) {
  const pressables = scope ? scope.queryAll((node) => node.type === 'Pressable') : nodes('Pressable');
  const targets = pressables.filter((node) => node.props.accessibilityLabel === label ||
    (!node.props.accessibilityLabel && node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length > 0));
  expect(targets).toHaveLength(1);
  expect(targets[0].props.disabled).not.toBe(true);
  act(() => { targets[0].props.onPress(); });
}
function closeSheet() {
  const modals = nodes('Modal');
  expect(modals).toHaveLength(1);
  act(() => modals[0].props.onRequestClose());
  expect(nodes('Modal')).toHaveLength(0);
}
const advance = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
function renderAgent(current = agent, gone = false) {
  act(() => root.render(<AgentScreen onOpenDrawer={onOpenDrawer} agentId={current.id} agent={current}
    inventoryGeneration={generation} gone={gone} status="connected" connection={connection}
    listen={listen} onDropDialog={onDropDialog} />));
}

function emitTranscript(frame: TranscriptEvent) {
  act(() => {
    for (const [, receive] of listen.mock.calls) receive(frame);
  });
}
const liveGit: Git = { branch: 'feat/desktop-parity-ui', changes: [
  { path: 'src/screens/AgentScreen.tsx', status: 'modified', added: 42, removed: 18 },
  { path: 'src/ui/TabBar.tsx', status: 'modified', added: 6, removed: 2 },
  { path: 'src/screens/__tests__/liveGit.test.tsx', status: 'untracked', added: 24, removed: 0 },
] };
const activitySnapshot = (activity: Activity, git: Git | undefined = liveGit) => emitTranscript({
  event: 'snapshot', data: { agentId: agent.id, epoch: 1, omitted: 0, items: [], activity, ...(git && { git }) },
});
const gpt = { id: 'gpt-5.5', name: 'GPT-5.5', provider: 'openai-codex' };
const opus = { id: 'claude-opus-4.7', name: 'Claude Opus 4.7', provider: 'anthropic' };
const liveComposer: Composer = {
  models: [gpt, opus], model: gpt,
  thinkingLevels: ['off', 'minimal', 'low', 'medium', 'high', 'xhigh'], thinkingLevel: 'medium',
  context: { tokens: 55040, window: 128000, percent: 43 }, compacting: false,
  plan: { windows: [{ label: 'Límite de 5 horas', percent: 64 }, { label: 'Límite semanal', percent: 27 }] },
};
const composerSnapshot = (agentId = agent.id) => emitTranscript({
  event: 'snapshot', data: { agentId, epoch: 1, omitted: 0, items: [], composer: liveComposer },
});
const composerPatch = (composer: Composer, agentId = agent.id, running = true) => emitTranscript({
  event: 'patch', data: { agentId, epoch: 1, from: 0, items: [], running, composer },
});
const activityPatch = (activity: Activity) => emitTranscript({
  event: 'patch', data: { agentId: agent.id, epoch: 1, from: 0, items: [], running: true, activity },
});

function emitKeyboard(name: KeyboardEventName) {
  act(() => {
    for (const [eventName, callback] of jest.mocked(Keyboard.addListener).mock.calls) {
      if (eventName === name) callback({} as KeyboardEvent);
    }
  });
}

const promptInput = () => nodes('TextInput').find((node) => node.props.accessibilityLabel === strings.promptPlaceholder);
function typePrompt(text: string) {
  const input = promptInput();
  expect(input?.props.editable).toBe(true);
  act(() => input!.props.onChangeText(text));
}

// A desktop with uploads: chunk answers wait for `release`; `prompt` answers with `promptResult`.
function uploadingDesktop(promptResult: () => Promise<unknown> = () => Promise.resolve({})) {
  const waiting: (() => void)[] = [];
  request.mockImplementation((method: string, params: Record<string, unknown>) => {
    if (method === 'upload_begin') return Promise.resolve({ uploadId: 'u1', chunkSize: 524288 });
    if (method === 'upload_chunk') return new Promise((resolve) => waiting.push(() => resolve({ received: 5 })));
    if (method === 'upload_end') return Promise.resolve({ kind: 'file', name: 'notas.txt', size: 5 });
    if (method === 'prompt') return promptResult();
    return Promise.resolve(method === 'list_agents' ? { workspaces: [workspace] } : {});
  });
  jest.mocked(pickFiles).mockResolvedValue([{ uri: 'file:///cache/notas.txt', name: 'notas.txt' }]);
  jest.mocked(openFile).mockReturnValue({ size: 5, read: async () => new Uint8Array(5), close: jest.fn() });
  return { release: () => act(async () => { while (waiting.length) waiting.shift()!(); await Promise.resolve(); }) };
}
const sendButton = () => nodes('Pressable').find((node) => node.props.accessibilityLabel === strings.send);

test('a prompt carries the finished uploads and clears their chips; send waits while one uploads', async () => {
  const desktopUploads = uploadingDesktop();
  renderAgent(other);
  composerSnapshot(other.id);
  press('Adjuntar archivo');
  press('Archivos');
  await act(async () => {});
  expect(request).toHaveBeenCalledWith('upload_begin', { agentId: other.id, name: 'notas.txt', size: 5 }, { generation });
  typePrompt('mira esto');
  expect(texts()).toEqual(expect.arrayContaining(['notas.txt', 'Subiendo 0%']));
  expect(sendButton()?.props.disabled).toBe(true);
  await desktopUploads.release();
  await act(async () => {});
  expect(texts()).toEqual(expect.arrayContaining(['notas.txt', 'Archivo']));
  press(strings.send);
  await act(async () => {});
  expect(request).toHaveBeenLastCalledWith('prompt',
    { agentId: other.id, text: 'mira esto', attachments: ['u1'] }, { generation });
  expect(texts()).not.toContain('notas.txt');
  expect(promptInput()?.props.value).toBe('');
  // The next prompt carries no attachments field at all.
  typePrompt('otra cosa');
  press(strings.send);
  await act(async () => {});
  expect(request).toHaveBeenLastCalledWith('prompt', { agentId: other.id, text: 'otra cosa' }, { generation });
});

test("a refused prompt keeps its attachment chips with the desktop's message", async () => {
  const refusal = 'GPT-5.5 does not accept images. Pick a model with image input.';
  const desktopUploads = uploadingDesktop(() => Promise.reject(new RemoteError('bad_request', refusal)));
  renderAgent(other);
  composerSnapshot(other.id);
  press('Adjuntar archivo');
  press('Archivos');
  await act(async () => {});
  await desktopUploads.release();
  await act(async () => {});
  typePrompt('describe la imagen');
  press(strings.send);
  await act(async () => {});
  expect(texts()).toEqual(expect.arrayContaining(['notas.txt', 'Archivo', refusal]));
  expect(promptInput()?.props.value).toBe('describe la imagen');
  expect(sendButton()?.props.disabled).toBe(false);
});

test('model, effort, compact, steer and stop send only protocol parameters', async () => {
  renderAgent();
  expect(request.mock.calls).toEqual([['subscribe', { agentId: agent.id }, { generation }]]);
  composerSnapshot();

  press('Modelo: GPT-5.5');
  expect(texts()).toContain('Modelo');
  press('Claude Opus 4.7 · anthropic');
  await act(async () => {});
  composerPatch({ ...liveComposer, model: opus });
  closeSheet();
  press('Esfuerzo: Medio');
  expect(texts()).toContain('Esfuerzo');
  press('alto');
  await act(async () => {});
  closeSheet();
  expect(texts()).toEqual(expect.arrayContaining(['Claude Opus 4.7', 'Alto']));

  press('Contexto: 43%');
  expect(texts()).toEqual(expect.arrayContaining(['Uso del contexto', 'Límites del plan', 'Límite semanal']));
  press('Compactar conversación');
  press('Confirmar compactación');
  await act(async () => {});
  closeSheet();
  expect(request.mock.calls.slice(1)).toEqual([
    ['set_model', { agentId: agent.id, model: 'claude-opus-4.7', provider: 'anthropic' }, { generation }],
    ['set_thinking_level', { agentId: agent.id, level: 'high' }, { generation }],
    ['compact', { agentId: agent.id }, { generation }],
  ]);

  typePrompt('sigue con esto');
  press(strings.steer);
  await act(async () => {});
  press(strings.stop);
  await act(async () => {});
  expect(request.mock.calls.slice(4)).toEqual([
    ['prompt', { agentId: agent.id, text: 'sigue con esto' }, { generation }],
    ['stop', { agentId: agent.id }, { generation }],
  ]);
  expect(nodes('TextInput')[0].props.value).toBe('');
  act(() => root.render(<></>));
  expect(request).toHaveBeenLastCalledWith('unsubscribe', { agentId: agent.id }, { generation });
  // The chat's own listener and the shared agent-result watch both stop.
  expect(unlisten).toHaveBeenCalledTimes(2);
  jest.runAllTicks();
  expect(jest.getTimerCount()).toBe(0);
});

const closePanel = () => act(() => nodes('Pressable')
  .filter((node) => node.props.accessibilityLabel === strings.closeAgentPanel)[0].props.onPress());

test('the panel combines subagents and jobs under Activity, without session history', async () => {
  request.mockImplementation((method: string) => Promise.resolve(method === 'list_dir'
    ? { entries: [{ name: 'src', kind: 'dir' }] } : { workspaces: [workspace] }));
  renderAgent();
  activitySnapshot(activity);
  expect(texts()).not.toContain('2 subagentes · 1 tarea');
  expect(nodes('Pressable').some((node) => String(node.props.accessibilityLabel).startsWith('Cambiar de perfil'))).toBe(false);
  expect(texts()).not.toContain(strings.agentPanel);

  press(strings.openAgentPanel);
  expect(nodes('Pressable').filter((node) => node.props.accessibilityRole === 'tab')
    .map((node) => node.props.accessibilityLabel)).toEqual([
      'Actividad', 'Carpetas', 'Git', 'Memoria', 'Vistas previas', 'Cuentas', 'Perfiles de modelo',
      // Activity nests its own subagent and job tabs.
      'Subagentes · 2', 'Tareas · 1',
    ]);
  expect(texts()).toEqual(expect.arrayContaining([strings.agentPanel, 'Subagentes · 2', 'Tareas · 1']));
  expect(texts()).not.toContain('npm test');
  expect(texts()).not.toContain(strings.projectFolders);
  expect(texts()).not.toContain('Historial de sesiones');
  expect(texts()).toContain('1:02');
  activityPatch({ ...activity, subagents: [{ ...activity.subagents[0], elapsedMs: 63000 }, activity.subagents[1]] });
  expect(texts()).toContain('1:03');
  press('Repository explorer');
  expect(texts()).toEqual(expect.arrayContaining(['Último paso', 'Read AgentScreen.tsx']));

  press('Volver');
  expect(texts()).toEqual(expect.arrayContaining(['Subagentes · 2', 'Tareas · 1', 'Repository explorer']));
  press('Tareas · 1');
  expect(texts()).toContain('npm test');
  press('Carpetas');
  await act(async () => {});
  expect(texts()).toEqual(expect.arrayContaining([strings.projectFolders, 'src']));
  expect(texts()).not.toContain('npm test');
  press('Git');
  expect(texts()).toEqual(expect.arrayContaining([`${strings.gitChanges} · 3`, 'Abrir herramientas de Git']));
  expect(texts()).not.toContain(strings.projectFolders);
  closePanel();
  expect(texts()).not.toContain(strings.agentPanel);
  expect(request.mock.calls).toEqual([['subscribe', { agentId: agent.id }, { generation }],
    ['get_subagent_activity', { agentId: agent.id, subagentId: 'explore' }, { generation }],
    ['list_dir', { agentId: agent.id, path: '' }, { generation }],
    ['git_log', { agentId: agent.id, mode: 'full', scope: 'all' }, { generation }]]);
});

test('unfolded at 600 dp the full composer is available without a permission chip', () => {
  mockWidth = 600;
  renderAgent();
  activitySnapshot(activity);
  expect(promptInput()?.props).toMatchObject({ value: '', editable: true });
  expect(nodes('Pressable').some((node) => node.props.accessibilityLabel === strings.promptPlaceholder)).toBe(false);
  // S13: the permission modes live in the model and effort sheet, not in the bar.
  expect(nodes('Pressable').some((node) => node.props.accessibilityLabel === strings.currentMode(strings.mode.normal))).toBe(false);
  expect(texts()).not.toContain('Subagentes · 2');
});

test('the agent header only offers the workspace drawer and panel, but keeps real notices', () => {
  renderAgent();
  const labels = nodes('Pressable').map((node) => node.props.accessibilityLabel);
  expect(labels).toEqual(expect.arrayContaining([strings.switchWorkspace, strings.openAgentPanel]));
  for (const label of [strings.back, 'Primera', 'Segunda', strings.newSession, strings.currentMode(strings.mode.normal),
    'Memoria', 'Vistas previas']) {
    expect(labels).not.toContain(label);
  }
  expect(nodes('ScrollView').some((node) => node.props.accessibilityRole === 'tablist')).toBe(false);
  for (const line of [agent.title, `${strings.light.working}…`, '· Proyecto · Desktop']) expect(texts()).not.toContain(line);
  press(strings.switchWorkspace);
  expect(onOpenDrawer).toHaveBeenCalledTimes(1);
  expect(request.mock.calls).toEqual([['subscribe', { agentId: agent.id }, { generation }]]);
  renderAgent(agent, true);
  expect(texts()).toContain(strings.agentGone);
});

test.each([
  ['es', '1 en curso', '0 en curso', '1 tarea en curso', '0 tareas en curso', `${liveGit.changes.length} cambios en Git`,
    '1 subagente en curso', '0 subagentes en curso', 'RDD activado (predeterminado)',
    'RDD desactivado (todos los repositorios)'],
  ['en', '1 running', '0 running', '1 running job', '0 running jobs', `${liveGit.changes.length} Git changes`,
    '1 subagent running', '0 subagents running', 'RDD on (default)', 'RDD off (every repository)'],
] as const)('at 330 dp the %s chat strip shows only ordered session status and updates with its sources',
  (lang, running, stopped, jobs, noJobs, git, helpers, noHelpers, rddOn, rddOff) => {
    mockWidth = 330;
    setLanguage(lang);
    renderAgent();
    const on = { state: 'enabled', scope: 'default' } as const;
    const reviewPatch = (review: object) => emitTranscript({
      event: 'patch', data: { agentId: agent.id, epoch: 1, from: 0, items: [], running: true, review },
    } as TranscriptEvent);
    emitTranscript({ event: 'snapshot', data: { agentId: agent.id, epoch: 1, omitted: 0, items: [], activity,
      git: liveGit, review: on } });
    const strip = () => nodes('View').find(({ props }) => props.testID === 'chat-status-strip');
    const labels = () => strip()?.props.accessibilityLabel;
    const shown = () => strip()?.queryAll(({ type }) => type === 'Text').map(({ children }) => children.join(''));
    const iconColors = () => strip()?.queryAll(({ type }) => type === 'Svg').map(({ props }) => props.stroke);
    // The desktop's real review state: no simulated hint.
    expect(strip()?.props.accessibilityHint).toBeUndefined();
    expect(strip()?.props.style).toMatchObject({ flexDirection: 'row', flexWrap: 'nowrap', justifyContent: 'flex-end' });
    // Every permission mode has its own icon and color, like the desktop (normal: muted shield).
    expect(labels()).toBe([jobs, git, helpers, rddOn, strings.mode.normal].join(' · '));
    expect(shown()).toEqual([running, '±', String(liveGit.changes.length), '1']);
    expect(iconColors()).toEqual([colors.accent, colors.warn, colors.muted, colors.muted]);

    renderAgent({ ...agent, mode: 'auto' });
    expect(labels()).toBe([jobs, git, helpers, rddOn, strings.mode.auto].join(' · '));
    expect(iconColors()).toEqual([colors.accent, colors.warn, colors.muted, colors.wordmarkOsdy]);

    renderAgent({ ...agent, mode: 'super-yolo' });
    expect(labels()).toBe([jobs, git, helpers, rddOn, 'Super YOLO'].join(' · '));
    expect(iconColors()).toEqual([colors.accent, colors.warn, colors.muted, colors.danger]);
    reviewPatch({ state: 'disabled', scope: 'global' });
    expect(labels()).toBe([jobs, git, helpers, rddOff, 'Super YOLO'].join(' · '));
    expect(iconColors()).toEqual([colors.accent, colors.warn, colors.warn, colors.danger]);
    const rddIcon = () => strip()?.queryAll(({ type }) => type === 'Svg')[2];
    const hiddenEye = rddIcon()?.queryAll(({ type }) => type === 'Path').map(({ props }) => props.d);
    reviewPatch(on);
    expect(rddIcon()?.queryAll(({ type }) => type === 'Path').map(({ props }) => props.d)).not.toEqual(hiddenEye);

    renderAgent({ ...agent, mode: 'yolo' });
    const subagentsDone = { ...activity, subagents: activity.subagents.map((subagent) => ({ ...subagent, status: 'done' })) };
    activityPatch(subagentsDone);
    expect(labels()).toBe([jobs, git, noHelpers, rddOn, strings.mode.yolo].join(' · '));
    expect(iconColors()?.at(-1)).toBe(colors.warn);
    expect(shown()).toEqual([running, '±', String(liveGit.changes.length), '0']);
    activityPatch({ ...subagentsDone, jobs: [{ ...activity.jobs[0], status: 'exited', exitCode: 1 }] });
    expect(labels()).toBe([noJobs, git, noHelpers, rddOn, strings.mode.yolo].join(' · '));
    expect(shown()).toEqual([stopped, '±', String(liveGit.changes.length), '0']);
    expect(iconColors()).toEqual([colors.muted, colors.muted, colors.muted, colors.warn]);
  });

test('at 330 dp send, steer and stop sit at the bottom-right of the card and the bar keeps the model and effort on one line', () => {
  mockWidth = 330;
  const idle = { ...other, mode: 'super-yolo' } as const;
  renderAgent(idle);
  composerSnapshot(idle.id);
  const row = (id: string) => nodes('View').find((node) => node.props.testID === id);
  const controls = (id: string) => row(id)?.queryAll((node) => node.type === 'Pressable')
    .map((node) => node.props.accessibilityLabel);
  expect(row('composer-input-row')?.queryAll((node) => node.type === 'TextInput')).toEqual([promptInput()]);
  expect(controls('composer-input-row')).toEqual([]);
  expect(controls('composer-bar')).toEqual([
    'Adjuntar archivo', 'Modelo: GPT-5.5', 'Esfuerzo: Medio', 'Consumo: 64%', strings.send,
  ]);
  press('Modelo: GPT-5.5');
  composerPatch({ ...liveComposer, model: opus }, idle.id, false);
  closeSheet();
  for (const label of ['Claude Opus 4.7', 'Medio']) {
    const entry = row('composer-bar')?.queryAll((node) => node.type === 'Text' && node.children.join('') === label);
    expect(entry).toHaveLength(1);
    // The model name ellipsizes on one line; the effort stays whole.
    expect(entry?.[0].props.numberOfLines).toBe(label === 'Medio' ? undefined : 1);
  }
  renderAgent({ ...idle, running: true });
  // Send, steer and stop sit at the bottom-right of the card, after the bar controls.
  expect(controls('composer-input-row')).toEqual([]);
  expect(controls('composer-bar')?.slice(4)).toEqual([strings.stop]);
  typePrompt('borrador');
  expect(controls('composer-bar')?.slice(4)).toEqual([strings.stop, strings.steer]);
});

test('the expanded todo island is scoped below the agent panel and workspace drawer scrims', async () => {
  const props = { name: 'Desktop', status: 'connected' as const, connection, listen, dialogs: new Map(),
    selectedAgent: agent, onDropDialog, onBack, onOpen };
  await act(async () => root.render(<DesktopScreen {...props} />));
  activitySnapshot(todoActivity);
  press('Tareas 1 de 4');
  press(strings.openAgentPanel);
  const transcript = nodes('FlatList')[0].parent;
  const layerOrder = () => nodes('View').filter((node) => node === transcript || node.props.accessibilityViewIsModal);
  const [, panel] = layerOrder();
  expect(transcript?.props.collapsable).toBe(false);
  const todoButtons = transcript?.queryAll((node) => node.props.accessibilityLabel === 'Tareas 1 de 4');
  expect(todoButtons).toHaveLength(1);
  expect(todoButtons?.[0].props.accessibilityState).toEqual({ expanded: true });
  const expectScrimBelowPanel = (overlay: typeof panel, label: string) => {
    expect(overlay?.props.collapsable).toBe(false);
    const layers = overlay!.queryAll((node) => node.type === 'AnimatedView' && node.parent === overlay);
    expect(layers).toHaveLength(2);
    expect(overlay?.queryAll((node) => node.props.accessibilityLabel === label)[0].parent).toBe(layers[0]);
  };
  expectScrimBelowPanel(panel, strings.closeAgentPanel);

  await act(async () => root.render(<DesktopScreen {...props} drawerOpen />));
  const [, , drawer] = layerOrder();
  expectScrimBelowPanel(drawer, strings.closeDrawer);
  const shellContent = nodes('View').find((node) => node.props.accessibilityElementsHidden === true);
  expect(shellContent?.props.collapsable).toBe(false);
  expect(shellContent?.parent).toBe(drawer.parent);
});

test('the live todo island floats above the transcript and expands', () => {
  renderAgent();
  expect(nodes('Pressable').some((node) => node.props.accessibilityLabel?.startsWith('Tareas '))).toBe(false);
  activitySnapshot(todoActivity);
  const island = () => nodes('View').find((node) => node.props.style?.position === 'absolute' &&
    node.props.pointerEvents === 'box-none' &&
    node.queryAll((child) => child.props.accessibilityLabel === 'Tareas 1 de 4').length === 1);
  expect(island()).toBeDefined();
  expect(island()?.queryAll((node) => node.type === 'FlatList')).toHaveLength(0);
  expect(nodes('FlatList')).toHaveLength(1);
  press('Tareas 1 de 4');
  const islandText = island()?.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''));
  expect(islandText).toContain(todoTitle);
  expect(islandText).not.toContain('Simulado');
  expect(request.mock.calls).toEqual([['subscribe', { agentId: agent.id }, { generation }]]);
});

test('the desktop placeholder is picked per agent, stays the same while running, and follows the language', async () => {
  const random = jest.spyOn(Math, 'random').mockReturnValue(0);
  const setInterval = jest.spyOn(globalThis, 'setInterval');
  renderAgent(other);
  expect(promptInput()?.props.placeholder).toBe('Dale, pues. A cocinar…');
  random.mockReturnValue(0.99);
  await advance(8000);
  renderAgent({ ...other, running: true });
  expect(promptInput()?.props.placeholder).toBe('Dale, pues. A cocinar…');
  expect(setInterval.mock.calls.some(([, ms]) => ms === 400 || ms === 8000)).toBe(false);
  setLanguage('en');
  renderAgent({ ...other, running: true });
  expect(promptInput()?.props.placeholder).toBe("Alright then. Let's cook…");
  renderAgent(agent);
  expect(promptInput()?.props.placeholder).toBe('Well then, there’s more history here than the ticket let on…');
});

test('the placeholder keeps its desktop line with static dots and hides while typing', async () => {
  jest.spyOn(Math, 'random').mockReturnValue(0);
  mockReducedMotion = false;
  renderAgent(other);
  const placeholder = () => promptInput()?.props.placeholder;
  expect(placeholder()).toBe('Dale, pues. A cocinar…');
  await advance(1200);
  expect(placeholder()).toBe('Dale, pues. A cocinar…');
  typePrompt('hola');
  expect(placeholder()).toBeUndefined();
  typePrompt('');
  expect(placeholder()).toBe('Dale, pues. A cocinar…');
});

test('the transcript distinguishes prompts, live prose, tool details, and notices using only wire data', () => {
  renderAgent();
  const [, receive] = listen.mock.calls.at(-1) as unknown as [Connection, (frame: object) => void];
  const items = [
    { kind: 'user', text: 'Please read the file' },
    { kind: 'assistant', blocks: [{ type: 'text', text: 'Reading it now' }], streaming: true, error: 'Assistant error' },
    { kind: 'tool', callId: '1', name: 'Read', args: '{"file_path":"src/a.ts"}', status: 'done', output: 'Some text', durationMs: 240 },
    { kind: 'shell', command: 'npm test', status: 'running', output: 'Testing…' },
    { kind: 'future_item' },
    { kind: 'message', text: 'Reply' },
    { kind: 'user', text: 'Second prompt' },
    ...(['error', 'warning', 'info'] as const).map((severity) =>
      ({ kind: 'notice', severity, text: `Transcript ${severity}` })),
  ];
  act(() => receive({ event: 'snapshot', data: { agentId: agent.id, epoch: 1, omitted: 5, items } }));
  const flat = () => nodes('FlatList')[0].props;
  const { data, renderItem, keyExtractor } = flat();
  expect(data).toEqual([...items].reverse());
  expect(keyExtractor(data[0], 0)).toBe('1:14');
  expect(keyExtractor(data.at(-1), 9)).toBe('1:5');
  const marks = () => nodes('View').filter((node) => node.props.testID === 'message-rail-mark');
  expect(marks()).toHaveLength(2);
  const isCurrent = (mark: ReturnType<typeof marks>[number]) => [mark.props.style].flat()
    .some((style) => style?.backgroundColor === '#bb9af7');
  expect(marks().map((mark) => mark.props.style[1].top)).toEqual(['0%', `${100 * (6 / 9)}%`]);
  expect(marks().map(isCurrent)).toEqual([false, true]);
  act(() => flat().onViewableItemsChanged({ viewableItems: [{ index: 3 }, { index: 8 }], changed: [] }));
  expect(marks().map(isCurrent)).toEqual([false, true]);
  act(() => flat().onViewableItemsChanged({ viewableItems: [{ index: 4 }, { index: 8 }], changed: [] }));
  expect(marks().map(isCurrent)).toEqual([true, false]);
  act(() => receive({ event: 'patch', data: { agentId: agent.id, epoch: 1, from: 15, running: true,
    items: [{ kind: 'message', text: 'Another reply' }] } }));
  expect(flat().keyExtractor(flat().data[1], 1)).toBe('1:14');
  expect(marks().map(isCurrent)).toEqual([true, false]);
  act(() => root.render(<>{data.map((item: object, index: number) =>
    <Fragment key={index}>{renderItem({ item, index })}</Fragment>)}</>));
  const flatStyle = (style: unknown) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
  // The prompt is a right-aligned raised bubble.
  expect(nodes('View').some((node) => flatStyle(node.props.style).maxWidth === '86%' &&
    flatStyle(node.props.style).backgroundColor === colors.raised &&
    node.queryAll((child) => child.props.accessibilityLabel === strings.userMessage(items[0].text!)).length === 1)).toBe(true);
  // A streaming answer waits for its end; its error is an error notice card.
  expect(texts()).not.toContain('Reading it now');
  const noticeCards = nodes('View').filter((node) => node.props.testID === 'notice-card');
  expect(noticeCards.map((node) => node.props.accessibilityLabel).sort()).toEqual([
    `${strings.severity.error}: Assistant error`,
    ...(['info', 'warning', 'error'] as const).map((severity) => `${strings.severity[severity]}: Transcript ${severity}`),
  ].sort());
  expect(flatStyle(nodes('Text').find((node) => node.children.join('') === 'Assistant error')?.props.style).color)
    .toBe(colors.danger);
  // The tool is a quiet step with its desktop summary; the shell is a card with its command and output.
  expect(texts()).toEqual(expect.arrayContaining(['Leer', 'src/a.ts', 'typescript', strings.durationMs(240),
    'npm test', 'Testing…', 'Reply', strings.unsupportedItem]));
  expect(texts()).not.toContain('Some text');
  press(['Leer', 'src/a.ts', 'typescript', strings.itemStatus.done, strings.durationMs(240)].join(' · '));
  expect(texts()).toContain('Some text');
  expect(request.mock.calls).toEqual([['subscribe', { agentId: agent.id }, { generation }],
    ['unsubscribe', { agentId: agent.id }, { generation }]]);
});

test('an idle agent still sends the prompt', async () => {
  renderAgent(other);
  typePrompt('hola');
  press(strings.send);
  await act(async () => {});
  expect(request.mock.calls).toEqual([
    ['subscribe', { agentId: other.id }, { generation }],
    ['prompt', { agentId: other.id, text: 'hola' }, { generation }],
  ]);
});

test('a send gives feedback only once the desktop accepts the prompt (S5)', async () => {
  let answer!: { resolve: (value: object) => void; reject: (error: Error) => void };
  request.mockImplementation((method: string) => method === 'prompt'
    ? new Promise((resolve, reject) => { answer = { resolve, reject }; }) : Promise.resolve({}));
  renderAgent(other);
  typePrompt('hola');
  press(strings.send);
  expect(feedback).not.toHaveBeenCalled();
  await act(async () => answer.reject(new RemoteError('not_ready', 'busy')));
  expect(feedback).not.toHaveBeenCalled();
  press(strings.send);
  await act(async () => answer.resolve({}));
  expect(jest.mocked(feedback).mock.calls).toEqual([['send']]);
});

test('a live final answer in the chat gives success once; its snapshot replay gives nothing (S5)', () => {
  renderAgent(other);
  const user = { kind: 'user' as const, text: 'hola' };
  const done = { kind: 'assistant' as const, blocks: [{ type: 'text' as const, text: 'Listo' }], streaming: false };
  emitTranscript({ event: 'snapshot', data: { agentId: other.id, epoch: 1, omitted: 0, items: [user, done] } });
  emitTranscript({ event: 'patch', data: { agentId: other.id, epoch: 1, from: 2, items: [user,
    { ...done, streaming: true }], running: true } });
  expect(feedback).not.toHaveBeenCalled();
  emitTranscript({ event: 'patch', data: { agentId: other.id, epoch: 1, from: 3, items: [done], running: false } });
  expect(jest.mocked(feedback).mock.calls).toEqual([['success']]);
});

test('the model sheet holds the real permission modes and the desktop RDD switch', async () => {
  renderAgent();
  emitTranscript({ event: 'snapshot', data: { agentId: agent.id, epoch: 1, omitted: 0, items: [], composer: liveComposer,
    review: { state: 'enabled', scope: 'default' } } });
  press('Modelo: GPT-5.5');
  expect(texts()).toEqual(expect.arrayContaining([strings.permissionMode, 'Modo de revisión (RDD)']));
  request.mockResolvedValueOnce({ mode: 'auto', persisted: true });
  press(strings.mode.auto);
  await act(async () => {});
  expect(request.mock.calls).toEqual([
    ['subscribe', { agentId: agent.id }, { generation }],
    ['set_permission_mode', { agentId: agent.id, mode: 'auto' }, { generation }],
  ]);
  expect(texts()).toContain(`${strings.mode.auto} · ${strings.savedAsDefault}`);
});

test('Ajustes shows preferences and returns to the same inventory', async () => {
  function Shell() {
    const [showAccount, setShowAccount] = useState(false);
    const account = { showAccount, onAccount: () => setShowAccount(true) };
    return <DesktopScreen {...account} name="Desktop" status="connected" connection={connection}
      listen={listen} dialogs={new Map()} onDropDialog={onDropDialog}
      onBack={() => setShowAccount(false)} onOpen={onOpen} />;
  }
  await act(async () => root.render(<AppSettingsProvider language="es" onLanguageChange={jest.fn()}>
    <Shell />
  </AppSettingsProvider>));
  expect(texts()).toContain(workspace.name);
  press('Ajustes');
  expect(nodes('Modal')).toHaveLength(0);
  expect(nodes('Text').some((node) => node.props.accessibilityRole === 'header' && node.children.join('') === 'Ajustes')).toBe(true);
  // Ajustes opens on its list of settings; each one has its own screen.
  expect(nodes('Pressable').filter((node) => node.props.accessibilityRole === 'button' && node.props.accessibilityValue)
    .map((node) => node.props.accessibilityLabel)).toEqual(['Idioma', 'Temas', 'Intros', 'Osdy Pal', 'Acerca de']);
  expect(texts()).not.toContain('Cargando cuentas…');
  expect(texts()).not.toContain('Simulado');
  expect(texts()).not.toContain('Modo de revisión (RDD)');
  expect(texts()).not.toContain(workspace.name);
  expect(nodes('Pressable').find((node) => node.props.accessibilityLabel === 'Ajustes')?.props.accessibilityState.selected).toBe(true);
  // The language selector is its own screen, not a sheet.
  press('Idioma');
  expect(nodes('Modal')).toHaveLength(0);
  expect(texts()).toEqual(expect.arrayContaining(['Idioma', 'Español', 'English']));
  expect(texts()).not.toContain('Abrí un chat para ver tus cuentas.');
  press('Inicio');
  expect(texts()).toContain(workspace.name);
  // Inicio follows its working agent, lets it go for Ajustes and follows it again on return.
  expect(inventoryCalls()).toEqual([['list_agents', undefined, { generation }],
    ['subscribe', { agentId: agent.id }, { generation }], ['unsubscribe', { agentId: agent.id }, { generation }],
    ['subscribe', { agentId: agent.id }, { generation }]]);
});

test.each(['Sí', 'Android back'])('account switching keeps its dialog over the panel and handles %s', async (answer) => {
  const confirm = { id: 'req-1', kind: 'confirm' as const, title: '¿Cambiar a Personal?', message: 'Osdy Gentle' };
  const render = (dialogOpen: boolean) => act(async () => root.render(
    <DesktopScreen name="Desktop" status="connected" connection={connection} listen={listen}
      selectedAgent={agent} dialogs={dialogOpen ? new Map([[agent.id, [confirm]]]) : new Map()}
      dialogGeneration={generation} onDropDialog={onDropDialog} onBack={onBack} onOpen={onOpen} />,
  ));
  await render(false);
  emitTranscript({ event: 'snapshot', data: { agentId: agent.id, epoch: 1, omitted: 0, items: [],
    accounts: { active: 'Work', accounts: [{ name: 'Work', active: true, usage: '5h 68% left' }, { name: 'Personal', active: false }] } } });
  press(strings.openAgentPanel);
  press('Cuentas');
  expect(texts()).toEqual(expect.arrayContaining(['Work', 'Activa', '5h 68% left', 'Personal']));
  expect(request.mock.calls).toEqual([['subscribe', { agentId: agent.id }, { generation }], ['list_agents', undefined, { generation }]]);
  press('Usar esta cuenta: Personal');
  expect(request.mock.calls.at(-1)).toEqual(['switch_account', { agentId: agent.id, name: 'Personal' }, { generation }]);
  // Switching tabs while waiting must not hide the account confirmation behind the drawer.
  press('Git');
  await render(true);
  const modals = nodes('Modal');
  expect(modals).toHaveLength(1);
  const [modal] = modals;
  expect(modal.props).toMatchObject({ transparent: true, animationType: 'fade',
    supportedOrientations: ['portrait', 'landscape'] });
  expect(texts().filter((text) => text === confirm.title)).toHaveLength(1);
  if (answer === 'Sí') press('Sí');
  else await act(async () => modal.props.onRequestClose());
  expect(request.mock.calls.at(-1)).toEqual(['answer', { agentId: agent.id, requestId: confirm.id,
    ...(answer === 'Sí' ? { confirmed: true } : { cancelled: true }) }, { generation }]);
  if (answer === 'Sí') {
    emitTranscript({ event: 'patch', data: { agentId: agent.id, epoch: 1, from: 0, items: [], running: false,
      accounts: { active: 'Personal', accounts: [{ name: 'Work', active: false }, { name: 'Personal', active: true }] } } });
    expect(nodes('Modal')).toHaveLength(1);
  }
  await render(false);
  expect(nodes('Modal')).toHaveLength(0);
  expect(texts()).toContain(strings.agentPanel);
});

test('the chat shows its dialog inline, not in a modal', () => {
  const dialog = { kind: 'confirm', id: 'r1', title: '¿Continuar?', message: 'Ejecutar pruebas' } as const;
  act(() => root.render(<AgentScreen onOpenDrawer={onOpenDrawer} agentId={agent.id} agent={agent}
    inventoryGeneration={generation} gone={false} status="connected" connection={connection} listen={listen}
    dialog={dialog} dialogGeneration={generation} onDropDialog={onDropDialog} />));
  expect(texts()).toEqual(expect.arrayContaining([dialog.title, dialog.message]));
  expect(nodes('Modal')).toHaveLength(0);
});

const greetingBoundaries = [
  [4, 'lateNight'], [5, 'morning'], [11, 'morning'], [12, 'afternoon'],
  [18, 'afternoon'], [19, 'evening'], [22, 'evening'], [23, 'lateNight'],
] as const;

test.each((['es', 'en'] as const).flatMap((lang) => greetingBoundaries.map(([hour, pool]) => [lang, hour, pool] as const)))(
  'Inicio uses the %s %i:00 greeting pool and keeps its pick on rerender', (lang, hour, pool) => {
    mockWidth = 330;
    setLanguage(lang);
    jest.setSystemTime(new Date(2026, 0, 1, hour));
    const random = jest.spyOn(Math, 'random').mockReturnValue(0);
    const show = (name: string, key = 'first') => act(() => root.render(<HomeScreen key={key}
      name={name} status="connected" connection={connection} listen={listen} loadFailed={false} dialogs={new Map()}
      onDropDialog={onDropDialog} onOpen={onOpen} />));
    const greeting = () => nodes('Text').find(({ props }) => props.accessibilityRole === 'header')?.children.join('');
    show('Mac');
    expect(greeting()).toBe(strings.homeGreetings[pool][0]);
    random.mockReturnValue(.99);
    jest.setSystemTime(new Date(2026, 0, 1, 20));
    show('MacBook');
    expect(greeting()).toBe(strings.homeGreetings[pool][0]);
    show('MacBook', 'next');
    expect(greeting()).toBe(strings.homeGreetings.evening.at(-1));
  },
);

test('Inicio uses a folder instead of a raccoon in the workspace chip and still opens the drawer', () => {
  act(() => root.render(<HomeScreen name="Mac" status="connected" connection={connection} listen={listen} loadFailed={false}
    workspace={workspace} dialogs={new Map()} onDropDialog={onDropDialog} onOpenDrawer={onOpenDrawer} onOpen={onOpen} />));
  const chip = nodes('Pressable').find(({ props }) => props.accessibilityLabel === strings.switchWorkspace);
  expect(chip?.queryAll(({ type }) => type === 'Badge')).toHaveLength(0);
  expect(chip?.queryAll(({ type }) => type === 'Path').map(({ props }) => props.d))
    .toEqual(expect.arrayContaining([expect.stringMatching(/^M3 7/)]));
  expect(chip?.queryAll(({ type }) => type === 'Pressable')).toHaveLength(0);
  expect(texts()).toContain(workspace.name);
  expect(brand('logo')).toHaveLength(1);
  press(strings.switchWorkspace);
  expect(onOpenDrawer).toHaveBeenCalledTimes(1);
});

test('Escritorios with a saved desktop but no active desktop has no tagline or account entry', () => {
  act(() => root.render(<DesktopsScreen desktops={[{ id: 'd', name: 'Mac', host: '100.64.0.1', port: 47615 }]}
    states={new Map()} loading={false} busy={false} notificationsOff={false}
    onPair={jest.fn()} onForget={jest.fn()} onRename={jest.fn()} onOpen={onOpen} />));
  expect(texts().filter((line) => ['Conocimiento de Senior,', 'Corazón de Junior', 'Osdy Gentle · RDD'].includes(line))).toEqual([]);
  expect(nodes('Pressable').some(({ props }) => props.accessibilityLabel === 'Osdy Gentle · RDD')).toBe(false);
  expect(brand('logo')).toHaveLength(1);
  expect(brand('banner')).toHaveLength(1);
});

test('Escritorios shows the hero and known status without changing open, forget, or pair', () => {
  const onForget = jest.fn();
  const onPair = jest.fn();
  const desktops = [
    { id: 'd', name: 'MacBook', host: '100.64.0.1', port: 47615 },
    { id: 'm', name: 'Mac mini', host: '100.64.0.2', port: 47615 },
    { id: 'p', name: 'PC', host: '100.64.0.3', port: 47615 },
  ];
  const currentDesktop = { id: 'd', tabCount: 2 };
  act(() => root.render(<DesktopsScreen {...{ currentDesktop }} desktops={desktops} states={new Map([
    ['d', { status: 'connected' }], ['m', { status: 'connected' }], ['p', { status: 'closed' }],
  ])} loading={false} busy={false} notificationsOff={false}
    onPair={onPair} onForget={onForget} onRename={jest.fn()} onOpen={onOpen} />));
  expect(texts()).toEqual(expect.arrayContaining([
    'Conectado · 2 pestañas', 'Conectado', 'Sin conexión',
  ]));
  press('MacBook');
  const forget = nodes('Pressable').find((node) => node.props.accessibilityRole === 'button' &&
    node.props.accessibilityLabel === 'Desvincular: PC');
  act(() => forget?.props.onPress());
  expect(onForget).not.toHaveBeenCalled();
  // An in-app dialog in the app's design, not the system alert.
  expect(Alert.alert).not.toHaveBeenCalled();
  const dialog = () => {
    const modals = nodes('Modal');
    expect(modals).toHaveLength(1);
    expect(modals[0].props).toMatchObject({ transparent: true, animationType: 'fade',
      supportedOrientations: ['portrait', 'landscape'] });
    expect(modals[0].queryAll((node) => node.props.accessibilityViewIsModal)).toHaveLength(1);
    return modals[0];
  };
  expect(dialog().queryAll((node) => node.type === 'Text').map((node) => node.children.join(''))).toEqual([
    '¿Desvincular «PC»?', 'Para volver a conectarte, vas a tener que vincular este escritorio de nuevo.', 'Cancelar', 'Desvincular',
  ]);
  press('Cancelar', dialog());
  expect(nodes('Modal')).toHaveLength(0);
  expect(onForget).not.toHaveBeenCalled();
  // Android back cancels.
  press('Desvincular: PC');
  act(() => dialog().props.onRequestClose());
  expect(nodes('Modal')).toHaveLength(0);
  expect(onForget).not.toHaveBeenCalled();
  press('Desvincular: PC');
  press('Desvincular', dialog());
  expect(nodes('Modal')).toHaveLength(0);
  press('Vincular un escritorio');
  expect(onOpen.mock.calls).toEqual([['d']]);
  expect(onForget.mock.calls).toEqual([['p']]);
  expect(onPair).toHaveBeenCalledTimes(1);
  expect(request).not.toHaveBeenCalled();
});

test('a desktop is renamed from Escritorios, and its header shows the new name', async () => {
  await withPushDesktops(async (sockets) => {
    const { name } = pushDesktops[0];
    const dialog = () => nodes('Modal')[0];
    const row = (label: string) => nodes('Pressable').find(({ props }) => props.accessibilityLabel === label)!;
    // Offline too: the row does nothing else then.
    const hold = (label: string) => act(() => { row(label).props.onLongPress(); });
    expect(nodes('Modal')).toHaveLength(0);
    expect(row(name).props.onPress).toBeUndefined();
    act(() => row(name).props.onAccessibilityAction({ nativeEvent: { actionName: 'longpress' } }));
    expect(nodes('Modal')).toHaveLength(1);
    act(() => nodes('Modal')[0].props.onRequestClose());
    const input = () => dialog().queryAll(({ type }) => type === 'TextInput')[0];
    const save = () => dialog().queryAll((node) => node.type === 'Pressable' &&
      node.queryAll(({ type, children }) => type === 'Text' && children.join('') === 'Guardar').length > 0)[0];
    hold(name);
    expect(input().props.value).toBe(name);
    act(() => input().props.onChangeText('   '));
    expect(save().props.disabled).toBe(true);
    act(() => dialog().props.onRequestClose());
    expect(nodes('Modal')).toHaveLength(0);
    expect(renameDesktop).not.toHaveBeenCalled();

    // A failed write says so and leaves the name as it was.
    jest.mocked(renameDesktop).mockRejectedValueOnce(new Error('storage unavailable'));
    hold(name);
    act(() => input().props.onChangeText('Casa'));
    await act(async () => save().props.onPress());
    expect(texts()).toEqual(expect.arrayContaining([name, 'No se pudo cambiar el nombre del escritorio.']));

    hold(name);
    act(() => input().props.onChangeText('  Casa '));
    await act(async () => save().props.onPress());
    expect(jest.mocked(renameDesktop).mock.calls.at(-1)).toEqual([pushDesktops[0].id, 'Casa']);
    expect(nodes('Modal')).toHaveLength(0);
    expect(texts()).toEqual(expect.arrayContaining(['Casa', pushDesktops[1].name]));
    expect(texts()).not.toContain(name);

    const [first] = [...sockets.values()];
    await act(async () => first.onopen!());
    await act(async () => press('Casa'));
    await act(async () => first.inventory!([]));
    expect(texts()).toContain('Casa');
    expect(texts()).not.toContain(name);
  });
});

test('leaving the app with the lock on covers it and hides it from screen readers', async () => {
  await jest.isolateModulesAsync(async () => {
    const authenticate = jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: true });
    const app = () => nodes('View').find(({ props }) => props.edges)!.props;
    const hidden = () => app().accessibilityElementsHidden && app().importantForAccessibility === 'no-hide-descendants';
    const title = 'Osdy Code está bloqueado';
    jest.mocked(useFonts).mockReturnValue([true, null]);
    jest.mocked(AppState.addEventListener).mockClear();
    await act(async () => root.render(<App />));
    act(() => nodes('Intro')[0].props.onDone());
    await act(async () => { await setAppLock(true); });
    try {
      expect(texts()).not.toContain(title);
      expect(hidden()).toBe(false);
      act(() => { for (const [, listener] of jest.mocked(AppState.addEventListener).mock.calls) listener('background'); });
      expect(texts()).toContain(title);
      expect(hidden()).toBe(true);
      await act(async () => press('Desbloquear'));
      expect(texts()).not.toContain(title);
      expect(hidden()).toBe(false);
    } finally {
      await act(async () => { await setAppLock(false); });
      authenticate.mockReset();
    }
  });
});

test('a theme change repaints the app and picks the status bar for light themes', async () => {
  // Isolated like the other App tests: the app loads its native modules lazily.
  await jest.isolateModulesAsync(async () => {
    jest.mocked(useFonts).mockReturnValue([true, null]);
    await act(async () => root.render(<App />));
    act(() => nodes('Intro')[0].props.onDone());
    const statusBar = () => nodes('StatusBar')[0].props.style;
    const band = () => nodes('View').find(({ props }) => props.style?.borderTopWidth === 1 && props.style?.borderBottomWidth === 1);
    expect(statusBar()).toBe('light');
    expect(band()?.props.style.backgroundColor).toBe('rgba(21, 17, 43, 0.90)');
    try {
      act(() => setTheme('Studio Light'));
      expect(statusBar()).toBe('dark');
      expect(band()?.props.style.backgroundColor).toBe(colors.glass);
      expect(colors.glass).not.toBe('rgba(21, 17, 43, 0.90)');
    } finally {
      act(() => setTheme(DEFAULT_THEME));
    }
    expect(statusBar()).toBe('light');
  });
});

test('the pairing UI does not mount underneath the intro until fonts are ready', async () => {
  await jest.isolateModulesAsync(async () => {
    jest.mocked(useFonts).mockReturnValue([false, null]);
    await act(async () => root.render(<App />));
    expect(texts()).not.toContain('Del escritorio al teléfono');
    jest.mocked(useFonts).mockReturnValue([true, null]);
    await act(async () => root.render(<App />));
    expect(texts()).toContain('Del escritorio al teléfono');
  });
});

test.each([
  ['push registers in the saved language and follows settings without undoing Forget', true],
  ['a failed native notification module load leaves the app usable with notifications off', false],
] as const)('%s', async (_title, nativeModuleLoads) => {
  await jest.isolateModulesAsync(async () => {
    const desks = ['First', 'Second', 'Offline'].map((name, index) => ({
      id: name, name, host: `100.64.0.${index + 1}`, port: 47615,
    }));
    jest.mocked(listDesktops).mockResolvedValueOnce(desks);
    jest.mocked(readToken).mockResolvedValueOnce('fixture').mockResolvedValueOnce('fixture').mockResolvedValueOnce('fixture');
    jest.mocked(useFonts).mockReturnValue([true, null]);
    jest.mocked(getItemAsync).mockResolvedValueOnce('en');
    if (!nativeModuleLoads) mockNotificationModule.mockImplementationOnce(() => { throw new Error('Native notifications unavailable'); });

    const sockets: DesktopSocket[] = [];
    class DesktopSocket {
      registrations: unknown[] = [];
      finishForget?: () => void;
      onopen?: () => void;
      onmessage?: (event: { data: string }) => void;
      constructor() { sockets.push(this); }
      send(frame: string) {
        const { id, method, params } = JSON.parse(frame);
        const reply = (result: object) => this.onmessage?.({ data: JSON.stringify({ id, result }) });
        if (method === 'register_push') {
          this.registrations.push(params);
          if (params.expoToken === null) {
            this.finishForget = () => reply({});
            return;
          }
        }
        reply(method === 'hello'
          ? { device: { id: 'fixture' }, desktop: { name: 'Mac', version: '1' } }
          : method === 'list_agents' ? { workspaces: [] } : {});
      }
      close() {}
    }
    const originalWebSocket = globalThis.WebSocket;
    globalThis.WebSocket = DesktopSocket as unknown as typeof WebSocket;
    try {
      await act(async () => root.render(<App />));
      act(() => nodes('Intro')[0].props.onDone());
      expect(sockets).toHaveLength(3);
      await act(async () => {
        sockets[0].onopen!();
        sockets[1].onopen!();
      });
      expect(mockNotificationModule).toHaveBeenCalledTimes(1);
      const registrations = () => sockets.map((socket) => socket.registrations);
      if (!nativeModuleLoads) {
        expect(texts()).toContain('Notifications off');
        expect(registrations()).toEqual([[], [], []]);
        expect(mockGetExpoPushTokenAsync).not.toHaveBeenCalled();
        press('First');
        press('Settings');
        expect(texts()).toContain('Settings');
        return;
      }

      const en = { expoToken, language: 'en' };
      const es = { expoToken, language: 'es' };
      expect(registrations()).toEqual([[en], [en], []]);
      expect(mockGetExpoPushTokenAsync.mock.calls).toEqual([[{ projectId: 'fixture', devicePushToken: undefined }]]);
      expect(setItemAsync).not.toHaveBeenCalled();

      await act(async () => press('First'));
      press('Settings');
      press('Language');
      await act(async () => press('Español'));
      expect(registrations()).toEqual([[en, es], [en, es], []]);
      expect(setItemAsync).toHaveBeenLastCalledWith('language', 'es');

      press('Escritorios');
      press('Desvincular: Second');
      expect(registrations()).toEqual([[en, es], [en, es], []]);
      press('Desvincular', nodes('Modal')[0]);
      const cleared = { expoToken: null };
      expect(registrations()).toEqual([[en, es], [en, es, cleared], []]);
      expect(forgetDesktop).not.toHaveBeenCalled();
      press('Ajustes');
      press('Idioma');
      await act(async () => press('English'));
      expect(registrations()).toEqual([[en, es, en], [en, es, cleared], []]);
      expect(jest.mocked(setItemAsync).mock.calls).toEqual([['language', 'es'], ['language', 'en']]);
      expect(mockGetExpoPushTokenAsync).toHaveBeenCalledTimes(1);
      await act(async () => sockets[1].finishForget!());
      expect(forgetDesktop).toHaveBeenCalledTimes(1);
      expect(forgetDesktop).toHaveBeenCalledWith('Second');
      expect(registrations()).toEqual([[en, es, en], [en, es, cleared], []]);
    } finally {
      globalThis.WebSocket = originalWebSocket;
    }
  });
});

const pushDesktops = ['First Mac', 'Push Mac', 'Pairing Mac'].map((name, index) => ({
  id: `device-${index + 1}`, name, host: `100.64.0.${index + 1}`, port: 47615,
}));
const pushTarget = { kind: 'needs_you', device: pushDesktops[1].id, workspaceId: workspace.id, agentId: other.id };
const firstWorkspace: Workspace = { id: 'elsewhere', name: 'Otro proyecto', root: '/elsewhere', tabs: [] };
const pushWorkspaces = [firstWorkspace, { ...workspace, tabs: [
  { ...workspace.tabs[0], agents: [{ ...agent, light: 'idle' as const, running: false }] },
  workspace.tabs[1],
] }];

class PushDesktopSocket {
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  inventory?: (workspaces: Workspace[]) => void;
  inventoryRequests = 0;
  subscriptions: string[] = [];
  close = jest.fn();

  constructor(private readonly desktop: (typeof pushDesktops)[number]) {}

  send(frame: string) {
    const { id, method, params } = JSON.parse(frame);
    const reply = (result: object) => this.onmessage?.({ data: JSON.stringify({ id, result }) });
    if (method === 'hello' || method === 'pair') {
      reply({ device: { id: this.desktop.id }, desktop: { name: this.desktop.name, version: '1' }, token: 'fixture' });
    } else if (method === 'list_agents') {
      this.inventoryRequests++;
      this.inventory = (workspaces) => reply({ workspaces });
    } else {
      if (method === 'subscribe') this.subscriptions.push(params.agentId);
      reply(method === 'list_sessions' ? { sessions: [] } : {});
    }
  }
}

async function withPushDesktops(run: (sockets: Map<string, PushDesktopSocket>) => Promise<void>) {
  await jest.isolateModulesAsync(async () => {
    const sockets = new Map<string, PushDesktopSocket>();
    const originalWebSocket = globalThis.WebSocket;
    globalThis.WebSocket = class extends PushDesktopSocket {
      constructor(url: string) {
        const desktop = pushDesktops.find(({ host, port }) => url === `ws://${host}:${port}/v1`)!;
        super(desktop);
        sockets.set(desktop.id, this);
      }
    } as unknown as typeof WebSocket;
    try {
      jest.mocked(listDesktops).mockResolvedValueOnce(pushDesktops.slice(0, 2));
      jest.mocked(readToken).mockResolvedValue('fixture');
      jest.mocked(useFonts).mockReturnValue([true, null]);
      await act(async () => root.render(<App />));
      act(() => nodes('Intro')[0].props.onDone());
      expect([...sockets.keys()]).toEqual(pushDesktops.slice(0, 2).map(({ id }) => id));
      await run(sockets);
    } finally {
      globalThis.WebSocket = originalWebSocket;
    }
  });
}

const tapNotification = (data: Record<string, unknown>, action?: string) => act(async () => {
  mockAddNotificationResponseListener.mock.calls[0][0](notificationResponse(data, action));
});
const workspaceChip = () => nodes('Pressable').filter(({ props }) => props.accessibilityLabel === strings.switchWorkspace)
  .flatMap((node) => node.queryAll((child) => child.type === 'Text').map((child) => child.children.join('')));
const agentPanelButtons = () => nodes('Pressable').filter(({ props }) => props.accessibilityLabel === strings.openAgentPanel);

async function openFirstPushDesktop(sockets: Map<string, PushDesktopSocket>) {
  const [first, target] = [...sockets.values()];
  await act(async () => { first.onopen!(); target.onopen!(); });
  await act(async () => press(pushDesktops[0].name));
  await act(async () => first.inventory!([firstWorkspace]));
  expect(workspaceChip()).toEqual([firstWorkspace.name]);
  return { first, target };
}

test('a warm notification tap opens the matching desktop’s agent once its inventory arrives', async () => {
  await withPushDesktops(async (sockets) => {
    const { first, target } = await openFirstPushDesktop(sockets);
    await tapNotification(pushTarget);
    expect(texts()).toContain(strings.workspacesLoading);
    expect(target.inventoryRequests).toBe(1);
    expect(target.subscriptions).toEqual([]);
    await act(async () => target.inventory!(pushWorkspaces));
    expect(first.subscriptions).toEqual([]);
    expect(target.subscriptions).toEqual([other.id]);
    expect(agentPanelButtons()).toHaveLength(1);
    await act(async () => hardwareBack());
    expect(workspaceChip()).toEqual([workspace.name]);
  });
});

test('a cold notification tap waits for the paired desktop to connect and list agents', async () => {
  mockGetLastNotificationResponse.mockReturnValue(notificationResponse({ ...pushTarget, kind: 'finished' }));
  await withPushDesktops(async (sockets) => {
    const [first, target] = [...sockets.values()];
    expect(texts()).toContain(strings.status.connecting);
    expect(workspaceChip()).toEqual([strings.workspaces]);
    expect(target.inventoryRequests).toBe(0);
    await act(async () => target.onopen!());
    expect(texts()).toContain(strings.workspacesLoading);
    expect(target.inventoryRequests).toBe(1);
    expect(target.subscriptions).toEqual([]);
    await act(async () => target.inventory!(pushWorkspaces));
    expect(first.inventoryRequests).toBe(0);
    expect(target.subscriptions).toEqual([other.id]);
    expect(agentPanelButtons()).toHaveLength(1);
    // Expo can report the launch response through the listener as well.
    await tapNotification({ ...pushTarget, kind: 'finished' });
    expect(target.subscriptions).toEqual([other.id]);
    expect(mockClearLastNotificationResponse).toHaveBeenCalledTimes(1);
  });
});

test.each([
  ['gone agent', { agentId: 'missing' }, workspace.name],
  ['no agent id', { agentId: undefined }, workspace.name],
  ['gone workspace', { workspaceId: 'missing' }, firstWorkspace.name],
] as const)('a notification with %s shows the workspace or falls back to the desktop', async (_case, data, name) => {
  await withPushDesktops(async (sockets) => {
    const { target } = await openFirstPushDesktop(sockets);
    await tapNotification({ ...pushTarget, ...data });
    expect(target.inventoryRequests).toBe(1);
    await act(async () => target.inventory!(pushWorkspaces));
    expect(workspaceChip()).toEqual([name]);
    expect(agentPanelButtons()).toHaveLength(0);
    expect(target.subscriptions).toEqual([]);
  });
});

test.each([
  ['unknown device', { ...pushTarget, device: 'unpaired' }],
  ['old desktop', { kind: 'finished' }],
] as const)('a notification from an %s still returns to Desktops', async (_case, data) => {
  await withPushDesktops(async (sockets) => {
    const { first, target } = await openFirstPushDesktop(sockets);
    await tapNotification(data);
    expect(texts()).toEqual(expect.arrayContaining([strings.desktops, pushDesktops[0].name, pushDesktops[1].name]));
    expect(workspaceChip()).toEqual([]);
    expect(first.inventoryRequests).toBe(1);
    expect(target.inventoryRequests).toBe(0);
    expect(target.subscriptions).toEqual([]);
    expect(saveDesktop).not.toHaveBeenCalled();
    expect(forgetDesktop).not.toHaveBeenCalled();
  });
});

test('a non-default notification action leaves the current screen alone', async () => {
  await withPushDesktops(async (sockets) => {
    const { first, target } = await openFirstPushDesktop(sockets);
    await tapNotification(pushTarget, 'dismiss');
    expect(workspaceChip()).toEqual([firstWorkspace.name]);
    expect(first.inventoryRequests).toBe(1);
    expect(target.inventoryRequests).toBe(0);
    expect(target.subscriptions).toEqual([]);
  });
});

test('a notification tap does not interrupt a pairing save or replace its outcome', async () => {
  await withPushDesktops(async (sockets) => {
    let finishSave!: () => void;
    jest.mocked(saveDesktop).mockImplementationOnce(() => new Promise<void>((resolve) => { finishSave = resolve; }));
    jest.mocked(listDesktops).mockResolvedValueOnce(pushDesktops);
    cameraPermission(true);
    press(strings.pair);
    const desktop = pushDesktops[2];
    act(() => nodes('CameraView')[0].props.onBarcodeScanned({
      data: `osdy-remote://pair?v=1&host=${desktop.host}&port=${desktop.port}&name=Pairing%20Mac&code=${'a'.repeat(43)}`,
    }));
    const pairingSocket = sockets.get(desktop.id)!;
    await act(async () => pairingSocket.onopen!());
    expect(texts()).toContain(strings.saving);
    expect(jest.mocked(saveDesktop).mock.calls).toEqual([[desktop, 'fixture']]);
    await tapNotification(pushTarget);
    expect(texts()).toContain(strings.saving);
    expect(pairingSocket.close).not.toHaveBeenCalled();
    await act(async () => finishSave());
    expect(texts()).toContain(strings.pairingWelcome);
    expect(sockets.get(pushTarget.device)?.inventoryRequests).toBe(0);
    expect(pairingSocket.close).not.toHaveBeenCalled();
    expect(saveDesktop).toHaveBeenCalledTimes(1);
  });
});

const relayFields = { relay: 'relay.example.com', route: 'ab'.repeat(32), key: `${'k'.repeat(42)}A`, invite: `${'i'.repeat(42)}A` };
const relayComputer = { id: 'device-relay', name: 'Relay Mac', relayRoute: relayFields.route };
const relayOpened = { device: { id: relayComputer.id }, desktop: { name: relayComputer.name, version: '1' } };

function scanRelay() {
  cameraPermission(true);
  press(strings.pair);
  act(() => nodes('CameraView')[0].props.onBarcodeScanned({ data: `osdy-remote://relay?v=1&${
    Object.entries({ ...relayFields, code: 'c'.repeat(43) }).map(([name, value]) => `${name}=${value}`).join('&')}` }));
  return mockRelayLinks.at(-1)!;
}

test('a scanned internet QR pairs through the relay only, saves its keys apart and names the route', async () => {
  await withPushDesktops(async (sockets) => {
    mockRelayLinks.length = 0;
    const link = scanRelay();
    expect(texts()).toContain('Confirmá este teléfono en Osdy Code Desktop');
    expect(link.endpoint).toEqual({ ...relayFields, privateKey: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) });
    expect(link.send).not.toHaveBeenCalled();
    jest.mocked(listDesktops).mockResolvedValueOnce([...pushDesktops.slice(0, 2), relayComputer]);
    act(() => link.handlers.onOpen());
    const { id, method, params } = JSON.parse(link.send.mock.calls[0][0]);
    expect({ method, code: params.code }).toEqual({ method: 'pair', code: 'c'.repeat(43) });
    await act(async () => link.handlers.onText(JSON.stringify({ id, result: { ...relayOpened, token: 'relay-token' } })));
    expect(jest.mocked(saveRelayDesktop).mock.calls).toEqual([
      [{ id: relayComputer.id, name: relayComputer.name }, { token: 'relay-token', endpoint: link.endpoint }],
    ]);
    expect(saveDesktop).not.toHaveBeenCalled();
    expect(texts()).toEqual(expect.arrayContaining([relayComputer.name, 'Conectado por internet']));
    await act(async () => press(strings.pairingOpen));
    await act(async () => press(strings.switchWorkspace));
    expect(texts()).toContain('Conectado por internet');
    expect(texts()).not.toContain('Conectado por Tailscale');
    // The direct computers keep their own connections; the relay one never opens a direct socket.
    expect([...sockets.keys()]).toEqual(pushDesktops.slice(0, 2).map(({ id }) => id));
    for (const socket of sockets.values()) expect(socket.close).not.toHaveBeenCalled();
    expect(mockRelayLinks).toHaveLength(1);
  });
});

test('the relay dropping a pairing before it is approved shows the pairing failure and saves nothing', async () => {
  await withPushDesktops(async () => {
    mockRelayLinks.length = 0;
    const link = scanRelay();
    act(() => link.handlers.onOpen());
    await act(async () => link.handlers.onClose());
    expect(texts()).toEqual(expect.arrayContaining([strings.pairingFailed, strings.status['closed:pairing_failed']]));
    expect(saveRelayDesktop).not.toHaveBeenCalled();
    expect(mockRelayLinks).toHaveLength(1);
  });
});

test('a saved internet computer connects with its own keys and an outer close never looks like a revocation', async () => {
  const endpoint = { ...relayFields, privateKey: `${'p'.repeat(42)}A` };
  const unreadable = { ...relayComputer, id: 'device-unreadable', name: 'Unreadable Mac' };
  mockRelayLinks.length = 0;
  jest.mocked(listDesktops).mockResolvedValueOnce([relayComputer, unreadable]);
  jest.mocked(readRelay).mockImplementation(async (id) => id === relayComputer.id ? { token: 'relay-token', endpoint } : null);
  jest.mocked(useFonts).mockReturnValue([true, null]);
  await jest.isolateModulesAsync(async () => {
    await act(async () => root.render(<App />));
    act(() => nodes('Intro')[0].props.onDone());
    expect(mockRelayLinks.map((link) => link.endpoint)).toEqual([endpoint]);
    expect(texts()).toEqual(expect.arrayContaining([strings.status.connecting, strings.status.closed]));
    const [link] = mockRelayLinks;
    act(() => link.handlers.onOpen());
    const { id, method, params } = JSON.parse(link.send.mock.calls[0][0]);
    expect({ method, params }).toEqual({ method: 'hello', params: { protocol: 1, token: 'relay-token' } });
    await act(async () => link.handlers.onText(JSON.stringify({ id, result: relayOpened })));
    expect(texts()).toContain(strings.status.connected);
    await act(async () => link.handlers.onClose());
    expect(texts()).toContain(strings.status.waiting);
    expect(texts()).not.toContain(strings.status['closed:revoked']);
    expect(forgetDesktop).not.toHaveBeenCalled();
  });
});

test('empty Escritorios guides the first pairing and opens the scanner', () => {
  mockWidth = 390;
  const onPair = jest.fn();
  act(() => root.render(<AppSettingsProvider language="es" onLanguageChange={jest.fn()}>
    <DesktopsScreen desktops={[]} states={new Map()} loading={false} busy={false}
      notificationsOff={false} onPair={onPair} onForget={jest.fn()} onRename={jest.fn()} onOpen={onOpen} />
  </AppSettingsProvider>));
  const eyebrow = nodes('Text').find((node) => node.children.join('') === 'SIN ESCRITORIOS VINCULADOS');
  const title = nodes('Text').find((node) => node.children.join('') === 'Del escritorio al teléfono');
  expect(brand('logo')).toHaveLength(1);
  expect(brand('banner')).toHaveLength(1);
  expect(eyebrow?.props.style).toMatchObject({ fontFamily: 'JetBrainsMono_700Bold', letterSpacing: 1.08 });
  expect(title?.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ fontFamily: 'Inter_700Bold' }), { fontSize: 26 }]));
  expect(nodes('Pressable').map(({ props }) => props.accessibilityLabel)).not.toContain('Ajustes');
  // Canvas go-pairing 02 screen 1: full-bleed glass band (no card) under three pixel sprites.
  const band = nodes('View').find(({ props }) => props.style?.backgroundColor === 'rgba(21, 17, 43, 0.90)'
    && props.style?.borderTopWidth === 1 && props.style?.borderBottomWidth === 1);
  expect(band?.queryAll(({ type, children }) => type === 'Text' && children.join('') === 'Del escritorio al teléfono')).toHaveLength(1);
  expect(nodes('View').some(({ props }) => props.style?.borderRadius === 16 && props.style?.borderWidth === 1)).toBe(false);
  expect(nodes('Path').map(({ props }) => props.fill)).toEqual(expect.arrayContaining(['#bb9af7', '#e0af68', '#7dcfff']));
  expect(nodes('Text').find(({ children }) => children.join('') === 'Vincular un escritorio')?.props.style)
    .toMatchObject({ fontFamily: 'Inter_800ExtraBold' });
  expect(texts()).toEqual(expect.arrayContaining([
    'SIN ESCRITORIOS VINCULADOS', 'Del escritorio al teléfono',
    'Si ya tenés el QR listo, podés ir directo a la cámara.', 'Vincular un escritorio',
  ]));
  const note = nodes('Text').find((node) => node.children[0] === 'Abrí ');
  expect(note?.children).toMatchObject(['Abrí ', { type: 'Text', children: ['Acceso remoto'],
    props: { style: { fontFamily: 'Inter_700Bold' } } }, ' en Osdy Code Desktop y mostrá el QR de vinculación.']);
  for (const extra of ['Conocimiento de Senior,', 'Corazón de Junior', 'ES', 'EN',
    'Primer vínculo', 'Aún no hay escritorios vinculados',
    'Vinculá tu escritorio para seguir tus agentes desde el teléfono.', 'Osdy Code Desktop → Acceso remoto',
    'Mostrá el QR de vinculación antes de abrir la cámara.', 'Prepará', 'Escaneá', 'Confirmá',
    'Idioma / Language', 'Osdy Gentle · RDD', 'Osdy-Personal']) {
    expect(texts()).not.toContain(extra);
  }
  expect(nodes('Pressable').some((node) => node.props.accessibilityLabel === 'Osdy Gentle · RDD')).toBe(false);
  expect(nodes('Pressable').some((node) => node.props.accessibilityRole === 'radio')).toBe(false);
  press('Vincular un escritorio');
  expect(onPair).toHaveBeenCalledTimes(1);
});

function cameraPermission(granted: boolean, canAskAgain = true) {
  const request = jest.fn();
  jest.mocked(useCameraPermissions).mockReturnValue([
    { granted, canAskAgain, expires: 'never', status: granted ? PermissionStatus.GRANTED : PermissionStatus.DENIED }, request, jest.fn(),
  ]);
  return request;
}

test('scan asks for camera access and still lets the user cancel without opening the camera', () => {
  const request = cameraPermission(false);
  const onCancel = jest.fn();
  const onPair = jest.fn();
  act(() => root.render(<ScanScreen {...{ onPair, onCancel }} />));
  expect(texts()).toEqual(expect.arrayContaining(['Activá la cámara', 'Permití el acceso a la cámara para escanear el QR de vinculación.']));
  expect(nodes('CameraView')).toHaveLength(0);
  expect(brand('logo')).toHaveLength(0);
  press(strings.allowCamera);
  press(strings.cancel);
  expect(request).toHaveBeenCalledTimes(1);
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onPair).not.toHaveBeenCalled();

  const denied = cameraPermission(false, false);
  act(() => root.render(<ScanScreen {...{ onPair, onCancel }} />));
  expect(texts()).toEqual(expect.arrayContaining(['Cámara sin permiso', 'Permití el acceso a la cámara en los ajustes del teléfono y volvé a intentar.']));
  expect(texts()).not.toContain(strings.allowCamera);
  expect(nodes('CameraView')).toHaveLength(0);
  expect(denied).not.toHaveBeenCalled();
});

test('a rejected QR shows what went wrong; retry re-arms scanning with duplicate suppression', () => {
  cameraPermission(true);
  const onPair = jest.fn();
  act(() => root.render(<ScanScreen onPair={onPair} onCancel={onBack} />));
  expect(texts()).toEqual(expect.arrayContaining([strings.scanAim, 'Abrí Acceso remoto en Osdy Code Desktop y mostrá el QR de vinculación.']));
  expect(brand('logo')).toHaveLength(1);
  const scan = () => nodes('CameraView')[0].props.onBarcodeScanned;
  const qr = { host: '100.64.0.1', port: 47615, name: 'Mac', code: 'a'.repeat(43) };
  const valid = { data: `osdy-remote://pair?v=1&host=${qr.host}&port=${qr.port}&name=${qr.name}&code=${qr.code}` };
  act(() => { const read = scan(); read({ data: 'https://example.com/' }); read(valid); });
  expect(onPair).not.toHaveBeenCalled();
  expect(nodes('CameraView')).toHaveLength(0);
  expect(texts()).toEqual(expect.arrayContaining(['Este no es un QR de vinculación', 'Usá el QR que aparece en Acceso remoto de Osdy Code Desktop.']));
  press(strings.scanAgain);
  expect(texts()).not.toContain(strings.qrError.not_osdy);
  act(() => { const read = scan(); read(valid); read(valid); });
  expect(onPair.mock.calls).toEqual([[qr]]);
});

test('pairing names the desktop, reports confirmation progress and still allows cancel before saving', () => {
  const show = (saving: boolean) => act(() => root.render(
    <PairingScreen name="Mac" status="connecting" saving={saving} onCancel={onBack} />));
  show(false);
  expect(texts()).toEqual(expect.arrayContaining(['Mac', 'Esperando confirmación', 'Confirmá este teléfono en Mac', strings.status.connecting]));
  expect(root.container.queryAll((node) => node.props.accessibilityRole === 'progressbar')).toHaveLength(1);
  press(strings.cancel);
  expect(onBack).toHaveBeenCalledTimes(1);
  show(true);
  expect(texts()).toEqual(expect.arrayContaining([
    'Confirmación recibida', 'Guardando escritorio…', 'No se puede cancelar mientras se guarda el vínculo.',
  ]));
  const cancel = nodes('Pressable').find((node) => node.queryAll((child) => child.type === 'Text' && child.children.join('') === strings.cancel).length > 0);
  expect(cancel?.props.disabled).toBe(true);
});

test('the paired card only claims a connection when online and opens the desktop', () => {
  act(() => root.render(<PairedScreen name="Mac" route="tailscale" status="connected" onOpen={onOpen} />));
  expect(texts()).toEqual(expect.arrayContaining(['Vinculación completa', '¡Ya están conectados!', 'Mac', 'Conectado por Tailscale']));
  press('Abrir escritorio');
  expect(onOpen).toHaveBeenCalledTimes(1);

  act(() => root.render(<PairedScreen name="Mac" route="tailscale" status="closed" onOpen={onOpen} />));
  expect(texts()).toEqual(expect.arrayContaining(['Escritorio vinculado', 'Sin conexión']));
  expect(texts()).not.toContain('Conectado por Tailscale');
});

test.each([
  ['tailscale', 'Conectado por Tailscale', 'Connected over Tailscale'],
  ['local', 'Conectado por tu red local', 'Connected over your local network'],
  ['relay', 'Conectado por internet', 'Connected over the internet'],
] as const)('the paired card names the %s route in both languages', (route, spanish, english) => {
  const show = () => act(() => root.render(<PairedScreen name="Mac" route={route} status="connected" onOpen={onOpen} />));
  show();
  expect(texts()).toContain(spanish);
  setLanguage('en');
  try {
    show();
    expect(texts()).toContain(english);
  } finally {
    setLanguage('es');
  }
});

test('the failed pairing shows its real error and keeps retry and cancel available', () => {
  const onRetry = jest.fn();
  const error = 'Se rechazó la vinculación o el código venció. Escaneá un código QR nuevo.';
  act(() => root.render(<PairedScreen name="Mac" error={error} onRetry={onRetry} onCancel={onBack} />));
  expect(texts()).toEqual(expect.arrayContaining(['No se completó la vinculación', error, 'Mac']));
  expect(texts()).not.toContain('¡Ya están conectados!');
  press('Volver a escanear');
  press('Cancelar');
  expect(onRetry).toHaveBeenCalledTimes(1);
  expect(onBack).toHaveBeenCalledTimes(1);
});

test('Inicio puts a desktop status card directly above the active agents instead of in the top row', () => {
  const show = (status: 'connected' | 'closed') => act(() => root.render(<HomeScreen name="MacBook Pro" status={status}
    connection={connection} listen={listen} loadFailed={false} workspaces={[workspace]} workspace={workspace}
    dialogs={new Map()} onDropDialog={onDropDialog} onOpen={onOpen} />));
  const desktop = (status: string) => nodes('View').filter(({ props }) => props.accessibilityLabel === `MacBook Pro · ${status}`);
  show('connected');
  const [card] = desktop('Conectado');
  expect(desktop('Conectado')).toHaveLength(1);
  expect(card.queryAll(({ type }) => type === 'Text').map(({ children }) => children.join(''))).toEqual(['MacBook Pro', 'Conectado']);
  expect(card.queryAll(({ type }) => type === 'Rect').map(({ props }) => props)).toEqual([
    expect.objectContaining({ width: '18', height: '12' }),
  ]);
  expect(card.queryAll(({ type, props }) => type === 'View' && [props.style].flat().some((style) => style?.backgroundColor === colors.ok)))
    .toHaveLength(1);
  const heading = nodes('Text').find(({ props, children }) => props.accessibilityRole === 'header' && children.join('') === 'En curso');
  expect(heading?.parent).toBe(card.parent);
  expect(texts()[texts().indexOf('Conectado') + 1]).toBe('En curso');
  expect(texts().filter((line) => line === 'MacBook Pro')).toHaveLength(1);
  show('closed');
  expect(desktop('Sin conexión')).toHaveLength(1);
  expect(desktop('Sin conexión')[0].queryAll(({ type }) => type === 'Text').map(({ children }) => children.join('')))
    .toEqual(['MacBook Pro', 'Sin conexión']);
});

test.each([
  ['es', 'En curso', 'En espera', 'Subagentes', 'Procesos'],
  ['en', 'In progress', 'Waiting', 'Subagents', 'Jobs'],
] as const)('Inicio lays out its %s light counts in two rows at 330 dp, ignoring running flags', async (lang, working, waiting, subagents, jobs) => {
  mockWidth = 330;
  setLanguage(lang);
  request.mockResolvedValueOnce({ workspaces: [workspace, { id: 'w2', name: 'Otro proyecto', root: '/other', tabs: [
    { id: 'more', title: 'Más', started: true, agents: [
      { ...agent, id: 'sub', light: 'subagents', running: false },
      { ...agent, id: 'job', light: 'jobs', running: false },
      { ...agent, id: 'wait', light: 'needs_you', running: false },
      { ...agent, id: 'idle', light: 'idle', running: true },
    ] },
  ] }] });
  await act(async () => root.render(<DesktopScreen name="Desktop" status="connected" connection={connection}
    listen={listen} dialogs={new Map()} onDropDialog={onDropDialog} onBack={onBack} onOpen={onOpen} />));
  const cards = [[working, '3'], [waiting, '1'], [subagents, '1'], [jobs, '1']].map(([label, count]) => {
    const matches = nodes('View').filter((node) => node.props.accessibilityLabel === `${label}: ${count}`);
    expect(matches).toHaveLength(1);
    const [card] = matches;
    expect(card.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''))).toEqual([count, label]);
    return card;
  });
  const [top, , bottom] = cards.map((card) => card.parent);
  expect(top).toBe(cards[1].parent);
  expect(bottom).toBe(cards[3].parent);
  expect(top).not.toBe(bottom);
  expect(top?.parent).toBe(bottom?.parent);
  expect(top?.props.style.flexDirection).toBe('row');
  expect(bottom?.props.style.flexDirection).toBe('row');
  expect(texts()).not.toContain('Listas hoy');
});

test('Inicio answers the first pending dialog with its real generation and can open its agent', async () => {
  const dialog = { kind: 'confirm', id: 'r1', title: '¿Continuar?', message: 'Ejecutar pruebas' } as const;
  await act(async () => root.render(<DesktopScreen name="Desktop" status="connected" connection={connection}
    listen={listen} dialogs={new Map([[agent.id, [dialog, { ...dialog, id: 'r2', title: 'Después' }]]])}
    dialogGeneration={generation} onDropDialog={onDropDialog} onBack={onBack} onOpen={onOpen} />));
  expect(texts()).toEqual(expect.arrayContaining(['Necesita tu atención', dialog.title, dialog.message]));
  expect(texts()).not.toContain('Después');
  expect(nodes('Modal')).toHaveLength(0);
  press('Sí');
  await act(async () => {});
  expect(inventoryCalls()).toEqual([
    ['list_agents', undefined, { generation }],
    ['subscribe', { agentId: agent.id }, { generation }],
    ['answer', { agentId: agent.id, requestId: dialog.id, confirmed: true }, { generation }],
  ]);
  press('Ver');
  expect(onOpen).toHaveBeenCalledWith({ id: agent.id, title: agent.title });
});

test('drawer drag creates a pair, moves across groups and releases outside', async () => {
  request.mockResolvedValueOnce({ workspaces: [workspace, { ...workspace, id: 'w2', name: 'Other', tabs: [] },
    { ...workspace, id: 'w3', group: 'a', name: 'Member', tabs: [] }],
    groups: [{ id: 'a', name: 'A', collapsed: false }, { id: 'b', name: 'B', collapsed: false }] });
  await act(async () => root.render(<DesktopScreen name="Desktop" status="connected" connection={connection}
    listen={listen} dialogs={new Map()} onDropDialog={onDropDialog} onBack={onBack} onOpen={onOpen} drawerOpen />));
  const view = (id: string) => nodes('View').find(node => node.props.testID === id)!.props;
  const rows = ['ungroup', 'workspace-w', 'workspace-w2', 'group-a', 'workspace-w3', 'group-b'];
  act(() => rows.forEach((id, index) => view(id).onLayout({ nativeEvent: { layout: { x: 8, width: 302, y: index * 50, height: 44 } } })));
  const drag = async (from: string, to: string) => {
    const handle = view('drag-' + from);
    act(() => {
      handle.onResponderGrant({ nativeEvent: { pageX: 40, pageY: 100 + 50 * rows.indexOf('workspace-' + from), locationX: 32, locationY: 12 } });
    });
    await act(async () => handle.onResponderRelease({ nativeEvent: { pageX: 40, pageY: 100 + 50 * rows.indexOf(to) } }));
  };
  request.mockResolvedValueOnce({ groupId: 'pair' });
  await drag('w', 'workspace-w2');
  expect(request).toHaveBeenCalledWith('create_workspace_group', { workspaceId: 'w2', name: 'Nuevo grupo' }, { generation });
  expect(request).toHaveBeenCalledWith('move_workspace_to_group', { workspaceId: 'w', groupId: 'pair' }, { generation });
  await drag('w3', 'group-b');
  expect(request).toHaveBeenCalledWith('move_workspace_to_group', { workspaceId: 'w3', groupId: 'b' }, { generation });
  await drag('w3', 'ungroup');
  expect(request).toHaveBeenCalledWith('move_workspace_to_group', { workspaceId: 'w3', groupId: null }, { generation });
  // The first row can be off screen in a long list. Pull the grip out to the left.
  const handle = view('drag-w3');
  act(() => handle.onResponderGrant({ nativeEvent: { pageX: 55, pageY: 300, locationX: 47, locationY: 12 } }));
  const shortcut = () => nodes('Pressable').find(node => node.props.accessibilityLabel === strings.workspaceGroups.defaultName)!
    .queryAll(node => node.type === 'Text').map(node => node.children.join(''));
  expect(shortcut()).toEqual([`${strings.workspaceGroups.defaultName} · Proyecto`]);
  // Pulling left names the drop on the always visible shortcut, even when the ungroup zone is scrolled away.
  act(() => handle.onResponderMove({ nativeEvent: { pageX: 12, pageY: 300 } }));
  expect(shortcut()).toEqual([`${strings.workspaceGroups.ungroup} · Member`]);
  await act(async () => handle.onResponderRelease({ nativeEvent: { pageX: 12, pageY: 300 } }));
  expect(shortcut()).toEqual([`${strings.workspaceGroups.defaultName} · Proyecto`]);
  expect(request.mock.calls.filter(([method, params]) =>
    method === 'move_workspace_to_group' && params.groupId === null)).toHaveLength(2);

  const before = request.mock.calls.length;
  const source = view('drag-w');
  act(() => source.onResponderGrant({ nativeEvent: { pageX: 40, pageY: 150, locationX: 32, locationY: 12 } }));
  await act(async () => source.onResponderRelease({ nativeEvent: { pageX: 350, pageY: 200 } }));
  expect(request.mock.calls).toHaveLength(before);

  request.mockResolvedValueOnce({ groupId: 'temporary' })
    .mockRejectedValueOnce(new RemoteError('bad_request', 'A workspace can only join a group in its own window'))
    .mockResolvedValueOnce({});
  await drag('w', 'workspace-w2');
  expect(texts()).toContain(strings.workspaceGroups.failed);
  expect(request).toHaveBeenLastCalledWith('delete_workspace_group', { groupId: 'temporary' }, { generation });
});

test('the drawer folds groups independently and creates one for the current workspace', async () => {
  request.mockResolvedValueOnce({ workspaces: [workspace, { ...workspace, id: 'w2', group: 'g', name: 'Member', tabs: [] }],
    groups: [{ id: 'g', name: 'Team', collapsed: true }] });
  await act(async () => root.render(<DesktopScreen desktopId="desktop-a" name="Desktop" status="connected" connection={connection}
    listen={listen} dialogs={new Map()} onDropDialog={onDropDialog} onBack={onBack} onOpen={onOpen} drawerOpen />));
  expect(texts()).not.toContain('Member');
  press('Team');
  expect(texts()).toContain('Member');
  press('Team');
  expect(texts()).not.toContain('Member');
  await act(async () => press('Nuevo grupo'));
  // The shortcut opens the menu's create step for the current workspace, named like a dragged pair.
  expect(nodes('TextInput').find(node => node.props.accessibilityLabel === strings.workspaceGroups.name)?.props.value)
    .toBe('Nuevo grupo');
  expect(request).not.toHaveBeenCalledWith('create_workspace_group', expect.anything(), expect.anything());
  await act(async () => press(strings.workspaceGroups.create));
  expect(request).toHaveBeenCalledWith('create_workspace_group', { workspaceId: 'w', name: 'Nuevo grupo' }, { generation });
  press('Team');
  const renderDrawer = (drawerOpen: boolean) => act(async () => root.render(
    <DesktopScreen desktopId="desktop-a" name="Desktop" status="connected" connection={connection}
      listen={listen} dialogs={new Map()} onDropDialog={onDropDialog} onBack={onBack}
      onOpen={onOpen} drawerOpen={drawerOpen} />,
  ));
  await renderDrawer(false);
  await renderDrawer(true);
  // The same per-desktop, per-group key the published groups release wrote.
  expect(setItemAsync).toHaveBeenLastCalledWith('workspace-group._5b__22_desktop-a_22__2c__22_g_22__5d_', '0');
  expect(texts()).toContain('Member');
});

test('drawer lists workspaces and filters tabs, with a new-session control per workspace', async () => {
  request.mockResolvedValueOnce({ workspaces: [workspace, { ...workspace, id: 'w2', name: 'Otro proyecto', tabs: [] }] });
  function Shell() {
    const [drawerOpen, setDrawerOpen] = useState(false);
    return <DesktopScreen name="Desktop" status="connected" connection={connection} listen={listen} dialogs={new Map()}
      onDropDialog={onDropDialog} onBack={onBack} onOpen={onOpen} drawerOpen={drawerOpen}
      onOpenDrawer={() => setDrawerOpen(true)} onCloseDrawer={() => setDrawerOpen(false)} />;
  }
  await act(async () => root.render(<Shell />));
  const add = () => nodes('Pressable').filter((node) => node.props.accessibilityLabel === 'Nueva sesión');
  expect(add()).toHaveLength(1);
  press(strings.switchWorkspace);
  expect(texts()).toEqual(expect.arrayContaining(['Otro proyecto', 'Primera', 'Segunda']));
  expect(add()).toHaveLength(3);
  for (const button of add()) {
    expect(button.props).toMatchObject({ disabled: false, accessibilityState: { disabled: false } });
    expect(button.props.onPress).toEqual(expect.any(Function));
  }
  const input = nodes('TextInput').find((node) => node.props.accessibilityLabel === 'Buscar pestañas');
  act(() => input!.props.onChangeText('SEGUN'));
  expect(texts()).toContain('Segunda');
  expect(texts()).not.toContain('Primera');
  expect(inventoryCalls()).toEqual([['list_agents', undefined, { generation }],
    ['subscribe', { agentId: agent.id }, { generation }]]);
});

test('the bottom tabs switch between Inicio, Historial, and Escritorios', async () => {
  const onHistory = jest.fn();
  const onDesktops = jest.fn();
  const desktopsContent = jest.fn(() => <DesktopsScreen desktops={[]} states={new Map()} loading={false} busy={false}
    notificationsOff={false} onPair={jest.fn()}
    onForget={jest.fn()} onRename={jest.fn()} onOpen={onOpen} />);
  const props = { name: 'Desktop', status: 'connected' as const, connection, listen, dialogs: new Map(),
    onDropDialog, onBack, onOpen, onHistory, onDesktops, desktopsContent };
  await act(async () => root.render(<DesktopScreen {...props} />));
  press('Historial');
  expect(onHistory).toHaveBeenCalledWith({ id: workspace.id, name: workspace.name }, generation);
  await act(async () => root.render(<DesktopScreen {...props} selectedHistory={{ workspace, generation, onResume: jest.fn() }} />));
  const selected = () => nodes('Pressable').find((node) => node.props.accessibilityRole === 'tab' && node.props.accessibilityState.selected)?.props.accessibilityLabel;
  expect(selected()).toBe('Historial');
  press('Escritorios');
  expect(onDesktops).toHaveBeenCalledTimes(1);
  await act(async () => root.render(<DesktopScreen {...props} showDesktops />));
  expect(selected()).toBe('Escritorios');
  expect(desktopsContent).toHaveBeenLastCalledWith(2);
  press('Inicio');
  expect(onBack).toHaveBeenCalledTimes(1);
});

test('the phone drawer can open a second idle agent in one started tab', async () => {
  mockWidth = 599;
  const idle: Agent = { ...other, title: 'Segundo agente inactivo' };
  const group = { ...workspace, tabs: [{ ...workspace.tabs[0], agents: [agent, idle] }] };
  request.mockResolvedValue({ workspaces: [group] });
  await act(async () => root.render(<DesktopScreen drawerOpen name="Desktop" status="connected"
    connection={connection} listen={listen} dialogs={new Map()} onDropDialog={onDropDialog}
    onBack={onBack} onOpen={onOpen} />));
  const drawer = nodes('View').find(({ props }) => props.accessibilityViewIsModal);
  expect(drawer?.queryAll(({ props }) => props.testID === 'animated-logo')).toHaveLength(1);
  expect(drawer?.queryAll(({ props }) => props.testID === 'animated-banner')).toHaveLength(1);
  press(idle.title, drawer);
  expect(onOpen).toHaveBeenCalledWith({ id: idle.id, title: idle.title });
});

test('the connected card uses the pairing sky, the interactive raccoon and the pixel trio', () => {
  act(() => root.render(<PairedScreen name="Mac" route="tailscale" status="connected" onOpen={onOpen} />));
  expect(nodes('RadialGradient').map(({ props }) => props.id)).toContain('pairing-sky');
  expect(brand('logo')).toHaveLength(1);
  expect(nodes('Pressable').map(({ props }) => props.accessibilityLabel)).toContain('Mapache: soltar huellitas y notas');
  expect(nodes('Path').map(({ props }) => props.fill)).toEqual(expect.arrayContaining(['#bb9af7', '#e0af68', '#7dcfff']));
  press('Abrir escritorio');
  expect(onOpen).toHaveBeenCalledTimes(1);
});

test('the connecting screen uses the pairing sky and a gradient progress sweep', () => {
  act(() => root.render(<PairingScreen name="Mac" status="connecting" saving={false} onCancel={onBack} />));
  expect(nodes('RadialGradient').map(({ props }) => props.id)).toContain('pairing-sky');
  expect(nodes('LinearGradient').map(({ props }) => props.id)).toContain('pairing-sweep');
  expect(nodes('View').find(({ props }) => props.accessibilityRole === 'progressbar')).toBeDefined();
});

test('a finished answer is unboxed Markdown; finished thoughts fold and open on a tap', () => {
  renderAgent();
  const [, receive] = listen.mock.calls.at(-1) as unknown as [Connection, (frame: object) => void];
  const items = [
    { kind: 'assistant', blocks: [{ type: 'thinking', text: 'pensando' }], streaming: false },
    { kind: 'assistant', blocks: [{ type: 'thinking', text: 'más' },
      { type: 'text', text: '## Hecho\n\nRespuesta con `code`\n\n```ts\nconst a = 1;\n```' }], streaming: false },
  ];
  act(() => receive({ event: 'snapshot', data: { agentId: agent.id, epoch: 1, omitted: 0, items } }));
  const { renderItem } = nodes('FlatList')[0].props;
  act(() => root.render(<>{items.map((item, index) => <Fragment key={index}>{renderItem({ item, index })}</Fragment>)}</>));
  const answers = nodes('View').filter((node) => node.props.testID === 'assistant-answer');
  expect(answers).toHaveLength(1);
  expect(answers[0].props.style).toBeUndefined();
  // Leaf texts: the heading, the paragraph's inline code, the code card's chip and body.
  expect(answers[0].queryAll((node) => node.type === 'Text' && node.children.every((child) => typeof child === 'string'))
    .map((node) => node.children.join(''))).toEqual(['Hecho', 'code', 'Ts', 'const a = 1;']);
  expect(nodes('View').filter((node) => node.props.testID === 'markdown-code-card')).toHaveLength(1);
  expect(texts().filter((text) => text === strings.thought)).toHaveLength(2);
  expect(texts()).not.toContain('pensando');
  act(() => { nodes('Pressable').find((node) => node.props.accessibilityLabel === strings.thought)?.props.onPress(); });
  expect(texts()).toContain('pensando');
});

test('while the newest answer streams the working row shows instead of its text, which appears when it ends', () => {
  renderAgent(other);
  const [, receive] = listen.mock.calls.at(-1) as unknown as [Connection, (frame: object) => void];
  const answer = (streaming: boolean) => ({ kind: 'assistant', blocks: [{ type: 'text', text: 'Casi listo' }], streaming });
  act(() => receive({ event: 'snapshot', data: { agentId: other.id, epoch: 1, omitted: 0, items: [answer(true)] } }));
  const list = () => nodes('FlatList')[0].props;
  expect(list().ListHeaderComponent).toBeDefined();
  act(() => receive({ event: 'patch', data: { agentId: other.id, epoch: 1, from: 0, running: false, items: [answer(false)] } }));
  expect(list().ListHeaderComponent).toBeUndefined();
  const { renderItem, data } = list();
  act(() => root.render(<>{renderItem({ item: data[0], index: 0 })}</>));
  expect(texts()).toContain('Casi listo');
});

test('at 330 dp the full composer shows right away, with no capsule to expand', () => {
  mockWidth = 330;
  renderAgent();
  expect(promptInput()?.props).toMatchObject({ value: '', editable: true });
  expect(nodes('View').some((node) => node.props.testID === 'composer-capsule')).toBe(false);
  expect(nodes('View').some((node) => node.props.testID === 'composer-bar')).toBe(true);
});

test('the user bubble and the cards use theme roles; the answer and the transcript around them stay transparent', () => {
  renderAgent();
  const [, receive] = listen.mock.calls.at(-1) as unknown as [Connection, (frame: object) => void];
  const items = [
    { kind: 'user', text: 'Mi pedido' },
    { kind: 'assistant', blocks: [{ type: 'text', text: 'Respuesta' }], streaming: false },
    { kind: 'shell', command: 'ls', output: 'a', status: 'done' },
  ];
  act(() => receive({ event: 'snapshot', data: { agentId: agent.id, epoch: 1, omitted: 0, items } }));
  const list = nodes('FlatList')[0];
  const flat = (style: unknown) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
  // The backdrop shows between the cards: no fill on the list, its content or its containers.
  expect(flat(list.props.contentContainerStyle).backgroundColor).toBeUndefined();
  expect(flat(list.props.style).backgroundColor).toBeUndefined();
  expect(flat(list.parent?.props.style).backgroundColor).toBeUndefined();
  const { renderItem } = list.props;
  act(() => root.render(<>{items.map((item, index) => <Fragment key={index}>{renderItem({ item, index })}</Fragment>)}</>));
  const holder = (label: string) => nodes('View').find((node) => flat(node.props.style).backgroundColor !== undefined &&
    node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length > 0 &&
    !node.queryAll((child) => child !== node && child.type === 'View' && flat(child.props.style).backgroundColor !== undefined &&
      child.queryAll((text) => text.type === 'Text' && text.children.join('') === label).length > 0).length);
  expect(flat(holder('Mi pedido')?.props.style)).toMatchObject({ backgroundColor: colors.raised, maxWidth: '86%' });
  expect(holder('Respuesta')).toBeUndefined();
  const shell = nodes('View').find((node) => node.props.testID === 'shell-card');
  expect(flat(shell?.props.style).backgroundColor).toBe(colors.surface);
  expect(flat(holder('ls')?.props.style).backgroundColor).toBe(colors.well);
});

test('the chat hides the bottom menu; the shell tabs keep it', async () => {
  const props = { name: 'Desktop', status: 'connected' as const, connection, listen, dialogs: new Map(), onDropDialog, onBack, onOpen };
  await act(async () => root.render(<DesktopScreen {...props} selectedAgent={agent} />));
  expect(nodes('Pressable').some((node) => node.props.accessibilityRole === 'tab' && node.props.accessibilityLabel === 'Inicio')).toBe(false);
  await act(async () => root.render(<DesktopScreen {...props} />));
  expect(nodes('Pressable').some((node) => node.props.accessibilityRole === 'tab' && node.props.accessibilityLabel === 'Inicio')).toBe(true);
});

test('the chat shows the global backdrop top to bottom and the editor card is bordered and slightly see-through', () => {
  renderAgent();
  // No sky of its own and no opaque fill on the full-height containers, from the screen down to the transcript.
  expect(nodes('RadialGradient').some((node) => node.props.id === 'pairing-sky')).toBe(false);
  const fills: unknown[] = [];
  for (let node: typeof root.container | null = nodes('FlatList')[0]; node && node !== root.container; node = node.parent) {
    fills.push(Object.assign({}, ...[node.props.style].flat(Infinity).filter(Boolean)).backgroundColor);
  }
  expect(fills.length).toBeGreaterThan(3);
  expect(fills.filter((fill) => fill !== undefined && fill !== 'transparent')).toEqual([]);
  const card = nodes('View').find((node) => node.queryAll((child) => child.props.testID === 'composer-bar').length === 1 &&
    [node.props.style].flat().some((style) => style?.borderRadius === 20));
  expect(Object.assign({}, ...[card?.props.style].flat(Infinity).filter(Boolean)))
    .toMatchObject({ borderWidth: 1, borderColor: 'rgba(187, 154, 247, 0.35)', backgroundColor: 'rgba(32, 27, 56, 0.78)' });
});

test.each([
  ['es', 'Rama: feat/desktop-parity-ui'],
  ['en', 'Branch: feat/desktop-parity-ui'],
] as const)('the cover-width chat shows the %s live branch only in the panel footer', async (lang, label) => {
  mockWidth = 330;
  setLanguage(lang);
  renderAgent();
  activitySnapshot(activity);
  expect(texts()).not.toContain('feat/desktop-parity-ui');
  press(strings.openAgentPanel);
  const panel = nodes('View').find(({ props }) => props.accessibilityViewIsModal)!;
  const inputRow = nodes('View').find(({ props }) => props.testID === 'composer-input-row')!;
  const [strip] = panel.queryAll(({ props }) => props.accessibilityRole === 'tablist');
  const tabs = strip.queryAll(({ type, props }) => type === 'Pressable' && props.accessibilityRole === 'tab');
  expect(tabs).toHaveLength(7);
  for (const tab of tabs) {
    await act(async () => tab.props.onPress());
    const [pill] = panel.queryAll(({ props }) => props.accessibilityLabel === label);
    expect(nodes('View').filter(({ props }) => props.accessibilityLabel === label)).toEqual([pill]);
    expect(pill?.props.accessible).toBe(true);
    expect(inputRow.parent?.queryAll(({ props }) => props.accessibilityLabel === label)).toHaveLength(0);
    const [content] = panel.queryAll(({ type, props }) => type === 'ScrollView' && !props.horizontal);
    expect(content.parent?.children.indexOf(content)).toBeLessThan(content.parent!.children.indexOf(pill.parent!));
    const [branchName, ...rest] = pill.queryAll(({ type }) => type === 'Text');
    expect(branchName.children.join('')).toBe('feat/desktop-parity-ui');
    expect(branchName.props).toMatchObject({ numberOfLines: 1, ellipsizeMode: 'tail' });
    expect(rest).toEqual([]);
    expect(pill.queryAll(({ type }) => type === 'Circle')).toHaveLength(3);
  }
});

const drawerMotionCalls = () => jest.mocked(Animated.timing).mock.calls.flatMap(([, config], index) => {
  if (config.duration !== 300) return [];
  const result = jest.mocked(Animated.timing).mock.results[index].value;
  return [{ config, start: jest.mocked(result.start) }];
});
const finishExit = () => {
  const calls = drawerMotionCalls();
  expect(calls.map(({ config }) => config)).toEqual([1, 0].map((toValue) => expect.objectContaining({
    toValue, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: true,
  })));
  const finish = calls[1].start.mock.calls[0][0]!;
  act(() => { finish({ finished: true }); finish({ finished: true }); });
};
const hardwareBack = () => act(() => {
  const listeners = jest.mocked(BackHandler.addEventListener);
  const active = listeners.mock.calls.filter((_, index) => !jest.mocked(listeners.mock.results[index].value.remove).mock.calls.length);
  expect(active.at(-1)?.[1]({ type: 'hardwareBackPress', timeStamp: 0 })).toBe(true);
});
const existingTerminal: Terminal = { id: 't-existing', title: 'build shell', cwd: '/workspace/build', cols: 92, rows: 36 };
const openedTerminal: Terminal = { id: 't-new', title: 'zsh', cwd: '/workspace', cols: 48, rows: 30 };
const terminalWorkspace: Workspace = { ...workspace, tabs: [
  ...workspace.tabs, { id: 'shell-tab', title: 'Shell tab', started: true, agents: [], terminals: [existingTerminal] },
] };
function openWorkspaceAdd() {
  const drawer = nodes('View').find(({ props }) => props.accessibilityViewIsModal);
  expect(drawer).toBeDefined();
  press('Nueva sesión', drawer);
  const modals = nodes('Modal');
  expect(modals).toHaveLength(1);
  return modals[0];
}

async function pickTerminal() {
  const modal = openWorkspaceAdd();
  await act(async () => press('Terminal', modal));
}

function expectTerminalChoice(available: boolean) {
  const modal = openWorkspaceAdd();
  const choices = modal.queryAll(({ props }) => props.accessibilityLabel === 'Terminal');
  expect(choices).toHaveLength(available ? 1 : 0);
  closeSheet();
}
const terminalFit = { cols: 44, rows: 22 };
const webViews = () => nodes('WebView');
const terminalAuth = jest.mocked(LocalAuthentication.authenticateAsync);

function fitTerminal() {
  expect(webViews()).toHaveLength(1);
  act(() => {
    for (const message of [{ kind: 'ready' }, { kind: 'size', ...terminalFit }]) {
      webViews()[0].props.onMessage({ nativeEvent: { data: JSON.stringify(message) } });
    }
  });
}

async function withTerminalDesktops(
  run: (desktops: [TerminalDesktopSocket, TerminalDesktopSocket], sockets: TerminalDesktopSocket[]) => Promise<void>,
  currentWorkspace = terminalWorkspace,
) {
  await jest.isolateModulesAsync(async () => {
    const desks = ['Terminal Mac', 'Other Mac'].map((name, index) => ({
      id: name, name, host: `100.64.0.${index + 1}`, port: 47615,
    }));
    jest.mocked(listDesktops).mockResolvedValueOnce(desks);
    jest.mocked(readToken).mockResolvedValue('fixture');
    jest.mocked(useFonts).mockReturnValue([true, null]);
    jest.mocked(getItemAsync).mockResolvedValueOnce('es');
    jest.mocked(LocalAuthentication.hasHardwareAsync).mockReset().mockResolvedValue(true);
    jest.mocked(LocalAuthentication.isEnrolledAsync).mockReset().mockResolvedValue(true);
    terminalAuth.mockReset().mockResolvedValue({ success: true });
    const sockets: TerminalDesktopSocket[] = [];
    const originalWebSocket = globalThis.WebSocket;
    globalThis.WebSocket = class extends TerminalDesktopSocket {
      constructor() { super(currentWorkspace); sockets.push(this); }
    } as unknown as typeof WebSocket;
    try {
      await act(async () => root.render(<App />));
      act(() => nodes('Intro')[0].props.onDone());
      expect(sockets).toHaveLength(2);
      await act(async () => sockets.forEach((socket) => socket.onopen!()));
      await act(async () => press(desks[0].name));
      await run([sockets[0], sockets[1]], sockets);
    } finally {
      globalThis.WebSocket = originalWebSocket;
    }
  });
}

class TerminalDesktopSocket {
  onopen?: () => void;
  onclose?: (event: { code: number }) => void;
  onmessage?: (event: { data: string }) => void;
  terminalCalls: unknown[][] = [];
  closeReply?: (error?: { code: string; message: string }) => void;
  unknown?: 'term_open' | 'term_attach';
  afterUnknown?: () => void;

  constructor(private readonly workspace: Workspace) {}

  send(frame: string) {
    const { id, method, params } = JSON.parse(frame);
    if (method.startsWith('term_')) this.terminalCalls.push([method, params]);
    if (method === 'term_close') {
      this.closeReply = (error) => this.onmessage?.({ data: JSON.stringify(error ? { id, error } : { id, result: {} }) });
      return;
    }
    if (method === this.unknown) {
      this.onmessage?.({ data: JSON.stringify({ id, error: { code: 'unknown_method', message: 'unknown method' } }) });
      this.afterUnknown?.();
      return;
    }
    const result =
      method === 'hello' ? { device: { id: 'fixture' }, desktop: { name: 'Mac', version: '1' } } :
      method === 'list_agents' ? { workspaces: [this.workspace] } :
      method === 'term_open' ? { terminal: openedTerminal } :
      method === 'term_attach' ? { snapshot: '', offset: 0 } : {};
    this.onmessage?.({ data: JSON.stringify({ id, result }) });
  }

  close() {}
}

test.each(['Android Back', 'overlay'])('the workspace + opens a two-option modal that %s can dismiss', async (dismissVia) => {
  await withTerminalDesktops(async ([desktop]) => {
    await act(async () => press(strings.switchWorkspace));
    const drawer = nodes('View').find(({ props }) => props.accessibilityViewIsModal);
    const adds = drawer!.queryAll(({ props }) => props.accessibilityLabel === 'Nueva sesión');
    expect(adds).toHaveLength(1);
    expect(adds[0].queryAll((node) => node.type === 'Svg')).toHaveLength(1);
    const modal = openWorkspaceAdd();
    const options = modal.queryAll((node) => node.type === 'Pressable' &&
      ['Agente', 'Terminal'].includes(node.props.accessibilityLabel));
    expect(options.map(({ props }) => props.accessibilityLabel)).toEqual(['Agente', 'Terminal']);
    for (const option of options) {
      expect(option.props.accessibilityRole).toBe('button');
      expect(option.queryAll((node) => node.type === 'Svg')).toHaveLength(1);
    }
    if (dismissVia === 'Android Back') closeSheet();
    else {
      const [overlay] = modal.queryAll((node) => node.type === 'Pressable' && node.props.accessible === false);
      act(() => overlay.props.onPress());
    }
    expect(nodes('Modal')).toHaveLength(0);
    expect(texts()).toContain(workspace.name);
    expect(texts()).not.toContain('Nueva terminal');
    expect(texts()).not.toContain('Terminal');
    expect(terminalAuth).not.toHaveBeenCalled();
    expect(desktop.terminalCalls).toEqual([]);
  });
});

test('the Terminal choice works without an inventory field; it opens only after biometrics and attaches to the returned pane', async () => {
  await withTerminalDesktops(async ([desktop]) => {
    let approve!: () => void;
    terminalAuth.mockImplementationOnce(() => new Promise((resolve) => { approve = () => resolve({ success: true }); }));
    await act(async () => press(strings.switchWorkspace));
    expect(texts()).not.toContain(existingTerminal.cwd);
    expect(terminalAuth).not.toHaveBeenCalled();
    await pickTerminal();
    expect(nodes('Modal')).toHaveLength(0);
    expect(terminalAuth.mock.calls).toEqual([[{
      promptMessage: 'Confirma el acceso a la terminal', cancelLabel: strings.cancel, disableDeviceFallback: false,
    }]]);
    expect(desktop.terminalCalls).toEqual([]);
    expect(webViews()).toHaveLength(0);

    await act(async () => approve());
    const open = ['term_open', { workspaceId: workspace.id, cols: 48, rows: 30 }];
    expect(desktop.terminalCalls).toEqual([open]);
    expect(texts()).toContain(openedTerminal.title);
    fitTerminal();
    expect(desktop.terminalCalls).toEqual([open, ['term_attach', { terminalId: openedTerminal.id, ...terminalFit }]]);
  }, workspace);
});

test.each(['new', 'existing'] as const)('biometric cancellation leaves the drawer open without a request for a %s terminal', async (kind) => {
  await withTerminalDesktops(async ([desktop]) => {
    terminalAuth.mockResolvedValueOnce({ success: false, error: 'user_cancel' });
    await act(async () => press(strings.switchWorkspace));
    if (kind === 'new') await pickTerminal();
    else await act(async () => press(existingTerminal.title));
    expect(terminalAuth).toHaveBeenCalledTimes(1);
    expect(desktop.terminalCalls).toEqual([]);
    expect(webViews()).toHaveLength(0);
    expect(texts()).toContain(existingTerminal.cwd);
    expectTerminalChoice(true);
  });
});

test('without enrolled biometrics the phone does not prompt or open a terminal', async () => {
  await withTerminalDesktops(async ([desktop]) => {
    jest.mocked(LocalAuthentication.isEnrolledAsync).mockResolvedValueOnce(false);
    await act(async () => press(strings.switchWorkspace));
    await pickTerminal();
    expect(terminalAuth).not.toHaveBeenCalled();
    expect(desktop.terminalCalls).toEqual([]);
    expect(webViews()).toHaveLength(0);
    expect(texts()).toContain('Configura la huella digital o el reconocimiento facial en este teléfono para usar terminales.');
  });
});

test('workspace badges follow inventory changes independently in the chip and drawer', async () => {
  await withTerminalDesktops(async ([desktop]) => {
    const update = (badge: { color?: string; icon?: string }) => act(async () => desktop.onmessage?.({
      data: JSON.stringify({ event: 'agents_changed', data: { workspaces: [
        { ...terminalWorkspace, name: 'Proyecto', badge },
        { id: 'two', root: '/two', name: 'Otro', tabs: [], badge: { color: '#007744', icon: 'star' } },
      ] } }),
    }));
    const icons = () => nodes('SvgXml').map(node => node.props.xml);
    const backgrounds = () => nodes('View').map(({ props }) => props.style?.[1]?.backgroundColor);
    await update({ color: '#123ABC', icon: 'rocket' });
    expect(nodes('SvgXml')[0]?.props.color).toBe('#123ABC');
    const rocket = icons()[0];
    expect(rocket).toContain('M12 15v5');
    await act(async () => press(strings.switchWorkspace));
    const star = icons().at(-1);
    expect(star).not.toBe(rocket);
    expect(icons().slice(-2)).toEqual([rocket, star]);
    expect(backgrounds()).toEqual(expect.arrayContaining(['#123ABC', '#007744']));
    await update({ color: '#FFC000', icon: 'rocket' });
    expect(icons().slice(-2)).toEqual([rocket, star]);
    expect(backgrounds()).toEqual(expect.arrayContaining(['#FFC000', '#007744']));
    await update({ color: '#FFC000', icon: 'star' });
    expect(icons().slice(-2)).toEqual([star, star]);
    expect(backgrounds()).toEqual(expect.arrayContaining(['#FFC000', '#007744']));
    await update({ color: '#FFC000' });
    expect(texts()).toContain('P');
    expect(backgrounds()).toContain('#FFC000');
    await update({ icon: 'rocket' });
    expect(icons().slice(-2)).toEqual([rocket, star]);
    expect(backgrounds()).not.toContain('#FFC000');
  });
});

test('each inventory terminal can be closed after confirmation, then leaves on agents_changed', async () => {
  const [firstTab, secondTab, shellTab] = terminalWorkspace.tabs;
  const currentWorkspace = { ...terminalWorkspace, tabs: [firstTab, secondTab,
    { ...shellTab, terminals: [existingTerminal, openedTerminal] }] };
  await withTerminalDesktops(async ([desktop]) => {
    await act(async () => press(strings.switchWorkspace));
    const closeButtons = () => nodes('Pressable').filter(({ props }) => props.accessibilityLabel?.startsWith('Cerrar terminal: '));
    expect(closeButtons().map(({ props }) => props.accessibilityLabel)).toEqual(['Cerrar terminal: build shell', 'Cerrar terminal: zsh']);
    press('Cerrar terminal: build shell');
    expect(texts()).toContain('La terminal se cerrará en el escritorio.');
    expect(desktop.terminalCalls).toEqual([]);
    press(strings.cancel);
    expect(texts()).not.toContain('La terminal se cerrará en el escritorio.');
    expect(texts()).toEqual(expect.arrayContaining([existingTerminal.title, openedTerminal.title]));
    expect(desktop.terminalCalls).toEqual([]);

    press('Cerrar terminal: zsh');
    press(strings.closeSessionConfirm);
    expect(desktop.terminalCalls).toEqual([['term_close', { terminalId: openedTerminal.id }]]);
    expect(terminalAuth).not.toHaveBeenCalled();
    expect(closeButtons()[0].props.disabled).toBe(false);
    expect(closeButtons()[1].props).toMatchObject({ disabled: true, accessibilityState: { disabled: true, busy: true } });
    await act(async () => desktop.closeReply!());
    expect(texts()).toContain(openedTerminal.title);
    act(() => desktop.onmessage?.({ data: JSON.stringify({ event: 'agents_changed', data: { workspaces: [terminalWorkspace] } }) }));
    expect(texts()).not.toContain(openedTerminal.title);
    expect(texts()).toContain(existingTerminal.title);
    expect(closeButtons()).toHaveLength(1);
  }, currentWorkspace);
});

test('a terminal close failure stays on the row and allows retry', async () => {
  await withTerminalDesktops(async ([desktop]) => {
    await act(async () => press(strings.switchWorkspace));
    press('Cerrar terminal: build shell');
    press(strings.closeSessionConfirm);
    await act(async () => desktop.closeReply!({ code: 'not_ready', message: 'Failed to close' }));
    expect(texts()).toContain('No se pudo cerrar la terminal.');
    expect(texts()).toContain(existingTerminal.title);
    press('Cerrar terminal: build shell');
    press(strings.closeSessionConfirm);
    expect(texts()).not.toContain('No se pudo cerrar la terminal.');
    expect(desktop.terminalCalls).toEqual(Array(2).fill(['term_close', { terminalId: existingTerminal.id }]));
    await act(async () => desktop.closeReply!());
  });
});

test.each(['screen button', 'Android back'] as const)('an inventory terminal attaches after biometrics and %s returns to the previous chat', async (backVia) => {
  await withTerminalDesktops(async ([desktop]) => {
    await act(async () => press(strings.switchWorkspace));
    await act(async () => press(workspace.tabs[0].title));
    expect(promptInput()).toBeDefined();
    await act(async () => press(strings.switchWorkspace));
    expect(texts()).toEqual(expect.arrayContaining([existingTerminal.title, existingTerminal.cwd]));

    let approve!: () => void;
    terminalAuth.mockImplementationOnce(() => new Promise((resolve) => { approve = () => resolve({ success: true }); }));
    await act(async () => press(existingTerminal.title));
    expect(terminalAuth).toHaveBeenCalledTimes(1);
    expect(desktop.terminalCalls).toEqual([]);
    expect(webViews()).toHaveLength(0);
    await act(async () => approve());
    expect(texts()).toContain(existingTerminal.title);
    await act(async () => fitTerminal());
    const attach = ['term_attach', { terminalId: existingTerminal.id, ...terminalFit }];
    expect(desktop.terminalCalls).toEqual([attach]);

    await act(async () => {
      if (backVia === 'Android back') hardwareBack();
      else press(strings.back);
    });
    expect(webViews()).toHaveLength(0);
    expect(promptInput()).toBeDefined();
    expect(desktop.terminalCalls).toEqual([attach, ['term_detach', { terminalId: existingTerminal.id }]]);
  });
});

test('leaving the drawer before biometrics completes does not create a terminal', async () => {
  await withTerminalDesktops(async ([desktop]) => {
    let approve!: () => void;
    terminalAuth.mockImplementationOnce(() => new Promise((resolve) => { approve = () => resolve({ success: true }); }));
    await act(async () => press(strings.switchWorkspace));
    await pickTerminal();
    await act(async () => hardwareBack());
    await act(async () => approve());
    expect(desktop.terminalCalls).toEqual([]);
    expect(webViews()).toHaveLength(0);
  });
});

test.each(['term_open', 'term_attach'] as const)('%s unknown_method hides terminal actions only for that connection', async (method) => {
  await withTerminalDesktops(async ([desktop, otherDesktop]) => {
    desktop.unknown = method;
    await act(async () => press(strings.switchWorkspace));
    if (method === 'term_open') await pickTerminal();
    else await act(async () => press(existingTerminal.title));
    if (method === 'term_attach') {
      await act(async () => fitTerminal());
      expect(texts()).toContain('Actualiza Osdy Code Desktop para usar terminales.');
      await act(async () => hardwareBack());
      await act(async () => press(strings.switchWorkspace));
    }
    expect(desktop.terminalCalls.map(([name]) => name)).toEqual([method]);
    expectTerminalChoice(false);
    expect(texts()).not.toContain(existingTerminal.cwd);
    expect(webViews()).toHaveLength(0);

    await act(async () => hardwareBack());
    await act(async () => press(strings.desktops));
    await act(async () => press('Other Mac'));
    await act(async () => press(strings.switchWorkspace));
    expectTerminalChoice(true);
    expect(otherDesktop.terminalCalls).toEqual([]);
  }, method === 'term_open' ? workspace : terminalWorkspace);
});

test('Android Back invalidates terminal entry before the close render commits', async () => {
  await withTerminalDesktops(async ([desktop]) => {
    let approve!: () => void;
    terminalAuth.mockImplementationOnce(() => new Promise((resolve) => {
      approve = () => resolve({ success: true });
    }));
    await act(async () => press(strings.switchWorkspace));
    await pickTerminal();
    await act(async () => { hardwareBack(); approve(); });
    expect(desktop.terminalCalls).toEqual([]);
    expect(webViews()).toHaveLength(0);
    expect(nodes('Modal')).toHaveLength(0);
  });
});

test('terminal actions return when an older desktop reconnects with support', async () => {
  await withTerminalDesktops(async ([desktop], sockets) => {
    desktop.unknown = 'term_open';
    await act(async () => press(strings.switchWorkspace));
    await pickTerminal();
    expectTerminalChoice(false);
    expect(texts()).toContain(strings.terminal.desktopTooOld);
    act(() => desktop.onclose!({ code: 1006 }));
    act(() => jest.advanceTimersByTime(1000));
    await act(async () => sockets[2].onopen!());
    expectTerminalChoice(true);
    expect(texts()).toContain(existingTerminal.title);
    expect(texts()).not.toContain(strings.terminal.desktopTooOld);
  });
});

test.each(['term_open', 'term_attach'] as const)('a late %s failure does not hide actions after reconnect', async (method) => {
  // Advancing the reconnect timer must not flush React's act bookkeeping microtasks.
  jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
  await withTerminalDesktops(async ([desktop], sockets) => {
    const reconnect = () => {
      desktop.onclose!({ code: 1006 });
      jest.advanceTimersByTime(1000);
      sockets[2].onopen!();
    };
    desktop.unknown = method;
    await act(async () => press(strings.switchWorkspace));
    if (method === 'term_open') {
      desktop.afterUnknown = reconnect;
      await pickTerminal();
    } else {
      await act(async () => press(existingTerminal.title));
      await act(async () => {
        fitTerminal();
        // Deliver the rejection before the new handshake, but wait to render the error.
        await Promise.resolve();
        reconnect();
      });
      expect(texts()).toContain(strings.terminal.desktopTooOld);
      await act(async () => hardwareBack());
      await act(async () => press(strings.switchWorkspace));
    }
    expect(desktop.terminalCalls.map(([name]) => name)).toEqual([method]);
    expect(sockets[2].terminalCalls).toEqual([]);
    expect(webViews()).toHaveLength(0);
    expectTerminalChoice(true);
    expect(texts()).toContain(existingTerminal.title);
    expect(texts()).not.toContain(strings.terminal.desktopTooOld);
  });
});

const panelCloses = () => nodes('Pressable').filter(({ props }) => props.accessibilityLabel === strings.closeAgentPanel);

test.each(['scrim', 'button', 'Android back'])('the agent panel waits for one exit on %s', async (path) => {
  mockReducedMotion = false;
  renderAgent(other);
  await act(async () => press(strings.openAgentPanel));
  const [scrim, close] = panelCloses();
  if (path === 'Android back') hardwareBack();
  else act(() => (path === 'scrim' ? scrim : close).props.onPress());
  hardwareBack();
  act(() => { scrim.props.onPress(); close.props.onPress(); });
  expect(texts()).toContain(strings.agentPanel);
  finishExit();
  expect(texts()).not.toContain(strings.agentPanel);
});

test.each(['scrim', 'Android back', 'desktop', 'tab', 'agent', 'reduced motion'])('the workspace drawer closes once via %s', async (path) => {
  mockReducedMotion = path === 'reduced motion';
  const onClose = jest.fn();
  const onDesktops = jest.fn();
  const parentBack = jest.fn(() => true);
  const second = { ...other, id: 'second-agent' };
  const group = { ...workspace, tabs: [{ ...workspace.tabs[0], agents: [agent, second] }, workspace.tabs[1]] };
  request.mockResolvedValue({ workspaces: [group] });
  function Shell() {
    const [open, setOpen] = useState(false);
    // Like App, the parent installs a replacement back handler when the drawer opens.
    useEffect(() => {
      const listener = BackHandler.addEventListener('hardwareBackPress', parentBack);
      return () => listener.remove();
    }, [open]);
    return <DesktopScreen name="Desktop" status="connected" connection={connection} listen={listen} dialogs={new Map()}
      onDropDialog={onDropDialog} onBack={onBack} onOpen={onOpen} onDesktops={onDesktops} drawerOpen={open}
      onOpenDrawer={() => setOpen(true)} onCloseDrawer={() => { onClose(); setOpen(false); }} />;
  }
  await act(async () => root.render(<Shell />));
  await act(async () => press(strings.switchWorkspace));
  const scrim = nodes('Pressable').find(({ props }) => props.accessibilityLabel === strings.closeDrawer)!;
  if (path === 'Android back') hardwareBack();
  else press(path === 'desktop' ? 'Desktop' : path === 'tab' ? 'Segunda' : path === 'agent' ? second.title : strings.closeDrawer,
    nodes('View').find(({ props }) => props.accessibilityViewIsModal));
  if (mockReducedMotion) {
    act(() => scrim.props.onPress());
    expect(drawerMotionCalls()).toHaveLength(0);
  } else {
    hardwareBack();
    act(() => scrim.props.onPress());
    expect(onClose).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
    expect(onDesktops).not.toHaveBeenCalled();
    expect(texts()).toContain('Primera');
    finishExit();
  }
  expect(parentBack).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onDesktops).toHaveBeenCalledTimes(path === 'desktop' ? 1 : 0);
  expect(onOpen.mock.calls).toEqual(path === 'tab' ? [[{ id: other.id, title: other.title }]] :
    path === 'agent' ? [[{ id: second.id, title: second.title }]] : []);
  expect(texts()).not.toContain('Primera');
});

test('while the agent runs the transcript ends with the working row and the stop button pulses; idle shows neither', () => {
  renderAgent();
  const flat = () => nodes('FlatList')[0].props;
  expect(flat().ListHeaderComponent?.props).toMatchObject({ kind: 'thinking' });
  expect(flat().ListFooterComponent).toBeUndefined();
  expect(flat().ListEmptyComponent.props.children).toBe(strings.transcriptLoading);
  expect(nodes('View').some((node) => node.props.style?.alignItems === 'center' &&
    node.queryAll((child) => child.props.accessibilityLabel === strings.stop).length > 0 &&
    node.props.style?.justifyContent === 'center')).toBe(true);
  renderAgent({ ...other, running: false });
  expect(flat().ListHeaderComponent).toBeUndefined();
  expect(nodes('Pressable').some((node) => node.props.accessibilityLabel === strings.stop)).toBe(false);
});

test('the inverted list leaves streaming position to native anchoring and returns smoothly to newest on send', async () => {
  renderAgent();
  const flat = () => nodes('FlatList')[0].props;
  expect(flat().inverted).toBe(true);
  expect(flat().maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1, autoscrollToTopThreshold: 0 });
  const [, receive] = listen.mock.calls.at(-1) as unknown as [Connection, (frame: object) => void];
  act(() => receive({ event: 'snapshot', data: { agentId: agent.id, epoch: 1, omitted: 0,
    items: [{ kind: 'user', text: 'Earlier prompt' }] } }));
  act(() => flat().onViewableItemsChanged({ viewableItems: [{ index: 0 }], changed: [] }));
  act(() => receive({ event: 'patch', data: { agentId: agent.id, epoch: 1, from: 1, running: true,
    items: [{ kind: 'message', text: 'New answer' }] } }));
  act(() => flat().onViewableItemsChanged({ viewableItems: [{ index: 1 }], changed: [] }));
  act(() => receive({ event: 'patch', data: { agentId: agent.id, epoch: 1, from: 1, running: true,
    items: [{ kind: 'message', text: 'New answer grows' }] } }));
  act(() => flat().onContentSizeChange?.(400, 2100));
  await advance(20);
  expect(mockScrollToEnd).not.toHaveBeenCalled();
  expect(mockScrollToOffset).not.toHaveBeenCalled();
  typePrompt('hola');
  press(strings.steer);
  await act(async () => {});
  expect(mockScrollToOffset.mock.calls).toEqual([[{ offset: 0, animated: true }]]);
});

test('the header centers the animated raccoon and keeps larger workspace and panel buttons', () => {
  renderAgent();
  const button = (label: string) => nodes('Pressable').find((node) => node.props.accessibilityLabel === label)!;
  const workspace = button(strings.switchWorkspace);
  const panel = button(strings.openAgentPanel);
  expect(workspace.queryAll(({ props }) => props.testID === 'animated-logo')).toHaveLength(0);
  for (const node of [workspace, panel]) expect(node.props.style).toMatchObject({ width: 52, height: 52 });
  const badges = brand('logo');
  expect(badges).toHaveLength(1);
  expect(badges[0].queryAll((node) => node.type === 'Badge').map(({ props }) => props.size)).toEqual([40]);
  expect(badges[0].parent?.props.style).toMatchObject({ position: 'absolute', alignItems: 'center' });
});

// S12: unfolded, the chat's panels dock beside the transcript instead of covering it.
function DockShell({ parentBack = jest.fn(() => true), onAppDrawer = jest.fn() }: {
  parentBack?: () => boolean; onAppDrawer?: () => void;
}) {
  const [open, setOpen] = useState(false);
  // Like App, the parent installs a replacement back handler when the drawer opens.
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', parentBack);
    return () => listener.remove();
  }, [open, parentBack]);
  return <DesktopScreen name="Desktop" status="connected" connection={connection} listen={listen} dialogs={new Map()}
    selectedAgent={other} onDropDialog={onDropDialog} onBack={onBack} onOpen={onOpen} drawerOpen={open}
    onOpenDrawer={() => { onAppDrawer(); setOpen(true); }} onCloseDrawer={() => setOpen(false)} />;
}
const docked = (id: 'docked-agent-panel' | 'docked-workspace-drawer') => nodes('View').filter(({ props }) => props.testID === id);
const flatStyle = (node?: { props: { style?: unknown } }) => Object.assign({}, ...[node?.props.style].flat(Infinity).filter(Boolean));
const modals = () => nodes('View').filter(({ props }) => props.accessibilityViewIsModal);

test('unfolded, the agent panel docks beside the transcript without a scrim and stays open while chatting', async () => {
  mockWidth = 884;
  await act(async () => root.render(<DockShell />));
  press(strings.openAgentPanel);
  const [panel] = docked('docked-agent-panel');
  expect(panel).toBeDefined();
  expect(modals()).toHaveLength(0);
  // Only the panel's own close control: no scrim to tap away.
  expect(panelCloses()).toHaveLength(1);
  expect(flatStyle(panel)).toMatchObject({ width: 360 });
  // The chat column and the panel share one row; the transcript stays rendered.
  expect(flatStyle(panel.parent!)).toMatchObject({ flexDirection: 'row' });
  expect(panel.parent?.queryAll(({ type }) => type === 'FlatList')).toHaveLength(1);
  expect(nodes('Pressable').find(({ props }) => props.accessibilityLabel === strings.openAgentPanel)?.props
    .accessibilityState).toEqual({ expanded: true });

  request.mockResolvedValueOnce({ project: 'osdy', items: [] });
  press('Memoria', panel);
  await act(async () => {});
  const panelTexts = () => docked('docked-agent-panel')[0].queryAll(({ type }) => type === 'Text')
    .map((node) => node.children.join(''));
  expect(panelTexts()).toEqual(expect.arrayContaining(['Memoria', 'Engram · osdy']));
  expect(request).toHaveBeenCalledWith('engram_memories', { agentId: other.id, scope: 'project', limit: 60 }, { generation });

  request.mockResolvedValueOnce({ previews: [{ id: 'vite', url: 'http://localhost:5173/' }] });
  press('Vistas previas', docked('docked-agent-panel')[0]);
  await act(async () => {});
  expect(panelTexts()).toEqual(expect.arrayContaining(['Vistas previas', 'localhost:5173']));
  expect(panelTexts()).not.toContain('Engram · osdy');
  expect(request).toHaveBeenCalledWith('list_previews', { agentId: other.id }, { generation });
  expect(nodes('Modal')).toHaveLength(0);

  typePrompt('sigue');
  press(strings.send);
  await act(async () => {});
  expect(request).toHaveBeenCalledWith('prompt', { agentId: other.id, text: 'sigue' }, { generation });
  act(() => nodes('FlatList')[0].props.onViewableItemsChanged({ viewableItems: [{ index: 0 }], changed: [] }));
  expect(docked('docked-agent-panel')).toHaveLength(1);

  // Its toggle closes it again.
  press(strings.openAgentPanel);
  expect(docked('docked-agent-panel')).toHaveLength(0);
  expect(texts()).not.toContain(strings.agentPanel);
});

test('unfolded, opening the drawer closes the docked agent panel and the drawer stays docked while navigating', async () => {
  mockWidth = 884;
  const onAppDrawer = jest.fn();
  const parentBack = jest.fn(() => true);
  await act(async () => root.render(<DockShell onAppDrawer={onAppDrawer} parentBack={parentBack} />));
  press(strings.openAgentPanel);
  press(strings.switchWorkspace);
  expect(onAppDrawer).not.toHaveBeenCalled();
  expect(docked('docked-agent-panel')).toHaveLength(0);
  const [drawer] = docked('docked-workspace-drawer');
  expect(drawer).toBeDefined();
  expect(modals()).toHaveLength(0);
  expect(flatStyle(drawer)).toMatchObject({ width: 300 });
  expect(flatStyle(drawer.parent!)).toMatchObject({ flexDirection: 'row' });
  expect(drawer.parent?.queryAll(({ type }) => type === 'FlatList')).toHaveLength(1);
  // The drawer's only close control is its own button: no scrim.
  expect(nodes('Pressable').filter(({ props }) => props.accessibilityLabel === strings.closeDrawer)).toHaveLength(1);

  press('Primera');
  expect(onOpen).toHaveBeenCalledWith({ id: agent.id, title: agent.title });
  expect(docked('docked-workspace-drawer')).toHaveLength(1);

  // Opening the agent panel closes the drawer; Android back closes the docked panel first.
  press(strings.openAgentPanel);
  expect(docked('docked-workspace-drawer')).toHaveLength(0);
  expect(docked('docked-agent-panel')).toHaveLength(1);
  await act(async () => {});
  hardwareBack();
  expect(parentBack).not.toHaveBeenCalled();
  expect(docked('docked-agent-panel')).toHaveLength(0);

  press(strings.switchWorkspace);
  press(strings.closeDrawer);
  expect(docked('docked-workspace-drawer')).toHaveLength(0);
});

test.each([392, 600])('at %i dp the chat panels keep their overlay with a scrim', async (width) => {
  mockWidth = width;
  const onAppDrawer = jest.fn();
  await act(async () => root.render(<DockShell onAppDrawer={onAppDrawer} />));
  press(strings.openAgentPanel);
  expect(docked('docked-agent-panel')).toHaveLength(0);
  expect(modals()).toHaveLength(1);
  expect(panelCloses()).toHaveLength(2);
  closePanel();
  press(strings.switchWorkspace);
  expect(onAppDrawer).toHaveBeenCalledTimes(1);
  expect(docked('docked-workspace-drawer')).toHaveLength(0);
  expect(nodes('Pressable').filter(({ props }) => props.accessibilityLabel === strings.closeDrawer)).toHaveLength(1);
  expect(modals()).toHaveLength(1);
});

test('folding while a panel is docked closes it; unfolding again starts closed', async () => {
  mockWidth = 884;
  await act(async () => root.render(<DockShell />));
  press(strings.openAgentPanel);
  expect(docked('docked-agent-panel')).toHaveLength(1);
  mockWidth = 392;
  await act(async () => root.render(<DockShell />));
  expect(docked('docked-agent-panel')).toHaveLength(0);
  expect(modals()).toHaveLength(0);
  expect(nodes('FlatList')).toHaveLength(1);
  mockWidth = 884;
  await act(async () => root.render(<DockShell />));
  expect(docked('docked-agent-panel')).toHaveLength(0);
  expect(texts()).not.toContain(strings.agentPanel);
});

test('S1: the Inicio workspace chip, an agent row and the drawer rows each give one tap and still navigate', async () => {
  act(() => root.render(<HomeScreen name="Mac" status="connected" connection={connection} listen={listen} loadFailed={false}
    workspace={workspace} dialogs={new Map()} onDropDialog={onDropDialog} onOpenDrawer={onOpenDrawer} onOpen={onOpen} />));
  expect(feedback).not.toHaveBeenCalled();
  press(strings.switchWorkspace);
  expect(onOpenDrawer).toHaveBeenCalledTimes(1);
  expect(jest.mocked(feedback).mock.calls).toEqual([['tap']]);

  mockWidth = 599;
  jest.mocked(feedback).mockClear();
  const idle: Agent = { ...other, title: 'Segundo agente inactivo' };
  const group = { ...workspace, tabs: [{ ...workspace.tabs[0], agents: [agent, idle] }] };
  request.mockResolvedValue({ workspaces: [group] });
  await act(async () => root.render(<DesktopScreen drawerOpen name="Desktop" status="connected"
    connection={connection} listen={listen} dialogs={new Map()} onDropDialog={onDropDialog}
    onBack={onBack} onOpen={onOpen} />));
  expect(feedback).not.toHaveBeenCalled();
  const drawer = nodes('View').find(({ props }) => props.accessibilityViewIsModal);
  press(idle.title, drawer);
  expect(onOpen).toHaveBeenCalledWith({ id: idle.id, title: idle.title });
  expect(jest.mocked(feedback).mock.calls).toEqual([['tap']]);
});

test('S1: the chat header and the agent panel tabs each give one tap and still open', () => {
  renderAgent();
  expect(feedback).not.toHaveBeenCalled();
  press(strings.switchWorkspace);
  expect(onOpenDrawer).toHaveBeenCalledTimes(1);
  press(strings.openAgentPanel);
  const tab = (label: string) => nodes('Pressable').find(({ props }) => props.accessibilityRole === 'tab' && props.accessibilityLabel === label);
  act(() => tab(strings.agentPanelTabs.folders)!.props.onPress());
  expect(tab(strings.agentPanelTabs.folders)!.props.accessibilityState.selected).toBe(true);
  expect(jest.mocked(feedback).mock.calls).toEqual([['tap'], ['tap'], ['tap']]);
});

test('locked terminal does not forward native keyboard data', async () => {
  await withTerminalDesktops(async ([desktop]) => {
    await act(async () => { await setAppLock(true); });
    try {
      await act(async () => press(strings.switchWorkspace));
      await act(async () => press(existingTerminal.title));
      await act(async () => fitTerminal());
      const keyboard = (data: string) => act(() => webViews()[0]?.props.onMessage({
        nativeEvent: { data: JSON.stringify({ kind: 'data', data }) },
      }));
      keyboard('x');
      act(() => { for (const [, listener] of jest.mocked(AppState.addEventListener).mock.calls) listener('background'); });
      expect(texts()).toContain(strings.appLock.title);
      keyboard('y');
      expect(desktop.terminalCalls.filter(([method]) => method === 'term_input')).toEqual([
        ['term_input', { terminalId: existingTerminal.id, data: 'x' }],
      ]);
    } finally {
      await act(async () => press(strings.appLock.unlock));
      await act(async () => { await setAppLock(false); });
    }
  });
});

test('hardware Back while notification target is covered exits instead of dismissing the route', async () => {
  const exitApp = jest.fn();
  Object.assign(BackHandler, { exitApp });
  jest.mocked(LocalAuthentication.authenticateAsync).mockResolvedValue({ success: true });
  await withPushDesktops(async (sockets) => {
    const [, target] = [...sockets.values()];
    await act(async () => target.onopen!());
    await act(async () => { await setAppLock(true); });
    try {
      act(() => { for (const [, listener] of jest.mocked(AppState.addEventListener).mock.calls) listener('background'); });
      await tapNotification(pushTarget);
      await act(async () => target.inventory!(pushWorkspaces));
      expect(texts()).toContain(strings.appLock.title);
      hardwareBack();
      expect(exitApp).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => press(strings.appLock.unlock));
      await act(async () => { await setAppLock(false); });
    }
  });
});
