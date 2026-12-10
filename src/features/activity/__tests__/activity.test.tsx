import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { createActivitySource } from '../../../preview/activity';
import { setLanguage } from '../../../strings';
import { useReducedMotion } from '../../../ui/useReducedMotion';
import { ActivityPanel, useActivity } from '..';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    StyleSheet, Platform: { OS: 'android' }, View: 'View', Text: 'Text',
    Pressable: 'Pressable', ScrollView: 'ScrollView', Modal: 'Modal',
  };
});
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'View', SafeAreaView: 'View' }));
jest.mock('../../../ui/Spinner', () => ({ Spinner: 'mock-spinner' }));
jest.mock('../../../ui/useReducedMotion', () => ({ useReducedMotion: jest.fn() }));

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  jest.useFakeTimers();
  jest.mocked(useReducedMotion).mockReturnValue(true);
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
  jest.useRealTimers();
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
const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

test('renders only Spanish subagents with seeded statuses, then updates elapsed and completion', () => {
  const source = createActivitySource();
  function Panel() {
    return <ActivityPanel activity={useActivity(source)} group="subagents" />;
  }

  act(() => root.render(<Panel />));
  expect(labels()).toEqual(expect.arrayContaining([
    'Subagentes · 2', 'Simulado', 'explore · src/screens', 'verify · App.tsx',
    '1:02', 'En ejecución', 'Completado', '✓',
  ]));
  expect(labels()).not.toContain('Tareas · 1');
  expect(labels()).not.toContain('npm test');
  expect(nodes('mock-spinner')).toHaveLength(1);
  advance(1000);
  expect(labels()).toContain('1:03');
  advance(5000);
  expect(labels()).toContain('1:08');
  expect(labels()).not.toContain('En ejecución');
  expect(nodes('mock-spinner')).toHaveLength(0);
});

test('publishes snapshots while subscribed and stops the timer after unsubscribe or completion', () => {
  const source = createActivitySource();
  const listener = jest.fn();
  const unsubscribe = source.subscribe(listener);
  const initial = source.getSnapshot();
  advance(1000);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(source.getSnapshot().subagents[0].elapsedMs).toBe(initial.subagents[0].elapsedMs + 1000);
  unsubscribe();
  expect(jest.getTimerCount()).toBe(0);
  advance(5000);
  expect(listener).toHaveBeenCalledTimes(1);

  const next = jest.fn();
  const stop = source.subscribe(next);
  advance(6000);
  expect(source.getSnapshot().subagents.map((agent) => agent.status)).toEqual(['done', 'done']);
  expect(source.getSnapshot().jobs[0]).toMatchObject({
    status: 'exited', exitCode: 1, lastOutputLines: ['FAIL src/screens/AgentScreen.test.tsx'],
  });
  expect(jest.getTimerCount()).toBe(0);
  const completed = source.getSnapshot();
  const calls = next.mock.calls.length;
  advance(1000);
  expect(next).toHaveBeenCalledTimes(calls);
  expect(source.getSnapshot()).toBe(completed);
  stop();
});

test('opens subagent detail and returns only to subagent rows', () => {
  const activity = createActivitySource().getSnapshot();
  act(() => root.render(<ActivityPanel activity={activity} group="subagents" />));
  press('explore · src/screens');
  expect(labels()).toEqual(expect.arrayContaining(['Simulado', 'Rol', 'explore', 'Modelo', 'GPT-5',
    'Último paso', 'src/screens/AgentScreen.tsx']));
  expect(labels()).not.toContain('Tareas · 1');
  press('Volver');
  expect(labels()).toContain('Subagentes · 2');
  expect(labels()).not.toContain('Tareas · 1');
});

test('shows only jobs and keeps live job detail with local back behavior', () => {
  const source = createActivitySource();
  function Live() {
    return <ActivityPanel activity={useActivity(source)} group="jobs" />;
  }

  act(() => root.render(<Live />));
  expect(labels()).toEqual(expect.arrayContaining(['Simulado', 'npm test', 'Tareas · 1']));
  expect(labels()).not.toContain('Subagentes · 2');
  expect(labels()).not.toContain('explore · src/screens');
  press('npm test');
  expect(labels()).toEqual(expect.arrayContaining(['Comando', 'Directorio de trabajo',
    '/workspace/OsdyCodeGo', 'Salida', 'RUN  src/screens/AgentScreen.test.tsx', 'Código de salida', '—']));
  advance(12000);
  expect(labels()).toEqual(expect.arrayContaining(['FAIL src/screens/AgentScreen.test.tsx', '1', 'Falló', '✕']));
  const failedIcon = nodes('Text').find((node) => node.children.join('') === '✕');
  expect(Object.assign({}, ...failedIcon?.props.style).backgroundColor).toMatch(/^#[\da-f]{6}$/i);
  press('Volver');
  expect(labels()).toContain('Tareas · 1');
  expect(labels()).not.toContain('Código de salida');
  expect(labels()).not.toContain('Subagentes · 2');
});

test('the Spanish panel uses Tareas, including the empty state', () => {
  const activity = createActivitySource().getSnapshot();
  act(() => root.render(<ActivityPanel activity={{ ...activity, jobs: [] }} group="jobs" />));
  expect(labels()).toEqual(expect.arrayContaining(['Tareas · 0', 'No hay tareas.']));
  expect(labels().join(' ')).not.toMatch(/jobs/i);
});

test('iOS camera permission explains desktop QR pairing in Spanish by default', () => {
  const { expo } = jest.requireActual('../../../../app.json');
  const [, options] = expo.plugins.find((plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-camera');
  expect(options.cameraPermission).toBe('Permite que $(PRODUCT_NAME) use la cámara para escanear un código QR y vincularse con el escritorio.');
});

test('uses the app language for English headings, status and simulated copy', () => {
  setLanguage('en');
  const activity = createActivitySource().getSnapshot();
  act(() => root.render(<ActivityPanel activity={activity} group="subagents" />));
  expect(labels()).toEqual(expect.arrayContaining(['Subagents · 2', 'Simulated', 'Running', 'Done']));
  act(() => root.render(<ActivityPanel activity={activity} group="jobs" />));
  expect(labels()).toEqual(expect.arrayContaining(['Jobs · 1', 'Simulated', 'Running']));
});
