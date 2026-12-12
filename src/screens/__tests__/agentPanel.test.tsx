import { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import type { Connection } from '../../connection';
import type { Activity, Git } from '../../protocol';
import { setLanguage } from '../../strings';
import { AgentPanel } from '../AgentPanel';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    StyleSheet, Platform: { OS: 'android' }, View: 'View', Text: 'Text',
    Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput',
    Animated: { View: 'AnimatedView', Value: class { setValue() {} } },
    BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
  };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 12 }) }));
jest.mock('../../ui/Spinner', () => ({ Spinner: 'Spinner' }));
jest.mock('../../ui/useReducedMotion', () => ({ useReducedMotion: () => true }));

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  setLanguage('es');
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
});

const listDir = jest.fn();
const request = jest.fn();
const connection = { generation: 1, request } as unknown as Connection;
const renderPanel = (onClose = jest.fn()) => {
  const activity: Activity = {
    subagents: [{ id: 'review', name: 'reviewer', status: 'running' }],
    jobs: [{ id: 'test', label: 'npm test', status: 'running' }],
    todos: [],
  };
  const git: Git = { branch: 'main', changes: [{ path: 'src/ui/TabBar.tsx', status: 'modified', added: 6, removed: 2 }] };
  listDir.mockReset();
  listDir.mockResolvedValue({ entries: [{ name: 'package.json', kind: 'file' }] });
  request.mockImplementation(async (method) => method === 'list_previews'
    ? { previews: [{ id: 'vite', url: 'http://localhost:5173/' }] }
    : { project: 'osdy', items: [] });
  const scope = { agentId: 'a1', connection, generation: connection.generation };
  act(() => root.render(<AgentPanel {...scope} activity={activity} git={git} listDir={listDir} loadJobOutput={jest.fn()}
    onClose={onClose} reducedMotion />));
};
const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const texts = () => nodes('Text').map((node) => node.children.join(''));
const tabs = () => nodes('Pressable').filter((node) => node.props.accessibilityRole === 'tab');
const labels = () => tabs().map((node) => node.props.accessibilityLabel);

test('shows accessible tabs in order and switches between one section at a time, none simulated', async () => {
  renderPanel();
  const tabLists = nodes('View').filter((node) => node.props.accessibilityRole === 'tablist');
  expect(tabLists).toHaveLength(1);
  const tabLabels = ['Subagentes', 'Tareas', 'Carpetas', 'Git', 'Memoria', 'Vistas previas'];
  expect(labels()).toEqual(tabLabels);
  const { gap, marginHorizontal, padding, borderWidth, flexWrap } = StyleSheet.flatten(tabLists[0].props.style);
  const [drawer] = nodes('AnimatedView').filter((node) => StyleSheet.flatten(node.props.style).width);
  const panel = StyleSheet.flatten(drawer.props.style);
  const phoneWidth = 320;
  const availableWidth = Math.min(panel.width, phoneWidth * parseFloat(panel.maxWidth) / 100) - panel.borderLeftWidth;
  let rowWidth = gap * (tabLabels.length - 1) + 2 * (marginHorizontal + padding + borderWidth);
  for (const tab of tabs()) {
    const style = StyleSheet.flatten(tab.props.style({ pressed: false }));
    expect(style.minWidth).toBeGreaterThanOrEqual(44);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(tab.queryAll((node) => node.type === 'Svg')).toHaveLength(1);
    expect(tab.queryAll((node) => node.type === 'Text')).toHaveLength(0);
    rowWidth += Math.max(style.minWidth, style.flexBasis);
  }
  expect(rowWidth).toBeLessThanOrEqual(availableWidth);
  expect(flexWrap).toBe('wrap');

  const sectionRows = ['reviewer', 'npm test', 'package.json', 'src/ui/TabBar.tsx', 'Engram · osdy', 'localhost:5173'];
  for (const [index, visible] of sectionRows.entries()) {
    if (index > 0) await act(async () => tabs()[index].props.onPress());
    expect(tabs().map((node) => node.props.accessibilityState.selected)).toEqual(
      sectionRows.map((_, other) => other === index),
    );
    const headings = nodes('Text').filter((node) => node.props.accessibilityRole === 'header')
      .map((node) => node.children.join(''));
    expect(headings.filter((heading) => tabLabels.includes(heading))).toEqual([tabLabels[index]]);
    // Previews also shows running jobs so their servers can be stopped.
    expect(texts().filter((text) => sectionRows.includes(text))).toEqual(
      tabLabels[index] === 'Vistas previas' ? [visible, 'npm test'] : [visible],
    );
    expect(nodes('ScrollView')).toHaveLength(1);
    expect(texts()).not.toContain('Simulado');
  }
  expect(listDir.mock.calls).toEqual([['']]);
});

test('reduced motion closes the panel immediately and ignores duplicate requests', () => {
  const onClose = jest.fn();
  renderPanel(onClose);
  const [scrim, button] = nodes('Pressable').filter((node) => node.props.accessibilityLabel === 'Cerrar panel del agente');
  act(() => {
    button.props.onPress();
    expect(onClose).toHaveBeenCalledTimes(1);
    scrim.props.onPress();
  });
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('does not render a session-history button', () => {
  renderPanel();
  expect(texts()).not.toContain('Historial de sesiones');
});

test('localizes the agent-panel tabs in English', () => {
  setLanguage('en');
  renderPanel();
  expect(labels()).toEqual(['Subagents', 'Jobs', 'Folders', 'Git', 'Memory', 'Previews']);
});
