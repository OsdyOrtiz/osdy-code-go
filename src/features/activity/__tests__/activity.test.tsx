import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import type { Activity } from '../../../protocol';
import { setLanguage } from '../../../strings';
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

test('renders only subagents and updates their real reported status and elapsed time', () => {
  act(() => root.render(<ActivityPanel activity={activity} group="subagents" loadJobOutput={loadJobOutput} />));
  expect(labels()).toEqual(expect.arrayContaining([
    'Subagentes · 2', 'reviewer', 'verifier', '1:02', 'En ejecución', 'Completado', '✓',
  ]));
  expect(labels()).not.toContain('test command');
  expect(labels()).not.toContain('Simulado');
  expect(labels()).not.toContain('0:00');
  expect(nodes('mock-spinner')).toHaveLength(1);
  const updated = { ...activity, subagents: [{ ...activity.subagents[0], status: 'done', elapsedMs: 68000 }] };
  act(() => root.render(<ActivityPanel activity={updated} group="subagents" loadJobOutput={loadJobOutput} />));
  expect(labels()).toContain('1:08');
  expect(labels()).not.toContain('En ejecución');
  expect(nodes('mock-spinner')).toHaveLength(0);
});

test('opens subagent detail without missing metadata or an invented output feed, then returns to its list', () => {
  act(() => root.render(<ActivityPanel activity={activity} group="subagents" loadJobOutput={loadJobOutput} />));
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
  expect(labels()).not.toContain('Tareas · 1');
  expect(loadJobOutput).not.toHaveBeenCalled();
});

test('updates open job detail with reported timestamps and exit code without refetching on a patch', async () => {
  loadJobOutput.mockClear();
  act(() => root.render(<ActivityPanel activity={activity} group="jobs" loadJobOutput={loadJobOutput} />));
  expect(labels()).toEqual(expect.arrayContaining(['test command', 'Tareas · 1']));
  expect(labels()).not.toContain('reviewer');
  await act(async () => press('test command'));
  expect(labels()).toEqual(expect.arrayContaining(['Inicio', 'Salida', 'output tail']));
  expect(labels()).not.toContain('Fin');
  expect(labels()).not.toContain('Código de salida');
  expect(labels()).not.toContain('Directorio de trabajo');

  const updated: Activity = { ...activity,
    jobs: [{ ...activity.jobs[0], status: 'exited', endedAt: 1730000010000, exitCode: 1 }] };
  act(() => root.render(<ActivityPanel activity={updated} group="jobs" loadJobOutput={loadJobOutput} />));
  expect(labels()).toEqual(expect.arrayContaining(['Fin', 'Código de salida', '1', 'Falló', '✕', 'output tail']));
  expect(loadJobOutput.mock.calls).toEqual([['test']]);
  expect(Object.assign({}, ...nodes('Text').find((node) => node.children.join('') === '✕')?.props.style).backgroundColor)
    .toMatch(/^#[\da-f]{6}$/i);
  press('Volver');
  expect(labels()).toContain('Tareas · 1');
  expect(labels()).not.toContain('Código de salida');
});

test('distinguishes a supported empty view from an older desktop', () => {
  act(() => root.render(<ActivityPanel activity={{ ...activity, jobs: [] }} group="jobs" loadJobOutput={loadJobOutput} />));
  expect(labels()).toEqual(expect.arrayContaining(['Tareas · 0', 'No hay tareas.']));
  act(() => root.render(<ActivityPanel activity={null} group="jobs" loadJobOutput={loadJobOutput} />));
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
  act(() => root.render(<ActivityPanel activity={activity} group="subagents" loadJobOutput={loadJobOutput} />));
  expect(labels()).toEqual(expect.arrayContaining(['Subagents · 2', 'Running', 'Done']));
  act(() => root.render(<ActivityPanel activity={activity} group="jobs" loadJobOutput={loadJobOutput} />));
  expect(labels()).toEqual(expect.arrayContaining(['Jobs · 1', 'Running']));
  expect(labels()).not.toContain('Simulated');
});
