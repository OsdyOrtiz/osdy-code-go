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
const realGit = {
  branch: 'main',
  changes: [
    { path: 'src/main.rs', status: 'modified', added: 3, removed: 1 },
    { path: 'logo.png', status: 'added' },
    { path: 'notes.md', status: 'untracked', added: 12, removed: 0 },
    { path: 'old.txt', status: 'deleted', added: 0, removed: 4 },
    { path: 'new/name.ts', status: 'renamed', added: 1, removed: 1 },
  ],
  futureField: 'ignore me',
};
const newGit = { branch: 'feat/x', changes: [{ path: 'README.md', status: 'modified', added: 2, removed: 0 }], truncated: true };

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
  setLanguage('es');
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
const emptyActivity = { subagents: [], jobs: [], todos: [] };
const snapshot = (fields: object, epoch = 2) => act(() => socket.receive({
  event: 'snapshot', data: {
    agentId, epoch, omitted: 0, items: [{ kind: 'user', text: 'Keep this message' }], activity: emptyActivity, ...fields,
  },
}));
const patch = (fields: object) => act(() => socket.receive({
  event: 'patch', data: { agentId, epoch: 2, from: 1, items: [], running: false, ...fields },
}));
const reply = (id: string, body: object) => act(async () => socket.receive({ id, ...body }));
const openTab = (tab: 'Git' | 'Carpetas') => {
  press(strings.openAgentPanel);
  press(tab);
};
const branchPill = () => nodes('View').find((node) => node.props.testID === 'branch-pill');
const changeRows = () => nodes('View').filter((node) => node.props.testID === 'git-change')
  .map((node) => node.queryAll((child) => child.type === 'Text').map((child) => child.children.join('')));
const sentAfterSubscribe = () => socket.sent.slice(2);

test('a snapshot with git shows the real branch, changes with status letters and the change count', () => {
  snapshot({ git: realGit });
  expect(statusText()).toEqual(['0 en curso', '±', '5', '0']);
  expect(status()?.props.accessibilityLabel).toContain('5 cambios en Git');
  openTab('Git');
  expect(texts()).toContain(`${strings.gitChanges} · 5`);
  expect(changeRows()).toEqual([
    ['M', 'src/main.rs', '+3', '−1'],
    ['A', 'logo.png'],
    ['?', 'notes.md', '+12', '−0'],
    ['D', 'old.txt', '+0', '−4'],
    ['R', 'new/name.ts', '+1', '−1'],
  ]);
  expect(texts()).not.toContain('ignore me');
  expect(texts()).not.toContain(strings.cut);
  expect(branchPill()?.props.accessibilityLabel).toBe('Rama: main');
  expect(branchPill()?.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''))).toEqual(['main']);
  expect(texts()).not.toContain('Simulado');
});

test('a patch with git replaces it; a patch without git keeps it', () => {
  snapshot({ git: realGit });
  openTab('Git');
  patch({ items: [{ kind: 'message', text: 'New message' }] });
  expect(changeRows()).toHaveLength(5);
  expect(statusText()).toEqual(['0 en curso', '±', '5', '0']);
  patch({ from: 2, git: newGit });
  expect(changeRows()).toEqual([['M', 'README.md', '+2', '−0']]);
  expect(texts()).toContain(strings.cut);
  expect(statusText()).toEqual(['0 en curso', '±', '1+', '0']);
  expect(branchPill()?.props.accessibilityLabel).toBe('Rama: feat/x');
  patch({ from: 2, agentId: 'other', git: realGit });
  patch({ from: 2, epoch: 3, git: realGit });
  expect(changeRows()).toHaveLength(1);
  expect(nodes('FlatList')[0].props.data[0]).toEqual({ kind: 'message', text: 'New message' });
});

test('a null branch outside a repository shows the no-branch state and no changes', () => {
  snapshot({ git: realGit });
  openTab('Git');
  patch({ git: { branch: null, changes: [] } });
  expect(branchPill()?.props.accessibilityLabel).toBe('Sin rama');
  expect(texts()).toEqual(expect.arrayContaining(['Sin rama', `${strings.gitChanges} · 0`, 'Sin cambios.']));
  expect(statusText()).toEqual(['0 en curso', '±', '0', '0']);
});

test('a desktop without git support shows an honest unavailable state and no fake data', () => {
  snapshot({});
  expect(statusText()).toEqual(['0 en curso', '0']);
  expect(status()?.props.accessibilityLabel).toContain('Git no disponible en este escritorio.');
  openTab('Git');
  expect(texts().filter((text) => text === 'Git no disponible en este escritorio.')).toHaveLength(2);
  expect(changeRows()).toEqual([]);
  expect(texts()).not.toContain('Simulado');
  expect(texts()).not.toContain('feat/desktop-parity-ui');
  snapshot({ git: realGit }, 3);
  snapshot({}, 4);
  expect(changeRows()).toEqual([]);
  expect(statusText()).toEqual(['0 en curso', '0']);
});

test.each([
  ['es', 'Rama: main', 'Sin rama', 'Git no disponible en este escritorio.'],
  ['en', 'Branch: main', 'No branch', 'Git is not available on this desktop.'],
] as const)('the %s branch pill localizes its states', (lang, named, none, unavailable) => {
  setLanguage(lang);
  snapshot({ git: realGit });
  press(strings.openAgentPanel);
  expect(branchPill()?.props.accessibilityLabel).toBe(named);
  patch({ git: { branch: null, changes: [] } });
  expect(branchPill()?.props.accessibilityLabel).toBe(none);
  snapshot({}, 3);
  expect(branchPill()?.props.accessibilityLabel).toBe(unavailable);
});

test('Carpetas lists the root on open and expands a folder with the joined path', async () => {
  snapshot({ git: realGit });
  openTab('Carpetas');
  expect(sentAfterSubscribe()).toEqual([{ id: '3', method: 'list_dir', params: { agentId, path: '' } }]);
  expect(texts()).toContain('Cargando carpeta…');
  await reply('3', { result: { entries: [
    { name: 'crates', kind: 'dir' }, { name: 'docs', kind: 'dir' }, { name: 'Cargo.toml', kind: 'file' },
  ] } });
  expect(texts()).not.toContain('Cargando carpeta…');
  const order = texts();
  expect(order.indexOf('crates')).toBeLessThan(order.indexOf('docs'));
  expect(order.indexOf('docs')).toBeLessThan(order.indexOf('Cargo.toml'));
  expect(sentAfterSubscribe()).toHaveLength(1);

  press('crates');
  expect(sentAfterSubscribe()[1]).toEqual({ id: '4', method: 'list_dir', params: { agentId, path: 'crates' } });
  await reply('4', { result: { entries: [{ name: 'core', kind: 'dir' }, { name: 'lib.rs', kind: 'file' }], truncated: true } });
  expect(texts()).toEqual(expect.arrayContaining(['core', 'lib.rs', strings.cut]));
  press('core');
  expect(sentAfterSubscribe()[2]).toEqual({ id: '5', method: 'list_dir', params: { agentId, path: 'crates/core' } });

  // Collapsing hides the children; expanding again reuses the listing.
  press('crates');
  expect(texts()).not.toContain('lib.rs');
  press('crates');
  expect(texts()).toContain('lib.rs');
  expect(sentAfterSubscribe()).toHaveLength(3);
});

test.each([
  ['not_found', { error: { code: 'not_found', message: 'gone' } }, 'Esta carpeta ya no existe.'],
  ['not_ready', { error: { code: 'not_ready', message: 'too large' } }, 'Carpeta demasiado grande para mostrarla.'],
  ['bad_request', { error: { code: 'bad_request', message: 'bad path' } }, 'No se pudo cargar la carpeta.'],
  ['a malformed reply', { result: { entries: [{ name: 'x', kind: 'link' }] } }, 'No se pudo cargar la carpeta.'],
  ['an old desktop', { error: { code: 'unknown_method', message: 'list_dir' } }, 'Carpetas no disponibles en este escritorio.'],
])('Carpetas shows the %s state', async (_, body, message) => {
  snapshot({ git: realGit });
  openTab('Carpetas');
  await reply('3', body);
  expect(texts()).toContain(message);
  expect(texts()).not.toContain('Cargando carpeta…');
  expect(texts()).not.toContain('src');
});

test('a folder error stays on that folder; the rest of the tree keeps working', async () => {
  snapshot({ git: realGit });
  openTab('Carpetas');
  await reply('3', { result: { entries: [{ name: 'gone', kind: 'dir' }, { name: 'empty', kind: 'dir' }] } });
  press('gone');
  await reply('4', { error: { code: 'not_found', message: 'gone' } });
  expect(texts()).toEqual(expect.arrayContaining(['gone', 'empty', 'Esta carpeta ya no existe.']));
  press('empty');
  await reply('5', { result: { entries: [] } });
  expect(texts()).toContain('Carpeta vacía.');
});

test('a nested file opens a two-axis read-only preview, then returns to the open tree', async () => {
  snapshot({});
  openTab('Carpetas');
  await reply('3', { result: { entries: [{ name: 'docs', kind: 'dir' }] } });
  press('docs');
  await reply('4', { result: { entries: [{ name: 'notes.txt', kind: 'file' }] } });
  press('notes.txt');
  expect(sentAfterSubscribe()[2]).toEqual({ id: '5', method: 'read_file', params: { agentId, path: 'docs/notes.txt' } });
  const [viewer] = nodes('Modal').filter((node) => node.props.visible);
  const previewTexts = () => nodes('Modal').find((node) => node.props.visible)
    ?.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''));
  expect(previewTexts()).toEqual(expect.arrayContaining(['docs/notes.txt', 'Cargando archivo…']));
  await reply('5', { result: { kind: 'text', text: 'hello\n  again\n', size: 14 } });
  expect(previewTexts()).toContain('hello\n  again\n');
  expect(previewTexts()).not.toContain('Cargando archivo…');
  const [loaded] = nodes('Modal').filter((node) => node.props.visible);
  const scrolls = loaded.queryAll((node) => node.type === 'ScrollView');
  expect(scrolls.map(({ props }) => !!props.horizontal).sort()).toEqual([false, true]);
  expect(loaded.queryAll((node) => node.type === 'TextInput')).toHaveLength(0);
  act(() => viewer.props.onRequestClose());
  expect(previewTexts()).toBeUndefined();
  expect(texts()).toContain('notes.txt');
  expect(sentAfterSubscribe()).toHaveLength(3);
});

test.each([
  ['a truncated file', { result: { kind: 'text', text: 'prefix', size: 200_000, truncated: true } },
    'Vista previa recortada. Solo se muestra el comienzo del archivo.', 'prefix'],
  ['a binary file', { result: { kind: 'binary', size: 3261 } },
    'Este archivo es binario y no se puede mostrar como texto.', undefined],
  ['a missing file', { error: { code: 'not_found', message: 'gone' } },
    'Este archivo ya no está disponible.', undefined],
  ['an old desktop', { error: { code: 'unknown_method', message: 'read_file' } },
    'Actualiza Osdy Code Desktop para leer archivos.', undefined],
  ['an unreadable file', { error: { code: 'not_ready', message: 'cannot read' } },
    'No se pudo leer el archivo.', undefined],
])('the file viewer handles %s', async (_, body, message, content) => {
  snapshot({});
  openTab('Carpetas');
  await reply('3', { result: { entries: [{ name: 'notes.txt', kind: 'file' }] } });
  press('notes.txt');
  expect(sentAfterSubscribe()[1]).toEqual({ id: '4', method: 'read_file', params: { agentId, path: 'notes.txt' } });
  await reply('4', body);
  const [viewer] = nodes('Modal').filter((node) => node.props.visible);
  const copy = viewer.queryAll((node) => node.type === 'Text').map((node) => node.children.join(''));
  expect(copy).toContain(message);
  expect(copy).not.toContain('Cargando archivo…');
  const scrolls = viewer.queryAll((node) => node.type === 'ScrollView');
  if (content) expect(copy).toContain(content);
  else expect(scrolls).toHaveLength(0);
  press('Cerrar archivo');
  expect(nodes('Modal').filter((node) => node.props.visible)).toHaveLength(0);
  expect(texts()).toContain('notes.txt');
  expect(sentAfterSubscribe()).toHaveLength(2);
});
