import { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection } from '../../connection';
import type { Agent, Workspace } from '../../protocol';
import { setLanguage } from '../../strings';
import { closeSession, WorkspaceDrawer } from '../WorkspaceDrawer';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    StyleSheet, Platform: { OS: 'android' }, View: 'View', Text: 'Text', TextInput: 'TextInput',
    Pressable: 'Pressable', ScrollView: 'ScrollView',
    Animated: { View: 'AnimatedView', Value: class { setValue() {} } },
    Easing: { out: () => () => 0, cubic: () => 0 },
    BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
  };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('../../ui/Brand', () => ({ AnimatedLogo: 'AnimatedLogo', AnimatedBanner: 'AnimatedBanner' }));
jest.mock('../../ui/Icon', () => ({ Icon: 'Icon' }));

const agent = (id: string, light: Agent['light'], running = false): Agent =>
  ({ id, title: id, cwd: '/repo', state: 'ready', light, running, mode: 'normal', dialogs: [] });
const workspaces: Workspace[] = [{ id: 'w', name: 'Repo', root: '/repo', tabs: [
  { id: 't1', title: 'Fix login', started: true, agents: [agent('a1', 'idle')] },
  { id: 't2', title: 'Deploy', started: true, agents: [agent('a2', 'working', true)] },
  { id: 't3', title: 'Restored', started: false, agents: [] },
] }];

const generation = 3;
const request = jest.fn();
const connection = { generation, request } as unknown as Connection;
const onOpen = jest.fn();
const onStartTab = jest.fn();

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  setLanguage('es');
  jest.clearAllMocks();
  request.mockResolvedValue({});
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
});

const render = () => act(() => root.render(<WorkspaceDrawer groupConnection={connection} name="Desktop" status="connected" workspaces={workspaces}
  currentWorkspaceId="w" activeAgentId="a1" loadFailed={false} reducedMotion starting={{}} startErrors={{}}
  onClose={jest.fn()} onDesktops={jest.fn()} onSelectWorkspace={jest.fn()} onStartTab={onStartTab} onOpen={onOpen}
  onNewSession={jest.fn()} onCloseSession={(tabId) => closeSession(connection, generation, tabId)} />));
const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const texts = () => nodes('Text').map((node) => node.children.join(''));
const control = (label: string) => {
  const matches = nodes('Pressable').filter((node) => node.props.accessibilityLabel === label ||
    (!node.props.accessibilityLabel && node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length > 0));
  expect(matches).toHaveLength(1);
  return matches[0];
};
const press = (label: string) => act(async () => { control(label).props.onPress(); });
const closes = () => request.mock.calls.filter(([method]) => method === 'close_session');
const question = 'La sesión se cerrará en el escritorio.';
const warning = 'El agente está trabajando y se detendrá.';

test('every session has a 44 dp close control labelled with its title, in both languages', () => {
  render();
  for (const title of ['Fix login', 'Deploy', 'Restored']) {
    const close = control(`Cerrar sesión: ${title}`);
    expect(close.props.accessibilityRole).toBe('button');
    const style = StyleSheet.flatten(close.props.style);
    expect(Math.min(style.width, style.minHeight)).toBeGreaterThanOrEqual(44);
  }
  setLanguage('en');
  render();
  expect(control('Close session: Fix login')).toBeTruthy();
});

test('the close control asks first and Cancel sends nothing', async () => {
  render();
  await press('Cerrar sesión: Fix login');
  expect(texts()).toContain(question);
  expect(texts()).not.toContain(warning);
  expect(closes()).toEqual([]);
  await press('Cancelar');
  expect(texts()).not.toContain(question);
  expect(closes()).toEqual([]);
  expect(onOpen).not.toHaveBeenCalled();
});

test('confirming sends exactly close_session with the tab id and disables the control while pending', async () => {
  let finish!: (value: object) => void;
  request.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  render();
  await press('Cerrar sesión: Fix login');
  await press('Cerrar');
  expect(request.mock.calls).toEqual([['close_session', { tabId: 't1' }, { generation }]]);
  expect(control('Cerrar sesión: Fix login').props.disabled).toBe(true);
  expect(control('Cerrar sesión: Deploy').props.disabled).toBeFalsy();
  await act(async () => finish({}));
  expect(control('Cerrar sesión: Fix login').props.disabled).toBeFalsy();
  expect(texts()).not.toContain(question);
});

test('a session with a working agent warns that it will stop', async () => {
  render();
  await press('Cerrar sesión: Deploy');
  expect(texts()).toEqual(expect.arrayContaining([question, warning]));
  await press('Cerrar');
  expect(closes()).toEqual([['close_session', { tabId: 't2' }, { generation }]]);
});

test.each([
  ['not_ready', 'This tab has unsaved changes on the desktop; close it there',
    'This tab has unsaved changes on the desktop; close it there'],
  ['not_found', 'No tab t1', 'No tab t1'],
  ['unknown_method', 'unknown method', 'Actualiza Osdy Code Desktop para cerrar sesiones'],
])('a %s reply shows its message under the session', async (code, message, shown) => {
  request.mockRejectedValueOnce(new RemoteError(code, message));
  render();
  await press('Cerrar sesión: Fix login');
  await press('Cerrar');
  expect(texts()).toContain(shown);
  expect(control('Cerrar sesión: Fix login').props.disabled).toBeFalsy();
});

test('opening and starting sessions still work beside the close control', async () => {
  render();
  await press('Fix login');
  expect(onOpen).toHaveBeenCalledWith({ id: 'a1', title: 'a1' });
  await press('Restored · Iniciar');
  expect(onStartTab).toHaveBeenCalledWith('t3');
  expect(closes()).toEqual([]);
});
