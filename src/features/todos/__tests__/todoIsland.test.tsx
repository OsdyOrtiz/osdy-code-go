import { act } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import type { TodoSource, TodoTask } from '../../../preview/todos';
import { setLanguage } from '../../../strings';
import { colors } from '../../../ui/theme';
import { TodoIsland } from '..';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    StyleSheet, View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView',
    useWindowDimensions: () => ({ width: 320 }),
    Animated: {
      View: 'View',
      Value: class {
        setValue() {}
        interpolate() { return { source: this }; }
      },
      timing: jest.fn(() => ({ start: jest.fn(), stop: jest.fn() })),
      parallel: () => ({ start: (done: (result: { finished: boolean }) => void) => done({ finished: true }), stop: jest.fn() }),
    },
  };
});
let mockReducedMotion = true;
jest.mock('../../../ui/useReducedMotion', () => ({ useReducedMotion: () => mockReducedMotion }));

const tasks: readonly TodoTask[] = [
  { id: 'a', title: 'Revisar el esquema', status: 'done' },
  { id: 'b', title: 'Actualizar la vista', status: 'in_progress' },
  { id: 'c', title: 'Validar el flujo', status: 'pending' },
  { id: 'd', title: 'Probar la sincronización', status: 'blocked', note: 'Falta el evento de escritorio.' },
  { id: 'e', title: 'Migrar los datos', status: 'dropped' },
];

function source(tasks: readonly TodoTask[]): TodoSource {
  return { getSnapshot: () => tasks, subscribe: () => () => {} };
}

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  mockReducedMotion = true;
  jest.mocked(Animated.timing).mockClear();
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
});

const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const labels = () => nodes('Text').map((node) => node.children.join(''));
const text = (label: string) => nodes('Text').find((node) => node.children.join('') === label);
const button = () => nodes('Pressable').find((node) => node.props.accessibilityRole === 'button');
const toggle = () => {
  expect(button()).toBeDefined();
  act(() => button()!.props.onPress());
};

test('renders nothing without tasks', () => {
  act(() => root.render(<TodoIsland source={source([])} />));
  expect(root.container.children).toHaveLength(0);
});

test('shows the simulated pill collapsed with a localized accessible count', () => {
  act(() => root.render(<TodoIsland />));
  expect(labels()).toEqual(expect.arrayContaining(['Tareas', '1/4', 'Simulado']));
  expect(button()?.props).toMatchObject({
    accessibilityLabel: 'Tareas 1 de 4', accessibilityState: { expanded: false },
  });
  expect(nodes('ScrollView')).toHaveLength(0);
});

test('expands to a scrollable list with one-line titles, notes, and every Spanish status, then collapses', () => {
  act(() => root.render(<TodoIsland source={source(tasks)} />));
  toggle();
  expect(button()?.props.accessibilityState).toEqual({ expanded: true });
  expect(labels()).toEqual(expect.arrayContaining([
    ...tasks.map(({ title }) => title),
    'Falta el evento de escritorio.', 'Completada', 'En curso', 'Pendiente', 'Bloqueada', 'Descartada',
  ]));
  for (const { title } of tasks) expect(text(title)?.props.numberOfLines).toBe(1);
  expect(StyleSheet.flatten(nodes('ScrollView')[0]?.props.style)).toMatchObject({ maxHeight: 288 });
  toggle();
  expect(button()?.props.accessibilityState).toEqual({ expanded: false });
  expect(nodes('ScrollView')).toHaveLength(0);
});

test('layout and native effects animate on separate views and values on both toggles', () => {
  mockReducedMotion = false;
  act(() => root.render(<TodoIsland source={source(tasks)} />));
  toggle();
  const viewStyles = nodes('View').map((node) => StyleSheet.flatten(node.props.style));
  const width = viewStyles.find((style) => style?.width?.source);
  const height = viewStyles.find((style) => style?.maxHeight?.source);
  const opacity = viewStyles.find((style) => style?.opacity instanceof Animated.Value);
  const rotate = viewStyles.find((style) => style?.transform?.[0]?.rotate?.source);
  expect(width?.width.source).toBeDefined();
  expect(height?.maxHeight.source).toBe(width?.width.source);
  expect(opacity?.opacity).toBeDefined();
  expect(rotate?.transform[0].rotate.source).toBe(opacity?.opacity);
  expect(opacity?.opacity).not.toBe(width?.width.source);
  expect(height?.opacity).toBeUndefined();
  expect(width?.transform).toBeUndefined();

  toggle();
  expect(jest.mocked(Animated.timing).mock.calls).toEqual([1, 0].flatMap((toValue) => [
    [width?.width.source, { toValue, duration: 360, useNativeDriver: false }],
    [opacity?.opacity, { toValue, duration: 360, useNativeDriver: true }],
  ]));
  expect(nodes('ScrollView')).toHaveLength(0);
});

test('strikes through only completed titles', () => {
  act(() => root.render(<TodoIsland source={source(tasks)} />));
  toggle();
  expect(StyleSheet.flatten(text(tasks[0].title)?.props.style)?.textDecorationLine).toBe('line-through');
  for (const { title } of tasks.slice(1)) {
    expect(StyleSheet.flatten(text(title)?.props.style)?.textDecorationLine).not.toBe('line-through');
  }
});

test('caps the bars at six, fills the done share in accent, and changes to success when all are done', () => {
  const eight = [...tasks.slice(0, 4), ...tasks.slice(0, 4).map((task) => ({ ...task, id: task.id + '2' }))];
  const bars = () => nodes('View')
    .map((node) => StyleSheet.flatten(node.props.style))
    .filter((style) => style?.width === 3)
    .map((style) => style.backgroundColor);
  act(() => root.render(<TodoIsland source={source(eight)} />));
  expect(bars()).toHaveLength(6);
  expect(bars().filter((color) => color === colors.accent)).toHaveLength(2);
  act(() => root.render(<TodoIsland source={source(eight.map((task) => ({ ...task, status: 'done' })))} />));
  expect(labels()).toContain('8/8');
  expect(bars()).toEqual(Array(6).fill(colors.ok));
});

test('uses the app language for English header, count, chip and statuses', () => {
  setLanguage('en');
  act(() => root.render(<TodoIsland source={source(tasks)} />));
  expect(button()?.props.accessibilityLabel).toBe('Tasks 1 of 5');
  toggle();
  expect(labels()).toEqual(expect.arrayContaining([
    'Tasks', '1/5', 'Simulated', 'Done', 'In progress', 'Pending', 'Blocked', 'Dropped',
  ]));
});
