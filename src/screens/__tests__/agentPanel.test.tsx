import { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import type { Connection } from '../../connection';
import type { Activity, Git } from '../../protocol';
import { setLanguage } from '../../strings';
import { AgentPanel } from '../AgentPanel';

const mockScrollTo = jest.fn();
jest.mock('react-native', () => {
  const { useImperativeHandle, createElement } = jest.requireActual<typeof import('react')>('react');
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    StyleSheet, Platform: { OS: 'android' }, View: 'View', Text: 'Text',
    Pressable: 'Pressable', TextInput: 'TextInput',
    ScrollView: ({ ref, ...props }: import('react-native').ScrollViewProps & { ref?: import('react').Ref<unknown> }) => {
      useImperativeHandle(ref, () => ({ scrollTo: mockScrollTo }));
      return createElement('ScrollView', props);
    },
    Animated: { View: 'AnimatedView', Value: class { setValue() {} },
      createAnimatedComponent: (component: unknown) => component },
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
  mockScrollTo.mockClear();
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
  request.mockImplementation(async (method) => {
    if (method === 'get_profiles') return { profiles: [], models: [], agents: [], thinkingLevels: [], default: null,
      shown: null, session: null, pin: null, notices: [] };
    if (method === 'list_previews') return { previews: [{ id: 'vite', url: 'http://localhost:5173/' }] };
    return { project: 'osdy', items: [] };
  });
  const scope = { agentId: 'a1', connection, generation: connection.generation };
  const account = { accounts: { active: 'Work', accounts: [{ name: 'Work', active: true }] },
    actions: { switching: undefined, refreshing: false, error: undefined, switchDialog: false,
      switchTo: jest.fn(), refresh: jest.fn() } };
  act(() => root.render(<AgentPanel {...scope} epoch={1} status="connected" account={account} activity={activity} git={git}
    listDir={listDir} loadJobOutput={jest.fn()} loadSubagentActivity={jest.fn()} onClose={onClose} reducedMotion />));
};
const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const texts = () => nodes('Text').map((node) => node.children.join(''));
// The panel's own tab strip; the Activity tab nests its own subagent and job tabs.
const tabs = () => nodes('View').filter((node) => node.props.accessibilityRole === 'tablist')[0]
  .queryAll((node) => node.type === 'Pressable' && node.props.accessibilityRole === 'tab');
const labels = () => tabs().map((node) => node.props.accessibilityLabel);

test('shows accessible tabs in order and switches between one section at a time, none simulated', async () => {
  renderPanel();
  const tabLists = nodes('View').filter((node) => node.props.accessibilityRole === 'tablist');
  // The second tab list is Activity's nested subagent and job tabs, inside its content.
  expect(tabLists).toHaveLength(2);
  expect(tabLists[1].queryAll((node) => node.props.accessibilityRole === 'tab')
    .map((node) => node.props.accessibilityLabel)).toEqual(['Subagentes · 1', 'Tareas · 1']);
  const tabLabels = ['Actividad', 'Carpetas', 'Git', 'Memoria', 'Vistas previas', 'Cuentas', 'Perfiles de modelo'];
  expect(labels()).toEqual(tabLabels);
  const [strip] = tabLists[0].queryAll((node) => node.type === 'ScrollView');
  expect(strip.props.horizontal).toBe(true);
  expect(StyleSheet.flatten(strip.props.contentContainerStyle).flexWrap).not.toBe('wrap');
  for (const tab of tabs()) {
    const style = StyleSheet.flatten(tab.props.style({ pressed: false }));
    expect(style.minWidth).toBeGreaterThanOrEqual(44);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(tab.queryAll((node) => node.type === 'Svg')).toHaveLength(1);
    expect(tab.queryAll((node) => node.type === 'Text')).toHaveLength(0);
  }

  const sectionRows = ['reviewer', 'package.json', 'Abrir herramientas de Git', 'Engram · osdy', 'localhost:5173',
    'Work', 'No hay perfiles de modelo. Crea uno con «Nuevo perfil» o importa una exportación.'];
  for (const [index, visible] of sectionRows.entries()) {
    if (index > 0) await act(async () => tabs()[index].props.onPress());
    expect(tabs().map((node) => node.props.accessibilityState.selected)).toEqual(
      sectionRows.map((_, other) => other === index),
    );
    const headings = nodes('Text').filter((node) => node.props.accessibilityRole === 'header')
      .map((node) => node.children.join(''));
    expect(headings.filter((heading) => tabLabels.includes(heading))).toEqual([tabLabels[index]]);
    expect(texts().filter((text) => sectionRows.includes(text))).toEqual([visible]);
    // Previews still shows running jobs so their servers can be stopped.
    expect(texts().includes('npm test')).toBe(tabLabels[index] === 'Vistas previas');
    if (index === 0) {
      expect(headings).toEqual(['Actividad']);
      const jobs = nodes('Pressable').find((node) => node.props.accessibilityLabel === 'Tareas · 1');
      act(() => jobs!.props.onPress());
      expect(texts()).toContain('npm test');
      expect(texts()).not.toContain('reviewer');
    }
    expect(nodes('ScrollView').filter(({ props }) => !props.horizontal)).toHaveLength(1);
    expect(texts()).not.toContain('Simulado');
  }
  expect(listDir.mock.calls).toEqual([['']]);
});

test('selecting a partially visible tab scrolls just far enough to reveal it in a narrow drawer', async () => {
  renderPanel();
  const [strip] = nodes('ScrollView').filter(({ props }) => props.horizontal);
  act(() => strip.props.onLayout({ nativeEvent: { layout: { width: 274 } } }));
  expect(mockScrollTo).not.toHaveBeenCalled();
  await act(async () => tabs()[6].props.onPress());
  expect(mockScrollTo).toHaveBeenLastCalledWith({ x: 41, animated: false });
  act(() => strip.props.onScroll({ nativeEvent: { contentOffset: { x: 41 } } }));
  await act(async () => tabs()[0].props.onPress());
  expect(mockScrollTo).toHaveBeenLastCalledWith({ x: 1, animated: false });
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
  expect(labels()).toEqual(['Activity', 'Folders', 'Git', 'Memory', 'Previews', 'Accounts', 'Model profiles']);
});
