import { getItemAsync, setItemAsync } from 'expo-secure-store';
import { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import { RemoteError, type Connection } from '../../connection';
import { setLanguage } from '../../strings';
import { DesktopScreen } from '../DesktopScreen';
import { WorkspaceDrawer } from '../WorkspaceDrawer';
import { isInventory, type Listen, type RemoteFrame } from '../remoteEvents';

jest.mock('react-native', () => {
  const { StyleSheet } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    StyleSheet, Platform: { OS: 'android' }, View: 'View', Text: 'Text', TextInput: 'TextInput',
    Pressable: 'Pressable', ScrollView: 'ScrollView', Modal: 'Modal', useWindowDimensions: () => ({ width: 392 }),
    Animated: { View: 'AnimatedView', Value: class { setValue() {} } },
    Easing: { out: () => () => 0, cubic: () => 0 },
    BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ bottom: 0 }),
}));
jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null), getItemAsync: jest.fn(), setItemAsync: jest.fn() }));
jest.mock('../../feedback', () => ({ feedback: jest.fn() }));
jest.mock('../../features/account', () => ({ AccountScreen: 'AccountScreen' }));
jest.mock('../../ui/Brand', () => ({ AnimatedLogo: 'AnimatedLogo', AnimatedBanner: 'AnimatedBanner' }));
jest.mock('../../ui/Glass', () => ({ Glass: 'Glass' }));
jest.mock('../../ui/Icon', () => ({ Icon: 'Icon' }));
jest.mock('../../ui/TabBar', () => ({ TabBar: 'TabBar' }));
jest.mock('../../ui/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../ui/useWideLayout', () => ({ useWideLayout: () => false }));
jest.mock('../AgentPanel', () => ({ dockedAgentPanelWidth: 320 }));
jest.mock('../AgentScreen', () => ({ AgentScreen: 'AgentScreen' }));
jest.mock('../HomeScreen', () => ({ HomeScreen: 'HomeScreen' }));
jest.mock('../SessionsScreen', () => ({ SessionsScreen: 'SessionsScreen' }));
jest.mock('../TerminalScreen', () => ({ TerminalScreen: 'TerminalScreen' }));

const workspaces = [
  { id: 'flat', name: 'Standalone', root: '/flat', tabs: [] },
  { id: 'w', name: 'Repo', root: '/w', group: '1:projects', tabs: [
    { id: 't', title: 'Fix login', started: false, agents: [] },
  ] },
  { id: 'd', name: 'Docs', root: '/d', group: '1:projects', tabs: [] },
];
const groups = [
  { id: '2:empty', name: 'Empty', collapsed: false },
  { id: '1:projects', name: 'Projects', badge: { icon: 'rocket', color: '#fedcba' }, collapsed: false },
];
const grouped = { workspaces, groups };
const request = jest.fn();
let generation: number;
let inventory: unknown;
let onFrame: ((frame: RemoteFrame) => void) | undefined;
const listen: Listen = (_connection, listener) => {
  onFrame = listener;
  return () => { onFrame = undefined; };
};
const connection = { get generation() { return generation; }, request } as unknown as Connection;
const onOpen = jest.fn();
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  setLanguage('en');
  jest.resetAllMocks();
  generation = 3;
  inventory = grouped;
  request.mockImplementation((method: string) => Promise.resolve(method === 'list_agents' ? inventory : {}));
  const storage = new Map([['workspace.desktop', 'w'], ['workspace.other', 'w']]);
  jest.mocked(getItemAsync).mockImplementation(async (key) => storage.get(key) ?? null);
  jest.mocked(setItemAsync).mockImplementation(async (key, value) => { storage.set(key, value); });
  root = createRoot({ textComponentTypes: ['Text'] });
});
afterEach(() => {
  act(() => root.unmount());
  setLanguage('es');
});

const open = (desktopId = 'desktop', drawerOpen = true) => act(async () => root.render(<DesktopScreen
  key={desktopId} desktopId={desktopId} name="Mac" status="connected" connection={connection} listen={listen}
  dialogs={new Map()} onDropDialog={jest.fn()} onBack={jest.fn()} onOpen={onOpen} drawerOpen={drawerOpen} />));
const update = (data: unknown) => act(async () => onFrame?.({ event: 'agents_changed', data }));
const nodes = (type: string) => root.container.queryAll((node) => node.type === type);
const texts = () => nodes('Text').map((node) => node.children.join(''));
const buttons = (label: string) => nodes('Pressable').filter((node) => node.props.accessibilityLabel === label ||
  (!node.props.accessibilityLabel && node.queryAll((child) => child.type === 'Text' && child.children.join('') === label).length > 0));
const button = (label: string) => {
  const found = buttons(label);
  expect(found).toHaveLength(1);
  return found[0];
};
const press = (label: string) => act(async () => { button(label).props.onPress(); });
const enterName = (name: string) => act(async () => {
  const input = nodes('TextInput').find((node) => node.props.accessibilityLabel === 'Group name');
  expect(input).toBeDefined();
  input!.props.onChangeText(name);
});
const mutations = () => request.mock.calls.filter(([method]) => method !== 'list_agents');

test('legacy inventory stays flat and keeps the existing workspace controls without offering group actions', async () => {
  inventory = JSON.parse(JSON.stringify({ workspaces }));
  expect(isInventory(inventory)).toBe(true);
  await open();
  expect(texts().filter((text) => ['Standalone', 'Repo', 'Docs'].includes(text))).toEqual(['Standalone', 'Repo', 'Docs']);
  expect(nodes('Pressable').map((node) => node.props.accessibilityLabel)).not.toEqual(expect.arrayContaining([
    expect.stringMatching(/^(Group|Workspace) actions:/),
  ]));
  expect(buttons('New session')).toHaveLength(workspaces.length);
  await act(async () => buttons('New session')[0].props.onPress());
  expect(texts()).toContain('Agent');
  expect(texts()).not.toContain('New group with this workspace');
  expect(mutations()).toEqual([]);
});

test('list_agents and group-only agents_changed render ordered groups, badges, empty groups, members, then ungrouped rows', async () => {
  inventory = JSON.parse(JSON.stringify(grouped));
  expect(isInventory(inventory)).toBe(true);
  expect(isInventory({ ...grouped, groups: [{ ...groups[0], collapsed: 'false' }] })).toBe(false);
  await open();
  const names = () => texts().filter((text) => ['Standalone', 'Repo', 'Docs', 'Empty', 'Projects', 'Renamed'].includes(text));
  expect(names()).toEqual(['Empty', 'Projects', 'Repo', 'Docs', 'Standalone']);
  const header = button('Projects');
  expect(header.queryAll((node) => node.type === 'SvgXml')).toHaveLength(1);
  expect(header.queryAll((node) => node.type === 'View' && StyleSheet.flatten(node.props.style)?.backgroundColor === '#fedcba')).toHaveLength(1);
  await update({ workspaces, groups: [groups[1], { ...groups[0], name: 'Renamed' }] });
  expect(names()).toEqual(['Projects', 'Repo', 'Docs', 'Renamed', 'Standalone']);
  expect(mutations()).toEqual([]);
});

test('a supporting desktop with no groups can create from a workspace, omitting an unchosen badge', async () => {
  inventory = { workspaces, groups: [] };
  request.mockImplementation((method: string) => Promise.resolve(method === 'list_agents' ? inventory : { groupId: '1:new' }));
  await open();
  await press('Workspace actions: Repo');
  await press('New group with this workspace');
  // Only the drawer's New group shortcut starts with a name; the menu's create step starts blank.
  expect(nodes('TextInput').find((node) => node.props.accessibilityLabel === 'Group name')?.props.value).toBe('');
  expect(button('Create group').props.disabled).toBe(true);
  await enterName('  ');
  expect(button('Create group').props.disabled).toBe(true);
  expect(mutations()).toEqual([]);
  await enterName('  New group  ');
  await press('Create group');
  expect(mutations()).toEqual([['create_workspace_group', { workspaceId: 'w', name: 'New group' }, { generation }]]);
  expect(buttons('Group actions: New group')).toHaveLength(0);
  await update({ workspaces: workspaces.map((workspace) => workspace.id === 'w' ? { ...workspace, group: '1:new' } : workspace),
    groups: [{ id: '1:new', name: 'New group', collapsed: false }] });
  expect(buttons('Group actions: New group')).toHaveLength(1);
});

test('create sends the selected badge icon and color key, not a rendered color', async () => {
  request.mockImplementation((method: string) => Promise.resolve(method === 'list_agents' ? inventory : { groupId: '1:new' }));
  await open();
  await press('Workspace actions: Repo');
  await press('New group with this workspace');
  await enterName('New group');
  await press('Icon: rocket');
  await press('Teal');
  await press('Create group');
  expect(mutations()).toEqual([['create_workspace_group', {
    workspaceId: 'w', name: 'New group', badge: { icon: 'rocket', color: 'teal' },
  }, { generation }]]);
});

test('rename trims the name and changes only the name', async () => {
  await open();
  await press('Group actions: Projects');
  await press('Rename group');
  expect(nodes('TextInput').find((node) => node.props.accessibilityLabel === 'Group name')?.props.value).toBe('Projects');
  await enterName('  Work  ');
  await press('Save');
  expect(mutations()).toEqual([['update_workspace_group', { groupId: '1:projects', name: 'Work' }, { generation }]]);
  expect(button('Projects')).toBeDefined();
  expect(texts()).not.toContain('Work');
});

test('badge changes use null to clear the selected field and omit untouched fields', async () => {
  await open();
  await press('Group actions: Projects');
  await press('Change badge');
  expect(button('Save').props.disabled).toBe(true);
  await press('No icon');
  await press('Save');
  expect(mutations()).toEqual([['update_workspace_group', { groupId: '1:projects', badge: { icon: null } }, { generation }]]);
});

test('deleting requires confirmation, explains that workspaces stay open, and sends only the group id', async () => {
  await open();
  await press('Group actions: Projects');
  await press('Delete group');
  expect(texts()).toContain('Workspaces will be ungrouped, not closed.');
  expect(mutations()).toEqual([]);
  await press('Cancel');
  expect(mutations()).toEqual([]);
  await press('Group actions: Projects');
  await press('Delete group');
  await press('Delete');
  expect(mutations()).toEqual([['delete_workspace_group', { groupId: '1:projects' }, { generation }]]);
  expect(texts()).toContain('Repo');
});

test('moving and ungrouping send the opaque destination id and null respectively', async () => {
  await open();
  await press('Workspace actions: Repo');
  await press('Move to group');
  await press('Move to: Empty');
  await press('Workspace actions: Repo');
  await press('Ungroup workspace');
  expect(mutations()).toEqual([
    ['move_workspace_to_group', { workspaceId: 'w', groupId: '2:empty' }, { generation }],
    ['move_workspace_to_group', { workspaceId: 'w', groupId: null }, { generation }],
  ]);
});

test.each([
  ['bad_request', 'A workspace can only join a group in its own window'],
  ['not_found', 'Workspace group not found'],
])('a %s reply leaves the inventory alone and shows the desktop error after pending', async (code, message) => {
  await open();
  let fail!: (problem: Error) => void;
  request.mockReturnValueOnce(new Promise((_resolve, reject) => { fail = reject; }));
  await press('Workspace actions: Repo');
  await press('Move to group');
  await press('Move to: Empty');
  expect(button('Move to: Empty').props.disabled).toBe(true);
  expect(texts()).toContain('Updating workspace groups…');
  await act(async () => fail(new RemoteError(code, message)));
  expect(texts()).toContain(message);
  expect(texts()).not.toContain('Updating workspace groups…');
  expect(button('Move to: Empty').props.disabled).toBe(false);
  await press('Close'); // Inspect the drawer without the destination list in the dialog.
  expect(texts().filter((text) => ['Empty', 'Projects', 'Repo'].includes(text))).toEqual(['Empty', 'Projects', 'Repo']);
  expect(mutations()).toEqual([['move_workspace_to_group', { workspaceId: 'w', groupId: '2:empty' }, { generation }]]);
});

test('a previous generation cannot send another action or show a late error after reconnecting to an older desktop', async () => {
  await open();
  let fail!: (problem: Error) => void;
  request.mockReturnValueOnce(new Promise((_resolve, reject) => { fail = reject; }));
  await press('Workspace actions: Repo');
  await press('Move to group');
  const stalePress = button('Move to: Empty').props.onPress;
  await press('Move to: Empty');
  generation = 4;
  inventory = { workspaces };
  await open();
  await act(async () => {
    stalePress();
    fail(new RemoteError('not_found', 'Late error'));
  });
  expect(buttons('Workspace actions: Repo')).toHaveLength(0);
  expect(texts()).not.toContain('Late error');
  expect(mutations()).toEqual([['move_workspace_to_group', { workspaceId: 'w', groupId: '2:empty' }, { generation: 3 }]]);
});

test('collapse starts from the desktop, hides the current workspace too, and remembers an override only on this phone and desktop', async () => {
  inventory = { workspaces, groups: groups.map((group) => ({ ...group, collapsed: true })) };
  await open();
  expect(button('Projects').props.accessibilityState.expanded).toBe(false);
  expect(texts()).toContain('Standalone');
  expect(texts()).not.toContain('Repo');
  expect(texts()).not.toContain('Fix login');
  expect(texts()).not.toContain('Docs');
  await press('Projects');
  expect(button('Projects').props.accessibilityState.expanded).toBe(true);
  expect(texts()).toContain('Docs');
  await open('desktop', false);
  await open();
  expect(button('Projects').props.accessibilityState.expanded).toBe(true);
  expect(button('Empty').props.accessibilityState.expanded).toBe(false);
  expect(texts()).toContain('Docs');
  await open('other');
  expect(button('Projects').props.accessibilityState.expanded).toBe(false);
  expect(texts()).not.toContain('Docs');
  await open();
  await press('Projects');
  expect(button('Projects').props.accessibilityState.expanded).toBe(false);
  inventory = grouped; // The desktop's default is now expanded; the phone stays collapsed.
  await update(inventory);
  await open('desktop', false);
  await open();
  expect(button('Projects').props.accessibilityState.expanded).toBe(false);
  expect(texts()).not.toContain('Repo');
  expect(texts()).not.toContain('Docs');
  expect(mutations()).toEqual([]);
});

test('folding a group that holds only the current workspace hides it, and reopening shows it again', async () => {
  inventory = { workspaces: [workspaces[1]], groups: [groups[1]] };
  await open();
  expect(texts()).toEqual(expect.arrayContaining(['Repo', 'Fix login']));
  await press('Projects');
  expect(button('Projects').props.accessibilityState.expanded).toBe(false);
  expect(texts()).not.toContain('Repo');
  expect(texts()).not.toContain('Fix login');
  await press('Projects');
  expect(button('Projects').props.accessibilityState.expanded).toBe(true);
  expect(texts()).toEqual(expect.arrayContaining(['Repo', 'Fix login']));
  expect(mutations()).toEqual([]);
});

test('a fold saved by the published groups release still applies', async () => {
  const stored = jest.mocked(getItemAsync).getMockImplementation()!;
  jest.mocked(getItemAsync).mockImplementation(async (key, options) =>
    key === 'workspace-group._5b__22_desktop_22__2c__22_1_3a_projects_22__5d_' ? '1' : stored(key, options));
  await open();
  expect(button('Projects').props.accessibilityState.expanded).toBe(false);
  expect(texts()).not.toContain('Docs');
});

const zones = ['ungroup', 'group-2:empty', 'group-1:projects', 'workspace-w', 'workspace-d', 'workspace-flat'];
const zone = (id: string) => nodes('View').find((node) => node.props.testID === id)!.props;
/** Rows sit 8 points into the scroll content, which starts `inset` points from the screen's left edge. */
const layOut = () => act(() => zones.forEach((id, index) =>
  zone(id).onLayout({ nativeEvent: { layout: { x: 8, width: 302, y: index * 50, height: 44 } } })));
/** Ends the gesture; `released` settles once the desktop answers, outside this act. */
const startDrag = async (from: string, to: string, inset = 0, releaseX = inset + 40) => {
  let released: Promise<unknown> = Promise.resolve();
  await act(async () => {
    const grip = zone('drag-' + from);
    grip.onResponderGrant({ nativeEvent: { pageX: inset + 28, locationX: 20,
      pageY: 100 + 50 * zones.indexOf('workspace-' + from) + 12, locationY: 12 } });
    released = grip.onResponderRelease({ nativeEvent: { pageX: releaseX, pageY: 100 + 50 * zones.indexOf(to) + 20 } }) ??
      Promise.resolve();
  });
  return { released };
};
const drag = async (from: string, to: string, inset?: number, releaseX?: number) => {
  const { released } = await startDrag(from, to, inset, releaseX);
  await act(async () => { await released; });
};

test('a grouped grip hits the inside edge of an inset drop target', async () => {
  await open();
  layOut();
  act(() => zone('workspace-w').onLayout({
    nativeEvent: { layout: { x: 20, y: 150, width: 290, height: 44 } },
  }));
  const grip = zone('drag-w');
  act(() => grip.onResponderGrant({
    nativeEvent: { pageX: 80, locationX: 10, pageY: 262, locationY: 12 },
  }));
  await act(async () => grip.onResponderRelease({ nativeEvent: { pageX: 57, pageY: 170 } }));
  expect(mutations()).toEqual([
    ['move_workspace_to_group', { workspaceId: 'w', groupId: '2:empty' }, { generation }],
  ]);
});

test.each([false, true])('a drag hits the row under the finger beside a left safe-area inset (docked: %s)', async (docked) => {
  await act(async () => root.render(<WorkspaceDrawer docked={docked} name="Mac" route="tailscale" status="connected" workspaces={workspaces}
    workspaceGroups={{ groups, connection, generation }} currentWorkspaceId="flat" loadFailed={false} reducedMotion
    starting={{}} startErrors={{}} onClose={jest.fn()} onDesktops={jest.fn()} onSelectWorkspace={jest.fn()}
    onStartTab={jest.fn()} onOpen={jest.fn()} onNewSession={jest.fn()} onCloseSession={jest.fn()} />));
  layOut();
  // 48 + 8 + 302: the row's right end on screen is 358, past the 310 a content-relative check would allow.
  await drag('flat', 'group-2:empty', 48, 350);
  expect(mutations()).toEqual([['move_workspace_to_group', { workspaceId: 'flat', groupId: '2:empty' }, { generation }]]);
  await drag('flat', 'group-2:empty', 48, 360);
  await drag('flat', 'group-2:empty', 48, 50);
  expect(mutations()).toHaveLength(1);
});

test('a drag error does not survive a disconnect, a same-generation reconnect, or a legacy inventory', async () => {
  const failed = 'Could not update workspace groups.';
  let reject: (error: Error) => void = () => {};
  request.mockImplementation((method: string) => method === 'list_agents' ? Promise.resolve(inventory) :
    new Promise((_resolve, fail) => { reject = fail; }));
  const show = (status: 'connected' | 'waiting') => act(async () => root.render(<DesktopScreen key="desktop"
    desktopId="desktop" name="Mac" status={status} connection={connection} listen={listen} dialogs={new Map()}
    onDropDialog={jest.fn()} onBack={jest.fn()} onOpen={onOpen} drawerOpen />));
  const fail = async () => {
    const { released } = await startDrag('flat', 'group-2:empty');
    await act(async () => {
      reject(new RemoteError('not_found', 'Workspace group not found'));
      await released;
    });
  };
  await show('connected');
  layOut();
  await fail();
  expect(texts()).toContain(failed);
  await show('waiting');
  expect(texts()).not.toContain(failed);
  await show('connected');
  expect(texts()).not.toContain(failed);

  layOut();
  await fail();
  expect(texts()).toContain(failed);
  await update({ workspaces });
  expect(texts()).not.toContain(failed);

  // A reply that fails only after the connection dropped and came back is stale too.
  await update(grouped);
  layOut();
  const { released } = await startDrag('flat', 'group-2:empty');
  expect(mutations()).toHaveLength(3);
  await show('waiting');
  await show('connected');
  await act(async () => {
    reject(new RemoteError('not_found', 'Workspace group not found'));
    await released;
  });
  expect(texts()).not.toContain(failed);
});
