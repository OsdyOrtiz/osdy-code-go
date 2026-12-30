import { getItemAsync, setItemAsync } from 'expo-secure-store';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'test-renderer';
import type { Connection } from '../../connection';
import type { Workspace } from '../../protocol';
import { DesktopScreen } from '../DesktopScreen';
import type { HomeScreen } from '../HomeScreen';
import type { WorkspaceDrawer } from '../WorkspaceDrawer';

jest.mock('react-native', () => ({
  Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
  Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 392 }),
  Animated: { View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } },
    timing: () => ({ start: jest.fn(), stop: jest.fn() }) },
  Easing: { cubic: jest.fn(), out: (value: unknown) => value },
  StyleSheet: { create: (styles: object) => styles, absoluteFill: {}, hairlineWidth: 1 },
}));
jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), getItemAsync: jest.fn(), setItemAsync: jest.fn() }));
jest.mock('../../features/account', () => ({ AccountScreen: 'AccountScreen' }));
jest.mock('../../ui/brand/PairingArt', () => ({ PairingSky: 'PairingSky' }));
jest.mock('../../ui/TabBar', () => ({ TabBar: 'TabBar' }));
jest.mock('../../ui/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../ui/useWideLayout', () => ({ useWideLayout: () => false }));
jest.mock('../AgentPanel', () => ({ dockedAgentPanelWidth: 320 }));
jest.mock('../AgentScreen', () => ({ AgentScreen: 'AgentScreen' }));
jest.mock('../SessionsScreen', () => ({ SessionsScreen: 'SessionsScreen' }));
jest.mock('../DialogCard', () => ({ DialogCard: 'DialogCard' }));
let home: Parameters<typeof HomeScreen>[0] | undefined;
let drawer: Parameters<typeof WorkspaceDrawer>[0] | undefined;
jest.mock('../HomeScreen', () => ({ HomeScreen: (props: typeof home) => { home = props; return null; } }));
jest.mock('../WorkspaceDrawer', () => ({ dockedDrawerWidth: 300, closeSession: jest.fn(),
  WorkspaceDrawer: (props: typeof drawer) => { drawer = props; return null; } }));

const workspaces: Workspace[] = [{ id: 'w', name: 'Repo', root: '/w', tabs: [] }, { id: 'd', name: 'Docs', root: '/d', tabs: [] }];
const request = jest.fn((method: string) => Promise.resolve(method === 'list_agents' ? { workspaces } : {}));
const connection = { generation: 1, request } as unknown as Connection;

let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  jest.clearAllMocks();
  home = undefined;
  drawer = undefined;
  jest.mocked(setItemAsync).mockResolvedValue();
  root = createRoot();
});
afterEach(() => act(() => root.unmount()));

const open = (desktopId?: string) => act(async () => root.render(createElement(DesktopScreen, {
  name: 'Mac', desktopId, status: 'connected', connection, listen: () => () => {}, dialogs: new Map(),
  onDropDialog: jest.fn(), onBack: jest.fn(), onOpen: jest.fn(), drawerOpen: true })));

test('reopening a desktop restores its saved workspace once the inventory arrives', async () => {
  jest.mocked(getItemAsync).mockResolvedValue('d');
  await open('desk:1/ä');
  expect(getItemAsync).toHaveBeenCalledWith('workspace.desk_1__');
  expect(home?.workspace?.id).toBe('d');
  expect(drawer?.currentWorkspaceId).toBe('d');
});

test.each([
  ['a saved workspace that no longer exists', () => jest.mocked(getItemAsync).mockResolvedValue('gone')],
  ['nothing saved', () => jest.mocked(getItemAsync).mockResolvedValue(null)],
  ['an unreadable store', () => jest.mocked(getItemAsync).mockRejectedValue(new Error('locked'))],
])('%s falls back to the first workspace', async (_, setup) => {
  setup();
  await open('desk');
  expect(home?.workspace?.id).toBe('w');
});

test('choosing a workspace saves it for this desktop in tap order, ignoring write failures', async () => {
  jest.mocked(getItemAsync).mockResolvedValue(null);
  await open('desk');
  jest.mocked(setItemAsync).mockRejectedValueOnce(new Error('full'));
  await act(async () => drawer!.onSelectWorkspace('d'));
  await act(async () => drawer!.onSelectWorkspace('w'));
  expect(jest.mocked(setItemAsync).mock.calls).toEqual([['workspace.desk', 'd'], ['workspace.desk', 'w']]);
  expect(home?.workspace?.id).toBe('w');
});

test('without a desktop id nothing is read or saved', async () => {
  await open();
  await act(async () => drawer!.onSelectWorkspace('d'));
  expect(getItemAsync).not.toHaveBeenCalled();
  expect(setItemAsync).not.toHaveBeenCalled();
  expect(home?.workspace?.id).toBe('d');
});
