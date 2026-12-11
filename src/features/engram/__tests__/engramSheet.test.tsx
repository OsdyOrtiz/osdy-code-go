import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection } from '../../../connection';
import type { Memory } from '../../../protocol';
import { setLanguage } from '../../../strings';
import { alpha } from '../../../ui/palette';
import { colors } from '../../../ui/theme';
import { EngramSheet } from '..';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    StyleSheet, Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput',
    View: 'View', Linking: { openURL: jest.fn() }, useWindowDimensions: () => ({ width: 392, height: 800 }),
  };
});
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView' }));
// The Markdown renderer imports image support, but these tests do not access native files.
jest.mock('expo-file-system', () => ({}));

const agentId = 'a3';
const generation = 4;
const request = jest.fn();
const connection = { generation, request } as unknown as Connection;

const row = (id: number, title: string, fields: Partial<Memory> = {}): Memory => ({
  id, type: 'decision', title, project: 'osdy', scope: 'project', revisionCount: 0,
  createdAt: '2026-01-01 10:00:00', updatedAt: '2026-01-02 10:05:00', ...fields,
});
const decision = row(7, 'Use GPUI', { topicKey: 'arch/ui', revisionCount: 2 });
const bug = row(8, 'Fix N+1', { type: 'bugfix', project: 'other' });

type Handler = (params: Record<string, unknown>) => unknown;
let handlers: Record<string, Handler>;
let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  jest.clearAllMocks();
  handlers = {
    engram_memories: () => ({ project: 'osdy', items: [decision], more: true }),
    engram_memory: ({ id }) => ({ ...decision, id, content: '**What**: Chose GPUI.\n**Why**: `fast` rendering' }),
  };
  request.mockImplementation(async (method: string, params: Record<string, unknown>) => {
    const result = handlers[method]?.(params);
    if (result instanceof Error) throw result;
    return result;
  });
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
});

const onClose = jest.fn();
const open = () => act(async () => {
  root.render(<EngramSheet agentId={agentId} connection={connection} generation={generation} onClose={onClose} />);
});
const all = (match: (node: Root['container']) => boolean) => root.container.queryAll(match);
const texts = () => all((node) => node.type === 'Text').map((node) => node.children.join(''));
const labelOf = (node: Root['container']) => node.props.accessibilityLabel ??
  node.queryAll((child) => child.type === 'Text').map((child) => child.children.join('')).join('');
const control = (label: string) => {
  const targets = all((node) => node.type === 'Pressable' && labelOf(node) === label);
  expect(targets).toHaveLength(1);
  return targets[0];
};
const press = (label: string) => act(async () => { control(label).props.onPress(); });
const input = () => all((node) => node.type === 'TextInput')[0];
const search = async (text: string) => {
  act(() => input().props.onChangeText(text));
  await act(async () => input().props.onSubmitEditing());
};
const calls = (method: string) => request.mock.calls.filter(([name]) => name === method).map(([, params]) => params);
const flat = (style: unknown) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
};

test('opening lists the newest 60 of the agent\'s project: type chip, title and update time', async () => {
  await open();
  expect(calls('engram_memories')).toEqual([{ agentId, scope: 'project', limit: 60 }]);
  expect(request.mock.calls[0][2]).toEqual({ generation });
  expect(texts()).toEqual(expect.arrayContaining(['Memoria', 'Engram · osdy', 'decision', 'Use GPUI', '2026-01-02 10:05']));
  // The project shows only with every project's memories.
  expect(texts()).not.toContain('2026-01-02 10:05 · osdy');
  expect(control('Este proyecto').props.accessibilityState).toEqual({ checked: true });
  for (const label of ['Este proyecto', 'Todos los proyectos', 'Recargar', 'Sincronizar', 'Abrir recuerdo: Use GPUI',
    'Cargar recuerdos anteriores']) {
    expect(flat(control(label).props.style({ pressed: false })).minHeight).toBeGreaterThanOrEqual(44);
  }
});

test('load more asks again for 60 more; without more the button is gone', async () => {
  await open();
  handlers.engram_memories = () => ({ project: 'osdy', items: [decision, bug] });
  await press('Cargar recuerdos anteriores');
  expect(calls('engram_memories').at(-1)).toEqual({ agentId, scope: 'project', limit: 120 });
  expect(texts()).toContain('Fix N+1');
  expect(all((node) => node.type === 'Pressable' && labelOf(node) === 'Cargar recuerdos anteriores')).toEqual([]);
  // Reload goes back to the first page.
  await press('Recargar');
  expect(calls('engram_memories').at(-1)).toEqual({ agentId, scope: 'project', limit: 60 });
});

test('all projects shows each row\'s project; a search submitted with enter asks for matches without load more', async () => {
  await open();
  handlers.engram_memories = () => ({ project: 'osdy', items: [decision, bug] });
  await press('Todos los proyectos');
  expect(calls('engram_memories').at(-1)).toEqual({ agentId, scope: 'all', limit: 60 });
  expect(texts()).toEqual(expect.arrayContaining(['Engram · todos los proyectos', '2026-01-02 10:05 · osdy',
    '2026-01-02 10:05 · other', 'bugfix']));
  await search('  auth ');
  expect(calls('engram_memories').at(-1)).toEqual({ agentId, scope: 'all', query: 'auth' });
  expect(all((node) => node.type === 'Pressable' && labelOf(node) === 'Cargar recuerdos anteriores')).toEqual([]);
});

test('kind chips take the desktop\'s colors from the theme', async () => {
  handlers.engram_memories = () => ({ project: 'osdy', items: [decision, bug, row(9, 'Other', { type: 'misc' })] });
  await open();
  const chip = (label: string) => flat(all((node) => node.type === 'Text' && node.children.join('') === label)[0].props.style);
  expect(chip('decision').color).toBe(colors.accent);
  expect(chip('bugfix').color).toBe(colors.danger);
  expect(chip('misc').color).toBe(colors.magenta);
});

test('empty states: a folder Engram does not know, and a search without matches', async () => {
  handlers.engram_memories = () => ({ project: null, items: [] });
  await open();
  expect(texts()).toEqual(expect.arrayContaining(['Engram', 'Aún no hay recuerdos de este proyecto. el Gentleman guarda aquí ' +
    'decisiones, errores y hallazgos mientras trabajas.']));
  await search('nada');
  expect(texts()).toContain('No hay recuerdos que coincidan.');
});

test('Engram unreachable shows the desktop message with retry; an old desktop asks to update it', async () => {
  handlers.engram_memories = () => new RemoteError('not_ready', 'Engram is not running.');
  await open();
  expect(texts()).toContain('Engram is not running.');
  handlers.engram_memories = () => ({ project: 'osdy', items: [decision] });
  await press('Reintentar');
  expect(texts()).not.toContain('Engram is not running.');
  expect(texts()).toContain('Use GPUI');

  handlers.engram_memories = () => new RemoteError('unknown_method');
  await press('Recargar');
  expect(texts()).toContain('Actualiza Osdy Code Desktop para ver las memorias de Engram.');
  expect(all((node) => node.type === 'Pressable' && labelOf(node) === 'Sincronizar')).toEqual([]);
});

test('an answer for an older listing is dropped', async () => {
  const slow = deferred<unknown>();
  handlers.engram_memories = () => slow.promise;
  await open();
  handlers.engram_memories = () => ({ project: 'osdy', items: [bug] });
  await press('Todos los proyectos');
  await act(async () => slow.resolve({ project: 'osdy', items: [decision] }));
  expect(texts()).toContain('Fix N+1');
  expect(texts()).not.toContain('Use GPUI');
});

test('the detail shows id, type, scope, topic key, revisions and the content in its sections', async () => {
  await open();
  await press('Abrir recuerdo: Use GPUI');
  expect(calls('engram_memory')).toEqual([{ agentId, id: 7 }]);
  expect(texts()).toEqual(expect.arrayContaining(['Use GPUI', '#7', 'decision', 'project', 'arch/ui', '2 revisiones',
    'Qué', 'Chose GPUI.', 'Por qué', 'fast']));
  expect(texts()).not.toContain('Dónde');
  await press('Volver a los recuerdos');
  expect(texts()).toContain('Cargar recuerdos anteriores');
});

test('freeform content renders as Markdown; a cut content says so; a gone memory shows the message', async () => {
  handlers.engram_memory = () => ({ ...decision, revisionCount: 1, content: '## Goal\nShip it', truncated: true });
  await open();
  await press('Abrir recuerdo: Use GPUI');
  expect(texts()).toEqual(expect.arrayContaining(['Goal', 'Ship it', '1 revisión', 'Contenido recortado por el escritorio.']));
  await press('Volver a los recuerdos');
  handlers.engram_memory = () => new RemoteError('not_found', 'No memory 7');
  await press('Abrir recuerdo: Use GPUI');
  expect(texts()).toContain('No memory 7');
});

test('Sync runs at once, is busy, and shows the strip in success colors; dismiss hides it', async () => {
  await open();
  const done = deferred<unknown>();
  handlers.engram_sync = () => done.promise;
  await press('Sincronizar');
  expect(calls('engram_sync')).toEqual([{ agentId }]);
  expect(control('Sincronizando…').props.disabled).toBe(true);
  await act(async () => done.resolve({ ok: true, message: 'Exported 3 memories to .engram/' }));
  expect(texts()).toContain('Exported 3 memories to .engram/');
  const strip = all((node) => node.props.testID === 'engram-sync-strip')[0];
  expect(flat(strip.props.style).backgroundColor).toBe(alpha(colors.ok, 0.08));
  await press('Cerrar aviso');
  expect(texts()).not.toContain('Exported 3 memories to .engram/');
});

test('a failed sync shows its message in error colors, a request error the desktop message', async () => {
  await open();
  handlers.engram_sync = () => ({ ok: false, message: 'Engram is not installed.' });
  await press('Sincronizar');
  expect(texts()).toContain('Engram is not installed.');
  expect(flat(all((node) => node.props.testID === 'engram-sync-strip')[0].props.style).backgroundColor)
    .toBe(alpha(colors.danger, 0.08));
  handlers.engram_sync = () => new RemoteError('not_ready', 'The desktop did not answer in time.');
  await press('Sincronizar');
  expect(texts()).toContain('The desktop did not answer in time.');
});

test('the ignored warning offers Stop ignoring, busy while it runs, then its result line', async () => {
  await open();
  const warning = 'git ignora .engram/ (.gitignore:1 (.*)), así que este sync no se compartirá por el repositorio.';
  handlers.engram_sync = () => ({ ok: true, message: 'Exported 3', ignored: warning });
  await press('Sincronizar');
  expect(texts()).toContain(warning);
  const done = deferred<unknown>();
  handlers.engram_unignore = () => done.promise;
  await press('Dejar de ignorar');
  expect(calls('engram_unignore')).toEqual([{ agentId }]);
  expect(control('Dejando de ignorar…').props.disabled).toBe(true);
  await act(async () => done.resolve({ ok: true, message: 'Se agregó !.engram/ al .gitignore.' }));
  expect(texts()).toEqual(expect.arrayContaining(['Exported 3', 'Se agregó !.engram/ al .gitignore.']));
  expect(texts()).not.toContain(warning);
});

test('English copy', async () => {
  setLanguage('en');
  handlers.engram_memories = () => ({ project: 'osdy', items: [] });
  await open();
  expect(texts()).toEqual(expect.arrayContaining(['Memory', 'Engram · osdy',
    'Nothing remembered for this project yet. el Gentleman saves decisions, bugs and discoveries here as you work.']));
  for (const label of ['This project', 'All projects', 'Reload', 'Sync']) expect(control(label)).toBeTruthy();
});
