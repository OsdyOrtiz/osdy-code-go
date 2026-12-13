import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError } from '../../../connection';
import type { Activity } from '../../../protocol';
import { setLanguage, strings } from '../../../strings';
import { ActivityPanel } from '..';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    StyleSheet, Platform: { OS: 'android' }, View: 'View', Text: 'Text',
    Pressable: 'Pressable', ScrollView: 'ScrollView', Modal: 'Modal',
  };
});
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'View', SafeAreaView: 'View' }));
jest.mock('../../../ui/Spinner', () => ({ Spinner: 'mock-spinner' }));

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
});

const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const labels = () => nodes('Text').map((node) => node.children.join(''));
const press = (label: string) => {
  const button = nodes('Pressable').find((node) =>
    node.props.accessibilityLabel === label || node.children.some((child) =>
      typeof child !== 'string' && child.type === 'Text' && child.children.join('') === label));
  expect(button).toBeDefined();
  act(() => button!.props.onPress());
};
const activity: Activity = {
  subagents: [
    { id: 'review', name: 'reviewer', status: 'running', elapsedMs: 62000, model: 'Example', lastStep: 'Read file' },
    { id: 'verify', name: 'verifier', status: 'done' },
  ],
  jobs: [
    { id: 'test', label: 'test command', status: 'running', startedAt: 1730000000000 },
  ],
  todos: [],
};
const loadJobOutput = jest.fn().mockResolvedValue({ output: 'output tail' });
// Pending by default, so detail views that don't check steps never update outside act.
const loadSubagentActivity = jest.fn();
beforeEach(() => {
  loadSubagentActivity.mockReset();
  loadSubagentActivity.mockReturnValue(new Promise(() => {}));
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}
const steps = { subagentId: 'review', tools: [
  { kind: 'read', state: 'done' }, { kind: 'command', state: 'error' }, { kind: 'other', state: 'running' },
] } as const;
const renderWith = (next: Activity, load = loadSubagentActivity) => act(() => root.render(
  <ActivityPanel activity={next} loadJobOutput={loadJobOutput} loadSubagentActivity={load} />));
const withReviewer = (fields: Partial<Activity['subagents'][number]>): Activity =>
  ({ ...activity, subagents: [{ ...activity.subagents[0], ...fields }, activity.subagents[1]] });
const tabs = () => nodes('Pressable').filter((node) => node.props.accessibilityRole === 'tab');
const selectedTabs = () => tabs().filter((node) => node.props.accessibilityState?.selected)
  .map((node) => node.props.accessibilityLabel);

test('updates real reported subagent status and elapsed time in the subagents tab', () => {
  act(() => root.render(<ActivityPanel activity={activity} loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} />));
  expect(labels()).toEqual(expect.arrayContaining([
    'Subagentes · 2', 'reviewer', 'verifier', '1:02', 'En ejecución', 'Completado', '✓',
  ]));
  expect(labels()).not.toContain('test command');
  expect(labels()).not.toContain('Simulado');
  expect(labels()).not.toContain('0:00');
  expect(nodes('mock-spinner')).toHaveLength(1);
  const updated = { ...activity, subagents: [{ ...activity.subagents[0], status: 'done', elapsedMs: 68000 }] };
  act(() => root.render(<ActivityPanel activity={updated} loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} />));
  expect(labels()).toContain('1:08');
  expect(nodes('mock-spinner')).toHaveLength(0);
  // The job is still running, so its tab still shows its spinner.
  press('Tareas · 1');
  expect(nodes('mock-spinner')).toHaveLength(1);
});

test('nests subagents and jobs in two accessible, themed tabs with counts, one list at a time', () => {
  act(() => root.render(<ActivityPanel activity={activity} loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} />));
  const lists = nodes('View').filter((node) => node.props.accessibilityRole === 'tablist');
  expect(lists).toHaveLength(1);
  expect(lists[0].queryAll((node) => node.props.accessibilityRole === 'tab')).toHaveLength(2);
  expect(tabs().map((node) => node.props.accessibilityLabel)).toEqual(['Subagentes · 2', 'Tareas · 1']);
  expect(selectedTabs()).toEqual(['Subagentes · 2']);
  for (const tab of tabs()) {
    const style = Object.assign({}, ...[tab.props.style({ pressed: false })].flat().filter(Boolean));
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(style.minWidth).toBeGreaterThanOrEqual(44);
    expect(style.borderColor).toMatch(/^#[\da-f]{6,8}$|^rgba?\(/i);
  }
  expect(nodes('Text').filter((node) => node.props.accessibilityRole === 'header')).toHaveLength(0);
  expect(labels()).toContain('reviewer');
  expect(labels()).not.toContain('test command');
  press('Tareas · 1');
  expect(selectedTabs()).toEqual(['Tareas · 1']);
  expect(labels()).toContain('test command');
  expect(labels()).not.toContain('reviewer');
  press('Subagentes · 2');
  expect(labels()).toContain('reviewer');
  expect(loadJobOutput).not.toHaveBeenCalled();
});

test('starts on jobs when only jobs exist, and keeps the chosen tab as activity changes', () => {
  act(() => root.render(<ActivityPanel activity={undefined} loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} />));
  expect(tabs()).toHaveLength(0);
  const jobsOnly = { ...activity, subagents: [] };
  act(() => root.render(<ActivityPanel activity={jobsOnly} loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} />));
  expect(selectedTabs()).toEqual(['Tareas · 1']);
  expect(labels()).toContain('test command');
  act(() => root.render(<ActivityPanel activity={activity} loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} />));
  expect(selectedTabs()).toEqual(['Tareas · 1']);
  expect(labels()).not.toContain('reviewer');
  act(() => root.render(<ActivityPanel activity={{ ...activity, jobs: [], subagents: [] }} loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} />));
  expect(selectedTabs()).toEqual(['Tareas · 0']);
  act(() => root.unmount());
  root = createRoot({ textComponentTypes: ['Text'] });
  act(() => root.render(<ActivityPanel activity={{ ...activity, jobs: [], subagents: [] }} loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} />));
  expect(selectedTabs()).toEqual(['Subagentes · 0']);
});

test('opens subagent detail without missing metadata or an invented output feed, then returns to its list', () => {
  act(() => root.render(<ActivityPanel activity={activity} loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} />));
  press('reviewer');
  expect(labels()).toEqual(expect.arrayContaining(['reviewer', 'Modelo', 'Example', 'Último paso', 'Read file']));
  expect(labels()).not.toContain('Salida');
  press('Volver');
  press('verifier');
  expect(labels()).not.toContain('Modelo');
  expect(labels()).not.toContain('Último paso');
  expect(labels()).not.toContain('0:00');
  press('Volver');
  expect(labels()).toContain('Subagentes · 2');
  expect(labels()).toContain('Tareas · 1');
  expect(loadJobOutput).not.toHaveBeenCalled();
});

test('updates open job detail with reported timestamps and exit code without refetching on a patch', async () => {
  loadJobOutput.mockClear();
  act(() => root.render(<ActivityPanel activity={activity} loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} />));
  press('Tareas · 1');
  expect(labels()).toEqual(expect.arrayContaining(['test command', 'Tareas · 1']));
  await act(async () => press('test command'));
  expect(tabs()).toHaveLength(0);
  expect(labels()).toEqual(expect.arrayContaining(['Inicio', 'Salida', 'output tail']));
  expect(labels()).not.toContain('Fin');
  expect(labels()).not.toContain('Código de salida');
  expect(labels()).not.toContain('Directorio de trabajo');

  const updated: Activity = { ...activity,
    jobs: [{ ...activity.jobs[0], status: 'exited', endedAt: 1730000010000, exitCode: 1 }] };
  act(() => root.render(<ActivityPanel activity={updated} loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} />));
  expect(labels()).toEqual(expect.arrayContaining(['Fin', 'Código de salida', '1', 'Falló', '✕', 'output tail']));
  expect(loadJobOutput.mock.calls).toEqual([['test']]);
  expect(Object.assign({}, ...nodes('Text').find((node) => node.children.join('') === '✕')?.props.style).backgroundColor)
    .toMatch(/^#[\da-f]{6}$/i);
  press('Volver');
  expect(selectedTabs()).toEqual(['Tareas · 1']);
  expect(labels()).toContain('test command');
  expect(labels()).not.toContain('Código de salida');
});

test('distinguishes a supported empty view from an older desktop', () => {
  act(() => root.render(<ActivityPanel activity={{ ...activity, jobs: [] }} loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} />));
  press('Tareas · 0');
  expect(labels()).toEqual(expect.arrayContaining(['Tareas · 0', 'No hay tareas.']));
  act(() => root.render(<ActivityPanel activity={null} loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} />));
  expect(labels()).toContain('Actividad no disponible en este escritorio.');
  expect(labels()).not.toContain('No hay tareas.');
});

test('iOS camera permission explains desktop QR pairing in Spanish by default', () => {
  const { expo } = jest.requireActual('../../../../app.json');
  const [, options] = expo.plugins.find((plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-camera');
  expect(options.cameraPermission).toBe('Permite que $(PRODUCT_NAME) use la cámara para escanear un código QR y vincularse con el escritorio.');
});

test('uses the app language for English headings and status', () => {
  setLanguage('en');
  act(() => root.render(<ActivityPanel activity={activity} loadJobOutput={loadJobOutput} loadSubagentActivity={loadSubagentActivity} />));
  expect(labels()).toEqual(expect.arrayContaining(['Subagents · 2', 'Jobs · 1', 'Running', 'Done']));
  expect(tabs().map((node) => node.props.accessibilityLabel)).toEqual(['Subagents · 2', 'Jobs · 1']);
  press('Jobs · 1');
  expect(labels()).toContain('test command');
  expect(labels()).not.toContain('Simulated');
});

test('reads an opened subagent\'s redacted steps once and shows them as a localized compact list', async () => {
  loadJobOutput.mockClear();
  const read = deferred<unknown>();
  loadSubagentActivity.mockReturnValueOnce(read.promise);
  renderWith(activity);
  expect(loadSubagentActivity).not.toHaveBeenCalled();
  press('reviewer');
  expect(loadSubagentActivity.mock.calls).toEqual([['review']]);
  expect(labels()).toEqual(expect.arrayContaining(['reviewer', 'Modelo', 'Example', 'Cargando pasos…']));
  await act(async () => read.resolve({ ...steps, truncated: true }));
  expect(labels()).toEqual(expect.arrayContaining([
    'Pasos', strings.cut, 'Lectura · Completado', 'Comando · Falló', 'Otro · En ejecución',
  ]));
  expect(labels()).not.toContain('Cargando pasos…');
  expect(loadSubagentActivity).toHaveBeenCalledTimes(1);
  expect(loadJobOutput).not.toHaveBeenCalled();
});

test('shows English step labels and an empty step list', async () => {
  setLanguage('en');
  loadSubagentActivity.mockResolvedValueOnce(steps).mockResolvedValueOnce({ subagentId: 'verify', tools: [] });
  renderWith(activity);
  await act(async () => press('reviewer'));
  expect(labels()).toEqual(expect.arrayContaining(['Steps', 'Read · Done', 'Command · Failed', 'Other · Running']));
  press('Back');
  await act(async () => press('verifier'));
  expect(labels()).toContain('No steps yet.');
  expect(labels()).not.toContain('Read · Done');
});

test('re-reads only when the opened subagent\'s status or last step changes, never on elapsed ticks', async () => {
  loadSubagentActivity.mockResolvedValue(steps);
  renderWith(activity);
  await act(async () => press('reviewer'));
  await act(async () => renderWith(withReviewer({ elapsedMs: 63000 })));
  await act(async () => renderWith(withReviewer({ elapsedMs: 64000, model: 'Other' })));
  // The other subagent's changes don't concern the opened one.
  await act(async () => renderWith({ ...activity, subagents: [activity.subagents[0], { ...activity.subagents[1], status: 'failed' }] }));
  expect(loadSubagentActivity).toHaveBeenCalledTimes(1);
  await act(async () => renderWith(withReviewer({ lastStep: 'Edit file' })));
  expect(loadSubagentActivity).toHaveBeenCalledTimes(2);
  await act(async () => renderWith(withReviewer({ lastStep: 'Edit file', status: 'done' })));
  expect(loadSubagentActivity.mock.calls).toEqual([['review'], ['review'], ['review']]);
});

test('coalesces changes during a read into one follow-up and never shows the superseded answer', async () => {
  const first = deferred<unknown>();
  const second = deferred<unknown>();
  loadSubagentActivity.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  renderWith(activity);
  press('reviewer');
  renderWith(withReviewer({ lastStep: 'Edit file' }));
  renderWith(withReviewer({ lastStep: 'Run tests', status: 'done' }));
  expect(loadSubagentActivity).toHaveBeenCalledTimes(1);
  await act(async () => first.resolve(steps));
  expect(loadSubagentActivity).toHaveBeenCalledTimes(2);
  expect(labels()).toContain('Cargando pasos…');
  expect(labels()).not.toContain('Lectura · Completado');
  await act(async () => second.resolve({ subagentId: 'review', tools: [{ kind: 'edit', state: 'done' }] }));
  expect(labels()).toContain('Edición · Completado');
  expect(labels()).not.toContain('Lectura · Completado');
  expect(loadSubagentActivity).toHaveBeenCalledTimes(2);
});

test('stops reading once the detail closes and ignores its late answer', async () => {
  const read = deferred<unknown>();
  loadSubagentActivity.mockReturnValueOnce(read.promise);
  renderWith(activity);
  press('reviewer');
  press('Volver');
  renderWith(withReviewer({ lastStep: 'Edit file', status: 'done' }));
  await act(async () => read.resolve(steps));
  expect(loadSubagentActivity).toHaveBeenCalledTimes(1);
  expect(labels()).not.toContain('Lectura · Completado');
  press('reviewer');
  expect(loadSubagentActivity).toHaveBeenCalledTimes(2);
  expect(labels()).toContain('Cargando pasos…');
  expect(labels()).not.toContain('Lectura · Completado');
});

test('a session change drops the previous session\'s steps and answers and reads again', async () => {
  const late = deferred<unknown>();
  const next = deferred<unknown>();
  loadSubagentActivity.mockResolvedValueOnce(steps).mockReturnValueOnce(late.promise);
  renderWith(activity);
  await act(async () => press('reviewer'));
  expect(labels()).toContain('Lectura · Completado');
  renderWith(withReviewer({ lastStep: 'Edit file' }));
  const nextSession = jest.fn().mockReturnValueOnce(next.promise);
  renderWith(withReviewer({ lastStep: 'Edit file' }), nextSession);
  expect(labels()).toContain('Cargando pasos…');
  expect(labels()).not.toContain('Lectura · Completado');
  expect(nextSession.mock.calls).toEqual([['review']]);
  await act(async () => late.resolve({ subagentId: 'review', tools: [{ kind: 'web', state: 'done' }] }));
  expect(labels()).not.toContain('Web · Completado');
  expect(loadSubagentActivity).toHaveBeenCalledTimes(2);
  await act(async () => next.resolve({ subagentId: 'review', tools: [{ kind: 'search', state: 'running' }] }));
  expect(labels()).toContain('Búsqueda · En ejecución');
  expect(nextSession).toHaveBeenCalledTimes(1);
});

test.each([
  ['unknown_method', 'Actualiza el escritorio para ver los pasos de este subagente.'],
  ['unsupported', 'Los pasos no están disponibles en este escritorio.'],
  ['not_found', 'Este subagente ya no está disponible.'],
  ['not_ready', 'No se pudieron cargar los pasos.'],
  ['bad_response', 'No se pudieron cargar los pasos.'],
])('a %s step read keeps the subagent row and explains the missing steps', async (code, message) => {
  loadSubagentActivity.mockRejectedValueOnce(new RemoteError(code));
  renderWith(activity);
  await act(async () => press('reviewer'));
  expect(labels()).toEqual(expect.arrayContaining(['reviewer', 'En ejecución', 'Modelo', 'Example', 'Último paso', message]));
  expect(labels()).not.toContain('Cargando pasos…');
  expect(labels()).not.toContain('Pasos');
});

const task = 'Integrar detalle de acciones bajo demanda';
const styleOf = (node: { props: { style?: unknown } }) => Object.assign({}, ...[node.props.style].flat(2).filter(Boolean));
const textNode = (label: string) => nodes('Text').find((node) => node.children.join('') === label);
const headers = () => nodes('Text').filter((node) => node.props.accessibilityRole === 'header');

test('shows a subagent\'s nonblank task label instead of its role in the list, its button and its detail', () => {
  renderWith(withReviewer({ name: 'gentle-ai-worker', label: task }));
  expect(labels()).toContain(task);
  expect(labels()).not.toContain('gentle-ai-worker');
  const row = nodes('Pressable').find((node) => node.props.accessibilityRole === 'button' &&
    node.queryAll((child) => child.type === 'Text' && child.children.join('') === task).length);
  expect(row).toBeDefined();
  // The row's accessible name comes from its visible title.
  expect(row!.props.accessibilityLabel).toBeUndefined();
  // Prominent and readable: its own full-width line that wraps, larger than a job title.
  const title = textNode(task)!;
  expect(title.props.numberOfLines).toBeUndefined();
  expect(styleOf(title)).toMatchObject({ flexBasis: '100%', fontSize: 16 });
  press(task);
  expect(headers().map((node) => node.children.join(''))).toEqual([task]);
  expect(headers()[0].props.numberOfLines).toBeUndefined();
  expect(labels()).not.toContain('gentle-ai-worker');
  expect(loadSubagentActivity).toHaveBeenCalledWith('review');
});

test.each([
  ['an older desktop without a label', undefined],
  ['a blank label', ' \n\t '],
  ['an empty label', ''],
])('falls back to the subagent role for %s', (_, label) => {
  renderWith(withReviewer({ label }));
  expect(labels()).toEqual(expect.arrayContaining(['reviewer', 'verifier']));
  press('reviewer');
  expect(headers().map((node) => node.children.join(''))).toEqual(['reviewer']);
});

test('keeps a job titled by its command in the compact monospace style', () => {
  renderWith(withReviewer({ label: task }));
  press('Tareas · 1');
  const style = styleOf(textNode('test command')!);
  expect(style).toMatchObject({ fontSize: 13, fontFamily: 'JetBrainsMono_700Bold' });
  expect(style.flexBasis).toBeUndefined();
});
