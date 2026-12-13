import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { Connection } from '../../connection';
import { setLanguage, strings } from '../../strings';
import { AgentScreen } from '../AgentScreen';
import type { RemoteFrame } from '../remoteEvents';

jest.mock('react-native', () => ({
  BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
  FlatList: 'FlatList', KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal',
  Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
  Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392 }),
  Animated: { View: 'AnimatedView', Value: class { setValue() {} } },
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg',
  Path: 'Path', Circle: 'Circle', Ellipse: 'Ellipse', Rect: 'Rect',
}));
jest.mock('../../features/composer', () => ({
  AttachmentTray: 'AttachmentTray', AttachSheet: () => null, ComposerBar: 'ComposerBar', ContextMeter: 'ContextMeter',
  ContextSheet: () => null, EffortSheet: () => null, ModelSheet: () => null, planPercent: () => undefined,
  useAttachments: () => ({ chips: [], uploadIds: [] }),
  useLiveComposer: () => ({ setSheet: () => {}, errorFor: () => undefined }),
}));
jest.mock('../../ui/Brand', () => ({ AnimatedLogo: 'AnimatedLogo' }));
jest.mock('../../ui/brand/PairingArt', () => ({ PairingSky: 'PairingSky', PulseRing: 'PulseRing' }));
jest.mock('../../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('../../ui/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('expo-local-authentication', () => ({}));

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

const agentId = 'a3';
const notAvailable = 'Actividad no disponible en este escritorio.';
const realActivity = {
  subagents: [
    { id: 's1', name: 'reviewer', status: 'running', model: 'example-model', lastStep: 'writing' },
    { id: 's2', name: 'reader', status: 'done', elapsedMs: 4500 },
  ],
  jobs: [
    { id: 'job-7', label: 'cargo test', status: 'running', startedAt: 1730000000000, cwd: '/unknown-field' },
    { id: 'job-8', label: 'cargo fmt', status: 'exited', exitCode: 0, endedAt: 1730000010000 },
  ],
  todos: [{ id: 1, title: 'Run tests', status: 'in_progress', note: 'Check the core crate first' }],
  futureField: 'ignore me',
};
const newActivity = {
  subagents: [{ id: 's3', name: 'builder', status: 'paused' }],
  jobs: [{ id: 'job-9', label: 'cargo build', status: 'exited', exitCode: null }],
  todos: [{ id: 2, title: 'Build core', status: 'done' }],
};

let root: Root;
let connection: Connection;
let socket: Socket;
const originalSocket = globalThis.WebSocket;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, WebSocket: Socket });
  setLanguage('es');
  root = createRoot({ textComponentTypes: ['Text'] });
  const listeners = new Set<(frame: RemoteFrame) => void>();
  connection = new Connection({ host: 'desktop.test', port: 1234 }, { token: 'test-token' }, {
    onEvent: (frame) => { for (const listener of listeners) listener(frame); },
  });
  connection.start();
  socket = Socket.current;
  socket.onopen?.();
  socket.receive({ id: '1', result: { device: { id: 'phone' }, desktop: { name: 'Test', version: '1' } } });
  act(() => root.render(<AgentScreen agentId={agentId} gone={false} status="connected"
    connection={connection} onDropDialog={jest.fn()} listen={(_, listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    }} />));
  expect(socket.sent[1]).toEqual({ id: '2', method: 'subscribe', params: { agentId } });
  socket.receive({ id: '2', result: {} });
});
afterEach(() => {
  act(() => root.unmount());
  connection.close();
  globalThis.WebSocket = originalSocket;
});

const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const texts = () => nodes('Text').map((node) => node.children.join(''));
const status = () => nodes('View').find((node) => node.props.testID === 'chat-status-strip');
const statusText = () => status()?.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''));
const press = (label: string) => {
  const targets = nodes('Pressable').filter((node) => node.props.accessibilityLabel === label ||
    (!node.props.accessibilityLabel && node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length));
  expect(targets).toHaveLength(1);
  act(() => targets[0].props.onPress());
};
const snapshot = (fields: object, epoch = 2) => act(() => socket.receive({
  event: 'snapshot', data: { agentId, epoch, omitted: 0, items: [{ kind: 'user', text: 'Keep this message' }], ...fields },
}));
const patch = (fields: object) => act(() => socket.receive({
  event: 'patch', data: { agentId, epoch: 2, from: 1, items: [], running: false, ...fields },
}));
const openPanel = () => press(strings.openAgentPanel);
const openJob = () => {
  snapshot({ activity: realActivity });
  openPanel();
  expect(socket.sent.map(({ method }) => method)).toEqual(['hello', 'subscribe']);
  press('Tareas · 2');
  press('cargo test');
  expect(socket.sent.slice(2)).toEqual([{ id: '3', method: 'get_job_output', params: { agentId, jobId: 'job-7' } }]);
};

test('a snapshot renders only the desktop lists and running counts', () => {
  snapshot({ activity: realActivity });
  expect(statusText()).toEqual(['1 en curso', '1']);
  expect(status()?.props.accessibilityLabel).toContain('1 subagente en curso');
  // No simulated RDD: without the desktop's review state the strip has no RDD item.
  expect(status()?.props.accessibilityHint).toBeUndefined();
  expect(status()?.props.accessibilityLabel).not.toContain('RDD');
  press('Tareas 0 de 1');
  expect(texts()).toEqual(expect.arrayContaining(['0/1', 'Run tests', 'En curso', 'Check the core crate first']));
  expect(texts()).not.toContain('Simulado');
  openPanel();
  expect(texts()).toEqual(expect.arrayContaining(['Subagentes · 2', 'reviewer', 'reader', '0:04', 'Tareas · 2']));
  expect(texts()).not.toContain('cargo test');
  press('Tareas · 2');
  expect(texts()).toEqual(expect.arrayContaining(['cargo test', 'cargo fmt']));
  expect(texts()).not.toContain('reviewer');
  press('Subagentes · 2');
  press('reviewer');
  expect(texts()).toEqual(expect.arrayContaining(['Modelo', 'example-model', 'Último paso', 'writing']));
  expect(texts()).not.toContain('Salida');
  expect(texts()).not.toContain('ignore me');
  press('Volver');
  expect(texts()).toEqual(expect.arrayContaining(['Subagentes · 2', 'Tareas · 2', 'reviewer', 'reader']));
  expect(texts()).not.toContain('Simulado');
});

test('the activity detail has a visible back control that returns to the list', () => {
  snapshot({ activity: realActivity });
  openPanel();
  press('reviewer');
  const back = nodes('Pressable').filter((node) => node.props.accessibilityLabel === 'Volver');
  expect(back).toHaveLength(1);
  expect(back[0].props.accessibilityRole).toBe('button');
  const style = Object.assign({}, ...[back[0].props.style({ pressed: false })].flat());
  expect(style).toMatchObject({ alignSelf: 'flex-start', minHeight: 44, borderRadius: 999 });
  expect(back[0].queryAll((node) => node.type === 'Path')).toHaveLength(1);
  expect(back[0].queryAll((node) => node.type === 'Text').map((node) => node.children.join(''))).toEqual(['Volver']);
  press('Volver');
  expect(texts()).toEqual(expect.arrayContaining(['Subagentes · 2', 'reviewer', 'reader', 'Tareas · 2']));
  expect(texts()).not.toContain('Último paso');
});

test('an activity-only patch replaces all lists without replacing transcript items', () => {
  snapshot({ activity: realActivity });
  press('Tareas 0 de 1');
  openPanel();
  patch({ activity: { ...newActivity, truncated: true } });
  expect(statusText()).toEqual(['0 en curso', '0', strings.cut]);
  expect(texts()).toEqual(expect.arrayContaining(['Subagentes · 1', 'builder', 'paused', '1/1', 'Build core']));
  expect(texts()).not.toContain('reviewer');
  expect(texts()).not.toContain('Run tests');
  expect(nodes('FlatList')[0].props.data).toEqual([{ kind: 'user', text: 'Keep this message' }]);
  press('Tareas · 1');
  expect(texts()).toEqual(expect.arrayContaining(['Tareas · 1', 'cargo build']));
  expect(texts()).not.toContain('cargo test');
});

test('a transcript-only patch keeps all activity; a different agent or epoch cannot replace it', () => {
  snapshot({ activity: realActivity });
  patch({ items: [{ kind: 'message', text: 'New message' }] });
  patch({ agentId: 'other', activity: newActivity });
  patch({ epoch: 3, activity: newActivity });
  expect(statusText()).toEqual(['1 en curso', '1']);
  expect(nodes('FlatList')[0].props.data[0]).toEqual({ kind: 'message', text: 'New message' });
  press('Tareas 0 de 1');
  openPanel();
  expect(texts()).toEqual(expect.arrayContaining(['Run tests', 'reviewer']));
  press('Tareas · 2');
  expect(texts()).toContain('cargo test');
});

test('an empty view is supported, but a later snapshot without activity removes the old view', () => {
  expect(texts()).not.toContain(notAvailable);
  snapshot({ activity: { subagents: [], jobs: [], todos: [] } });
  openPanel();
  expect(texts()).toEqual(expect.arrayContaining(['Subagentes · 0', 'No hay subagentes.', 'Tareas · 0']));
  press('Tareas · 0');
  expect(texts()).toContain('No hay tareas.');
  press('Subagentes · 0');
  expect(statusText()).toEqual(['0 en curso', '0']);
  snapshot({ activity: realActivity }, 3);
  expect(texts()).toContain('reviewer');
  expect(texts()).toContain('0/1');
  snapshot({}, 4);
  expect(statusText()).toEqual([notAvailable]);
  expect(texts()).not.toContain('reviewer');
  expect(texts()).not.toContain('0/1');
  expect(texts().filter((text) => text === notAvailable)).toHaveLength(2);
  expect(texts()).not.toContain('cargo test');
});

test('opening a job requests the bounded tail and marks truncated output', async () => {
  openJob();
  expect(texts()).toEqual(expect.arrayContaining(['Inicio', 'Cargando salida…']));
  expect(texts()).not.toContain('Directorio de trabajo');
  expect(texts()).not.toContain('/unknown-field');
  expect(texts()).not.toContain('Código de salida');
  await act(async () => socket.receive({ id: '3', result: { output: 'Compiling…\nFinished', truncated: true } }));
  expect(texts()).toEqual(expect.arrayContaining(['Salida', 'Compiling…\nFinished', strings.cut]));
  expect(texts()).not.toContain('Cargando salida…');
});

test.each([
  ['not_found', { error: { code: 'not_found', message: 'No job job-7' } }, 'Esta tarea ya no está disponible.'],
  ['not_ready', { error: { code: 'not_ready', message: 'Busy' } }, 'No se pudo cargar la salida de la tarea.'],
  ['empty output', { result: { output: '' } }, 'Sin salida.'],
  ['over 20 lines', { result: { output: 'line\n'.repeat(21) } }, 'No se pudo cargar la salida de la tarea.'],
  ['over 16 KiB', { result: { output: '😀'.repeat(4097) } }, 'No se pudo cargar la salida de la tarea.'],
])('shows the correct job-output state for %s', async (_, reply, message) => {
  openJob();
  await act(async () => socket.receive({ id: '3', ...reply }));
  expect(texts()).toContain(message);
  expect(texts()).not.toContain('Cargando salida…');
  expect(texts()).not.toContain(strings.cut);
  expect(statusText()).toEqual(['1 en curso', '1']);
});

const openSubagent = () => {
  snapshot({ activity: realActivity });
  openPanel();
  press('reviewer');
  expect(socket.sent.slice(2)).toEqual([{ id: '3', method: 'get_subagent_activity', params: { agentId, subagentId: 's1' } }]);
};

test('opening a subagent reads only its redacted step categories and states', async () => {
  openSubagent();
  await act(async () => socket.receive({ id: '3', result: {
    subagentId: 's1', name: 'secret-tool', output: 'private output',
    tools: [
      { kind: 'read', state: 'done', name: 'read_file', args: 'private/argument.txt' },
      { kind: 'teleport', state: 'running', text: 'internal thought' },
    ],
  } }));
  expect(texts()).toEqual(expect.arrayContaining(['Pasos', 'Lectura · Completado', 'Otro · En ejecución']));
  for (const hidden of ['secret-tool', 'private output', 'read_file', 'private/argument.txt', 'teleport', 'internal thought']) {
    expect(texts().some((text) => text.includes(hidden))).toBe(false);
  }
});

test('subagent steps re-read on a status or last-step patch, not on elapsed time', async () => {
  openSubagent();
  await act(async () => socket.receive({ id: '3', result: { subagentId: 's1', tools: [] } }));
  expect(texts()).toContain('Sin pasos todavía.');
  const subagent = realActivity.subagents[0];
  patch({ activity: { ...realActivity, subagents: [{ ...subagent, elapsedMs: 9000 }, realActivity.subagents[1]] } });
  expect(socket.sent).toHaveLength(3);
  patch({ activity: { ...realActivity, subagents: [{ ...subagent, elapsedMs: 9000, lastStep: 'testing' }] } });
  expect(socket.sent.slice(3)).toEqual([{ id: '4', method: 'get_subagent_activity', params: { agentId, subagentId: 's1' } }]);
  press('Volver');
  patch({ activity: { ...realActivity, subagents: [{ ...subagent, status: 'done' }] } });
  expect(socket.sent).toHaveLength(4);
});

test('an older desktop keeps the subagent row and asks to update for its steps', async () => {
  openSubagent();
  await act(async () => socket.receive({ id: '3', error: { code: 'unknown_method', message: 'Unknown method' } }));
  expect(texts()).toEqual(expect.arrayContaining([
    'reviewer', 'Modelo', 'example-model', 'Último paso', 'writing',
    'Actualiza el escritorio para ver los pasos de este subagente.',
  ]));
  expect(texts()).not.toContain('Unknown method');
});

const task = 'Integrar detalle de acciones bajo demanda';

test('a desktop task label titles the subagent in the list and detail, falling back to its role', () => {
  snapshot({ activity: { ...realActivity, subagents: [
    { ...realActivity.subagents[0], name: 'gentle-ai-worker', label: task },
    { ...realActivity.subagents[1], label: '   ' },
  ] } });
  openPanel();
  expect(texts()).toEqual(expect.arrayContaining([task, 'reader']));
  expect(texts()).not.toContain('gentle-ai-worker');
  press(task);
  expect(socket.sent.slice(2)).toEqual([{ id: '3', method: 'get_subagent_activity', params: { agentId, subagentId: 's1' } }]);
  const headers = nodes('Text').filter((node) => node.props.accessibilityRole === 'header')
    .map((node) => node.children.join(''));
  expect(headers).toContain(task);
  expect(texts()).not.toContain('gentle-ai-worker');
});

test.each([
  ['a number', 7],
  ['null', null],
  ['an object', { text: task }],
])('a frame whose subagent label is %s is ignored and keeps the previous activity', (_, label) => {
  snapshot({ activity: realActivity });
  patch({ activity: { ...realActivity, subagents: [{ ...realActivity.subagents[0], label }] } });
  openPanel();
  expect(texts()).toEqual(expect.arrayContaining(['Subagentes · 2', 'reviewer', 'reader']));
  expect(texts().some((text) => text.includes(task))).toBe(false);
});

const tool = { kind: 'read', state: 'done' };
test.each([
  ['another subagent', { subagentId: 's2', tools: [tool] }],
  ['missing tools', { subagentId: 's1' }],
  ['more than 40 steps', { subagentId: 's1', tools: Array(41).fill(tool) }],
  ['an unknown state', { subagentId: 's1', tools: [tool, { kind: 'read', state: 'paused' }] }],
  ['a non-string kind', { subagentId: 's1', tools: [tool, { kind: 7, state: 'done' }] }],
  ['a non-object step', { subagentId: 's1', tools: [tool, 'read'] }],
  ['a false truncated', { subagentId: 's1', tools: [tool], truncated: false }],
  ['a non-object result', ['read']],
])('a malformed step answer (%s) renders no steps', async (_, result) => {
  openSubagent();
  await act(async () => socket.receive({ id: '3', result }));
  expect(texts()).toContain('No se pudieron cargar los pasos.');
  expect(texts()).not.toContain('Lectura · Completado');
  expect(texts()).not.toContain('Cargando pasos…');
});

test('a new conversation epoch drops the subagent steps already shown and reads them again', async () => {
  openSubagent();
  await act(async () => socket.receive({ id: '3', result: { subagentId: 's1', tools: [tool] } }));
  expect(texts()).toContain('Lectura · Completado');
  // Same connection, subagent id, status and last step: only the conversation changed.
  snapshot({ activity: realActivity }, 3);
  expect(texts()).not.toContain('Lectura · Completado');
  press('reviewer');
  expect(socket.sent.slice(3)).toEqual([{ id: '4', method: 'get_subagent_activity', params: { agentId, subagentId: 's1' } }]);
  expect(texts()).toContain('Cargando pasos…');
  await act(async () => socket.receive({ id: '4', result: { subagentId: 's1', tools: [{ kind: 'edit', state: 'running' }] } }));
  expect(texts()).toContain('Edición · En ejecución');
});

test('a step answer requested in an earlier conversation epoch never shows in the new one', async () => {
  openSubagent();
  snapshot({ activity: realActivity }, 3);
  await act(async () => socket.receive({ id: '3', result: { subagentId: 's1', tools: [tool] } }));
  expect(texts()).not.toContain('Lectura · Completado');
  press('reviewer');
  expect(socket.sent.slice(3)).toEqual([{ id: '4', method: 'get_subagent_activity', params: { agentId, subagentId: 's1' } }]);
  expect(texts()).toContain('Cargando pasos…');
  expect(texts()).not.toContain('Lectura · Completado');
});
