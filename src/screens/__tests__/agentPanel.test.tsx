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
    Pressable: 'Pressable', ScrollView: 'ScrollView',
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
const request = jest.fn(async (method: string) =>
  method === 'list_previews' ? { previews: [{ id: 'p1', url: 'http://localhost:5173/' }] } : {});
const connection = { generation: 2, request } as unknown as Connection;
const renderPanel = (onClose = jest.fn()) => {
  const activity: Activity = {
    subagents: [{ id: 'review', name: 'reviewer', status: 'running' }],
    jobs: [{ id: 'test', label: 'npm test', status: 'running' }],
    todos: [],
  };
  const git: Git = { branch: 'main', changes: [{ path: 'src/ui/TabBar.tsx', status: 'modified', added: 6, removed: 2 }] };
  listDir.mockReset();
  request.mockClear();
  listDir.mockResolvedValue({ entries: [{ name: 'package.json', kind: 'file' }] });
  act(() => root.render(<AgentPanel activity={activity} git={git} listDir={listDir} loadJobOutput={jest.fn()}
    agentId="a3" connection={connection} generation={2} onClose={onClose} reducedMotion />));
};
const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const texts = () => nodes('Text').map((node) => node.children.join(''));
const tabs = () => nodes('Pressable').filter((node) => node.props.accessibilityRole === 'tab');
const labels = () => tabs().map((node) => node.props.accessibilityLabel);

test('shows accessible tabs in order and switches between one section at a time, none simulated', async () => {
  renderPanel();
  expect(nodes('View').filter((node) => node.props.accessibilityRole === 'tablist')).toHaveLength(1);
  expect(labels()).toEqual(['Subagentes', 'Tareas', 'Carpetas', 'Git', 'Vistas previas']);
  for (const tab of tabs()) {
    const style = StyleSheet.flatten(tab.props.style({ pressed: false }));
    expect(style.minWidth).toBeGreaterThanOrEqual(44);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
  }

  const sectionRows = ['reviewer', 'npm test', 'package.json', 'src/ui/TabBar.tsx', 'localhost:5173'];
  for (const [index, visible] of sectionRows.entries()) {
    if (index > 0) await act(async () => tabs()[index].props.onPress());
    expect(tabs().map((node) => node.props.accessibilityState.selected)).toEqual(
      sectionRows.map((_, other) => other === index),
    );
    expect(texts().filter((text) => sectionRows.includes(text))).toEqual([visible]);
    const [content] = nodes('ScrollView');
    expect(content.queryAll((node) => node.type === 'Text' && node.children.join('') === 'Simulado')).toHaveLength(0);
  }
  expect(listDir.mock.calls).toEqual([['']]);
  // The previews load when their section opens, not before.
  expect(request.mock.calls).toEqual([['list_previews', { agentId: 'a3' }, { generation: 2 }]]);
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
  expect(labels()).toEqual(['Subagents', 'Jobs', 'Folders', 'Git', 'Previews']);
});
